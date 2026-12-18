import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

// 批量打标（sync-tags-and-collection-icons task 2.4）：POST { itemIds, add?, remove? }
// 单事务内自动建缺失标签（add）并幂等关联/解除；已含标签的条目不受影响（不重复关联）；
// 不存在的 itemIds 跳过不报错；remove 后按孤儿规则清理无引用标签（design D4）
// 拖拽打标复用此端点（单卡即 itemIds: [id]，design D9）

const MAX_ITEMS = 500;

export async function POST(req: Request) {
  let body: { itemIds?: unknown; add?: unknown; remove?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const itemIds = Array.isArray(body.itemIds) ? body.itemIds.map(Number) : [];
  if (itemIds.length === 0 || !itemIds.every((n) => Number.isInteger(n) && n > 0)) {
    return NextResponse.json({ error: "itemIds 必须是非空的正整数数组" }, { status: 400 });
  }
  if (itemIds.length > MAX_ITEMS) {
    return NextResponse.json({ error: `单次最多 ${MAX_ITEMS} 个条目` }, { status: 400 });
  }
  const cleanNames = (v: unknown): string[] =>
    Array.isArray(v)
      ? [...new Set(v.map((s) => String(s).trim()).filter(Boolean))]
      : [];
  const add = cleanNames(body.add);
  const remove = cleanNames(body.remove);
  if (add.length === 0 && remove.length === 0) {
    return NextResponse.json({ error: "add 与 remove 至少要有一项" }, { status: 400 });
  }
  const overlap = add.filter((n) => remove.includes(n));
  if (overlap.length > 0) {
    return NextResponse.json(
      { error: `标签不能同时在 add 与 remove 中：${overlap.join("、")}` },
      { status: 400 }
    );
  }

  const updated = await db.transaction((tx) => {
    // 只处理真实存在的条目（不存在的 id 跳过，design D4）
    const existRows = tx.all<{ id: number }>(
      sql`SELECT id FROM items WHERE id IN (${sql.join(itemIds.map((id) => sql`${id}`), sql`, `)})`
    );
    const targets = existRows.map((r) => r.id);
    let touched = 0;

    // add：建缺失标签（INSERT OR IGNORE 语义），返回全部目标标签 id
    const addIds: number[] = [];
    for (const name of add) {
      const row = tx.all<{ id: number }>(
        sql`INSERT INTO tags (name) VALUES (${name})
            ON CONFLICT(name) DO UPDATE SET name = excluded.name
            RETURNING id`
      );
      if (row[0]) addIds.push(row[0].id);
    }

    for (const itemId of targets) {
      let changed = false;
      for (const tagId of addIds) {
        const res = tx.run(
          sql`INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (${itemId}, ${tagId})`
        );
        if (res.changes > 0) changed = true;
      }
      for (const name of remove) {
        const res = tx.run(
          sql`DELETE FROM item_tags
              WHERE item_id = ${itemId}
                AND tag_id = (SELECT id FROM tags WHERE name = ${name})`
        );
        if (res.changes > 0) changed = true;
      }
      if (changed) touched += 1;
    }

    // remove 后孤儿清理（spec：最后一个使用处移除后面板消失）
    tx.run(sql`DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM item_tags)`);
    return touched;
  });

  return NextResponse.json({ ok: true, updated });
}
