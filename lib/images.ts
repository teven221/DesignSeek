import sharp from "sharp";
import { rgbToOklch, type Oklch } from "./color";

export interface ProcessedImage {
  width: number | null;
  height: number | null;
  /** Dominant color oklch; null on extraction failure (e.g. SVG rasterization), ingest continues */
  oklch: Oklch | null;
  thumbBuffer: Buffer;
  /** Thumbnail extension: webp normally; falls back to svg as-is on rasterization failure */
  thumbExt: "webp" | "svg";
}

const THUMB_WIDTH = 400;

/**
 * Dominant color extraction (transparent-pixel corrected): downsample to 64x64, skip transparent pixels (alpha<128),
 * take the average color of the largest bucket - the area-dominant color, matching ColorDistribution in the detail panel.
 * sharp stats().dominant counts transparent backgrounds as black, storing near-black (c≈0) for transparent PNGs like iconfonts
 * and skewing color-family filtering, so it is not used.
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
    if (data[i + 3] < 128) continue; // skip transparent pixels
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
  if (total === 0) return null; // fully transparent image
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
 * Image processing: thumbnail (webp 400px), dimensions, dominant color (area-dominant -> oklch).
 * No single step may fail the whole ingest - degrade gracefully (color left null).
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
    // Metadata unreadable; later steps handle it
  }

  // Thumbnail; fall back to the original file when SVG rasterization fails (browsers render SVG directly)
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

  // Dominant color: area-dominant extraction (transparent-corrected); left null on failure
  try {
    oklch = await extractDominant(input);
  } catch {
    oklch = null;
  }

  return { width, height, oklch, thumbBuffer, thumbExt };
}
