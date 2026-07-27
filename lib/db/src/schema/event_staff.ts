import { pgTable, serial, timestamp, integer, pgEnum, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { eventsTable } from "./events";
import { usersTable } from "./users";

export const eventStaffRoleEnum = pgEnum("event_staff_role", ["scanner", "manager"]);

export const eventStaffTable = pgTable(
  "event_staff",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => eventsTable.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    role: eventStaffRoleEnum("role").notNull().default("scanner"),
    invitedBy: integer("invited_by").references(() => usersTable.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("event_staff_active_unique")
      .on(table.eventId, table.userId)
      .where(sql`${table.revokedAt} IS NULL`),
  ],
);

export type EventStaff = typeof eventStaffTable.$inferSelect;
export type EventStaffRole = (typeof eventStaffRoleEnum.enumValues)[number];
