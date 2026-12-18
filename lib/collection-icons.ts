import {
  Aperture,
  Award,
  BookOpen,
  Bookmark,
  Box,
  Brush,
  Camera,
  Compass,
  Component,
  Crown,
  Shapes,
  Diamond,
  Eye,
  Film,
  FolderOpen,
  Frame,
  Gamepad2,
  Gem,
  Gift,
  Globe,
  Grid3x3,
  Hash,
  Heart,
  Home,
  Image,
  Lamp,
  LayoutDashboard,
  LayoutTemplate,
  Layers,
  Lightbulb,
  Music,
  Palette,
  PenTool,
  Puzzle,
  Rocket,
  Scissors,
  Sparkles,
  SquareStack,
  Star,
  Sticker,
  SwatchBook,
  Type,
  Wand2,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

// Collection icon whitelist: ~40 design-related outline icons.
// The icon column stores a key; the frontend renders by key; unknown keys fall back to Folder.

export interface CollectionIconDef {
  key: string;
  label: string;
  icon: LucideIcon;
}

export const COLLECTION_ICONS: CollectionIconDef[] = [
  { key: "palette", label: "色板", icon: Palette },
  { key: "swatchbook", label: "色卡", icon: SwatchBook },
  { key: "brush", label: "画笔", icon: Brush },
  { key: "pentool", label: "钢笔", icon: PenTool },
  { key: "scissors", label: "裁剪", icon: Scissors },
  { key: "type", label: "字体", icon: Type },
  { key: "grid", label: "网格", icon: Grid3x3 },
  { key: "layout", label: "布局", icon: LayoutTemplate },
  { key: "dashboard", label: "仪表盘", icon: LayoutDashboard },
  { key: "layers", label: "图层", icon: Layers },
  { key: "image", label: "图片", icon: Image },
  { key: "frame", label: "画框", icon: Frame },
  { key: "camera", label: "相机", icon: Camera },
  { key: "aperture", label: "光圈", icon: Aperture },
  { key: "film", label: "影片", icon: Film },
  { key: "shapes", label: "形状", icon: Shapes },
  { key: "component", label: "组件", icon: Component },
  { key: "squarestack", label: "叠层", icon: SquareStack },
  { key: "sparkles", label: "闪耀", icon: Sparkles },
  { key: "wand", label: "魔棒", icon: Wand2 },
  { key: "lightbulb", label: "灵感", icon: Lightbulb },
  { key: "lamp", label: "台灯", icon: Lamp },
  { key: "rocket", label: "火箭", icon: Rocket },
  { key: "compass", label: "指南针", icon: Compass },
  { key: "eye", label: "视觉", icon: Eye },
  { key: "zap", label: "闪电", icon: Zap },
  { key: "gem", label: "宝石", icon: Gem },
  { key: "diamond", label: "钻石", icon: Diamond },
  { key: "crown", label: "皇冠", icon: Crown },
  { key: "award", label: "奖章", icon: Award },
  { key: "star", label: "星形", icon: Star },
  { key: "heart", label: "喜欢", icon: Heart },
  { key: "bookmark", label: "书签", icon: Bookmark },
  { key: "bookopen", label: "画册", icon: BookOpen },
  { key: "sticker", label: "贴纸", icon: Sticker },
  { key: "puzzle", label: "拼图", icon: Puzzle },
  { key: "box", label: "盒子", icon: Box },
  { key: "gift", label: "礼物", icon: Gift },
  { key: "folderopen", label: "文件夹", icon: FolderOpen },
  { key: "globe", label: "地球", icon: Globe },
  { key: "home", label: "主页", icon: Home },
  { key: "music", label: "音乐", icon: Music },
  { key: "gamepad", label: "游戏", icon: Gamepad2 },
  { key: "hash", label: "井号", icon: Hash },
];

const VALID_KEYS = new Set(COLLECTION_ICONS.map((c) => c.key));

/** Server-side whitelist validation: null is valid (unset/clear), otherwise must be a whitelisted key */
export function isValidCollectionIcon(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  return VALID_KEYS.has(value);
}

export function getCollectionIcon(key: string | null | undefined): LucideIcon | undefined {
  if (!key) return undefined;
  return COLLECTION_ICONS.find((c) => c.key === key)?.icon;
}
