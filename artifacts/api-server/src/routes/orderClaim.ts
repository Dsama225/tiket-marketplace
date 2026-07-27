import { Router, type IRouter, type Request } from "express";
import bcrypt from "bcrypt";
import { eq, and, isNull } from "drizzle-orm";
import { db, usersTable, ordersTable } from "@workspace/db";
import { isStrongPassword } from "../lib/passwordPolicy";
import {
  findOrderByClaimToken,
  isClaimTokenActive,
} from "../lib/orderClaim";
import {
  createSupabaseAuthUser,
  deleteSupabaseAuthUser,
  signInWithSupabaseAuth,
} from "../lib/supabaseAuth";
import { makeToken, serializeUser } from "./auth";

const router: IRouter = Router();

function resolveAppOrigin(req: Request): string {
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
  return "http://localhost:21305";
}

/** Preview holder fields for a valid post-payment claim token. */
router.get("/auth/claim/:token", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
  const order = await findOrderByClaimToken(raw ?? "");
  if (!order || !isClaimTokenActive(order)) {
    res.status(410).json({ error: "Lien invalide ou expiré" });
    return;
  }

  const [existing] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.email, order.holderEmail.trim().toLowerCase()))
    .limit(1);

  res.json({
    orderId: order.id,
    holderName: order.holderName,
    holderEmail: order.holderEmail,
    holderPhone: order.holderPhone,
    expiresAt: order.claimTokenExpiresAt!.toISOString(),
    accountExists: Boolean(existing),
    appOrigin: resolveAppOrigin(req),
  });
});

/**
 * Create password (or sign in if email already exists) and attach paid order to the user.
 * Token is single-use and proves ownership of the payment email.
 */
router.post("/auth/claim", async (req, res): Promise<void> => {
  const { token, password } = req.body as { token?: string; password?: string };
  if (!token?.trim() || !password) {
    res.status(400).json({ error: "token and password required" });
    return;
  }
  if (!isStrongPassword(password)) {
    res.status(400).json({
      error:
        "Password must be at least 8 characters and include an uppercase letter, a digit, and a special character",
    });
    return;
  }

  const order = await findOrderByClaimToken(token);
  if (!order || !isClaimTokenActive(order)) {
    res.status(410).json({ error: "Lien invalide ou expiré" });
    return;
  }

  const email = order.holderEmail.trim().toLowerCase();
  const name = order.holderName.trim();
  const phone = order.holderPhone.trim();

  const [existing] = await db.select().from(usersTable).where(eq(usersTable.email, email)).limit(1);

  let activeUser = existing ?? null;
  let authId: string | null = null;

  try {
    if (existing) {
      if (
        existing.accountStatus === "suspended" ||
        existing.accountStatus === "banned" ||
        existing.accountStatus === "deleted"
      ) {
        res.status(403).json({ error: "Account restricted" });
        return;
      }

      // Compte existant : le mot de passe doit correspondre (preuve + connexion).
      if (existing.authId) {
        try {
          await signInWithSupabaseAuth(email, password);
        } catch {
          res.status(401).json({ error: "Mot de passe incorrect pour ce compte" });
          return;
        }
      } else if (existing.passwordHash) {
        const ok = await bcrypt.compare(password, existing.passwordHash);
        if (!ok) {
          res.status(401).json({ error: "Mot de passe incorrect pour ce compte" });
          return;
        }
      } else {
        res.status(400).json({ error: "Ce compte ne peut pas être lié via ce lien" });
        return;
      }
      activeUser = existing;
    } else {
      // Nouveau compte : e-mail déjà prouvé par le token → Auth confirmé immédiatement.
      authId = await createSupabaseAuthUser({
        email,
        password,
        name,
        phone,
        role: "client",
      });
      const passwordHash = await bcrypt.hash(password, 10);
      const [created] = await db
        .insert(usersTable)
        .values({
          email,
          name,
          phone,
          passwordHash,
          role: "client",
          authId,
          organizerStatus: null,
        })
        .returning();
      activeUser = created;
    }

    if (!activeUser) {
      res.status(500).json({ error: "Unable to resolve user" });
      return;
    }

    // Rattache la commande au compte et consomme le token.
    const [updated] = await db
      .update(ordersTable)
      .set({
        userId: activeUser.id,
        claimTokenUsedAt: new Date(),
        claimTokenHash: null,
        claimTokenExpiresAt: null,
      })
      .where(and(eq(ordersTable.id, order.id), isNull(ordersTable.userId)))
      .returning();

    if (!updated || updated.userId !== activeUser.id) {
      res.status(409).json({ error: "Impossible de rattacher la commande" });
      return;
    }

    const sessionToken = makeToken(activeUser.id, activeUser.sessionVersion ?? 0);
    req.log.info(
      { userId: activeUser.id, orderId: order.id, created: !existing },
      "Order claimed after payment",
    );

    res.json({
      user: serializeUser(activeUser),
      token: sessionToken,
      orderId: order.id,
      createdAccount: !existing,
    });
  } catch (error) {
    if (authId) {
      await deleteSupabaseAuthUser(authId).catch(() => undefined);
    }
    const message = error instanceof Error ? error.message : "Claim failed";
    req.log.warn({ err: message, orderId: order.id }, "Order claim failed");
    const status =
      message === "Email already in use" ? 409 : message === "Invalid credentials" ? 401 : 500;
    res.status(status).json({ error: message });
  }
});

export default router;
