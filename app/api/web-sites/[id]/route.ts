import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { web_categories, web_sites } from "@/lib/db/schema";
import { pruneIconFile, validateSearchTemplate } from "@/lib/webRepo";

// Web repo site update / delete
// On delete, the icon file is pruned by ref-count; sites sharing the same icon are unaffected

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
    url?: string;
    categoryId?: number | null;
    searchTemplate?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }

  const [existing] = await db
    .select()
    .from(web_sites)
    .where(eq(web_sites.id, id))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "站点不存在" }, { status: 404 });
  }

  const updates: Partial<typeof web_sites.$inferInsert> = {};

  if (body.name !== undefined) {
    const name = body.name.trim();
    if (!name) {
      return NextResponse.json({ error: "name 不能为空" }, { status: 400 });
    }
    updates.name = name;
  }
  if (body.url !== undefined) {
    const url = body.url.trim();
    if (!url) {
      return NextResponse.json({ error: "url 不能为空" }, { status: 400 });
    }
    updates.url = url;
  }
  if (body.searchTemplate !== undefined) {
    const template = (body.searchTemplate ?? "").trim() || null;
    const templateError = validateSearchTemplate(template);
    if (templateError) {
      return NextResponse.json({ error: templateError }, { status: 422 });
    }
    updates.search_template = template;
  }
  if (body.categoryId !== undefined) {
    // null = move to uncategorized
    const categoryId =
      body.categoryId === null ? null : Number(body.categoryId);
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
    updates.category_id = categoryId;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "没有可更新的字段" }, { status: 400 });
  }

  const [updated] = await db
    .update(web_sites)
    .set(updates)
    .where(eq(web_sites.id, id))
    .returning();
  return NextResponse.json({ site: toSummary(updated) });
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
  const [existing] = await db
    .select({ icon_hash: web_sites.icon_hash })
    .from(web_sites)
    .where(eq(web_sites.id, id))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "站点不存在" }, { status: 404 });
  }
  await db.delete(web_sites).where(eq(web_sites.id, id));
  // Row deleted; ref-count prune by old hash (file removed only at count=0)
  await pruneIconFile(existing.icon_hash);
  return NextResponse.json({ ok: true });
}
