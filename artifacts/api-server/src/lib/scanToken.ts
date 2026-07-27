import { randomBytes } from "node:crypto";

export function defaultScanTokenExpiry(event: {
  date: Date;
  endDate: Date | null;
}): Date {
  const base = event.endDate ?? event.date;
  const expires = new Date(base);
  expires.setHours(expires.getHours() + 2);
  if (expires.getTime() <= Date.now()) {
    const fallback = new Date();
    fallback.setHours(fallback.getHours() + 24);
    return fallback;
  }
  return expires;
}

export function generateScanTokenValue(): string {
  return randomBytes(24).toString("base64url");
}
