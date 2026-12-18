import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { item_tags, tag_groups, tags } from "@/lib/db/schema";
import { isValidTagColor } from "@/lib/tag-colors";

// Tag panel: global tag list + rename/recolor/regroup/delete
// GET returns id/name/count plus color/groupId

export async function GET() {
  const rows = await db
    .select({
      id: tags.id,
      name: tags.name,
      groupId: tags.groupId,
      color: tags.color,
      sortOrder: tags.sortOrder,
      count: sql<number>`(SELECT COUNT(*) FROM item_tags it WHERE it.tag_id = ${tags.id})`,
    })
    .from(tags)
    .orderBy(tags.sortOrder, tags.name);
  return NextResponse.json({ tags: rows });
}

// Rename / recolor / regroup / reorder in one endpoint; all fields optional
export async function PATCH(req: Request) {
  let body: {
    id?: number;
    name?: string;
    color?: string | null;
    groupId?: number | null;
    sortOrder?: number;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  if (!body.id || !Number.isInteger(body.id)) {
    return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  }
  const [current] = await db
    .select()
    .from(tags)
    .where(eq(tags.id, body.id))
    .limit(1);
  if (!current) {
    return NextResponse.json({ error: "标签不存在" }, { status: 404 });
  }
  const update: Partial<{
    name: string;
    color: string | null;
    groupId: number | null;
    sortOrder: number;
  }> = {};

  if (body.name !== undefined) {
    const name = (body.name ?? "").trim();
    if (!name) {
      return NextResponse.json({ error: "名称不能为空" }, { status: 400 });
    }
    // Names are unique: renaming into an existing tag merges into it, keeping that tag's color and group
    const [existing] = await db
      .select({ id: tags.id })
      .from(tags)
      .where(eq(tags.name, name))
      .limit(1);
    if (existing && existing.id !== body.id) {
      await db.run(sql`
        UPDATE OR IGNORE item_tags SET tag_id = ${existing.id} WHERE tag_id = ${body.id}
      `);
      await db.run(sql`
        DELETE FROM tags WHERE id = ${body.id}
      `);
      await db.run(sql`
        DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM item_tags)
      `);
      return NextResponse.json({ ok: true, mergedInto: existing.id });
    }
    update.name = name;
  }

  if (body.color !== undefined) {
    if (!isValidTagColor(body.color)) {
      return NextResponse.json({ error: "颜色不在预置色板内" }, { status: 400 });
    }
    update.color = body.color === null ? null : (body.color as string).toLowerCase();
  }

  if (body.groupId !== undefined) {
    if (body.groupId === null) {
      update.groupId = null;
    } else {
      const gid = Number(body.groupId);
      if (!Number.isInteger(gid)) {
        return NextResponse.json({ error: "无效 groupId" }, { status: 400 });
      }
      const [group] = await db
        .select({ id: tag_groups.id })
        .from(tag_groups)
        .where(eq(tag_groups.id, gid))
        .limit(1);
      if (!group) {
        return NextResponse.json({ error: "标签组不存在" }, { status: 400 });
      }
      update.groupId = gid;
    }
  }

  if (body.sortOrder !== undefined) {
    const so = Number(body.sortOrder);
    if (!Number.isFinite(so)) {
      return NextResponse.json({ error: "无效 sortOrder" }, { status: 400 });
    }
    update.sortOrder = so;
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "没有要更新的字段" }, { status: 400 });
  }
  await db.update(tags).set(update).where(eq(tags.id, body.id));
  return NextResponse.json({ ok: true });
}

// Delete tag: detach all item links first, then remove
export async function DELETE(req: Request) {
  let body: { id?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  if (!body.id || !Number.isInteger(body.id)) {
    return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  }
  const tagId = body.id;
  const [current] = await db
    .select({ id: tags.id })
    .from(tags)
    .where(eq(tags.id, tagId))
    .limit(1);
  if (!current) {
    return NextResponse.json({ error: "标签不存在" }, { status: 404 });
  }
  await db.transaction((tx) => {
    tx.run(sql`DELETE FROM item_tags WHERE tag_id = ${tagId}`);
    tx.delete(tags).where(eq(tags.id, tagId)).run();
  });
  return NextResponse.json({ ok: true });
}
