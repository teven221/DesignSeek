import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

// Bulk tagging: POST { itemIds, add?, remove? }
// In one transaction, creates missing tags (add) and idempotently attaches/detaches;
// items already holding a tag are unaffected (no duplicate links);
// non-existent itemIds are skipped without error; after remove, orphan tags are pruned
// Drag tagging reuses this endpoint with itemIds: [id]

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
    // Only process items that actually exist (unknown ids are skipped)
    const existRows = tx.all<{ id: number }>(
      sql`SELECT id FROM items WHERE id IN (${sql.join(itemIds.map((id) => sql`${id}`), sql`, `)})`
    );
    const targets = existRows.map((r) => r.id);
    let touched = 0;

    // add: create missing tags (INSERT OR IGNORE semantics) and collect target tag ids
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

    // Orphan cleanup after remove: tags with no remaining references are deleted
    tx.run(sql`DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM item_tags)`);
    return touched;
  });

  return NextResponse.json({ ok: true, updated });
}
