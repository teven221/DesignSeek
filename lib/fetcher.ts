import * as cheerio from "cheerio";

// URL 抓取服务（task 2.4 / design D6）：静态解析，不执行 JS

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const TIMEOUT_MS = 15_000;

export interface PageAnalysis {
  title: string;
  description: string;
  candidates: string[];
}

export class FetchError extends Error {}

/** 拉取页面 HTML；不可达/超时抛 FetchError（spec：明确失败原因） */
export async function fetchPage(url: string): Promise<string> {
  let resp: Response;
  try {
    resp = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "follow",
    });
  } catch (err) {
    throw new FetchError(
      `页面不可访问：${err instanceof Error ? err.message : String(err)}`
    );
  }
  if (!resp.ok) {
    throw new FetchError(`页面返回异常状态码：HTTP ${resp.status}`);
  }
  return resp.text();
}

function absoluteUrl(src: string, base: string): string | null {
  try {
    const u = new URL(src, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** srcset 取最大宽度候选 */
export function largestFromSrcset(srcset: string): string | null {
  let best: { url: string; w: number } | null = null;
  for (const part of srcset.split(",")) {
    const seg = part.trim().split(/\s+/);
    const url = seg[0];
    const w = Number((seg[1] ?? "").replace(/w$/, "")) || 0;
    if (url && (!best || w > best.w)) best = { url, w };
  }
  return best?.url ?? null;
}

/** 图片扩展名（裸 URL 兜底与直链判断用） */
const IMG_EXT_RE = /\.(?:png|jpe?g|webp|gif|avif|svg)(?:[?#].*)?$/i;

/** 明确的占位/UI 装饰图（1x1、logo、favicon、sprite 之类），不值得进候选 */
const PLACEHOLDER_RE =
  /(?:^|\/)(?:1x1|2x2|pixel|blank|spacer|placeholder|loading|transparent|default-avatar)(?:[-_.]|$)|(?:^|\/)(?:logo|favicon|sprite|icon|icons|glyph|avatar[-_.]default)(?:[-_.s]|$)/i;

/**
 * 还原 JSON 内嵌文本里的 URL 转义：
 * __NEXT_DATA__ 等 SSR 数据把 / 写成 \u002F 或 \/，不还原则正则匹配不到
 */
function unescapeJsonText(s: string): string {
  return s.replace(/\\u002[fF]/g, "/").replace(/\\\//g, "/");
}

/** 懒加载属性：真实图片地址藏在这些 data-* 里，src 只是占位（增强解析，修复「未发现图片」） */
const LAZY_SRC_ATTRS = [
  "data-src",
  "data-original",
  "data-original-src",
  "data-lazy-src",
  "data-lazyload",
  "data-lazy",
  "data-url",
  "data-image",
  "data-img",
  "data-actualsrc",
  "data-echo",
];

const LAZY_SRCSET_ATTRS = [
  "data-srcset",
  "data-lazy-srcset",
  "data-srcset-retina",
];

/**
 * 提取 og 标题/描述与图片候选。来源优先级：
 * og/twitter meta → img（srcset 最大 → 懒加载属性 → src）→ picture source →
 * a[href] 图片直链 → 全文裸图片 URL 兜底（含 script 内嵌 JSON 态）。
 */
export function analyzeHtml(html: string, pageUrl: string): PageAnalysis {
  const $ = cheerio.load(html);
  const title =
    $('meta[property="og:title"]').attr("content")?.trim() ||
    $("title").text().trim() ||
    "";
  const description =
    $('meta[property="og:description"]').attr("content")?.trim() ||
    $('meta[name="description"]').attr("content")?.trim() ||
    "";

  // 数组保序 + seen 去重：og 声明图排最前（通常是页面主图）
  const ordered: string[] = [];
  const seen = new Set<string>();
  const push = (src: string | undefined | null) => {
    if (!src) return;
    const abs = absoluteUrl(src.trim(), pageUrl);
    if (!abs || seen.has(abs)) return;
    if (PLACEHOLDER_RE.test(abs)) return;
    seen.add(abs);
    ordered.push(abs);
  };

  // 1) meta 声明图（og:image、og:image:url、twitter:image 系列）
  push($('meta[property="og:image"]').attr("content"));
  push($('meta[property="og:image:url"]').attr("content"));
  push($('meta[name="twitter:image"]').attr("content"));
  push($('meta[name="twitter:image:src"]').attr("content"));

  // 2) img：srcset 最大 → 懒加载属性 → src 占位兜底
  $("img").each((_, el) => {
    const $el = $(el);
    const attrs = $el.attr() ?? {};
    const srcset = attrs["srcset"] ?? "";
    if (srcset) push(largestFromSrcset(srcset));
    for (const key of LAZY_SRCSET_ATTRS) {
      const v = attrs[key];
      if (v) push(largestFromSrcset(v));
    }
    for (const key of LAZY_SRC_ATTRS) {
      if (attrs[key]) push(attrs[key]);
    }
    // 通用兜底：非常规命名的 data-* 图片属性（各站自造名如 data-thumb、data-cover）
    for (const [key, value] of Object.entries(attrs)) {
      if (!key.startsWith("data-") || seen.size > 400) continue;
      if (
        /src|original|image|img|thumb|cover|pic|avatar|url/i.test(key) &&
        typeof value === "string" &&
        value.length > 8 &&
        !value.trim().startsWith("data:")
      ) {
        push(value);
      }
    }
    push($el.attr("src"));
  });

  // 3) picture/video 的 source[srcset]（响应式结构里 src 常缺失）
  $("source").each((_, el) => {
    const srcset = $(el).attr("srcset");
    if (srcset) push(largestFromSrcset(srcset));
  });

  // 4) 图片直链锚点（图床/相册页常见：<a href=".../x.jpg">）
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    if (IMG_EXT_RE.test(href)) push(href);
  });

  // 5) 全文裸图片 URL 兜底：JS 渲染壳的 HTML 里 img 为零，
  //    但首屏数据常内嵌在 <script> JSON 里（__NEXT_DATA__ 等）
  const unescaped = unescapeJsonText(html);
  const bareRe = /https?:\/\/[^\s"'<>\\)]+/g;
  for (const match of unescaped.match(bareRe) ?? []) {
    if (!IMG_EXT_RE.test(match)) continue;
    push(match);
    if (ordered.length >= 100) break;
  }

  return { title, description, candidates: ordered.slice(0, 100) };
}

export function domainOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

/**
 * 下载单张图片：带 Referer + 浏览器 UA，失败重试一次（design D6/Risks）
 * 返回 buffer 与 mime；失败抛 FetchError
 */
export async function downloadImage(
  url: string,
  referer: string
): Promise<{ buffer: Buffer; mime: string }> {
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": UA, Referer: referer, Accept: "image/*" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: "follow",
      });
      if (!resp.ok) throw new FetchError(`HTTP ${resp.status}`);
      const mime = (resp.headers.get("content-type") ?? "image/jpeg").split(";")[0].trim();
      const ab = await resp.arrayBuffer();
      if (ab.byteLength === 0) throw new FetchError("响应体为空");
      return { buffer: Buffer.from(ab), mime };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new FetchError(`图片下载失败（已重试一次）：${lastError}`);
}
