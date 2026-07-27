import { and, eq, inArray } from "drizzle-orm";
import {
  db,
  eventsTable,
  ordersTable,
  ticketTransfersTable,
  ticketTypesTable,
  ticketsTable,
  usersTable,
  type Ticket,
} from "@workspace/db";
import { generateTicketQrCode } from "./ticketQr";

/** Nombre max de transferts sur la lignée d'un billet (anti-revente en chaîne). */
export const MAX_TICKET_TRANSFERS = 2;

export type TransferFailure = {
  ticketId: number;
  error: string;
};

export type TransferSuccess = {
  fromTicketId: number;
  toTicketId: number;
  toOrderId: number;
  transferIndex: number;
};

export type TransferBatchResult = {
  transferred: TransferSuccess[];
  failed: TransferFailure[];
};

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function assertTicketTransferable(params: {
  ticket: Ticket;
  fromUserId: number;
  recipientEmail: string;
}): Promise<{ orderId: number; eventId: number } | { error: string }> {
  const { ticket, fromUserId, recipientEmail } = params;

  if (ticket.status !== "valid") {
    return { error: "Seul un billet valide non utilisé peut être transféré" };
  }

  const [order] = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.id, ticket.orderId))
    .limit(1);

  if (!order || order.status !== "paid") {
    return { error: "La commande doit être payée" };
  }
  if (order.userId !== fromUserId) {
    return { error: "Vous n'êtes pas propriétaire de ce billet" };
  }

  const [tt] = await db
    .select()
    .from(ticketTypesTable)
    .where(eq(ticketTypesTable.id, ticket.ticketTypeId))
    .limit(1);
  if (!tt) return { error: "Type de billet introuvable" };

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, tt.eventId)).limit(1);
  if (!event) return { error: "Événement introuvable" };

  if (!event.transfersEnabled) {
    return { error: "Les transferts sont désactivés pour cet événement" };
  }

  const lockHours = Math.max(0, event.transferLockHours ?? 6);
  const lockAt = new Date(event.date.getTime() - lockHours * 60 * 60 * 1000);
  if (Date.now() >= lockAt.getTime()) {
    return {
      error:
        lockHours > 0
          ? `Transfert bloqué dans les ${lockHours} h avant l'événement`
          : "Transfert bloqué pour cet événement",
    };
  }

  const transferCount = ticket.transferCount ?? 0;
  if (transferCount >= MAX_TICKET_TRANSFERS) {
    return { error: `Limite de ${MAX_TICKET_TRANSFERS} transferts atteinte pour ce billet` };
  }

  if (normalizeEmail(ticket.holderEmail) === recipientEmail) {
    return { error: "Impossible de transférer à l'actuel titulaire" };
  }

  return { orderId: order.id, eventId: event.id };
}

/**
 * Transfert contrôlé d'un ou plusieurs billets :
 * 1) Destinataire = compte existant (e-mail)
 * 2) Ancien billet → status transferred (QR mort)
 * 3) Nouveau billet + nouveau QR sur une commande du destinataire
 * 4) Audit + compteur de lignée
 */
export async function transferTicketsControlled(params: {
  ticketIds: number[];
  fromUserId: number;
  recipientEmail: string;
  recipientName: string;
}): Promise<TransferBatchResult> {
  const recipientEmail = normalizeEmail(params.recipientEmail);
  const recipientName = params.recipientName.trim();
  const ids = [...new Set(params.ticketIds.filter((id) => Number.isFinite(id) && id > 0))];

  if (ids.length === 0) {
    return { transferred: [], failed: [{ ticketId: 0, error: "Aucun billet sélectionné" }] };
  }
  if (!recipientName || recipientName.length < 2) {
    return {
      transferred: [],
      failed: ids.map((ticketId) => ({ ticketId, error: "Nom du destinataire requis" })),
    };
  }
  if (!isValidEmail(recipientEmail)) {
    return {
      transferred: [],
      failed: ids.map((ticketId) => ({ ticketId, error: "E-mail destinataire invalide" })),
    };
  }

  const [recipient] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, recipientEmail))
    .limit(1);

  if (!recipient) {
    return {
      transferred: [],
      failed: ids.map((ticketId) => ({
        ticketId,
        error: "Le destinataire doit avoir un compte BilletCI avec cet e-mail",
      })),
    };
  }

  if (
    recipient.accountStatus === "suspended" ||
    recipient.accountStatus === "banned" ||
    recipient.accountStatus === "deleted"
  ) {
    return {
      transferred: [],
      failed: ids.map((ticketId) => ({ ticketId, error: "Compte destinataire restreint" })),
    };
  }

  if (recipient.id === params.fromUserId) {
    return {
      transferred: [],
      failed: ids.map((ticketId) => ({ ticketId, error: "Impossible de vous transférer un billet" })),
    };
  }

  const transferred: TransferSuccess[] = [];
  const failed: TransferFailure[] = [];

  for (const ticketId of ids) {
    try {
      const result = await db.transaction(async (tx) => {
        const [ticket] = await tx
          .select()
          .from(ticketsTable)
          .where(eq(ticketsTable.id, ticketId))
          .limit(1);

        if (!ticket) {
          return { ok: false as const, error: "Billet introuvable" };
        }

        const check = await assertTicketTransferable({
          ticket,
          fromUserId: params.fromUserId,
          recipientEmail,
        });
        if ("error" in check) {
          return { ok: false as const, error: check.error };
        }

        // Invalidation atomique de l'ancien billet (empêche double transfert concurrent)
        const [invalidated] = await tx
          .update(ticketsTable)
          .set({ status: "transferred" })
          .where(and(eq(ticketsTable.id, ticket.id), eq(ticketsTable.status, "valid")))
          .returning();

        if (!invalidated) {
          return { ok: false as const, error: "Billet déjà transféré ou utilisé" };
        }

        const [toOrder] = await tx
          .insert(ordersTable)
          .values({
            userId: recipient.id,
            status: "paid",
            total: 0,
            currency: ticket.currency,
            paymentMethod: "transfer",
            holderName: recipientName,
            holderEmail: recipientEmail,
            holderPhone: recipient.phone || "n/a",
            transactionId: `TRF-${ticket.id}-${Date.now()}`,
          })
          .returning();

        const nextCount = (ticket.transferCount ?? 0) + 1;
        const newQr = generateTicketQrCode(toOrder.id, ticket.ticketTypeId);

        const [toTicket] = await tx
          .insert(ticketsTable)
          .values({
            orderId: toOrder.id,
            ticketTypeId: ticket.ticketTypeId,
            holderName: recipientName,
            holderEmail: recipientEmail,
            qrCode: newQr,
            status: "valid",
            transferCount: nextCount,
            price: ticket.price,
            currency: ticket.currency,
          })
          .returning();

        await tx.insert(ticketTransfersTable).values({
          fromTicketId: ticket.id,
          toTicketId: toTicket.id,
          fromOrderId: check.orderId,
          toOrderId: toOrder.id,
          fromUserId: params.fromUserId,
          toUserId: recipient.id,
          recipientName,
          recipientEmail,
          transferIndex: nextCount,
        });

        return {
          ok: true as const,
          fromTicketId: ticket.id,
          toTicketId: toTicket.id,
          toOrderId: toOrder.id,
          transferIndex: nextCount,
        };
      });

      if (!result.ok) {
        failed.push({ ticketId, error: result.error });
      } else {
        transferred.push({
          fromTicketId: result.fromTicketId,
          toTicketId: result.toTicketId,
          toOrderId: result.toOrderId,
          transferIndex: result.transferIndex,
        });
      }
    } catch (err) {
      failed.push({
        ticketId,
        error: err instanceof Error ? err.message : "Échec du transfert",
      });
    }
  }

  return { transferred, failed };
}

export async function listTransferableTicketIdsForUser(userId: number): Promise<number[]> {
  const orders = await db.select().from(ordersTable).where(eq(ordersTable.userId, userId));
  const paidIds = orders.filter((o) => o.status === "paid").map((o) => o.id);
  if (paidIds.length === 0) return [];

  const tickets = await db
    .select({ id: ticketsTable.id, status: ticketsTable.status, transferCount: ticketsTable.transferCount })
    .from(ticketsTable)
    .where(inArray(ticketsTable.orderId, paidIds));

  return tickets
    .filter((t) => t.status === "valid" && (t.transferCount ?? 0) < MAX_TICKET_TRANSFERS)
    .map((t) => t.id);
}
