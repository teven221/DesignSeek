import { NextResponse } from "next/server";
import { desc, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { ingest_jobs } from "@/lib/db/schema";

// 任务状态查询（spec 2.5：进行中/成功/失败逐项可见）
export async function GET(req: Request) {
  const idsParam = new URL(req.url).searchParams.get("ids");
  if (!idsParam) {
    const rows = await db
      .select()
      .from(ingest_jobs)
      .orderBy(desc(ingest_jobs.id))
      .limit(50);
    return NextResponse.json({ jobs: rows });
  }
  const ids = idsParam
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) return NextResponse.json({ jobs: [] });
  const rows = await db
    .select()
    .from(ingest_jobs)
    .where(inArray(ingest_jobs.id, ids));
  return NextResponse.json({ jobs: rows });
}
