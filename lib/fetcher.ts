import * as cheerio from "cheerio";
import { ProxyAgent, setGlobalDispatcher } from "undici";

// URL fetching service: static parsing only, no JS execution

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const TIMEOUT_MS = 15_000;

// Optional outbound proxy: set HTTP(S)_PROXY to fetch image hosts that are
// unreachable from the server network (e.g. blocked foreign CDNs)
const PROXY_URL =
  process.env.HTTPS_PROXY ||
  process.env.https_proxy ||
  process.env.HTTP_PROXY ||
  process.env.http_proxy ||
  "";
if (PROXY_URL) {
  setGlobalDispatcher(new ProxyAgent(PROXY_URL));
}

// Translates low-level fetch failures into readable Chinese messages
export function readableFetchError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === "TimeoutError")
      return `下载超时（${Math.round(TIMEOUT_MS / 1000)} 秒，站点响应过慢或网络不可达）`;
    const code =
      (err as NodeJS.ErrnoException).code ??
      ((err.cause as NodeJS.ErrnoException | undefined)?.code ?? "");
    if (code === "ENOTFOUND" || code === "EAI_AGAIN")
      return "无法解析该域名（DNS 失败，站点可能已被墙或域名已失效）";
    if (code === "ECONNREFUSED")
      return "连接被目标服务器拒绝";
    if (code === "ECONNRESET")
      return "连接被目标服务器重置";
    if (
      code === "UND_ERR_CONNECT_TIMEOUT" ||
      code === "ETIMEDOUT" ||
      code === "EHOSTUNREACH" ||
      code === "ENETUNREACH"
    )
      return "网络不可达（境外站点需要代理：设置 HTTPS_PROXY 环境变量后重启）";
  }
  return err instanceof Error ? err.message : String(err);
}

/** Maps an HTTP status to a hint about the likely cause */
function httpHint(status: number): string {
  if (status === 403)
    return "HTTP 403（被拒绝：站点防盗链或需要登录，可尝试从浏览器下载后直接拖入文件）";
  if (status === 404) return "HTTP 404（图片不存在或链接已过期）";
  return `HTTP ${status}`;
}

export interface PageAnalysis {
  title: string;
  description: string;
  candidates: string[];
}

export class FetchError extends Error {}

/** Fetches page HTML; throws FetchError when unreachable or timed out */
export async function fetchPage(url: string): Promise<string> {
  let resp: Response;
  try {
    resp = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "follow",
    });
  } catch (err) {
    throw new FetchError(`页面不可访问：${readableFetchError(err)}`);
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

/** Picks the widest candidate from a srcset */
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

/** Image file extensions (for bare-URL fallback and direct-link checks) */
const IMG_EXT_RE = /\.(?:png|jpe?g|webp|gif|avif|svg)(?:[?#].*)?$/i;

/** Obvious placeholder/UI decoration (1x1, logo, favicon, sprite, ...) excluded from candidates */
const PLACEHOLDER_RE =
  /(?:^|\/)(?:1x1|2x2|pixel|blank|spacer|placeholder|loading|transparent|default-avatar)(?:[-_.]|$)|(?:^|\/)(?:logo|favicon|sprite|icon|icons|glyph|avatar[-_.]default)(?:[-_.s]|$)/i;

/**
 * Restores escaped slashes in embedded JSON text: SSR payloads such as
 * __NEXT_DATA__ write / as \u002F or \/ which would otherwise evade the URL regex.
 */
function unescapeJsonText(s: string): string {
  return s.replace(/\\u002[fF]/g, "/").replace(/\\\//g, "/");
}

/** Lazy-load attributes: the real image URL hides in these data-* keys while src is a placeholder */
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
 * Extracts og title/description and image candidates. Priority:
 * og/twitter meta → img (largest srcset → lazy attrs → src) → picture source →
 * a[href] direct image links → bare image URLs anywhere in the document
 * (including JSON embedded in scripts).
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

  // Order-preserving dedupe: og-declared images come first (usually the hero image)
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

  // 1) Meta-declared images (og:image, og:image:url, twitter:image variants)
  push($('meta[property="og:image"]').attr("content"));
  push($('meta[property="og:image:url"]').attr("content"));
  push($('meta[name="twitter:image"]').attr("content"));
  push($('meta[name="twitter:image:src"]').attr("content"));

  // 2) img: largest srcset → lazy attrs → src fallback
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
    // Generic fallback: non-standard data-* image attributes (site-specific names like data-thumb)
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

  // 3) source[srcset] of picture/video (src is often missing in responsive markup)
  $("source").each((_, el) => {
    const srcset = $(el).attr("srcset");
    if (srcset) push(largestFromSrcset(srcset));
  });

  // 4) Anchors linking directly to images (common on gallery pages)
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    if (IMG_EXT_RE.test(href)) push(href);
  });

  // 5) Bare image URLs anywhere in the document: JS-rendered shells often have
  //    no <img>, but first-screen data is embedded as JSON in <script> tags.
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
 * Downloads a single image with browser UA. Two meaningful retry variants:
 * first with a Referer (the given page, else the image host root), then with
 * no Referer at all — simple hotlink guards usually allow one of the two.
 */
export async function downloadImage(
  url: string,
  referer: string
): Promise<{ buffer: Buffer; mime: string }> {
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const headers: Record<string, string> = { "User-Agent": UA, Accept: "image/*" };
    if (attempt === 0) {
      // Prefer the real page URL; fall back to the site root (never the image URL itself)
      headers.Referer = referer || (() => { try { return new URL(url).origin + "/"; } catch { return ""; } })();
      if (!headers.Referer) delete headers.Referer;
    }
    try {
      const resp = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: "follow",
      });
      if (!resp.ok) throw new FetchError(httpHint(resp.status));
      const mime = (resp.headers.get("content-type") ?? "image/jpeg").split(";")[0].trim();
      const ab = await resp.arrayBuffer();
      if (ab.byteLength === 0) throw new FetchError("响应体为空");
      return { buffer: Buffer.from(ab), mime };
    } catch (err) {
      lastError = err instanceof FetchError ? err.message : readableFetchError(err);
    }
  }
  throw new FetchError(`图片下载失败：${lastError}`);
}
