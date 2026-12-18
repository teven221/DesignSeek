import path from "node:path";
import fs from "node:fs";

// 数据目录：默认项目内 ./data，可用环境变量 DATA_DIR 覆盖（design D7）
export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(process.cwd(), "data");

export const DB_PATH = path.join(DATA_DIR, "db.sqlite");
export const IMAGES_DIR = path.join(DATA_DIR, "images");
export const THUMBS_DIR = path.join(DATA_DIR, "thumbs");
export const ICONS_DIR = path.join(DATA_DIR, "icons");

/** 启动/入库前确保目录存在（task 1.3） */
export function ensureDataDirs() {
  for (const dir of [DATA_DIR, IMAGES_DIR, THUMBS_DIR, ICONS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/** 原图归档路径：images/{yyyy}/{mm}/{contenthash}.{ext}（design D7） */
export function originalPath(hash: string, ext: string, at: Date): string {
  const yyyy = String(at.getUTCFullYear());
  const mm = String(at.getUTCMonth() + 1).padStart(2, "0");
  // 统一以 posix 风格相对路径入库，跨平台稳定
  return path
    .join("images", yyyy, mm, `${hash}.${ext}`)
    .split(path.sep)
    .join("/");
}

/** 缩略图路径：thumbs/{contenthash}.webp（SVG 回退时带原扩展名） */
export function thumbFile(hash: string, ext: "webp" | "svg" = "webp"): string {
  return path.join("thumbs", `${hash}.${ext}`).split(path.sep).join("/");
}

/** 站点 icon 路径：icons/{contenthash}.webp（add-web-repo D2，统一缩放 128px webp） */
export function iconFile(hash: string): string {
  return path.join("icons", `${hash}.webp`).split(path.sep).join("/");
}

/** 相对路径 → 磁盘绝对路径 */
export function absPath(rel: string): string {
  return path.join(DATA_DIR, rel);
}
