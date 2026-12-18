import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { db } from "./index";
import { ensureDataDirs } from "@/lib/storage";

// 迁移入口：创建目录 → 应用 ./drizzle 下的增量迁移（design Migration Plan）
ensureDataDirs();
migrate(db, { migrationsFolder: "./drizzle" });
console.log("数据库迁移完成");
