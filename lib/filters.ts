// Structured filter dimensions: import date (today/week/month), format
// multi-select, file-size thresholds. Pure functions produce SQL fragments;
// the caller ANDs dimensions; unrecognized values are ignored.
import { sql, type SQL } from "drizzle-orm";

// ---------- Preset constants ----------

export type DatePreset = "today" | "week" | "month";
export type FormatKey = "png" | "jpeg" | "webp" | "gif" | "avif" | "svg";
export type FileSizeKey = "le1m" | "1m-10m" | "10m-50m" | "gt50m";

export const DATE_PRESETS: Record<DatePreset, { label: string }> = {
  today: { label: "今日" },
  week: { label: "本周" },
  month: { label: "本月" },
};

/** Format key → mime (jpg displays as jpeg; mime normalized to image/jpeg) */
export const FORMAT_MIMES: Record<FormatKey, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
};

/**
 * File-size bands (mutually exclusive): a size is in a band when
 * > min AND <= max, so exactly 1MB falls into ≤1MB and exactly 10MB into
 * 1~10MB — every size matches exactly one band.
 */
export const FILE_SIZE_BANDS: Record<
  FileSizeKey,
  { label: string; min?: number; max: number }
> = {
  "le1m": { label: "≤1MB", max: 1048576 },
  "1m-10m": { label: "1~10MB", min: 1048576, max: 10485760 },
  "10m-50m": { label: "10~50MB", min: 10485760, max: 52428800 },
  "gt50m": { label: ">50MB", min: 52428800, max: Number.MAX_SAFE_INTEGER },
};

export const FILE_SIZE_KEYS = Object.keys(FILE_SIZE_BANDS) as FileSizeKey[];

// ---------- Parsing (invalid values ignored) ----------

export function parseDatePreset(v: string | undefined): DatePreset | null {
  return v && v in DATE_PRESETS ? (v as DatePreset) : null;
}

export function parseMulti<T extends string>(v: string | undefined, valid: T[]): T[] {
  if (!v) return [];
  return v
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is T => (valid as string[]).includes(s));
}

export function parseFormats(v: string | undefined): FormatKey[] {
  return parseMulti(v, Object.keys(FORMAT_MIMES) as FormatKey[]);
}

export function parseFileSizeKeys(v: string | undefined): FileSizeKey[] {
  return parseMulti(v, FILE_SIZE_KEYS);
}

// ---------- Cutoff computation ----------

/**
 * Local midnight → UTC ISO string, matching the items.created_at storage
 * format so ISO string ordering equals time ordering. The server runs on the
 * user's machine, so Node's timezone is the user's.
 */
function localMidnightUtcIso(now: Date, offsetDays: number, monthStart = false): string {
  const d = monthStart
    ? new Date(now.getFullYear(), now.getMonth(), 1)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate() - offsetDays);
  return d.toISOString();
}

/** Import-date cutoff (UTC ISO): today = local midnight, week = Monday, month = the 1st */
export function dateCutoffIso(preset: DatePreset): string {
  const now = new Date();
  switch (preset) {
    case "today":
      return localMidnightUtcIso(now, 0);
    case "week":
      // getDay(): 0 = Sunday; convert to a Monday-based day offset
      return localMidnightUtcIso(now, (now.getDay() + 6) % 7);
    case "month":
      return localMidnightUtcIso(now, 0, true);
  }
}

// ---------- SQL fragment builders ----------

/** Import date: created_at >= cutoff */
export function dateSql(preset: DatePreset): SQL {
  return sql`i.created_at >= ${dateCutoffIso(preset)}`;
}

/** Format: mime IN (…) */
export function formatSql(keys: FormatKey[]): SQL {
  if (keys.length === 0) return sql``;
  const mimes = keys.map((k) => FORMAT_MIMES[k]);
  return sql`i.mime IN (${sql.join(
    mimes.map((m) => sql`${m}`),
    sql`, `
  )})`;
}

/** File size: mutually exclusive bands, `> min AND <= max` within a band, OR between bands */
export function fileSizeSql(keys: FileSizeKey[]): SQL {
  if (keys.length === 0) return sql``;
  const bands = keys.map((k) => {
    const b = FILE_SIZE_BANDS[k];
    const conds: SQL[] = [];
    if (b.min !== undefined) conds.push(sql`i.file_size > ${b.min}`);
    conds.push(sql`i.file_size <= ${b.max}`);
    return sql`(${sql.join(conds, sql` AND `)})`;
  });
  return sql`(${sql.join(bands, sql` OR `)})`;
}
