import { and, asc, desc, eq, inArray, sql, sum } from "drizzle-orm";
import {
  db,
  usersTable,
  eventsTable,
  ordersTable,
  orderItemsTable,
  ticketTypesTable,
  organizerWalletsTable,
  organizerWalletLedgerTable,
  organizerWalletPayoutsTable,
  type OrganizerWallet,
  type WalletLedgerEntryType,
} from "@workspace/db";

export const DEFAULT_COMMISSION_RATE = 0.1;
export const MIN_PAYOUT_AMOUNT = 5_000;
export const MAX_PAYOUT_AMOUNT = 50_000_000;

const MAX_ADMIN_NOTE_LEN = 500;
const MAX_PAYMENT_REF_LEN = 120;

/** Types qui composent le solde disponible (reversable). */
const AVAILABLE_ENTRY_TYPES: WalletLedgerEntryType[] = [
  "sale_net",
  "payout_hold",
  "payout_release",
  "adjustment",
];

/** Types du solde en attente (ventes avant fin d'événement). */
const PENDING_ENTRY_TYPES: WalletLedgerEntryType[] = ["sale_pending"];

function saleReleaseGraceMs(): number {
  const raw = process.env.SALE_RELEASE_GRACE_MINUTES?.trim();
  if (raw === undefined || raw === "") return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, 7 * 24 * 60) * 60_000;
}

export function getEventEndsAt(event: { date: Date; endDate: Date | null }): Date {
  return event.endDate ?? event.date;
}

export function isEventMaturedForRelease(
  event: { date: Date; endDate: Date | null },
  now = new Date(),
): boolean {
  return getEventEndsAt(event).getTime() + saleReleaseGraceMs() <= now.getTime();
}

function isAvailableEntryType(entryType: WalletLedgerEntryType): boolean {
  return (AVAILABLE_ENTRY_TYPES as string[]).includes(entryType);
}

/** Texte admin : trim, anti-contrôle, longueur bornée. */
export function sanitizeAdminText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  return raw.trim().replace(/[\u0000-\u001F\u007F]/g, "").slice(0, maxLen);
}

export function parsePositiveId(raw: unknown): number | null {
  const n = typeof raw === "string" ? Number(raw) : typeof raw === "number" ? raw : NaN;
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return n;
}

function roundXof(value: number): number {
  return Math.max(0, Math.round(value));
}

function isUniqueViolation(error: unknown): boolean {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code)
      : "";
  return code === "23505";
}

/** Montant entier XOF strict (anti-injection / décimales). */
export function parsePayoutAmount(raw: unknown): number {
  if (typeof raw === "string" && raw.trim() !== "") {
    if (!/^\d+$/.test(raw.trim())) {
      throw new Error("Montant invalide (entier requis).");
    }
    raw = Number(raw.trim());
  }
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    throw new Error("Montant invalide.");
  }
  if (!Number.isInteger(raw)) {
    throw new Error("Montant invalide (entier requis).");
  }
  if (!Number.isSafeInteger(raw) || raw <= 0) {
    throw new Error("Montant invalide.");
  }
  return raw;
}

async function sumEntryTypes(
  organizerId: number,
  entryTypes: WalletLedgerEntryType[],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx?: any,
): Promise<number> {
  const client = tx ?? db;
  const [row] = await client
    .select({
      balance: sum(organizerWalletLedgerTable.amount).mapWith(Number),
    })
    .from(organizerWalletLedgerTable)
    .where(
      and(
        eq(organizerWalletLedgerTable.organizerId, organizerId),
        inArray(organizerWalletLedgerTable.entryType, entryTypes),
      ),
    );
  return Number(row?.balance ?? 0);
}

/** Solde disponible (reversable) — hors ventes en attente de fin d'événement. */
export async function getAvailableBalance(organizerId: number): Promise<number> {
  return sumEntryTypes(organizerId, AVAILABLE_ENTRY_TYPES);
}

/** Solde en attente (ventes nettes avant libération post-événement). */
export async function getPendingBalance(organizerId: number): Promise<number> {
  return sumEntryTypes(organizerId, PENDING_ENTRY_TYPES);
}

/** @deprecated alias — utilise getAvailableBalance */
export async function getLedgerBalance(organizerId: number): Promise<number> {
  return getAvailableBalance(organizerId);
}

async function appendLedgerEntry(input: {
  organizerId: number;
  walletId: number | null;
  entryType: WalletLedgerEntryType;
  amount: number;
  currency?: string;
  referenceType?: string | null;
  referenceId?: number | null;
  idempotencyKey: string;
  description?: string;
  metadata?: Record<string, unknown>;
}): Promise<{ id: number; balanceAfter: number; created: boolean }> {
  const existing = await db
    .select({
      id: organizerWalletLedgerTable.id,
      balanceAfter: organizerWalletLedgerTable.balanceAfter,
    })
    .from(organizerWalletLedgerTable)
    .where(eq(organizerWalletLedgerTable.idempotencyKey, input.idempotencyKey))
    .limit(1);

  if (existing[0]) {
    return { id: existing[0].id, balanceAfter: existing[0].balanceAfter, created: false };
  }

  const bucketTypes = isAvailableEntryType(input.entryType)
    ? AVAILABLE_ENTRY_TYPES
    : PENDING_ENTRY_TYPES;

  try {
    return await db.transaction(async (tx) => {
      const again = await tx
        .select({
          id: organizerWalletLedgerTable.id,
          balanceAfter: organizerWalletLedgerTable.balanceAfter,
        })
        .from(organizerWalletLedgerTable)
        .where(eq(organizerWalletLedgerTable.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (again[0]) {
        return { id: again[0].id, balanceAfter: again[0].balanceAfter, created: false };
      }

      // Verrouille le portefeuille (ou une ligne sentinelle) pour sérialiser le solde
      if (input.walletId != null) {
        await tx.execute(
          sql`SELECT id FROM organizer_wallets WHERE id = ${input.walletId} FOR UPDATE`,
        );
      } else {
        await tx.execute(
          sql`SELECT id FROM users WHERE id = ${input.organizerId} FOR UPDATE`,
        );
      }

      const current = await sumEntryTypes(input.organizerId, bucketTypes, tx);
      const balanceAfter = current + input.amount;
      if (!Number.isSafeInteger(input.amount)) {
        throw new Error("Montant invalide.");
      }
      // Jamais de solde de bucket négatif (hold / débit / clear pending)
      if (balanceAfter < 0) {
        throw new Error("Solde insuffisant.");
      }

      const [inserted] = await tx
        .insert(organizerWalletLedgerTable)
        .values({
          organizerId: input.organizerId,
          walletId: input.walletId,
          entryType: input.entryType,
          amount: input.amount,
          currency: input.currency ?? "XOF",
          balanceAfter,
          referenceType: input.referenceType ?? null,
          referenceId: input.referenceId ?? null,
          idempotencyKey: input.idempotencyKey,
          description: input.description ?? null,
          metadata: input.metadata ?? {},
        })
        .returning({
          id: organizerWalletLedgerTable.id,
          balanceAfter: organizerWalletLedgerTable.balanceAfter,
        });

      return { id: inserted!.id, balanceAfter: inserted!.balanceAfter, created: true };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const [row] = await db
        .select({
          id: organizerWalletLedgerTable.id,
          balanceAfter: organizerWalletLedgerTable.balanceAfter,
        })
        .from(organizerWalletLedgerTable)
        .where(eq(organizerWalletLedgerTable.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (row) return { id: row.id, balanceAfter: row.balanceAfter, created: false };
    }
    throw error;
  }
}

/** Crédite le(s) organisateur(s) après paiement (pending jusqu'à fin d'événement, sinon available). */
export async function creditOrganizersFromPaidOrder(orderId: number): Promise<void> {
  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId)).limit(1);
  if (!order || order.status !== "paid") return;

  const lines = await db
    .select({
      organizerId: eventsTable.organizerId,
      eventId: eventsTable.id,
      eventDate: eventsTable.date,
      eventEndDate: eventsTable.endDate,
      lineTotal: sql<number>`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`.mapWith(
        Number,
      ),
      currency: ordersTable.currency,
    })
    .from(orderItemsTable)
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .innerJoin(eventsTable, eq(ticketTypesTable.eventId, eventsTable.id))
    .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
    .where(eq(orderItemsTable.orderId, orderId));

  if (lines.length === 0) return;

  type Bucket = {
    gross: number;
    currency: string;
    eventDate: Date;
    eventEndDate: Date | null;
  };
  const byOrgEvent = new Map<string, Bucket & { organizerId: number; eventId: number }>();

  for (const line of lines) {
    if (line.organizerId == null) continue;
    const key = `${line.organizerId}:${line.eventId}`;
    const prev = byOrgEvent.get(key) ?? {
      organizerId: line.organizerId,
      eventId: line.eventId,
      gross: 0,
      currency: line.currency || "XOF",
      eventDate: line.eventDate,
      eventEndDate: line.eventEndDate,
    };
    prev.gross += Number(line.lineTotal ?? 0);
    byOrgEvent.set(key, prev);
  }

  for (const bucket of byOrgEvent.values()) {
    const { organizerId, eventId, gross, currency, eventDate, eventEndDate } = bucket;
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, organizerId)).limit(1);
    if (!user || user.role !== "organizer") continue;
    if (user.accountStatus !== "active") continue;

    const [wallet] = await db
      .select()
      .from(organizerWalletsTable)
      .where(eq(organizerWalletsTable.organizerId, organizerId))
      .limit(1);

    const rate = user.commissionRate ?? DEFAULT_COMMISSION_RATE;
    const net = roundXof(gross * (1 - rate));
    if (net <= 0) continue;

    const matured = isEventMaturedForRelease({ date: eventDate, endDate: eventEndDate });
    const entryType: WalletLedgerEntryType = matured ? "sale_net" : "sale_pending";
    const legacyKey = `sale_net:order:${orderId}:organizer:${organizerId}`;
    const idempotencyKey = matured
      ? `sale_net:order:${orderId}:organizer:${organizerId}:event:${eventId}`
      : `sale_pending:order:${orderId}:organizer:${organizerId}:event:${eventId}`;

    // Compat : ancienne clé sans eventId (crédits déjà passés en available)
    if (matured) {
      const [legacy] = await db
        .select({ id: organizerWalletLedgerTable.id })
        .from(organizerWalletLedgerTable)
        .where(eq(organizerWalletLedgerTable.idempotencyKey, legacyKey))
        .limit(1);
      if (legacy) continue;
    }

    await appendLedgerEntry({
      organizerId,
      walletId: wallet?.id ?? null,
      entryType,
      amount: net,
      currency,
      referenceType: "order",
      referenceId: orderId,
      idempotencyKey,
      description: matured
        ? `Vente nette disponible — commande #${orderId} (événement #${eventId})`
        : `Vente nette en attente — commande #${orderId} (événement #${eventId})`,
      metadata: {
        gross: roundXof(gross),
        commissionRate: rate,
        net,
        eventId,
        status: matured ? "available" : "pending",
      },
    });
  }
}

/**
 * Débite le ledger organisateur après remboursement (idempotent).
 * Montant proportionnel au net crédité pour la commande.
 * Si solde insuffisant, débit partiel jusqu'à 0 (ajustement).
 */
export async function debitOrganizersForRefundedOrder(
  orderId: number,
  refundId: number,
  refundAmount: number,
): Promise<void> {
  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId)).limit(1);
  if (!order || refundAmount <= 0 || order.total <= 0) return;

  const ratio = Math.min(1, refundAmount / order.total);

  const credits = await db
    .select()
    .from(organizerWalletLedgerTable)
    .where(
      and(
        inArray(organizerWalletLedgerTable.entryType, ["sale_net", "sale_pending"]),
        eq(organizerWalletLedgerTable.referenceType, "order"),
        eq(organizerWalletLedgerTable.referenceId, orderId),
      ),
    );

  for (const credit of credits) {
    if (credit.amount <= 0) continue;
    const targetDebit = roundXof(credit.amount * ratio);
    if (targetDebit <= 0) continue;

    const clawbackType: WalletLedgerEntryType =
      credit.entryType === "sale_pending" ? "sale_pending" : "adjustment";
    const bucketBalance =
      clawbackType === "sale_pending"
        ? await getPendingBalance(credit.organizerId)
        : await getAvailableBalance(credit.organizerId);
    const debit = Math.min(targetDebit, Math.max(0, bucketBalance));
    if (debit <= 0) continue;

    try {
      await appendLedgerEntry({
        organizerId: credit.organizerId,
        walletId: credit.walletId,
        entryType: clawbackType,
        amount: -debit,
        currency: credit.currency || order.currency || "XOF",
        referenceType: "refund",
        referenceId: refundId,
        idempotencyKey: `refund_clawback:${credit.entryType}:order:${orderId}:organizer:${credit.organizerId}:refund:${refundId}:ledger:${credit.id}`,
        description: `Clawback remboursement #${refundId} (commande #${orderId})`,
        metadata: {
          orderId,
          refundId,
          refundAmount: roundXof(refundAmount),
          originalNet: credit.amount,
          originalEntryType: credit.entryType,
          targetDebit,
          appliedDebit: debit,
          ratio,
        },
      });
    } catch {
      // Ne bloque pas le remboursement admin si le ledger refuse (solde concurrent, etc.)
    }
  }
}

/** Rattrapage des ventes payées non encore créditées + libération des maturés. */
export async function backfillSaleCreditsForOrganizer(organizerId: number): Promise<number> {
  const eventRows = await db
    .select({ id: eventsTable.id })
    .from(eventsTable)
    .where(eq(eventsTable.organizerId, organizerId));
  const eventIds = eventRows.map((e) => e.id);
  if (eventIds.length === 0) {
    await releaseMaturedSaleCredits({ organizerId });
    return 0;
  }

  const paidOrders = await db
    .selectDistinct({ orderId: ordersTable.id })
    .from(orderItemsTable)
    .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .where(and(inArray(ticketTypesTable.eventId, eventIds), eq(ordersTable.status, "paid")));

  let created = 0;
  for (const row of paidOrders) {
    const prefixNet = `sale_net:order:${row.orderId}:organizer:${organizerId}`;
    const prefixPending = `sale_pending:order:${row.orderId}:organizer:${organizerId}`;
    const existing = await db
      .select({ id: organizerWalletLedgerTable.id })
      .from(organizerWalletLedgerTable)
      .where(
        and(
          eq(organizerWalletLedgerTable.organizerId, organizerId),
          eq(organizerWalletLedgerTable.referenceType, "order"),
          eq(organizerWalletLedgerTable.referenceId, row.orderId),
          inArray(organizerWalletLedgerTable.entryType, ["sale_net", "sale_pending"]),
          sql`(${organizerWalletLedgerTable.idempotencyKey} = ${prefixNet}
            OR ${organizerWalletLedgerTable.idempotencyKey} LIKE ${prefixNet + ":%"}
            OR ${organizerWalletLedgerTable.idempotencyKey} LIKE ${prefixPending + ":%"})`,
        ),
      )
      .limit(1);
    if (existing[0]) continue;
    await creditOrganizersFromPaidOrder(row.orderId);
    created += 1;
  }

  await releaseMaturedSaleCredits({ organizerId });
  return created;
}

/**
 * Libère dynamiquement les soldes pending → available pour les événements terminés.
 * Idempotent ; conçu pour cron + appels à la lecture portefeuille.
 */
export async function releaseMaturedSaleCredits(options?: {
  organizerId?: number;
  limit?: number;
}): Promise<{ released: number; amount: number }> {
  const limit = Math.min(Math.max(1, options?.limit ?? 200), 500);

  const conditions = [
    eq(organizerWalletLedgerTable.entryType, "sale_pending"),
    sql`${organizerWalletLedgerTable.amount} > 0`,
  ];
  if (options?.organizerId != null) {
    conditions.push(eq(organizerWalletLedgerTable.organizerId, options.organizerId));
  }

  const pendingRows = await db
    .select()
    .from(organizerWalletLedgerTable)
    .where(and(...conditions))
    .orderBy(asc(organizerWalletLedgerTable.createdAt))
    .limit(limit);

  let released = 0;
  let amount = 0;

  for (const pending of pendingRows) {
    const meta = (pending.metadata ?? {}) as Record<string, unknown>;
    const eventId =
      typeof meta.eventId === "number"
        ? meta.eventId
        : typeof meta.eventId === "string"
          ? Number(meta.eventId)
          : null;
    if (!eventId || !Number.isSafeInteger(eventId)) continue;

    const [event] = await db
      .select({
        id: eventsTable.id,
        date: eventsTable.date,
        endDate: eventsTable.endDate,
        organizerId: eventsTable.organizerId,
      })
      .from(eventsTable)
      .where(eq(eventsTable.id, eventId))
      .limit(1);

    if (!event || event.organizerId !== pending.organizerId) continue;
    if (!isEventMaturedForRelease(event)) continue;

    const clearKey = `sale_pending_clear:ledger:${pending.id}`;
    const releaseKey = `sale_net:release:ledger:${pending.id}`;

    const [already] = await db
      .select({ id: organizerWalletLedgerTable.id })
      .from(organizerWalletLedgerTable)
      .where(eq(organizerWalletLedgerTable.idempotencyKey, releaseKey))
      .limit(1);
    if (already) continue;

    try {
      await appendLedgerEntry({
        organizerId: pending.organizerId,
        walletId: pending.walletId,
        entryType: "sale_pending",
        amount: -pending.amount,
        currency: pending.currency,
        referenceType: "order",
        referenceId: pending.referenceId,
        idempotencyKey: clearKey,
        description: `Libération pending — événement #${eventId} terminé`,
        metadata: { eventId, sourceLedgerId: pending.id, phase: "clear_pending" },
      });

      await appendLedgerEntry({
        organizerId: pending.organizerId,
        walletId: pending.walletId,
        entryType: "sale_net",
        amount: pending.amount,
        currency: pending.currency,
        referenceType: "order",
        referenceId: pending.referenceId,
        idempotencyKey: releaseKey,
        description: `Solde disponible — événement #${eventId} terminé`,
        metadata: { eventId, sourceLedgerId: pending.id, phase: "release_available" },
      });

      released += 1;
      amount += pending.amount;
    } catch {
      // Concurrence / solde — retentera au prochain cycle
    }
  }

  return { released, amount };
}

export async function listLedgerEntries(organizerId: number, limit = 50) {
  return db
    .select()
    .from(organizerWalletLedgerTable)
    .where(eq(organizerWalletLedgerTable.organizerId, organizerId))
    .orderBy(desc(organizerWalletLedgerTable.createdAt))
    .limit(Math.min(Math.max(1, limit), 100));
}

export async function listPayouts(organizerId: number, limit = 30) {
  return db
    .select()
    .from(organizerWalletPayoutsTable)
    .where(eq(organizerWalletPayoutsTable.organizerId, organizerId))
    .orderBy(desc(organizerWalletPayoutsTable.requestedAt))
    .limit(Math.min(Math.max(1, limit), 50));
}

function maskAccount(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 4) return "••••";
  return `${"•".repeat(Math.min(trimmed.length - 4, 8))}${trimmed.slice(-4)}`;
}

export function serializePayout(p: typeof organizerWalletPayoutsTable.$inferSelect) {
  return {
    id: p.id,
    amount: p.amount,
    currency: p.currency,
    status: p.status,
    payoutMethod: p.payoutMethod,
    accountName: p.accountName,
    accountNumber: maskAccount(p.accountNumber),
    bankName: p.bankName ?? null,
    rejectionReason: p.rejectionReason ?? null,
    paymentReference: p.paymentReference ?? null,
    adminNote: p.adminNote ?? null,
    requestedAt: p.requestedAt.toISOString(),
    processedAt: p.processedAt?.toISOString() ?? null,
    processedBy: p.processedBy ?? null,
    organizerId: p.organizerId,
    walletId: p.walletId,
  };
}

/** Sérialisation admin (compte en clair pour exécuter le versement). */
export function serializePayoutAdmin(p: typeof organizerWalletPayoutsTable.$inferSelect) {
  return {
    ...serializePayout(p),
    accountNumber: p.accountNumber,
  };
}

export function serializeLedgerEntry(e: typeof organizerWalletLedgerTable.$inferSelect) {
  return {
    id: e.id,
    entryType: e.entryType,
    amount: e.amount,
    currency: e.currency,
    balanceAfter: e.balanceAfter,
    referenceType: e.referenceType,
    referenceId: e.referenceId,
    description: e.description,
    createdAt: e.createdAt.toISOString(),
  };
}

/** Demande de retrait sécurisée (lock wallet, 1 pending, snapshot KYC, hold ledger). */
export async function requestPayout(input: {
  organizerId: number;
  wallet: OrganizerWallet;
  amount: number;
}): Promise<{ payout: typeof organizerWalletPayoutsTable.$inferSelect; balance: number }> {
  const amount = parsePayoutAmount(input.amount);

  if (amount < MIN_PAYOUT_AMOUNT) {
    throw new Error(`Montant minimum : ${MIN_PAYOUT_AMOUNT.toLocaleString("fr-FR")} XOF.`);
  }
  if (amount > MAX_PAYOUT_AMOUNT) {
    throw new Error("Montant trop élevé.");
  }
  if (input.wallet.status !== "approved") {
    throw new Error("Portefeuille non activé.");
  }
  if (input.wallet.organizerId !== input.organizerId) {
    throw new Error("Accès refusé.");
  }

  try {
    return await db.transaction(async (tx) => {
      // Lock exclusif du wallet + relecture fraîche (anti race / spoof)
      await tx.execute(
        sql`SELECT id FROM organizer_wallets WHERE id = ${input.wallet.id} AND organizer_id = ${input.organizerId} FOR UPDATE`,
      );

      const [walletFresh] = await tx
        .select()
        .from(organizerWalletsTable)
        .where(
          and(
            eq(organizerWalletsTable.id, input.wallet.id),
            eq(organizerWalletsTable.organizerId, input.organizerId),
          ),
        )
        .limit(1);

      if (!walletFresh || walletFresh.status !== "approved") {
        throw new Error("Portefeuille non activé.");
      }

      const [pending] = await tx
        .select({ id: organizerWalletPayoutsTable.id })
        .from(organizerWalletPayoutsTable)
        .where(
          and(
            eq(organizerWalletPayoutsTable.organizerId, input.organizerId),
            inArray(organizerWalletPayoutsTable.status, ["pending", "deferred"]),
          ),
        )
        .limit(1);

      if (pending) {
        throw new Error("Une demande de versement est déjà en cours.");
      }

      const balance = await sumEntryTypes(input.organizerId, AVAILABLE_ENTRY_TYPES, tx);
      if (amount > balance) {
        throw new Error("Solde insuffisant (disponible uniquement après fin d'événement).");
      }

      const balanceAfter = balance - amount;
      const idempotencyKey = `payout_hold:org:${input.organizerId}:amt:${amount}:t:${Date.now()}`;

      const [hold] = await tx
        .insert(organizerWalletLedgerTable)
        .values({
          organizerId: input.organizerId,
          walletId: walletFresh.id,
          entryType: "payout_hold",
          amount: -amount,
          currency: "XOF",
          balanceAfter,
          referenceType: "payout",
          referenceId: null,
          idempotencyKey,
          description: `Demande de versement ${amount.toLocaleString("fr-FR")} XOF`,
          metadata: {},
        })
        .returning();

      const [payout] = await tx
        .insert(organizerWalletPayoutsTable)
        .values({
          organizerId: input.organizerId,
          walletId: walletFresh.id,
          amount,
          currency: "XOF",
          status: "pending",
          // Snapshot KYC serveur — jamais depuis le body client
          payoutMethod: walletFresh.payoutMethod,
          accountName: walletFresh.accountName,
          accountNumber: walletFresh.accountNumber,
          bankName: walletFresh.bankName,
          ledgerHoldId: hold!.id,
        })
        .returning();

      await tx
        .update(organizerWalletLedgerTable)
        .set({ referenceId: payout!.id })
        .where(eq(organizerWalletLedgerTable.id, hold!.id));

      return { payout: payout!, balance: balanceAfter };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new Error("Une demande de versement est déjà en cours.");
    }
    throw error;
  }
}

export async function cancelPayoutRequest(input: {
  organizerId: number;
  payoutId: number;
}): Promise<{ payout: typeof organizerWalletPayoutsTable.$inferSelect; balance: number }> {
  if (!Number.isSafeInteger(input.payoutId) || input.payoutId <= 0) {
    throw new Error("Demande introuvable.");
  }

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM organizer_wallet_payouts WHERE id = ${input.payoutId} AND organizer_id = ${input.organizerId} FOR UPDATE`,
    );

    const [payout] = await tx
      .select()
      .from(organizerWalletPayoutsTable)
      .where(
        and(
          eq(organizerWalletPayoutsTable.id, input.payoutId),
          eq(organizerWalletPayoutsTable.organizerId, input.organizerId),
        ),
      )
      .limit(1);

    if (!payout) {
      throw new Error("Demande introuvable.");
    }
    if (payout.status !== "pending") {
      throw new Error("Seule une demande en attente peut être annulée.");
    }

    // Claim atomique : empêche double annulation / double crédit
    const [claimed] = await tx
      .update(organizerWalletPayoutsTable)
      .set({
        status: "cancelled",
        processedAt: new Date(),
        processedBy: "organizer",
      })
      .where(
        and(
          eq(organizerWalletPayoutsTable.id, payout.id),
          eq(organizerWalletPayoutsTable.status, "pending"),
        ),
      )
      .returning();

    if (!claimed) {
      throw new Error("Seule une demande en attente peut être annulée.");
    }

    await tx.execute(
      sql`SELECT id FROM organizer_wallets WHERE id = ${payout.walletId} FOR UPDATE`,
    );

    const balance = await sumEntryTypes(input.organizerId, AVAILABLE_ENTRY_TYPES, tx);
    const balanceAfter = balance + payout.amount;
    const releaseKey = `payout_release:payout:${payout.id}`;

    try {
      await tx.insert(organizerWalletLedgerTable).values({
        organizerId: input.organizerId,
        walletId: payout.walletId,
        entryType: "payout_release",
        amount: payout.amount,
        currency: payout.currency,
        balanceAfter,
        referenceType: "payout",
        referenceId: payout.id,
        idempotencyKey: releaseKey,
        description: `Annulation versement #${payout.id}`,
        metadata: {},
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Déjà crédité (idempotent)
    }

    const finalBalance = await sumEntryTypes(input.organizerId, AVAILABLE_ENTRY_TYPES, tx);
    return { payout: claimed, balance: finalBalance };
  });
}

async function releasePayoutHoldInTx(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  payout: typeof organizerWalletPayoutsTable.$inferSelect,
  description: string,
) {
  await tx.execute(
    sql`SELECT id FROM organizer_wallets WHERE id = ${payout.walletId} FOR UPDATE`,
  );

  const balance = await sumEntryTypes(payout.organizerId, AVAILABLE_ENTRY_TYPES, tx);
  const balanceAfter = balance + payout.amount;
  const releaseKey = `payout_release:payout:${payout.id}`;

  try {
    await tx.insert(organizerWalletLedgerTable).values({
      organizerId: payout.organizerId,
      walletId: payout.walletId,
      entryType: "payout_release",
      amount: payout.amount,
      currency: payout.currency,
      balanceAfter,
      referenceType: "payout",
      referenceId: payout.id,
      idempotencyKey: releaseKey,
      description,
      metadata: {},
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }
}

/** Admin : marquer un versement comme payé (hold conservé = argent sorti). */
export async function adminMarkPayoutPaid(input: {
  payoutId: number;
  adminEmail: string;
  paymentReference: string;
  reason?: string | null;
}) {
  if (!Number.isSafeInteger(input.payoutId) || input.payoutId <= 0) {
    throw new Error("Versement introuvable.");
  }
  const reference = sanitizeAdminText(input.paymentReference, MAX_PAYMENT_REF_LEN);
  if (!reference || reference.length < 3) {
    throw new Error("Référence de paiement requise (min. 3 caractères).");
  }
  const note = sanitizeAdminText(input.reason, MAX_ADMIN_NOTE_LEN) || null;

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM organizer_wallet_payouts WHERE id = ${input.payoutId} FOR UPDATE`,
    );

    const [payout] = await tx
      .select()
      .from(organizerWalletPayoutsTable)
      .where(eq(organizerWalletPayoutsTable.id, input.payoutId))
      .limit(1);

    if (!payout) throw new Error("Versement introuvable.");
    if (payout.status !== "pending" && payout.status !== "deferred") {
      throw new Error("Seuls les versements en attente ou reportés peuvent être payés.");
    }

    const [updated] = await tx
      .update(organizerWalletPayoutsTable)
      .set({
        status: "paid",
        paymentReference: reference,
        adminNote: note,
        rejectionReason: null,
        processedAt: new Date(),
        processedBy: input.adminEmail,
      })
      .where(
        and(
          eq(organizerWalletPayoutsTable.id, payout.id),
          inArray(organizerWalletPayoutsTable.status, ["pending", "deferred"]),
        ),
      )
      .returning();

    if (!updated) throw new Error("Versement déjà traité.");
    return updated;
  });
}

/** Admin : refuser un versement (libère le hold). */
export async function adminRejectPayout(input: {
  payoutId: number;
  adminEmail: string;
  reason: string;
}) {
  if (!Number.isSafeInteger(input.payoutId) || input.payoutId <= 0) {
    throw new Error("Versement introuvable.");
  }
  const reason = sanitizeAdminText(input.reason, MAX_ADMIN_NOTE_LEN);
  if (!reason) throw new Error("Motif requis.");

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM organizer_wallet_payouts WHERE id = ${input.payoutId} FOR UPDATE`,
    );

    const [payout] = await tx
      .select()
      .from(organizerWalletPayoutsTable)
      .where(eq(organizerWalletPayoutsTable.id, input.payoutId))
      .limit(1);

    if (!payout) throw new Error("Versement introuvable.");
    if (payout.status !== "pending" && payout.status !== "deferred") {
      throw new Error("Seuls les versements en attente ou reportés peuvent être refusés.");
    }

    const [updated] = await tx
      .update(organizerWalletPayoutsTable)
      .set({
        status: "rejected",
        rejectionReason: reason,
        adminNote: reason,
        processedAt: new Date(),
        processedBy: input.adminEmail,
      })
      .where(
        and(
          eq(organizerWalletPayoutsTable.id, payout.id),
          inArray(organizerWalletPayoutsTable.status, ["pending", "deferred"]),
        ),
      )
      .returning();

    if (!updated) throw new Error("Versement déjà traité.");
    await releasePayoutHoldInTx(tx, payout, `Refus admin versement #${payout.id}`);
    return updated;
  });
}

/** Admin : reporter un versement (hold conservé). */
export async function adminDeferPayout(input: {
  payoutId: number;
  adminEmail: string;
  reason: string;
}) {
  if (!Number.isSafeInteger(input.payoutId) || input.payoutId <= 0) {
    throw new Error("Versement introuvable.");
  }
  const reason = sanitizeAdminText(input.reason, MAX_ADMIN_NOTE_LEN);
  if (!reason) throw new Error("Motif requis.");

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM organizer_wallet_payouts WHERE id = ${input.payoutId} FOR UPDATE`,
    );

    const [payout] = await tx
      .select()
      .from(organizerWalletPayoutsTable)
      .where(eq(organizerWalletPayoutsTable.id, input.payoutId))
      .limit(1);

    if (!payout) throw new Error("Versement introuvable.");
    if (payout.status !== "pending") {
      throw new Error("Seuls les versements en attente peuvent être reportés.");
    }

    const [updated] = await tx
      .update(organizerWalletPayoutsTable)
      .set({
        status: "deferred",
        adminNote: reason,
        processedAt: new Date(),
        processedBy: input.adminEmail,
      })
      .where(
        and(
          eq(organizerWalletPayoutsTable.id, payout.id),
          eq(organizerWalletPayoutsTable.status, "pending"),
        ),
      )
      .returning();

    if (!updated) throw new Error("Versement déjà traité.");
    return updated;
  });
}

/** Admin : marquer échoué (libère le hold). */
export async function adminFailPayout(input: {
  payoutId: number;
  adminEmail: string;
  reason: string;
}) {
  if (!Number.isSafeInteger(input.payoutId) || input.payoutId <= 0) {
    throw new Error("Versement introuvable.");
  }
  const reason = sanitizeAdminText(input.reason, MAX_ADMIN_NOTE_LEN);
  if (!reason) throw new Error("Motif requis.");

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM organizer_wallet_payouts WHERE id = ${input.payoutId} FOR UPDATE`,
    );

    const [payout] = await tx
      .select()
      .from(organizerWalletPayoutsTable)
      .where(eq(organizerWalletPayoutsTable.id, input.payoutId))
      .limit(1);

    if (!payout) throw new Error("Versement introuvable.");
    if (payout.status !== "pending" && payout.status !== "deferred") {
      throw new Error("Seuls les versements en attente ou reportés peuvent être marqués échoués.");
    }

    const [updated] = await tx
      .update(organizerWalletPayoutsTable)
      .set({
        status: "failed",
        rejectionReason: reason,
        adminNote: reason,
        processedAt: new Date(),
        processedBy: input.adminEmail,
      })
      .where(
        and(
          eq(organizerWalletPayoutsTable.id, payout.id),
          inArray(organizerWalletPayoutsTable.status, ["pending", "deferred"]),
        ),
      )
      .returning();

    if (!updated) throw new Error("Versement déjà traité.");
    await releasePayoutHoldInTx(tx, payout, `Échec versement #${payout.id}`);
    return updated;
  });
}

/** Admin : remettre un reporté en file d'attente. */
export async function adminRequeuePayout(input: {
  payoutId: number;
  adminEmail: string;
  reason?: string | null;
}) {
  if (!Number.isSafeInteger(input.payoutId) || input.payoutId <= 0) {
    throw new Error("Versement introuvable.");
  }
  const note = sanitizeAdminText(input.reason, MAX_ADMIN_NOTE_LEN);

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM organizer_wallet_payouts WHERE id = ${input.payoutId} FOR UPDATE`,
    );

    const [payout] = await tx
      .select()
      .from(organizerWalletPayoutsTable)
      .where(eq(organizerWalletPayoutsTable.id, input.payoutId))
      .limit(1);

    if (!payout) throw new Error("Versement introuvable.");
    if (payout.status !== "deferred") {
      throw new Error("Seuls les versements reportés peuvent être remis en file.");
    }

    const [updated] = await tx
      .update(organizerWalletPayoutsTable)
      .set({
        status: "pending",
        adminNote: note || payout.adminNote,
        processedAt: new Date(),
        processedBy: input.adminEmail,
      })
      .where(
        and(
          eq(organizerWalletPayoutsTable.id, payout.id),
          eq(organizerWalletPayoutsTable.status, "deferred"),
        ),
      )
      .returning();

    if (!updated) throw new Error("Versement déjà traité.");
    return updated;
  });
}

/** Ajustement manuel crédit (+) / débit (-) — verrouillé, solde non négatif, idempotent. */
export async function adminAdjustWalletBalance(input: {
  organizerId: number;
  amount: number;
  reason: string;
  adminEmail: string;
  idempotencyKey?: string | null;
}) {
  const reason = sanitizeAdminText(input.reason, MAX_ADMIN_NOTE_LEN);
  if (!reason) throw new Error("Motif requis.");
  if (!Number.isSafeInteger(input.organizerId) || input.organizerId <= 0) {
    throw new Error("Organisateur invalide.");
  }

  const raw = Number(input.amount);
  if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw === 0) {
    throw new Error("Montant invalide (entier non nul requis).");
  }
  if (!Number.isSafeInteger(raw) || Math.abs(raw) > MAX_PAYOUT_AMOUNT) {
    throw new Error("Montant trop élevé.");
  }

  let idempotencyKey = sanitizeAdminText(input.idempotencyKey, 120);
  if (!idempotencyKey) {
    idempotencyKey = `adjustment:org:${input.organizerId}:t:${Date.now()}:a:${raw}:r:${Math.random().toString(36).slice(2, 10)}`;
  } else if (!idempotencyKey.startsWith("adj:")) {
    idempotencyKey = `adj:${input.organizerId}:${idempotencyKey}`;
  }

  const [wallet] = await db
    .select()
    .from(organizerWalletsTable)
    .where(eq(organizerWalletsTable.organizerId, input.organizerId))
    .limit(1);

  const result = await appendLedgerEntry({
    organizerId: input.organizerId,
    walletId: wallet?.id ?? null,
    entryType: "adjustment",
    amount: raw,
    currency: "XOF",
    referenceType: "admin",
    referenceId: null,
    idempotencyKey,
    description: `Ajustement admin : ${reason}`,
    metadata: { adminEmail: input.adminEmail, reason },
  });

  return { ...result, amount: raw };
}

export async function getOrganizerWalletReconciliation(organizerId: number) {
  await backfillSaleCreditsForOrganizer(organizerId);

  const eventRows = await db
    .select({ id: eventsTable.id })
    .from(eventsTable)
    .where(eq(eventsTable.organizerId, organizerId));
  const eventIds = eventRows.map((e) => e.id);

  let grossSales = 0;
  if (eventIds.length > 0) {
    const [sales] = await db
      .select({
        revenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(
          Number,
        ),
      })
      .from(orderItemsTable)
      .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
      .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
      .where(and(inArray(ticketTypesTable.eventId, eventIds), eq(ordersTable.status, "paid")));
    grossSales = Number(sales?.revenue ?? 0);
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, organizerId)).limit(1);
  const commissionRate = user?.commissionRate ?? DEFAULT_COMMISSION_RATE;
  const expectedNet = roundXof(grossSales * (1 - commissionRate));

  const [credits] = await db
    .select({
      value: sum(organizerWalletLedgerTable.amount).mapWith(Number),
    })
    .from(organizerWalletLedgerTable)
    .where(
      and(
        eq(organizerWalletLedgerTable.organizerId, organizerId),
        eq(organizerWalletLedgerTable.entryType, "sale_net"),
      ),
    );

  const [pendingSales] = await db
    .select({
      value: sum(organizerWalletLedgerTable.amount).mapWith(Number),
    })
    .from(organizerWalletLedgerTable)
    .where(
      and(
        eq(organizerWalletLedgerTable.organizerId, organizerId),
        eq(organizerWalletLedgerTable.entryType, "sale_pending"),
      ),
    );

  const [adjustments] = await db
    .select({
      value: sum(organizerWalletLedgerTable.amount).mapWith(Number),
    })
    .from(organizerWalletLedgerTable)
    .where(
      and(
        eq(organizerWalletLedgerTable.organizerId, organizerId),
        eq(organizerWalletLedgerTable.entryType, "adjustment"),
      ),
    );

  const [holds] = await db
    .select({
      value: sum(organizerWalletLedgerTable.amount).mapWith(Number),
    })
    .from(organizerWalletLedgerTable)
    .where(
      and(
        eq(organizerWalletLedgerTable.organizerId, organizerId),
        eq(organizerWalletLedgerTable.entryType, "payout_hold"),
      ),
    );

  const [releases] = await db
    .select({
      value: sum(organizerWalletLedgerTable.amount).mapWith(Number),
    })
    .from(organizerWalletLedgerTable)
    .where(
      and(
        eq(organizerWalletLedgerTable.organizerId, organizerId),
        eq(organizerWalletLedgerTable.entryType, "payout_release"),
      ),
    );

  const saleNetCredited = Number(credits?.value ?? 0);
  const pendingSalesBalance = Number(pendingSales?.value ?? 0);
  const adjustmentTotal = Number(adjustments?.value ?? 0);
  const holdTotal = Math.abs(Number(holds?.value ?? 0));
  const releaseTotal = Number(releases?.value ?? 0);
  const availableBalance = await getAvailableBalance(organizerId);

  const [pendingHold] = await db
    .select({
      value: sum(organizerWalletPayoutsTable.amount).mapWith(Number),
    })
    .from(organizerWalletPayoutsTable)
    .where(
      and(
        eq(organizerWalletPayoutsTable.organizerId, organizerId),
        inArray(organizerWalletPayoutsTable.status, ["pending", "deferred"]),
      ),
    );

  const [paidOut] = await db
    .select({
      value: sum(organizerWalletPayoutsTable.amount).mapWith(Number),
    })
    .from(organizerWalletPayoutsTable)
    .where(
      and(
        eq(organizerWalletPayoutsTable.organizerId, organizerId),
        eq(organizerWalletPayoutsTable.status, "paid"),
      ),
    );

  const pendingAmount = Number(pendingHold?.value ?? 0);
  const paidAmount = Number(paidOut?.value ?? 0);

  return {
    organizerId,
    grossSales: roundXof(grossSales),
    commissionRate,
    expectedNet,
    saleNetCredited,
    pendingSalesBalance,
    adjustmentTotal,
    holdTotal,
    releaseTotal,
    availableBalance,
    pendingPayoutAmount: pendingAmount,
    paidPayoutAmount: paidAmount,
    /** Solde théorique si tous les holds actifs étaient libérés */
    balanceIfPendingReleased: availableBalance + pendingAmount,
  };
}
