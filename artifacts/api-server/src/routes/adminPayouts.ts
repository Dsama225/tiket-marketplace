import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { and, desc, eq, ilike, inArray, or, sql, sum, count } from "drizzle-orm";
import {
  db,
  usersTable,
  organizerWalletsTable,
  organizerWalletPayoutsTable,
  adminAuditLogsTable,
  type WalletPayoutStatus,
} from "@workspace/db";
import { getAdminFromRequest, requireAdmin } from "../lib/adminAuth";
import {
  adminAdjustWalletBalance,
  adminDeferPayout,
  adminFailPayout,
  adminMarkPayoutPaid,
  adminRejectPayout,
  adminRequeuePayout,
  backfillSaleCreditsForOrganizer,
  getLedgerBalance,
  getOrganizerWalletReconciliation,
  listLedgerEntries,
  parsePositiveId,
  serializeLedgerEntry,
  serializePayoutAdmin,
} from "../lib/walletLedger";

const router: IRouter = Router();

const MIGRATION_HINT =
  "Schéma DB incomplet — exécutez supabase/migrations/add_organizer_wallet_ledger.sql et add_admin_wallet_payouts.sql";

const ACTIVE_STATUSES = ["pending", "deferred"] as const;

const ALLOWED_PAYOUT_STATUSES = new Set<WalletPayoutStatus>([
  "pending",
  "deferred",
  "paid",
  "rejected",
  "failed",
  "cancelled",
]);

function isMissingSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const lower = message.toLowerCase();
  return (
    lower.includes("organizer_wallet") ||
    lower.includes("wallet_payout") ||
    lower.includes("payment_reference") ||
    lower.includes("admin_note") ||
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
      const status =
        message.includes("requis") ||
        message.includes("invalide") ||
        message.includes("insuffisant") ||
        message.includes("Seuls") ||
        message.includes("introuvable") ||
        message.includes("déjà") ||
        message.includes("trop élevé") ||
        message.includes("Organisateur")
          ? 400
          : 500;
      res.status(status).json({ error: message });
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

function requireAdminActor(req: Request, res: Response) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
  return admin;
}

router.get(
  "/admin/payouts/badges",
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const [pending] = await db
      .select({ value: count() })
      .from(organizerWalletPayoutsTable)
      .where(eq(organizerWalletPayoutsTable.status, "pending"));
    const [deferred] = await db
      .select({ value: count() })
      .from(organizerWalletPayoutsTable)
      .where(eq(organizerWalletPayoutsTable.status, "deferred"));
    res.json({
      pending: Number(pending?.value ?? 0),
      deferred: Number(deferred?.value ?? 0),
      attention: Number(pending?.value ?? 0) + Number(deferred?.value ?? 0),
    });
  }),
);

router.get(
  "/admin/payouts",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const qRaw = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const q = qRaw.slice(0, 80);
    const statusRaw =
      typeof req.query.status === "string" && req.query.status !== "all"
        ? req.query.status
        : null;
    const statusFilter =
      statusRaw && ALLOWED_PAYOUT_STATUSES.has(statusRaw as WalletPayoutStatus)
        ? (statusRaw as WalletPayoutStatus)
        : null;

    const conditions = [];
    if (statusFilter) {
      conditions.push(eq(organizerWalletPayoutsTable.status, statusFilter));
    }
    if (q) {
      const pattern = `%${q.replace(/[%_]/g, "")}%`;
      conditions.push(
        or(
          ilike(usersTable.name, pattern),
          ilike(usersTable.email, pattern),
          ilike(organizerWalletsTable.legalName, pattern),
          sql`${organizerWalletPayoutsTable.id}::text = ${q}`,
          sql`${organizerWalletPayoutsTable.organizerId}::text = ${q}`,
        ),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await db
      .select({
        payout: organizerWalletPayoutsTable,
        organizer: {
          id: usersTable.id,
          name: usersTable.name,
          email: usersTable.email,
          phone: usersTable.phone,
        },
        legalName: organizerWalletsTable.legalName,
      })
      .from(organizerWalletPayoutsTable)
      .innerJoin(usersTable, eq(organizerWalletPayoutsTable.organizerId, usersTable.id))
      .innerJoin(
        organizerWalletsTable,
        eq(organizerWalletPayoutsTable.walletId, organizerWalletsTable.id),
      )
      .where(whereClause)
      .orderBy(desc(organizerWalletPayoutsTable.requestedAt))
      .limit(200);

    const organizerIds = [...new Set(rows.map((r) => r.organizer.id))];
    const balanceByOrg = new Map<number, number>();
    const pendingByOrg = new Map<number, number>();

    for (const orgId of organizerIds) {
      balanceByOrg.set(orgId, await getLedgerBalance(orgId));
      const [pend] = await db
        .select({
          value: sum(organizerWalletPayoutsTable.amount).mapWith(Number),
        })
        .from(organizerWalletPayoutsTable)
        .where(
          and(
            eq(organizerWalletPayoutsTable.organizerId, orgId),
            inArray(organizerWalletPayoutsTable.status, [...ACTIVE_STATUSES]),
          ),
        );
      pendingByOrg.set(orgId, Number(pend?.value ?? 0));
    }

    res.json(
      rows.map((r) => ({
        ...serializePayoutAdmin(r.payout),
        organizerName: r.organizer.name,
        organizerEmail: r.organizer.email,
        organizerPhone: r.organizer.phone,
        legalName: r.legalName,
        availableBalance: balanceByOrg.get(r.organizer.id) ?? 0,
        pendingAmount: pendingByOrg.get(r.organizer.id) ?? 0,
      })),
    );
  }),
);

/** Routes organisateur AVANT /:id pour éviter le conflit Express. */
router.post(
  "/admin/payouts/organizers/:organizerId/adjust",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = requireAdminActor(req, res);
    if (!admin) return;

    const organizerId = parsePositiveId(req.params.organizerId);
    if (!organizerId) {
      res.status(400).json({ error: "organizerId invalide" });
      return;
    }

    const body = req.body as {
      amount?: number;
      reason?: string;
      idempotencyKey?: string;
    };

    const result = await adminAdjustWalletBalance({
      organizerId,
      amount: Number(body.amount),
      reason: body.reason ?? "",
      adminEmail: admin.email,
      idempotencyKey: body.idempotencyKey ?? null,
    });

    await writeAudit(admin.email, organizerId, "wallet_adjustment", body.reason, {
      amount: result.amount,
      balanceAfter: result.balanceAfter,
      ledgerId: result.id,
      created: result.created,
    });

    const balance = await getLedgerBalance(organizerId);
    res.status(result.created ? 201 : 200).json({
      ok: true,
      amount: result.amount,
      balanceAfter: result.balanceAfter,
      balance,
      created: result.created,
    });
  }),
);

router.get(
  "/admin/payouts/organizers/:organizerId/reconciliation",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const organizerId = parsePositiveId(req.params.organizerId);
    if (!organizerId) {
      res.status(400).json({ error: "organizerId invalide" });
      return;
    }
    const reconciliation = await getOrganizerWalletReconciliation(organizerId);
    res.json(reconciliation);
  }),
);

router.get(
  "/admin/payouts/:id",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "ID invalide" });
      return;
    }

    const [row] = await db
      .select({
        payout: organizerWalletPayoutsTable,
        organizer: usersTable,
        wallet: organizerWalletsTable,
      })
      .from(organizerWalletPayoutsTable)
      .innerJoin(usersTable, eq(organizerWalletPayoutsTable.organizerId, usersTable.id))
      .innerJoin(
        organizerWalletsTable,
        eq(organizerWalletPayoutsTable.walletId, organizerWalletsTable.id),
      )
      .where(eq(organizerWalletPayoutsTable.id, id))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: "Versement introuvable" });
      return;
    }

    await backfillSaleCreditsForOrganizer(row.organizer.id);
    const reconciliation = await getOrganizerWalletReconciliation(row.organizer.id);
    const ledger = await listLedgerEntries(row.organizer.id, 40);

    const auditLogs = await db
      .select()
      .from(adminAuditLogsTable)
      .where(
        and(
          eq(adminAuditLogsTable.targetUserId, row.organizer.id),
          sql`(${adminAuditLogsTable.action} LIKE 'payout_%' OR ${adminAuditLogsTable.action} LIKE 'wallet_adjustment%')`,
        ),
      )
      .orderBy(desc(adminAuditLogsTable.createdAt))
      .limit(40);

    res.json({
      payout: {
        ...serializePayoutAdmin(row.payout),
        organizerName: row.organizer.name,
        organizerEmail: row.organizer.email,
        organizerPhone: row.organizer.phone,
        legalName: row.wallet.legalName,
        availableBalance: reconciliation.availableBalance,
        pendingAmount: reconciliation.pendingPayoutAmount,
      },
      organizer: {
        id: row.organizer.id,
        name: row.organizer.name,
        email: row.organizer.email,
        phone: row.organizer.phone,
        commissionRate: row.organizer.commissionRate,
      },
      wallet: {
        id: row.wallet.id,
        legalName: row.wallet.legalName,
        status: row.wallet.status,
        payoutMethod: row.wallet.payoutMethod,
      },
      reconciliation,
      ledger: ledger.map(serializeLedgerEntry),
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
  "/admin/payouts/:id/pay",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = requireAdminActor(req, res);
    if (!admin) return;
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "ID invalide" });
      return;
    }
    const { paymentReference, reason } = req.body as {
      paymentReference?: string;
      reason?: string;
    };
    const updated = await adminMarkPayoutPaid({
      payoutId: id,
      adminEmail: admin.email,
      paymentReference: paymentReference ?? "",
      reason,
    });
    await writeAudit(admin.email, updated.organizerId, "payout_paid", reason, {
      payoutId: id,
      paymentReference: updated.paymentReference,
      amount: updated.amount,
    });
    res.json(serializePayoutAdmin(updated));
  }),
);

router.patch(
  "/admin/payouts/:id/reject",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = requireAdminActor(req, res);
    if (!admin) return;
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "ID invalide" });
      return;
    }
    const { reason } = req.body as { reason?: string };
    const updated = await adminRejectPayout({
      payoutId: id,
      adminEmail: admin.email,
      reason: reason ?? "",
    });
    await writeAudit(admin.email, updated.organizerId, "payout_rejected", reason, {
      payoutId: id,
      amount: updated.amount,
    });
    res.json(serializePayoutAdmin(updated));
  }),
);

router.patch(
  "/admin/payouts/:id/defer",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = requireAdminActor(req, res);
    if (!admin) return;
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "ID invalide" });
      return;
    }
    const { reason } = req.body as { reason?: string };
    const updated = await adminDeferPayout({
      payoutId: id,
      adminEmail: admin.email,
      reason: reason ?? "",
    });
    await writeAudit(admin.email, updated.organizerId, "payout_deferred", reason, {
      payoutId: id,
      amount: updated.amount,
    });
    res.json(serializePayoutAdmin(updated));
  }),
);

router.patch(
  "/admin/payouts/:id/fail",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = requireAdminActor(req, res);
    if (!admin) return;
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "ID invalide" });
      return;
    }
    const { reason } = req.body as { reason?: string };
    const updated = await adminFailPayout({
      payoutId: id,
      adminEmail: admin.email,
      reason: reason ?? "",
    });
    await writeAudit(admin.email, updated.organizerId, "payout_failed", reason, {
      payoutId: id,
      amount: updated.amount,
    });
    res.json(serializePayoutAdmin(updated));
  }),
);

router.patch(
  "/admin/payouts/:id/requeue",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = requireAdminActor(req, res);
    if (!admin) return;
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "ID invalide" });
      return;
    }
    const { reason } = req.body as { reason?: string };
    const updated = await adminRequeuePayout({
      payoutId: id,
      adminEmail: admin.email,
      reason,
    });
    await writeAudit(admin.email, updated.organizerId, "payout_requeued", reason, {
      payoutId: id,
    });
    res.json(serializePayoutAdmin(updated));
  }),
);

export default router;
