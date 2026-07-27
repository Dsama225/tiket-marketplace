import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
} from "drizzle-orm";
import {
  db,
  usersTable,
  eventsTable,
  ordersTable,
  ticketsTable,
  ticketTransfersTable,
  ticketTypesTable,
  appRemoteConfigTable,
  adminAuditLogsTable,
} from "@workspace/db";
import { getAdminFromRequest, requireAdmin } from "../lib/adminAuth";

const router: IRouter = Router();

const MIGRATION_HINT =
  "Schéma DB incomplet — exécutez supabase/migrations/add_app_remote_config.sql (et add_ticket_transfers.sql)";

function isMissingSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const lower = message.toLowerCase();
  return (
    lower.includes("does not exist") ||
    lower.includes("ticket_transfers") ||
    lower.includes("app_remote_config") ||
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
        res.status(503).json({ error: MIGRATION_HINT });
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

const MOBILE_CONFIG_ID = "mobile";

const DEFAULT_MOBILE_CONFIG = {
  id: MOBILE_CONFIG_ID,
  minAppVersion: "1.0.0",
  forceUpdate: false,
  maintenanceMode: false,
  maintenanceMessage: null as string | null,
  updatedAt: null as string | null,
  updatedBy: null as string | null,
};

/** GET /admin/mobile/overview */
router.get(
  "/admin/mobile/overview",
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [clientsRow] = await db
      .select({ value: count() })
      .from(usersTable)
      .where(eq(usersTable.role, "client"));

    const [activeTicketsRow] = await db
      .select({ value: count() })
      .from(ticketsTable)
      .where(eq(ticketsTable.status, "valid"));

    const [transfersTotalRow] = await db.select({ value: count() }).from(ticketTransfersTable);

    const [transfers24hRow] = await db
      .select({ value: count() })
      .from(ticketTransfersTable)
      .where(gte(ticketTransfersTable.createdAt, since24h));

    const [transfers7dRow] = await db
      .select({ value: count() })
      .from(ticketTransfersTable)
      .where(gte(ticketTransfersTable.createdAt, since7d));

    const [paidOrdersRow] = await db
      .select({ value: count() })
      .from(ordersTable)
      .where(
        and(
          eq(ordersTable.status, "paid"),
          sql`${ordersTable.paymentMethod} IS DISTINCT FROM 'transfer'`,
        ),
      );

    const [paidOrders7dRow] = await db
      .select({ value: count() })
      .from(ordersTable)
      .where(
        and(
          eq(ordersTable.status, "paid"),
          sql`${ordersTable.paymentMethod} IS DISTINCT FROM 'transfer'`,
          gte(ordersTable.createdAt, since7d),
        ),
      );

    const [clientsWithTicketsRow] = await db
      .select({
        value: sql<number>`count(distinct ${ordersTable.userId})`.mapWith(Number),
      })
      .from(ticketsTable)
      .innerJoin(ordersTable, eq(ticketsTable.orderId, ordersTable.id))
      .where(sql`${ordersTable.userId} IS NOT NULL`);

    res.json({
      clientsTotal: Number(clientsRow?.value ?? 0),
      clientsWithTickets: Number(clientsWithTicketsRow?.value ?? 0),
      activeTickets: Number(activeTicketsRow?.value ?? 0),
      paidOrdersTotal: Number(paidOrdersRow?.value ?? 0),
      paidOrders7d: Number(paidOrders7dRow?.value ?? 0),
      transfersTotal: Number(transfersTotalRow?.value ?? 0),
      transfers24h: Number(transfers24hRow?.value ?? 0),
      transfers7d: Number(transfers7dRow?.value ?? 0),
    });
  }),
);

/** GET /admin/mobile/transfers */
router.get(
  "/admin/mobile/transfers",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const fromUserId = parseId(req.query.fromUserId);
    const toUserId = parseId(req.query.toUserId);
    const eventId = parseId(req.query.eventId);
    const fromDate = parseDateBound(String(req.query.from ?? ""), false);
    const toDate = parseDateBound(String(req.query.to ?? ""), true);
    const limitRaw = Number(req.query.limit ?? 100);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 300) : 100;

    const conditions = [];
    if (fromUserId) conditions.push(eq(ticketTransfersTable.fromUserId, fromUserId));
    if (toUserId) conditions.push(eq(ticketTransfersTable.toUserId, toUserId));
    if (fromDate) conditions.push(gte(ticketTransfersTable.createdAt, fromDate));
    if (toDate) conditions.push(lte(ticketTransfersTable.createdAt, toDate));
    if (eventId) conditions.push(eq(ticketTypesTable.eventId, eventId));
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(ticketTransfersTable.recipientEmail, pattern),
          ilike(ticketTransfersTable.recipientName, pattern),
          ilike(ticketsTable.qrCode, pattern),
          ilike(eventsTable.title, pattern),
          sql`cast(${ticketTransfersTable.id} as text) = ${q}`,
          sql`cast(${ticketTransfersTable.fromTicketId} as text) = ${q}`,
          sql`cast(${ticketTransfersTable.toTicketId} as text) = ${q}`,
          sql`exists (
            select 1 from users fu
            where fu.id = ${ticketTransfersTable.fromUserId}
              and (fu.email ilike ${pattern} or fu.name ilike ${pattern})
          )`,
          sql`exists (
            select 1 from users tu
            where tu.id = ${ticketTransfersTable.toUserId}
              and (tu.email ilike ${pattern} or tu.name ilike ${pattern})
          )`,
        )!,
      );
    }

    const rows = await db
      .select({
        id: ticketTransfersTable.id,
        fromTicketId: ticketTransfersTable.fromTicketId,
        toTicketId: ticketTransfersTable.toTicketId,
        fromOrderId: ticketTransfersTable.fromOrderId,
        toOrderId: ticketTransfersTable.toOrderId,
        fromUserId: ticketTransfersTable.fromUserId,
        toUserId: ticketTransfersTable.toUserId,
        recipientName: ticketTransfersTable.recipientName,
        recipientEmail: ticketTransfersTable.recipientEmail,
        transferIndex: ticketTransfersTable.transferIndex,
        createdAt: ticketTransfersTable.createdAt,
        eventId: ticketTypesTable.eventId,
        eventTitle: eventsTable.title,
        eventDate: eventsTable.date,
        ticketTypeName: ticketTypesTable.name,
        fromQrCode: ticketsTable.qrCode,
        fromTicketStatus: ticketsTable.status,
      })
      .from(ticketTransfersTable)
      .innerJoin(ticketsTable, eq(ticketTransfersTable.fromTicketId, ticketsTable.id))
      .innerJoin(ticketTypesTable, eq(ticketsTable.ticketTypeId, ticketTypesTable.id))
      .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(ticketTransfersTable.createdAt))
      .limit(limit);

    const userIds = [...new Set(rows.flatMap((r) => [r.fromUserId, r.toUserId]))];
    const users =
      userIds.length > 0
        ? await db
            .select({
              id: usersTable.id,
              name: usersTable.name,
              email: usersTable.email,
            })
            .from(usersTable)
            .where(inArray(usersTable.id, userIds))
        : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const toTicketIds = rows.map((r) => r.toTicketId);
    const toTickets =
      toTicketIds.length > 0
        ? await db
            .select({
              id: ticketsTable.id,
              qrCode: ticketsTable.qrCode,
              status: ticketsTable.status,
            })
            .from(ticketsTable)
            .where(inArray(ticketsTable.id, toTicketIds))
        : [];
    const toTicketMap = new Map(toTickets.map((t) => [t.id, t]));

    res.json(
      rows.map((r) => {
        const fromUser = userMap.get(r.fromUserId);
        const toUser = userMap.get(r.toUserId);
        const toTicket = toTicketMap.get(r.toTicketId);
        return {
          id: r.id,
          fromTicketId: r.fromTicketId,
          toTicketId: r.toTicketId,
          fromOrderId: r.fromOrderId,
          toOrderId: r.toOrderId,
          fromUserId: r.fromUserId,
          toUserId: r.toUserId,
          fromUserName: fromUser?.name ?? null,
          fromUserEmail: fromUser?.email ?? null,
          toUserName: toUser?.name ?? null,
          toUserEmail: toUser?.email ?? null,
          recipientName: r.recipientName,
          recipientEmail: r.recipientEmail,
          transferIndex: r.transferIndex,
          eventId: r.eventId,
          eventTitle: r.eventTitle,
          eventDate: r.eventDate?.toISOString() ?? null,
          ticketTypeName: r.ticketTypeName,
          fromQrCode: r.fromQrCode,
          fromTicketStatus: r.fromTicketStatus,
          toQrCode: toTicket?.qrCode ?? null,
          toTicketStatus: toTicket?.status ?? null,
          createdAt: r.createdAt.toISOString(),
        };
      }),
    );
  }),
);

/** GET /admin/mobile/clients */
router.get(
  "/admin/mobile/clients",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const activity = String(req.query.activity ?? "all");
    const limitRaw = Number(req.query.limit ?? 100);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 300) : 100;

    const conditions = [eq(usersTable.role, "client")];
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(usersTable.email, pattern),
          ilike(usersTable.name, pattern),
          ilike(usersTable.phone, pattern),
          sql`cast(${usersTable.id} as text) = ${q}`,
        )!,
      );
    }

    const ticketStatsSub = db
      .select({
        userId: ordersTable.userId,
        ticketsOwned: count().as("tickets_owned"),
        validTickets: sql<number>`count(*) filter (where ${ticketsTable.status} = 'valid')`.mapWith(
          Number,
        ).as("valid_tickets"),
      })
      .from(ticketsTable)
      .innerJoin(ordersTable, eq(ticketsTable.orderId, ordersTable.id))
      .where(sql`${ordersTable.userId} IS NOT NULL`)
      .groupBy(ordersTable.userId)
      .as("ticket_stats");

    const sentSub = db
      .select({
        userId: ticketTransfersTable.fromUserId,
        transfersSent: count().as("transfers_sent"),
      })
      .from(ticketTransfersTable)
      .groupBy(ticketTransfersTable.fromUserId)
      .as("sent_stats");

    const receivedSub = db
      .select({
        userId: ticketTransfersTable.toUserId,
        transfersReceived: count().as("transfers_received"),
      })
      .from(ticketTransfersTable)
      .groupBy(ticketTransfersTable.toUserId)
      .as("recv_stats");

    const paidSub = db
      .select({
        userId: ordersTable.userId,
        paidOrders: sql<number>`count(*) filter (where ${ordersTable.status} = 'paid' and ${ordersTable.paymentMethod} is distinct from 'transfer')`.mapWith(
          Number,
        ).as("paid_orders"),
      })
      .from(ordersTable)
      .where(sql`${ordersTable.userId} IS NOT NULL`)
      .groupBy(ordersTable.userId)
      .as("order_stats");

    let rows = await db
      .select({
        id: usersTable.id,
        name: usersTable.name,
        email: usersTable.email,
        phone: usersTable.phone,
        accountStatus: usersTable.accountStatus,
        createdAt: usersTable.createdAt,
        ticketsOwned: sql<number>`coalesce(${ticketStatsSub.ticketsOwned}, 0)`.mapWith(Number),
        validTickets: sql<number>`coalesce(${ticketStatsSub.validTickets}, 0)`.mapWith(Number),
        transfersSent: sql<number>`coalesce(${sentSub.transfersSent}, 0)`.mapWith(Number),
        transfersReceived: sql<number>`coalesce(${receivedSub.transfersReceived}, 0)`.mapWith(
          Number,
        ),
        paidOrders: sql<number>`coalesce(${paidSub.paidOrders}, 0)`.mapWith(Number),
      })
      .from(usersTable)
      .leftJoin(ticketStatsSub, eq(usersTable.id, ticketStatsSub.userId))
      .leftJoin(sentSub, eq(usersTable.id, sentSub.userId))
      .leftJoin(receivedSub, eq(usersTable.id, receivedSub.userId))
      .leftJoin(paidSub, eq(usersTable.id, paidSub.userId))
      .where(and(...conditions))
      .orderBy(desc(usersTable.createdAt))
      .limit(Math.min(limit * 3, 500));

    if (activity === "buyers") {
      rows = rows.filter((r) => r.paidOrders > 0);
    } else if (activity === "transferors") {
      rows = rows.filter((r) => r.transfersSent > 0);
    } else if (activity === "recipients") {
      rows = rows.filter((r) => r.transfersReceived > 0);
    } else if (activity === "active") {
      rows = rows.filter(
        (r) =>
          r.paidOrders > 0 || r.transfersSent > 0 || r.transfersReceived > 0 || r.ticketsOwned > 0,
      );
    }

    rows = rows.slice(0, limit);

    res.json(
      rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
    );
  }),
);

/** GET /admin/mobile/clients/:id */
router.get(
  "/admin/mobile/clients/:id",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid user id" });
      return;
    }

    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const tickets = await db
      .select({
        id: ticketsTable.id,
        status: ticketsTable.status,
        qrCode: ticketsTable.qrCode,
        holderName: ticketsTable.holderName,
        holderEmail: ticketsTable.holderEmail,
        transferCount: ticketsTable.transferCount,
        orderId: ticketsTable.orderId,
        eventId: ticketTypesTable.eventId,
        eventTitle: eventsTable.title,
        eventDate: eventsTable.date,
        ticketTypeName: ticketTypesTable.name,
        createdAt: ticketsTable.createdAt,
      })
      .from(ticketsTable)
      .innerJoin(ordersTable, eq(ticketsTable.orderId, ordersTable.id))
      .innerJoin(ticketTypesTable, eq(ticketsTable.ticketTypeId, ticketTypesTable.id))
      .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
      .where(eq(ordersTable.userId, id))
      .orderBy(desc(ticketsTable.createdAt))
      .limit(200);

    const orders = await db
      .select({
        id: ordersTable.id,
        status: ordersTable.status,
        total: ordersTable.total,
        currency: ordersTable.currency,
        paymentMethod: ordersTable.paymentMethod,
        holderName: ordersTable.holderName,
        holderEmail: ordersTable.holderEmail,
        createdAt: ordersTable.createdAt,
      })
      .from(ordersTable)
      .where(eq(ordersTable.userId, id))
      .orderBy(desc(ordersTable.createdAt))
      .limit(100);

    const transfersSent = await db
      .select({
        id: ticketTransfersTable.id,
        fromTicketId: ticketTransfersTable.fromTicketId,
        toTicketId: ticketTransfersTable.toTicketId,
        toUserId: ticketTransfersTable.toUserId,
        recipientName: ticketTransfersTable.recipientName,
        recipientEmail: ticketTransfersTable.recipientEmail,
        transferIndex: ticketTransfersTable.transferIndex,
        createdAt: ticketTransfersTable.createdAt,
        eventId: ticketTypesTable.eventId,
        eventTitle: eventsTable.title,
      })
      .from(ticketTransfersTable)
      .innerJoin(ticketsTable, eq(ticketTransfersTable.fromTicketId, ticketsTable.id))
      .innerJoin(ticketTypesTable, eq(ticketsTable.ticketTypeId, ticketTypesTable.id))
      .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
      .where(eq(ticketTransfersTable.fromUserId, id))
      .orderBy(desc(ticketTransfersTable.createdAt))
      .limit(100);

    const toUserIds = [...new Set(transfersSent.map((t) => t.toUserId))];
    const toUsers =
      toUserIds.length > 0
        ? await db
            .select({ id: usersTable.id, name: usersTable.name, email: usersTable.email })
            .from(usersTable)
            .where(inArray(usersTable.id, toUserIds))
        : [];
    const toUserMap = new Map(toUsers.map((u) => [u.id, u]));

    const transfersReceived = await db
      .select({
        id: ticketTransfersTable.id,
        fromTicketId: ticketTransfersTable.fromTicketId,
        toTicketId: ticketTransfersTable.toTicketId,
        fromUserId: ticketTransfersTable.fromUserId,
        recipientName: ticketTransfersTable.recipientName,
        recipientEmail: ticketTransfersTable.recipientEmail,
        transferIndex: ticketTransfersTable.transferIndex,
        createdAt: ticketTransfersTable.createdAt,
        eventId: ticketTypesTable.eventId,
        eventTitle: eventsTable.title,
      })
      .from(ticketTransfersTable)
      .innerJoin(ticketsTable, eq(ticketTransfersTable.toTicketId, ticketsTable.id))
      .innerJoin(ticketTypesTable, eq(ticketsTable.ticketTypeId, ticketTypesTable.id))
      .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
      .where(eq(ticketTransfersTable.toUserId, id))
      .orderBy(desc(ticketTransfersTable.createdAt))
      .limit(100);

    const fromUserIds = [...new Set(transfersReceived.map((t) => t.fromUserId))];
    const fromUsers =
      fromUserIds.length > 0
        ? await db
            .select({ id: usersTable.id, name: usersTable.name, email: usersTable.email })
            .from(usersTable)
            .where(inArray(usersTable.id, fromUserIds))
        : [];
    const fromUserMap = new Map(fromUsers.map((u) => [u.id, u]));

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        accountStatus: user.accountStatus,
        purchaseBlocked: user.purchaseBlocked,
        createdAt: user.createdAt.toISOString(),
      },
      stats: {
        ticketsOwned: tickets.length,
        validTickets: tickets.filter((t) => t.status === "valid").length,
        paidOrders: orders.filter(
          (o) => o.status === "paid" && o.paymentMethod !== "transfer",
        ).length,
        transfersSent: transfersSent.length,
        transfersReceived: transfersReceived.length,
      },
      tickets: tickets.map((t) => ({
        ...t,
        eventDate: t.eventDate?.toISOString() ?? null,
        createdAt: t.createdAt.toISOString(),
      })),
      orders: orders.map((o) => ({
        ...o,
        createdAt: o.createdAt.toISOString(),
      })),
      transfersSent: transfersSent.map((t) => ({
        ...t,
        toUserName: toUserMap.get(t.toUserId)?.name ?? null,
        toUserEmail: toUserMap.get(t.toUserId)?.email ?? null,
        createdAt: t.createdAt.toISOString(),
      })),
      transfersReceived: transfersReceived.map((t) => ({
        ...t,
        fromUserName: fromUserMap.get(t.fromUserId)?.name ?? null,
        fromUserEmail: fromUserMap.get(t.fromUserId)?.email ?? null,
        createdAt: t.createdAt.toISOString(),
      })),
    });
  }),
);

/** GET /admin/mobile/tickets/search */
router.get(
  "/admin/mobile/tickets/search",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    if (!q || q.length < 2) {
      res.status(400).json({ error: "q requis (min. 2 caractères)" });
      return;
    }

    const pattern = `%${q}%`;
    const idExact = parseId(q);

    const rows = await db
      .select({
        id: ticketsTable.id,
        status: ticketsTable.status,
        qrCode: ticketsTable.qrCode,
        holderName: ticketsTable.holderName,
        holderEmail: ticketsTable.holderEmail,
        transferCount: ticketsTable.transferCount,
        userId: ordersTable.userId,
        orderId: ticketsTable.orderId,
        eventId: ticketTypesTable.eventId,
        eventTitle: eventsTable.title,
        eventDate: eventsTable.date,
        ticketTypeName: ticketTypesTable.name,
        userName: usersTable.name,
        userEmail: usersTable.email,
        createdAt: ticketsTable.createdAt,
      })
      .from(ticketsTable)
      .innerJoin(ordersTable, eq(ticketsTable.orderId, ordersTable.id))
      .innerJoin(ticketTypesTable, eq(ticketsTable.ticketTypeId, ticketTypesTable.id))
      .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
      .leftJoin(usersTable, eq(ordersTable.userId, usersTable.id))
      .where(
        or(
          ilike(ticketsTable.qrCode, pattern),
          ilike(ticketsTable.holderEmail, pattern),
          ilike(ticketsTable.holderName, pattern),
          ilike(usersTable.email, pattern),
          idExact ? eq(ticketsTable.id, idExact) : sql`false`,
        ),
      )
      .orderBy(desc(ticketsTable.createdAt))
      .limit(50);

    const ticketIds = rows.map((r) => r.id);
    const lineage =
      ticketIds.length > 0
        ? await db
            .select()
            .from(ticketTransfersTable)
            .where(
              or(
                inArray(ticketTransfersTable.fromTicketId, ticketIds),
                inArray(ticketTransfersTable.toTicketId, ticketIds),
              ),
            )
            .orderBy(desc(ticketTransfersTable.createdAt))
        : [];

    res.json({
      tickets: rows.map((r) => ({
        ...r,
        eventDate: r.eventDate?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      transfers: lineage.map((t) => ({
        id: t.id,
        fromTicketId: t.fromTicketId,
        toTicketId: t.toTicketId,
        fromUserId: t.fromUserId,
        toUserId: t.toUserId,
        recipientName: t.recipientName,
        recipientEmail: t.recipientEmail,
        transferIndex: t.transferIndex,
        createdAt: t.createdAt.toISOString(),
      })),
    });
  }),
);

/** GET /admin/mobile/config */
router.get(
  "/admin/mobile/config",
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const [row] = await db
      .select()
      .from(appRemoteConfigTable)
      .where(eq(appRemoteConfigTable.id, MOBILE_CONFIG_ID))
      .limit(1);

    if (!row) {
      res.json(DEFAULT_MOBILE_CONFIG);
      return;
    }

    res.json({
      id: row.id,
      minAppVersion: row.minAppVersion,
      forceUpdate: row.forceUpdate,
      maintenanceMode: row.maintenanceMode,
      maintenanceMessage: row.maintenanceMessage,
      updatedAt: row.updatedAt?.toISOString() ?? null,
      updatedBy: row.updatedBy,
    });
  }),
);

/** PATCH /admin/mobile/config */
router.patch(
  "/admin/mobile/config",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const reason = String(req.body?.reason ?? "").trim() || null;

    const minAppVersion =
      req.body?.minAppVersion != null
        ? String(req.body.minAppVersion).trim() || "1.0.0"
        : undefined;
    const forceUpdate =
      req.body?.forceUpdate != null ? Boolean(req.body.forceUpdate) : undefined;
    const maintenanceMode =
      req.body?.maintenanceMode != null ? Boolean(req.body.maintenanceMode) : undefined;
    const maintenanceMessage =
      req.body?.maintenanceMessage !== undefined
        ? String(req.body.maintenanceMessage ?? "").trim() || null
        : undefined;

    if (
      minAppVersion === undefined &&
      forceUpdate === undefined &&
      maintenanceMode === undefined &&
      maintenanceMessage === undefined
    ) {
      res.status(400).json({ error: "Aucun champ à mettre à jour" });
      return;
    }

    if ((forceUpdate === true || maintenanceMode === true) && !reason) {
      res.status(400).json({ error: "reason required for force update / maintenance" });
      return;
    }

    const [existing] = await db
      .select()
      .from(appRemoteConfigTable)
      .where(eq(appRemoteConfigTable.id, MOBILE_CONFIG_ID))
      .limit(1);

    const next = {
      minAppVersion: minAppVersion ?? existing?.minAppVersion ?? "1.0.0",
      forceUpdate: forceUpdate ?? existing?.forceUpdate ?? false,
      maintenanceMode: maintenanceMode ?? existing?.maintenanceMode ?? false,
      maintenanceMessage:
        maintenanceMessage !== undefined
          ? maintenanceMessage
          : (existing?.maintenanceMessage ?? null),
      updatedBy: admin.email,
      updatedAt: new Date(),
    };

    let row;
    if (existing) {
      [row] = await db
        .update(appRemoteConfigTable)
        .set(next)
        .where(eq(appRemoteConfigTable.id, MOBILE_CONFIG_ID))
        .returning();
    } else {
      [row] = await db
        .insert(appRemoteConfigTable)
        .values({ id: MOBILE_CONFIG_ID, ...next })
        .returning();
    }

    await writeAudit(admin.email, null, "mobile_config_update", reason, {
      minAppVersion: next.minAppVersion,
      forceUpdate: next.forceUpdate,
      maintenanceMode: next.maintenanceMode,
      maintenanceMessage: next.maintenanceMessage,
    });

    res.json({
      id: row.id,
      minAppVersion: row.minAppVersion,
      forceUpdate: row.forceUpdate,
      maintenanceMode: row.maintenanceMode,
      maintenanceMessage: row.maintenanceMessage,
      updatedAt: row.updatedAt?.toISOString() ?? null,
      updatedBy: row.updatedBy,
    });
  }),
);

/** Public — config Ticket-Booker */
router.get(
  "/mobile/config",
  asyncRoute(async (_req, res) => {
    try {
      const [row] = await db
        .select()
        .from(appRemoteConfigTable)
        .where(eq(appRemoteConfigTable.id, MOBILE_CONFIG_ID))
        .limit(1);

      if (!row) {
        res.json({
          minAppVersion: DEFAULT_MOBILE_CONFIG.minAppVersion,
          forceUpdate: false,
          maintenanceMode: false,
          maintenanceMessage: null,
        });
        return;
      }

      res.json({
        minAppVersion: row.minAppVersion,
        forceUpdate: row.forceUpdate,
        maintenanceMode: row.maintenanceMode,
        maintenanceMessage: row.maintenanceMessage,
      });
    } catch (error) {
      if (isMissingSchemaError(error)) {
        res.json({
          minAppVersion: DEFAULT_MOBILE_CONFIG.minAppVersion,
          forceUpdate: false,
          maintenanceMode: false,
          maintenanceMessage: null,
        });
        return;
      }
      throw error;
    }
  }),
);

export default router;
