import { NextResponse } from "next/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { collection_items, collections, items } from "@/lib/db/schema";

// 收藏集内容（task 4.2/4.3）：查看（按 sort_order）、加入、移出、集内排序

function collectionIdFrom(params: Promise<{ id: string }>) {
  return params.then(({ id }) => Number(id));
}

// 集内条目（按持久化顺序）
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const id = await collectionIdFrom(params);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "无效 id" }, { status: 400 });
  }
  const rows = await db
    .select({
      item_id: items.id,
      title: items.title,
      source: items.source,
      thumb_path: items.thumb_path,
      file_path: items.file_path,
      sort_order: collection_items.sort_order,
    })
    .from(collection_items)
    .innerJoin(items, eq(items.id, collection_items.item_id))
    .where(eq(collection_items.collection_id, id))
    .orderBy(asc(collection_items.sort_order), asc(collection_items.item_id));

  return NextResponse.json({
    items: rows.map((r) => ({
      id: r.item_id,
      title: r.title,
      source: r.source,
      thumbUrl: `/api/files/${r.thumb_path}`,
      fileUrl: `/api/files/${r.file_path}`,
      sortOrder: r.sort_order,
    })),
  });
}

// 加入收藏集（spec：一个条目可属于多个收藏集）
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const id = await collectionIdFrom(params);
  let body: { itemIds?: number[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const itemIds = (body.itemIds ?? []).filter((n) => Number.isInteger(n));
  if (!Number.isInteger(id) || itemIds.length === 0) {
    return NextResponse.json({ error: "缺少 id 或 itemIds" }, { status: 400 });
  }
  // 归属规则（Billfish 式）：含子分类的母集不直接收图，仅作查看聚合入口；条目归属到叶子分类
  const [child] = await db
    .select({ n: sql<number>`COUNT(*)` })
    .from(collections)
    .where(eq(collections.parentId, id));
  if ((child?.n ?? 0) > 0) {
    return NextResponse.json(
      { error: "该分类包含子分类，请归属到具体子分类" },
      { status: 400 }
    );
  }
  for (const itemId of itemIds) {
    const [maxRow] = await db
      .select({ maxOrder: sql<number>`COALESCE(MAX(sort_order), 0)` })
      .from(collection_items)
      .where(eq(collection_items.collection_id, id));
    await db
      .insert(collection_items)
      .values({ collection_id: id, item_id: itemId, sort_order: (maxRow?.maxOrder ?? 0) + 1 })
      .onConflictDoNothing();
  }
  return NextResponse.json({ ok: true });
}

// 集内排序持久化（spec 4.3：拖动后刷新顺序保持）
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const id = await collectionIdFrom(params);
  let body: { orderedItemIds?: number[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const ordered = body.orderedItemIds ?? [];
  if (!Number.isInteger(id) || ordered.length === 0) {
    return NextResponse.json({ error: "缺少 id 或 orderedItemIds" }, { status: 400 });
  }
  let order = 0;
  for (const itemId of ordered) {
    await db
      .update(collection_items)
      .set({ sort_order: order })
      .where(
        and(
          eq(collection_items.collection_id, id),
          eq(collection_items.item_id, itemId)
        )
      );
    order += 1;
  }
  return NextResponse.json({ ok: true });
}

// 移出收藏集（spec：条目仍在图墙与搜索中）
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const id = await collectionIdFrom(params);
  const itemId = Number(new URL(req.url).searchParams.get("itemId"));
  if (!Number.isInteger(id) || !Number.isInteger(itemId)) {
    return NextResponse.json({ error: "缺少 id 或 itemId" }, { status: 400 });
  }
  await db
    .delete(collection_items)
    .where(
      and(
        eq(collection_items.collection_id, id),
        eq(collection_items.item_id, itemId)
      )
    );
  return NextResponse.json({ ok: true });
}
