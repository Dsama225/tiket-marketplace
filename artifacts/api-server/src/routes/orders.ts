import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, cartItemsTable, ticketTypesTable, eventsTable, ordersTable, orderItemsTable, ticketsTable, usersTable } from "@workspace/db";
import { getUserIdFromRequest } from "./auth";
import { createTicketsForOrder } from "../lib/createOrderTickets";
import { getEventSaleBlockReason, isEventSaleable } from "../lib/eventSaleability";

const router: IRouter = Router();

function getSessionId(req: import("express").Request): string {
  return (req.headers["x-session-id"] as string | undefined) ?? "guest";
}

function formatOrder(
  order: typeof ordersTable.$inferSelect,
  items: Array<{
    id: number;
    ticketTypeId: number;
    eventId: number;
    eventTitle: string;
    ticketTypeName: string;
    quantity: number;
    unitPrice: number;
    currency: string;
  }>,
  tickets: Array<typeof ticketsTable.$inferSelect & { eventTitle: string; ticketTypeName: string; eventDate: string; eventVenue: string; eventImageUrl: string | null }>
) {
  return {
    id: order.id,
    userId: order.userId ?? 0,
    status: order.status,
    total: order.total,
    currency: order.currency,
    paymentMethod: order.paymentMethod,
    holderName: order.holderName,
    holderEmail: order.holderEmail,
    holderPhone: order.holderPhone,
    createdAt: order.createdAt.toISOString(),
    items,
    tickets: tickets.map((t) => ({
      id: t.id,
      orderId: t.orderId,
      ticketTypeId: t.ticketTypeId,
      eventId: 0, // filled below
      eventTitle: t.eventTitle,
      eventImageUrl: t.eventImageUrl,
      ticketTypeName: t.ticketTypeName,
      holderName: t.holderName,
      holderEmail: t.holderEmail,
      qrCode: t.qrCode,
      status: t.status,
      eventDate: t.eventDate,
      eventVenue: t.eventVenue,
      price: t.price,
      currency: t.currency,
      createdAt: t.createdAt.toISOString(),
    })),
  };
}

router.get("/orders", async (req, res): Promise<void> => {
  const userId = getUserIdFromRequest(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const orders = await db.select().from(ordersTable).where(eq(ordersTable.userId, userId));
  const result = await Promise.all(
    orders.map(async (order) => {
      const rawItems = await db.select().from(orderItemsTable).where(eq(orderItemsTable.orderId, order.id));
      const items = await Promise.all(rawItems.map(async (oi) => {
        const [tt] = await db.select().from(ticketTypesTable).where(eq(ticketTypesTable.id, oi.ticketTypeId)).limit(1);
        const [ev] = tt ? await db.select().from(eventsTable).where(eq(eventsTable.id, tt.eventId)).limit(1) : [];
        return {
          id: oi.id,
          ticketTypeId: oi.ticketTypeId,
          eventId: tt?.eventId ?? 0,
          eventTitle: ev?.title ?? "Unknown Event",
          ticketTypeName: tt?.name ?? "Ticket",
          quantity: oi.quantity,
          unitPrice: oi.unitPrice,
          currency: oi.currency,
        };
      }));
      return formatOrder(order, items, []);
    })
  );
  res.json(result);
});

router.post("/orders", async (req, res): Promise<void> => {
  const userId = getUserIdFromRequest(req);
  const sessionId = getSessionId(req);
  const { paymentMethod, holderName, holderEmail, holderPhone } = req.body as {
    paymentMethod?: string;
    holderName?: string;
    holderEmail?: string;
    holderPhone?: string;
  };

  if (!paymentMethod || !holderName || !holderEmail || !holderPhone) {
    res.status(400).json({ error: "paymentMethod, holderName, holderEmail, holderPhone required" });
    return;
  }

  if (userId) {
    const [buyer] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (buyer?.purchaseBlocked || buyer?.accountStatus !== "active") {
      res.status(403).json({ error: "Purchase blocked for this account" });
      return;
    }
  }

  const whereClause = userId ? eq(cartItemsTable.userId, userId) : eq(cartItemsTable.sessionId, sessionId);
  const cartItems = await db.select().from(cartItemsTable).where(whereClause);
  if (cartItems.length === 0) {
    res.status(400).json({ error: "Cart is empty" });
    return;
  }

  const enriched = await Promise.all(
    cartItems.map(async (ci) => {
      const [tt] = await db.select().from(ticketTypesTable).where(eq(ticketTypesTable.id, ci.ticketTypeId)).limit(1);
      const [ev] = tt ? await db.select().from(eventsTable).where(eq(eventsTable.id, tt.eventId)).limit(1) : [];
      return { ci, tt: tt!, ev: ev! };
    })
  );

  for (const { ev } of enriched) {
    if (!ev || !isEventSaleable(ev)) {
      res.status(403).json({
        error: ev ? getEventSaleBlockReason(ev) : "Un événement du panier n'est plus disponible",
      });
      return;
    }
  }

  const subtotal = enriched.reduce((s, { ci, tt }) => s + (tt?.price ?? 0) * ci.quantity, 0);
  const total = subtotal;

  const [order] = await db.insert(ordersTable).values({
    userId: userId ?? null,
    status: "pending",
    total,
    currency: "XOF",
    paymentMethod,
    holderName,
    holderEmail,
    holderPhone,
  }).returning();

  // Create order items
  const orderItems = await Promise.all(
    enriched.map(async ({ ci, tt, ev }) => {
      const [oi] = await db.insert(orderItemsTable).values({
        orderId: order.id,
        ticketTypeId: ci.ticketTypeId,
        quantity: ci.quantity,
        unitPrice: tt?.price ?? 0,
        currency: tt?.currency ?? "XOF",
      }).returning();
      return {
        id: oi.id,
        ticketTypeId: oi.ticketTypeId,
        eventId: tt?.eventId ?? 0,
        eventTitle: ev?.title ?? "Unknown Event",
        ticketTypeName: tt?.name ?? "Ticket",
        quantity: oi.quantity,
        unitPrice: oi.unitPrice,
        currency: oi.currency,
      };
    })
  );

  // Generate tickets with unique QR codes
  const allTickets = await createTicketsForOrder(
    enriched.map(({ ci, tt, ev }) => ({
      orderId: order.id,
      ticketTypeId: ci.ticketTypeId,
      quantity: ci.quantity,
      holderName,
      holderEmail,
      price: tt?.price ?? 0,
      currency: tt?.currency ?? "XOF",
      eventTitle: ev?.title ?? "Unknown",
      ticketTypeName: tt?.name ?? "Ticket",
      eventDate: ev?.date.toISOString() ?? new Date().toISOString(),
      eventVenue: ev?.venue ?? "",
      eventImageUrl: ev?.imageUrl ?? null,
    })),
  );

  // Clear cart
  await db.delete(cartItemsTable).where(whereClause);

  req.log.info({ orderId: order.id }, "Order created");
  res.status(201).json(formatOrder(order, orderItems, allTickets));
});

router.get("/orders/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(raw, 10);
  const userId = getUserIdFromRequest(req);

  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, id)).limit(1);
  if (!order) { res.status(404).json({ error: "Order not found" }); return; }
  if (userId && order.userId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }

  const rawItems = await db.select().from(orderItemsTable).where(eq(orderItemsTable.orderId, id));
  const items = await Promise.all(rawItems.map(async (oi) => {
    const [tt] = await db.select().from(ticketTypesTable).where(eq(ticketTypesTable.id, oi.ticketTypeId)).limit(1);
    const [ev] = tt ? await db.select().from(eventsTable).where(eq(eventsTable.id, tt.eventId)).limit(1) : [];
    return {
      id: oi.id,
      ticketTypeId: oi.ticketTypeId,
      eventId: tt?.eventId ?? 0,
      eventTitle: ev?.title ?? "Unknown",
      ticketTypeName: tt?.name ?? "Ticket",
      quantity: oi.quantity,
      unitPrice: oi.unitPrice,
      currency: oi.currency,
    };
  }));

  const rawTickets = await db.select().from(ticketsTable).where(eq(ticketsTable.orderId, id));
  const tickets = await Promise.all(rawTickets.map(async (t) => {
    const [tt] = await db.select().from(ticketTypesTable).where(eq(ticketTypesTable.id, t.ticketTypeId)).limit(1);
    const [ev] = tt ? await db.select().from(eventsTable).where(eq(eventsTable.id, tt.eventId)).limit(1) : [];
    return {
      ...t,
      eventTitle: ev?.title ?? "Unknown",
      ticketTypeName: tt?.name ?? "Ticket",
      eventDate: ev?.date.toISOString() ?? new Date().toISOString(),
      eventVenue: ev?.venue ?? "",
      eventImageUrl: ev?.imageUrl ?? null,
    };
  }));

  res.json(formatOrder(order, items, tickets));
});

export default router;
