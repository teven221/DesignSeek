import fs from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { db } from "./db";
import { ingest_jobs, items } from "./db/schema";
import { processImage } from "./images";
import { sha256Hex } from "./hash";
import {
  absPath,
  ensureDataDirs,
  originalPath,
  thumbFile,
} from "./storage";

export const MAX_FILE_SIZE = 50 * 1024 * 1024; // single-file limit 50MB
export const ALLOWED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/svg+xml",
]);

export type IngestResult =
  | { status: "saved"; itemId: number }
  | { status: "duplicate"; existingItemId: number }
  | { status: "failed"; error: string };

export interface IngestInput {
  buffer: Buffer;
  mime: string;
  /** Whether to save anyway on a duplicate hit (default skip, force to override) */
  force?: boolean;
  /** Source: a domain or the local-upload marker */
  source: string;
  sourceUrl?: string | null;
  /** Default title: og:title for URL fetches, filename without extension for local uploads */
  title?: string;
  description?: string;
  /** Pre-registered job id when the download flow enqueues first */
  jobId?: number;
  kind: "upload" | "fetch_download";
}

const EXT_FOR_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/svg+xml": "svg",
};

export function extForMime(mime: string): string | null {
  return EXT_FOR_MIME[mime.toLowerCase().split(";")[0].trim()] ?? null;
}

/**
 * Ingest a single asset (shared core for upload and download flows):
 * validate -> hash dedup -> image processing -> write files -> insert item -> record job status.
 * A single failure returns failed and never throws, so batch items are unaffected.
 */
export async function ingestBuffer(input: IngestInput): Promise<IngestResult> {
  ensureDataDirs();

  const [job] = await db
    .insert(ingest_jobs)
    .values({
      kind: input.kind,
      status: "running",
      payload: JSON.stringify({
        source: input.source,
        sourceUrl: input.sourceUrl ?? null,
        title: input.title ?? null,
      }),
    })
    .returning({ id: ingest_jobs.id });

  const payloadObj: Record<string, unknown> = {
    source: input.source,
    sourceUrl: input.sourceUrl ?? null,
    title: input.title ?? null,
  };
  const finish = async (
    status: "success" | "failed",
    extra: Record<string, unknown> = {},
    itemId?: number
  ) => {
    Object.assign(payloadObj, extra);
    await db
      .update(ingest_jobs)
      .set({
        status,
        error: status === "failed" ? String(extra.error ?? "未知错误") : null,
        item_id: itemId ?? null,
        payload: JSON.stringify(payloadObj),
      })
      .where(eq(ingest_jobs.id, job.id));
  };

  try {
    // Format and size validation: invalid formats and oversized files are rejected
    if (!ALLOWED_MIME.has(input.mime.split(";")[0].trim().toLowerCase())) {
      const error = `不支持的格式：${input.mime}`;
      await finish("failed", { error });
      return { status: "failed", error };
    }
    if (input.buffer.length > MAX_FILE_SIZE) {
      const error = `超过大小上限 50MB`;
      await finish("failed", { error });
      return { status: "failed", error };
    }

    // Dedup: a content-hash hit skips by default, force saves anyway
    const hash = sha256Hex(input.buffer);
    if (!input.force) {
      const [existing] = await db
        .select({ id: items.id })
        .from(items)
        .where(eq(items.content_hash, hash))
        .limit(1);
      if (existing) {
        await finish("success", { result: "duplicate", existingItemId: existing.id });
        return { status: "duplicate", existingItemId: existing.id };
      }
    }

    const processed = await processImage(input.buffer);
    const ext = extForMime(input.mime) ?? "png";
    const at = new Date();
    const fileRel = originalPath(hash, ext, at);
    const thumbRel = thumbFile(hash, processed.thumbExt);

    await fs.mkdir(absPath(fileRel).slice(0, absPath(fileRel).lastIndexOf("/")), { recursive: true });
    await fs.writeFile(absPath(fileRel), input.buffer);
    await fs.writeFile(absPath(thumbRel), processed.thumbBuffer);

    const [row] = await db
      .insert(items)
      .values({
        title: input.title ?? "",
        description: input.description ?? "",
        source: input.source,
        source_url: input.sourceUrl ?? null,
        file_path: fileRel,
        thumb_path: thumbRel,
        content_hash: hash,
        mime: input.mime,
        file_size: input.buffer.length,
        width: processed.width,
        height: processed.height,
        oklch_l: processed.oklch?.l ?? null,
        oklch_c: processed.oklch?.c ?? null,
        oklch_h: processed.oklch?.h ?? null,
      })
      .returning({ id: items.id });

    await finish("success", { result: "saved", title: input.title ?? null }, row.id);
    return { status: "saved", itemId: row.id };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    await finish("failed", { error });
    return { status: "failed", error };
  }
}

/** Delete an item: disk files removed only when no other item shares the content hash */
export async function deleteItem(itemId: number): Promise<{ ok: boolean; error?: string }> {
  try {
    const [row] = await db
      .select({
        file_path: items.file_path,
        thumb_path: items.thumb_path,
        content_hash: items.content_hash,
      })
      .from(items)
      .where(eq(items.id, itemId));
    if (!row) return { ok: false, error: "条目不存在" };

    await db.delete(items).where(eq(items.id, itemId));

    // Orphan tag cleanup: tags with no remaining references disappear from the panel
    await db.run(sql`DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM item_tags)`);

    const [shared] = await db
      .select({ id: items.id })
      .from(items)
      .where(eq(items.content_hash, row.content_hash))
      .limit(1);

    if (!shared) {
      await fs.rm(absPath(row.file_path), { force: true });
      await fs.rm(absPath(row.thumb_path), { force: true });
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
