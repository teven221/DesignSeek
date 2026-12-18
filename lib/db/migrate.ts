import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { db } from "./index";
import { ensureDataDirs } from "@/lib/storage";

// Migration entry: create dirs, then apply incremental migrations from ./drizzle
ensureDataDirs();
migrate(db, { migrationsFolder: "./drizzle" });
console.log("数据库迁移完成");
