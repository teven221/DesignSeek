"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { TagRow } from "@/lib/types";

// 打标输入自动补全（sync-tags-and-collection-icons task 3.3，design D7）：
// 数据源 = 侧栏已有的全量标签列表（无新请求）；匹配「名称包含当前光标所在段」的前 8 个；
// ↑↓ 移动、Enter 选中、Esc 关闭；选中替换当前逗号段，光标落段末

interface TagAutoCompleteProps {
  value: string;
  onChange: (v: string) => void;
  allTags: TagRow[];
  placeholder?: string;
  id?: string;
  disabled?: boolean;
}

/** 找到光标所在逗号段的 [start, end) 区间 */
function currentSegment(value: string, caret: number): [number, number] {
  const start = value.lastIndexOf(",", Math.max(0, caret - 1)) + 1;
  let end = value.indexOf(",", caret);
  if (end === -1) end = value.length;
  return [start, end];
}

export function TagAutoComplete({
  value,
  onChange,
  allTags,
  placeholder,
  id,
  disabled,
}: TagAutoCompleteProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const [segment, setSegment] = React.useState<[number, number]>([0, 0]);
  const [query, setQuery] = React.useState("");

  const matches = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return allTags.filter((t) => t.name.toLowerCase().includes(q)).slice(0, 8);
  }, [allTags, query]);

  // 重名关联提醒（用户反馈）：光标段精确命中已有标签时提示，避免用户以为在新建
  const exactHit = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return allTags.find((t) => t.name.toLowerCase() === q) ?? null;
  }, [allTags, query]);

  const refreshSegment = () => {
    const input = inputRef.current;
    if (!input) return;
    const caret = input.selectionStart ?? value.length;
    const seg = currentSegment(value, caret);
    setSegment(seg);
    setQuery(value.slice(seg[0], seg[1]));
    setActive(0);
  };

  const apply = (name: string) => {
    const next = value.slice(0, segment[0]) + name + value.slice(segment[1]);
    const pad =
      next.length > segment[0] + name.length && next[segment[0] + name.length] !== ","
        ? ","
        : "";
    const inserted = next.slice(0, segment[0] + name.length) + pad + next.slice(segment[0] + name.length);
    onChange(inserted);
    setOpen(false);
    // 光标落到替换段末尾（含补上的逗号）
    requestAnimationFrame(() => {
      const pos = segment[0] + name.length + pad.length;
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(pos, pos);
    });
  };

  return (
    <div className="relative">
      <Input
        ref={inputRef}
        id={id}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          const caret = e.target.selectionStart ?? e.target.value.length;
          const seg = currentSegment(e.target.value, caret);
          setSegment(seg);
          setQuery(e.target.value.slice(seg[0], seg[1]));
          setActive(0);
          setOpen(true);
        }}
        onFocus={refreshSegment}
        onBlur={() => {
          // 延迟关闭，让下拉项的 mousedown 先触发
          window.setTimeout(() => setOpen(false), 120);
        }}
        onKeyDown={(e) => {
          if (!open || matches.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % matches.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a - 1 + matches.length) % matches.length);
          } else if (e.key === "Enter" && matches[active]) {
            e.preventDefault();
            apply(matches[active].name);
          } else if (e.key === "Escape") {
            setOpen(false);
            // 拦住原生冒泡：下拉开着时 Esc 只关下拉，不触发 Dialog 的 window 级 Esc（误关整个弹窗）
            e.stopPropagation();
          }
        }}
      />
      {/* 重名提醒：输入的段精确等于已有标签名时显示（下拉关闭后仍可见） */}
      {exactHit && !open && (
        <p className="mt-1 text-xs text-accent">
          「{exactHit.name}」已存在，将关联到该标签（不会新建）
        </p>
      )}
      {open && matches.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-52 w-full overflow-auto rounded-xs border border-border bg-popover py-1 text-sm shadow-lg">
          {matches.map((t, i) => {
            const lower = t.name.toLowerCase();
            const idx = lower.indexOf(query.trim().toLowerCase());
            const head = idx > 0 ? t.name.slice(0, idx) : "";
            const hit = idx >= 0 ? t.name.slice(idx, idx + query.trim().length) : "";
            const tail = idx >= 0 ? t.name.slice(idx + query.trim().length) : t.name;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    apply(t.name);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    "flex w-full items-center justify-between px-3 py-1.5 text-left",
                    i === active ? "bg-secondary" : ""
                  )}
                >
                  <span className="flex min-w-0 items-center gap-1.5 truncate">
                    {t.color && (
                      <span aria-hidden style={{ color: t.color }}>
                        ●
                      </span>
                    )}
                    <span className="truncate">
                      {head}
                      <span className="font-medium text-accent">{hit}</span>
                      {tail}
                    </span>
                  </span>
                  <span className="ml-2 shrink-0 text-xs text-muted-foreground">
                    {t.count}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
