import { pgTable, text, serial, timestamp, pgEnum, uuid, boolean, integer, real } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const userRoleEnum = pgEnum("user_role", ["client", "organizer"]);
export const userAccountStatusEnum = pgEnum("user_account_status", [
  "active",
  "suspended",
  "banned",
  "deleted",
]);
export const organizerStatusEnum = pgEnum("organizer_status", [
  "pending",
  "approved",
  "rejected",
  "suspended",
]);

export const usersTable = pgTable("users", {
  id: serial("id").primaryKey(),
  authId: uuid("auth_id").unique(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: userRoleEnum("role").notNull().default("client"),
  avatarUrl: text("avatar_url"),
  accountStatus: userAccountStatusEnum("account_status").notNull().default("active"),
  organizerStatus: organizerStatusEnum("organizer_status"),
  commissionRate: real("commission_rate"),
  purchaseBlocked: boolean("purchase_blocked").notNull().default(false),
  organizerAccessBlocked: boolean("organizer_access_blocked").notNull().default(false),
  flaggedDispute: boolean("flagged_dispute").notNull().default(false),
  flaggedFraud: boolean("flagged_fraud").notNull().default(false),
  sessionVersion: integer("session_version").notNull().default(0),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  anonymizedAt: timestamp("anonymized_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
export type UserAccountStatus = User["accountStatus"];
export type OrganizerStatus = NonNullable<User["organizerStatus"]>;
