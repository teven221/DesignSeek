import fs from "node:fs/promises";
import sharp from "sharp";
import { count, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { web_sites } from "@/lib/db/schema";
import { absPath, iconFile } from "./storage";
import { sha256Hex } from "./hash";

// 网页仓库工具（add-web-repo-aggregate-search task 1.3）：
// 搜索模板校验、icon 缩放处理、icon 文件引用计数清理

/** 站点 icon 统一 128×128（design D2），上限 5MB（spec：超限拒绝） */
export const ICON_SIZE = 128;
export const MAX_ICON_SIZE = 5 * 1024 * 1024;

/**
 * 搜索模板校验（task 1.3 / spec：非空必含 {query}，空值合法即书签站点）。
 * 返回错误文案；null = 合法。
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
  /** 128×128 webp 编码结果 */
  buffer: Buffer;
  /** 内容哈希（对处理后的 webp 计算），文件命名与引用计数共用 */
  hash: string;
}

/**
 * icon 处理（task 1.3 / design D2）：任意支持格式 → 128×128 cover webp。
 * 解码失败抛错，由调用方转 400（站点本体数据不受影响）。
 */
export async function processIcon(input: Buffer): Promise<ProcessedIcon> {
  const buffer = await sharp(input)
    .resize(ICON_SIZE, ICON_SIZE, { fit: "cover" })
    .webp({ quality: 80 })
    .toBuffer();
  return { buffer, hash: sha256Hex(buffer) };
}

/**
 * icon 文件引用计数清理（task 1.3 / design D3）：
 * 该哈希已无任何站点引用时删除磁盘文件；仍有引用或多站点共享时保留。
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
    // 文件已不存在即目标状态，忽略
  }
}
