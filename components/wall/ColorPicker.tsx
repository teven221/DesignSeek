"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { COLOR_FAMILIES, type FamilyKey } from "@/lib/color-family";

// 主色筛选器（color-family-filter）：12 个颜色大类色板 + 自定义取色（原生取色器）
// 三态：null=全部 / family=大类 / hex=自定义具体色（走近距离感知匹配）

export type ColorFilter =
  | { mode: "family"; key: FamilyKey }
  | { mode: "hex"; hex: string }
  | null;

export function ColorPicker({
  value,
  onChange,
}: {
  value: ColorFilter;
  onChange: (v: ColorFilter) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        onClick={() => onChange(null)}
        className={cn(
          "flex-none rounded-full px-2.5 py-0.5 text-sm transition-colors duration-150",
          value === null
            ? "bg-accent-soft text-accent-ink"
            : "bg-muted text-muted-foreground hover:text-foreground"
        )}
        title="清除颜色筛选"
      >
        全部
      </button>
      {COLOR_FAMILIES.map((f) => (
        <button
          key={f.key}
          onClick={() => onChange({ mode: "family", key: f.key })}
          style={{ background: `var(${f.cssVar})` }}
          className={cn(
            "h-4 w-4 flex-none rounded-full border transition-transform hover:scale-110",
            value?.mode === "family" && value.key === f.key
              ? "border-accent ring-1 ring-accent"
              : "border-border"
          )}
          aria-label={`按${f.name}色系筛选`}
          title={`${f.name}色系`}
        />
      ))}
      {/* 自定义取色：值只在运行时产生，源码无裸色值 */}
      <input
        type="color"
        onChange={(e) => onChange({ mode: "hex", hex: e.target.value })}
        className="h-5 w-5 flex-none cursor-pointer rounded-xs border border-border bg-transparent p-0.5"
        aria-label="自定义颜色"
        title="自定义颜色"
      />
    </div>
  );
}
