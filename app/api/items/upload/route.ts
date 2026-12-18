import { NextResponse } from "next/server";
import { ALLOWED_MIME, ingestBuffer, MAX_FILE_SIZE } from "@/lib/ingest";

// Image upload: multipart files[], ingested one by one with per-file results
export async function POST(req: Request) {
  const force = new URL(req.url).searchParams.get("force") === "1";

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "请求体必须是 multipart/form-data" }, { status: 400 });
  }

  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length === 0) {
    return NextResponse.json({ error: "未收到任何文件" }, { status: 400 });
  }

  const results = [];
  for (const file of files) {
    const mime = (file.type || "").toLowerCase();
    if (!ALLOWED_MIME.has(mime.split(";")[0])) {
      results.push({ filename: file.name, status: "failed", error: `不支持的格式：${mime || "未知"}` });
      continue;
    }
    if (file.size > MAX_FILE_SIZE) {
      results.push({ filename: file.name, status: "failed", error: "超过大小上限 50MB" });
      continue;
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    // Default title for local uploads = filename without extension
    const title = file.name.replace(/\.[^.]+$/, "");
    const result = await ingestBuffer({
      buffer,
      mime,
      force,
      source: "本地上传",
      title,
      kind: "upload",
    });
    results.push({ filename: file.name, ...result });
  }

  return NextResponse.json({ results });
}
