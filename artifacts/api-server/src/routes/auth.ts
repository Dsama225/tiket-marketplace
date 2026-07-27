import { randomBytes } from "node:crypto";
import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";
import { db, usersTable, type User } from "@workspace/db";
import { RegisterBody, LoginBody, LoginWithGoogleBody, ForgotPasswordBody, ResetPasswordBody } from "@workspace/api-zod";
import {
  deleteSupabaseAuthUser,
  getSupabaseUserFromAccessToken,
  isSupabaseEmailConfirmed,
  linkLegacyUserToSupabaseAuth,
  sendPasswordResetEmail,
  signInWithSupabaseAuth,
  signUpSupabaseAuthUser,
  updateSupabaseAuthPassword,
} from "../lib/supabaseAuth";
import { getSessionSecret } from "../lib/sessionSecret";
import { isStrongPassword } from "../lib/passwordPolicy";

const router: IRouter = Router();

const DEFAULT_APP_ORIGIN = "http://localhost:21305";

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
  return DEFAULT_APP_ORIGIN;
}

function resolvePasswordResetRedirect(req: Request): string {
  return `${resolveAppOrigin(req)}/auth/reset-password`;
}

function resolveEmailVerifyRedirect(req: Request): string {
  return `${resolveAppOrigin(req)}/auth/verify-email`;
}

export function serializeUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    role: user.role,
    avatarUrl: user.avatarUrl ?? null,
    organizerStatus: user.organizerStatus ?? null,
    organizerAccessBlocked: user.organizerAccessBlocked,
    createdAt: user.createdAt.toISOString(),
  };
}

export function makeToken(userId: number, sessionVersion = 0) {
  return jwt.sign({ userId, sv: sessionVersion }, getSessionSecret(), { expiresIn: "30d" });
}

export function verifyToken(token: string): { userId: number; sv?: number } | null {
  try {
    return jwt.verify(token, getSessionSecret()) as { userId: number; sv?: number };
  } catch {
    return null;
  }
}

export function getUserIdFromRequest(req: import("express").Request): number | null {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) return null;
  const payload = verifyToken(auth.slice(7));
  return payload?.userId ?? null;
}

export function getAuthPayloadFromRequest(
  req: import("express").Request,
): { userId: number; sv: number } | null {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) return null;
  const payload = verifyToken(auth.slice(7));
  if (!payload?.userId) return null;
  return { userId: payload.userId, sv: payload.sv ?? 0 };
}

async function assertActiveSession(
  req: Request,
): Promise<{ user: User; userId: number } | null> {
  const payload = getAuthPayloadFromRequest(req);
  if (!payload) return null;

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, payload.userId)).limit(1);
  if (!user) return null;
  if (user.accountStatus === "suspended" || user.accountStatus === "banned" || user.accountStatus === "deleted") {
    return null;
  }
  if ((user.sessionVersion ?? 0) !== payload.sv) return null;
  return { user, userId: user.id };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  void (async () => {
    const session = await assertActiveSession(req);
    if (!session) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    (req as any).userId = session.userId;
    next();
  })();
}

export async function requireOrganizer(req: Request, res: Response, next: NextFunction): Promise<void> {
  const session = await assertActiveSession(req);
  if (!session) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  if (session.user.role !== "organizer") {
    res.status(403).json({ error: "Organizer access required" });
    return;
  }
  if (session.user.organizerAccessBlocked) {
    res.status(403).json({ error: "Organizer access blocked" });
    return;
  }
  const orgStatus = session.user.organizerStatus;
  if (orgStatus && orgStatus !== "approved") {
    res.status(403).json({
      error:
        orgStatus === "pending"
          ? "Organizer validation pending"
          : orgStatus === "rejected"
            ? "Organizer validation rejected"
            : "Organizer access suspended",
    });
    return;
  }

  (req as any).userId = session.userId;
  next();
}

router.post("/auth/register", async (req, res): Promise<void> => {
  const parsed = RegisterBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const { name, phone, password, role } = parsed.data;

  if (!isStrongPassword(password)) {
    res.status(400).json({
      error:
        "Password must be at least 8 characters and include an uppercase letter, a digit, and a special character",
    });
    return;
  }

  const existing = await db.select().from(usersTable).where(eq(usersTable.email, email)).limit(1);
  if (existing.length > 0) {
    res.status(400).json({ error: "Email already in use" });
    return;
  }

  let authId: string | null = null;
  try {
    authId = await signUpSupabaseAuthUser(
      { email, password, name, phone, role },
      resolveEmailVerifyRedirect(req),
    );
    const passwordHash = await bcrypt.hash(password, 10);
    const [user] = await db
      .insert(usersTable)
      .values({
        email,
        name,
        phone,
        passwordHash,
        role,
        authId,
        organizerStatus: role === "organizer" ? "pending" : null,
      })
      .returning();

    req.log.info({ userId: user.id, authId, role: user.role }, "User registered (email verification pending)");
    res.status(201).json({
      requiresEmailVerification: true,
      email,
    });
  } catch (error) {
    if (authId) {
      await deleteSupabaseAuthUser(authId).catch(() => undefined);
    }
    const message = error instanceof Error ? error.message : "Registration failed";
    const status = message === "Email already in use" ? 400 : 500;
    res.status(status).json({ error: message });
  }
});

router.post("/auth/login", async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const { password } = parsed.data;

  const [user] = await db.select().from(usersTable).where(eq(usersTable.email, email)).limit(1);
  if (!user) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  if (
    user.accountStatus === "suspended" ||
    user.accountStatus === "banned" ||
    user.accountStatus === "deleted"
  ) {
    res.status(403).json({ error: "Account restricted" });
    return;
  }

  try {
    let activeUser = user;
    if (user.authId) {
      try {
        await signInWithSupabaseAuth(email, password);
      } catch (signInError) {
        const signInMessage = signInError instanceof Error ? signInError.message : "";
        if (signInMessage === "Email not confirmed") {
          res.status(403).json({ error: "Email not confirmed" });
          return;
        }
        // Empêche le fallback bcrypt de connecter un compte non vérifié
        // (Supabase peut renvoyer "Invalid credentials" selon la config).
        const confirmed = await isSupabaseEmailConfirmed(user.authId);
        if (!confirmed) {
          res.status(403).json({ error: "Email not confirmed" });
          return;
        }
        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) {
          res.status(401).json({ error: "Invalid credentials" });
          return;
        }
        await updateSupabaseAuthPassword(user.authId, password);
        req.log.info({ userId: user.id, authId: user.authId }, "Supabase Auth password re-synced");
      }
    } else {
      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        res.status(401).json({ error: "Invalid credentials" });
        return;
      }
      const authId = await linkLegacyUserToSupabaseAuth({
        email,
        password,
        name: user.name,
        phone: user.phone,
        role: user.role,
      });
      const [linked] = await db
        .update(usersTable)
        .set({ authId })
        .where(eq(usersTable.id, user.id))
        .returning();
      activeUser = linked;
      req.log.info({ userId: user.id, authId }, "Legacy user linked to Supabase Auth");
    }

    const token = makeToken(activeUser.id, activeUser.sessionVersion ?? 0);
    req.log.info({ userId: activeUser.id }, "User logged in");
    res.json({
      user: serializeUser(activeUser),
      token,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid credentials";
    req.log.warn({ email, err: message }, "Login failed");
    if (message === "Email not confirmed") {
      res.status(403).json({ error: "Email not confirmed" });
      return;
    }
    res.status(401).json({ error: "Invalid credentials" });
  }
});

router.post("/auth/oauth/google", async (req, res): Promise<void> => {
  const parsed = LoginWithGoogleBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const accessToken = parsed.data.accessToken.trim();
  const requestedRole = parsed.data.role ?? "client";

  try {
    const oauthUser = await getSupabaseUserFromAccessToken(accessToken);
    if (oauthUser.provider && oauthUser.provider !== "google") {
      res.status(400).json({ error: "Google authentication required" });
      return;
    }

    const [byAuthId] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.authId, oauthUser.id))
      .limit(1);

    let activeUser = byAuthId ?? null;

    if (!activeUser) {
      const [byEmail] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.email, oauthUser.email))
        .limit(1);

      if (byEmail) {
        if (byEmail.authId && byEmail.authId !== oauthUser.id) {
          res.status(409).json({
            error: "Email already linked to another account",
          });
          return;
        }

        const [linked] = await db
          .update(usersTable)
          .set({
            authId: oauthUser.id,
            avatarUrl: byEmail.avatarUrl ?? oauthUser.avatarUrl,
            name: byEmail.name || oauthUser.name,
          })
          .where(eq(usersTable.id, byEmail.id))
          .returning();
        activeUser = linked;
        req.log.info({ userId: linked.id, authId: oauthUser.id }, "User linked to Google Auth");
      } else {
        const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
        const [created] = await db
          .insert(usersTable)
          .values({
            email: oauthUser.email,
            name: oauthUser.name,
            phone: "",
            passwordHash,
            role: requestedRole,
            authId: oauthUser.id,
            avatarUrl: oauthUser.avatarUrl,
            organizerStatus: requestedRole === "organizer" ? "pending" : null,
          })
          .returning();
        activeUser = created;
        req.log.info(
          { userId: created.id, authId: oauthUser.id, role: requestedRole },
          "User registered via Google",
        );
      }
    }

    if (
      activeUser.accountStatus === "suspended" ||
      activeUser.accountStatus === "banned" ||
      activeUser.accountStatus === "deleted"
    ) {
      res.status(403).json({ error: "Account restricted" });
      return;
    }

    const token = makeToken(activeUser.id, activeUser.sessionVersion ?? 0);
    req.log.info({ userId: activeUser.id }, "User logged in via Google");
    res.json({
      user: serializeUser(activeUser),
      token,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google authentication failed";
    req.log.warn({ err: message }, "Google OAuth login failed");
    const status =
      message === "Invalid OAuth token" || message === "Google account has no email" ? 401 : 500;
    res.status(status).json({ error: message });
  }
});

router.post("/auth/password/forgot", async (req, res): Promise<void> => {
  const parsed = ForgotPasswordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const redirectTo = resolvePasswordResetRedirect(req);

  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.email, email)).limit(1);

    if (
      user &&
      user.accountStatus !== "suspended" &&
      user.accountStatus !== "banned" &&
      user.accountStatus !== "deleted"
    ) {
      let authId = user.authId;
      if (!authId) {
        const tempPassword = randomBytes(24).toString("hex");
        authId = await linkLegacyUserToSupabaseAuth({
          email,
          password: tempPassword,
          name: user.name,
          phone: user.phone,
          role: user.role,
        });
        await db.update(usersTable).set({ authId }).where(eq(usersTable.id, user.id));
        req.log.info({ userId: user.id, authId }, "Legacy user linked for password recovery");
      }

      await sendPasswordResetEmail(email, redirectTo);
      req.log.info({ userId: user.id, email }, "Password reset email requested");
    }
  } catch (error) {
    // Ne pas révéler si l'e-mail existe ; on journalise seulement.
    req.log.warn(
      { email, err: error instanceof Error ? error.message : "forgot password failed" },
      "Password reset email failed",
    );
  }

  res.json({ ok: true });
});

router.post("/auth/password/reset", async (req, res): Promise<void> => {
  const parsed = ResetPasswordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const accessToken = parsed.data.accessToken.trim();
  const password = parsed.data.password;

  if (!isStrongPassword(password)) {
    res.status(400).json({
      error:
        "Password must be at least 8 characters and include an uppercase letter, a digit, and a special character",
    });
    return;
  }

  try {
    const oauthUser = await getSupabaseUserFromAccessToken(accessToken);

    const [byAuthId] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.authId, oauthUser.id))
      .limit(1);

    let user = byAuthId;
    if (!user) {
      const [byEmail] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.email, oauthUser.email))
        .limit(1);
      user = byEmail;
    }

    if (!user) {
      res.status(401).json({ error: "Invalid recovery session" });
      return;
    }

    if (
      user.accountStatus === "suspended" ||
      user.accountStatus === "banned" ||
      user.accountStatus === "deleted"
    ) {
      res.status(403).json({ error: "Account restricted" });
      return;
    }

    await updateSupabaseAuthPassword(oauthUser.id, password);
    const passwordHash = await bcrypt.hash(password, 10);
    const nextSessionVersion = (user.sessionVersion ?? 0) + 1;

    await db
      .update(usersTable)
      .set({
        passwordHash,
        authId: user.authId ?? oauthUser.id,
        sessionVersion: nextSessionVersion,
      })
      .where(eq(usersTable.id, user.id));

    req.log.info({ userId: user.id }, "Password reset completed");
    res.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Password reset failed";
    req.log.warn({ err: message }, "Password reset failed");
    const status = message === "Invalid OAuth token" || message === "Google account has no email" ? 401 : 500;
    res.status(status).json({
      error: status === 401 ? "Invalid or expired recovery token" : message,
    });
  }
});

router.post("/auth/logout", async (_req, res): Promise<void> => {
  res.sendStatus(204);
});

router.get("/auth/me", async (req, res): Promise<void> => {
  const session = await assertActiveSession(req);
  if (!session) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  res.json(serializeUser(session.user));
});

router.patch("/auth/me", async (req, res): Promise<void> => {
  const session = await assertActiveSession(req);
  if (!session) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const { name, phone, avatarUrl } = req.body as Record<string, string | undefined>;
  const updates: Partial<{ name: string; phone: string; avatarUrl: string }> = {};
  if (name) updates.name = name;
  if (phone) updates.phone = phone;
  if (avatarUrl != null) updates.avatarUrl = avatarUrl;

  const [user] = await db
    .update(usersTable)
    .set(updates)
    .where(eq(usersTable.id, session.userId))
    .returning();
  res.json(serializeUser(user));
});

export default router;
