import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db, organizerWalletPayoutOtpsTable, usersTable } from "@workspace/db";
import { getSessionSecret } from "./sessionSecret";
import { logger } from "./logger";
import { parsePayoutAmount } from "./walletLedger";

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_LENGTH = 6;

function hashOtp(organizerId: number, amount: number, code: string): string {
  return createHash("sha256")
    .update(`${getSessionSecret()}:payout-otp:${organizerId}:${amount}:${code}`)
    .digest("hex");
}

function generateOtpCode(): string {
  const max = 10 ** OTP_LENGTH;
  return String(randomInt(0, max)).padStart(OTP_LENGTH, "0");
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

async function sendOtpEmail(to: string, code: string, amount: number): Promise<"sent" | "logged"> {
  const subject = "Code de confirmation — demande de versement BilletCI";
  const body = [
    "Bonjour,",
    "",
    `Votre code de confirmation pour une demande de versement de ${amount.toLocaleString("fr-FR")} XOF est :`,
    "",
    `  ${code}`,
    "",
    "Ce code expire dans 10 minutes. Ne le partagez avec personne.",
    "",
    "— BilletCI",
  ].join("\n");

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const from =
    process.env.PAYOUT_OTP_FROM?.trim() ||
    process.env.RESEND_FROM?.trim() ||
    "BilletCI <onboarding@resend.dev>";

  if (resendKey) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text: body,
      }),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Envoi e-mail OTP échoué (${response.status}): ${text.slice(0, 200)}`);
    }
    return "sent";
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Envoi OTP indisponible : configurez RESEND_API_KEY (et RESEND_FROM) en production.",
    );
  }

  logger.info(
    { to: maskEmail(to), amount, channel: "console" },
    `[payout-otp] code=${code} (configurez RESEND_API_KEY en production)`,
  );
  return "logged";
}

/** Émet un OTP lié au montant demandé (invalide les OTP actifs précédents). */
export async function issuePayoutOtp(input: {
  organizerId: number;
  amount: number;
}): Promise<{
  expiresAt: string;
  cooldownSeconds: number;
  maskedEmail: string;
  delivery: "sent" | "logged";
  /** Uniquement hors production — pour tests locaux sans fournisseur e-mail */
  debugCode?: string;
}> {
  const amount = parsePayoutAmount(input.amount);

  const [user] = await db
    .select({ email: usersTable.email })
    .from(usersTable)
    .where(eq(usersTable.id, input.organizerId))
    .limit(1);
  if (!user?.email) {
    throw new Error("Compte introuvable.");
  }

  const [latest] = await db
    .select()
    .from(organizerWalletPayoutOtpsTable)
    .where(eq(organizerWalletPayoutOtpsTable.organizerId, input.organizerId))
    .orderBy(desc(organizerWalletPayoutOtpsTable.createdAt))
    .limit(1);

  if (latest && Date.now() - latest.createdAt.getTime() < OTP_COOLDOWN_MS) {
    const wait = Math.ceil((OTP_COOLDOWN_MS - (Date.now() - latest.createdAt.getTime())) / 1000);
    throw new Error(`Patientez ${wait}s avant de redemander un code.`);
  }

  const code = generateOtpCode();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  await db.transaction(async (tx) => {
    await tx
      .update(organizerWalletPayoutOtpsTable)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(organizerWalletPayoutOtpsTable.organizerId, input.organizerId),
          isNull(organizerWalletPayoutOtpsTable.consumedAt),
          gt(organizerWalletPayoutOtpsTable.expiresAt, new Date()),
        ),
      );

    await tx.insert(organizerWalletPayoutOtpsTable).values({
      organizerId: input.organizerId,
      amount,
      codeHash: hashOtp(input.organizerId, amount, code),
      expiresAt,
    });
  });

  const delivery = await sendOtpEmail(user.email, code, amount);
  const isProd = process.env.NODE_ENV === "production";

  return {
    expiresAt: expiresAt.toISOString(),
    cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
    maskedEmail: maskEmail(user.email),
    delivery,
    ...(isProd || delivery === "sent" ? {} : { debugCode: code }),
  };
}

/** Vérifie et consomme l'OTP pour le montant exact. */
export async function consumePayoutOtp(input: {
  organizerId: number;
  amount: number;
  otp: string;
}): Promise<void> {
  const amount = parsePayoutAmount(input.amount);
  const otp = String(input.otp ?? "").trim();
  if (!/^\d{6}$/.test(otp)) {
    throw new Error("Code OTP invalide (6 chiffres requis).");
  }

  await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM organizer_wallet_payout_otps WHERE organizer_id = ${input.organizerId} FOR UPDATE`,
    );

    const [row] = await tx
      .select()
      .from(organizerWalletPayoutOtpsTable)
      .where(
        and(
          eq(organizerWalletPayoutOtpsTable.organizerId, input.organizerId),
          eq(organizerWalletPayoutOtpsTable.amount, amount),
          isNull(organizerWalletPayoutOtpsTable.consumedAt),
        ),
      )
      .orderBy(desc(organizerWalletPayoutOtpsTable.createdAt))
      .limit(1);

    if (!row) {
      throw new Error("Aucun code OTP actif pour ce montant. Demandez un nouveau code.");
    }
    if (row.expiresAt.getTime() <= Date.now()) {
      throw new Error("Code OTP expiré. Demandez un nouveau code.");
    }
    if (row.attempts >= row.maxAttempts) {
      throw new Error("Trop de tentatives. Demandez un nouveau code.");
    }

    const expected = Buffer.from(row.codeHash, "hex");
    const actual = Buffer.from(hashOtp(input.organizerId, amount, otp), "hex");
    const match =
      expected.length === actual.length && timingSafeEqual(expected, actual);

    if (!match) {
      await tx
        .update(organizerWalletPayoutOtpsTable)
        .set({ attempts: row.attempts + 1 })
        .where(eq(organizerWalletPayoutOtpsTable.id, row.id));
      const left = row.maxAttempts - row.attempts - 1;
      throw new Error(
        left > 0
          ? `Code incorrect. ${left} tentative${left > 1 ? "s" : ""} restante${left > 1 ? "s" : ""}.`
          : "Trop de tentatives. Demandez un nouveau code.",
      );
    }

    const [claimed] = await tx
      .update(organizerWalletPayoutOtpsTable)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(organizerWalletPayoutOtpsTable.id, row.id),
          isNull(organizerWalletPayoutOtpsTable.consumedAt),
        ),
      )
      .returning({ id: organizerWalletPayoutOtpsTable.id });

    if (!claimed) {
      throw new Error("Code OTP déjà utilisé. Demandez un nouveau code.");
    }
  });
}
