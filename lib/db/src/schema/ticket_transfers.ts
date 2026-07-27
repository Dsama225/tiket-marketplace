import { pgTable, text, serial, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { ticketsTable } from "./tickets";
import { ordersTable } from "./orders";
import { usersTable } from "./users";

export const ticketTransfersTable = pgTable("ticket_transfers", {
  id: serial("id").primaryKey(),
  fromTicketId: integer("from_ticket_id")
    .notNull()
    .references(() => ticketsTable.id, { onDelete: "cascade" }),
  toTicketId: integer("to_ticket_id")
    .notNull()
    .references(() => ticketsTable.id, { onDelete: "cascade" }),
  fromOrderId: integer("from_order_id")
    .notNull()
    .references(() => ordersTable.id, { onDelete: "cascade" }),
  toOrderId: integer("to_order_id")
    .notNull()
    .references(() => ordersTable.id, { onDelete: "cascade" }),
  fromUserId: integer("from_user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  toUserId: integer("to_user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  recipientName: text("recipient_name").notNull(),
  recipientEmail: text("recipient_email").notNull(),
  transferIndex: integer("transfer_index").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertTicketTransferSchema = createInsertSchema(ticketTransfersTable).omit({
  id: true,
  createdAt: true,
});
export type InsertTicketTransfer = z.infer<typeof insertTicketTransferSchema>;
export type TicketTransfer = typeof ticketTransfersTable.$inferSelect;
