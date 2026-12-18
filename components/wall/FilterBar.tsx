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

// Filter dropdown row: color / import date / type / size.
// Hand-rolled lightweight popover: trigger button + absolutely positioned
// panel, closes on outside click or Esc, one instance open at a time.
// The root must NOT use overflow-x-auto: a scroll container clips the panels.

interface DropdownProps {
  id: string;
  openId: string | null;
  onOpenChange: (id: string | null) => void;
  icon: React.ReactNode;
  label: string;
  activeCount: number;
  /** Color dot on the trigger (shows the current filter color) */
  dotColor?: string | null;
  children: React.ReactNode;
  /** Panel width class (default w-52) */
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

/** Option row inside a panel (checkbox style; shared by single/multi-select) */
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

// ---------- Main component ----------

export interface FilterBarProps {
  openId: string | null;
  onOpenChange: (id: string | null) => void;
  // Color (12 families + custom picker)
  color: ColorFilter;
  onColorChange: (v: ColorFilter) => void;
  // Import date (single choice)
  datePreset: DatePreset | null;
  onDatePresetChange: (v: DatePreset | null) => void;
  // Format (multi-select)
  formats: FormatKey[];
  onFormatsChange: (v: FormatKey[]) => void;
  // Size (mutually exclusive bands)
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

/** Toggle helper for multi-select dimensions */
function toggleValue<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function FilterBar(props: FilterBarProps) {
  const { openId, onOpenChange } = props;
  // Trigger dot: families use their CSS variable, custom uses the actual hex
  const dotColor =
    props.color?.mode === "hex"
      ? props.color.hex
      : props.color?.mode === "family"
        ? `var(--family-${props.color.key})`
        : null;

  return (
    /* No overflow on the root: panels render below; the four dropdowns never overflow horizontally */
    <div className="flex items-center gap-1.5">
      {/* Color: 12-family palette + custom picker */}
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

      {/* Import date (single choice) */}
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

      {/* Format (multi-select) */}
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

      {/* File size (mutually exclusive bands) */}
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
