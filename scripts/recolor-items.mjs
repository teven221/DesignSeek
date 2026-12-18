// 存量条目主色重算（透明像素修正的一次性脚本）
// 背景：旧算法 sharp stats().dominant 把透明背景当黑色统计，透明 PNG 主色被存成极暗色（c≈0），
// 颜色大类筛选失真。新算法见 lib/images.ts extractDominant（面积主导色，跳过透明像素）。
// 用法：DATA_DIR=./data npx tsx scripts/recolor-items.mjs（默认只重算 oklch 为空或 c<0.02 的条目；
//       --all 重算全部）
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
