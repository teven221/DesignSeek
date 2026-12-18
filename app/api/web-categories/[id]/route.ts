import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { web_categories } from "@/lib/db/schema";

// 网页仓库分类重命名 / 删除（task 2.1）
// 删除分类时站点经外键 SET NULL 自动转入「未分类」，站点本身保留（spec）

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: idStr } = await params;
  const id = Number(idStr);
  let body: { name?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const name = (body.name ?? "").trim();
  if (!Number.isInteger(id) || !name) {
    return NextResponse.json({ error: "缺少 id 或 name" }, { status: 400 });
  }
  const [dup] = await db
    .select({ id: web_categories.id })
    .from(web_categories)
    .where(eq(web_categories.name, name))
    .limit(1);
  if (dup && dup.id !== id) {
    return NextResponse.json({ error: "同名分类已存在" }, { status: 409 });
  }
  await db.update(web_categories).set({ name }).where(eq(web_categories.id, id));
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
  await db.delete(web_categories).where(eq(web_categories.id, id));
  return NextResponse.json({ ok: true });
}
