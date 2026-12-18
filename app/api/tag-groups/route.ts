import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { tag_groups } from "@/lib/db/schema";

// Tag group list + create
// GET returns a flat array with itemCount (deduped items linked to the group's tags), consumed by the group tree

export async function GET() {
  const rows = await db.all<{
    id: number;
    name: string;
    sort_order: number;
    created_at: string;
    item_count: number;
  }>(sql`
    SELECT g.id, g.name, g.sort_order, g.created_at,
           COALESCE((
             SELECT COUNT(DISTINCT it.item_id) FROM item_tags it
             WHERE it.tag_id IN (SELECT id FROM tags WHERE group_id = g.id)
           ), 0) AS item_count
    FROM tag_groups g
    ORDER BY g.sort_order, g.name
  `);
  return NextResponse.json({
    groups: rows.map((r) => ({
      id: r.id,
      name: r.name,
      sortOrder: r.sort_order,
      itemCount: r.item_count,
      created_at: r.created_at,
    })),
  });
}

export async function POST(req: Request) {
  let body: { name?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const name = (body.name ?? "").trim();
  if (!name) {
    return NextResponse.json({ error: "名称不能为空" }, { status: 400 });
  }
  const [existing] = await db
    .select({ id: tag_groups.id })
    .from(tag_groups)
    .where(eq(tag_groups.name, name))
    .limit(1);
  if (existing) {
    return NextResponse.json({ error: "同名标签组已存在" }, { status: 409 });
  }
  // Sibling ordering: append to the end with gap numbering (same as collections)
  const siblings = await db.all<{ max_so: number | null }>(
    sql`SELECT MAX(sort_order) AS max_so FROM tag_groups`
  );
  const sortOrder = (siblings[0]?.max_so ?? 0) + 10;
  const [row] = await db.insert(tag_groups).values({ name, sortOrder }).returning();
  return NextResponse.json({ group: row }, { status: 201 });
}
