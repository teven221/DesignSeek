// Tag palette: tags and collections share one predefined color set.
// Limited to 12 colors instead of free picking: visually consistent, and semantically separate from item dominant-color filtering (oklch auto-extraction).
// Brightness at the 400 shade: enough contrast in both light and dark themes.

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

/** Server-side whitelist validation: null is valid (unset/clear), otherwise must be a palette hex */
export function isValidTagColor(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  return VALID_HEXES.has(value.toLowerCase());
}

export function getTagColorByHex(hex: string): TagColor | undefined {
  const lower = hex.toLowerCase();
  return TAG_COLORS.find((c) => c.hex.toLowerCase() === lower);
}
