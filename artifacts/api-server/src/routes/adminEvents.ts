import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lt,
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
  ticketTypesTable,
  eventStaffTable,
  eventScanTokensTable,
  adminAuditLogsTable,
  eventReportsTable,
  type Event,
  type EventPublicationStatus,
} from "@workspace/db";
import { getAdminFromRequest, requireAdmin } from "../lib/adminAuth";
import { getEventTicketSummary } from "../lib/ticketControl";

const router: IRouter = Router();

const MIGRATION_HINT =
  "Schéma DB incomplet — exécutez supabase/migrations/add_admin_event_moderation.sql";

const LOW_STOCK_THRESHOLD = 10;

function isMissingSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const lower = message.toLowerCase();
  return (
    lower.includes("publication_status") ||
    lower.includes("sales_blocked") ||
    lower.includes("correction_requested") ||
    lower.includes("event_reports") ||
    lower.includes("is_suspended") ||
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

async function getEventSales(eventId: number) {
  const [sales] = await db
    .select({
      ticketsSold: sum(orderItemsTable.quantity).mapWith(Number),
      revenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(Number),
    })
    .from(orderItemsTable)
    .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .where(and(eq(ticketTypesTable.eventId, eventId), eq(ordersTable.status, "paid")));

  const [refunds] = await db
    .select({
      count: count(),
      total: sum(ordersTable.total).mapWith(Number),
    })
    .from(ordersTable)
    .innerJoin(orderItemsTable, eq(ordersTable.id, orderItemsTable.orderId))
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .where(
      and(
        eq(ticketTypesTable.eventId, eventId),
        inArray(ordersTable.status, ["refunded", "cancelled"]),
      ),
    );

  const [paidOrders] = await db
    .select({ value: count() })
    .from(ordersTable)
    .innerJoin(orderItemsTable, eq(ordersTable.id, orderItemsTable.orderId))
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .where(and(eq(ticketTypesTable.eventId, eventId), eq(ordersTable.status, "paid")));

  return {
    ticketsSold: Number(sales?.ticketsSold ?? 0),
    revenue: Number(sales?.revenue ?? 0),
    paidOrdersCount: Number(paidOrders?.value ?? 0),
    refundsCount: Number(refunds?.count ?? 0),
    refundsTotal: Number(refunds?.total ?? 0),
  };
}

function serializeEventListItem(
  event: Event,
  extras: {
    organizerName?: string | null;
    organizerEmail?: string | null;
    ticketsSold?: number;
    revenue?: number;
    openReports?: number;
    remainingSeats?: number | null;
  } = {},
) {
  const remaining =
    extras.remainingSeats !== undefined
      ? extras.remainingSeats
      : event.remainingSeats;
  return {
    id: event.id,
    title: event.title,
    category: event.category,
    city: event.city,
    venue: event.venue,
    date: event.date.toISOString(),
    endDate: event.endDate?.toISOString() ?? null,
    imageUrl: event.imageUrl,
    currency: event.currency,
    totalSeats: event.totalSeats,
    remainingSeats: remaining,
    isFeatured: event.isFeatured,
    isSuspended: event.isSuspended,
    publicationStatus: event.publicationStatus,
    salesBlocked: event.salesBlocked,
    transfersEnabled: event.transfersEnabled,
    transferLockHours: event.transferLockHours,
    correctionRequestedAt: event.correctionRequestedAt?.toISOString() ?? null,
    organizerId: event.organizerId,
    organizerName: extras.organizerName ?? null,
    organizerEmail: extras.organizerEmail ?? null,
    ticketsSold: extras.ticketsSold ?? 0,
    revenue: extras.revenue ?? 0,
    openReports: extras.openReports ?? 0,
    lowStock: remaining != null && remaining <= LOW_STOCK_THRESHOLD,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}

router.get(
  "/admin/events/badges",
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const [suspendedRow] = await db
      .select({ value: count() })
      .from(eventsTable)
      .where(eq(eventsTable.isSuspended, true));

    const [openReportsRow] = await db
      .select({ value: count() })
      .from(eventReportsTable)
      .where(eq(eventReportsTable.status, "open"));

    const [correctionRow] = await db
      .select({ value: count() })
      .from(eventsTable)
      .where(sql`${eventsTable.correctionRequestedAt} IS NOT NULL`);

    const [salesBlockedRow] = await db
      .select({ value: count() })
      .from(eventsTable)
      .where(eq(eventsTable.salesBlocked, true));

    res.json({
      suspended: Number(suspendedRow?.value ?? 0),
      openReports: Number(openReportsRow?.value ?? 0),
      correctionRequested: Number(correctionRow?.value ?? 0),
      salesBlocked: Number(salesBlockedRow?.value ?? 0),
      attention:
        Number(suspendedRow?.value ?? 0) +
        Number(openReportsRow?.value ?? 0) +
        Number(correctionRow?.value ?? 0),
    });
  }),
);

router.get(
  "/admin/events",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const city = String(req.query.city ?? "").trim();
    const category = String(req.query.category ?? "").trim();
    const suspended = String(req.query.suspended ?? "").trim();
    const featured = String(req.query.featured ?? "").trim();
    const timing = String(req.query.timing ?? "").trim(); // upcoming | past | all
    const lowStock = String(req.query.lowStock ?? "").trim();
    const hasReports = String(req.query.hasReports ?? "").trim();
    const salesBlocked = String(req.query.salesBlocked ?? "").trim();
    const publicationStatus = String(req.query.publicationStatus ?? "").trim();
    const organizerIdRaw = String(req.query.organizerId ?? "").trim();
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const now = new Date();

    const conditions = [];

    if (q) {
      conditions.push(
        or(
          ilike(eventsTable.title, `%${q}%`),
          ilike(eventsTable.city, `%${q}%`),
          ilike(eventsTable.category, `%${q}%`),
          ilike(eventsTable.venue, `%${q}%`),
          sql`EXISTS (
            SELECT 1 FROM ${usersTable}
            WHERE ${usersTable.id} = ${eventsTable.organizerId}
              AND (
                ${usersTable.name} ILIKE ${`%${q}%`}
                OR ${usersTable.email} ILIKE ${`%${q}%`}
              )
          )`,
        ),
      );
    }
    if (city) conditions.push(ilike(eventsTable.city, `%${city}%`));
    if (category && category !== "all") {
      conditions.push(ilike(eventsTable.category, category));
    }
    if (suspended === "true" || suspended === "1") {
      conditions.push(eq(eventsTable.isSuspended, true));
    } else if (suspended === "false" || suspended === "0") {
      conditions.push(eq(eventsTable.isSuspended, false));
    }
    if (featured === "true" || featured === "1") {
      conditions.push(eq(eventsTable.isFeatured, true));
    } else if (featured === "false" || featured === "0") {
      conditions.push(eq(eventsTable.isFeatured, false));
    }
    if (salesBlocked === "true" || salesBlocked === "1") {
      conditions.push(eq(eventsTable.salesBlocked, true));
    }
    if (publicationStatus && publicationStatus !== "all") {
      conditions.push(
        eq(eventsTable.publicationStatus, publicationStatus as EventPublicationStatus),
      );
    }
    if (timing === "upcoming") {
      conditions.push(gte(eventsTable.date, now));
    } else if (timing === "past") {
      conditions.push(lt(eventsTable.date, now));
    }
    if (lowStock === "true" || lowStock === "1") {
      conditions.push(
        and(
          sql`${eventsTable.remainingSeats} IS NOT NULL`,
          lte(eventsTable.remainingSeats, LOW_STOCK_THRESHOLD),
        ),
      );
    }
    if (hasReports === "true" || hasReports === "1") {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM ${eventReportsTable}
          WHERE ${eventReportsTable.reportedEventId} = ${eventsTable.id}
            AND ${eventReportsTable.status} = 'open'
        )`,
      );
    }
    const organizerId = Number(organizerIdRaw);
    if (organizerIdRaw && Number.isFinite(organizerId)) {
      conditions.push(eq(eventsTable.organizerId, organizerId));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await db
      .select({
        event: eventsTable,
        organizerName: usersTable.name,
        organizerEmail: usersTable.email,
      })
      .from(eventsTable)
      .leftJoin(usersTable, eq(eventsTable.organizerId, usersTable.id))
      .where(whereClause)
      .orderBy(desc(eventsTable.date))
      .limit(limit)
      .offset(offset);

    const result = await Promise.all(
      rows.map(async ({ event, organizerName, organizerEmail }) => {
        const sales = await getEventSales(event.id);
        const [reportsRow] = await db
          .select({ value: count() })
          .from(eventReportsTable)
          .where(
            and(
              eq(eventReportsTable.reportedEventId, event.id),
              eq(eventReportsTable.status, "open"),
            ),
          );
        return serializeEventListItem(event, {
          organizerName,
          organizerEmail,
          ticketsSold: sales.ticketsSold,
          revenue: sales.revenue,
          openReports: Number(reportsRow?.value ?? 0),
        });
      }),
    );

    res.json(result);
  }),
);

router.get(
  "/admin/events/:id",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid event id" });
      return;
    }

    const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    let organizer: {
      id: number;
      name: string;
      email: string;
      phone: string;
      accountStatus: string;
      organizerStatus: string | null;
      flaggedDispute: boolean;
      flaggedFraud: boolean;
    } | null = null;

    if (event.organizerId) {
      const [org] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.id, event.organizerId))
        .limit(1);
      if (org) {
        organizer = {
          id: org.id,
          name: org.name,
          email: org.email,
          phone: org.phone,
          accountStatus: org.accountStatus,
          organizerStatus: org.organizerStatus ?? null,
          flaggedDispute: org.flaggedDispute,
          flaggedFraud: org.flaggedFraud,
        };
      }
    }

    const sales = await getEventSales(id);
    const scanSummary = await getEventTicketSummary(id);

    const ticketTypes = await db
      .select()
      .from(ticketTypesTable)
      .where(eq(ticketTypesTable.eventId, id))
      .orderBy(asc(ticketTypesTable.price));

    const ticketTypeStats = await Promise.all(
      ticketTypes.map(async (tt) => {
        const [sold] = await db
          .select({
            qty: sum(orderItemsTable.quantity).mapWith(Number),
            revenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(
              Number,
            ),
          })
          .from(orderItemsTable)
          .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
          .where(and(eq(orderItemsTable.ticketTypeId, tt.id), eq(ordersTable.status, "paid")));

        return {
          id: tt.id,
          name: tt.name,
          description: tt.description,
          price: tt.price,
          currency: tt.currency,
          totalSeats: tt.totalSeats,
          remainingSeats: tt.remainingSeats,
          maxPerOrder: tt.maxPerOrder,
          ticketsSold: Number(sold?.qty ?? 0),
          revenue: Number(sold?.revenue ?? 0),
        };
      }),
    );

    const orderRows = await db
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
      .innerJoin(orderItemsTable, eq(ordersTable.id, orderItemsTable.orderId))
      .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
      .where(eq(ticketTypesTable.eventId, id))
      .orderBy(desc(ordersTable.createdAt))
      .limit(80);

    const seenOrders = new Set<number>();
    const orders = orderRows
      .filter((o) => {
        if (seenOrders.has(o.id)) return false;
        seenOrders.add(o.id);
        return true;
      })
      .slice(0, 40)
      .map((o) => ({
        id: o.id,
        status: o.status,
        total: o.total,
        currency: o.currency,
        paymentMethod: o.paymentMethod,
        holderName: o.holderName,
        holderEmail: o.holderEmail,
        createdAt: o.createdAt.toISOString(),
      }));

    const refunds = orders.filter((o) => o.status === "refunded" || o.status === "cancelled");

    const staffRows = await db
      .select({
        id: eventStaffTable.id,
        eventId: eventStaffTable.eventId,
        userId: eventStaffTable.userId,
        role: eventStaffTable.role,
        revokedAt: eventStaffTable.revokedAt,
        createdAt: eventStaffTable.createdAt,
        userName: usersTable.name,
        userEmail: usersTable.email,
      })
      .from(eventStaffTable)
      .innerJoin(usersTable, eq(eventStaffTable.userId, usersTable.id))
      .where(eq(eventStaffTable.eventId, id))
      .orderBy(desc(eventStaffTable.createdAt));

    const staff = staffRows.map((s) => ({
      id: s.id,
      eventId: s.eventId,
      userId: s.userId,
      userName: s.userName,
      userEmail: s.userEmail,
      role: s.role,
      revokedAt: s.revokedAt?.toISOString() ?? null,
      active: s.revokedAt == null,
      createdAt: s.createdAt.toISOString(),
    }));

    const tokenRows = await db
      .select()
      .from(eventScanTokensTable)
      .where(eq(eventScanTokensTable.eventId, id))
      .orderBy(desc(eventScanTokensTable.createdAt));

    const scanTokens = tokenRows.map((t) => ({
      id: t.id,
      label: t.label,
      tokenPreview: `${t.token.slice(0, 8)}…`,
      expiresAt: t.expiresAt.toISOString(),
      revokedAt: t.revokedAt?.toISOString() ?? null,
      active: t.revokedAt == null && t.expiresAt.getTime() > Date.now(),
      createdAt: t.createdAt.toISOString(),
    }));

    const reports = await db
      .select()
      .from(eventReportsTable)
      .where(eq(eventReportsTable.reportedEventId, id))
      .orderBy(desc(eventReportsTable.createdAt))
      .limit(50);

    const auditLogs = await db
      .select()
      .from(adminAuditLogsTable)
      .where(
        or(
          sql`(${adminAuditLogsTable.metadata}->>'eventId')::int = ${id}`,
          event.organizerId
            ? and(
                eq(adminAuditLogsTable.targetUserId, event.organizerId),
                sql`${adminAuditLogsTable.action} LIKE 'event_%'`,
                sql`(${adminAuditLogsTable.metadata}->>'eventId')::int = ${id}`,
              )
            : sql`false`,
        ),
      )
      .orderBy(desc(adminAuditLogsTable.createdAt))
      .limit(60);

    // Potential fraud signals: scans before event date, or used > total
    const fraudSignals: Array<{ code: string; label: string; severity: "low" | "medium" | "high" }> =
      [];
    if (scanSummary.used > 0 && event.date.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
      fraudSignals.push({
        code: "scans_before_event",
        label: `${scanSummary.used} scan(s) alors que l'événement est encore dans le futur`,
        severity: "high",
      });
    }
    if (scanSummary.used > 0 && scanSummary.total > 0 && scanSummary.used === scanSummary.total) {
      fraudSignals.push({
        code: "all_scanned",
        label: "Tous les billets payés sont scannés",
        severity: "low",
      });
    }
    const activeTokens = scanTokens.filter((t) => t.active).length;
    if (activeTokens > 5) {
      fraudSignals.push({
        code: "many_scan_links",
        label: `${activeTokens} liens de scan actifs — risque de diffusion abusive`,
        severity: "medium",
      });
    }

    res.json({
      event: serializeEventListItem(event, {
        organizerName: organizer?.name ?? null,
        organizerEmail: organizer?.email ?? null,
        ticketsSold: sales.ticketsSold,
        revenue: sales.revenue,
        openReports: reports.filter((r) => r.status === "open").length,
      }),
      organizer,
      stats: {
        ...sales,
        remainingSeats: event.remainingSeats,
        totalSeats: event.totalSeats,
        scans: scanSummary,
        activeStaff: staff.filter((s) => s.active).length,
        activeScanTokens: activeTokens,
        openReports: reports.filter((r) => r.status === "open").length,
      },
      ticketTypes: ticketTypeStats,
      orders,
      refunds,
      staff,
      scanTokens,
      fraudSignals,
      reports: reports.map((r) => ({
        id: r.id,
        reportType: r.reportType,
        message: r.message,
        status: r.status,
        reporterUserId: r.reporterUserId,
        createdAt: r.createdAt.toISOString(),
      })),
      auditLogs: auditLogs.map((a) => ({
        id: a.id,
        adminEmail: a.adminEmail,
        action: a.action,
        reason: a.reason,
        metadata: a.metadata,
        createdAt: a.createdAt.toISOString(),
      })),
    });
  }),
);

router.patch(
  "/admin/events/:id/feature",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const id = Number(req.params.id);
    const featured = Boolean(req.body?.featured);
    const reason = String(req.body?.reason ?? "").trim() || null;

    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid event id" });
      return;
    }

    const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    const [updated] = await db
      .update(eventsTable)
      .set({ isFeatured: featured })
      .where(eq(eventsTable.id, id))
      .returning();

    await writeAudit(
      admin.email,
      event.organizerId,
      featured ? "event_feature" : "event_unfeature",
      reason,
      { eventId: id, title: event.title },
    );

    res.json(serializeEventListItem(updated));
  }),
);

router.patch(
  "/admin/events/:id/suspend",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const id = Number(req.params.id);
    const suspended = Boolean(req.body?.suspended);
    const reason = String(req.body?.reason ?? "").trim() || null;

    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid event id" });
      return;
    }
    if (suspended && !reason) {
      res.status(400).json({ error: "reason required to suspend an event" });
      return;
    }

    const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    const [updated] = await db
      .update(eventsTable)
      .set({ isSuspended: suspended })
      .where(eq(eventsTable.id, id))
      .returning();

    await writeAudit(
      admin.email,
      event.organizerId,
      suspended ? "event_suspend" : "event_unsuspend",
      reason,
      { eventId: id, title: event.title },
    );

    res.json(serializeEventListItem(updated));
  }),
);

router.patch(
  "/admin/events/:id/sales-block",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const id = Number(req.params.id);
    const blocked = Boolean(req.body?.blocked);
    const reason = String(req.body?.reason ?? "").trim() || null;

    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid event id" });
      return;
    }
    if (blocked && !reason) {
      res.status(400).json({ error: "reason required to block sales" });
      return;
    }

    const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    const [updated] = await db
      .update(eventsTable)
      .set({ salesBlocked: blocked })
      .where(eq(eventsTable.id, id))
      .returning();

    await writeAudit(
      admin.email,
      event.organizerId,
      blocked ? "event_sales_block" : "event_sales_unblock",
      reason,
      { eventId: id, title: event.title },
    );

    res.json(serializeEventListItem(updated));
  }),
);

router.patch(
  "/admin/events/:id/transfers",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const id = Number(req.params.id);
    const reason = String(req.body?.reason ?? "").trim() || null;

    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid event id" });
      return;
    }

    const hasEnabled = req.body?.transfersEnabled != null;
    const hasLock = req.body?.transferLockHours != null;
    if (!hasEnabled && !hasLock) {
      res.status(400).json({ error: "transfersEnabled or transferLockHours required" });
      return;
    }

    const transfersEnabled = hasEnabled ? Boolean(req.body.transfersEnabled) : undefined;
    let transferLockHours: number | undefined;
    if (hasLock) {
      const n = Number(req.body.transferLockHours);
      if (!Number.isFinite(n) || n < 0 || n > 24 * 30) {
        res.status(400).json({ error: "transferLockHours must be between 0 and 720" });
        return;
      }
      transferLockHours = Math.floor(n);
    }

    if (transfersEnabled === false && !reason) {
      res.status(400).json({ error: "reason required to disable transfers" });
      return;
    }

    const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    const [updated] = await db
      .update(eventsTable)
      .set({
        ...(transfersEnabled !== undefined ? { transfersEnabled } : {}),
        ...(transferLockHours !== undefined ? { transferLockHours } : {}),
      })
      .where(eq(eventsTable.id, id))
      .returning();

    await writeAudit(admin.email, event.organizerId, "event_transfers_update", reason, {
      eventId: id,
      title: event.title,
      transfersEnabled: updated.transfersEnabled,
      transferLockHours: updated.transferLockHours,
      previous: {
        transfersEnabled: event.transfersEnabled,
        transferLockHours: event.transferLockHours,
      },
    });

    res.json(serializeEventListItem(updated));
  }),
);

router.patch(
  "/admin/events/:id/cancel",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const id = Number(req.params.id);
    const cancel = req.body?.cancel !== false;
    const reason = String(req.body?.reason ?? "").trim() || null;

    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid event id" });
      return;
    }
    if (cancel && !reason) {
      res.status(400).json({ error: "reason required to cancel an event" });
      return;
    }

    const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    const [updated] = await db
      .update(eventsTable)
      .set({
        publicationStatus: cancel ? "cancelled" : "published",
        isFeatured: cancel ? false : event.isFeatured,
        salesBlocked: cancel ? true : event.salesBlocked,
      })
      .where(eq(eventsTable.id, id))
      .returning();

    await writeAudit(
      admin.email,
      event.organizerId,
      cancel ? "event_cancel" : "event_uncancel",
      reason,
      { eventId: id, title: event.title },
    );

    res.json(serializeEventListItem(updated));
  }),
);

router.patch(
  "/admin/events/:id/correction",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const id = Number(req.params.id);
    const request = req.body?.request !== false;
    const note = String(req.body?.note ?? req.body?.reason ?? "").trim() || null;

    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid event id" });
      return;
    }
    if (request && !note) {
      res.status(400).json({ error: "note/reason required to request correction" });
      return;
    }

    const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    const [updated] = await db
      .update(eventsTable)
      .set({
        correctionRequestedAt: request ? new Date() : null,
        correctionNote: request ? note : null,
      })
      .where(eq(eventsTable.id, id))
      .returning();

    await writeAudit(
      admin.email,
      event.organizerId,
      request ? "event_correction_request" : "event_correction_clear",
      note,
      { eventId: id, title: event.title },
    );

    res.json({
      ...serializeEventListItem(updated),
      correctionNote: updated.correctionNote,
    });
  }),
);

router.post(
  "/admin/events/:id/reports",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const id = Number(req.params.id);
    const message = String(req.body?.message ?? "").trim();
    const reportType = String(req.body?.reportType ?? "other").trim() || "other";

    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid event id" });
      return;
    }
    if (!message) {
      res.status(400).json({ error: "message required" });
      return;
    }

    const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    const [report] = await db
      .insert(eventReportsTable)
      .values({
        reportedEventId: id,
        reportType,
        message,
        status: "open",
      })
      .returning();

    await writeAudit(admin.email, event.organizerId, "event_report_create", message, {
      eventId: id,
      reportId: report.id,
      reportType,
    });

    res.status(201).json({
      id: report.id,
      reportType: report.reportType,
      message: report.message,
      status: report.status,
      createdAt: report.createdAt.toISOString(),
    });
  }),
);

router.patch(
  "/admin/events/:id/reports/:reportId",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const id = Number(req.params.id);
    const reportId = Number(req.params.reportId);
    const status = String(req.body?.status ?? "").trim();
    const reason = String(req.body?.reason ?? "").trim() || null;

    if (!Number.isFinite(id) || !Number.isFinite(reportId)) {
      res.status(400).json({ error: "Invalid ids" });
      return;
    }
    if (!["open", "resolved", "dismissed"].includes(status)) {
      res.status(400).json({ error: "status must be open, resolved or dismissed" });
      return;
    }

    const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    const [updated] = await db
      .update(eventReportsTable)
      .set({ status })
      .where(
        and(eq(eventReportsTable.id, reportId), eq(eventReportsTable.reportedEventId, id)),
      )
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Report not found" });
      return;
    }

    await writeAudit(admin.email, event.organizerId, "event_report_status", reason, {
      eventId: id,
      reportId,
      status,
    });

    res.json({
      id: updated.id,
      reportType: updated.reportType,
      message: updated.message,
      status: updated.status,
      createdAt: updated.createdAt.toISOString(),
    });
  }),
);

router.post(
  "/admin/events/:id/scan-tokens/:tokenId/revoke",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const id = Number(req.params.id);
    const tokenId = Number(req.params.tokenId);
    const reason = String(req.body?.reason ?? "").trim() || "Révocation admin lien scan";

    if (!Number.isFinite(id) || !Number.isFinite(tokenId)) {
      res.status(400).json({ error: "Invalid ids" });
      return;
    }

    const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    const [token] = await db
      .select()
      .from(eventScanTokensTable)
      .where(and(eq(eventScanTokensTable.id, tokenId), eq(eventScanTokensTable.eventId, id)))
      .limit(1);

    if (!token) {
      res.status(404).json({ error: "Scan token not found" });
      return;
    }

    if (!token.revokedAt) {
      await db
        .update(eventScanTokensTable)
        .set({ revokedAt: new Date() })
        .where(eq(eventScanTokensTable.id, tokenId));
    }

    await writeAudit(admin.email, event.organizerId, "event_scan_token_revoke", reason, {
      eventId: id,
      tokenId,
      label: token.label,
    });

    res.json({ ok: true, id: tokenId, revoked: true });
  }),
);

router.post(
  "/admin/events/:id/staff/:staffId/revoke",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const id = Number(req.params.id);
    const staffId = Number(req.params.staffId);
    const reason = String(req.body?.reason ?? "").trim() || "Révocation admin staff";

    if (!Number.isFinite(id) || !Number.isFinite(staffId)) {
      res.status(400).json({ error: "Invalid ids" });
      return;
    }

    const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    const [member] = await db
      .select()
      .from(eventStaffTable)
      .where(and(eq(eventStaffTable.id, staffId), eq(eventStaffTable.eventId, id)))
      .limit(1);

    if (!member) {
      res.status(404).json({ error: "Staff member not found" });
      return;
    }

    if (!member.revokedAt) {
      await db
        .update(eventStaffTable)
        .set({ revokedAt: new Date() })
        .where(eq(eventStaffTable.id, staffId));
    }

    await writeAudit(admin.email, event.organizerId, "event_staff_revoke", reason, {
      eventId: id,
      staffId,
      userId: member.userId,
    });

    res.json({ ok: true, id: staffId, revoked: true });
  }),
);

export default router;
