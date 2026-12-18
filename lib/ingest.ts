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

export const MAX_FILE_SIZE = 50 * 1024 * 1024; // spec：单文件 50MB 上限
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
  /** 命中重复时是否仍保存（spec 2.6：默认跳过，可强制） */
  force?: boolean;
  /** 来源：域名或「本地上传」 */
  source: string;
  sourceUrl?: string | null;
  /** 标题缺省：URL 抓取用 og:title，本地上传用文件名去扩展名 */
  title?: string;
  description?: string;
  /** 下载类任务走队列，需要预先登记 job 时传 id */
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
 * 单条素材入库（task 2.3–2.6 共用核心）：
 * 校验 → 哈希查重 → 图像处理 → 落盘 → 建条目 → 记录任务状态。
 * 单条失败返回 failed，绝不抛出——批量互不影响（spec 2.5）。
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
    // 格式与大小校验（spec：非法格式与超限文件被拒）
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

    // 去重（spec 2.6：内容哈希命中默认跳过，可强制保存）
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

/** 删除条目（task 3.5）：磁盘文件仅在无其他条目共享同一内容哈希时清除 */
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

    // 孤儿标签清理：条目删除后无人引用的标签从面板消失（spec 4.4）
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
