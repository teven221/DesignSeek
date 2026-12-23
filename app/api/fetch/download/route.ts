import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { ingest_jobs } from "@/lib/db/schema";
import { domainOf, downloadImage } from "@/lib/fetcher";
import { ingestBuffer } from "@/lib/ingest";
import { enqueue } from "@/lib/queue";

// Batch download: selected candidate images enter an in-process queue, one job each
export async function POST(req: Request) {
  let body: {
    pageUrl?: string;
    urls?: string[];
    title?: string;
    description?: string;
    force?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }

  const pageUrl = (body.pageUrl ?? "").trim();
  const urls = (body.urls ?? []).filter(
    (u) => typeof u === "string" && /^https?:\/\//.test(u)
  );
  if (urls.length === 0) {
    return NextResponse.json({ error: "缺少 urls" }, { status: 400 });
  }

  // Drag-and-drop capture: with no source page, record the image URL itself as the source
  const effectivePageUrl = pageUrl || urls[0];
  const domain = domainOf(effectivePageUrl);
  const created: number[] = [];

  for (const url of urls) {
    const itemDomain = pageUrl ? domain : domainOf(url);
    const [job] = await db
      .insert(ingest_jobs)
      .values({
        kind: "fetch_download",
        status: "pending",
        payload: JSON.stringify({ url, pageUrl: pageUrl || url, domain: itemDomain }),
      })
      .returning({ id: ingest_jobs.id });
    created.push(job.id);

    // Runs in the queue: a single failure marks only its own job
    enqueue(async () => {
      try {
        // Referer only helps when it is the real page; dragging supplies none, so
        // downloadImage falls back to the site root itself
        const referer = pageUrl && pageUrl !== url ? pageUrl : "";
        const { buffer, mime } = await downloadImage(url, referer);
        const result = await ingestBuffer({
          buffer,
          mime,
          force: body.force,
          source: itemDomain,
          sourceUrl: url,
          title: body.title || undefined,
          description: body.description || undefined,
          kind: "fetch_download",
        });
        if (result.status === "saved") {
          await db
            .update(ingest_jobs)
            .set({ status: "success", item_id: result.itemId })
            .where(eq(ingest_jobs.id, job.id));
        } else if (result.status === "duplicate") {
          await db
            .update(ingest_jobs)
            .set({
              status: "success",
              payload: JSON.stringify({
                url,
                result: "duplicate",
                existingItemId: result.existingItemId,
              }),
            })
            .where(eq(ingest_jobs.id, job.id));
        } else {
          await db
            .update(ingest_jobs)
            .set({ status: "failed", error: result.error })
            .where(eq(ingest_jobs.id, job.id));
        }
      } catch (err) {
        await db
          .update(ingest_jobs)
          .set({
            status: "failed",
            error: err instanceof Error ? err.message : String(err),
          })
          .where(eq(ingest_jobs.id, job.id));
      }
    });
  }

  return NextResponse.json({ jobIds: created });
}
