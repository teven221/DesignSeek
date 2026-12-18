import path from "node:path";
import fs from "node:fs";

// Data directory: ./data in the project by default, overridable via the DATA_DIR env var
export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(process.cwd(), "data");

export const DB_PATH = path.join(DATA_DIR, "db.sqlite");
export const IMAGES_DIR = path.join(DATA_DIR, "images");
export const THUMBS_DIR = path.join(DATA_DIR, "thumbs");
export const ICONS_DIR = path.join(DATA_DIR, "icons");

/** Ensure directories exist before startup/ingest */
export function ensureDataDirs() {
  for (const dir of [DATA_DIR, IMAGES_DIR, THUMBS_DIR, ICONS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/** Original file path: images/{yyyy}/{mm}/{contenthash}.{ext} */
export function originalPath(hash: string, ext: string, at: Date): string {
  const yyyy = String(at.getUTCFullYear());
  const mm = String(at.getUTCMonth() + 1).padStart(2, "0");
  // Store as posix-style relative paths for cross-platform stability
  return path
    .join("images", yyyy, mm, `${hash}.${ext}`)
    .split(path.sep)
    .join("/");
}

/** Thumbnail path: thumbs/{contenthash}.webp (svg extension when falling back) */
export function thumbFile(hash: string, ext: "webp" | "svg" = "webp"): string {
  return path.join("thumbs", `${hash}.${ext}`).split(path.sep).join("/");
}

/** Site icon path: icons/{contenthash}.webp (normalized to 128px webp) */
export function iconFile(hash: string): string {
  return path.join("icons", `${hash}.webp`).split(path.sep).join("/");
}

/** Relative path -> absolute path on disk */
export function absPath(rel: string): string {
  return path.join(DATA_DIR, rel);
}
