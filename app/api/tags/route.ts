import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { item_tags, tag_groups, tags } from "@/lib/db/schema";
import { isValidTagColor } from "@/lib/tag-colors";

// 标签面板（task 2.2）：全局标签列表 + 重命名/改色/移组 + 删除
// GET 返回 id/name/count + color/groupId（sync-tags-and-collection-icons）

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

// 重命名 / 改色 / 移组 / 排序（同一端点，均可选传）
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
    // 名称唯一：重命名撞名时合并到已存在标签（保留存活标签的颜色与分组，design D4）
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

// 删除标签（sync-tags-and-collection-icons：解除全部条目关联后删除）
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
