import crypto from "node:crypto";

/** Content hash (SHA-256), shared by dedup and archive naming */
export function sha256Hex(buf: Buffer | Uint8Array): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}
