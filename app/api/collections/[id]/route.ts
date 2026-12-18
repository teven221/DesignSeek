import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { collections } from "@/lib/db/schema";
import { isDescendantOf } from "@/lib/collection-tree";
import { isValidCollectionIcon } from "@/lib/collection-icons";
import { isValidTagColor } from "@/lib/tag-colors";

// 分类重命名 / 换父 / 同级排序 / 标记（icon/color）/ 删除
// （upgrade-collections-gallery-browse task 2.2/2.3 + sync-tags-and-collection-icons task 2.5）
// 删除只解除分组关系（级联清 collection_items），条目本身保留；子分类提升一级（design D6）

/** 环校验（design D6）：目标不得为自身后代；一次全量读分类（个人库规模小）后用共享纯函数判定 */
async function wouldCycle(self: number, targetParent: number): Promise<boolean> {
  const flat = await db
    .select({ id: collections.id, parentId: collections.parentId })
    .from(collections);
  return isDescendantOf(flat, self, targetParent);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "无效 id" }, { status: 400 });
  }
  let body: {
    name?: string;
    parentId?: number | null;
    sortOrder?: number;
    icon?: string | null;
    color?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const updates: Partial<{
    name: string;
    parentId: number | null;
    sortOrder: number;
    icon: string | null;
    color: string | null;
  }> = {};

  // 标记白名单校验（sync-tags-and-collection-icons task 2.5）：null 清除，非法 400
  if (body.icon !== undefined) {
    if (!isValidCollectionIcon(body.icon)) {
      return NextResponse.json({ error: "图标不在预置清单内" }, { status: 400 });
    }
    updates.icon = body.icon === null ? null : (body.icon as string);
  }
  if (body.color !== undefined) {
    if (!isValidTagColor(body.color)) {
      return NextResponse.json({ error: "颜色不在预置色板内" }, { status: 400 });
    }
    updates.color = body.color === null ? null : (body.color as string).toLowerCase();
  }

  if (body.name !== undefined) {
    const name = (body.name ?? "").trim();
    if (!name) {
      return NextResponse.json({ error: "名称不能为空" }, { status: 400 });
    }
    const [dup] = await db
      .select({ id: collections.id })
      .from(collections)
      .where(eq(collections.name, name))
      .limit(1);
    if (dup && dup.id !== id) {
      return NextResponse.json({ error: "同名分类已存在" }, { status: 409 });
    }
    updates.name = name;
  }

  if (body.parentId !== undefined) {
    if (body.parentId === null) {
      updates.parentId = null;
    } else {
      const pid = Number(body.parentId);
      if (!Number.isInteger(pid)) {
        return NextResponse.json({ error: "无效 parentId" }, { status: 400 });
      }
      if (pid === id) {
        return NextResponse.json({ error: "不能把自己设为父分类" }, { status: 400 });
      }
      const [parent] = await db
        .select({ id: collections.id })
        .from(collections)
        .where(eq(collections.id, pid))
        .limit(1);
      if (!parent) {
        return NextResponse.json({ error: "父分类不存在" }, { status: 400 });
      }
      // 环校验（design D6）：目标不得为自身后代
      if (await wouldCycle(id, pid)) {
        return NextResponse.json({ error: "不能移动到自己的子分类下" }, { status: 400 });
      }
      updates.parentId = pid;
    }
  }

  if (body.sortOrder !== undefined) {
    const so = Number(body.sortOrder);
    if (!Number.isFinite(so)) {
      return NextResponse.json({ error: "无效 sortOrder" }, { status: 400 });
    }
    updates.sortOrder = so;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "没有可更新的字段" }, { status: 400 });
  }
  await db.update(collections).set(updates).where(eq(collections.id, id));
  return NextResponse.json({ ok: true });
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
  // 事务内：子分类提升到被删者的父级（design D6），再删该行（collection_items 级联清理，条目不动）
  // 注意：better-sqlite3 驱动的事务回调必须同步执行（不能 async），
  // 且每个语句都要显式调用执行器（.run()），否则构建器不会执行、事务空提交
  await db.transaction((tx) => {
    tx.run(sql`
      UPDATE collections SET parent_id = (SELECT parent_id FROM collections WHERE id = ${id})
      WHERE parent_id = ${id}
    `);
    tx.delete(collections).where(eq(collections.id, id)).run();
  });
  return NextResponse.json({ ok: true });
}
