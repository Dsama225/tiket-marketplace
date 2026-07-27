import { and, eq, isNull } from "drizzle-orm";
import { db, eventStaffTable, eventsTable } from "@workspace/db";

export type EventAccessLevel = "organizer" | "manager" | "scanner";

export async function resolveEventAccess(
  userId: number,
  eventId: number,
): Promise<EventAccessLevel | null> {
  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, eventId)).limit(1);
  if (!event) return null;
  if (event.organizerId === userId) return "organizer";

  const [staff] = await db
    .select()
    .from(eventStaffTable)
    .where(
      and(
        eq(eventStaffTable.eventId, eventId),
        eq(eventStaffTable.userId, userId),
        isNull(eventStaffTable.revokedAt),
      ),
    )
    .limit(1);

  if (!staff) return null;
  return staff.role;
}

export function canValidateTickets(access: EventAccessLevel): boolean {
  return true;
}

export function canViewTicketList(access: EventAccessLevel): boolean {
  return access === "organizer" || access === "manager";
}

export function canManageTeam(access: EventAccessLevel): boolean {
  return access === "organizer";
}
