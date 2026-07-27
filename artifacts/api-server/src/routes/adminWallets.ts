import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { and, desc, eq, ilike, or, sql, count } from "drizzle-orm";
import {
  db,
  usersTable,
  organizerWalletsTable,
  adminAuditLogsTable,
  type WalletRequestStatus,
} from "@workspace/db";
import { getAdminFromRequest, requireAdmin } from "../lib/adminAuth";
import { createWalletDocSignedUrl } from "../lib/walletDocStorage";

const router: IRouter = Router();

const MIGRATION_HINT =
  "Schéma DB incomplet — exécutez supabase/migrations/add_organizer_wallets.sql";

function isMissingSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const lower = message.toLowerCase();
  return (
    lower.includes("organizer_wallets") ||
    lower.includes("wallet_request_status") ||
    lower.includes("wallet_payout_method") ||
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

function serializeListItem(
  wallet: typeof organizerWalletsTable.$inferSelect,
  organizer: { id: number; name: string; email: string; phone: string },
) {
  return {
    id: wallet.id,
    organizerId: organizer.id,
    organizerName: organizer.name,
    organizerEmail: organizer.email,
    organizerPhone: organizer.phone,
    status: wallet.status as WalletRequestStatus,
    legalName: wallet.legalName,
    documentType: wallet.documentType,
    payoutMethod: wallet.payoutMethod,
    accountName: wallet.accountName,
    emailVerifiedAtSubmit: wallet.emailVerifiedAtSubmit,
    submittedAt: wallet.submittedAt.toISOString(),
    reviewedAt: wallet.reviewedAt?.toISOString() ?? null,
    reviewedBy: wallet.reviewedBy ?? null,
    rejectionReason: wallet.rejectionReason ?? null,
  };
}

router.get(
  "/admin/wallets/badges",
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const [row] = await db
      .select({ value: count() })
      .from(organizerWalletsTable)
      .where(eq(organizerWalletsTable.status, "pending"));
    res.json({ pending: Number(row?.value ?? 0) });
  }),
);

router.get(
  "/admin/wallets",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const statusFilter =
      typeof req.query.status === "string" && req.query.status !== "all"
        ? (req.query.status as WalletRequestStatus)
        : null;

    const conditions = [];
    if (statusFilter) {
      conditions.push(eq(organizerWalletsTable.status, statusFilter));
    }
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(organizerWalletsTable.legalName, pattern),
          ilike(usersTable.name, pattern),
          ilike(usersTable.email, pattern),
          sql`${organizerWalletsTable.organizerId}::text = ${q}`,
        ),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await db
      .select({
        wallet: organizerWalletsTable,
        organizer: {
          id: usersTable.id,
          name: usersTable.name,
          email: usersTable.email,
          phone: usersTable.phone,
        },
      })
      .from(organizerWalletsTable)
      .innerJoin(usersTable, eq(organizerWalletsTable.organizerId, usersTable.id))
      .where(whereClause)
      .orderBy(desc(organizerWalletsTable.submittedAt))
      .limit(200);

    res.json(rows.map((r) => serializeListItem(r.wallet, r.organizer)));
  }),
);

router.get(
  "/admin/wallets/:id",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "ID invalide" });
      return;
    }

    const [row] = await db
      .select({
        wallet: organizerWalletsTable,
        organizer: usersTable,
      })
      .from(organizerWalletsTable)
      .innerJoin(usersTable, eq(organizerWalletsTable.organizerId, usersTable.id))
      .where(eq(organizerWalletsTable.id, id))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: "Demande introuvable" });
      return;
    }

    const { wallet, organizer } = row;
    const [idFrontUrl, idBackUrl, companyUrl] = await Promise.all([
      createWalletDocSignedUrl(wallet.idDocumentFrontPath),
      createWalletDocSignedUrl(wallet.idDocumentBackPath),
      createWalletDocSignedUrl(wallet.companyDocumentPath),
    ]);

    const auditLogs = await db
      .select()
      .from(adminAuditLogsTable)
      .where(
        and(
          eq(adminAuditLogsTable.targetUserId, organizer.id),
          sql`${adminAuditLogsTable.action} LIKE 'wallet_%'`,
        ),
      )
      .orderBy(desc(adminAuditLogsTable.createdAt))
      .limit(30);

    res.json({
      wallet: {
        ...serializeListItem(wallet, organizer),
        accountNumber: wallet.accountNumber,
        bankName: wallet.bankName ?? null,
        documents: {
          idFrontUrl,
          idBackUrl,
          companyUrl,
        },
        createdAt: wallet.createdAt.toISOString(),
        updatedAt: wallet.updatedAt.toISOString(),
      },
      organizer: {
        id: organizer.id,
        name: organizer.name,
        email: organizer.email,
        phone: organizer.phone,
        organizerStatus: organizer.organizerStatus ?? null,
        commissionRate: organizer.commissionRate ?? null,
        accountStatus: organizer.accountStatus,
      },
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
  "/admin/wallets/:id/validation",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const admin = getAdminFromRequest(req);
    if (!admin) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "ID invalide" });
      return;
    }

    const { status, reason } = req.body as {
      status?: WalletRequestStatus;
      reason?: string;
    };

    if (!status || !["pending", "approved", "rejected", "suspended"].includes(status)) {
      res.status(400).json({ error: "status invalide (pending|approved|rejected|suspended)" });
      return;
    }

    if ((status === "rejected" || status === "suspended" || status === "pending") && !reason?.trim()) {
      res.status(400).json({ error: "Motif requis pour ce statut." });
      return;
    }

    const [existing] = await db
      .select()
      .from(organizerWalletsTable)
      .where(eq(organizerWalletsTable.id, id))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: "Demande introuvable" });
      return;
    }

    const [updated] = await db
      .update(organizerWalletsTable)
      .set({
        status,
        rejectionReason: status === "approved" ? null : reason?.trim() ?? null,
        reviewedBy: admin.email,
        reviewedAt: new Date(),
      })
      .where(eq(organizerWalletsTable.id, id))
      .returning();

    await writeAudit(
      admin.email,
      existing.organizerId,
      `wallet_validation:${status}`,
      reason?.trim() ?? null,
      { walletId: id, previous: existing.status },
    );

    const [organizer] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, existing.organizerId))
      .limit(1);

    res.json(
      serializeListItem(updated!, {
        id: organizer!.id,
        name: organizer!.name,
        email: organizer!.email,
        phone: organizer!.phone,
      }),
    );
  }),
);

export default router;
