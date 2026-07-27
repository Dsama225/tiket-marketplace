import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { and, desc, eq, gte, ilike, inArray, isNull, or, sql, sum, count } from "drizzle-orm";
import {
  db,
  usersTable,
  eventsTable,
  ordersTable,
  orderItemsTable,
  ticketTypesTable,
  eventStaffTable,
  adminAuditLogsTable,
  userReportsTable,
  type User,
  type OrganizerStatus,
} from "@workspace/db";
import { getAdminFromRequest, requireAdmin } from "../lib/adminAuth";

const router: IRouter = Router();

const DEFAULT_COMMISSION_RATE = 0.1;
const MIGRATION_HINT =
  "Schéma DB incomplet — exécutez supabase/migrations/add_admin_organizer_moderation.sql";

type AccountStatus = User["accountStatus"];

function isMissingSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const lower = message.toLowerCase();
  return (
    lower.includes("organizer_status") ||
    lower.includes("commission_rate") ||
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

function serializeOrganizer(
  user: User,
  extras?: {
    eventsCount?: number;
    activeEventsCount?: number;
    ticketsSold?: number;
    revenue?: number;
    paidOrdersCount?: number;
    staffCount?: number;
    incidentsCount?: number;
  },
) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    role: user.role,
    avatarUrl: user.avatarUrl ?? null,
    accountStatus: user.accountStatus,
    organizerStatus: user.organizerStatus ?? null,
    commissionRate: user.commissionRate ?? null,
    effectiveCommissionRate: user.commissionRate ?? DEFAULT_COMMISSION_RATE,
    organizerAccessBlocked: user.organizerAccessBlocked,
    flaggedDispute: user.flaggedDispute,
    flaggedFraud: user.flaggedFraud,
    sessionVersion: user.sessionVersion,
    deletedAt: user.deletedAt?.toISOString() ?? null,
    anonymizedAt: user.anonymizedAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    eventsCount: extras?.eventsCount ?? 0,
    activeEventsCount: extras?.activeEventsCount ?? 0,
    ticketsSold: extras?.ticketsSold ?? 0,
    revenue: extras?.revenue ?? 0,
    paidOrdersCount: extras?.paidOrdersCount ?? 0,
    staffCount: extras?.staffCount ?? 0,
    incidentsCount: extras?.incidentsCount ?? 0,
  };
}

async function getOrganizerEventIds(organizerId: number): Promise<number[]> {
  const rows = await db
    .select({ id: eventsTable.id })
    .from(eventsTable)
    .where(eq(eventsTable.organizerId, organizerId));
  return rows.map((r) => r.id);
}

async function getOrganizerAggregates(organizerId: number, eventIds: number[]) {
  const now = new Date();
  const [eventsCountRow] = await db
    .select({ value: count() })
    .from(eventsTable)
    .where(eq(eventsTable.organizerId, organizerId));

  const [activeEventsRow] = await db
    .select({ value: count() })
    .from(eventsTable)
    .where(and(eq(eventsTable.organizerId, organizerId), gte(eventsTable.date, now)));

  let ticketsSold = 0;
  let revenue = 0;
  let paidOrdersCount = 0;
  let staffCount = 0;

  if (eventIds.length > 0) {
    const [sales] = await db
      .select({
        ticketsSold: sum(orderItemsTable.quantity).mapWith(Number),
        revenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(Number),
      })
      .from(orderItemsTable)
      .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
      .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
      .where(and(inArray(ticketTypesTable.eventId, eventIds), eq(ordersTable.status, "paid")));

    ticketsSold = Number(sales?.ticketsSold ?? 0);
    revenue = Number(sales?.revenue ?? 0);

    const [paidOrders] = await db
      .select({ value: count() })
      .from(ordersTable)
      .innerJoin(orderItemsTable, eq(ordersTable.id, orderItemsTable.orderId))
      .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
      .where(and(inArray(ticketTypesTable.eventId, eventIds), eq(ordersTable.status, "paid")));

    paidOrdersCount = Number(paidOrders?.value ?? 0);

    const [staffRow] = await db
      .select({ value: count() })
      .from(eventStaffTable)
      .where(and(inArray(eventStaffTable.eventId, eventIds), isNull(eventStaffTable.revokedAt)));

    staffCount = Number(staffRow?.value ?? 0);
  }

  const [reportsCount] = await db
    .select({ value: count() })
    .from(userReportsTable)
    .where(eq(userReportsTable.reportedUserId, organizerId));

  return {
    eventsCount: Number(eventsCountRow?.value ?? 0),
    activeEventsCount: Number(activeEventsRow?.value ?? 0),
    ticketsSold,
    revenue,
    paidOrdersCount,
    staffCount,
    incidentsCount: Number(reportsCount?.value ?? 0),
  };
}

async function requireOrganizerUser(id: number): Promise<User | null> {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user) return null;
  if (user.role !== "organizer" && !user.organizerStatus) return null;
  return user;
}

/** Compteurs pour badges / notifications admin (demandes de validation, etc.). */
router.get("/admin/organizers/badges", requireAdmin, asyncRoute(async (_req, res) => {
  const [pendingRow] = await db
    .select({ value: count() })
    .from(usersTable)
    .where(eq(usersTable.organizerStatus, "pending"));

  res.json({
    pending: Number(pendingRow?.value ?? 0),
  });
}));

router.get("/admin/organizers", requireAdmin, asyncRoute(async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  const accountStatus = String(req.query.status ?? "").trim();
  const organizerStatus = String(req.query.organizerStatus ?? "").trim();
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  const conditions = [
    or(eq(usersTable.role, "organizer"), sql`${usersTable.organizerStatus} IS NOT NULL`),
  ];

  if (q) {
    conditions.push(
      or(
        ilike(usersTable.email, `%${q}%`),
        ilike(usersTable.name, `%${q}%`),
        ilike(usersTable.phone, `%${q}%`),
      ),
    );
  }
  if (accountStatus && accountStatus !== "all") {
    conditions.push(eq(usersTable.accountStatus, accountStatus as AccountStatus));
  }
  if (organizerStatus && organizerStatus !== "all") {
    conditions.push(eq(usersTable.organizerStatus, organizerStatus as OrganizerStatus));
  }

  const users = await db
    .select()
    .from(usersTable)
    .where(and(...conditions))
    .orderBy(desc(usersTable.createdAt))
    .limit(limit)
    .offset(offset);

  const result = await Promise.all(
    users.map(async (user) => {
      const eventIds = await getOrganizerEventIds(user.id);
      const aggregates = await getOrganizerAggregates(user.id, eventIds);
      return serializeOrganizer(user, aggregates);
    }),
  );

  res.json(result);
}));

router.get("/admin/organizers/:id", requireAdmin, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid organizer id" });
    return;
  }

  const user = await requireOrganizerUser(id);
  if (!user) {
    res.status(404).json({ error: "Organizer not found" });
    return;
  }

  const eventIds = await getOrganizerEventIds(id);
  const aggregates = await getOrganizerAggregates(id, eventIds);

  const events = await db
    .select()
    .from(eventsTable)
    .where(eq(eventsTable.organizerId, id))
    .orderBy(desc(eventsTable.createdAt))
    .limit(100);

  const enrichedEvents = await Promise.all(
    events.map(async (ev) => {
      const [sales] = await db
        .select({
          ticketsSold: sum(orderItemsTable.quantity).mapWith(Number),
          revenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(Number),
        })
        .from(orderItemsTable)
        .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
        .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
        .where(and(eq(ticketTypesTable.eventId, ev.id), eq(ordersTable.status, "paid")));

      return {
        id: ev.id,
        title: ev.title,
        city: ev.city,
        venue: ev.venue,
        date: ev.date.toISOString(),
        isFeatured: ev.isFeatured,
        isSuspended: ev.isSuspended,
        remainingSeats: ev.remainingSeats,
        totalSeats: ev.totalSeats,
        currency: ev.currency,
        ticketsSold: Number(sales?.ticketsSold ?? 0),
        revenue: Number(sales?.revenue ?? 0),
        createdAt: ev.createdAt.toISOString(),
      };
    }),
  );

  let orders: Array<{
    id: number;
    status: string;
    total: number;
    currency: string;
    paymentMethod: string;
    holderName: string;
    holderEmail: string;
    createdAt: string;
  }> = [];

  if (eventIds.length > 0) {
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
      .where(inArray(ticketTypesTable.eventId, eventIds))
      .orderBy(desc(ordersTable.createdAt))
      .limit(80);

    const seen = new Set<number>();
    orders = orderRows
      .filter((o) => {
        if (seen.has(o.id)) return false;
        seen.add(o.id);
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
  }

  const refunds = orders.filter((o) =>
    ["refunded", "partially_refunded", "refund_pending"].includes(o.status),
  );

  const staffRows =
    eventIds.length > 0
      ? await db
          .select({
            id: eventStaffTable.id,
            eventId: eventStaffTable.eventId,
            userId: eventStaffTable.userId,
            role: eventStaffTable.role,
            revokedAt: eventStaffTable.revokedAt,
            createdAt: eventStaffTable.createdAt,
            userName: usersTable.name,
            userEmail: usersTable.email,
            eventTitle: eventsTable.title,
          })
          .from(eventStaffTable)
          .innerJoin(usersTable, eq(eventStaffTable.userId, usersTable.id))
          .innerJoin(eventsTable, eq(eventStaffTable.eventId, eventsTable.id))
          .where(inArray(eventStaffTable.eventId, eventIds))
          .orderBy(desc(eventStaffTable.createdAt))
          .limit(100)
      : [];

  const reports = await db
    .select()
    .from(userReportsTable)
    .where(eq(userReportsTable.reportedUserId, id))
    .orderBy(desc(userReportsTable.createdAt))
    .limit(50);

  const auditLogs = await db
    .select()
    .from(adminAuditLogsTable)
    .where(eq(adminAuditLogsTable.targetUserId, id))
    .orderBy(desc(adminAuditLogsTable.createdAt))
    .limit(50);

  res.json({
    organizer: serializeOrganizer(user, aggregates),
    stats: aggregates,
    events: enrichedEvents,
    orders,
    refunds,
    staff: staffRows.map((s) => ({
      id: s.id,
      eventId: s.eventId,
      eventTitle: s.eventTitle,
      userId: s.userId,
      userName: s.userName,
      userEmail: s.userEmail,
      role: s.role,
      revokedAt: s.revokedAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
    })),
    reports: reports.map((r) => ({
      id: r.id,
      reportType: r.reportType,
      message: r.message,
      status: r.status,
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
}));

router.patch("/admin/organizers/:id/validation", requireAdmin, asyncRoute(async (req, res) => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? "") as OrganizerStatus;
  const reason = String(req.body?.reason ?? "").trim() || null;

  if (!["pending", "approved", "rejected"].includes(status)) {
    res.status(400).json({ error: "status must be pending, approved or rejected" });
    return;
  }
  if ((status === "rejected" || status === "pending") && !reason) {
    res.status(400).json({ error: "reason required for rejection or pending reset" });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user || user.accountStatus === "deleted") {
    res.status(404).json({ error: "Organizer not found" });
    return;
  }

  const updates: Partial<User> = {
    organizerStatus: status,
    role: status === "approved" || status === "pending" ? "organizer" : user.role,
  };

  if (status === "approved") {
    updates.role = "organizer";
    updates.organizerAccessBlocked = false;
  }
  if (status === "rejected") {
    updates.organizerAccessBlocked = true;
  }

  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, id)).returning();
  await writeAudit(admin.email, id, `organizer_validation:${status}`, reason, {
    previous: user.organizerStatus,
  });

  const eventIds = await getOrganizerEventIds(id);
  const aggregates = await getOrganizerAggregates(id, eventIds);
  res.json(serializeOrganizer(updated, aggregates));
}));

router.patch("/admin/organizers/:id/status", requireAdmin, asyncRoute(async (req, res) => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const action = String(req.body?.action ?? "").trim();
  const reason = String(req.body?.reason ?? "").trim() || null;

  if (action !== "suspend" && action !== "reactivate") {
    res.status(400).json({ error: "action must be suspend or reactivate" });
    return;
  }
  if (action === "suspend" && !reason) {
    res.status(400).json({ error: "reason required for suspension" });
    return;
  }

  const user = await requireOrganizerUser(id);
  if (!user || user.accountStatus === "deleted") {
    res.status(404).json({ error: "Organizer not found" });
    return;
  }

  const updates: Partial<User> =
    action === "suspend"
      ? {
          accountStatus: "suspended",
          organizerStatus: "suspended",
          sessionVersion: user.sessionVersion + 1,
        }
      : {
          accountStatus: "active",
          organizerStatus: user.organizerStatus === "suspended" ? "approved" : user.organizerStatus,
        };

  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, id)).returning();
  await writeAudit(admin.email, id, `organizer_status:${action}`, reason, {
    previousAccountStatus: user.accountStatus,
    previousOrganizerStatus: user.organizerStatus,
  });

  const eventIds = await getOrganizerEventIds(id);
  const aggregates = await getOrganizerAggregates(id, eventIds);
  res.json(serializeOrganizer(updated, aggregates));
}));

router.patch("/admin/organizers/:id/commission", requireAdmin, asyncRoute(async (req, res) => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const reason = String(req.body?.reason ?? "").trim() || null;
  const rawRate = req.body?.commissionRate;

  if (rawRate === undefined || rawRate === null) {
    res.status(400).json({ error: "commissionRate required" });
    return;
  }
  if (!reason) {
    res.status(400).json({ error: "reason required for commission change" });
    return;
  }

  const commissionRate = Number(rawRate);
  if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 1) {
    res.status(400).json({ error: "commissionRate must be a number between 0 and 1" });
    return;
  }

  const user = await requireOrganizerUser(id);
  if (!user || user.accountStatus === "deleted") {
    res.status(404).json({ error: "Organizer not found" });
    return;
  }

  const [updated] = await db
    .update(usersTable)
    .set({ commissionRate })
    .where(eq(usersTable.id, id))
    .returning();

  await writeAudit(admin.email, id, "commission_rate:update", reason, {
    previous: user.commissionRate,
    next: commissionRate,
  });

  const eventIds = await getOrganizerEventIds(id);
  const aggregates = await getOrganizerAggregates(id, eventIds);
  res.json(serializeOrganizer(updated, aggregates));
}));

router.patch("/admin/organizers/:id/access", requireAdmin, asyncRoute(async (req, res) => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const reason = String(req.body?.reason ?? "").trim() || null;
  const blocked = req.body?.organizerAccessBlocked;

  if (typeof blocked !== "boolean") {
    res.status(400).json({ error: "organizerAccessBlocked boolean required" });
    return;
  }
  if (blocked && !reason) {
    res.status(400).json({ error: "reason required when blocking access" });
    return;
  }

  const user = await requireOrganizerUser(id);
  if (!user || user.accountStatus === "deleted") {
    res.status(404).json({ error: "Organizer not found" });
    return;
  }

  const [updated] = await db
    .update(usersTable)
    .set({ organizerAccessBlocked: blocked })
    .where(eq(usersTable.id, id))
    .returning();

  await writeAudit(admin.email, id, blocked ? "organizer_access:block" : "organizer_access:restore", reason, {
    previous: user.organizerAccessBlocked,
  });

  const eventIds = await getOrganizerEventIds(id);
  const aggregates = await getOrganizerAggregates(id, eventIds);
  res.json(serializeOrganizer(updated, aggregates));
}));

router.patch("/admin/organizers/:id/revoke-role", requireAdmin, asyncRoute(async (req, res) => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const reason = String(req.body?.reason ?? "").trim() || null;

  if (!reason) {
    res.status(400).json({ error: "reason required to revoke organizer role" });
    return;
  }

  const user = await requireOrganizerUser(id);
  if (!user || user.accountStatus === "deleted") {
    res.status(404).json({ error: "Organizer not found" });
    return;
  }

  // Keep events / sales history; demote to client and block organizer dashboard.
  const [updated] = await db
    .update(usersTable)
    .set({
      role: "client",
      organizerAccessBlocked: true,
      sessionVersion: user.sessionVersion + 1,
    })
    .where(eq(usersTable.id, id))
    .returning();

  await writeAudit(admin.email, id, "organizer_role:revoke", reason, {
    previousRole: user.role,
    previousOrganizerStatus: user.organizerStatus,
  });

  const eventIds = await getOrganizerEventIds(id);
  const aggregates = await getOrganizerAggregates(id, eventIds);
  res.json(serializeOrganizer(updated, aggregates));
}));

router.post("/admin/organizers/:id/revoke-staff", requireAdmin, asyncRoute(async (req, res) => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const reason = String(req.body?.reason ?? "").trim() || "Révocation globale staff";

  const user = await requireOrganizerUser(id);
  if (!user) {
    res.status(404).json({ error: "Organizer not found" });
    return;
  }

  const eventIds = await getOrganizerEventIds(id);
  if (eventIds.length === 0) {
    res.json({ ok: true, revoked: 0 });
    return;
  }

  const revoked = await db
    .update(eventStaffTable)
    .set({ revokedAt: new Date() })
    .where(and(inArray(eventStaffTable.eventId, eventIds), isNull(eventStaffTable.revokedAt)))
    .returning({ id: eventStaffTable.id });

  await writeAudit(admin.email, id, "organizer_staff:revoke_all", reason, {
    revoked: revoked.length,
    eventIds,
  });

  res.json({ ok: true, revoked: revoked.length });
}));

router.patch(
  "/admin/organizers/:id/events/:eventId/suspend",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req)!;
    const id = Number(req.params.id);
    const eventId = Number(req.params.eventId);
    const suspended = Boolean(req.body?.suspended);
    const reason = String(req.body?.reason ?? "").trim() || null;

    if (!Number.isFinite(id) || !Number.isFinite(eventId)) {
      res.status(400).json({ error: "Invalid ids" });
      return;
    }
    if (suspended && !reason) {
      res.status(400).json({ error: "reason required to suspend an event" });
      return;
    }

    const [event] = await db
      .select()
      .from(eventsTable)
      .where(and(eq(eventsTable.id, eventId), eq(eventsTable.organizerId, id)))
      .limit(1);

    if (!event) {
      res.status(404).json({ error: "Event not found for this organizer" });
      return;
    }

    const [updated] = await db
      .update(eventsTable)
      .set({ isSuspended: suspended })
      .where(eq(eventsTable.id, eventId))
      .returning();

    await writeAudit(
      admin.email,
      id,
      suspended ? "event_suspend" : "event_unsuspend",
      reason,
      { eventId, title: event.title },
    );

    res.json({
      id: updated.id,
      title: updated.title,
      isSuspended: updated.isSuspended,
    });
  }),
);

export default router;
