"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { COLOR_FAMILIES, type FamilyKey } from "@/lib/color-family";

// Dominant color filter: 12 color-family swatches + custom color (native picker)
// Three states: null=all / family=one family / hex=custom exact color (matched by perceptual distance)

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
      {/* Custom color: the value only appears at runtime, no raw color in source */}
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
