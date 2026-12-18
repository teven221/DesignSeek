import sharp from "sharp";
import { rgbToOklch, type Oklch } from "./color";

export interface ProcessedImage {
  width: number | null;
  height: number | null;
  /** 主色 oklch；提取失败为 null（SVG 栅格化失败等），入库不中断 */
  oklch: Oklch | null;
  thumbBuffer: Buffer;
  /** 缩略图扩展名：常规 webp；SVG 栅格化失败时回退 svg 原样 */
  thumbExt: "webp" | "svg";
}

const THUMB_WIDTH = 400;

/**
 * 主色提取（透明像素修正）：缩采样到 64×64 逐像素统计，跳过透明像素（alpha<128），
 * 取像素数最多的色桶平均色——「面积主导色」，与详情面板 ColorDistribution 同口径。
 * 原 sharp stats().dominant 会把透明背景当黑色统计，iconfont 等透明 PNG 的主色被存成极暗色（c≈0），
 * 导致颜色大类筛选失真，故弃用。
 */
async function extractDominant(input: Buffer): Promise<Oklch | null> {
  const SIZE = 64;
  const { data, info } = await sharp(input)
    .rotate()
    .resize(SIZE, SIZE, { fit: "inside" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const ch = info.channels;
  if (ch < 3) return null;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  let total = 0;
  for (let i = 0; i + ch <= data.length; i += ch) {
    if (data[i + 3] < 128) continue; // 透明像素不参与统计
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n += 1;
    e.r += r;
    e.g += g;
    e.b += b;
    buckets.set(key, e);
    total += 1;
  }
  if (total === 0) return null; // 全透明图
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const e of buckets.values()) {
    if (!best || e.n > best.n) best = e;
  }
  if (!best) return null;
  return rgbToOklch(
    Math.round(best.r / best.n),
    Math.round(best.g / best.n),
    Math.round(best.b / best.n)
  );
}

/**
 * 图像处理（task 2.1）：缩略图（webp 400px）、宽高、主色（面积主导色 → oklch）。
 * 任何一步失败都不得让入库整体失败——按 spec 降级（主色留空）。
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  let width: number | null = null;
  let height: number | null = null;
  let oklch: Oklch | null = null;
  let thumbBuffer: Buffer;
  let thumbExt: "webp" | "svg" = "webp";

  try {
    const meta = await sharp(input).metadata();
    width = meta.width ?? null;
    height = meta.height ?? null;
  } catch {
    // 元数据读不出，交给后面兜底
  }

  // 缩略图；SVG 栅格化失败时回退原文件作为缩略图（浏览器可直接渲染 SVG）
  try {
    thumbBuffer = await sharp(input)
      .rotate()
      .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    thumbBuffer = input;
    thumbExt = "svg";
  }

  // 主色：面积主导色提取（透明像素修正）；失败留空
  try {
    oklch = await extractDominant(input);
  } catch {
    oklch = null;
  }

  return { width, height, oklch, thumbBuffer, thumbExt };
}
