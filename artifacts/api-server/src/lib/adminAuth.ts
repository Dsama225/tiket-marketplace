import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import { isStrongPassword } from "./passwordPolicy";
import { getSessionSecret } from "./sessionSecret";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `${name} is required. Set it in .env (see .env.example).`,
    );
  }
  return value;
}

/** Admin credentials from env only — no hardcoded demo passwords. */
export function getAdminConfig() {
  const password = requireEnv("ADMIN_PASSWORD");
  if (process.env.NODE_ENV === "production" && !isStrongPassword(password)) {
    throw new Error(
      "ADMIN_PASSWORD must be strong in production (8+ chars, uppercase, digit, special).",
    );
  }
  return {
    email: requireEnv("ADMIN_EMAIL").toLowerCase(),
    password,
    name: process.env.ADMIN_NAME?.trim() || "Admin",
  };
}

export type AdminJwtPayload = {
  admin: true;
  email: string;
  role: "platform_admin";
};

export function makeAdminToken(email: string) {
  const payload: AdminJwtPayload = {
    admin: true,
    email,
    role: "platform_admin",
  };
  return jwt.sign(payload, getSessionSecret(), { expiresIn: "12h" });
}

export function verifyAdminToken(token: string): AdminJwtPayload | null {
  try {
    const payload = jwt.verify(token, getSessionSecret()) as AdminJwtPayload;
    if (!payload?.admin || payload.role !== "platform_admin" || !payload.email) {
      return null;
    }
    // Jeton encore valide uniquement si l'e-mail admin courant matche (.env)
    const configured = getAdminConfig().email;
    if (payload.email.trim().toLowerCase() !== configured) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function getAdminFromRequest(req: Request): AdminJwtPayload | null {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  if (!token || token.length > 4096) return null;
  return verifyAdminToken(token);
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    res.status(401).json({ error: "Admin unauthorized" });
    return;
  }
  (req as any).admin = admin;
  next();
}

export function validateAdminCredentials(email: string, password: string): boolean {
  const admin = getAdminConfig();
  return email.trim().toLowerCase() === admin.email && password === admin.password;
}
