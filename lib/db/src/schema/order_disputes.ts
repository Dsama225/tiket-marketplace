import { pgTable, text, serial, timestamp, integer, boolean } from "drizzle-orm/pg-core";
import { ordersTable } from "./orders";

export const orderDisputesTable = pgTable("order_disputes", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id")
    .notNull()
    .references(() => ordersTable.id, { onDelete: "cascade" }),
  category: text("category").notNull().default("support"),
  status: text("status").notNull().default("open"),
  reason: text("reason").notNull(),
  escalateDispute: boolean("escalate_dispute").notNull().default(false),
  escalateFraud: boolean("escalate_fraud").notNull().default(false),
  openedBy: text("opened_by").notNull(),
  closedBy: text("closed_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
});

export type OrderDispute = typeof orderDisputesTable.$inferSelect;
