import { pgTable, text, serial, timestamp, real, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const ordersTable = pgTable("orders", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  status: text("status").notNull().default("pending"),
  total: real("total").notNull(),
  currency: text("currency").notNull().default("XOF"),
  paymentMethod: text("payment_method").notNull(),
  holderName: text("holder_name").notNull(),
  holderEmail: text("holder_email").notNull(),
  holderPhone: text("holder_phone").notNull(),
  transactionId: text("transaction_id"),
  /** SHA-256 of one-shot post-payment account claim token */
  claimTokenHash: text("claim_token_hash"),
  claimTokenExpiresAt: timestamp("claim_token_expires_at", { withTimezone: true }),
  claimTokenUsedAt: timestamp("claim_token_used_at", { withTimezone: true }),
  /** none | open | closed */
  disputeStatus: text("dispute_status").notNull().default("none"),
  /** none | requested | approved | completed */
  refundStatus: text("refund_status").notNull().default("none"),
  refundAmount: real("refund_amount"),
  adminNotes: text("admin_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertOrderSchema = createInsertSchema(ordersTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertOrder = z.infer<typeof insertOrderSchema>;
export type Order = typeof ordersTable.$inferSelect;
