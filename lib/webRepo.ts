import fs from "node:fs/promises";
import sharp from "sharp";
import { count, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { web_sites } from "@/lib/db/schema";
import { absPath, iconFile } from "./storage";
import { sha256Hex } from "./hash";

// Web repo utilities:
// search template validation, icon processing, and ref-counted icon file cleanup

/** Site icons normalized to 128x128, max 5MB (larger uploads rejected) */
export const ICON_SIZE = 128;
export const MAX_ICON_SIZE = 5 * 1024 * 1024;

/**
 * Validate search template: non-empty must contain {query}; empty means a bookmark-only site.
 * Returns an error message, or null when valid.
 */
export function validateSearchTemplate(
  template: string | null | undefined
): string | null {
  const t = (template ?? "").trim();
  if (!t) return null;
  if (!t.includes("{query}")) return "搜索模板必须包含 {query} 占位符";
  return null;
}

export interface ProcessedIcon {
  /** 128x128 webp encoded result */
  buffer: Buffer;
  /** Content hash of the processed webp, shared by file naming and ref-counting */
  hash: string;
}

/**
 * Icon processing: any supported format -> 128x128 cover webp.
 * Throws on decode failure; callers map it to 400 (site data unaffected).
 */
export async function processIcon(input: Buffer): Promise<ProcessedIcon> {
  const buffer = await sharp(input)
    .resize(ICON_SIZE, ICON_SIZE, { fit: "cover" })
    .webp({ quality: 80 })
    .toBuffer();
  return { buffer, hash: sha256Hex(buffer) };
}

/**
 * Ref-counted icon file cleanup:
 * deletes the file when no site references the hash; keeps it while shared.
 */
export async function pruneIconFile(hash: string | null | undefined) {
  if (!hash) return;
  const [row] = await db
    .select({ n: count() })
    .from(web_sites)
    .where(eq(web_sites.icon_hash, hash));
  if (!row || row.n > 0) return;
  try {
    await fs.unlink(absPath(iconFile(hash)));
  } catch {
    // File already gone is the desired state; ignore
  }
}
