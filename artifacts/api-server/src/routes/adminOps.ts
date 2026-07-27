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
  sum,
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
  adminAuditLogsTable,
} from "@workspace/db";
import { requireAdmin } from "../lib/adminAuth";

const router: IRouter = Router();

const DEFAULT_COMMISSION_RATE = 0.1;

function isMissingSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const lower = message.toLowerCase();
  return (
    lower.includes("does not exist") ||
    lower.includes("order_disputes") ||
    lower.includes("order_refunds") ||
    lower.includes("admin_audit_logs") ||
    lower.includes("column")
  );
}

function asyncRoute(
  handler: (req: Request, res: Response) => Promise<void>,
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, _next) => {
    void handler(req, res).catch((error: unknown) => {
      if (res.headersSent) return;
      if (isMissingSchemaError(error)) {
        res.status(503).json({
          error: "Schéma DB incomplet — exécutez les migrations admin (orders / audit).",
        });
        return;
      }
      const message = error instanceof Error ? error.message : "Internal server error";
      res.status(500).json({ error: message });
    });
  };
}

function parseId(raw: unknown): number | null {
  const n = typeof raw === "string" ? Number(raw) : typeof raw === "number" ? raw : NaN;
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return n;
}

function parseDateBound(raw: string, endOfDay: boolean): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  if (endOfDay) d.setHours(23, 59, 59, 999);
  else d.setHours(0, 0, 0, 0);
  return d;
}

/** GET /admin/ops/badges — compteurs live ventes / remboursements / litiges */
router.get(
  "/admin/ops/badges",
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const since = new Date();
    since.setHours(0, 0, 0, 0);

    const [refundPendingRow] = await db
      .select({ value: count() })
      .from(orderRefundsTable)
      .where(inArray(orderRefundsTable.status, ["requested", "approved"]));

    const [disputesOpenRow] = await db
      .select({ value: count() })
      .from(orderDisputesTable)
      .where(eq(orderDisputesTable.status, "open"));

    const [salesTodayRow] = await db
      .select({
        paidOrders: sql<number>`count(distinct ${ordersTable.id})`.mapWith(Number),
        grossRevenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(
          Number,
        ),
      })
      .from(orderItemsTable)
      .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
      .where(and(eq(ordersTable.status, "paid"), gte(ordersTable.createdAt, since)));

    const [auditTodayRow] = await db
      .select({ value: count() })
      .from(adminAuditLogsTable)
      .where(gte(adminAuditLogsTable.createdAt, since));

    const refundPending = Number(refundPendingRow?.value ?? 0);
    const disputesOpen = Number(disputesOpenRow?.value ?? 0);

    res.json({
      refundPending,
      disputesOpen,
      salesTodayOrders: Number(salesTodayRow?.paidOrders ?? 0),
      salesTodayRevenue: Number(salesTodayRow?.grossRevenue ?? 0),
      auditToday: Number(auditTodayRow?.value ?? 0),
      attention: refundPending + disputesOpen,
    });
  }),
);

/** GET /admin/sales — surveillance des ventes (par orga / jour / type) */
router.get(
  "/admin/sales",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const fromRaw = String(req.query.from ?? "").trim();
    const toRaw = String(req.query.to ?? "").trim();
    const organizerId = parseId(String(req.query.organizerId ?? ""));
    const eventId = parseId(String(req.query.eventId ?? ""));

    const from =
      parseDateBound(fromRaw, false) ??
      (() => {
        const d = new Date();
        d.setDate(d.getDate() - 29);
        d.setHours(0, 0, 0, 0);
        return d;
      })();
    const to = parseDateBound(toRaw, true) ?? new Date();

    const baseConditions = [
      eq(ordersTable.status, "paid"),
      gte(ordersTable.createdAt, from),
      lte(ordersTable.createdAt, to),
    ];

    if (organizerId) {
      baseConditions.push(eq(eventsTable.organizerId, organizerId));
    }
    if (eventId) {
      baseConditions.push(eq(eventsTable.id, eventId));
    }

    const whereClause = and(...baseConditions);

    const [totals] = await db
      .select({
        paidOrders: sql<number>`count(distinct ${ordersTable.id})`.mapWith(Number),
        ticketsSold: sum(orderItemsTable.quantity).mapWith(Number),
        grossRevenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(
          Number,
        ),
      })
      .from(orderItemsTable)
      .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
      .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
      .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
      .where(whereClause);

    const byOrganizerRows = await db
      .select({
        organizerId: eventsTable.organizerId,
        organizerName: usersTable.name,
        organizerEmail: usersTable.email,
        commissionRate: usersTable.commissionRate,
        paidOrders: sql<number>`count(distinct ${ordersTable.id})`.mapWith(Number),
        ticketsSold: sum(orderItemsTable.quantity).mapWith(Number),
        grossRevenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(
          Number,
        ),
      })
      .from(orderItemsTable)
      .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
      .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
      .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
      .innerJoin(usersTable, eq(eventsTable.organizerId, usersTable.id))
      .where(whereClause)
      .groupBy(
        eventsTable.organizerId,
        usersTable.name,
        usersTable.email,
        usersTable.commissionRate,
      )
      .orderBy(
        desc(sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`)),
      )
      .limit(50);

    const byDayRows = await db
      .select({
        date: sql<string>`to_char(date_trunc('day', ${ordersTable.createdAt}), 'YYYY-MM-DD')`,
        ticketsSold: sum(orderItemsTable.quantity).mapWith(Number),
        grossRevenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(
          Number,
        ),
        paidOrders: sql<number>`count(distinct ${ordersTable.id})`.mapWith(Number),
      })
      .from(orderItemsTable)
      .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
      .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
      .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
      .where(whereClause)
      .groupBy(sql`date_trunc('day', ${ordersTable.createdAt})`)
      .orderBy(sql`date_trunc('day', ${ordersTable.createdAt})`);

    const byTicketTypeRows = await db
      .select({
        ticketTypeId: ticketTypesTable.id,
        ticketTypeName: ticketTypesTable.name,
        eventId: eventsTable.id,
        eventTitle: eventsTable.title,
        organizerId: eventsTable.organizerId,
        ticketsSold: sum(orderItemsTable.quantity).mapWith(Number),
        grossRevenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(
          Number,
        ),
      })
      .from(orderItemsTable)
      .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
      .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
      .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
      .where(whereClause)
      .groupBy(
        ticketTypesTable.id,
        ticketTypesTable.name,
        eventsTable.id,
        eventsTable.title,
        eventsTable.organizerId,
      )
      .orderBy(desc(sum(orderItemsTable.quantity)))
      .limit(40);

    const grossRevenue = Number(totals?.grossRevenue ?? 0);
    const byOrganizer = byOrganizerRows.map((row) => {
      const rate = row.commissionRate ?? DEFAULT_COMMISSION_RATE;
      const gross = Number(row.grossRevenue ?? 0);
      const platformFee = Math.round(gross * rate);
      const organizerNet = Math.max(0, Math.round(gross - platformFee));
      return {
        organizerId: row.organizerId,
        organizerName: row.organizerName,
        organizerEmail: row.organizerEmail,
        commissionRate: rate,
        paidOrders: Number(row.paidOrders ?? 0),
        ticketsSold: Number(row.ticketsSold ?? 0),
        grossRevenue: gross,
        platformFee,
        organizerNet,
      };
    });

    const platformFeeEstimate = byOrganizer.reduce((a, b) => a + b.platformFee, 0);
    const organizerNetEstimate = byOrganizer.reduce((a, b) => a + b.organizerNet, 0);

    res.json({
      from: from.toISOString(),
      to: to.toISOString(),
      currency: "XOF",
      summary: {
        paidOrders: Number(totals?.paidOrders ?? 0),
        ticketsSold: Number(totals?.ticketsSold ?? 0),
        grossRevenue,
        platformFeeEstimate,
        organizerNetEstimate,
      },
      byOrganizer,
      byDay: byDayRows.map((r) => ({
        date: r.date,
        ticketsSold: Number(r.ticketsSold ?? 0),
        grossRevenue: Number(r.grossRevenue ?? 0),
        paidOrders: Number(r.paidOrders ?? 0),
      })),
      byTicketType: byTicketTypeRows.map((r) => ({
        ticketTypeId: r.ticketTypeId,
        ticketTypeName: r.ticketTypeName,
        eventId: r.eventId,
        eventTitle: r.eventTitle,
        organizerId: r.organizerId,
        ticketsSold: Number(r.ticketsSold ?? 0),
        grossRevenue: Number(r.grossRevenue ?? 0),
      })),
    });
  }),
);

/** GET /admin/refunds — file des remboursements */
router.get(
  "/admin/refunds",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const status = String(req.query.status ?? "").trim();
    const q = String(req.query.q ?? "").trim();
    const organizerId = parseId(String(req.query.organizerId ?? ""));
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const conditions = [];
    if (status === "pending") {
      conditions.push(inArray(orderRefundsTable.status, ["requested", "approved"]));
    } else if (status && status !== "all") {
      conditions.push(eq(orderRefundsTable.status, status));
    }
    if (q) {
      const like = `%${q}%`;
      conditions.push(
        or(
          ilike(ordersTable.holderEmail, like),
          ilike(ordersTable.holderName, like),
          sql`${ordersTable.id}::text ilike ${like}`,
          sql`${orderRefundsTable.id}::text ilike ${like}`,
        ),
      );
    }

    let refundRows = await db
      .select({
        id: orderRefundsTable.id,
        orderId: orderRefundsTable.orderId,
        amount: orderRefundsTable.amount,
        currency: orderRefundsTable.currency,
        status: orderRefundsTable.status,
        reason: orderRefundsTable.reason,
        requestedBy: orderRefundsTable.requestedBy,
        createdAt: orderRefundsTable.createdAt,
        updatedAt: orderRefundsTable.updatedAt,
        orderStatus: ordersTable.status,
        orderTotal: ordersTable.total,
        holderName: ordersTable.holderName,
        holderEmail: ordersTable.holderEmail,
        orderRefundStatus: ordersTable.refundStatus,
      })
      .from(orderRefundsTable)
      .innerJoin(ordersTable, eq(orderRefundsTable.orderId, ordersTable.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(orderRefundsTable.createdAt))
      .limit(limit)
      .offset(offset);

    const orderIds = [...new Set(refundRows.map((r) => r.orderId))];
    const ctxByOrder = new Map<
      number,
      { eventTitles: string[]; organizerIds: number[]; organizerNames: string[] }
    >();

    if (orderIds.length > 0) {
      const ctxRows = await db
        .select({
          orderId: orderItemsTable.orderId,
          eventTitle: eventsTable.title,
          organizerId: eventsTable.organizerId,
          organizerName: usersTable.name,
        })
        .from(orderItemsTable)
        .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
        .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
        .leftJoin(usersTable, eq(eventsTable.organizerId, usersTable.id))
        .where(inArray(orderItemsTable.orderId, orderIds));

      for (const row of ctxRows) {
        const cur = ctxByOrder.get(row.orderId) ?? {
          eventTitles: [],
          organizerIds: [],
          organizerNames: [],
        };
        if (!cur.eventTitles.includes(row.eventTitle)) cur.eventTitles.push(row.eventTitle);
        if (row.organizerId != null && !cur.organizerIds.includes(row.organizerId)) {
          cur.organizerIds.push(row.organizerId);
          if (row.organizerName) cur.organizerNames.push(row.organizerName);
        }
        ctxByOrder.set(row.orderId, cur);
      }
    }

    if (organizerId) {
      refundRows = refundRows.filter((r) =>
        (ctxByOrder.get(r.orderId)?.organizerIds ?? []).includes(organizerId),
      );
    }

    const [pendingRow] = await db
      .select({ value: count() })
      .from(orderRefundsTable)
      .where(inArray(orderRefundsTable.status, ["requested", "approved"]));

    res.json({
      badges: {
        pending: Number(pendingRow?.value ?? 0),
      },
      refunds: refundRows.map((r) => {
        const ctx = ctxByOrder.get(r.orderId);
        return {
          id: r.id,
          orderId: r.orderId,
          amount: r.amount,
          currency: r.currency,
          status: r.status,
          reason: r.reason,
          requestedBy: r.requestedBy,
          orderStatus: r.orderStatus,
          orderTotal: r.orderTotal,
          orderRefundStatus: r.orderRefundStatus,
          holderName: r.holderName,
          holderEmail: r.holderEmail,
          eventTitles: ctx?.eventTitles ?? [],
          organizerIds: ctx?.organizerIds ?? [],
          organizerNames: ctx?.organizerNames ?? [],
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        };
      }),
    });
  }),
);

/** GET /admin/disputes — file des litiges commande */
router.get(
  "/admin/disputes",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const status = String(req.query.status ?? "open").trim();
    const q = String(req.query.q ?? "").trim();
    const organizerId = parseId(String(req.query.organizerId ?? ""));
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const conditions = [];
    if (status && status !== "all") {
      conditions.push(eq(orderDisputesTable.status, status));
    }
    if (q) {
      const like = `%${q}%`;
      conditions.push(
        or(
          ilike(ordersTable.holderEmail, like),
          ilike(ordersTable.holderName, like),
          ilike(orderDisputesTable.reason, like),
          sql`${ordersTable.id}::text ilike ${like}`,
        ),
      );
    }

    let disputeRows = await db
      .select({
        id: orderDisputesTable.id,
        orderId: orderDisputesTable.orderId,
        category: orderDisputesTable.category,
        status: orderDisputesTable.status,
        reason: orderDisputesTable.reason,
        escalateDispute: orderDisputesTable.escalateDispute,
        escalateFraud: orderDisputesTable.escalateFraud,
        openedBy: orderDisputesTable.openedBy,
        closedBy: orderDisputesTable.closedBy,
        createdAt: orderDisputesTable.createdAt,
        closedAt: orderDisputesTable.closedAt,
        orderStatus: ordersTable.status,
        orderTotal: ordersTable.total,
        currency: ordersTable.currency,
        holderName: ordersTable.holderName,
        holderEmail: ordersTable.holderEmail,
        disputeStatus: ordersTable.disputeStatus,
      })
      .from(orderDisputesTable)
      .innerJoin(ordersTable, eq(orderDisputesTable.orderId, ordersTable.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(orderDisputesTable.createdAt))
      .limit(limit)
      .offset(offset);

    const orderIds = [...new Set(disputeRows.map((r) => r.orderId))];
    const ctxByOrder = new Map<
      number,
      { eventTitles: string[]; organizerIds: number[]; organizerNames: string[] }
    >();

    if (orderIds.length > 0) {
      const ctxRows = await db
        .select({
          orderId: orderItemsTable.orderId,
          eventTitle: eventsTable.title,
          organizerId: eventsTable.organizerId,
          organizerName: usersTable.name,
        })
        .from(orderItemsTable)
        .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
        .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
        .leftJoin(usersTable, eq(eventsTable.organizerId, usersTable.id))
        .where(inArray(orderItemsTable.orderId, orderIds));

      for (const row of ctxRows) {
        const cur = ctxByOrder.get(row.orderId) ?? {
          eventTitles: [],
          organizerIds: [],
          organizerNames: [],
        };
        if (!cur.eventTitles.includes(row.eventTitle)) cur.eventTitles.push(row.eventTitle);
        if (row.organizerId != null && !cur.organizerIds.includes(row.organizerId)) {
          cur.organizerIds.push(row.organizerId);
          if (row.organizerName) cur.organizerNames.push(row.organizerName);
        }
        ctxByOrder.set(row.orderId, cur);
      }
    }

    if (organizerId) {
      disputeRows = disputeRows.filter((r) =>
        (ctxByOrder.get(r.orderId)?.organizerIds ?? []).includes(organizerId),
      );
    }

    const [openRow] = await db
      .select({ value: count() })
      .from(orderDisputesTable)
      .where(eq(orderDisputesTable.status, "open"));

    res.json({
      badges: {
        open: Number(openRow?.value ?? 0),
      },
      disputes: disputeRows.map((r) => {
        const ctx = ctxByOrder.get(r.orderId);
        return {
          id: r.id,
          orderId: r.orderId,
          category: r.category,
          status: r.status,
          reason: r.reason,
          escalateDispute: r.escalateDispute,
          escalateFraud: r.escalateFraud,
          openedBy: r.openedBy,
          closedBy: r.closedBy,
          orderStatus: r.orderStatus,
          orderTotal: r.orderTotal,
          currency: r.currency,
          holderName: r.holderName,
          holderEmail: r.holderEmail,
          disputeStatus: r.disputeStatus,
          eventTitles: ctx?.eventTitles ?? [],
          organizerIds: ctx?.organizerIds ?? [],
          organizerNames: ctx?.organizerNames ?? [],
          createdAt: r.createdAt.toISOString(),
          closedAt: r.closedAt?.toISOString() ?? null,
        };
      }),
    });
  }),
);

/** GET /admin/audit-logs — journal d'audit global */
router.get(
  "/admin/audit-logs",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const action = String(req.query.action ?? "").trim();
    const adminEmail = String(req.query.adminEmail ?? "").trim();
    const targetUserId = parseId(String(req.query.targetUserId ?? ""));
    const fromRaw = String(req.query.from ?? "").trim();
    const toRaw = String(req.query.to ?? "").trim();
    const limit = Math.min(Number(req.query.limit) || 80, 150);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const conditions = [];
    if (action && action !== "all") {
      conditions.push(ilike(adminAuditLogsTable.action, `%${action}%`));
    }
    if (adminEmail) {
      conditions.push(ilike(adminAuditLogsTable.adminEmail, `%${adminEmail}%`));
    }
    if (targetUserId) {
      conditions.push(eq(adminAuditLogsTable.targetUserId, targetUserId));
    }
    const from = parseDateBound(fromRaw, false);
    const to = parseDateBound(toRaw, true);
    if (from) conditions.push(gte(adminAuditLogsTable.createdAt, from));
    if (to) conditions.push(lte(adminAuditLogsTable.createdAt, to));
    if (q) {
      const like = `%${q}%`;
      conditions.push(
        or(
          ilike(adminAuditLogsTable.action, like),
          ilike(adminAuditLogsTable.reason, like),
          ilike(adminAuditLogsTable.adminEmail, like),
          sql`${adminAuditLogsTable.metadata}::text ilike ${like}`,
        ),
      );
    }

    const rows = await db
      .select({
        id: adminAuditLogsTable.id,
        adminEmail: adminAuditLogsTable.adminEmail,
        targetUserId: adminAuditLogsTable.targetUserId,
        targetName: usersTable.name,
        targetEmail: usersTable.email,
        action: adminAuditLogsTable.action,
        reason: adminAuditLogsTable.reason,
        metadata: adminAuditLogsTable.metadata,
        createdAt: adminAuditLogsTable.createdAt,
      })
      .from(adminAuditLogsTable)
      .leftJoin(usersTable, eq(adminAuditLogsTable.targetUserId, usersTable.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(adminAuditLogsTable.createdAt))
      .limit(limit)
      .offset(offset);

    const [totalRow] = await db
      .select({ value: count() })
      .from(adminAuditLogsTable)
      .where(conditions.length ? and(...conditions) : undefined);

    res.json({
      total: Number(totalRow?.value ?? 0),
      logs: rows.map((r) => ({
        id: r.id,
        adminEmail: r.adminEmail,
        targetUserId: r.targetUserId,
        targetName: r.targetName ?? null,
        targetEmail: r.targetEmail ?? null,
        action: r.action,
        reason: r.reason,
        metadata: r.metadata ?? {},
        createdAt: r.createdAt.toISOString(),
      })),
    });
  }),
);

export default router;
