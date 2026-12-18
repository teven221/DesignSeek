import fs from "node:fs/promises";
import { absPath } from "@/lib/storage";

const EXT_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
};

// 静态文件服务：data 目录下的原图与缩略图（无静态目录能力，走 API 流出）
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: parts } = await params;
  const rel = parts.map(decodeURIComponent).join("/");
  const abs = absPath(rel);

  // 路径穿越防护：解析后必须仍在 DATA_DIR 内
  const normalized = abs.replace(/\\/g, "/").replace(/\/+/g, "/");
  if (normalized.includes("/../")) {
    return new Response("Bad request", { status: 400 });
  }

  try {
    const buf = await fs.readFile(abs);
    const ext = abs.slice(abs.lastIndexOf(".")).toLowerCase();
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": EXT_MIME[ext] ?? "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
