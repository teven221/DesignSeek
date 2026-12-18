// Collection tree shared utilities
// One pure-function implementation shared by frontend ancestor checks and backend cycle checks / subtree counts

export interface FlatCollection {
  id: number;
  parentId: number | null;
  itemCount?: number;
}

/** Walk up parentId to check whether candidate is a descendant of ancestor (strict: candidate !== ancestor) */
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

/** Subtree counts: accumulate itemCount from leaves to roots, returns a new array with descendantCount (input untouched) */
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
  // Accumulate from leaves to roots: deeper rows first
  for (const r of [...out].sort((a, b) => depth.get(b.id)! - depth.get(a.id)!)) {
    if (r.parentId != null) {
      const p = byId.get(r.parentId);
      if (p) p.descendantCount += r.descendantCount;
    }
  }
  return out;
}
