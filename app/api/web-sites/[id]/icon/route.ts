import fs from "node:fs/promises";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { web_sites } from "@/lib/db/schema";
import { ALLOWED_MIME } from "@/lib/ingest";
import {
  MAX_ICON_SIZE,
  processIcon,
  pruneIconFile,
} from "@/lib/webRepo";
import { absPath, iconFile } from "@/lib/storage";

// 站点 icon 上传替换 / 移除（task 2.3 / design D2-D3）
// 统一缩放 128×128 webp；多站点共享同一内容哈希文件，替换时旧文件按引用计数清理

async function loadSite(id: number) {
  const [site] = await db
    .select()
    .from(web_sites)
    .where(eq(web_sites.id, id))
    .limit(1);
  return site ?? null;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "无效 id" }, { status: 400 });
  }
  const site = await loadSite(id);
  if (!site) {
    return NextResponse.json({ error: "站点不存在" }, { status: 404 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "请求体必须是 multipart/form-data" },
      { status: 400 }
    );
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "未收到 icon 文件" }, { status: 400 });
  }
  const mime = (file.type || "").toLowerCase().split(";")[0];
  if (!ALLOWED_MIME.has(mime)) {
    return NextResponse.json(
      { error: `不支持的格式：${mime || "未知"}` },
      { status: 422 }
    );
  }
  if (file.size > MAX_ICON_SIZE) {
    return NextResponse.json(
      { error: "icon 超过大小上限 5MB" },
      { status: 422 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let processed;
  try {
    processed = await processIcon(buffer);
  } catch {
    return NextResponse.json({ error: "图片解码失败" }, { status: 422 });
  }

  // 内容哈希命名：同图多站点直接复用同一文件（D3）
  const rel = iconFile(processed.hash);
  try {
    await fs.access(absPath(rel));
  } catch {
    await fs.mkdir(absPath("icons"), { recursive: true });
    await fs.writeFile(absPath(rel), processed.buffer);
  }

  const oldHash = site.icon_hash;
  await db
    .update(web_sites)
    .set({ icon_path: rel, icon_hash: processed.hash })
    .where(eq(web_sites.id, id));
  // 旧 icon 引用计数清理（新文件已挂到本站点，count 按旧哈希算）
  if (oldHash && oldHash !== processed.hash) {
    await pruneIconFile(oldHash);
  }

  return NextResponse.json({
    ok: true,
    iconUrl: `/api/files/${rel}`,
  });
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
  const site = await loadSite(id);
  if (!site) {
    return NextResponse.json({ error: "站点不存在" }, { status: 404 });
  }
  if (!site.icon_hash) {
    return NextResponse.json({ ok: true });
  }
  const oldHash = site.icon_hash;
  await db
    .update(web_sites)
    .set({ icon_path: null, icon_hash: null })
    .where(eq(web_sites.id, id));
  await pruneIconFile(oldHash);
  return NextResponse.json({ ok: true });
}
