import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, ordersTable, type Order } from "@workspace/db";

const CLAIM_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function generateClaimTokenValue(): string {
  return randomBytes(32).toString("base64url");
}

export function hashClaimToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, "hex");
    const bb = Buffer.from(b, "hex");
    if (ba.length !== bb.length) return false;
    return timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

export function isClaimTokenActive(order: Order, now = new Date()): boolean {
  if (order.userId != null) return false;
  if (!order.claimTokenHash || !order.claimTokenExpiresAt) return false;
  if (order.claimTokenUsedAt) return false;
  if (order.claimTokenExpiresAt.getTime() <= now.getTime()) return false;
  if (order.status !== "paid") return false;
  return true;
}

/** Issues a new claim token for a paid guest order. Returns plaintext once. */
export async function issueOrderClaimToken(orderId: number): Promise<string | null> {
  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId)).limit(1);
  if (!order) return null;
  if (order.userId != null) return null;
  if (order.status !== "paid") return null;

  const token = generateClaimTokenValue();
  const hash = hashClaimToken(token);
  const expiresAt = new Date(Date.now() + CLAIM_TTL_MS);

  await db
    .update(ordersTable)
    .set({
      claimTokenHash: hash,
      claimTokenExpiresAt: expiresAt,
      claimTokenUsedAt: null,
    })
    .where(eq(ordersTable.id, orderId));

  return token;
}

export async function findOrderByClaimToken(token: string): Promise<Order | null> {
  const raw = token?.trim();
  if (!raw || raw.length < 20) return null;
  const hash = hashClaimToken(raw);

  const [order] = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.claimTokenHash, hash))
    .limit(1);

  if (!order?.claimTokenHash) return null;
  if (!safeEqualHex(order.claimTokenHash, hash)) return null;
  return order;
}

export async function markClaimTokenUsed(orderId: number): Promise<void> {
  await db
    .update(ordersTable)
    .set({ claimTokenUsedAt: new Date() })
    .where(eq(ordersTable.id, orderId));
}

export function buildClaimUrl(appOrigin: string, token: string): string {
  const base = appOrigin.replace(/\/+$/, "");
  return `${base}/claim/${encodeURIComponent(token)}`;
}
