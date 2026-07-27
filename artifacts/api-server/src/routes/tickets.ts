import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, ticketsTable, ticketTypesTable, eventsTable, ordersTable, ticketPdfDownloadsTable } from "@workspace/db";
import { getUserIdFromRequest } from "./auth";
import { MAX_TICKET_TRANSFERS, transferTicketsControlled } from "../lib/ticketTransfer";

const router: IRouter = Router();

async function formatTicket(t: typeof ticketsTable.$inferSelect) {
  const [tt] = await db.select().from(ticketTypesTable).where(eq(ticketTypesTable.id, t.ticketTypeId)).limit(1);
  const [ev] = tt ? await db.select().from(eventsTable).where(eq(eventsTable.id, tt.eventId)).limit(1) : [];
  const transferCount = t.transferCount ?? 0;
  const transfersEnabled = ev?.transfersEnabled ?? true;
  const lockHours = ev?.transferLockHours ?? 6;
  const eventDate = ev?.date ?? new Date();
  const lockAt = new Date(eventDate.getTime() - lockHours * 60 * 60 * 1000);
  const withinLockWindow = Date.now() >= lockAt.getTime();

  return {
    id: t.id,
    orderId: t.orderId,
    ticketTypeId: t.ticketTypeId,
    eventId: tt?.eventId ?? 0,
    eventTitle: ev?.title ?? "Unknown Event",
    eventImageUrl: ev?.imageUrl ?? null,
    ticketTypeName: tt?.name ?? "Ticket",
    holderName: t.holderName,
    holderEmail: t.holderEmail,
    qrCode: t.qrCode,
    status: t.status,
    eventDate: eventDate.toISOString(),
    eventVenue: ev?.venue ?? "",
    price: t.price,
    currency: t.currency,
    createdAt: t.createdAt.toISOString(),
    transferCount,
    maxTransfers: MAX_TICKET_TRANSFERS,
    transfersRemaining: Math.max(0, MAX_TICKET_TRANSFERS - transferCount),
    transferable:
      t.status === "valid" &&
      transfersEnabled &&
      transferCount < MAX_TICKET_TRANSFERS &&
      !withinLockWindow,
  };
}

router.get("/tickets", async (req, res): Promise<void> => {
  const userId = getUserIdFromRequest(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const orders = await db.select().from(ordersTable).where(eq(ordersTable.userId, userId));
  const orderIds = orders.map((o) => o.id);

  if (orderIds.length === 0) { res.json([]); return; }

  const allTickets = [];
  for (const orderId of orderIds) {
    const tickets = await db.select().from(ticketsTable).where(eq(ticketsTable.orderId, orderId));
    allTickets.push(...tickets);
  }

  const result = await Promise.all(allTickets.map(formatTicket));
  res.json(result);
});

/** Transfert groupé — doit être déclaré avant /tickets/:id. */
router.post("/tickets/transfer", async (req, res): Promise<void> => {
  const userId = getUserIdFromRequest(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const { ticketIds, recipientEmail, recipientName } = req.body as {
    ticketIds?: number[];
    recipientEmail?: string;
    recipientName?: string;
  };

  if (!Array.isArray(ticketIds) || ticketIds.length === 0 || !recipientEmail || !recipientName) {
    res.status(400).json({ error: "ticketIds, recipientEmail and recipientName required" });
    return;
  }

  const result = await transferTicketsControlled({
    ticketIds,
    fromUserId: userId,
    recipientEmail,
    recipientName,
  });

  if (result.transferred.length === 0) {
    res.status(400).json({
      error: result.failed[0]?.error ?? "Aucun billet transféré",
      ...result,
    });
    return;
  }

  res.json({
    success: true,
    transferredCount: result.transferred.length,
    failedCount: result.failed.length,
    ...result,
  });
});

router.get("/tickets/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(raw, 10);
  const userId = getUserIdFromRequest(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const [ticket] = await db.select().from(ticketsTable).where(eq(ticketsTable.id, id)).limit(1);
  if (!ticket) { res.status(404).json({ error: "Ticket not found" }); return; }

  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, ticket.orderId)).limit(1);
  if (!order || order.userId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }

  res.json(await formatTicket(ticket));
});

/** Transfert d'un billet (compat OpenAPI existant). */
router.post("/tickets/:id/transfer", async (req, res): Promise<void> => {
  const userId = getUserIdFromRequest(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(raw, 10);
  const { recipientEmail, recipientName } = req.body as {
    recipientEmail?: string;
    recipientName?: string;
  };

  if (!recipientEmail || !recipientName) {
    res.status(400).json({ error: "recipientEmail and recipientName required" });
    return;
  }

  const result = await transferTicketsControlled({
    ticketIds: [id],
    fromUserId: userId,
    recipientEmail,
    recipientName,
  });

  if (result.transferred.length === 0) {
    res.status(400).json({
      error: result.failed[0]?.error ?? "Transfert impossible",
      failed: result.failed,
    });
    return;
  }

  const [newTicket] = await db
    .select()
    .from(ticketsTable)
    .where(eq(ticketsTable.id, result.transferred[0]!.toTicketId))
    .limit(1);

  res.json({
    success: true,
    ...result.transferred[0],
    ticket: newTicket ? await formatTicket(newTicket) : null,
    failed: result.failed,
  });
});

router.post("/tickets/:id/pdf-download", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(raw, 10);
  const userId = getUserIdFromRequest(req);

  const [ticket] = await db.select().from(ticketsTable).where(eq(ticketsTable.id, id)).limit(1);
  if (!ticket) { res.status(404).json({ error: "Ticket not found" }); return; }

  if (userId) {
    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, ticket.orderId)).limit(1);
    if (order && order.userId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }
  }

  const [tt] = await db.select().from(ticketTypesTable).where(eq(ticketTypesTable.id, ticket.ticketTypeId)).limit(1);
  if (!tt) { res.status(404).json({ error: "Ticket type not found" }); return; }

  void db
    .insert(ticketPdfDownloadsTable)
    .values({ ticketId: id, eventId: tt.eventId })
    .catch(() => {});

  res.json({ recorded: true, ticketId: id, eventId: tt.eventId });
});

export default router;
