// 标记色板（sync-tags-and-collection-icons D2）：标签与分类共用同一套预定义色。
// 限定 12 色而非自由取色：视觉统一、一眼可辨，且与条目主色筛选（oklch 自动提取）语义分开。
// 亮度取语义色 400 档：在深浅两套主题下都有足够对比。

export interface TagColor {
  key: string;
  label: string;
  hex: string;
}

export const TAG_COLORS: TagColor[] = [
  { key: "red", label: "红", hex: "#f87171" },
  { key: "orange", label: "橙", hex: "#fb923c" },
  { key: "amber", label: "琥珀", hex: "#fbbf24" },
  { key: "yellow", label: "黄", hex: "#facc15" },
  { key: "lime", label: "青柠", hex: "#a3e635" },
  { key: "green", label: "绿", hex: "#4ade80" },
  { key: "teal", label: "青", hex: "#2dd4bf" },
  { key: "sky", label: "天蓝", hex: "#38bdf8" },
  { key: "blue", label: "蓝", hex: "#60a5fa" },
  { key: "purple", label: "紫", hex: "#c084fc" },
  { key: "pink", label: "粉", hex: "#f472b6" },
  { key: "gray", label: "灰", hex: "#9ca3af" },
];

const VALID_HEXES = new Set(TAG_COLORS.map((c) => c.hex.toLowerCase()));

/** 服务端白名单校验：null 合法（未设置/清除），否则必须是色板内 hex */
export function isValidTagColor(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  return VALID_HEXES.has(value.toLowerCase());
}

export function getTagColorByHex(hex: string): TagColor | undefined {
  const lower = hex.toLowerCase();
  return TAG_COLORS.find((c) => c.hex.toLowerCase() === lower);
}
