"use client";

/* eslint-disable @next/next/no-img-element */
import * as React from "react";
import { Check } from "lucide-react";
import type { ItemSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DRAG_ITEM_TYPE } from "./CollectionTree";

// Wall card: masonry unit + hover metadata (with created time) + multi-select checkbox (for bulk collect/delete)
// Drag source: dragstart writes DRAG_ITEM_TYPE; when multi-selected, dragging one drags all selected
// Clicking the card opens the detail panel on the wall's right side (no route change, onOpen provided by the shell)
export function ItemCard({
  item,
  selected,
  onToggleSelect,
  onOpen,
  action,
  dragIds,
  onDragIds,
  reorderable,
  onReorderDrop,
}: {
  item: ItemSummary;
  selected?: boolean;
  onToggleSelect?: () => void;
  /** Click the card body: open the right-side detail panel */
  onOpen?: (id: number) => void;
  /** Extra action at the card's top-right (e.g. remove from collection) */
  action?: React.ReactNode;
  /** Item ids carried by this drag (all selected when multi-selected, otherwise single) */
  dragIds?: number[];
  /** Reported to the shell on dragstart, read when dropped onto a sidebar collection */
  onDragIds?: (ids: number[]) => void;
  /** Reordering allowed only within a collection and without active filters */
  reorderable?: boolean;
  /** Drop target: insert dragged items before this card */
  onReorderDrop?: (draggedIds: number[]) => void;
}) {
  const [dropBefore, setDropBefore] = React.useState(false);
  const ids = dragIds && dragIds.length > 0 ? dragIds : [item.id];

  return (
    <div
      className="group relative mb-3 break-inside-avoid"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_ITEM_TYPE, JSON.stringify(ids));
        e.dataTransfer.effectAllowed = "copyMove";
        onDragIds?.(ids);
      }}
      onDragOver={(e) => {
        if (reorderable && e.dataTransfer.types.includes(DRAG_ITEM_TYPE)) {
          e.preventDefault();
          e.stopPropagation();
          setDropBefore(true);
        }
      }}
      onDragLeave={() => setDropBefore(false)}
      onDrop={(e) => {
        if (!reorderable || !e.dataTransfer.types.includes(DRAG_ITEM_TYPE))
          return;
        e.preventDefault();
        e.stopPropagation();
        setDropBefore(false);
        try {
          const dragged = JSON.parse(
            e.dataTransfer.getData(DRAG_ITEM_TYPE)
          ) as number[];
          if (Array.isArray(dragged) && dragged.length > 0)
            onReorderDrop?.(dragged);
        } catch {
          // Ignore malformed internal drag data
        }
      }}
    >
      {dropBefore && (
        <div className="absolute inset-x-0 -top-1.5 z-10 h-0.5 bg-accent" />
      )}
      <button
        type="button"
        onClick={() => onOpen?.(item.id)}
        className="block w-full cursor-pointer overflow-hidden rounded-md bg-surface-3 text-left shadow-sm transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md"
      >
        {/* Reserve space with ingest width/height to avoid masonry collapse during lazy load; subtle hover zoom */}
        <img
          src={item.thumbUrl}
          alt={item.title || `素材 #${item.id}`}
          draggable={false}
          className="w-full object-cover select-none transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          style={
            item.width && item.height
              ? { aspectRatio: `${item.width} / ${item.height}` }
              : { aspectRatio: "4 / 3" }
          }
          loading="lazy"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-background/85 px-2 py-1.5 opacity-0 backdrop-blur transition-opacity group-hover:opacity-100">
          <p className="truncate text-xs">{item.title || `素材 #${item.id}`}</p>
          <p className="truncate text-[10px] text-muted-foreground">
            {item.source}
            {item.width && item.height ? ` · ${item.width}×${item.height}` : ""}
          </p>
          {/* Created time, precise to the minute */}
          <p className="truncate text-[10px] tabular-nums text-muted-foreground">
            {item.createdAt.slice(0, 16).replace("T", " ")}
          </p>
          {item.tags.length > 0 && (
            <p className="mt-0.5 truncate text-[10px] text-accent">
              {/* Tags with color dots using each tag's own color */}
              {item.tags.slice(0, 4).map((t, i) => (
                <span key={t.id}>
                  {i > 0 && " / "}
                  {t.color && (
                    <span style={{ color: t.color }} aria-hidden>
                      ●{" "}
                    </span>
                  )}
                  {t.name}
                </span>
              ))}
            </p>
          )}
        </div>
      </button>

      {onToggleSelect && (
        <button
          onClick={onToggleSelect}
          className={cn(
            "absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-xs border opacity-0 transition-opacity group-hover:opacity-100",
            selected
              ? "border-accent bg-accent text-accent-foreground opacity-100"
              : "border-border bg-background/80"
          )}
          aria-label={selected ? "取消选择" : "选择"}
        >
          {selected && <Check className="h-3.5 w-3.5" />}
        </button>
      )}

      {action && (
        <div className="absolute right-1.5 top-1.5 opacity-0 transition-opacity group-hover:opacity-100">
          {action}
        </div>
      )}
    </div>
  );
}
