import {
  type WatchListCompany,
  type InsertWatchListCompany,
  type Document as DocType,
  type InsertDocument,
  watchListCompanies,
  documents,
} from "@shared/schema";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";

const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");

export const db = drizzle(sqlite);

export interface IStorage {
  getWatchList(): WatchListCompany[];
  addToWatchList(company: InsertWatchListCompany): WatchListCompany;
  removeFromWatchList(id: number): void;
  getDocuments(): DocType[];
  getDocument(id: number): DocType | undefined;
  addDocument(doc: InsertDocument): DocType;
  removeDocument(id: number): void;
}

export class DatabaseStorage implements IStorage {
  getWatchList(): WatchListCompany[] {
    return db.select().from(watchListCompanies).all();
  }

  addToWatchList(company: InsertWatchListCompany): WatchListCompany {
    return db.insert(watchListCompanies).values(company).returning().get();
  }

  removeFromWatchList(id: number): void {
    db.delete(watchListCompanies).where(eq(watchListCompanies.id, id)).run();
  }

  getDocuments(): DocType[] {
    return db.select().from(documents).all();
  }

  getDocument(id: number): DocType | undefined {
    return db.select().from(documents).where(eq(documents.id, id)).get();
  }

  addDocument(doc: InsertDocument): DocType {
    return db.insert(documents).values(doc).returning().get();
  }

  removeDocument(id: number): void {
    db.delete(documents).where(eq(documents.id, id)).run();
  }
}

export const storage = new DatabaseStorage();
