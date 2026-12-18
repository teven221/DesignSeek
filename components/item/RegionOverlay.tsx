"use client";

import * as React from "react";
import { Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

// 图片区域标注叠加层（region-tags-and-tag-tree-drag task 3.1，design D4）：
// 坐标为相对原图的归一化值（0–1），叠加层与原图同尺寸（外层 inline-block 贴 img），
// 任意窗口尺寸/缩放比例等比折算不错位；框选模式：mousedown 拖出预览矩形 → 松手 prompt 命名 → POST；
// 非框选模式：常显已存区域（名称角标），hover 出改名/删除小按钮
// 区域数据由父组件（详情面板）持有并传入：右栏 chips 与图上标注共用一份状态

export interface Region {
  id: number;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Draft {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 屏幕坐标 → 相对叠加层的归一化坐标（clamp 到 0–1） */
function norm(
  rect: DOMRect,
  e: { clientX: number; clientY: number }
): [number, number] {
  const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
  const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
  return [nx, ny];
}

export function RegionOverlay({
  itemId,
  active,
  regions,
  highlightId,
  onRefresh,
  onDone,
}: {
  itemId: number;
  active: boolean;
  regions: Region[];
  /** 右栏 chip 悬浮高亮的区域 id（非框选模式只显示这一个区域框） */
  highlightId?: number | null;
  onRefresh: () => void;
  /** 有效框选结束（命名保存或取消）后回调：面板借此自动退出框选模式 */
  onDone?: () => void;
}) {
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);

  function onPointerDown(e: React.PointerEvent) {
    if (!active || e.button !== 0 || !boxRef.current) return;
    e.preventDefault();
    // 捕获指针：拖出图片范围后 move/up 仍派发到本层
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = norm(boxRef.current.getBoundingClientRect(), e);
    setDraft({ x0: x, y0: y, x1: x, y1: y });
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!draft || !boxRef.current) return;
    const [x, y] = norm(boxRef.current.getBoundingClientRect(), e);
    setDraft({ ...draft, x1: x, y1: y });
  }

  async function finishDraft() {
    if (!draft) return;
    const x = Math.min(draft.x0, draft.x1);
    const y = Math.min(draft.y0, draft.y1);
    const w = Math.abs(draft.x1 - draft.x0);
    const h = Math.abs(draft.y1 - draft.y0);
    setDraft(null);
    // 近似点选按无效框选拒绝（spec：w/h 过小不产生记录），不退出框选模式
    if (w < 0.02 || h < 0.02) return;
    // 有效框选结束：无论命名保存还是取消，都退出框选模式（onDone 由面板处理）
    const done = () => onDone?.();
    const label = window.prompt("区域名称（如：人物、狗）");
    if (!label || !label.trim()) {
      done();
      return;
    }
    const resp = await fetch(`/api/items/${itemId}/regions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: label.trim(), x, y, w, h }),
    });
    if (resp.ok) onRefresh();
    else window.alert((await resp.json().catch(() => ({}))).error ?? "保存失败");
    done();
  }

  async function rename(r: Region) {
    const label = window.prompt("重命名区域", r.label);
    if (!label || !label.trim() || label.trim() === r.label) return;
    const resp = await fetch(`/api/items/${itemId}/regions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regionId: r.id, label: label.trim() }),
    });
    if (resp.ok) onRefresh();
    else window.alert("重命名失败");
  }

  async function remove(r: Region) {
    if (!window.confirm(`删除区域「${r.label}」？`)) return;
    const resp = await fetch(`/api/items/${itemId}/regions?regionId=${r.id}`, {
      method: "DELETE",
    });
    if (resp.ok) onRefresh();
    else window.alert("删除失败");
  }

  return (
    // overflow-hidden 配合预览矩形的 9999px 投影：框选区域外变成半透明暗色，框内清晰可见
    <div
      ref={boxRef}
      className={cn(
        "absolute inset-0 overflow-hidden",
        active ? "cursor-crosshair" : "pointer-events-none"
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => void finishDraft()}
    >
      {/* 框选预览矩形：区域本身完全透明，四周盖半透明暗遮罩，不挡要框的内容 */}
      {draft && (
        <div
          aria-hidden
          className="absolute border-2 border-accent"
          style={{
            left: `${Math.min(draft.x0, draft.x1) * 100}%`,
            top: `${Math.min(draft.y0, draft.y1) * 100}%`,
            width: `${Math.abs(draft.x1 - draft.x0) * 100}%`,
            height: `${Math.abs(draft.y1 - draft.y0) * 100}%`,
            boxShadow: "0 0 0 9999px rgba(0,0,0,0.45)",
          }}
        />
      )}
      {/* 已存区域：默认全部隐藏；仅当右栏 chip 悬浮（highlightId 匹配）时显示该区域，
          细边框 + 名称角标，内部透明不遮内容 */}
      {regions
        .filter((r) => !active && r.id === highlightId)
        .map((r) => (
        <div
          key={r.id}
          className={cn(
            "group/region absolute",
            active ? "pointer-events-none" : "pointer-events-auto"
          )}
          style={{
            left: `${r.x * 100}%`,
            top: `${r.y * 100}%`,
            width: `${r.w * 100}%`,
            height: `${r.h * 100}%`,
          }}
        >
          <div className="h-full w-full rounded-xs border border-accent/80" />
          <span className="absolute left-0 top-0 flex max-w-full items-center gap-1 rounded-xs bg-accent px-1 text-[10px] leading-4 text-accent-foreground">
            <span className="truncate">{r.label}</span>
            <span className="hidden shrink-0 items-center gap-0.5 group-hover/region:flex">
              <button
                type="button"
                onClick={() => void rename(r)}
                aria-label={`重命名区域 ${r.label}`}
                className="rounded-xs p-0.5 hover:bg-black/20"
              >
                <Pencil className="h-2.5 w-2.5" />
              </button>
              <button
                type="button"
                onClick={() => void remove(r)}
                aria-label={`删除区域 ${r.label}`}
                className="rounded-xs p-0.5 hover:bg-black/20"
              >
                <Trash2 className="h-2.5 w-2.5" />
              </button>
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}
