import { pgTable, text, serial, timestamp, integer, real } from "drizzle-orm/pg-core";
import { ordersTable } from "./orders";

export const orderRefundsTable = pgTable("order_refunds", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id")
    .notNull()
    .references(() => ordersTable.id, { onDelete: "cascade" }),
  amount: real("amount").notNull(),
  currency: text("currency").notNull().default("XOF"),
  status: text("status").notNull().default("requested"),
  reason: text("reason"),
  requestedBy: text("requested_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type OrderRefund = typeof orderRefundsTable.$inferSelect;
