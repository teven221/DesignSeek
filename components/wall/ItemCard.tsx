"use client";

/* eslint-disable @next/next/no-img-element */
import * as React from "react";
import { Check } from "lucide-react";
import type { ItemSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DRAG_ITEM_TYPE } from "./CollectionTree";

// 图墙卡片：瀑布流单元 + 悬停元数据（含入库时间，task 3.7）+ 多选框（批量收藏/删除用）
// 拖拽源（task 4.1）：dragstart 写入 DRAG_ITEM_TYPE；多选状态下拖一张 = 拖全部选中
// 点击卡片本体 = 在图墙右侧打开详情面板（不跳路由，onOpen 由壳层提供）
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
  /** 点击卡片本体：打开右侧详情面板 */
  onOpen?: (id: number) => void;
  /** 卡片右上角附加操作（如移出分类） */
  action?: React.ReactNode;
  /** 本次拖拽携带的条目 id（多选时为全部选中项，否则为单张） */
  dragIds?: number[];
  /** dragstart 时回传给壳，drop 到侧栏分类时读取 */
  onDragIds?: (ids: number[]) => void;
  /** 分类范围内且无筛选时允许拖拽排序（task 3.5） */
  reorderable?: boolean;
  /** 拖放目标：把被拖条目插到本卡片之前 */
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
          // 内部数据解析失败则忽略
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
        {/* 用入库宽高预留位，避免懒加载时瀑布流塌陷；hover 微缩放（站酷卡片动效） */}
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
          {/* 入库时间（task 3.7，spec 范围浏览/卡片时间展示）：精确到分 */}
          <p className="truncate text-[10px] tabular-nums text-muted-foreground">
            {item.createdAt.slice(0, 16).replace("T", " ")}
          </p>
          {item.tags.length > 0 && (
            <p className="mt-0.5 truncate text-[10px] text-accent">
              {/* 标签带色点（sync-tags-and-collection-icons task 3.6）：色点用标签自身颜色 */}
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
