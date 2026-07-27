import { eq } from "drizzle-orm";
import { db, eventsTable, ticketTypesTable } from "@workspace/db";

export async function ensureDefaultTicketTypes(eventId: number, defaultPrice = 5000) {
  const existing = await db
    .select()
    .from(ticketTypesTable)
    .where(eq(ticketTypesTable.eventId, eventId));

  if (existing.length > 0) return existing;

  const [event] = await db
    .select()
    .from(eventsTable)
    .where(eq(eventsTable.id, eventId))
    .limit(1);

  if (!event?.organizerId) return existing;

  const [created] = await db
    .insert(ticketTypesTable)
    .values({
      eventId,
      name: "Entrée standard",
      description: "Accès général à l'événement.",
      price: defaultPrice,
      currency: event.currency,
      totalSeats: event.totalSeats,
      remainingSeats: event.remainingSeats,
      maxPerOrder: 10,
    })
    .returning();

  return [created];
}
