import { pgTable, text, serial, timestamp, integer } from "drizzle-orm/pg-core";
import { eventsTable } from "./events";
import { usersTable } from "./users";

export const eventReportsTable = pgTable("event_reports", {
  id: serial("id").primaryKey(),
  reportedEventId: integer("reported_event_id")
    .notNull()
    .references(() => eventsTable.id, { onDelete: "cascade" }),
  reporterUserId: integer("reporter_user_id").references(() => usersTable.id, {
    onDelete: "set null",
  }),
  reportType: text("report_type").notNull().default("other"),
  message: text("message").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type EventReport = typeof eventReportsTable.$inferSelect;
