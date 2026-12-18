// 分类树共享工具（upgrade-collections-gallery-browse task 2.5）
// 前端祖先校验与后端环校验、子树计数共用同一份纯函数实现

export interface FlatCollection {
  id: number;
  parentId: number | null;
  itemCount?: number;
}

/** 沿 parentId 上行判断 candidate 是否为 ancestor 的后代（严格：candidate !== ancestor 不自判） */
export function isDescendantOf(
  flat: Array<{ id: number; parentId: number | null }>,
  ancestorId: number,
  candidateId: number
): boolean {
  const byId = new Map(flat.map((c) => [c.id, c.parentId]));
  let cur: number | null = byId.get(candidateId) ?? null;
  for (let i = 0; i < 100 && cur != null; i++) {
    if (cur === ancestorId) return true;
    cur = byId.get(cur) ?? null;
  }
  return false;
}

/** 子树计数：直接计数（itemCount）自叶向根累加，返回带 descendantCount 的新数组（不改入参） */
export function computeDescendantCounts<T extends FlatCollection>(
  rows: T[]
): Array<T & { descendantCount: number }> {
  const out = rows.map((r) => ({ ...r, descendantCount: r.itemCount ?? 0 }));
  const byId = new Map(out.map((r) => [r.id, r]));
  const depth = new Map<number, number>();
  const depthOf = (id: number): number => {
    if (depth.has(id)) return depth.get(id)!;
    const r = byId.get(id);
    const d = !r || r.parentId == null ? 0 : depthOf(r.parentId) + 1;
    depth.set(id, d);
    return d;
  };
  for (const r of out) depthOf(r.id);
  // 自叶向根累加：更深的行先处理
  for (const r of [...out].sort((a, b) => depth.get(b.id)! - depth.get(a.id)!)) {
    if (r.parentId != null) {
      const p = byId.get(r.parentId);
      if (p) p.descendantCount += r.descendantCount;
    }
  }
  return out;
}
