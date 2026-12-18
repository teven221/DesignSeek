import { describe, it, expect } from "vitest";
import { TAG_COLORS, isValidTagColor, getTagColorByHex } from "./tag-colors";

// Tag palette whitelist validation:
// null is valid (unset/clear), non-palette hex is rejected; shared by server and frontend

describe("isValidTagColor", () => {
  it("null 与 undefined 合法（未设置/清除）", () => {
    expect(isValidTagColor(null)).toBe(true);
    expect(isValidTagColor(undefined)).toBe(true);
  });

  it("色板内 hex 合法（大小写不敏感）", () => {
    for (const c of TAG_COLORS) {
      expect(isValidTagColor(c.hex)).toBe(true);
      expect(isValidTagColor(c.hex.toUpperCase())).toBe(true);
    }
  });

  it("非色板值拒绝", () => {
    expect(isValidTagColor("#123456")).toBe(false);
    expect(isValidTagColor("red")).toBe(false);
    expect(isValidTagColor("")).toBe(false);
    expect(isValidTagColor(123)).toBe(false);
    expect(isValidTagColor({})).toBe(false);
  });
});

describe("TAG_COLORS 清单", () => {
  it("共 12 色且 hex 唯一", () => {
    expect(TAG_COLORS).toHaveLength(12);
    const hexes = TAG_COLORS.map((c) => c.hex.toLowerCase());
    expect(new Set(hexes).size).toBe(12);
  });

  it("getTagColorByHex 大小写不敏感命中", () => {
    expect(getTagColorByHex("#F87171")?.key).toBe("red");
    expect(getTagColorByHex("#nope")).toBeUndefined();
  });
});
