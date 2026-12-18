// 结构化筛选维度（filter-dims-v2）：导入时间 today/week/month + 类型多选 + 文件大小阈值单选
// 纯函数生成 SQL 片段；维度间由调用方 AND；无法识别的档位值一律忽略
import { sql, type SQL } from "drizzle-orm";

// ---------- 档位常量表 ----------

export type DatePreset = "today" | "week" | "month";
export type FormatKey = "png" | "jpeg" | "webp" | "gif" | "avif" | "svg";
export type FileSizeKey = "le1m" | "1m-10m" | "10m-50m" | "gt50m";

export const DATE_PRESETS: Record<DatePreset, { label: string }> = {
  today: { label: "今日" },
  week: { label: "本周" },
  month: { label: "本月" },
};

/** 格式 key → mime（jpg 前端展示为 jpeg，mime 规范化 image/jpeg） */
export const FORMAT_MIMES: Record<FormatKey, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
};

/**
 * 文件大小档位（互斥区间，filesize-band-filter）：
 * 边界约定为「大于下界且不超过上界」——恰好 1MB 归 ≤1MB，恰好 10MB 归 1~10MB，
 * 每个体积恰好落入一个档位，选项间零歧义。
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

// ---------- 解析（无效值忽略） ----------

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

// ---------- 档位起点计算 ----------

/**
 * 本机时区的零点 → UTC ISO 字符串（与 items.created_at 的存储格式一致，
 * 同格式 ISO 字典序即时间序）。服务跑在用户本机，Node 时区即用户时区。
 */
function localMidnightUtcIso(now: Date, offsetDays: number, monthStart = false): string {
  const d = monthStart
    ? new Date(now.getFullYear(), now.getMonth(), 1)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate() - offsetDays);
  return d.toISOString();
}

/** 导入时间档位起点（UTC ISO）：今日=本日零点；本周=本周一零点；本月=本月 1 号零点 */
export function dateCutoffIso(preset: DatePreset): string {
  const now = new Date();
  switch (preset) {
    case "today":
      return localMidnightUtcIso(now, 0);
    case "week":
      // getDay(): 0=周日；换算成「周一=0」的天数偏移
      return localMidnightUtcIso(now, (now.getDay() + 6) % 7);
    case "month":
      return localMidnightUtcIso(now, 0, true);
  }
}

// ---------- SQL 片段生成 ----------

/** 导入时间：created_at >= 档位起点 */
export function dateSql(preset: DatePreset): SQL {
  return sql`i.created_at >= ${dateCutoffIso(preset)}`;
}

/** 类型：mime IN (…) */
export function formatSql(keys: FormatKey[]): SQL {
  if (keys.length === 0) return sql``;
  const mimes = keys.map((k) => FORMAT_MIMES[k]);
  return sql`i.mime IN (${sql.join(
    mimes.map((m) => sql`${m}`),
    sql`, `
  )})`;
}

/** 文件大小：多选互斥区间，档内 `> min AND <= max`，档间 OR */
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
