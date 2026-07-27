import { Router, type IRouter } from "express";
import { and, eq, inArray, sql, sum } from "drizzle-orm";
import {
  db,
  usersTable,
  eventsTable,
  ordersTable,
  orderItemsTable,
  ticketTypesTable,
  organizerWalletsTable,
  type WalletPayoutMethod,
  type WalletRequestStatus,
} from "@workspace/db";
import { requireOrganizer } from "./auth";
import {
  isSupabaseEmailConfirmed,
  resendSupabaseConfirmationEmail,
} from "../lib/supabaseAuth";
import {
  uploadWalletDocument,
  type WalletDocKind,
} from "../lib/walletDocStorage";
import {
  DEFAULT_COMMISSION_RATE,
  MIN_PAYOUT_AMOUNT,
  backfillSaleCreditsForOrganizer,
  cancelPayoutRequest,
  getAvailableBalance,
  getPendingBalance,
  listLedgerEntries,
  listPayouts,
  parsePayoutAmount,
  requestPayout,
  serializeLedgerEntry,
  serializePayout,
} from "../lib/walletLedger";
import { consumePayoutOtp, issuePayoutOtp } from "../lib/payoutOtp";

const router: IRouter = Router();

const DEFAULT_APP_ORIGIN = "http://localhost:21305";
const PAYOUT_METHODS = new Set<WalletPayoutMethod>([
  "orange_money",
  "mtn_momo",
  "wave",
  "flooz",
  "bank",
]);

const MIGRATION_HINT =
  "Schéma DB incomplet — exécutez supabase/migrations/add_organizer_wallets.sql, add_organizer_wallet_ledger.sql et add_wallet_pending_release_otp.sql";

function isMissingSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const lower = message.toLowerCase();
  return (
    lower.includes("organizer_wallets") ||
    lower.includes("organizer_wallet_ledger") ||
    lower.includes("organizer_wallet_payouts") ||
    lower.includes("organizer_wallet_payout_otps") ||
    lower.includes("wallet_request_status") ||
    lower.includes("wallet_payout_method") ||
    lower.includes("wallet_ledger") ||
    lower.includes("sale_pending") ||
    lower.includes("does not exist") ||
    lower.includes("invalid input value for enum")
  );
}

function resolveAppOrigin(req: import("express").Request): string {
  const originHeader = req.get("origin")?.trim();
  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // keep default
    }
  }
  if (process.env.APP_ORIGIN?.trim()) {
    return process.env.APP_ORIGIN.trim().replace(/\/+$/, "");
  }
  return DEFAULT_APP_ORIGIN;
}

function serializeWallet(
  wallet: typeof organizerWalletsTable.$inferSelect,
  extras?: {
    emailVerified?: boolean;
    canAccess?: boolean;
    grossRevenue?: number;
    commissionRate?: number;
    availableBalance?: number;
    pendingBalance?: number;
  },
) {
  return {
    id: wallet.id,
    organizerId: wallet.organizerId,
    status: wallet.status as WalletRequestStatus,
    legalName: wallet.legalName,
    documentType: wallet.documentType,
    idDocumentMode:
      wallet.documentType === "id_card"
        ? wallet.idDocumentBackPath
          ? "photos"
          : wallet.idDocumentFrontPath?.includes("id_scan")
            ? "pdf"
            : "images"
        : null,
    hasIdDocumentFront: Boolean(wallet.idDocumentFrontPath),
    hasIdDocumentBack: Boolean(wallet.idDocumentBackPath),
    hasCompanyDocument: Boolean(wallet.companyDocumentPath),
    payoutMethod: wallet.payoutMethod,
    accountName: wallet.accountName,
    // Compte en clair pour le propriétaire (préremplissage / resoumission)
    accountNumber: wallet.accountNumber,
    bankName: wallet.bankName ?? null,
    emailVerifiedAtSubmit: wallet.emailVerifiedAtSubmit,
    rejectionReason: wallet.rejectionReason ?? null,
    reviewedAt: wallet.reviewedAt?.toISOString() ?? null,
    submittedAt: wallet.submittedAt.toISOString(),
    createdAt: wallet.createdAt.toISOString(),
    updatedAt: wallet.updatedAt.toISOString(),
    emailVerified: extras?.emailVerified ?? false,
    canAccess: extras?.canAccess ?? wallet.status === "approved",
    grossRevenue: extras?.grossRevenue ?? 0,
    commissionRate: extras?.commissionRate ?? DEFAULT_COMMISSION_RATE,
    availableBalance: extras?.availableBalance ?? 0,
    pendingBalance: extras?.pendingBalance ?? 0,
  };
}

async function getEmailVerified(user: typeof usersTable.$inferSelect): Promise<boolean> {
  if (!user.authId) return true; // legacy accounts treated as verified
  return isSupabaseEmailConfirmed(user.authId);
}

async function getOrganizerRevenue(organizerId: number): Promise<number> {
  const eventRows = await db
    .select({ id: eventsTable.id })
    .from(eventsTable)
    .where(eq(eventsTable.organizerId, organizerId));
  const eventIds = eventRows.map((r) => r.id);
  if (eventIds.length === 0) return 0;

  const [sales] = await db
    .select({
      revenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(Number),
    })
    .from(orderItemsTable)
    .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .where(and(inArray(ticketTypesTable.eventId, eventIds), eq(ordersTable.status, "paid")));

  return Number(sales?.revenue ?? 0);
}

/** GET /organizer/wallet — statut + solde si approuvé */
router.get("/organizer/wallet", requireOrganizer, async (req, res) => {
  const userId = (req as { userId: number }).userId;
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (!user) {
      res.status(404).json({ error: "Utilisateur introuvable" });
      return;
    }

    const emailVerified = await getEmailVerified(user);
    const [wallet] = await db
      .select()
      .from(organizerWalletsTable)
      .where(eq(organizerWalletsTable.organizerId, userId))
      .limit(1);

    if (!wallet) {
      res.json({
        wallet: null,
        emailVerified,
        email: user.email,
        canAccess: false,
        canSubmit: emailVerified,
      });
      return;
    }

    const canAccess = wallet.status === "approved";
    let grossRevenue = 0;
    let commissionRate = user.commissionRate ?? DEFAULT_COMMISSION_RATE;
    let availableBalance = 0;
    let pendingBalance = 0;
    let pendingPayoutAmount = 0;
    let pendingPayoutId: number | null = null;
    let pendingPayoutStatus: string | null = null;

    if (canAccess) {
      await backfillSaleCreditsForOrganizer(userId);
      grossRevenue = await getOrganizerRevenue(userId);
      availableBalance = await getAvailableBalance(userId);
      pendingBalance = await getPendingBalance(userId);
      const payouts = await listPayouts(userId, 5);
      const pending = payouts.find((p) => p.status === "pending" || p.status === "deferred");
      if (pending) {
        pendingPayoutAmount = pending.amount;
        pendingPayoutId = pending.id;
        pendingPayoutStatus = pending.status;
      }
    }

    res.json({
      wallet: serializeWallet(wallet, {
        emailVerified,
        canAccess,
        grossRevenue,
        commissionRate,
        availableBalance,
        pendingBalance,
      }),
      emailVerified,
      email: user.email,
      canAccess,
      canSubmit: emailVerified && (wallet.status === "rejected" || wallet.status === "none"),
      minPayoutAmount: MIN_PAYOUT_AMOUNT,
      pendingBalance,
      availableBalance,
      pendingPayoutAmount,
      pendingPayoutId,
      pendingPayoutStatus,
    });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      res.status(503).json({ error: MIGRATION_HINT });
      return;
    }
    const message = error instanceof Error ? error.message : "Internal server error";
    res.status(500).json({ error: message });
  }
});

/** POST /organizer/wallet/resend-email — relance vérification e-mail */
router.post("/organizer/wallet/resend-email", requireOrganizer, async (req, res) => {
  const userId = (req as { userId: number }).userId;
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (!user) {
      res.status(404).json({ error: "Utilisateur introuvable" });
      return;
    }

    const emailVerified = await getEmailVerified(user);
    if (emailVerified) {
      res.json({ ok: true, emailVerified: true, message: "Votre e-mail est déjà vérifié." });
      return;
    }

    if (!user.authId) {
      res.status(400).json({
        error: "Compte legacy sans Auth — contactez le support pour vérifier l'e-mail.",
      });
      return;
    }

    const redirectTo = `${resolveAppOrigin(req)}/auth/verify-email`;
    await resendSupabaseConfirmationEmail(user.email, redirectTo);
    res.json({
      ok: true,
      emailVerified: false,
      message: `Un e-mail de vérification a été renvoyé à ${user.email}.`,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Échec de l'envoi";
    res.status(400).json({ error: message });
  }
});

/** POST /organizer/wallet/upload-document — upload pièce / PDF */
router.post("/organizer/wallet/upload-document", requireOrganizer, async (req, res) => {
  const userId = (req as { userId: number }).userId;
  const { data, mimeType, kind } = req.body as {
    data?: string;
    mimeType?: string;
    kind?: WalletDocKind;
  };

  if (!data || !mimeType || !kind) {
    res.status(400).json({ error: "data, mimeType et kind sont requis" });
    return;
  }
  if (!["id_front", "id_back", "id_scan", "company"].includes(kind)) {
    res.status(400).json({ error: "kind invalide (id_front, id_back, id_scan, company)" });
    return;
  }

  try {
    const path = await uploadWalletDocument(userId, kind, data, mimeType);
    res.json({ path, kind });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Échec de l'upload";
    res.status(400).json({ error: message });
  }
});

/** POST /organizer/wallet/request — soumettre la demande d'accès */
router.post("/organizer/wallet/request", requireOrganizer, async (req, res) => {
  const userId = (req as { userId: number }).userId;
  const body = req.body as {
    legalName?: string;
    documentType?: "id_card" | "company";
    idDocumentMode?: "photos" | "images" | "pdf";
    idDocumentFrontPath?: string;
    idDocumentBackPath?: string;
    companyDocumentPath?: string;
    payoutMethod?: WalletPayoutMethod;
    accountName?: string;
    accountNumber?: string;
    bankName?: string;
  };

  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (!user) {
      res.status(404).json({ error: "Utilisateur introuvable" });
      return;
    }

    const emailVerified = await getEmailVerified(user);
    if (!emailVerified) {
      res.status(400).json({
        error: "E-mail non vérifié. Vérifiez votre boîte mail ou relancez la vérification.",
        requiresEmailVerification: true,
      });
      return;
    }

    const legalName = body.legalName?.trim() ?? "";
    const documentType = body.documentType;
    const payoutMethod = body.payoutMethod;
    const accountName = body.accountName?.trim() ?? "";
    const accountNumber = body.accountNumber?.trim() ?? "";
    const bankName = body.bankName?.trim() || null;

    if (!legalName) {
      res.status(400).json({ error: "Nom complet / raison sociale requis." });
      return;
    }
    if (documentType !== "id_card" && documentType !== "company") {
      res.status(400).json({ error: "Type de document invalide." });
      return;
    }
    if (!payoutMethod || !PAYOUT_METHODS.has(payoutMethod)) {
      res.status(400).json({ error: "Méthode de paiement invalide." });
      return;
    }
    if (!accountName || !accountNumber) {
      res.status(400).json({ error: "Informations bancaires / Mobile Money incomplètes." });
      return;
    }
    if (payoutMethod === "bank" && !bankName) {
      res.status(400).json({ error: "Nom de la banque requis pour un virement bancaire." });
      return;
    }

    if (documentType === "id_card") {
      const idMode =
        body.idDocumentMode === "pdf"
          ? "pdf"
          : body.idDocumentMode === "images"
            ? "images"
            : "photos";
      if (idMode === "photos") {
        if (!body.idDocumentFrontPath?.trim() || !body.idDocumentBackPath?.trim()) {
          res.status(400).json({
            error: "Joignez les photos recto et verso de votre pièce d'identité.",
          });
          return;
        }
      } else if (!body.idDocumentFrontPath?.trim()) {
        res.status(400).json({
          error:
            idMode === "pdf"
              ? "Joignez le PDF scanné de votre pièce d'identité."
              : "Joignez une image de votre pièce d'identité (JPG, PNG ou WebP).",
        });
        return;
      }
    } else if (!body.companyDocumentPath?.trim()) {
      res.status(400).json({ error: "Joignez le document d'entreprise (PDF)." });
      return;
    }

    const prefix = `organizer-${userId}/`;
    const paths = [
      body.idDocumentFrontPath,
      body.idDocumentBackPath,
      body.companyDocumentPath,
    ].filter(Boolean) as string[];
    for (const p of paths) {
      if (!p.startsWith(prefix)) {
        res.status(400).json({ error: "Document invalide — réuploadez vos fichiers." });
        return;
      }
    }

    const [existing] = await db
      .select()
      .from(organizerWalletsTable)
      .where(eq(organizerWalletsTable.organizerId, userId))
      .limit(1);

    if (existing && (existing.status === "pending" || existing.status === "approved")) {
      res.status(409).json({
        error:
          existing.status === "approved"
            ? "Votre portefeuille est déjà activé."
            : "Une demande est déjà en cours d'examen.",
        wallet: serializeWallet(existing, { emailVerified, canAccess: existing.status === "approved" }),
      });
      return;
    }

    const idMode =
      documentType === "id_card"
        ? body.idDocumentMode === "pdf"
          ? "pdf"
          : body.idDocumentMode === "images"
            ? "images"
            : "photos"
        : null;

    const values = {
      organizerId: userId,
      status: "pending" as const,
      legalName,
      documentType,
      idDocumentFrontPath:
        documentType === "id_card" ? body.idDocumentFrontPath!.trim() : null,
      idDocumentBackPath:
        documentType === "id_card" && idMode === "photos"
          ? body.idDocumentBackPath!.trim()
          : null,
      companyDocumentPath:
        documentType === "company" ? body.companyDocumentPath!.trim() : null,
      payoutMethod,
      accountName,
      accountNumber,
      bankName: payoutMethod === "bank" ? bankName : null,
      emailVerifiedAtSubmit: true,
      rejectionReason: null,
      reviewedBy: null,
      reviewedAt: null,
      submittedAt: new Date(),
    };

    let wallet;
    if (existing) {
      const [updated] = await db
        .update(organizerWalletsTable)
        .set(values)
        .where(eq(organizerWalletsTable.id, existing.id))
        .returning();
      wallet = updated;
    } else {
      const [created] = await db.insert(organizerWalletsTable).values(values).returning();
      wallet = created;
    }

    res.status(201).json({
      wallet: serializeWallet(wallet!, { emailVerified, canAccess: false }),
      emailVerified,
      message: "Demande envoyée. L'administration vérifiera vos informations.",
    });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      res.status(503).json({ error: MIGRATION_HINT });
      return;
    }
    const message = error instanceof Error ? error.message : "Internal server error";
    res.status(500).json({ error: message });
  }
});

async function requireApprovedWallet(userId: number) {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user || user.role !== "organizer") {
    throw new Error("Accès refusé.");
  }
  if (user.accountStatus !== "active") {
    throw new Error("Compte inactif.");
  }
  if (user.organizerAccessBlocked) {
    throw new Error("Accès organisateur bloqué.");
  }
  if (user.organizerStatus && user.organizerStatus !== "approved") {
    throw new Error("Portefeuille non activé.");
  }

  const [wallet] = await db
    .select()
    .from(organizerWalletsTable)
    .where(eq(organizerWalletsTable.organizerId, userId))
    .limit(1);
  if (!wallet || wallet.status !== "approved") {
    throw new Error("Portefeuille non activé.");
  }
  return wallet;
}

/** GET /organizer/wallet/transactions — historique ledger */
router.get("/organizer/wallet/transactions", requireOrganizer, async (req, res) => {
  const userId = (req as { userId: number }).userId;
  try {
    await requireApprovedWallet(userId);
    await backfillSaleCreditsForOrganizer(userId);
    const entries = await listLedgerEntries(userId, 50);
    const balance = await getAvailableBalance(userId);
    const pendingBalance = await getPendingBalance(userId);
    res.json({
      balance,
      availableBalance: balance,
      pendingBalance,
      currency: "XOF",
      transactions: entries.map(serializeLedgerEntry),
    });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      res.status(503).json({ error: MIGRATION_HINT });
      return;
    }
    const message = error instanceof Error ? error.message : "Internal server error";
    const status = message.includes("non activé") ? 403 : 500;
    res.status(status).json({ error: message });
  }
});

/** GET /organizer/wallet/payouts — demandes de versement */
router.get("/organizer/wallet/payouts", requireOrganizer, async (req, res) => {
  const userId = (req as { userId: number }).userId;
  try {
    await requireApprovedWallet(userId);
    const payouts = await listPayouts(userId, 30);
    res.json({ payouts: payouts.map(serializePayout), minPayoutAmount: MIN_PAYOUT_AMOUNT });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      res.status(503).json({ error: MIGRATION_HINT });
      return;
    }
    const message = error instanceof Error ? error.message : "Internal server error";
    const status = message.includes("non activé") ? 403 : 500;
    res.status(status).json({ error: message });
  }
});

/** POST /organizer/wallet/payouts/otp — envoie un OTP 2FA pour confirmer le reversement */
router.post("/organizer/wallet/payouts/otp", requireOrganizer, async (req, res) => {
  const userId = (req as { userId: number }).userId;
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (!user) {
      res.status(404).json({ error: "Utilisateur introuvable" });
      return;
    }
    const emailVerified = await getEmailVerified(user);
    if (!emailVerified) {
      res.status(400).json({ error: "E-mail non vérifié." });
      return;
    }

    let amount: number;
    try {
      amount = parsePayoutAmount((req.body as { amount?: unknown }).amount);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Montant invalide.",
      });
      return;
    }

    await requireApprovedWallet(userId);
    await backfillSaleCreditsForOrganizer(userId);
    const available = await getAvailableBalance(userId);
    if (amount > available) {
      res.status(400).json({
        error: "Solde insuffisant (disponible uniquement après fin d'événement).",
      });
      return;
    }
    if (amount < MIN_PAYOUT_AMOUNT) {
      res.status(400).json({
        error: `Montant minimum : ${MIN_PAYOUT_AMOUNT.toLocaleString("fr-FR")} XOF.`,
      });
      return;
    }

    const otp = await issuePayoutOtp({ organizerId: userId, amount });
    res.json({
      ok: true,
      message: `Un code de confirmation a été envoyé à ${otp.maskedEmail}.`,
      expiresAt: otp.expiresAt,
      cooldownSeconds: otp.cooldownSeconds,
      maskedEmail: otp.maskedEmail,
      ...(otp.debugCode ? { debugCode: otp.debugCode } : {}),
    });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      res.status(503).json({
        error: `${MIGRATION_HINT} et add_wallet_pending_release_otp.sql`,
      });
      return;
    }
    const message = error instanceof Error ? error.message : "Internal server error";
    const status =
      message.includes("non activé") ||
      message.includes("refusé") ||
      message.includes("bloqué") ||
      message.includes("inactif")
        ? 403
        : message.includes("Solde") ||
            message.includes("Montant") ||
            message.includes("minimum") ||
            message.includes("Patientez") ||
            message.includes("entier")
          ? 400
          : 500;
    res.status(status).json({ error: message });
  }
});

/** POST /organizer/wallet/payouts — demander un versement (OTP requis) */
router.post("/organizer/wallet/payouts", requireOrganizer, async (req, res) => {
  const userId = (req as { userId: number }).userId;
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (!user) {
      res.status(404).json({ error: "Utilisateur introuvable" });
      return;
    }
    const emailVerified = await getEmailVerified(user);
    if (!emailVerified) {
      res.status(400).json({ error: "E-mail non vérifié." });
      return;
    }

    const body = req.body as { amount?: unknown; otp?: unknown };
    let amount: number;
    try {
      amount = parsePayoutAmount(body.amount);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Montant invalide.",
      });
      return;
    }

    const wallet = await requireApprovedWallet(userId);
    await backfillSaleCreditsForOrganizer(userId);

    try {
      await consumePayoutOtp({
        organizerId: userId,
        amount,
        otp: typeof body.otp === "string" ? body.otp : String(body.otp ?? ""),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "OTP invalide.",
        requiresOtp: true,
      });
      return;
    }

    const result = await requestPayout({ organizerId: userId, wallet, amount });
    res.status(201).json({
      payout: serializePayout(result.payout),
      balance: result.balance,
      availableBalance: result.balance,
      pendingBalance: await getPendingBalance(userId),
      message: "Demande de versement enregistrée. L'administration procédera au paiement.",
    });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      res.status(503).json({ error: MIGRATION_HINT });
      return;
    }
    const message = error instanceof Error ? error.message : "Internal server error";
    const status =
      message.includes("non activé") ||
      message.includes("refusé") ||
      message.includes("bloqué") ||
      message.includes("inactif")
        ? 403
        : message.includes("Solde") ||
            message.includes("Montant") ||
            message.includes("minimum") ||
            message.includes("déjà en cours") ||
            message.includes("entier") ||
            message.includes("OTP") ||
            message.includes("disponible")
          ? 400
          : 500;
    res.status(status).json({ error: message });
  }
});

/** POST /organizer/wallet/payouts/:id/cancel — annuler une demande pending */
router.post("/organizer/wallet/payouts/:id/cancel", requireOrganizer, async (req, res) => {
  const userId = (req as { userId: number }).userId;
  const payoutId = Number(req.params.id);
  if (!Number.isFinite(payoutId)) {
    res.status(400).json({ error: "ID invalide" });
    return;
  }
  try {
    await requireApprovedWallet(userId);
    const result = await cancelPayoutRequest({ organizerId: userId, payoutId });
    res.json({
      payout: serializePayout(result.payout),
      balance: result.balance,
      message: "Demande annulée. Le montant a été recrédité.",
    });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      res.status(503).json({ error: MIGRATION_HINT });
      return;
    }
    const message = error instanceof Error ? error.message : "Internal server error";
    const status =
      message.includes("introuvable") || message.includes("attente")
        ? 400
        : message.includes("non activé")
          ? 403
          : 500;
    res.status(status).json({ error: message });
  }
});

export default router;
