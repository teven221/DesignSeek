import { describe, it, expect } from "vitest";
import sharp from "sharp";
import {
  validateSearchTemplate,
  processIcon,
  ICON_SIZE,
  MAX_ICON_SIZE,
} from "./webRepo";

// Template validation and icon processing (pure function layer)
// Ref-count cleanup needs a real DB and filesystem and is covered by integration checks

describe("validateSearchTemplate", () => {
  it("含 {query} 占位符合法", () => {
    expect(validateSearchTemplate("https://x.com/search?q={query}")).toBeNull();
  });

  it("缺失占位符报错并说明要求", () => {
    const err = validateSearchTemplate("https://x.com/search?q=abc");
    expect(err).not.toBeNull();
    expect(err).toContain("{query}");
  });

  it("空值合法（书签站点）", () => {
    expect(validateSearchTemplate(null)).toBeNull();
    expect(validateSearchTemplate("")).toBeNull();
    expect(validateSearchTemplate(undefined)).toBeNull();
    expect(validateSearchTemplate("   ")).toBeNull();
  });

  it("占位符可出现在任意位置且可多处出现", () => {
    expect(validateSearchTemplate("{query}")).toBeNull();
    expect(
      validateSearchTemplate("https://x.com/{query}/s?q={query}")
    ).toBeNull();
  });
});

describe("processIcon", () => {
  async function makeSample(
    format: "png" | "jpeg" | "webp" | "gif" | "avif",
    size = { width: 640, height: 480 }
  ) {
    return sharp({
      create: {
        width: size.width,
        height: size.height,
        channels: 3,
        background: { r: 90, g: 60, b: 200 },
      },
    })
      [format]()
      .toBuffer();
  }

  // Solid-color samples: different colors mean different content (same-color crops are identical, so they cannot prove hash differences)
  function makeColored(r: number, g: number, b: number) {
    return sharp({
      create: { width: 640, height: 480, channels: 3, background: { r, g, b } },
    })
      .png()
      .toBuffer();
  }

  for (const fmt of ["png", "jpeg", "webp", "gif", "avif"] as const) {
    it(`处理 ${fmt}：输出 128×128 webp`, async () => {
      const out = await processIcon(await makeSample(fmt));
      const meta = await sharp(out.buffer).metadata();
      expect(meta.format).toBe("webp");
      expect(meta.width).toBe(ICON_SIZE);
      expect(meta.height).toBe(ICON_SIZE);
    });
  }

  it("非方形输入 cover 裁剪后仍为正方形", async () => {
    const out = await processIcon(await makeSample("png", { width: 900, height: 300 }));
    const meta = await sharp(out.buffer).metadata();
    expect(meta.width).toBe(ICON_SIZE);
    expect(meta.height).toBe(ICON_SIZE);
  });

  it("同一输入哈希稳定（内容寻址复用的前提）", async () => {
    const buf = await makeSample("png");
    const a = await processIcon(buf);
    const b = await processIcon(buf);
    expect(a.hash).toBe(b.hash);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("不同输入哈希不同", async () => {
    const a = await processIcon(await makeColored(90, 60, 200));
    const b = await processIcon(await makeColored(230, 200, 40));
    expect(a.hash).not.toBe(b.hash);
  });

  it("畸形输入抛错（由 API 转 400）", async () => {
    await expect(processIcon(Buffer.from("not-an-image"))).rejects.toThrow();
  });

  it("常量与 spec 一致：上限 5MB", () => {
    expect(MAX_ICON_SIZE).toBe(5 * 1024 * 1024);
  });
});
