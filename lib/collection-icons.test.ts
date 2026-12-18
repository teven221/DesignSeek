import { describe, it, expect } from "vitest";
import { COLLECTION_ICONS, isValidCollectionIcon, getCollectionIcon } from "./collection-icons";

// 分类图标清单（sync-tags-and-collection-icons task 1.4）：白名单校验——
// icon 列存 key，服务端拒绝清单外的 key，前端按 key 取组件、未命中回退 Folder

describe("isValidCollectionIcon", () => {
  it("null 与 undefined 合法（未设置/清除）", () => {
    expect(isValidCollectionIcon(null)).toBe(true);
    expect(isValidCollectionIcon(undefined)).toBe(true);
  });

  it("清单内 key 合法", () => {
    for (const def of COLLECTION_ICONS) {
      expect(isValidCollectionIcon(def.key)).toBe(true);
    }
  });

  it("清单外值拒绝", () => {
    expect(isValidCollectionIcon("nonexistent")).toBe(false);
    expect(isValidCollectionIcon("")).toBe(false);
    expect(isValidCollectionIcon(123)).toBe(false);
    expect(isValidCollectionIcon({})).toBe(false);
  });
});

describe("COLLECTION_ICONS 清单", () => {
  it("约 40 个图标（40-50 区间）且 key 唯一", () => {
    expect(COLLECTION_ICONS.length).toBeGreaterThanOrEqual(40);
    expect(COLLECTION_ICONS.length).toBeLessThanOrEqual(50);
    const keys = COLLECTION_ICONS.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("每个图标组件存在（可渲染）", () => {
    for (const def of COLLECTION_ICONS) {
      // lucide 图标是 forwardRef 对象（含 render），不是普通函数
      expect(def.icon).toBeTruthy();
    }
  });

  it("getCollectionIcon 命中与回退", () => {
    expect(getCollectionIcon("palette")).toBeDefined();
    expect(getCollectionIcon("bogus")).toBeUndefined();
    expect(getCollectionIcon(null)).toBeUndefined();
  });
});
