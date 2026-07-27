import { pgTable, text, serial, timestamp, boolean, integer, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const eventPublicationStatusEnum = pgEnum("event_publication_status", [
  "draft",
  "published",
  "cancelled",
]);

export const eventsTable = pgTable("events", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  city: text("city").notNull(),
  venue: text("venue").notNull(),
  address: text("address"),
  mapUrl: text("map_url"),
  date: timestamp("date", { withTimezone: true }).notNull(),
  endDate: timestamp("end_date", { withTimezone: true }),
  imageUrl: text("image_url").notNull(),
  images: text("images").array().notNull().default([]),
  currency: text("currency").notNull().default("XOF"),
  totalSeats: integer("total_seats"),
  remainingSeats: integer("remaining_seats"),
  isFeatured: boolean("is_featured").notNull().default(false),
  isSuspended: boolean("is_suspended").notNull().default(false),
  publicationStatus: eventPublicationStatusEnum("publication_status").notNull().default("published"),
  salesBlocked: boolean("sales_blocked").notNull().default(false),
  /** Au scan : l'agent doit vérifier une pièce d'identité du titulaire */
  requireIdCheck: boolean("require_id_check").notNull().default(false),
  /** Autorise le transfert de billets pour cet événement */
  transfersEnabled: boolean("transfers_enabled").notNull().default(true),
  /** Heures avant le début pendant lesquelles le transfert est bloqué */
  transferLockHours: integer("transfer_lock_hours").notNull().default(6),
  correctionRequestedAt: timestamp("correction_requested_at", { withTimezone: true }),
  correctionNote: text("correction_note"),
  organizerId: integer("organizer_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertEventSchema = createInsertSchema(eventsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertEvent = z.infer<typeof insertEventSchema>;
export type Event = typeof eventsTable.$inferSelect;
export type EventPublicationStatus = Event["publicationStatus"];
