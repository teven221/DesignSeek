import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { DB_PATH, ensureDataDirs } from "@/lib/storage";

declare global {
  // Dev-mode HMR recreates connections; stash on globalThis to reuse
  // eslint-disable-next-line no-var
  var __dsdb: BetterSQLite3Database<typeof schema> | undefined;
}

ensureDataDirs();

function createDb(): BetterSQLite3Database<typeof schema> {
  const sqlite = new Database(DB_PATH);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

export const db = globalThis.__dsdb ?? createDb();

if (process.env.NODE_ENV !== "production") {
  globalThis.__dsdb = db;
}

export { schema };
