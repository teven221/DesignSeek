import { describe, it, expect } from "vitest";
import { analyzeHtml, largestFromSrcset } from "./fetcher";

// Regression for enhanced HTML parsing (fixes "no saveable images found"):
// lazy-load data-* attrs, picture source, a[href] direct links, raw URLs in JSON, placeholder filtering

const BASE = "https://example.com/page";

describe("analyzeHtml 基础来源", () => {
  it("og:image 与 img src 正常提取", () => {
    const html = `<html><head><meta property="og:image" content="https://cdn.example.com/hero.jpg"></head>
      <body><img src="/a.png"><img src="https://other.example.org/b.webp"></body></html>`;
    const r = analyzeHtml(html, BASE);
    expect(r.candidates[0]).toBe("https://cdn.example.com/hero.jpg");
    expect(r.candidates).toContain("https://example.com/a.png");
    expect(r.candidates).toContain("https://other.example.org/b.webp");
  });

  it("img srcset 取最大宽度", () => {
    const html = `<img srcset="/s.jpg 400w, /l.jpg 1600w, /m.jpg 800w">`;
    const r = analyzeHtml(html, BASE);
    expect(r.candidates).toContain("https://example.com/l.jpg");
  });

  it("相对路径转绝对、非 http(s) 剔除", () => {
    const html = `<img src="img/x.jpg"><img src="javascript:void(0)">`;
    const r = analyzeHtml(html, BASE);
    expect(r.candidates).toContain("https://example.com/img/x.jpg");
    expect(r.candidates.every((c) => c.startsWith("http"))).toBe(true);
  });
});

describe("analyzeHtml 懒加载（本次修复重点）", () => {
  it("src 为 data URI 占位时取 data-src 真图", () => {
    const html = `<img src="data:image/gif;base64,R0lGOD" data-src="https://cdn.example.com/real.jpg">`;
    const r = analyzeHtml(html, BASE);
    expect(r.candidates).toContain("https://cdn.example.com/real.jpg");
    expect(r.candidates.every((c) => !c.startsWith("data:"))).toBe(true);
  });

  it("data-srcset 取最大、data-original 等常见变体生效", () => {
    const html = `<img data-srcset="/s.jpg 400w, /xl.jpg 2000w" data-original="/orig.jpg">`;
    const r = analyzeHtml(html, BASE);
    expect(r.candidates).toContain("https://example.com/xl.jpg");
    expect(r.candidates).toContain("https://example.com/orig.jpg");
  });

  it("自造名 data-* 图片属性兜底（data-cover / data-thumb）", () => {
    const html = `<div data-cover="https://cdn.example.com/cover.webp"><img data-thumb="https://cdn.example.com/t.jpg"></div>`;
    const r = analyzeHtml(html, BASE);
    expect(r.candidates).toContain("https://cdn.example.com/cover.webp");
    expect(r.candidates).toContain("https://cdn.example.com/t.jpg");
  });

  it("picture > source[srcset] 提取", () => {
    const html = `<picture><source srcset="/wide.avif 1200w, /narrow.avif 600w"><img src="/fallback.jpg"></picture>`;
    const r = analyzeHtml(html, BASE);
    expect(r.candidates).toContain("https://example.com/wide.avif");
    expect(r.candidates).toContain("https://example.com/fallback.jpg");
  });
});

describe("analyzeHtml 兜底来源", () => {
  it("a[href] 图片直链提取", () => {
    const html = `<a href="/gallery/full-shot.jpg">查看大图</a><a href="/about">关于</a>`;
    const r = analyzeHtml(html, BASE);
    expect(r.candidates).toContain("https://example.com/gallery/full-shot.jpg");
  });

  it("script 内嵌 JSON 的裸图片 URL 提取（含 \\u002F 转义还原）", () => {
    const html = `<html><body><script>window.__DATA__={"list":[{"img":"https:\\u002F\\u002Fcdn.example.com\\u002Fp\\u002Fshot-01.webp"},{"u":"https://cdn.example.com/p/shot-02.png"}]}</script></body></html>`;
    const r = analyzeHtml(html, BASE);
    expect(r.candidates).toContain("https://cdn.example.com/p/shot-01.webp");
    expect(r.candidates).toContain("https://cdn.example.com/p/shot-02.png");
  });

  it("占位与 UI 装饰图被过滤（logo/favicon/1x1）", () => {
    const html = `<img src="/logo.png"><img src="/favicon.png"><img src="/images/1x1.png"><img src="/real-photo.jpg">`;
    const r = analyzeHtml(html, BASE);
    expect(r.candidates).toContain("https://example.com/real-photo.jpg");
    expect(r.candidates).not.toContain("https://example.com/logo.png");
    expect(r.candidates).not.toContain("https://example.com/favicon.png");
    expect(r.candidates).not.toContain("https://example.com/images/1x1.png");
  });

  it("og:image 排在候选最前", () => {
    const html = `<html><head><meta property="og:image" content="https://cdn.example.com/main.jpg"></head>
      <body><img src="/first.jpg"></body></html>`;
    const r = analyzeHtml(html, BASE);
    expect(r.candidates[0]).toBe("https://cdn.example.com/main.jpg");
  });

  it("无任何图片来源时返回空数组（上层报「未发现图片」）", () => {
    const r = analyzeHtml("<html><body><p>纯文字页面</p></body></html>", BASE);
    expect(r.candidates).toEqual([]);
  });
});

describe("largestFromSrcset", () => {
  it("无宽度标注时取第一个", () => {
    expect(largestFromSrcset("/a.jpg 2x, /b.jpg")).toBe("/a.jpg");
  });
});
