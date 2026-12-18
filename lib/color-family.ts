// 颜色大类筛选（color-family-filter）：OKLCH 空间按色相区间 + 彩度/亮度分档判定
// 数值表单一来源：familyOf 纯函数（单测校准）与 familySqlCondition（SQL 粗筛）共享同一张表
// 色相区间基于 lib/color.ts 的 rgbToOklch 实测校准（Oklab 色相环，0° 为品红方向）：
//   紫红重叠区（#800080 h≈328）归紫、品红/玫红（h≥335）归粉；纯黄 h≈109.8，黄上界放到 112
import { sql, type SQL } from "drizzle-orm";
import type { Oklch } from "./color";

export type FamilyKey =
  | "brown"
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "cyan"
  | "blue"
  | "purple"
  | "pink"
  | "black"
  | "gray"
  | "white";

export interface FamilyDef {
  key: FamilyKey;
  /** 中文大类名（aria-label / title 用） */
  name: string;
  /** 代表色 CSS 变量名（globals.css 的 --family-*） */
  cssVar: string;
  /** 彩色类色相区间 [start, end)；环绕类 start > end；中性类 null */
  hue: [number, number] | null;
  /** 亮度窗口 [min, max)；上界 >1 表示不设实际上界；null = 不限 */
  light: [number, number] | null;
  /** 彩度下限；彩色类 = CHROMA_COLORFUL */
  minChroma: number;
  /** 彩度上限（棕专用：排除高彩度深红）；null = 不限 */
  maxChroma: number | null;
}

/** 彩色/中性分界：c ≥ 0.04 视为有彩色感，之下按亮度分黑灰白 */
export const CHROMA_COLORFUL = 0.04;

/** 亮度上界哨兵：oklch l 物理范围 [0,1]，取 1.01 表示不设实际上界 */
const LIGHT_UNBOUNDED = 1.01;

// 数组顺序 = 判定顺序：棕与红橙色相重叠，靠彩度上限 + 低亮度收窄，须在红橙之前
export const COLOR_FAMILIES: FamilyDef[] = [
  { key: "brown",  name: "棕", cssVar: "--family-brown",  hue: [25, 75],   light: [0, 0.55],          minChroma: CHROMA_COLORFUL, maxChroma: 0.135 },
  { key: "red",    name: "红", cssVar: "--family-red",    hue: [20, 45],   light: null,               minChroma: CHROMA_COLORFUL, maxChroma: null },
  { key: "orange", name: "橙", cssVar: "--family-orange", hue: [45, 75],   light: [0.55, LIGHT_UNBOUNDED], minChroma: CHROMA_COLORFUL, maxChroma: null },
  { key: "yellow", name: "黄", cssVar: "--family-yellow", hue: [75, 112],  light: null,               minChroma: CHROMA_COLORFUL, maxChroma: null },
  { key: "green",  name: "绿", cssVar: "--family-green",  hue: [112, 155], light: null,               minChroma: CHROMA_COLORFUL, maxChroma: null },
  { key: "cyan",   name: "青", cssVar: "--family-cyan",   hue: [155, 210], light: null,               minChroma: CHROMA_COLORFUL, maxChroma: null },
  { key: "blue",   name: "蓝", cssVar: "--family-blue",   hue: [210, 270], light: null,               minChroma: CHROMA_COLORFUL, maxChroma: null },
  { key: "purple", name: "紫", cssVar: "--family-purple", hue: [270, 335], light: null,               minChroma: CHROMA_COLORFUL, maxChroma: null },
  { key: "pink",   name: "粉", cssVar: "--family-pink",   hue: [335, 20],  light: null,               minChroma: CHROMA_COLORFUL, maxChroma: null },
  { key: "black",  name: "黑", cssVar: "--family-black",  hue: null,       light: [0, 0.30],          minChroma: 0, maxChroma: null },
  { key: "gray",   name: "灰", cssVar: "--family-gray",   hue: null,       light: [0.30, 0.85],       minChroma: 0, maxChroma: null },
  { key: "white",  name: "白", cssVar: "--family-white",  hue: null,       light: [0.85, LIGHT_UNBOUNDED], minChroma: 0, maxChroma: null },
];

const FAMILY_MAP = new Map(COLOR_FAMILIES.map((f) => [f.key, f]));

export function isFamilyKey(v: string): v is FamilyKey {
  return FAMILY_MAP.has(v as FamilyKey);
}

/** 色相是否落在 [start, end)（支持环绕：start > end 时跨 0°） */
function hueInRange(h: number, [start, end]: [number, number]): boolean {
  if (start <= end) return h >= start && h < end;
  return h >= start || h < end;
}

function lightInRange(l: number, def: [number, number] | null): boolean {
  if (!def) return true;
  return l >= def[0] && l < def[1];
}

/** 大类判定纯函数：中性色（低彩度）按亮度档位，彩色按色相区间；不命中任何类返回 null */
export function familyOf(o: Oklch): FamilyKey | null {
  const colorful = o.c >= CHROMA_COLORFUL;
  for (const f of COLOR_FAMILIES) {
    const isNeutral = f.minChroma === 0;
    if (colorful === isNeutral) continue; // 彩色只查彩色类，中性只查中性类
    if (!lightInRange(o.l, f.light)) continue;
    if (colorful && o.c < f.minChroma) continue;
    if (f.maxChroma != null && o.c >= f.maxChroma) continue;
    if (f.hue && !hueInRange(o.h, f.hue)) continue;
    return f.key;
  }
  return null;
}

/** 亮度窗口的 SQL 片段（含列名条件；null 返回空，由调用方决定是否拼 AND） */
function lightSql(def: [number, number] | null): SQL {
  if (!def) return sql``;
  const [min, max] = def;
  if (max > 1) return sql`i.oklch_l >= ${min}`;
  return sql`i.oklch_l >= ${min} AND i.oklch_l < ${max}`;
}

/** 色相区间的 SQL 片段（环绕类拆 OR 跨 0°） */
function hueSql(def: [number, number] | null): SQL {
  if (!def) return sql``;
  const [start, end] = def;
  if (start <= end) {
    return sql`i.oklch_h >= ${start} AND i.oklch_h < ${end}`;
  }
  return sql`(i.oklch_h >= ${start} OR i.oklch_h < ${end})`;
}

/**
 * 大类筛选的 SQL 条件（app/api/items 用，与 familyOf 共享同一张数值表）。
 * 彩色类要求 c ≥ CHROMA_COLORFUL，中性类要求 c < CHROMA_COLORFUL。
 * 条件自带 l/h 非空检查；不返回空串片段。
 */
export function familySqlCondition(key: FamilyKey): SQL {
  const f = FAMILY_MAP.get(key);
  if (!f) return sql`1 = 0`;
  if (f.minChroma === 0) {
    // 中性类（black/gray/white 恒有亮度档位）：低彩度 + 亮度窗口
    return sql`i.oklch_c IS NOT NULL AND i.oklch_l IS NOT NULL
      AND i.oklch_c < ${CHROMA_COLORFUL} AND ${lightSql(f.light)}`;
  }
  // 彩色类：彩度窗口（棕另有上限）+ 亮度窗口（可选）+ 色相区间
  const chroma =
    f.maxChroma != null
      ? sql`i.oklch_c >= ${f.minChroma} AND i.oklch_c < ${f.maxChroma}`
      : sql`i.oklch_c >= ${f.minChroma}`;
  const light = f.light ? sql`AND ${lightSql(f.light)}` : sql``;
  return sql`i.oklch_c IS NOT NULL AND i.oklch_l IS NOT NULL AND i.oklch_h IS NOT NULL
    AND ${chroma} ${light} AND ${hueSql(f.hue)}`;
}
