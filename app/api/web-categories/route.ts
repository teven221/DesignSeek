import { NextResponse } from "next/server";
import { asc, count, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { web_categories, web_sites } from "@/lib/db/schema";

// 网页仓库分类（task 2.1）：列表（含站点数）/ 创建（重名 409）

export async function GET() {
  // 各分类站点数：左连接聚合计数
  const rows = await db
    .select({
      id: web_categories.id,
      name: web_categories.name,
      siteCount: count(web_sites.id),
    })
    .from(web_categories)
    .leftJoin(web_sites, eq(web_sites.category_id, web_categories.id))
    .groupBy(web_categories.id)
    .orderBy(asc(web_categories.id));

  // 「未分类」不是一行数据，是 category_id IS NULL 的集合（design D1）
  const [unc] = await db
    .select({ n: count() })
    .from(web_sites)
    .where(isNull(web_sites.category_id));

  return NextResponse.json({
    categories: rows.map((r) => ({ ...r, siteCount: r.siteCount ?? 0 })),
    uncategorizedCount: unc?.n ?? 0,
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
    return NextResponse.json({ error: "缺少 name" }, { status: 400 });
  }
  const [dup] = await db
    .select({ id: web_categories.id })
    .from(web_categories)
    .where(eq(web_categories.name, name))
    .limit(1);
  if (dup) {
    return NextResponse.json({ error: "同名分类已存在" }, { status: 409 });
  }
  const [created] = await db
    .insert(web_categories)
    .values({ name })
    .returning();
  return NextResponse.json({ category: created }, { status: 201 });
}
