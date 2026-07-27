import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  eventsTable,
  ordersTable,
  ticketTypesTable,
  ticketsTable,
  type Event,
} from "@workspace/db";
import { isTicketQrPayload } from "./ticketQr";

export interface TicketSummary {
  eventId: number;
  declaredTotal: number | null;
  remainingForSale: number | null;
  total: number;
  valid: number;
  used: number;
  remaining: number;
  active: number;
  transferred: number;
  cancelled: number;
  requireIdCheck: boolean;
}

export interface TicketListItem {
  id: number;
  orderId: number;
  orderStatus: string;
  ticketTypeName: string;
  holderName: string;
  holderEmail: string;
  status: string;
  price: number;
  currency: string;
  createdAt: string;
}

export interface ValidateTicketResult {
  valid: boolean;
  message?: string;
  error?: string;
  reason?: string;
  holderName?: string;
  ticketTypeName?: string;
  eventTitle?: string;
  ticketId?: number;
  requireIdCheck?: boolean;
  checks?: {
    found: boolean;
    paid: boolean;
    correctEvent: boolean;
    notUsed: boolean;
  };
  httpStatus: number;
}

const EMPTY_SUMMARY = (
  eventId: number,
  declaredTotal: number | null = null,
  requireIdCheck = false,
): TicketSummary => ({
  eventId,
  declaredTotal,
  remainingForSale: declaredTotal,
  total: 0,
  valid: 0,
  used: 0,
  remaining: 0,
  active: 0,
  transferred: 0,
  cancelled: 0,
  requireIdCheck,
});

export async function getEventTicketSummary(eventId: number): Promise<TicketSummary> {
  const [event] = await db
    .select({
      totalSeats: eventsTable.totalSeats,
      requireIdCheck: eventsTable.requireIdCheck,
    })
    .from(eventsTable)
    .where(eq(eventsTable.id, eventId))
    .limit(1);

  const declaredTotal = event?.totalSeats ?? null;
  const requireIdCheck = Boolean(event?.requireIdCheck);

  const types = await db
    .select({ id: ticketTypesTable.id })
    .from(ticketTypesTable)
    .where(eq(ticketTypesTable.eventId, eventId));
  const typeIds = types.map((t) => t.id);

  if (typeIds.length === 0) {
    return EMPTY_SUMMARY(eventId, declaredTotal, requireIdCheck);
  }

  const rows = await db
    .select({
      status: ticketsTable.status,
      count: sql<number>`count(*)::int`,
    })
    .from(ticketsTable)
    .innerJoin(ordersTable, eq(ticketsTable.orderId, ordersTable.id))
    .where(and(inArray(ticketsTable.ticketTypeId, typeIds), eq(ordersTable.status, "paid")))
    .groupBy(ticketsTable.status);

  const countByStatus = (status: string) =>
    rows.find((row) => row.status === status)?.count ?? 0;

  const valid = countByStatus("valid");
  const used = countByStatus("used");
  const paid = rows.reduce((sum, row) => sum + row.count, 0);

  return {
    eventId,
    declaredTotal,
    remainingForSale: declaredTotal != null ? Math.max(0, declaredTotal - paid) : null,
    total: paid,
    valid,
    used,
    remaining: valid,
    active: valid + used,
    transferred: countByStatus("transferred"),
    cancelled: countByStatus("cancelled"),
    requireIdCheck,
  };
}

export async function listEventPaidTickets(eventId: number): Promise<TicketListItem[]> {
  const types = await db
    .select({ id: ticketTypesTable.id })
    .from(ticketTypesTable)
    .where(eq(ticketTypesTable.eventId, eventId));
  const typeIds = types.map((t) => t.id);
  if (typeIds.length === 0) return [];

  const rawTickets = await db
    .select({
      id: ticketsTable.id,
      orderId: ticketsTable.orderId,
      orderStatus: ordersTable.status,
      ticketTypeId: ticketsTable.ticketTypeId,
      holderName: ticketsTable.holderName,
      holderEmail: ticketsTable.holderEmail,
      status: ticketsTable.status,
      price: ticketsTable.price,
      currency: ticketsTable.currency,
      createdAt: ticketsTable.createdAt,
    })
    .from(ticketsTable)
    .innerJoin(ordersTable, eq(ticketsTable.orderId, ordersTable.id))
    .where(and(inArray(ticketsTable.ticketTypeId, typeIds), eq(ordersTable.status, "paid")))
    .orderBy(sql`${ticketsTable.createdAt} DESC`);

  const ticketTypeNames = await db
    .select({ id: ticketTypesTable.id, name: ticketTypesTable.name })
    .from(ticketTypesTable)
    .where(inArray(ticketTypesTable.id, typeIds));
  const names = new Map(ticketTypeNames.map((tt) => [tt.id, tt.name]));

  return rawTickets.map((t) => ({
    id: t.id,
    orderId: t.orderId,
    orderStatus: t.orderStatus,
    ticketTypeName: names.get(t.ticketTypeId) ?? "Ticket",
    holderName: t.holderName,
    holderEmail: t.holderEmail,
    status: t.status,
    price: t.price,
    currency: t.currency,
    createdAt: t.createdAt.toISOString(),
  }));
}

/**
 * Validation d'accès au moment du scan :
 * QR = id unique → vérifie billet / événement / paiement / non utilisé → marque used immédiatement.
 */
export async function validateEventTicket(
  event: Event,
  qrCode: string,
): Promise<ValidateTicketResult> {
  const trimmed = qrCode.trim();
  if (!trimmed) {
    return { valid: false, error: "Identifiant billet requis", httpStatus: 400 };
  }
  if (!isTicketQrPayload(trimmed)) {
    return {
      valid: false,
      error: "QR code invalide",
      reason: "invalid_qr",
      httpStatus: 400,
    };
  }

  const [ticket] = await db
    .select()
    .from(ticketsTable)
    .where(eq(ticketsTable.qrCode, trimmed))
    .limit(1);

  if (!ticket) {
    return {
      valid: false,
      error: "Billet introuvable",
      reason: "not_found",
      checks: { found: false, paid: false, correctEvent: false, notUsed: false },
      httpStatus: 404,
    };
  }

  const [tt] = await db
    .select()
    .from(ticketTypesTable)
    .where(eq(ticketTypesTable.id, ticket.ticketTypeId))
    .limit(1);

  if (!tt || tt.eventId !== event.id) {
    return {
      valid: false,
      error: "Ce billet ne correspond pas à cet événement",
      reason: "wrong_event",
      holderName: ticket.holderName,
      ticketTypeName: tt?.name,
      checks: { found: true, paid: false, correctEvent: false, notUsed: ticket.status !== "used" },
      httpStatus: 400,
    };
  }

  const [order] = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.id, ticket.orderId))
    .limit(1);

  const paid = Boolean(order && order.status === "paid");
  const requireIdCheck = Boolean(event.requireIdCheck);

  if (!paid) {
    return {
      valid: false,
      error: "Commande non payée",
      reason: "unpaid",
      holderName: ticket.holderName,
      ticketTypeName: tt.name,
      requireIdCheck,
      checks: { found: true, paid: false, correctEvent: true, notUsed: ticket.status !== "used" },
      httpStatus: 400,
    };
  }

  if (ticket.status === "used") {
    return {
      valid: false,
      error: "Billet déjà utilisé",
      reason: "already_used",
      holderName: ticket.holderName,
      ticketTypeName: tt.name,
      ticketId: ticket.id,
      requireIdCheck,
      checks: { found: true, paid: true, correctEvent: true, notUsed: false },
      httpStatus: 409,
    };
  }

  if (ticket.status === "cancelled") {
    return {
      valid: false,
      error: "Billet annulé",
      reason: "cancelled",
      holderName: ticket.holderName,
      ticketTypeName: tt.name,
      requireIdCheck,
      checks: { found: true, paid: true, correctEvent: true, notUsed: true },
      httpStatus: 400,
    };
  }

  if (ticket.status === "blocked") {
    return {
      valid: false,
      error: "Billet bloqué",
      reason: "blocked",
      holderName: ticket.holderName,
      ticketTypeName: tt.name,
      requireIdCheck,
      checks: { found: true, paid: true, correctEvent: true, notUsed: true },
      httpStatus: 400,
    };
  }

  if (ticket.status === "transferred") {
    return {
      valid: false,
      error: "Billet invalide",
      reason: "transferred",
      holderName: ticket.holderName,
      ticketTypeName: tt.name,
      requireIdCheck,
      checks: { found: true, paid: true, correctEvent: true, notUsed: true },
      httpStatus: 400,
    };
  }

  // Marquage immédiat et atomique — empêche le double scan concurrent
  const [updated] = await db
    .update(ticketsTable)
    .set({ status: "used" })
    .where(and(eq(ticketsTable.id, ticket.id), eq(ticketsTable.status, "valid")))
    .returning();

  if (!updated) {
    return {
      valid: false,
      error: "Billet déjà utilisé",
      reason: "already_used",
      holderName: ticket.holderName,
      ticketTypeName: tt.name,
      ticketId: ticket.id,
      requireIdCheck,
      checks: { found: true, paid: true, correctEvent: true, notUsed: false },
      httpStatus: 409,
    };
  }

  return {
    valid: true,
    message: requireIdCheck
      ? `Entrée autorisée — vérifiez la pièce d'identité de ${updated.holderName}`
      : "Entrée autorisée",
    ticketId: updated.id,
    holderName: updated.holderName,
    ticketTypeName: tt.name,
    eventTitle: event.title,
    requireIdCheck,
    checks: { found: true, paid: true, correctEvent: true, notUsed: true },
    httpStatus: 200,
  };
}

export async function getEventById(eventId: number): Promise<Event | null> {
  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, eventId)).limit(1);
  return event ?? null;
}
