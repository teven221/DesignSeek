import { describe, it, expect } from "vitest";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import type { SQL } from "drizzle-orm";
import {
  DATE_PRESETS,
  FORMAT_MIMES,
  FILE_SIZE_BANDS,
  FILE_SIZE_KEYS,
  parseDatePreset,
  parseMulti,
  parseFormats,
  parseFileSizeKeys,
  dateCutoffIso,
  dateSql,
  formatSql,
  fileSizeSql,
} from "./filters";

// 筛选维度（filter-dims-v2 task 1.2）：档位解析、cutoff 计算、SQL 生成、无效值忽略

const dialect = new SQLiteSyncDialect();
const toStr = (s: SQL) => dialect.sqlToQuery(s).sql;

describe("档位解析", () => {
  it("parseDatePreset 合法/非法", () => {
    expect(parseDatePreset("today")).toBe("today");
    expect(parseDatePreset("week")).toBe("week");
    expect(parseDatePreset("month")).toBe("month");
    expect(parseDatePreset("7d")).toBeNull(); // 旧档位已移除
    expect(parseDatePreset("bogus")).toBeNull();
    expect(parseDatePreset(undefined)).toBeNull();
  });

  it("parseMulti 多值解析，无效项丢弃", () => {
    expect(parseMulti("png,svg", ["png", "svg"])).toEqual(["png", "svg"]);
    expect(parseMulti("png,bogus", ["png", "svg"])).toEqual(["png"]);
    expect(parseMulti("", ["png"])).toEqual([]);
    expect(parseMulti(undefined, ["png"])).toEqual([]);
  });

  it("parseFormats 覆盖全部格式 key", () => {
    expect(parseFormats("png,jpeg,webp,gif,avif,svg")).toHaveLength(6);
    expect(parseFormats("jpg")).toEqual([]); // 统一用 jpeg，无 jpg key
  });

  it("parseFileSizeKeys 多值解析，无效项丢弃", () => {
    expect(parseFileSizeKeys("1m-10m")).toEqual(["1m-10m"]);
    expect(parseFileSizeKeys("le1m,gt50m")).toEqual(["le1m", "gt50m"]);
    expect(parseFileSizeKeys("1m-10m,bogus")).toEqual(["1m-10m"]);
    expect(parseFileSizeKeys("10m")).toEqual([]); // 旧阈值 key 已移除
    expect(parseFileSizeKeys(undefined)).toEqual([]);
  });

  it("常量表完整且档位边界互斥", () => {
    expect(Object.keys(DATE_PRESETS)).toEqual(["today", "week", "month"]);
    expect(Object.keys(FORMAT_MIMES)).toHaveLength(6);
    expect(FILE_SIZE_KEYS).toEqual(["le1m", "1m-10m", "10m-50m", "gt50m"]);
    // 边界互斥：每档 (min, max]，相邻档位 max/min 首尾相接，无重叠无空隙
    const bounds = FILE_SIZE_KEYS.map((k) => ({
      min: FILE_SIZE_BANDS[k].min ?? 0,
      max: FILE_SIZE_BANDS[k].max,
    }));
    expect(bounds[0]).toEqual({ min: 0, max: 1048576 });
    expect(bounds[1].min).toBe(bounds[0].max);
    expect(bounds[2].min).toBe(bounds[1].max);
    expect(bounds[3].min).toBe(bounds[2].max);
    expect(bounds[3].max).toBe(Number.MAX_SAFE_INTEGER);
    // 边界归属：恰好 1MB 归 le1m，恰好 10MB 归 1m-10m，恰好 50MB 归 10m-50m
    const bandOf = (n: number) => FILE_SIZE_KEYS.find((k) => {
      const b = FILE_SIZE_BANDS[k];
      return n > (b.min ?? 0) && n <= b.max;
    });
    expect(bandOf(1048576)).toBe("le1m");
    expect(bandOf(10485760)).toBe("1m-10m");
    expect(bandOf(52428800)).toBe("10m-50m");
    expect(bandOf(52428801)).toBe("gt50m");
  });
});

describe("导入时间 cutoff 计算", () => {
  it("今日：本地零点", () => {
    const d = new Date(dateCutoffIso("today"));
    expect([d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()]).toEqual([0, 0, 0, 0]);
    // 是今天
    const now = new Date();
    expect(d.getDate()).toBeLessThanOrEqual(now.getDate());
    expect(d.toISOString()).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it("本周：周一零点", () => {
    const d = new Date(dateCutoffIso("week"));
    expect(d.getDay()).toBe(1);
    expect(d.getHours()).toBe(0);
  });

  it("本月：1 号零点", () => {
    const d = new Date(dateCutoffIso("month"));
    expect(d.getDate()).toBe(1);
    expect(d.getHours()).toBe(0);
  });

  it("档位单调：今日起点 >= 本周起点 >= 本月起点", () => {
    const t = new Date(dateCutoffIso("today")).getTime();
    const w = new Date(dateCutoffIso("week")).getTime();
    const m = new Date(dateCutoffIso("month")).getTime();
    expect(t).toBeGreaterThanOrEqual(w);
    expect(w).toBeGreaterThanOrEqual(m);
  });
});

describe("SQL 片段生成", () => {
  it("空选项返回空片段", () => {
    expect(formatSql([]).queryChunks.length).toBe(0);
  });

  it("dateSql 参数为 ISO cutoff 字符串", () => {
    const rendered = dialect.sqlToQuery(dateSql("week"));
    expect(rendered.sql).toContain("created_at >=");
    expect(rendered.params).toHaveLength(1);
    // 本地零点换算的 UTC 时刻不一定是 UTC 0 点（时区偏移），只验同格式可比
    expect(String(rendered.params[0])).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(String(rendered.params[0])).not.toContain("localtime");
  });

  it("formatSql 生成 IN 条件，mime 规范化", () => {
    const rendered = dialect.sqlToQuery(formatSql(["png", "jpeg"]));
    expect(rendered.sql).toContain("IN");
    expect(rendered.params).toContain("image/png");
    expect(rendered.params).toContain("image/jpeg");
  });

  it("fileSizeSql 单档生成 (min, max] 区间", () => {
    const rendered = dialect.sqlToQuery(fileSizeSql(["1m-10m"]));
    expect(rendered.sql).toContain("file_size >");
    expect(rendered.sql).toContain("file_size <=");
    expect(rendered.params).toContain(1048576);
    expect(rendered.params).toContain(10485760);
  });

  it("fileSizeSql 多选档间 OR、档内 AND", () => {
    const rendered = dialect.sqlToQuery(fileSizeSql(["le1m", "gt50m"]));
    expect(rendered.sql).toContain("OR");
    // gt50m 无下界参数，只有 le1m 的 1048576 一个下界相关参数
    expect(rendered.params).toContain(1048576);
    expect(rendered.params).toContain(Number.MAX_SAFE_INTEGER);
  });

  it("fileSizeSql 空选项返回空片段", () => {
    expect(fileSizeSql([]).queryChunks.length).toBe(0);
  });
});
