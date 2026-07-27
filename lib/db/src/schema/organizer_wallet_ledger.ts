import {
  pgTable,
  text,
  serial,
  timestamp,
  integer,
  pgEnum,
  jsonb,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { organizerWalletsTable, walletPayoutMethodEnum } from "./organizer_wallets";

export const walletLedgerEntryTypeEnum = pgEnum("wallet_ledger_entry_type", [
  "sale_pending",
  "sale_net",
  "payout_hold",
  "payout_release",
  "adjustment",
]);

/** OTP 2FA pour demande de reversement organisateur */
export const organizerWalletPayoutOtpsTable = pgTable("organizer_wallet_payout_otps", {
  id: serial("id").primaryKey(),
  organizerId: integer("organizer_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  codeHash: text("code_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type OrganizerWalletPayoutOtp = typeof organizerWalletPayoutOtpsTable.$inferSelect;

export const walletPayoutStatusEnum = pgEnum("wallet_payout_status", [
  "pending",
  "cancelled",
  "paid",
  "rejected",
  "deferred",
  "failed",
]);

export const organizerWalletLedgerTable = pgTable("organizer_wallet_ledger", {
  id: serial("id").primaryKey(),
  organizerId: integer("organizer_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  walletId: integer("wallet_id").references(() => organizerWalletsTable.id, {
    onDelete: "set null",
  }),
  entryType: walletLedgerEntryTypeEnum("entry_type").notNull(),
  amount: integer("amount").notNull(),
  currency: text("currency").notNull().default("XOF"),
  balanceAfter: integer("balance_after").notNull(),
  referenceType: text("reference_type"),
  referenceId: integer("reference_id"),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  description: text("description"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const organizerWalletPayoutsTable = pgTable("organizer_wallet_payouts", {
  id: serial("id").primaryKey(),
  organizerId: integer("organizer_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  walletId: integer("wallet_id")
    .notNull()
    .references(() => organizerWalletsTable.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  currency: text("currency").notNull().default("XOF"),
  status: walletPayoutStatusEnum("status").notNull().default("pending"),
  payoutMethod: walletPayoutMethodEnum("payout_method").notNull(),
  accountName: text("account_name").notNull(),
  accountNumber: text("account_number").notNull(),
  bankName: text("bank_name"),
  ledgerHoldId: integer("ledger_hold_id").references(() => organizerWalletLedgerTable.id, {
    onDelete: "set null",
  }),
  rejectionReason: text("rejection_reason"),
  paymentReference: text("payment_reference"),
  adminNote: text("admin_note"),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  processedBy: text("processed_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type OrganizerWalletLedger = typeof organizerWalletLedgerTable.$inferSelect;
export type OrganizerWalletPayout = typeof organizerWalletPayoutsTable.$inferSelect;
export type WalletLedgerEntryType = OrganizerWalletLedger["entryType"];
export type WalletPayoutStatus = OrganizerWalletPayout["status"];
