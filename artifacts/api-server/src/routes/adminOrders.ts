import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
  count,
} from "drizzle-orm";
import {
  db,
  usersTable,
  eventsTable,
  ordersTable,
  orderItemsTable,
  orderDisputesTable,
  orderRefundsTable,
  ticketTypesTable,
  ticketsTable,
  ticketPdfDownloadsTable,
  adminAuditLogsTable,
  type Order,
} from "@workspace/db";
import { getAdminFromRequest, requireAdmin } from "../lib/adminAuth";
import {
  decrementSeatsForPaidOrder,
  incrementSeatsForCancelledOrder,
} from "../lib/decrementEventSeats";
import { generateTicketQrCode } from "../lib/ticketQr";
import {
  creditOrganizersFromPaidOrder,
  debitOrganizersForRefundedOrder,
} from "../lib/walletLedger";

const router: IRouter = Router();

const MIGRATION_HINT =
  "Schéma DB incomplet — exécutez supabase/migrations/add_admin_order_moderation.sql";

const ORDER_STATUSES = [
  "pending",
  "paid",
  "failed",
  "cancelled",
  "refunded",
  "refund_pending",
  "partially_refunded",
] as const;

const DISPUTE_CATEGORIES = ["payment", "ticket", "fraud", "support"] as const;
const TICKET_ACTIONS = ["invalidate", "block", "reissue", "restore"] as const;

function isMissingSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const lower = message.toLowerCase();
  return (
    lower.includes("dispute_status") ||
    lower.includes("refund_status") ||
    lower.includes("order_disputes") ||
    lower.includes("order_refunds") ||
    lower.includes("admin_notes") ||
    lower.includes("column") ||
    lower.includes("does not exist")
  );
}

function asyncRoute(
  handler: (req: Request, res: Response) => Promise<void>,
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, _next) => {
    void handler(req, res).catch((error: unknown) => {
      if (res.headersSent) return;
      if (isMissingSchemaError(error)) {
        res.status(503).json({ error: MIGRATION_HINT });
        return;
      }
      const message = error instanceof Error ? error.message : "Internal server error";
      res.status(500).json({ error: message });
    });
  };
}

async function writeAudit(
  adminEmail: string,
  targetUserId: number | null,
  action: string,
  reason?: string | null,
  metadata: Record<string, unknown> = {},
) {
  await db.insert(adminAuditLogsTable).values({
    adminEmail,
    targetUserId,
    action,
    reason: reason ?? null,
    metadata,
  });
}

function parseId(raw: string | string[] | undefined): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = Number(value);
  return Number.isFinite(id) && id > 0 ? id : null;
}

function requireReason(body: unknown): string | null {
  const reason = String((body as { reason?: unknown })?.reason ?? "").trim();
  return reason || null;
}

async function getOrderContext(orderId: number) {
  const eventRows = await db
    .select({
      eventId: eventsTable.id,
      eventTitle: eventsTable.title,
      organizerId: eventsTable.organizerId,
      ticketTypeId: ticketTypesTable.id,
      ticketTypeName: ticketTypesTable.name,
    })
    .from(orderItemsTable)
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
    .where(eq(orderItemsTable.orderId, orderId));

  const eventsMap = new Map<number, { id: number; title: string; organizerId: number | null }>();
  const organizers = new Map<number, number>();
  for (const row of eventRows) {
    eventsMap.set(row.eventId, {
      id: row.eventId,
      title: row.eventTitle,
      organizerId: row.organizerId,
    });
    if (row.organizerId != null) organizers.set(row.organizerId, row.organizerId);
  }

  return {
    events: [...eventsMap.values()],
    organizerIds: [...organizers.keys()],
    eventTitles: [...eventsMap.values()].map((e) => e.title),
  };
}

function serializeOrderListItem(
  order: Order,
  extras: {
    buyerName?: string | null;
    buyerEmail?: string | null;
    eventTitles?: string[];
    ticketCount?: number;
    organizerId?: number | null;
  } = {},
) {
  return {
    id: order.id,
    status: order.status,
    total: order.total,
    currency: order.currency,
    paymentMethod: order.paymentMethod,
    holderName: order.holderName,
    holderEmail: order.holderEmail,
    holderPhone: order.holderPhone,
    transactionId: order.transactionId,
    userId: order.userId,
    buyerName: extras.buyerName ?? null,
    buyerEmail: extras.buyerEmail ?? null,
    disputeStatus: order.disputeStatus,
    refundStatus: order.refundStatus,
    refundAmount: order.refundAmount,
    eventTitles: extras.eventTitles ?? [],
    ticketCount: extras.ticketCount ?? 0,
    organizerId: extras.organizerId ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

async function cancelValidTickets(orderId: number) {
  await db
    .update(ticketsTable)
    .set({ status: "cancelled" })
    .where(and(eq(ticketsTable.orderId, orderId), eq(ticketsTable.status, "valid")));
}

router.get(
  "/admin/orders/badges",
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const [pendingRow] = await db
      .select({ value: count() })
      .from(ordersTable)
      .where(eq(ordersTable.status, "pending"));

    const [disputedRow] = await db
      .select({ value: count() })
      .from(ordersTable)
      .where(eq(ordersTable.disputeStatus, "open"));

    const [refundRow] = await db
      .select({ value: count() })
      .from(ordersTable)
      .where(inArray(ordersTable.refundStatus, ["requested", "approved"]));

    const pending = Number(pendingRow?.value ?? 0);
    const disputed = Number(disputedRow?.value ?? 0);
    const refundPending = Number(refundRow?.value ?? 0);

    res.json({
      pending,
      disputed,
      refundPending,
      attention: pending + disputed + refundPending,
    });
  }),
);

router.get(
  "/admin/orders",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const status = String(req.query.status ?? "").trim();
    const paymentMethod = String(req.query.paymentMethod ?? "").trim();
    const disputeStatus = String(req.query.disputeStatus ?? "").trim();
    const refundStatus = String(req.query.refundStatus ?? "").trim();
    const from = String(req.query.from ?? "").trim();
    const to = String(req.query.to ?? "").trim();
    const eventId = parseId(String(req.query.eventId ?? ""));
    const organizerId = parseId(String(req.query.organizerId ?? ""));
    const userId = parseId(String(req.query.userId ?? ""));
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const conditions = [];

    if (status && status !== "all") {
      conditions.push(eq(ordersTable.status, status));
    }
    if (paymentMethod && paymentMethod !== "all") {
      conditions.push(eq(ordersTable.paymentMethod, paymentMethod));
    }
    if (disputeStatus && disputeStatus !== "all") {
      conditions.push(eq(ordersTable.disputeStatus, disputeStatus));
    }
    if (refundStatus && refundStatus !== "all") {
      conditions.push(eq(ordersTable.refundStatus, refundStatus));
    }
    if (userId) {
      conditions.push(eq(ordersTable.userId, userId));
    }
    if (from) {
      const d = new Date(from);
      if (!Number.isNaN(d.getTime())) conditions.push(gte(ordersTable.createdAt, d));
    }
    if (to) {
      const d = new Date(to);
      if (!Number.isNaN(d.getTime())) {
        d.setHours(23, 59, 59, 999);
        conditions.push(lte(ordersTable.createdAt, d));
      }
    }

    if (q) {
      const asId = Number(q);
      const qPattern = `%${q}%`;
      const qConds = [
        ilike(ordersTable.holderEmail, qPattern),
        ilike(ordersTable.holderName, qPattern),
        ilike(ordersTable.holderPhone, qPattern),
        ilike(ordersTable.transactionId, qPattern),
        ilike(usersTable.email, qPattern),
        ilike(usersTable.name, qPattern),
      ];
      if (Number.isFinite(asId) && asId > 0) {
        qConds.push(eq(ordersTable.id, asId));
        qConds.push(eq(ordersTable.userId, asId));
      }
      conditions.push(or(...qConds));
    }

    let eventFilteredIds: number[] | null = null;
    if (eventId || organizerId) {
      const joinConds = [];
      if (eventId) joinConds.push(eq(ticketTypesTable.eventId, eventId));
      if (organizerId) joinConds.push(eq(eventsTable.organizerId, organizerId));

      const rows = await db
        .selectDistinct({ orderId: orderItemsTable.orderId })
        .from(orderItemsTable)
        .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
        .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
        .where(and(...joinConds));

      eventFilteredIds = rows.map((r) => r.orderId);
      if (eventFilteredIds.length === 0) {
        res.json([]);
        return;
      }
      conditions.push(inArray(ordersTable.id, eventFilteredIds));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await db
      .select({
        order: ordersTable,
        buyerName: usersTable.name,
        buyerEmail: usersTable.email,
      })
      .from(ordersTable)
      .leftJoin(usersTable, eq(ordersTable.userId, usersTable.id))
      .where(whereClause)
      .orderBy(desc(ordersTable.createdAt))
      .limit(limit)
      .offset(offset);

    const orderIds = rows.map((r) => r.order.id);
    const eventTitlesByOrder = new Map<number, string[]>();
    const organizerByOrder = new Map<number, number | null>();
    const ticketCountByOrder = new Map<number, number>();

    if (orderIds.length > 0) {
      const eventRows = await db
        .select({
          orderId: orderItemsTable.orderId,
          eventTitle: eventsTable.title,
          organizerId: eventsTable.organizerId,
        })
        .from(orderItemsTable)
        .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
        .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
        .where(inArray(orderItemsTable.orderId, orderIds));

      for (const row of eventRows) {
        const list = eventTitlesByOrder.get(row.orderId) ?? [];
        if (!list.includes(row.eventTitle)) list.push(row.eventTitle);
        eventTitlesByOrder.set(row.orderId, list);
        if (!organizerByOrder.has(row.orderId) && row.organizerId != null) {
          organizerByOrder.set(row.orderId, row.organizerId);
        }
      }

      const ticketRows = await db
        .select({
          orderId: ticketsTable.orderId,
          value: count(),
        })
        .from(ticketsTable)
        .where(inArray(ticketsTable.orderId, orderIds))
        .groupBy(ticketsTable.orderId);

      for (const row of ticketRows) {
        ticketCountByOrder.set(row.orderId, Number(row.value));
      }
    }

    res.json(
      rows.map(({ order, buyerName, buyerEmail }) =>
        serializeOrderListItem(order, {
          buyerName,
          buyerEmail,
          eventTitles: eventTitlesByOrder.get(order.id) ?? [],
          ticketCount: ticketCountByOrder.get(order.id) ?? 0,
          organizerId: organizerByOrder.get(order.id) ?? null,
        }),
      ),
    );
  }),
);

router.get(
  "/admin/orders/:id",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid order id" });
      return;
    }

    const [row] = await db
      .select({
        order: ordersTable,
        buyer: usersTable,
      })
      .from(ordersTable)
      .leftJoin(usersTable, eq(ordersTable.userId, usersTable.id))
      .where(eq(ordersTable.id, id))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: "Order not found" });
      return;
    }

    const { order, buyer } = row;

    const items = await db
      .select({
        id: orderItemsTable.id,
        quantity: orderItemsTable.quantity,
        unitPrice: orderItemsTable.unitPrice,
        currency: orderItemsTable.currency,
        ticketTypeId: orderItemsTable.ticketTypeId,
        ticketTypeName: ticketTypesTable.name,
        eventId: eventsTable.id,
        eventTitle: eventsTable.title,
        organizerId: eventsTable.organizerId,
        createdAt: orderItemsTable.createdAt,
      })
      .from(orderItemsTable)
      .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
      .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
      .where(eq(orderItemsTable.orderId, id));

    const tickets = await db
      .select({
        id: ticketsTable.id,
        ticketTypeId: ticketsTable.ticketTypeId,
        ticketTypeName: ticketTypesTable.name,
        eventId: eventsTable.id,
        eventTitle: eventsTable.title,
        holderName: ticketsTable.holderName,
        holderEmail: ticketsTable.holderEmail,
        qrCode: ticketsTable.qrCode,
        status: ticketsTable.status,
        price: ticketsTable.price,
        currency: ticketsTable.currency,
        createdAt: ticketsTable.createdAt,
        updatedAt: ticketsTable.updatedAt,
      })
      .from(ticketsTable)
      .innerJoin(ticketTypesTable, eq(ticketsTable.ticketTypeId, ticketTypesTable.id))
      .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
      .where(eq(ticketsTable.orderId, id))
      .orderBy(desc(ticketsTable.createdAt));

    const ticketIds = tickets.map((t) => t.id);
    const pdfDownloads =
      ticketIds.length > 0
        ? await db
            .select({
              id: ticketPdfDownloadsTable.id,
              ticketId: ticketPdfDownloadsTable.ticketId,
              eventId: ticketPdfDownloadsTable.eventId,
              downloadedAt: ticketPdfDownloadsTable.downloadedAt,
            })
            .from(ticketPdfDownloadsTable)
            .where(inArray(ticketPdfDownloadsTable.ticketId, ticketIds))
            .orderBy(desc(ticketPdfDownloadsTable.downloadedAt))
            .limit(50)
        : [];

    const disputes = await db
      .select()
      .from(orderDisputesTable)
      .where(eq(orderDisputesTable.orderId, id))
      .orderBy(desc(orderDisputesTable.createdAt));

    const refunds = await db
      .select()
      .from(orderRefundsTable)
      .where(eq(orderRefundsTable.orderId, id))
      .orderBy(desc(orderRefundsTable.createdAt));

    const organizerIds = [
      ...new Set(items.map((i) => i.organizerId).filter((v): v is number => v != null)),
    ];
    const organizers =
      organizerIds.length > 0
        ? await db
            .select({
              id: usersTable.id,
              name: usersTable.name,
              email: usersTable.email,
              phone: usersTable.phone,
              organizerStatus: usersTable.organizerStatus,
            })
            .from(usersTable)
            .where(inArray(usersTable.id, organizerIds))
        : [];

    const eventsMap = new Map<
      number,
      { id: number; title: string; organizerId: number | null; date: string }
    >();
    for (const item of items) {
      if (!eventsMap.has(item.eventId)) {
        const [ev] = await db
          .select({ date: eventsTable.date })
          .from(eventsTable)
          .where(eq(eventsTable.id, item.eventId))
          .limit(1);
        eventsMap.set(item.eventId, {
          id: item.eventId,
          title: item.eventTitle,
          organizerId: item.organizerId,
          date: ev?.date?.toISOString() ?? "",
        });
      }
    }

    const auditLogs = await db
      .select()
      .from(adminAuditLogsTable)
      .where(
        or(
          sql`(${adminAuditLogsTable.metadata}->>'orderId')::int = ${id}`,
          and(
            eq(adminAuditLogsTable.targetUserId, order.userId ?? -1),
            sql`${adminAuditLogsTable.action} LIKE 'order_%'`,
          ),
        ),
      )
      .orderBy(desc(adminAuditLogsTable.createdAt))
      .limit(60);

    const timeline: Array<{
      at: string;
      type: string;
      label: string;
      meta?: Record<string, unknown>;
    }> = [
      {
        at: order.createdAt.toISOString(),
        type: "order_created",
        label: "Commande créée",
      },
    ];

    if (order.transactionId) {
      timeline.push({
        at: order.updatedAt.toISOString(),
        type: "payment",
        label: `Paiement · ${order.status}`,
        meta: { transactionId: order.transactionId, paymentMethod: order.paymentMethod },
      });
    }

    for (const d of disputes) {
      timeline.push({
        at: d.createdAt.toISOString(),
        type: "dispute",
        label: `Litige ${d.status} · ${d.category}`,
        meta: { reason: d.reason },
      });
      if (d.closedAt) {
        timeline.push({
          at: d.closedAt.toISOString(),
          type: "dispute_closed",
          label: "Litige clôturé",
        });
      }
    }

    for (const r of refunds) {
      timeline.push({
        at: r.createdAt.toISOString(),
        type: "refund",
        label: `Remboursement ${r.status}`,
        meta: { amount: r.amount, currency: r.currency },
      });
    }

    for (const t of tickets.filter((t) => t.status === "used")) {
      timeline.push({
        at: t.updatedAt.toISOString(),
        type: "scan",
        label: `Billet #${t.id} scanné`,
        meta: { ticketId: t.id },
      });
    }

    for (const log of auditLogs) {
      timeline.push({
        at: log.createdAt.toISOString(),
        type: "audit",
        label: log.action,
        meta: { adminEmail: log.adminEmail, reason: log.reason },
      });
    }

    timeline.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

    const ticketStats = {
      total: tickets.length,
      valid: tickets.filter((t) => t.status === "valid").length,
      used: tickets.filter((t) => t.status === "used").length,
      cancelled: tickets.filter((t) => t.status === "cancelled").length,
      blocked: tickets.filter((t) => t.status === "blocked").length,
      transferred: tickets.filter((t) => t.status === "transferred").length,
    };

    res.json({
      order: serializeOrderListItem(order, {
        buyerName: buyer?.name ?? null,
        buyerEmail: buyer?.email ?? null,
        eventTitles: [...eventsMap.values()].map((e) => e.title),
        ticketCount: tickets.length,
        organizerId: organizers[0]?.id ?? null,
      }),
      adminNotes: order.adminNotes,
      buyer: buyer
        ? {
            id: buyer.id,
            name: buyer.name,
            email: buyer.email,
            phone: buyer.phone,
            accountStatus: buyer.accountStatus,
            flaggedDispute: buyer.flaggedDispute,
            flaggedFraud: buyer.flaggedFraud,
            purchaseBlocked: buyer.purchaseBlocked,
          }
        : null,
      events: [...eventsMap.values()],
      organizers,
      items: items.map((i) => ({
        id: i.id,
        ticketTypeId: i.ticketTypeId,
        ticketTypeName: i.ticketTypeName,
        eventId: i.eventId,
        eventTitle: i.eventTitle,
        organizerId: i.organizerId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        currency: i.currency,
        lineTotal: i.quantity * i.unitPrice,
        createdAt: i.createdAt.toISOString(),
      })),
      tickets: tickets.map((t) => ({
        id: t.id,
        ticketTypeId: t.ticketTypeId,
        ticketTypeName: t.ticketTypeName,
        eventId: t.eventId,
        eventTitle: t.eventTitle,
        holderName: t.holderName,
        holderEmail: t.holderEmail,
        qrCode: t.qrCode,
        status: t.status,
        price: t.price,
        currency: t.currency,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      })),
      ticketStats,
      pdfDownloads: pdfDownloads.map((d) => ({
        id: d.id,
        ticketId: d.ticketId,
        eventId: d.eventId,
        downloadedAt: d.downloadedAt.toISOString(),
      })),
      disputes: disputes.map((d) => ({
        id: d.id,
        category: d.category,
        status: d.status,
        reason: d.reason,
        escalateDispute: d.escalateDispute,
        escalateFraud: d.escalateFraud,
        openedBy: d.openedBy,
        closedBy: d.closedBy,
        createdAt: d.createdAt.toISOString(),
        closedAt: d.closedAt?.toISOString() ?? null,
      })),
      refunds: refunds.map((r) => ({
        id: r.id,
        amount: r.amount,
        currency: r.currency,
        status: r.status,
        reason: r.reason,
        requestedBy: r.requestedBy,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      timeline: timeline.slice(0, 80),
      auditLogs: auditLogs.map((l) => ({
        id: l.id,
        adminEmail: l.adminEmail,
        action: l.action,
        reason: l.reason,
        metadata: l.metadata,
        createdAt: l.createdAt.toISOString(),
      })),
    });
  }),
);

router.patch(
  "/admin/orders/:id/status",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid order id" });
      return;
    }

    const admin = getAdminFromRequest(req)!;
    const status = String(req.body?.status ?? "").trim();
    const reason = requireReason(req.body);

    if (!ORDER_STATUSES.includes(status as (typeof ORDER_STATUSES)[number])) {
      res.status(400).json({
        error: `status must be one of: ${ORDER_STATUSES.join(", ")}`,
      });
      return;
    }
    if (!reason) {
      res.status(400).json({ error: "reason required" });
      return;
    }

    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, id)).limit(1);
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }

    const previous = order.status;
    if (previous === status) {
      res.json(serializeOrderListItem(order));
      return;
    }

    const wasPaid = previous === "paid";
    const becomesPaid = status === "paid";
    const releasesSeats =
      wasPaid && (status === "cancelled" || status === "refunded" || status === "failed");
    const cancelsTickets =
      status === "cancelled" || status === "refunded" || status === "failed";

    await db.update(ordersTable).set({ status }).where(eq(ordersTable.id, id));

    if (becomesPaid && !wasPaid) {
      await decrementSeatsForPaidOrder(id);
      try {
        await creditOrganizersFromPaidOrder(id);
      } catch {
        // ledger optionnel si migration absente
      }
    }
    if (releasesSeats) {
      await incrementSeatsForCancelledOrder(id);
      await cancelValidTickets(id);
    } else if (cancelsTickets) {
      await cancelValidTickets(id);
    }

    await writeAudit(admin.email, order.userId, `order_status:${status}`, reason, {
      orderId: id,
      previous,
      transactionId: order.transactionId,
    });

    const [updated] = await db.select().from(ordersTable).where(eq(ordersTable.id, id)).limit(1);
    const ctx = await getOrderContext(id);
    res.json(
      serializeOrderListItem(updated!, {
        eventTitles: ctx.eventTitles,
        organizerId: ctx.organizerIds[0] ?? null,
      }),
    );
  }),
);

router.post(
  "/admin/orders/:id/sync-payment",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid order id" });
      return;
    }

    const admin = getAdminFromRequest(req)!;
    const reason = requireReason(req.body) ?? "Sync PSP";

    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, id)).limit(1);
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }

    if (!order.transactionId) {
      res.status(400).json({ error: "No transactionId on this order" });
      return;
    }

    // Simulation PSP : si la commande est encore pending avec un transactionId, on confirme paid
    let pspStatus: "pending" | "paid" | "failed" | "refunded" = "pending";
    let applied = false;

    if (order.status === "paid") {
      pspStatus = "paid";
    } else if (order.status === "refunded" || order.refundStatus === "completed") {
      pspStatus = "refunded";
    } else if (order.status === "failed") {
      pspStatus = "failed";
    } else if (order.status === "pending" && order.transactionId) {
      pspStatus = "paid";
      await db
        .update(ordersTable)
        .set({ status: "paid" })
        .where(eq(ordersTable.id, id));
      await decrementSeatsForPaidOrder(id);
      applied = true;
    }

    await writeAudit(admin.email, order.userId, "order_sync_payment", reason, {
      orderId: id,
      transactionId: order.transactionId,
      pspStatus,
      applied,
      previousStatus: order.status,
    });

    const [updated] = await db.select().from(ordersTable).where(eq(ordersTable.id, id)).limit(1);
    res.json({
      order: serializeOrderListItem(updated!),
      pspStatus,
      applied,
      transactionId: order.transactionId,
      message: applied
        ? "État PSP synchronisé — commande marquée payée"
        : `État PSP actuel : ${pspStatus}`,
    });
  }),
);

router.post(
  "/admin/orders/:id/dispute",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid order id" });
      return;
    }

    const admin = getAdminFromRequest(req)!;
    const action = String(req.body?.action ?? "open").trim(); // open | close
    const reason = requireReason(req.body);
    const category = String(req.body?.category ?? "support").trim();
    const escalateDispute = Boolean(req.body?.escalateDispute);
    const escalateFraud = Boolean(req.body?.escalateFraud);

    if (!reason) {
      res.status(400).json({ error: "reason required" });
      return;
    }
    if (action !== "open" && action !== "close") {
      res.status(400).json({ error: "action must be open or close" });
      return;
    }
    if (
      action === "open" &&
      !DISPUTE_CATEGORIES.includes(category as (typeof DISPUTE_CATEGORIES)[number])
    ) {
      res.status(400).json({
        error: `category must be one of: ${DISPUTE_CATEGORIES.join(", ")}`,
      });
      return;
    }

    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, id)).limit(1);
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }

    if (action === "open") {
      if (order.disputeStatus === "open") {
        res.status(400).json({ error: "A dispute is already open on this order" });
        return;
      }

      const [dispute] = await db
        .insert(orderDisputesTable)
        .values({
          orderId: id,
          category,
          status: "open",
          reason,
          escalateDispute,
          escalateFraud,
          openedBy: admin.email,
        })
        .returning();

      await db
        .update(ordersTable)
        .set({ disputeStatus: "open" })
        .where(eq(ordersTable.id, id));

      if (order.userId && (escalateDispute || escalateFraud || category === "fraud")) {
        const flagUpdates: Partial<{ flaggedDispute: boolean; flaggedFraud: boolean }> = {};
        if (escalateDispute || category === "fraud") flagUpdates.flaggedDispute = true;
        if (escalateFraud || category === "fraud") flagUpdates.flaggedFraud = true;
        if (Object.keys(flagUpdates).length > 0) {
          await db.update(usersTable).set(flagUpdates).where(eq(usersTable.id, order.userId));
        }
      }

      await writeAudit(admin.email, order.userId, "order_dispute:open", reason, {
        orderId: id,
        category,
        escalateDispute,
        escalateFraud,
        disputeId: dispute.id,
      });

      res.json({
        ok: true,
        dispute: {
          id: dispute.id,
          category: dispute.category,
          status: dispute.status,
          reason: dispute.reason,
          createdAt: dispute.createdAt.toISOString(),
        },
      });
      return;
    }

    // close
    const [openDispute] = await db
      .select()
      .from(orderDisputesTable)
      .where(and(eq(orderDisputesTable.orderId, id), eq(orderDisputesTable.status, "open")))
      .orderBy(desc(orderDisputesTable.createdAt))
      .limit(1);

    if (!openDispute) {
      res.status(400).json({ error: "No open dispute on this order" });
      return;
    }

    const [closed] = await db
      .update(orderDisputesTable)
      .set({
        status: "closed",
        closedBy: admin.email,
        closedAt: new Date(),
      })
      .where(eq(orderDisputesTable.id, openDispute.id))
      .returning();

    await db
      .update(ordersTable)
      .set({ disputeStatus: "closed" })
      .where(eq(ordersTable.id, id));

    await writeAudit(admin.email, order.userId, "order_dispute:close", reason, {
      orderId: id,
      disputeId: closed.id,
    });

    res.json({
      ok: true,
      dispute: {
        id: closed.id,
        category: closed.category,
        status: closed.status,
        reason: closed.reason,
        closedAt: closed.closedAt?.toISOString() ?? null,
      },
    });
  }),
);

router.patch(
  "/admin/orders/:id/tickets/:ticketId",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const ticketId = parseId(req.params.ticketId);
    if (!id || !ticketId) {
      res.status(400).json({ error: "Invalid ids" });
      return;
    }

    const admin = getAdminFromRequest(req)!;
    const action = String(req.body?.action ?? "").trim();
    const reason = requireReason(req.body);

    if (!TICKET_ACTIONS.includes(action as (typeof TICKET_ACTIONS)[number])) {
      res.status(400).json({
        error: `action must be one of: ${TICKET_ACTIONS.join(", ")}`,
      });
      return;
    }
    if (!reason) {
      res.status(400).json({ error: "reason required" });
      return;
    }

    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, id)).limit(1);
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }

    const [ticket] = await db
      .select()
      .from(ticketsTable)
      .where(and(eq(ticketsTable.id, ticketId), eq(ticketsTable.orderId, id)))
      .limit(1);

    if (!ticket) {
      res.status(404).json({ error: "Ticket not found on this order" });
      return;
    }

    let resultTicket = ticket;
    let reissued: typeof ticket | null = null;

    if (action === "invalidate") {
      const [updated] = await db
        .update(ticketsTable)
        .set({ status: "cancelled" })
        .where(eq(ticketsTable.id, ticketId))
        .returning();
      resultTicket = updated;
    } else if (action === "block") {
      const [updated] = await db
        .update(ticketsTable)
        .set({ status: "blocked" })
        .where(eq(ticketsTable.id, ticketId))
        .returning();
      resultTicket = updated;
    } else if (action === "restore") {
      if (ticket.status !== "blocked" && ticket.status !== "cancelled") {
        res.status(400).json({ error: "Only blocked or cancelled tickets can be restored" });
        return;
      }
      const [updated] = await db
        .update(ticketsTable)
        .set({ status: "valid" })
        .where(eq(ticketsTable.id, ticketId))
        .returning();
      resultTicket = updated;
    } else if (action === "reissue") {
      await db
        .update(ticketsTable)
        .set({ status: "cancelled" })
        .where(eq(ticketsTable.id, ticketId));

      const qrCode = generateTicketQrCode(id, ticket.ticketTypeId);
      const [created] = await db
        .insert(ticketsTable)
        .values({
          orderId: id,
          ticketTypeId: ticket.ticketTypeId,
          holderName: ticket.holderName,
          holderEmail: ticket.holderEmail,
          qrCode,
          status: "valid",
          price: ticket.price,
          currency: ticket.currency,
        })
        .returning();
      reissued = created;
      resultTicket = created;
    }

    await writeAudit(admin.email, order.userId, `order_ticket:${action}`, reason, {
      orderId: id,
      ticketId,
      previousStatus: ticket.status,
      newStatus: resultTicket.status,
      reissuedTicketId: reissued?.id ?? null,
    });

    res.json({
      ok: true,
      ticket: {
        id: resultTicket.id,
        status: resultTicket.status,
        qrCode: resultTicket.qrCode,
        holderName: resultTicket.holderName,
        holderEmail: resultTicket.holderEmail,
      },
      reissued: reissued
        ? {
            id: reissued.id,
            status: reissued.status,
            qrCode: reissued.qrCode,
          }
        : null,
    });
  }),
);

router.post(
  "/admin/orders/:id/refund",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid order id" });
      return;
    }

    const admin = getAdminFromRequest(req)!;
    const reason = requireReason(req.body);
    if (!reason) {
      res.status(400).json({ error: "reason required" });
      return;
    }

    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, id)).limit(1);
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }

    if (order.status === "refunded" || order.refundStatus === "completed") {
      res.status(400).json({ error: "Order already fully refunded" });
      return;
    }

    const [activeRefund] = await db
      .select()
      .from(orderRefundsTable)
      .where(
        and(
          eq(orderRefundsTable.orderId, id),
          inArray(orderRefundsTable.status, ["requested", "approved"]),
        ),
      )
      .limit(1);

    if (activeRefund) {
      res.status(400).json({
        error: "A refund is already in progress — approve or complete it first",
        refundId: activeRefund.id,
      });
      return;
    }

    const amountRaw = req.body?.amount;
    const amount =
      amountRaw === undefined || amountRaw === null || amountRaw === ""
        ? order.total
        : Number(amountRaw);

    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: "Invalid refund amount" });
      return;
    }
    if (amount > order.total + 0.001) {
      res.status(400).json({ error: "Refund amount exceeds order total" });
      return;
    }

    const complete = Boolean(req.body?.complete);
    const approve = Boolean(req.body?.approve) || complete;
    const refundStatus = complete ? "completed" : approve ? "approved" : "requested";
    const isPartial = amount < order.total - 0.001;

    const [refund] = await db
      .insert(orderRefundsTable)
      .values({
        orderId: id,
        amount,
        currency: order.currency,
        status: refundStatus,
        reason,
        requestedBy: admin.email,
      })
      .returning();

    const orderUpdates: Partial<Order> = {
      refundStatus,
      refundAmount: amount,
    };

    if (complete) {
      orderUpdates.status = isPartial ? "partially_refunded" : "refunded";
      if (order.status === "paid") {
        await incrementSeatsForCancelledOrder(id);
      }
      await cancelValidTickets(id);
      try {
        await debitOrganizersForRefundedOrder(id, refund.id, amount);
      } catch {
        /* non bloquant */
      }
    } else if (approve) {
      orderUpdates.status = "refund_pending";
    }

    await db.update(ordersTable).set(orderUpdates).where(eq(ordersTable.id, id));

    await writeAudit(admin.email, order.userId, `order_refund:${refundStatus}`, reason, {
      orderId: id,
      refundId: refund.id,
      amount,
      partial: isPartial,
      walletClawback: complete,
    });

    res.json({
      ok: true,
      refund: {
        id: refund.id,
        amount: refund.amount,
        currency: refund.currency,
        status: refund.status,
        reason: refund.reason,
        createdAt: refund.createdAt.toISOString(),
      },
      orderStatus: orderUpdates.status ?? order.status,
      refundStatus,
    });
  }),
);

router.patch(
  "/admin/orders/:id/refunds/:refundId",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const refundId = parseId(req.params.refundId);
    if (!id || !refundId) {
      res.status(400).json({ error: "Invalid ids" });
      return;
    }

    const admin = getAdminFromRequest(req)!;
    const status = String(req.body?.status ?? "").trim();
    const reason = requireReason(req.body);

    if (!["approved", "completed", "requested"].includes(status)) {
      res.status(400).json({ error: "status must be requested, approved or completed" });
      return;
    }
    if (!reason) {
      res.status(400).json({ error: "reason required" });
      return;
    }

    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, id)).limit(1);
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }

    const [refund] = await db
      .select()
      .from(orderRefundsTable)
      .where(and(eq(orderRefundsTable.id, refundId), eq(orderRefundsTable.orderId, id)))
      .limit(1);

    if (!refund) {
      res.status(404).json({ error: "Refund not found" });
      return;
    }

    if (refund.status === "completed") {
      res.status(400).json({ error: "Refund already completed" });
      return;
    }

    const [updated] = await db
      .update(orderRefundsTable)
      .set({ status })
      .where(eq(orderRefundsTable.id, refundId))
      .returning();

    const isPartial = refund.amount < order.total - 0.001;
    const orderUpdates: Partial<Order> = {
      refundStatus: status,
      refundAmount: refund.amount,
    };

    if (status === "completed") {
      orderUpdates.status = isPartial ? "partially_refunded" : "refunded";
      if (order.status === "paid" || order.status === "refund_pending") {
        await incrementSeatsForCancelledOrder(id);
      }
      await cancelValidTickets(id);
      try {
        await debitOrganizersForRefundedOrder(id, refundId, refund.amount);
      } catch {
        /* non bloquant */
      }
    } else if (status === "approved") {
      orderUpdates.status = "refund_pending";
    }

    await db.update(ordersTable).set(orderUpdates).where(eq(ordersTable.id, id));

    await writeAudit(admin.email, order.userId, `order_refund:${status}`, reason, {
      orderId: id,
      refundId,
      amount: refund.amount,
      walletClawback: status === "completed",
    });

    res.json({
      ok: true,
      refund: {
        id: updated.id,
        amount: updated.amount,
        status: updated.status,
        currency: updated.currency,
      },
    });
  }),
);

router.patch(
  "/admin/orders/:id/notes",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid order id" });
      return;
    }

    const admin = getAdminFromRequest(req)!;
    const notes = String(req.body?.notes ?? "");

    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, id)).limit(1);
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }

    await db.update(ordersTable).set({ adminNotes: notes || null }).where(eq(ordersTable.id, id));
    await writeAudit(admin.email, order.userId, "order_notes:update", null, {
      orderId: id,
    });

    res.json({ ok: true, adminNotes: notes || null });
  }),
);

export default router;
