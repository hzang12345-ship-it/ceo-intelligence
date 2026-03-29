import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const watchListCompanies = sqliteTable("watch_list_companies", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  ticker: text("ticker"),
  cik: text("cik"),
  addedAt: text("added_at").notNull(),
});

export const documents = sqliteTable("documents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  filename: text("filename").notNull(),
  content: text("content").notNull(),
  uploadedAt: text("uploaded_at").notNull(),
  summary: text("summary"),
});

export const insertWatchListSchema = createInsertSchema(watchListCompanies).omit({ id: true });
export const insertDocumentSchema = createInsertSchema(documents).omit({ id: true });

export type InsertWatchListCompany = z.infer<typeof insertWatchListSchema>;
export type WatchListCompany = typeof watchListCompanies.$inferSelect;
export type InsertDocument = z.infer<typeof insertDocumentSchema>;
export type Document = typeof documents.$inferSelect;
