import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { tag_groups } from "@/lib/db/schema";

// Tag group rename/reorder + delete
// Deleting a group only dissolves it: tags first move back to top level (tags.group_id = NULL), then the group row is removed;
// the FK ON DELETE SET NULL on tags.group_id is only a fallback

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "无效 id" }, { status: 400 });
  }
  let body: { name?: string; sortOrder?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const [current] = await db
    .select()
    .from(tag_groups)
    .where(eq(tag_groups.id, id))
    .limit(1);
  if (!current) {
    return NextResponse.json({ error: "标签组不存在" }, { status: 404 });
  }
  const update: Partial<{ name: string; sortOrder: number }> = {};
  if (body.name !== undefined) {
    const name = (body.name ?? "").trim();
    if (!name) {
      return NextResponse.json({ error: "名称不能为空" }, { status: 400 });
    }
    const [dup] = await db
      .select({ id: tag_groups.id })
      .from(tag_groups)
      .where(sql`${tag_groups.name} = ${name} AND ${tag_groups.id} != ${id}`)
      .limit(1);
    if (dup) {
      return NextResponse.json({ error: "同名标签组已存在" }, { status: 409 });
    }
    update.name = name;
  }
  if (body.sortOrder !== undefined) {
    const so = Number(body.sortOrder);
    if (!Number.isFinite(so)) {
      return NextResponse.json({ error: "无效 sortOrder" }, { status: 400 });
    }
    update.sortOrder = so;
  }
  const [row] = await db
    .update(tag_groups)
    .set(update)
    .where(eq(tag_groups.id, id))
    .returning();
  return NextResponse.json({ group: row });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "无效 id" }, { status: 400 });
  }
  const [current] = await db
    .select({ id: tag_groups.id })
    .from(tag_groups)
    .where(eq(tag_groups.id, id))
    .limit(1);
  if (!current) {
    return NextResponse.json({ error: "标签组不存在" }, { status: 404 });
  }
  // In a transaction: release the group's tags to top level first (tags and colors kept), then delete the group row
  // Note: better-sqlite3 transaction callbacks must run synchronously and statements need explicit .run()
  const released = await db.transaction((tx) => {
    const res = tx.run(
      sql`UPDATE tags SET group_id = NULL WHERE group_id = ${id}`
    );
    tx.delete(tag_groups).where(eq(tag_groups.id, id)).run();
    return res.changes;
  });
  return NextResponse.json({ ok: true, releasedTags: released });
}
