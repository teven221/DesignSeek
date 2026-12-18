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

// Static file serving: originals and thumbnails under the data dir (served via API, no static dir support)
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: parts } = await params;
  const rel = parts.map(decodeURIComponent).join("/");
  const abs = absPath(rel);

  // Path traversal guard: resolved path must stay inside DATA_DIR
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
