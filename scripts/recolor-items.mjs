// One-off script: recompute dominant colors for existing items (transparent-pixel fix).
// The old sharp stats().dominant counted transparent backgrounds as black, storing near-black (c≈0)
// for transparent PNGs and skewing color-family filtering. The new algorithm is lib/images.ts extractDominant.
// Usage: DATA_DIR=./data npx tsx scripts/recolor-items.mjs (by default only items with null oklch or c<0.02;
//       --all recomputes everything)
import Database from "better-sqlite3";
import { processImage } from "../lib/images";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const DATA_DIR = process.env.DATA_DIR ?? "./data";
const ALL = process.argv.includes("--all");
const DB_PATH = join(DATA_DIR, "db.sqlite");

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

const rows = ALL
  ? db.prepare("SELECT id, file_path, oklch_l, oklch_c, oklch_h FROM items ORDER BY id").all()
  : db
      .prepare(
        `SELECT id, file_path, oklch_l, oklch_c, oklch_h FROM items
         WHERE oklch_c IS NULL OR oklch_c < 0.02 ORDER BY id`
      )
      .all();

console.log(`待重算条目: ${rows.length} / 总数 ${db.prepare("SELECT COUNT(*) n FROM items").get().n}`);

const update = db.prepare(
  "UPDATE items SET oklch_l = ?, oklch_c = ?, oklch_h = ? WHERE id = ?"
);
let done = 0;
let failed = 0;
for (const r of rows) {
  const abs = join(DATA_DIR, r.file_path);
  try {
    if (!existsSync(abs)) throw new Error("原图缺失");
    const buf = readFileSync(abs);
    const { oklch } = await processImage(buf);
    if (!oklch) throw new Error("主色提取失败");
    update.run(oklch.l, oklch.c, oklch.h, r.id);
    const oldC = r.oklch_c == null ? "null" : r.oklch_c.toFixed(3);
    console.log(
      `#${r.id} c ${oldC} → ${oklch.c.toFixed(3)}  h ${r.oklch_h == null ? "null" : r.oklch_h.toFixed(0)} → ${oklch.h.toFixed(0)}`
    );
    done += 1;
  } catch (e) {
    failed += 1;
    console.log(`#${r.id} 跳过: ${e.message}`);
  }
}
console.log(`完成: 重算 ${done}，跳过 ${failed}`);
db.close();
