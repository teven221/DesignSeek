import { describe, it, expect } from "vitest";
import { COLLECTION_ICONS, isValidCollectionIcon, getCollectionIcon } from "./collection-icons";

// Collection icon whitelist validation:
// the icon column stores a key; the server rejects non-whitelisted keys; the frontend renders by key with a Folder fallback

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
      // lucide icons are forwardRef objects (with render), not plain functions
      expect(def.icon).toBeTruthy();
    }
  });

  it("getCollectionIcon 命中与回退", () => {
    expect(getCollectionIcon("palette")).toBeDefined();
    expect(getCollectionIcon("bogus")).toBeUndefined();
    expect(getCollectionIcon(null)).toBeUndefined();
  });
});
