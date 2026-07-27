import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, cartItemsTable, ticketTypesTable, eventsTable } from "@workspace/db";
import { getUserIdFromRequest } from "./auth";
import { getEventSaleBlockReason, isEventSaleable } from "../lib/eventSaleability";

const router: IRouter = Router();

function getSessionId(req: import("express").Request): string {
  const sid = req.headers["x-session-id"] as string | undefined;
  return sid ?? "guest";
}

async function buildCart(userId: number | null, sessionId: string) {
  const whereClause = userId
    ? eq(cartItemsTable.userId, userId)
    : eq(cartItemsTable.sessionId, sessionId);

  const items = await db.select().from(cartItemsTable).where(whereClause);

  const enriched = await Promise.all(
    items.map(async (item) => {
      const [tt] = await db.select().from(ticketTypesTable).where(eq(ticketTypesTable.id, item.ticketTypeId)).limit(1);
      const [event] = tt ? await db.select().from(eventsTable).where(eq(eventsTable.id, tt.eventId)).limit(1) : [];
      return {
        id: item.id,
        ticketTypeId: item.ticketTypeId,
        eventId: tt?.eventId ?? 0,
        eventTitle: event?.title ?? "Unknown Event",
        ticketTypeName: tt?.name ?? "Ticket",
        quantity: item.quantity,
        unitPrice: tt?.price ?? 0,
        currency: tt?.currency ?? "XOF",
        eventDate: event?.date.toISOString() ?? new Date().toISOString(),
        eventImageUrl: event?.imageUrl ?? "",
      };
    })
  );

  const subtotal = enriched.reduce((s, i) => s + i.unitPrice * i.quantity, 0);

  return {
    items: enriched,
    subtotal,
    total: subtotal,
    currency: enriched[0]?.currency ?? "XOF",
  };
}

router.get("/cart", async (req, res): Promise<void> => {
  const userId = getUserIdFromRequest(req);
  const sessionId = getSessionId(req);
  res.json(await buildCart(userId, sessionId));
});

router.delete("/cart", async (req, res): Promise<void> => {
  const userId = getUserIdFromRequest(req);
  const sessionId = getSessionId(req);
  const whereClause = userId ? eq(cartItemsTable.userId, userId) : eq(cartItemsTable.sessionId, sessionId);
  await db.delete(cartItemsTable).where(whereClause);
  res.sendStatus(204);
});

router.post("/cart/items", async (req, res): Promise<void> => {
  const userId = getUserIdFromRequest(req);
  const sessionId = getSessionId(req);
  const { ticketTypeId, quantity } = req.body as { ticketTypeId?: number; quantity?: number };

  if (!ticketTypeId || !quantity || quantity < 1) {
    res.status(400).json({ error: "ticketTypeId and quantity required" });
    return;
  }

  const [tt] = await db.select().from(ticketTypesTable).where(eq(ticketTypesTable.id, ticketTypeId)).limit(1);
  if (!tt) { res.status(404).json({ error: "Ticket type not found" }); return; }

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, tt.eventId)).limit(1);
  if (!event || !isEventSaleable(event)) {
    res.status(403).json({
      error: event ? getEventSaleBlockReason(event) : "Event not available for sale",
    });
    return;
  }

  const whereClause = userId
    ? and(eq(cartItemsTable.userId, userId), eq(cartItemsTable.ticketTypeId, ticketTypeId))
    : and(eq(cartItemsTable.sessionId, sessionId), eq(cartItemsTable.ticketTypeId, ticketTypeId));

  const existing = await db.select().from(cartItemsTable).where(whereClause).limit(1);
  if (existing.length > 0) {
    await db.update(cartItemsTable).set({ quantity: existing[0].quantity + quantity }).where(eq(cartItemsTable.id, existing[0].id));
  } else {
    await db.insert(cartItemsTable).values({
      userId: userId ?? null,
      sessionId: userId ? null : sessionId,
      ticketTypeId,
      quantity,
    });
  }

  res.status(201).json(await buildCart(userId, sessionId));
});

router.patch("/cart/items/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const { quantity } = req.body as { quantity?: number };
  if (!quantity || quantity < 1) { res.status(400).json({ error: "quantity required" }); return; }

  await db.update(cartItemsTable).set({ quantity }).where(eq(cartItemsTable.id, id));
  const userId = getUserIdFromRequest(req);
  const sessionId = getSessionId(req);
  res.json(await buildCart(userId, sessionId));
});

router.delete("/cart/items/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  await db.delete(cartItemsTable).where(eq(cartItemsTable.id, id));
  const userId = getUserIdFromRequest(req);
  const sessionId = getSessionId(req);
  res.json(await buildCart(userId, sessionId));
});

export default router;
