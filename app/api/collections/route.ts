import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { collections } from "@/lib/db/schema";
import { computeDescendantCounts } from "@/lib/collection-tree";
import { isValidCollectionIcon } from "@/lib/collection-icons";
import { isValidTagColor } from "@/lib/tag-colors";

// Collection list + create; with ?item=N, also marks which collections contain that item (for the detail page)
// GET returns a flat array (parentId/sortOrder/itemCount/descendantCount plus icon/color), consumed by the tree
// Also returns totalCount and uncategorizedCount for the sidebar's permanent nodes

export async function GET(req: Request) {
  const itemId = Number(new URL(req.url).searchParams.get("item"));
  const [totals] = await db.all<{ total: number; uncategorized: number }>(sql`
    SELECT (SELECT COUNT(*) FROM items) AS total,
           (SELECT COUNT(*) FROM items i WHERE NOT EXISTS (
              SELECT 1 FROM collection_items ci WHERE ci.item_id = i.id)) AS uncategorized
  `);
  let rows;
  if (Number.isInteger(itemId) && itemId > 0) {
    rows = await db.all<{
      id: number;
      name: string;
      parent_id: number | null;
      sort_order: number;
      created_at: string;
      icon: string | null;
      color: string | null;
      contains_item: number;
      item_count: number;
    }>(sql`
      SELECT c.id, c.name, c.parent_id, c.sort_order, c.created_at, c.icon, c.color,
             EXISTS (SELECT 1 FROM collection_items ci
                     WHERE ci.collection_id = c.id AND ci.item_id = ${itemId}) AS contains_item,
             (SELECT COUNT(*) FROM collection_items ci
              WHERE ci.collection_id = c.id) AS item_count
      FROM collections c ORDER BY c.sort_order, c.name
    `);
    return NextResponse.json({
      total: totals?.total ?? 0,
      uncategorized: totals?.uncategorized ?? 0,
      collections: computeDescendantCounts(
        rows.map((r) => ({
          id: r.id,
          name: r.name,
          parentId: r.parent_id,
          sortOrder: r.sort_order,
          icon: r.icon,
          color: r.color,
          itemCount: r.item_count,
          created_at: r.created_at,
          containsItem: Boolean(r.contains_item),
        }))
      ),
    });
  }
  rows = await db.all<{
    id: number;
    name: string;
    parent_id: number | null;
    sort_order: number;
    created_at: string;
    icon: string | null;
    color: string | null;
    item_count: number;
  }>(sql`
    SELECT c.id, c.name, c.parent_id, c.sort_order, c.created_at, c.icon, c.color,
           (SELECT COUNT(*) FROM collection_items ci
            WHERE ci.collection_id = c.id) AS item_count
    FROM collections c ORDER BY c.sort_order, c.name
  `);
  return NextResponse.json({
    total: totals?.total ?? 0,
    uncategorized: totals?.uncategorized ?? 0,
    collections: computeDescendantCounts(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        parentId: r.parent_id,
        sortOrder: r.sort_order,
        icon: r.icon,
        color: r.color,
        itemCount: r.item_count,
        created_at: r.created_at,
      }))
    ),
  });
}

export async function POST(req: Request) {
  let body: { name?: string; parentId?: number | null; icon?: string | null; color?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const name = (body.name ?? "").trim();
  if (!name) {
    return NextResponse.json({ error: "名称不能为空" }, { status: 400 });
  }
  // Validate icon/color against the whitelists
  if (body.icon !== undefined && !isValidCollectionIcon(body.icon)) {
    return NextResponse.json({ error: "图标不在预置清单内" }, { status: 400 });
  }
  if (body.color !== undefined && !isValidTagColor(body.color)) {
    return NextResponse.json({ error: "颜色不在预置色板内" }, { status: 400 });
  }
  // Parent collection must exist when given
  let parentId: number | null = null;
  if (body.parentId != null) {
    const pid = Number(body.parentId);
    if (!Number.isInteger(pid)) {
      return NextResponse.json({ error: "无效 parentId" }, { status: 400 });
    }
    const [parent] = await db
      .select({ id: collections.id })
      .from(collections)
      .where(eq(collections.id, pid))
      .limit(1);
    if (!parent) {
      return NextResponse.json({ error: "父分类不存在" }, { status: 400 });
    }
    parentId = pid;
  }
  const [existing] = await db
    .select({ id: collections.id })
    .from(collections)
    .where(eq(collections.name, name))
    .limit(1);
  if (existing) {
    return NextResponse.json({ error: "同名分类已存在" }, { status: 409 });
  }
  // Sibling ordering: append to the end with gap numbering
  const siblings = await db.all<{ max_so: number | null }>(sql`
    SELECT MAX(sort_order) AS max_so FROM collections WHERE parent_id IS ${parentId}
  `);
  const sortOrder = (siblings[0]?.max_so ?? 0) + 10;
  const [row] = await db
    .insert(collections)
    .values({
      name,
      parentId,
      sortOrder,
      ...(body.icon !== undefined ? { icon: body.icon } : {}),
      ...(body.color !== undefined
        ? { color: body.color === null ? null : (body.color as string).toLowerCase() }
        : {}),
    })
    .returning();
  return NextResponse.json({ collection: row }, { status: 201 });
}
