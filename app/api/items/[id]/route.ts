import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { item_tags, items, tags } from "@/lib/db/schema";
import { deleteItem } from "@/lib/ingest";

// Item detail / edit / delete

async function loadItem(id: number) {
  const [row] = await db.select().from(items).where(eq(items.id, id)).limit(1);
  if (!row) return null;
  const tagRows = await db
    .select({ id: tags.id, name: tags.name, color: tags.color })
    .from(item_tags)
    .innerJoin(tags, eq(tags.id, item_tags.tag_id))
    .where(eq(item_tags.item_id, id));
  return { row, itemTags: tagRows };
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "无效 id" }, { status: 400 });
  }
  const found = await loadItem(id);
  if (!found) return NextResponse.json({ error: "条目不存在" }, { status: 404 });

  const { row, itemTags } = found;
  return NextResponse.json({
    item: {
      id: row.id,
      title: row.title,
      description: row.description,
      source: row.source,
      sourceUrl: row.source_url,
      fileUrl: `/api/files/${row.file_path}`,
      thumbUrl: `/api/files/${row.thumb_path}`,
      mime: row.mime,
      width: row.width,
      height: row.height,
      fileSize: row.file_size,
      createdAt: row.created_at,
      // Tag objects with id/color, consistent with the list endpoint
      tags: itemTags,
    },
  });
}

// Edit title/description/tags; changes take effect in detail and search immediately
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "无效 id" }, { status: 400 });
  }
  let body: { title?: string; description?: string; tags?: string[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }

  const [existing] = await db
    .select({ id: items.id })
    .from(items)
    .where(eq(items.id, id))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "条目不存在" }, { status: 404 });
  }

  if (typeof body.title === "string" || typeof body.description === "string") {
    await db
      .update(items)
      .set({
        ...(typeof body.title === "string" ? { title: body.title } : {}),
        ...(typeof body.description === "string"
          ? { description: body.description }
          : {}),
      })
      .where(eq(items.id, id));
  }

  if (Array.isArray(body.tags)) {
    const names = [...new Set(body.tags.map((t) => t.trim()).filter(Boolean))];
    // Fully replace this item's tag set
    await db.delete(item_tags).where(eq(item_tags.item_id, id));
    for (const name of names) {
      const [tag] = await db
        .insert(tags)
        .values({ name })
        .onConflictDoUpdate({ target: tags.name, set: { name } })
        .returning({ id: tags.id });
      await db
        .insert(item_tags)
        .values({ item_id: id, tag_id: tag.id })
        .onConflictDoNothing();
    }
    // Prune orphan tags with no remaining references
    await db.run(sql`
      DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM item_tags)
    `);
  }

  const updated = await loadItem(id);
  return NextResponse.json({ ok: true });
}

// Delete: removes the item from wall/search/collections and its files from disk
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "无效 id" }, { status: 400 });
  }
  const result = await deleteItem(id);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
