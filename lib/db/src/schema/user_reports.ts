import { pgTable, text, serial, timestamp, integer } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const userReportsTable = pgTable("user_reports", {
  id: serial("id").primaryKey(),
  reportedUserId: integer("reported_user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  reporterUserId: integer("reporter_user_id").references(() => usersTable.id, {
    onDelete: "set null",
  }),
  reportType: text("report_type").notNull().default("other"),
  message: text("message").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type UserReport = typeof userReportsTable.$inferSelect;
