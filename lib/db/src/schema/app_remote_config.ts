import { pgTable, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/** Config distante Ticket-Booker (force-update / maintenance). */
export const appRemoteConfigTable = pgTable("app_remote_config", {
  id: text("id").primaryKey().default("mobile"),
  minAppVersion: text("min_app_version").notNull().default("1.0.0"),
  forceUpdate: boolean("force_update").notNull().default(false),
  maintenanceMode: boolean("maintenance_mode").notNull().default(false),
  maintenanceMessage: text("maintenance_message"),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertAppRemoteConfigSchema = createInsertSchema(appRemoteConfigTable);
export type InsertAppRemoteConfig = z.infer<typeof insertAppRemoteConfigSchema>;
export type AppRemoteConfig = typeof appRemoteConfigTable.$inferSelect;
