import { describe, it, expect } from "vitest";
import { isDescendantOf, computeDescendantCounts } from "./collection-tree";

// Collection tree pure functions:
// cycle check (ancestor test) and subtree counts, shared by frontend drag and server PATCH

describe("isDescendantOf 环校验", () => {
  // Tree: 1 (root) -> 2 -> 3 -> 4; 5 is an independent root
  const flat = [
    { id: 1, parentId: null },
    { id: 2, parentId: 1 },
    { id: 3, parentId: 2 },
    { id: 4, parentId: 3 },
    { id: 5, parentId: null },
  ];

  it("直系子分类是后代", () => {
    expect(isDescendantOf(flat, 2, 3)).toBe(true);
  });

  it("深层后代（孙级及以下）也是后代", () => {
    expect(isDescendantOf(flat, 2, 4)).toBe(true);
    expect(isDescendantOf(flat, 1, 4)).toBe(true);
  });

  it("祖先与旁支不是后代（换父到祖先/旁支合法）", () => {
    expect(isDescendantOf(flat, 3, 2)).toBe(false);
    expect(isDescendantOf(flat, 1, 5)).toBe(false);
    expect(isDescendantOf(flat, 4, 2)).toBe(false);
  });

  it("自身不是自己的后代（判定交给调用方的 self 检查）", () => {
    expect(isDescendantOf(flat, 2, 2)).toBe(false);
  });

  it("空树与未知 id 安全返回 false", () => {
    expect(isDescendantOf([], 1, 2)).toBe(false);
    expect(isDescendantOf(flat, 99, 1)).toBe(false);
  });
});

describe("computeDescendantCounts 子树计数", () => {
  // Tree: root A (2 items) -> child B (1) -> grandchild C (3); independent root D has 4
  const rows = [
    { id: 1, parentId: null, itemCount: 2 },
    { id: 2, parentId: 1, itemCount: 1 },
    { id: 3, parentId: 2, itemCount: 3 },
    { id: 4, parentId: null, itemCount: 4 },
  ];

  it("顶层 = 直接计数 + 全部后代直接计数", () => {
    const r = computeDescendantCounts(rows);
    expect(r.find((x) => x.id === 1)!.descendantCount).toBe(6); // 2 + 1 + 3
    expect(r.find((x) => x.id === 4)!.descendantCount).toBe(4);
  });

  it("中间层 = 直接计数 + 其子树计数", () => {
    const r = computeDescendantCounts(rows);
    expect(r.find((x) => x.id === 2)!.descendantCount).toBe(4); // 1 + 3
    expect(r.find((x) => x.id === 3)!.descendantCount).toBe(3);
  });

  it("不改入参、无 itemCount 时按 0 处理", () => {
    const src = [
      { id: 1, parentId: null, itemCount: 1 },
      { id: 2, parentId: 1 },
    ] as Array<{ id: number; parentId: number | null; itemCount?: number }>;
    const r = computeDescendantCounts(src);
    expect(src.find((x) => x.id === 1)!.itemCount).toBe(1); // source array untouched
    expect(r.find((x) => x.id === 1)!.descendantCount).toBe(1);
  });
});
