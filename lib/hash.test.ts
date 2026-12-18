import { describe, it, expect } from "vitest";
import { sha256Hex } from "./hash";
import { originalPath, thumbFile } from "./storage";

// Hash determinism + storage layout

describe("sha256Hex", () => {
  it("同内容哈希一致，异内容哈希不同", () => {
    const a = Buffer.from("desginseek");
    const b = Buffer.from("desginseek");
    const c = Buffer.from("desgin-seek");
    expect(sha256Hex(a)).toBe(sha256Hex(b));
    expect(sha256Hex(a)).not.toBe(sha256Hex(c));
    expect(sha256Hex(a)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("存储路径（design D7）", () => {
  const at = new Date(Date.UTC(2026, 11, 14));

  it("原图路径 = images/{yyyy}/{mm}/{hash}.{ext}", () => {
    const p = originalPath("abc123", "png", at);
    expect(p).toBe("images/2026/12/abc123.png");
  });

  it("月份补零", () => {
    const p = originalPath("abc123", "webp", new Date(Date.UTC(2026, 2, 1)));
    expect(p).toBe("images/2026/03/abc123.webp");
  });

  it("缩略图路径 = thumbs/{hash}.webp（svg 回退带扩展名）", () => {
    expect(thumbFile("abc123")).toBe("thumbs/abc123.webp");
    expect(thumbFile("abc123", "svg")).toBe("thumbs/abc123.svg");
  });
});
