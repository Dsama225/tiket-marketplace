import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import { db, ordersTable } from "@workspace/db";
import { decrementSeatsForPaidOrder } from "../lib/decrementEventSeats";
import { creditOrganizersFromPaidOrder } from "../lib/walletLedger";
import { buildClaimUrl, issueOrderClaimToken } from "../lib/orderClaim";

const router: IRouter = Router();

function resolveAppOrigin(req: import("express").Request): string {
  const originHeader = req.get("origin")?.trim();
  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // ignore
    }
  }
  if (process.env.APP_ORIGIN?.trim()) {
    return process.env.APP_ORIGIN.trim().replace(/\/+$/, "");
  }
  return "http://localhost:21305";
}

// Simulates Mobile Money payment flow for Côte d'Ivoire
router.post("/payments/initiate", async (req, res): Promise<void> => {
  const { orderId, method, phone } = req.body as { orderId?: number; method?: string; phone?: string };

  if (!orderId || !method) {
    res.status(400).json({ error: "orderId and method required" });
    return;
  }

  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId)).limit(1);
  if (!order) { res.status(404).json({ error: "Order not found" }); return; }

  const transactionId = `TXN-${randomUUID().toUpperCase().slice(0, 12)}`;

  req.log.info({ orderId, method, transactionId }, "Payment initiated");

  if (["orange_money", "mtn_momo", "wave", "flooz"].includes(method)) {
    res.json({
      success: true,
      status: "pending",
      message: `A payment request of ${order.total.toLocaleString()} XOF has been sent to ${phone ?? "your phone"}. Please enter the OTP you received to confirm.`,
      transactionId,
      orderId,
    });
  } else {
    res.json({
      success: true,
      status: "pending",
      message: "Card payment is being processed. Please verify to complete.",
      transactionId,
      orderId,
    });
  }
});

router.post("/payments/verify", async (req, res): Promise<void> => {
  const { orderId, transactionId } = req.body as { orderId?: number; transactionId?: string; otp?: string };

  if (!orderId || !transactionId) {
    res.status(400).json({ error: "orderId and transactionId required" });
    return;
  }

  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId)).limit(1);
  if (!order) { res.status(404).json({ error: "Order not found" }); return; }

  if (order.status !== "paid") {
    await db.update(ordersTable).set({ status: "paid", transactionId }).where(eq(ordersTable.id, orderId));
    await decrementSeatsForPaidOrder(orderId);
    try {
      await creditOrganizersFromPaidOrder(orderId);
    } catch (err) {
      req.log.warn({ orderId, err }, "Wallet credit after payment failed");
    }
    req.log.info({ orderId, transactionId }, "Payment verified");
  }

  let claimToken: string | null = null;
  let claimUrl: string | null = null;
  const [fresh] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId)).limit(1);
  if (fresh && fresh.userId == null && fresh.status === "paid" && !fresh.claimTokenUsedAt) {
    claimToken = await issueOrderClaimToken(orderId);
    if (claimToken) {
      claimUrl = buildClaimUrl(resolveAppOrigin(req), claimToken);
    }
  }

  res.json({
    success: true,
    status: "completed",
    message: "Payment confirmed successfully. Your tickets are ready!",
    transactionId: fresh?.transactionId ?? transactionId,
    orderId,
    claimToken,
    claimUrl,
  });
});

export default router;
