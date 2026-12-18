import { NextResponse } from "next/server";
import { asc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { web_categories, web_sites } from "@/lib/db/schema";
import { validateSearchTemplate } from "@/lib/webRepo";

// Web repo sites: list (filterable by category) and create

// Map row to frontend shape: icon becomes a directly usable URL via the static file service
function toSummary(row: typeof web_sites.$inferSelect) {
  return {
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    url: row.url,
    searchTemplate: row.search_template,
    iconUrl: row.icon_path ? `/api/files/${row.icon_path}` : null,
    createdAt: row.created_at,
  };
}

export async function GET(req: Request) {
  const catParam = new URL(req.url).searchParams.get("categoryId");
  if (catParam === "uncategorized") {
    const rows = await db
      .select()
      .from(web_sites)
      .where(isNull(web_sites.category_id))
      .orderBy(asc(web_sites.id));
    return NextResponse.json({ sites: rows.map(toSummary) });
  }
  if (catParam !== null) {
    const categoryId = Number(catParam);
    if (!Number.isInteger(categoryId)) {
      return NextResponse.json({ error: "无效 categoryId" }, { status: 400 });
    }
    const rows = await db
      .select()
      .from(web_sites)
      .where(eq(web_sites.category_id, categoryId))
      .orderBy(asc(web_sites.id));
    return NextResponse.json({ sites: rows.map(toSummary) });
  }
  const rows = await db.select().from(web_sites).orderBy(asc(web_sites.id));
  return NextResponse.json({ sites: rows.map(toSummary) });
}

export async function POST(req: Request) {
  let body: {
    name?: string;
    url?: string;
    categoryId?: number | null;
    searchTemplate?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const name = (body.name ?? "").trim();
  const url = (body.url ?? "").trim();
  if (!name || !url) {
    return NextResponse.json({ error: "缺少 name 或 url" }, { status: 400 });
  }
  const template = (body.searchTemplate ?? "").trim() || null;
  const templateError = validateSearchTemplate(template);
  if (templateError) {
    return NextResponse.json({ error: templateError }, { status: 422 });
  }

  // Category is nullable (uncategorized); a given id must exist
  const categoryId =
    body.categoryId === undefined || body.categoryId === null
      ? null
      : Number(body.categoryId);
  if (categoryId !== null && !Number.isInteger(categoryId)) {
    return NextResponse.json({ error: "无效 categoryId" }, { status: 400 });
  }
  if (categoryId !== null) {
    const [cat] = await db
      .select({ id: web_categories.id })
      .from(web_categories)
      .where(eq(web_categories.id, categoryId))
      .limit(1);
    if (!cat) {
      return NextResponse.json({ error: "分类不存在" }, { status: 404 });
    }
  }

  const [created] = await db
    .insert(web_sites)
    .values({
      name,
      url,
      category_id: categoryId,
      search_template: template,
    })
    .returning();
  return NextResponse.json({ site: toSummary(created) }, { status: 201 });
}
