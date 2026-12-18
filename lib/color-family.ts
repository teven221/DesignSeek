// Color family filter: OKLCH hue ranges plus chroma/lightness tiers.
// Single source of truth: familyOf (pure function) and familySqlCondition
// (SQL pre-filter) share one table. Hue bounds are calibrated against
// rgbToOklch in lib/color.ts (Oklab hue wheel, 0° = magenta direction):
// the purple/red overlap (#800080 h≈328) goes to purple and magenta/rose
// (h≥335) to pink; pure yellow is h≈109.8, so the yellow cap is 112.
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
  /** Family display name (aria-label / title) */
  name: string;
  /** Representative color CSS variable (globals.css --family-*) */
  cssVar: string;
  /** Hue range [start, end); wrapped ranges have start > end; null for neutrals */
  hue: [number, number] | null;
  /** Lightness window [min, max); max > 1 = unbounded; null = unrestricted */
  light: [number, number] | null;
  /** Minimum chroma; colorful families use CHROMA_COLORFUL */
  minChroma: number;
  /** Max chroma (brown only: excludes high-chroma dark red); null = unbounded */
  maxChroma: number | null;
}

/** Colorful/neutral threshold: c ≥ 0.04 is colorful; below it, lightness splits black/gray/white */
export const CHROMA_COLORFUL = 0.04;

/** Lightness sentinel: l is physically [0,1]; 1.01 means no upper bound */
const LIGHT_UNBOUNDED = 1.01;

// Array order = match order: brown overlaps red/orange hues and must come first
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

/** Whether h falls in [start, end); wraps across 0° when start > end */
function hueInRange(h: number, [start, end]: [number, number]): boolean {
  if (start <= end) return h >= start && h < end;
  return h >= start || h < end;
}

function lightInRange(l: number, def: [number, number] | null): boolean {
  if (!def) return true;
  return l >= def[0] && l < def[1];
}

/** Pure family matcher: neutrals by lightness tier, colorful by hue range; null = no match */
export function familyOf(o: Oklch): FamilyKey | null {
  const colorful = o.c >= CHROMA_COLORFUL;
  for (const f of COLOR_FAMILIES) {
    const isNeutral = f.minChroma === 0;
    if (colorful === isNeutral) continue; // colorful values only match colorful families, and vice versa
    if (!lightInRange(o.l, f.light)) continue;
    if (colorful && o.c < f.minChroma) continue;
    if (f.maxChroma != null && o.c >= f.maxChroma) continue;
    if (f.hue && !hueInRange(o.h, f.hue)) continue;
    return f.key;
  }
  return null;
}

/** SQL fragment for the lightness window; empty when null (caller decides on AND) */
function lightSql(def: [number, number] | null): SQL {
  if (!def) return sql``;
  const [min, max] = def;
  if (max > 1) return sql`i.oklch_l >= ${min}`;
  return sql`i.oklch_l >= ${min} AND i.oklch_l < ${max}`;
}

/** SQL fragment for the hue range (wrapped ranges split into an OR across 0°) */
function hueSql(def: [number, number] | null): SQL {
  if (!def) return sql``;
  const [start, end] = def;
  if (start <= end) {
    return sql`i.oklch_h >= ${start} AND i.oklch_h < ${end}`;
  }
  return sql`(i.oklch_h >= ${start} OR i.oklch_h < ${end})`;
}

/**
 * SQL condition for a family filter (used by app/api/items, shares the same
 * table with familyOf). Colorful families require c ≥ CHROMA_COLORFUL and
 * neutrals c < CHROMA_COLORFUL. Includes l/h non-null checks; never returns
 * an empty fragment.
 */
export function familySqlCondition(key: FamilyKey): SQL {
  const f = FAMILY_MAP.get(key);
  if (!f) return sql`1 = 0`;
  if (f.minChroma === 0) {
    // Neutrals (always have a lightness tier): low chroma + lightness window
    return sql`i.oklch_c IS NOT NULL AND i.oklch_l IS NOT NULL
      AND i.oklch_c < ${CHROMA_COLORFUL} AND ${lightSql(f.light)}`;
  }
  // Colorful: chroma window (brown has an extra cap) + optional lightness window + hue range
  const chroma =
    f.maxChroma != null
      ? sql`i.oklch_c >= ${f.minChroma} AND i.oklch_c < ${f.maxChroma}`
      : sql`i.oklch_c >= ${f.minChroma}`;
  const light = f.light ? sql`AND ${lightSql(f.light)}` : sql``;
  return sql`i.oklch_c IS NOT NULL AND i.oklch_l IS NOT NULL AND i.oklch_h IS NOT NULL
    AND ${chroma} ${light} AND ${hueSql(f.hue)}`;
}
