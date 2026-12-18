"use client";

import * as React from "react";
import { Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

// Region annotation overlay:
// Coords are normalized (0-1) relative to the original image; the overlay matches the image size (parent inline-block wrapping the img),
// so it scales correctly at any window size; box mode: drag a preview rect, then prompt for a name and POST;
// non-box mode: show the highlighted region with a name badge and hover rename/delete buttons
// Region data is owned by the parent (detail panel); sidebar chips and image annotations share one state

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

/** Screen coords -> normalized coords relative to the overlay (clamped to 0-1) */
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
  /** Region id highlighted by a hovering sidebar chip (only this box shows in non-box mode) */
  highlightId?: number | null;
  onRefresh: () => void;
  /** Called after a valid box selection ends (saved or cancelled): the panel exits box mode */
  onDone?: () => void;
}) {
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);

  function onPointerDown(e: React.PointerEvent) {
    if (!active || e.button !== 0 || !boxRef.current) return;
    e.preventDefault();
    // Capture the pointer: move/up still dispatch to this layer outside the image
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
    // Tiny selections are rejected as invalid (no record for too-small w/h) and box mode stays on
    if (w < 0.02 || h < 0.02) return;
    // Valid selection ended: exit box mode whether saved or cancelled (handled via onDone)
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
    // overflow-hidden plus the preview rect's 9999px shadow dims everything outside the selection while inside stays clear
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
      {/* Box selection preview rect: fully transparent inside, semi-transparent dark mask outside */}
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
      {/* Saved regions hidden by default; shown only while a sidebar chip hovers (highlightId match),
          thin border + name badge, transparent inside */}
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
