import { Router, type IRouter } from "express";
import bcrypt from "bcrypt";
import { and, desc, eq, ilike, or, isNull, count, inArray, gte, sql, ne } from "drizzle-orm";
import {
  db,
  usersTable,
  ordersTable,
  ticketsTable,
  eventsTable,
  eventStaffTable,
  adminAuditLogsTable,
  userReportsTable,
  eventReportsTable,
  type User,
} from "@workspace/db";
import {
  getAdminConfig,
  makeAdminToken,
  requireAdmin,
  validateAdminCredentials,
  getAdminFromRequest,
} from "../lib/adminAuth";
import {
  banSupabaseAuthUser,
  generatePasswordRecoveryLink,
} from "../lib/supabaseAuth";

const router: IRouter = Router();

type AccountStatus = User["accountStatus"];

function serializeAdminUser(
  user: User,
  extras?: { isStaff?: boolean; ordersCount?: number; ticketsCount?: number },
) {
  const isStaff = extras?.isStaff ?? false;
  const displayRole =
    user.role === "organizer" ? "organizer" : isStaff ? "staff" : "buyer";

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    role: user.role,
    displayRole,
    isStaff,
    avatarUrl: user.avatarUrl ?? null,
    accountStatus: user.accountStatus,
    organizerStatus: user.organizerStatus ?? null,
    commissionRate: user.commissionRate ?? null,
    purchaseBlocked: user.purchaseBlocked,
    organizerAccessBlocked: user.organizerAccessBlocked,
    flaggedDispute: user.flaggedDispute,
    flaggedFraud: user.flaggedFraud,
    sessionVersion: user.sessionVersion,
    deletedAt: user.deletedAt?.toISOString() ?? null,
    anonymizedAt: user.anonymizedAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    ordersCount: extras?.ordersCount ?? 0,
    ticketsCount: extras?.ticketsCount ?? 0,
  };
}

async function isUserStaff(userId: number): Promise<boolean> {
  const rows = await db
    .select({ id: eventStaffTable.id })
    .from(eventStaffTable)
    .where(and(eq(eventStaffTable.userId, userId), isNull(eventStaffTable.revokedAt)))
    .limit(1);
  return rows.length > 0;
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

router.post("/admin/login", async (req, res): Promise<void> => {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");

  if (!validateAdminCredentials(email, password)) {
    res.status(401).json({ error: "Invalid admin credentials" });
    return;
  }

  const config = getAdminConfig();
  const token = makeAdminToken(config.email);
  res.json({
    token,
    admin: {
      email: config.email,
      name: config.name,
      role: "platform_admin" as const,
    },
  });
});

router.get("/admin/me", requireAdmin, (req, res): void => {
  const admin = getAdminFromRequest(req)!;
  const config = getAdminConfig();
  res.json({
    email: admin.email,
    name: config.name,
    role: admin.role,
  });
});

/** KPIs dynamiques pour le tableau de bord admin. */
router.get("/admin/overview", requireAdmin, async (_req, res): Promise<void> => {
  const since = new Date();
  since.setDate(since.getDate() - 30);

  const [salesRow] = await db
    .select({
      total: sql<number>`coalesce(sum(${ordersTable.total}), 0)`,
      currency: sql<string>`coalesce(max(${ordersTable.currency}), 'XOF')`,
    })
    .from(ordersTable)
    .where(and(eq(ordersTable.status, "paid"), gte(ordersTable.createdAt, since)));

  const activeUsersWhere = and(
    isNull(usersTable.deletedAt),
    ne(usersTable.accountStatus, "deleted"),
  );

  const [clientsRow] = await db
    .select({ value: count() })
    .from(usersTable)
    .where(and(activeUsersWhere, eq(usersTable.role, "client")));

  const [organizersRow] = await db
    .select({ value: count() })
    .from(usersTable)
    .where(and(activeUsersWhere, eq(usersTable.role, "organizer")));

  const clientsCount = Number(clientsRow?.value ?? 0);
  const organizersCount = Number(organizersRow?.value ?? 0);

  const [activeEventsRow] = await db
    .select({ value: count() })
    .from(eventsTable)
    .where(
      and(
        eq(eventsTable.publicationStatus, "published"),
        eq(eventsTable.isSuspended, false),
        gte(eventsTable.date, new Date()),
      ),
    );

  const [openUserReports] = await db
    .select({ value: count() })
    .from(userReportsTable)
    .where(eq(userReportsTable.status, "open"));

  const [openEventReports] = await db
    .select({ value: count() })
    .from(eventReportsTable)
    .where(eq(eventReportsTable.status, "open"));

  const [openDisputes] = await db
    .select({ value: count() })
    .from(ordersTable)
    .where(eq(ordersTable.disputeStatus, "open"));

  res.json({
    salesPeriodTotal: Number(salesRow?.total ?? 0),
    salesCurrency: salesRow?.currency ?? "XOF",
    salesPeriodDays: 30,
    usersCount: clientsCount + organizersCount,
    clientsCount,
    organizersCount,
    activeEventsCount: Number(activeEventsRow?.value ?? 0),
    openIncidents:
      Number(openUserReports?.value ?? 0) +
      Number(openEventReports?.value ?? 0) +
      Number(openDisputes?.value ?? 0),
  });
});

router.get("/admin/users", requireAdmin, async (req, res): Promise<void> => {
  const q = String(req.query.q ?? "").trim();
  const role = String(req.query.role ?? "").trim(); // buyer|client|organizer|staff|all
  const status = String(req.query.status ?? "").trim(); // active|suspended|banned|deleted|all
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  const conditions = [];
  if (q) {
    conditions.push(
      or(
        ilike(usersTable.email, `%${q}%`),
        ilike(usersTable.name, `%${q}%`),
        ilike(usersTable.phone, `%${q}%`),
      ),
    );
  }
  if (status && status !== "all") {
    conditions.push(eq(usersTable.accountStatus, status as AccountStatus));
  }
  if (role === "organizer") {
    conditions.push(eq(usersTable.role, "organizer"));
  } else if (role === "client" || role === "buyer") {
    conditions.push(eq(usersTable.role, "client"));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  let users = await db
    .select()
    .from(usersTable)
    .where(whereClause)
    .orderBy(desc(usersTable.createdAt))
    .limit(limit)
    .offset(offset);

  if (role === "staff") {
    const staffRows = await db
      .select({ userId: eventStaffTable.userId })
      .from(eventStaffTable)
      .where(isNull(eventStaffTable.revokedAt));
    const staffIds = new Set(staffRows.map((r) => r.userId));
    users = users.filter((u) => staffIds.has(u.id));
  }

  const result = await Promise.all(
    users.map(async (user) => {
      const staff = await isUserStaff(user.id);
      const [orderStat] = await db
        .select({ value: count() })
        .from(ordersTable)
        .where(eq(ordersTable.userId, user.id));
      return serializeAdminUser(user, {
        isStaff: staff,
        ordersCount: Number(orderStat?.value ?? 0),
      });
    }),
  );

  res.json(result);
});

router.get("/admin/users/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid user id" });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const staff = await isUserStaff(user.id);
  const orders = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.userId, id))
    .orderBy(desc(ordersTable.createdAt))
    .limit(30);

  const orderIds = orders.map((o) => o.id);
  let tickets: (typeof ticketsTable.$inferSelect)[] = [];
  if (orderIds.length > 0) {
    tickets = await db
      .select()
      .from(ticketsTable)
      .where(inArray(ticketsTable.orderId, orderIds))
      .orderBy(desc(ticketsTable.createdAt))
      .limit(50);
  }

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

  const staffAssignments = await db
    .select()
    .from(eventStaffTable)
    .where(eq(eventStaffTable.userId, id))
    .orderBy(desc(eventStaffTable.createdAt))
    .limit(20);

  const activity = [
    ...orders.map((o) => ({
      type: "order" as const,
      at: o.createdAt.toISOString(),
      label: `Commande #${o.id} — ${o.status} — ${o.total} ${o.currency}`,
    })),
    ...auditLogs.map((a) => ({
      type: "admin" as const,
      at: a.createdAt.toISOString(),
      label: `${a.action}${a.reason ? ` — ${a.reason}` : ""}`,
    })),
    ...reports.map((r) => ({
      type: "report" as const,
      at: r.createdAt.toISOString(),
      label: `Signalement (${r.reportType}) — ${r.status}`,
    })),
  ]
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, 40);

  res.json({
    user: serializeAdminUser(user, {
      isStaff: staff,
      ordersCount: orders.length,
      ticketsCount: tickets.length,
    }),
    orders: orders.map((o) => ({
      id: o.id,
      status: o.status,
      total: o.total,
      currency: o.currency,
      paymentMethod: o.paymentMethod,
      createdAt: o.createdAt.toISOString(),
    })),
    tickets: tickets.map((t) => ({
      id: t.id,
      orderId: t.orderId,
      status: t.status,
      holderName: t.holderName,
      price: t.price,
      currency: t.currency,
      createdAt: t.createdAt.toISOString(),
    })),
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
    staffAssignments: staffAssignments.map((s) => ({
      id: s.id,
      eventId: s.eventId,
      role: s.role,
      revokedAt: s.revokedAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
    })),
    activity,
  });
});

router.patch("/admin/users/:id/status", requireAdmin, async (req, res): Promise<void> => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? "") as AccountStatus;
  const reason = String(req.body?.reason ?? "").trim() || null;

  if (!["active", "suspended", "banned"].includes(status)) {
    res.status(400).json({ error: "status must be active, suspended or banned" });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user || user.accountStatus === "deleted") {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const updates: Partial<User> = { accountStatus: status };
  if (status === "banned" || status === "suspended") {
    updates.sessionVersion = user.sessionVersion + 1;
  }

  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, id)).returning();
  await writeAudit(admin.email, id, `status:${status}`, reason, { previous: user.accountStatus });

  res.json(serializeAdminUser(updated, { isStaff: await isUserStaff(id) }));
});

router.post("/admin/users/:id/invalidate-sessions", requireAdmin, async (req, res): Promise<void> => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const reason = String(req.body?.reason ?? "").trim() || "Déconnexion forcée";

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const [updated] = await db
    .update(usersTable)
    .set({ sessionVersion: user.sessionVersion + 1 })
    .where(eq(usersTable.id, id))
    .returning();

  await writeAudit(admin.email, id, "invalidate_sessions", reason, {
    sessionVersion: updated.sessionVersion,
  });

  res.json({ ok: true, sessionVersion: updated.sessionVersion });
});

router.patch("/admin/users/:id/role", requireAdmin, async (req, res): Promise<void> => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const role = String(req.body?.role ?? "");
  const reason = String(req.body?.reason ?? "").trim() || null;
  const revokeStaff = Boolean(req.body?.revokeStaff);

  if (role !== "client" && role !== "organizer") {
    res.status(400).json({ error: "role must be client or organizer" });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user || user.accountStatus === "deleted") {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const roleUpdates: Partial<User> = { role: role as User["role"] };
  if (role === "organizer") {
    roleUpdates.organizerStatus = user.organizerStatus ?? "approved";
    roleUpdates.organizerAccessBlocked = false;
  } else if (user.role === "organizer") {
    roleUpdates.organizerAccessBlocked = true;
  }

  const [updated] = await db
    .update(usersTable)
    .set(roleUpdates)
    .where(eq(usersTable.id, id))
    .returning();

  if (revokeStaff) {
    await db
      .update(eventStaffTable)
      .set({ revokedAt: new Date() })
      .where(and(eq(eventStaffTable.userId, id), isNull(eventStaffTable.revokedAt)));
  }

  await writeAudit(admin.email, id, "change_role", reason, {
    previous: user.role,
    next: role,
    revokeStaff,
  });

  res.json(serializeAdminUser(updated, { isStaff: await isUserStaff(id) }));
});

router.post("/admin/users/:id/password-recovery", requireAdmin, async (req, res): Promise<void> => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const reason = String(req.body?.reason ?? "").trim() || "Reset accès demandé par admin";

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user || user.accountStatus === "deleted") {
    res.status(404).json({ error: "User not found" });
    return;
  }

  try {
    const link = await generatePasswordRecoveryLink(user.email);
    await writeAudit(admin.email, id, "password_recovery", reason);
    res.json({ ok: true, recoveryLink: link });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Recovery failed";
    res.status(500).json({ error: message });
  }
});

router.patch("/admin/users/:id/flags", requireAdmin, async (req, res): Promise<void> => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const reason = String(req.body?.reason ?? "").trim() || null;

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user || user.accountStatus === "deleted") {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const updates: Partial<User> = {};
  if (typeof req.body?.flaggedDispute === "boolean") updates.flaggedDispute = req.body.flaggedDispute;
  if (typeof req.body?.flaggedFraud === "boolean") updates.flaggedFraud = req.body.flaggedFraud;
  if (typeof req.body?.purchaseBlocked === "boolean") updates.purchaseBlocked = req.body.purchaseBlocked;
  if (typeof req.body?.organizerAccessBlocked === "boolean") {
    updates.organizerAccessBlocked = req.body.organizerAccessBlocked;
  }

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "No flags provided" });
    return;
  }

  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, id)).returning();
  await writeAudit(admin.email, id, "update_flags", reason, updates as Record<string, unknown>);

  res.json(serializeAdminUser(updated, { isStaff: await isUserStaff(id) }));
});

router.post("/admin/users/:id/anonymize", requireAdmin, async (req, res): Promise<void> => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const reason = String(req.body?.reason ?? "").trim() || "Anonymisation RGPD";

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  if (user.accountStatus === "deleted") {
    res.status(400).json({ error: "User already anonymized" });
    return;
  }

  const now = new Date();
  const randomHash = await bcrypt.hash(`anon-${id}-${Date.now()}`, 10);
  const [updated] = await db
    .update(usersTable)
    .set({
      email: `deleted+${id}@anon.billetci.local`,
      name: "Compte anonymisé",
      phone: "—",
      avatarUrl: null,
      passwordHash: randomHash,
      accountStatus: "deleted",
      purchaseBlocked: true,
      organizerAccessBlocked: true,
      sessionVersion: user.sessionVersion + 1,
      deletedAt: now,
      anonymizedAt: now,
    })
    .where(eq(usersTable.id, id))
    .returning();

  await db
    .update(eventStaffTable)
    .set({ revokedAt: now })
    .where(and(eq(eventStaffTable.userId, id), isNull(eventStaffTable.revokedAt)));

  if (user.authId) {
    try {
      await banSupabaseAuthUser(user.authId);
    } catch {
      // best-effort
    }
  }

  await writeAudit(admin.email, id, "anonymize", reason, { previousEmail: user.email });

  res.json(serializeAdminUser(updated, { isStaff: false }));
});

router.post("/admin/users/:id/reports", requireAdmin, async (req, res): Promise<void> => {
  const admin = getAdminFromRequest(req)!;
  const id = Number(req.params.id);
  const message = String(req.body?.message ?? "").trim();
  const reportType = String(req.body?.reportType ?? "other").trim() || "other";

  if (!message) {
    res.status(400).json({ error: "message required" });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const [report] = await db
    .insert(userReportsTable)
    .values({
      reportedUserId: id,
      reportType,
      message,
      status: "open",
    })
    .returning();

  await writeAudit(admin.email, id, "create_report", null, {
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
});

export default router;
