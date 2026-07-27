import type { Request, Response, NextFunction } from "express";
import { logger } from "./logger";

/** True when admin IP restriction is active (production, or explicit allowlist in any env). */
export function isAdminIpRestrictionEnabled(): boolean {
  const entries = parseAdminAllowedIps();
  if (process.env.NODE_ENV === "production") return true;
  return entries.length > 0;
}

/** Fail-fast in production if ADMIN_ALLOWED_IPS is missing / empty. */
export function assertAdminIpConfig(): void {
  if (process.env.NODE_ENV !== "production") return;

  const entries = parseAdminAllowedIps();
  if (entries.length === 0) {
    throw new Error(
      "ADMIN_ALLOWED_IPS is required in production (comma-separated IPs or CIDRs, e.g. VPN egress). See .env.example.",
    );
  }
}

export function parseAdminAllowedIps(): string[] {
  const raw = process.env.ADMIN_ALLOWED_IPS?.trim() ?? "";
  if (!raw) return [];
  return raw
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Client IP from Express (respects trust proxy when configured). */
export function getClientIp(req: Request): string {
  const raw = (req.ip || req.socket.remoteAddress || "").trim();
  return normalizeIp(raw);
}

export function normalizeIp(ip: string): string {
  let value = ip.trim().toLowerCase();
  if (!value) return "";

  // Strip IPv4-mapped IPv6 prefix
  if (value.startsWith("::ffff:")) {
    value = value.slice(7);
  }

  // Zone id (fe80::1%eth0)
  const zone = value.indexOf("%");
  if (zone >= 0) value = value.slice(0, zone);

  return value;
}

export function isIpAllowed(ip: string, allowlist: string[]): boolean {
  const client = normalizeIp(ip);
  if (!client || allowlist.length === 0) return false;

  for (const entry of allowlist) {
    const rule = normalizeIp(entry);
    if (!rule) continue;

    if (rule.includes("/")) {
      if (matchCidr(client, rule)) return true;
      continue;
    }

    if (client === rule) return true;

    // Loopback aliases
    if (isLoopback(client) && isLoopback(rule)) return true;
  }

  return false;
}

function isLoopback(ip: string): boolean {
  return ip === "127.0.0.1" || ip === "::1" || ip === "localhost";
}

function matchCidr(ip: string, cidr: string): boolean {
  const [networkRaw, prefixRaw] = cidr.split("/");
  const network = normalizeIp(networkRaw ?? "");
  const prefix = Number(prefixRaw);

  if (!network || !Number.isInteger(prefix)) return false;

  if (isIpv4(ip) && isIpv4(network)) {
    if (prefix < 0 || prefix > 32) return false;
    const ipNum = ipv4ToInt(ip);
    const netNum = ipv4ToInt(network);
    if (ipNum === null || netNum === null) return false;
    if (prefix === 0) return true;
    const mask = (0xffffffff << (32 - prefix)) >>> 0;
    return (ipNum & mask) === (netNum & mask);
  }

  // Exact-only for IPv6 without full CIDR engine (common VPN egress = single IPv4)
  if (isIpv6(ip) && isIpv6(network) && prefix === 128) {
    return ip === network;
  }

  return false;
}

function isIpv4(ip: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(ip);
}

function isIpv6(ip: string): boolean {
  return ip.includes(":");
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return null;
  }
  return (
    ((parts[0]! << 24) >>> 0) +
    ((parts[1]! << 16) >>> 0) +
    ((parts[2]! << 8) >>> 0) +
    (parts[3]! >>> 0)
  ) >>> 0;
}

/**
 * Blocks /api/admin/* when the client IP is outside ADMIN_ALLOWED_IPS.
 * In development with an empty allowlist, allows all (local DX).
 */
export function requireAdminIp(req: Request, res: Response, next: NextFunction): void {
  if (!isAdminIpRestrictionEnabled()) {
    next();
    return;
  }

  const allowlist = parseAdminAllowedIps();
  const clientIp = getClientIp(req);

  if (isIpAllowed(clientIp, allowlist)) {
    next();
    return;
  }

  logger.warn(
    { ip: clientIp || null, path: req.path, method: req.method },
    "Admin IP denied",
  );

  res.status(403).json({
    error: "Admin access restricted to allowed networks (VPN / IP allowlist)",
    code: "ADMIN_IP_DENIED",
  });
}
