import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { items, item_regions } from "@/lib/db/schema";

// Region annotation CRUD:
// GET list / POST create / PATCH rename / DELETE (?regionId=)
// Coords are normalized (0-1) relative to the original image, clamped to bounds; w/h must be > 0

function idFrom(params: Promise<{ id: string }>) {
  return params.then(({ id }) => Number(id));
}

/** Parse coord: null for non-numeric (mapped to 400), clamped to [0,1] */
function clampCoord(v: unknown): number | null {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(1, Math.max(0, n));
}

async function itemExists(id: number) {
  const [row] = await db
    .select({ id: items.id })
    .from(items)
    .where(eq(items.id, id))
    .limit(1);
  return Boolean(row);
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const id = await idFrom(params);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "无效 id" }, { status: 400 });
  }
  const rows = await db
    .select({
      id: item_regions.id,
      label: item_regions.label,
      x: item_regions.x,
      y: item_regions.y,
      w: item_regions.w,
      h: item_regions.h,
    })
    .from(item_regions)
    .where(eq(item_regions.item_id, id))
    .orderBy(asc(item_regions.id));
  return NextResponse.json({ regions: rows });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const id = await idFrom(params);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "无效 id" }, { status: 400 });
  }
  let body: { label?: string; x?: number; y?: number; w?: number; h?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const label = (body.label ?? "").trim();
  if (!label) {
    return NextResponse.json({ error: "区域名称不能为空" }, { status: 400 });
  }
  const x = clampCoord(body.x);
  const y = clampCoord(body.y);
  const w = Number(body.w);
  const h = Number(body.h);
  if (x === null || y === null || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return NextResponse.json({ error: "区域坐标无效" }, { status: 400 });
  }
  if (!(await itemExists(id))) {
    return NextResponse.json({ error: "条目不存在" }, { status: 404 });
  }
  // Clamp w/h to stay within the image bounds
  const cw = Math.min(w, 1 - x);
  const ch = Math.min(h, 1 - y);
  const [row] = await db
    .insert(item_regions)
    .values({ item_id: id, label, x, y, w: cw, h: ch })
    .returning({
      id: item_regions.id,
      label: item_regions.label,
      x: item_regions.x,
      y: item_regions.y,
      w: item_regions.w,
      h: item_regions.h,
    });
  return NextResponse.json({ region: row }, { status: 201 });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const id = await idFrom(params);
  let body: { regionId?: number; label?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const regionId = Number(body.regionId);
  const label = (body.label ?? "").trim();
  if (!Number.isInteger(id) || !Number.isInteger(regionId)) {
    return NextResponse.json({ error: "无效 id" }, { status: 400 });
  }
  if (!label) {
    return NextResponse.json({ error: "区域名称不能为空" }, { status: 400 });
  }
  const updated = await db
    .update(item_regions)
    .set({ label })
    .where(eq(item_regions.id, regionId))
    .returning({ id: item_regions.id });
  if (updated.length === 0) {
    return NextResponse.json({ error: "区域不存在" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const id = await idFrom(params);
  const regionId = Number(new URL(req.url).searchParams.get("regionId"));
  if (!Number.isInteger(id) || !Number.isInteger(regionId)) {
    return NextResponse.json({ error: "缺少 id 或 regionId" }, { status: 400 });
  }
  await db
    .delete(item_regions)
    .where(eq(item_regions.id, regionId));
  return NextResponse.json({ ok: true });
}
