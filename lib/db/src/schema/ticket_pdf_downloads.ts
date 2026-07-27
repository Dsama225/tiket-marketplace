import { pgTable, serial, timestamp, integer } from "drizzle-orm/pg-core";
import { eventsTable } from "./events";
import { ticketsTable } from "./tickets";

export const ticketPdfDownloadsTable = pgTable("ticket_pdf_downloads", {
  id: serial("id").primaryKey(),
  ticketId: integer("ticket_id")
    .notNull()
    .references(() => ticketsTable.id, { onDelete: "cascade" }),
  eventId: integer("event_id")
    .notNull()
    .references(() => eventsTable.id, { onDelete: "cascade" }),
  downloadedAt: timestamp("downloaded_at", { withTimezone: true }).notNull().defaultNow(),
});

export type TicketPdfDownload = typeof ticketPdfDownloadsTable.$inferSelect;
