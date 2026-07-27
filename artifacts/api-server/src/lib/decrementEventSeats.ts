import { eq, sql } from "drizzle-orm";
import { db, eventsTable, orderItemsTable, ticketTypesTable } from "@workspace/db";

/** Restaure remainingSeats après annulation / remboursement d'une commande payée. */
export async function incrementSeatsForCancelledOrder(orderId: number): Promise<void> {
  const items = await db
    .select({
      ticketTypeId: orderItemsTable.ticketTypeId,
      quantity: orderItemsTable.quantity,
      eventId: ticketTypesTable.eventId,
    })
    .from(orderItemsTable)
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .where(eq(orderItemsTable.orderId, orderId));

  const qtyByEvent = new Map<number, number>();
  for (const item of items) {
    qtyByEvent.set(item.eventId, (qtyByEvent.get(item.eventId) ?? 0) + item.quantity);

    const [tt] = await db
      .select({ remainingSeats: ticketTypesTable.remainingSeats, totalSeats: ticketTypesTable.totalSeats })
      .from(ticketTypesTable)
      .where(eq(ticketTypesTable.id, item.ticketTypeId))
      .limit(1);

    if (tt?.remainingSeats != null) {
      const cap = tt.totalSeats;
      await db
        .update(ticketTypesTable)
        .set({
          remainingSeats:
            cap != null
              ? sql`LEAST(${cap}, ${ticketTypesTable.remainingSeats} + ${item.quantity})`
              : sql`${ticketTypesTable.remainingSeats} + ${item.quantity}`,
        })
        .where(eq(ticketTypesTable.id, item.ticketTypeId));
    }
  }

  for (const [eventId, qty] of qtyByEvent) {
    const [ev] = await db
      .select({ remainingSeats: eventsTable.remainingSeats, totalSeats: eventsTable.totalSeats })
      .from(eventsTable)
      .where(eq(eventsTable.id, eventId))
      .limit(1);

    if (ev?.remainingSeats != null) {
      const cap = ev.totalSeats;
      await db
        .update(eventsTable)
        .set({
          remainingSeats:
            cap != null
              ? sql`LEAST(${cap}, ${eventsTable.remainingSeats} + ${qty})`
              : sql`${eventsTable.remainingSeats} + ${qty}`,
        })
        .where(eq(eventsTable.id, eventId));
    }
  }
}

/** Décrémente remainingSeats sur l'événement et les types de billets après paiement. */
export async function decrementSeatsForPaidOrder(orderId: number): Promise<void> {
  const items = await db
    .select({
      ticketTypeId: orderItemsTable.ticketTypeId,
      quantity: orderItemsTable.quantity,
      eventId: ticketTypesTable.eventId,
    })
    .from(orderItemsTable)
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .where(eq(orderItemsTable.orderId, orderId));

  const qtyByEvent = new Map<number, number>();
  for (const item of items) {
    qtyByEvent.set(item.eventId, (qtyByEvent.get(item.eventId) ?? 0) + item.quantity);

    const [tt] = await db
      .select({ remainingSeats: ticketTypesTable.remainingSeats })
      .from(ticketTypesTable)
      .where(eq(ticketTypesTable.id, item.ticketTypeId))
      .limit(1);

    if (tt?.remainingSeats != null) {
      await db
        .update(ticketTypesTable)
        .set({
          remainingSeats: sql`GREATEST(0, ${ticketTypesTable.remainingSeats} - ${item.quantity})`,
        })
        .where(eq(ticketTypesTable.id, item.ticketTypeId));
    }
  }

  for (const [eventId, qty] of qtyByEvent) {
    const [ev] = await db
      .select({ remainingSeats: eventsTable.remainingSeats })
      .from(eventsTable)
      .where(eq(eventsTable.id, eventId))
      .limit(1);

    if (ev?.remainingSeats != null) {
      await db
        .update(eventsTable)
        .set({
          remainingSeats: sql`GREATEST(0, ${eventsTable.remainingSeats} - ${qty})`,
        })
        .where(eq(eventsTable.id, eventId));
    }
  }
}
