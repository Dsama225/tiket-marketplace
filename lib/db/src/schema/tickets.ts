import { pgTable, text, serial, timestamp, real, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { ordersTable } from "./orders";
import { ticketTypesTable } from "./ticket_types";

export const ticketsTable = pgTable("tickets", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => ordersTable.id, { onDelete: "cascade" }),
  ticketTypeId: integer("ticket_type_id").notNull().references(() => ticketTypesTable.id),
  holderName: text("holder_name").notNull(),
  holderEmail: text("holder_email").notNull(),
  qrCode: text("qr_code").notNull().unique(),
  status: text("status").notNull().default("valid"),
  /** Nombre de transferts déjà effectués sur la lignée du billet */
  transferCount: integer("transfer_count").notNull().default(0),
  price: real("price").notNull(),
  currency: text("currency").notNull().default("XOF"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertTicketSchema = createInsertSchema(ticketsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertTicket = z.infer<typeof insertTicketSchema>;
export type Ticket = typeof ticketsTable.$inferSelect;
