"use client";

import * as React from "react";
import { ChevronDown, Clock, HardDrive, Image as ImageIcon, Palette } from "lucide-react";
import { cn } from "@/lib/utils";
import { ColorPicker, type ColorFilter } from "./ColorPicker";
import {
  DATE_PRESETS,
  FORMAT_MIMES,
  FILE_SIZE_BANDS,
  type DatePreset,
  type FormatKey,
  type FileSizeKey,
} from "@/lib/filters";

// 顶栏第二行筛选下拉条（filter-dims-v2）：颜色 / 导入时间 / 类型 / 大小 四个下拉。
// 手写轻量 Popover——触发钮 + 绝对定位面板，点外部/Esc 关闭，单实例展开。
// 注意：根容器绝不能用 overflow-x-auto（横向溢出时成为滚动容器会把面板裁剪掉，窄窗口「点不开」的根因）。

interface DropdownProps {
  id: string;
  openId: string | null;
  onOpenChange: (id: string | null) => void;
  icon: React.ReactNode;
  label: string;
  activeCount: number;
  /** 触发钮左侧色点（颜色下拉用当前筛选色显示） */
  dotColor?: string | null;
  children: React.ReactNode;
  /** 面板宽度 class（默认 w-52） */
  panelClass?: string;
}

function FilterDropdown({
  id,
  openId,
  onOpenChange,
  icon,
  label,
  activeCount,
  dotColor,
  children,
  panelClass,
}: DropdownProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const open = openId === id;

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onOpenChange(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(null);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => onOpenChange(open ? null : id)}
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-sm transition-colors duration-150",
          activeCount > 0
            ? "bg-accent-soft text-accent-ink"
            : "text-muted-foreground hover:bg-muted hover:text-foreground"
        )}
        title={`${label}筛选`}
      >
        {dotColor ? (
          <span aria-hidden className="h-3 w-3 rounded-full border border-border" style={{ background: dotColor }} />
        ) : (
          <span aria-hidden className="[&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</span>
        )}
        {label}
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 opacity-60 transition-transform duration-150",
            open && "rotate-180"
          )}
        />
        {activeCount > 0 && (
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-ink px-1 text-[10px] font-medium leading-none text-white">
            {activeCount}
          </span>
        )}
      </button>
      {open && (
        <div
          className={cn(
            "pop-in absolute left-0 top-full z-50 mt-1 rounded-lg bg-card p-2 shadow-lg",
            panelClass ?? "w-52"
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** 面板内选项行（checkbox 样式；单选/多选共用） */
function OptionRow({
  label,
  checked,
  onClick,
}: {
  label: string;
  checked: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors duration-150",
        checked ? "bg-accent-soft text-accent-ink" : "text-foreground/80 hover:bg-muted hover:text-foreground"
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex h-4 w-4 items-center justify-center rounded-xs border",
          checked ? "border-accent-ink bg-accent-ink text-white" : "border-border"
        )}
      >
        {checked && <span className="text-[10px] leading-none">✓</span>}
      </span>
      {label}
    </button>
  );
}

function panelFooter(onClear: () => void, hasValue: boolean) {
  if (!hasValue) return null;
  return (
    <div className="mt-1.5">
      <button
        type="button"
        onClick={onClear}
        className="w-full rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-accent-ink"
      >
        清空本维度
      </button>
    </div>
  );
}

// ---------- 主组件 ----------

export interface FilterBarProps {
  openId: string | null;
  onOpenChange: (id: string | null) => void;
  // 颜色（12 大类 + 自定义取色）
  color: ColorFilter;
  onColorChange: (v: ColorFilter) => void;
  // 导入时间（单选：今日/本周/本月）
  datePreset: DatePreset | null;
  onDatePresetChange: (v: DatePreset | null) => void;
  // 类型（多选）
  formats: FormatKey[];
  onFormatsChange: (v: FormatKey[]) => void;
  // 大小（多选互斥区间：≤1MB / 1~10MB / 10~50MB / >50MB）
  fileSizes: FileSizeKey[];
  onFileSizesChange: (v: FileSizeKey[]) => void;
}

const FORMAT_LABELS: Record<FormatKey, string> = {
  png: "PNG",
  jpeg: "JPEG",
  webp: "WebP",
  gif: "GIF",
  avif: "AVIF",
  svg: "SVG",
};

/** 多选维度 toggle 辅助 */
function toggleValue<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function FilterBar(props: FilterBarProps) {
  const { openId, onOpenChange } = props;
  // 颜色下拉触发钮的当前色点：大类用代表色变量，自定义用实际色值
  const dotColor =
    props.color?.mode === "hex"
      ? props.color.hex
      : props.color?.mode === "family"
        ? `var(--family-${props.color.key})`
        : null;

  return (
    /* 根容器不加 overflow：面板向下溢出展示，横向 4 个下拉不会溢出（filter-dims-v2 design D1） */
    <div className="flex items-center gap-1.5">
      {/* 颜色：弹出 12 大类色板 + 自定义取色 */}
      <FilterDropdown
        id="color"
        openId={openId}
        onOpenChange={onOpenChange}
        icon={<Palette />}
        label="颜色"
        activeCount={props.color ? 1 : 0}
        dotColor={dotColor}
        panelClass="w-64"
      >
        <ColorPicker value={props.color} onChange={props.onColorChange} />
      </FilterDropdown>

      {/* 导入时间（单选：今日/本周/本月） */}
      <FilterDropdown
        id="date"
        openId={openId}
        onOpenChange={onOpenChange}
        icon={<Clock />}
        label="导入时间"
        activeCount={props.datePreset ? 1 : 0}
      >
        {(Object.keys(DATE_PRESETS) as DatePreset[]).map((k) => (
          <OptionRow
            key={k}
            label={DATE_PRESETS[k].label}
            checked={props.datePreset === k}
            onClick={() => props.onDatePresetChange(props.datePreset === k ? null : k)}
          />
        ))}
        {panelFooter(() => props.onDatePresetChange(null), props.datePreset != null)}
      </FilterDropdown>

      {/* 类型（多选） */}
      <FilterDropdown
        id="format"
        openId={openId}
        onOpenChange={onOpenChange}
        icon={<ImageIcon />}
        label="类型"
        activeCount={props.formats.length}
      >
        {(Object.keys(FORMAT_MIMES) as FormatKey[]).map((k) => (
          <OptionRow
            key={k}
            label={FORMAT_LABELS[k]}
            checked={props.formats.includes(k)}
            onClick={() => props.onFormatsChange(toggleValue(props.formats, k))}
          />
        ))}
        {panelFooter(() => props.onFormatsChange([]), props.formats.length > 0)}
      </FilterDropdown>

      {/* 文件大小（多选互斥区间：≤1MB / 1~10MB / 10~50MB / >50MB） */}
      <FilterDropdown
        id="filesize"
        openId={openId}
        onOpenChange={onOpenChange}
        icon={<HardDrive />}
        label="文件大小"
        activeCount={props.fileSizes.length}
      >
        {(Object.keys(FILE_SIZE_BANDS) as FileSizeKey[]).map((k) => (
          <OptionRow
            key={k}
            label={FILE_SIZE_BANDS[k].label}
            checked={props.fileSizes.includes(k)}
            onClick={() => props.onFileSizesChange(toggleValue(props.fileSizes, k))}
          />
        ))}
        {panelFooter(() => props.onFileSizesChange([]), props.fileSizes.length > 0)}
      </FilterDropdown>
    </div>
  );
}
