import crypto from "node:crypto";

/** 内容哈希（SHA-256），去重与归档命名共用（design D8） */
export function sha256Hex(buf: Buffer | Uint8Array): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}
