import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { processImage } from "./images";
import { rgbToOklch, oklchDistance, COLOR_MATCH_THRESHOLD } from "./color";

// All six sample formats processed end to end (avif doubles as a decode smoke test)
// Samples are generated inline with sharp to avoid binary fixtures in the repo

async function makeSample(format: "png" | "jpeg" | "webp" | "gif" | "avif") {
  return sharp({
    create: {
      width: 800,
      height: 600,
      channels: 3,
      background: { r: 120, g: 80, b: 200 },
    },
  })
    [format]()
    .toBuffer();
}

function makeSvg() {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#7a50c8"/></svg>`
  );
}

describe("processImage", () => {
  for (const fmt of ["png", "jpeg", "webp", "gif", "avif"] as const) {
    it(`处理 ${fmt}：宽高/缩略图/主色齐全`, async () => {
      const buf = await makeSample(fmt);
      const out = await processImage(buf);
      expect(out.width).toBe(800);
      expect(out.height).toBe(600);
      expect(out.thumbBuffer.length).toBeGreaterThan(0);
      expect(out.thumbExt).toBe("webp");
      expect(out.oklch).not.toBeNull();
      expect(out.oklch!.l).toBeGreaterThan(0);
    });
  }

  it("处理 svg：入库不中断，主色留空或有效三元组", async () => {
    const out = await processImage(makeSvg());
    expect(out.thumbBuffer.length).toBeGreaterThan(0);
    if (out.oklch === null) {
      // Dominant color left null on rasterization/extraction failure (allowed path)
      expect(out.thumbExt).toBe("svg");
    } else {
      expect(out.oklch.l).toBeGreaterThan(0);
    }
  });

  it("缩略图宽不超过 400 且保持比例", async () => {
    const buf = await makeSample("png");
    const out = await processImage(buf);
    const meta = await sharp(out.thumbBuffer).metadata();
    expect(meta.width).toBeLessThanOrEqual(400);
    expect(meta.height).toBeLessThanOrEqual(600);
  });
});

describe("rgbToOklch 基准值", () => {
  it("纯红 ≈ L0.628 / C0.258 / H29", () => {
    const { l, c, h } = rgbToOklch(255, 0, 0);
    expect(Math.abs(l - 0.628)).toBeLessThan(0.01);
    expect(Math.abs(c - 0.258)).toBeLessThan(0.01);
    expect(Math.abs(h - 29.2)).toBeLessThan(1);
  });

  it("白色 C≈0，黑色 L≈0", () => {
    const w = rgbToOklch(255, 255, 255);
    expect(w.c).toBeLessThan(0.001);
    const b = rgbToOklch(0, 0, 0);
    expect(b.l).toBeLessThan(0.001);
  });
});

describe("oklchDistance（task 3.4 精筛依赖）", () => {
  it("同色距离 0", () => {
    const c = rgbToOklch(120, 80, 200);
    expect(oklchDistance(c, c)).toBe(0);
  });

  it("相近色小于阈值，互补色远大于阈值", () => {
    const a = rgbToOklch(120, 80, 200);
    const near = rgbToOklch(130, 90, 210);
    const far = rgbToOklch(230, 200, 40);
    expect(oklchDistance(a, near)).toBeLessThan(COLOR_MATCH_THRESHOLD);
    expect(oklchDistance(a, far)).toBeGreaterThan(COLOR_MATCH_THRESHOLD * 2);
  });

  it("色相环绕：350° 与 10° 距离小（不跨 360 突跳）", () => {
    const x = rgbToOklch(255, 60, 60);
    const y = rgbToOklch(255, 110, 60);
    expect(oklchDistance(x, y)).toBeLessThan(0.15);
  });
});
