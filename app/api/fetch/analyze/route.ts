import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ingest_jobs } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { analyzeHtml, domainOf, fetchPage, FetchError } from "@/lib/fetcher";

// Page analysis: submit a URL, parse og data and image candidates for selection
export async function POST(req: Request) {
  let body: { url?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const url = (body.url ?? "").trim();
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return NextResponse.json({ error: "URL 格式无效" }, { status: 400 });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return NextResponse.json({ error: "仅支持 http(s) 链接" }, { status: 400 });
  }

  const [job] = await db
    .insert(ingest_jobs)
    .values({ kind: "fetch_analyze", status: "running", payload: JSON.stringify({ url }) })
    .returning({ id: ingest_jobs.id });

  try {
    const html = await fetchPage(url);
    const analysis = analyzeHtml(html, url);
    await db
      .update(ingest_jobs)
      .set({
        status: "success",
        payload: JSON.stringify({
          url,
          candidates: analysis.candidates.length,
          title: analysis.title,
        }),
      })
      .where(eq(ingest_jobs.id, job.id));

    if (analysis.candidates.length === 0) {
      // No usable images on the page: return an explicit error
      return NextResponse.json(
        { error: "该页面未发现可保存的图片", jobId: job.id },
        { status: 422 }
      );
    }

    return NextResponse.json({
      jobId: job.id,
      domain: domainOf(url),
      title: analysis.title,
      description: analysis.description,
      candidates: analysis.candidates,
    });
  } catch (err) {
    const error =
      err instanceof FetchError
        ? err.message
        : `页面解析失败：${err instanceof Error ? err.message : String(err)}`;
    await db
      .update(ingest_jobs)
      .set({ status: "failed", error, payload: JSON.stringify({ url }) })
      .where(eq(ingest_jobs.id, job.id));
    return NextResponse.json({ error, jobId: job.id }, { status: 422 });
  }
}
