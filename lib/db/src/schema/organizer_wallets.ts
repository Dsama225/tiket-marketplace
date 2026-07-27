import { pgTable, text, serial, timestamp, pgEnum, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const walletRequestStatusEnum = pgEnum("wallet_request_status", [
  "none",
  "pending",
  "approved",
  "rejected",
  "suspended",
]);

export const walletPayoutMethodEnum = pgEnum("wallet_payout_method", [
  "orange_money",
  "mtn_momo",
  "wave",
  "flooz",
  "bank",
]);

export const organizerWalletsTable = pgTable("organizer_wallets", {
  id: serial("id").primaryKey(),
  organizerId: integer("organizer_id")
    .notNull()
    .unique()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  status: walletRequestStatusEnum("status").notNull().default("pending"),
  legalName: text("legal_name").notNull(),
  documentType: text("document_type").notNull(),
  idDocumentFrontPath: text("id_document_front_path"),
  idDocumentBackPath: text("id_document_back_path"),
  companyDocumentPath: text("company_document_path"),
  payoutMethod: walletPayoutMethodEnum("payout_method").notNull(),
  accountName: text("account_name").notNull(),
  accountNumber: text("account_number").notNull(),
  bankName: text("bank_name"),
  emailVerifiedAtSubmit: boolean("email_verified_at_submit").notNull().default(false),
  rejectionReason: text("rejection_reason"),
  reviewedBy: text("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertOrganizerWalletSchema = createInsertSchema(organizerWalletsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertOrganizerWallet = z.infer<typeof insertOrganizerWalletSchema>;
export type OrganizerWallet = typeof organizerWalletsTable.$inferSelect;
export type WalletRequestStatus = OrganizerWallet["status"];
export type WalletPayoutMethod = OrganizerWallet["payoutMethod"];
