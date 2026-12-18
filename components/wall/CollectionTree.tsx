"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Images,
  Inbox,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { CollectionRow } from "@/lib/types";
import { isDescendantOf } from "@/lib/collection-tree";
import { getCollectionIcon } from "@/lib/collection-icons";
import { Palette } from "lucide-react";
import { CollectionAppearanceDialog } from "./CollectionAppearanceDialog";

// 分类树（upgrade-collections-gallery-browse task 3.2/3.3/4.2/4.3 + 用户反馈重做）：
// 「全部 / 未分类」常驻节点 + 可展开树；卡片拖入归类（application/x-desginseek-items）；
// 分类节点拖拽：上/下边缘 = 插入线排序（子分类拖到顶层条目边缘 = 移出母集），
// 中间 = 嵌入为子分类；原来的「拖到此处移到顶层」投放区已删除（命中区太小易失灵）。
// 展开状态存 localStorage

const EXPAND_KEY = "desginseek-collection-tree-expanded";

export const DRAG_ITEM_TYPE = "application/x-desginseek-items";
export const DRAG_COLLECTION_TYPE = "application/x-desginseek-collection";

interface TreeNodeProps {
  node: CollectionRow;
  children: Map<number | null, CollectionRow[]>;
  scope: string;
  expanded: Set<number>;
  onToggle: (id: number) => void;
  onScopeChange: (v: string) => void;
  onCreateChild: (parentId: number) => void;
  onRename: (c: CollectionRow) => void;
  onDelete: (c: CollectionRow) => void;
  /** newParent = null 回顶层；sortOrder 提供时为同级插入位（task 4.3） */
  onMoveCollection: (
    id: number,
    newParent: number | null,
    sortOrder?: number
  ) => void;
  dropItemsRef: React.MutableRefObject<number[]>;
  dropCollectionRef: React.MutableRefObject<number | null>;
  onAssignItems: (collectionId: number) => void;
  onChanged: () => void;
  /** 打开「换外观」弹层（sync-tags-and-collection-icons task 4.2） */
  onAppearance: (c: CollectionRow) => void;
  depth: number;
}

function TreeNode(props: TreeNodeProps) {
  const {
    node,
    children,
    scope,
    expanded,
    onToggle,
    onScopeChange,
    onCreateChild,
    onRename,
    onDelete,
    onMoveCollection,
    dropItemsRef,
    dropCollectionRef,
    onAssignItems,
    onChanged,
    onAppearance,
    depth,
  } = props;
  const nodeScope = String(node.id);
  const active = scope === nodeScope;
  const hasChildren = (children.get(node.id) ?? []).length > 0;
  const isOpen = expanded.has(node.id);

  // drop 高亮：按拖源与落点区分（用户反馈重做）——
  // 卡片拖入 = 整行框高亮；分类拖到上/下边缘 = 插入线（排序）；拖到中间 = 嵌入为子分类
  const [dropKind, setDropKind] = React.useState<
    "item" | "in" | "before" | "after" | null
  >(null);

  function dragOverKind(e: React.DragEvent): "item" | "in" | "before" | "after" | null {
    const arr = Array.from(e.dataTransfer.types);
    if (arr.includes(DRAG_ITEM_TYPE)) return "item";
    if (!arr.includes(DRAG_COLLECTION_TYPE)) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientY - rect.top) / rect.height;
    if (ratio < 1 / 3) return "before";
    if (ratio > 2 / 3) return "after";
    return "in";
  }

  /**
   * 边缘插入的排序权重：取插入点两侧兄弟的均值（sort_order 是浮点，可无限细分）；
   * 没有前/后兄弟时退回 ±5（间断数值法）。排除被拖者自身，跨父移动时参考位不失真
   */
  function insertSortOrder(pos: "before" | "after"): number {
    const siblings = (children.get(node.parentId) ?? []).filter(
      (c) => c.id !== dropCollectionRef.current
    );
    const idx = siblings.findIndex((c) => c.id === node.id);
    if (pos === "before") {
      const prev = idx > 0 ? siblings[idx - 1].sortOrder : null;
      return prev != null ? (prev + node.sortOrder) / 2 : node.sortOrder - 5;
    }
    const next =
      idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1].sortOrder : null;
    return next != null ? (node.sortOrder + next) / 2 : node.sortOrder + 5;
  }

  return (
    <li>
      <div
        className={`group side-row relative flex items-center rounded-md ${
          dropKind === "item"
            ? "bg-accent-soft ring-1 ring-accent"
            : dropKind === "in"
              ? "bg-secondary ring-1 ring-accent"
              : active
                ? "bg-accent-soft"
                : ""
        }`}
        style={{ paddingLeft: depth * 12 }}
        onDragOver={(e) => {
          const kind = dragOverKind(e);
          // 归属规则：卡片只能拖入叶子分类（无子分类）；母集仅作查看聚合入口，拖入不响应
          if (kind === "item" && hasChildren) return;
          if (kind) {
            e.preventDefault();
            e.stopPropagation();
            setDropKind(kind);
          }
        }}
        onDragLeave={() => setDropKind(null)}
        onDrop={(e) => {
          const kind = dragOverKind(e);
          if (!kind) return;
          e.preventDefault();
          e.stopPropagation();
          setDropKind(null);
          if (kind === "item") {
            // 卡片拖入 = 批量加入（task 4.2）；母集（含子分类）不直接收图，与详情勾选同一规则
            if (hasChildren) return;
            if (dropItemsRef.current.length > 0) onAssignItems(node.id);
          } else if (kind === "in") {
            // 分类拖到中间 = 嵌入为它的子分类（task 4.3）
            const dragId = dropCollectionRef.current;
            if (dragId == null || dragId === node.id) return;
            onMoveCollection(dragId, node.id);
          } else {
            // 分类拖到上/下边缘 = 插入线排序（含子分类拖到顶层条目边缘 = 移出母集）
            const dragId = dropCollectionRef.current;
            if (dragId == null || dragId === node.id) return;
            onMoveCollection(dragId, node.parentId, insertSortOrder(kind));
          }
        }}
      >
        {dropKind === "before" && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-1 top-0 z-10 h-0.5 rounded-full bg-accent"
          />
        )}
        {dropKind === "after" && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-1 bottom-0 z-10 h-0.5 rounded-full bg-accent"
          />
        )}
        <button
          onClick={() => hasChildren && onToggle(node.id)}
          className="flex h-5 w-5 shrink-0 items-center justify-center text-muted-foreground"
          aria-label={hasChildren ? (isOpen ? "折叠" : "展开") : undefined}
        >
          {hasChildren ? (
            isOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )
          ) : null}
        </button>
        <button
          onClick={() => onScopeChange(nodeScope)}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG_COLLECTION_TYPE, String(node.id));
            e.dataTransfer.effectAllowed = "move";
            // drop 端读取被拖分类 id（dropCollectionRef 与 dataTransfer 双通道）
            dropCollectionRef.current = node.id;
          }}
          className={`flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left text-sm ${
            active
              ? "font-medium text-accent-ink"
              : "text-foreground/80 hover:text-foreground"
          }`}
        >
          {(() => {
            // 三级标记（sync-tags-and-collection-icons task 4.3）：
            // 默认文件夹 → 自选图标 → 自选图标 + 主题色
            const Icon = getCollectionIcon(node.icon) ?? (isOpen && hasChildren ? FolderOpen : Folder);
            return node.color ? (
              <Icon className="h-4 w-4 shrink-0" style={{ color: node.color }} />
            ) : (
              <Icon className="h-4 w-4 shrink-0" />
            );
          })()}
          <span className="truncate">{node.name}</span>
          <span
            className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
              active
                ? "bg-accent-ink text-white"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {node.descendantCount > node.itemCount
              ? node.descendantCount
              : node.itemCount}
          </span>
        </button>
        <span className="hidden shrink-0 gap-0.5 pr-1 group-hover:flex">
          <button
            onClick={() => onCreateChild(node.id)}
            className="rounded-xs p-1 text-muted-foreground hover:text-foreground"
            aria-label={`在 ${node.name} 下新建子分类`}
          >
            <Plus className="h-3 w-3" />
          </button>
          <button
            onClick={() => onAppearance(node)}
            className="rounded-xs p-1 text-muted-foreground hover:text-foreground"
            aria-label={`更换 ${node.name} 的图标与颜色`}
            title="图标与颜色"
          >
            <Palette className="h-3 w-3" />
          </button>
          <button
            onClick={() => onRename(node)}
            className="rounded-xs p-1 text-muted-foreground hover:text-foreground"
            aria-label="重命名"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            onClick={() => onDelete(node)}
            className="rounded-xs p-1 text-muted-foreground hover:text-destructive"
            aria-label="删除"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </span>
      </div>
      {hasChildren && isOpen && (
        <ul>
          {(children.get(node.id) ?? []).map((child) => (
            <TreeNode
              key={child.id}
              {...props}
              node={child}
              depth={depth + 1}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function CollectionTree({
  collections,
  totalCount,
  uncategorizedCount,
  scope,
  onScopeChange,
  onChanged,
  dropItemsRef,
  dropCollectionRef,
  onAssignItems,
  onMoveCollection,
  showHeader = true,
}: {
  collections: CollectionRow[];
  /** 全部条目数（API 提供，前端不推算） */
  totalCount: number;
  /** 未分类条目数（API 提供） */
  uncategorizedCount: number;
  scope: string;
  onScopeChange: (v: string) => void;
  onChanged: () => void;
  dropItemsRef: React.MutableRefObject<number[]>;
  dropCollectionRef: React.MutableRefObject<number | null>;
  onAssignItems: (collectionId: number) => void;
  /** newParent = null 回顶层；sortOrder 提供时为同级插入位（task 4.3） */
  onMoveCollection: (
    id: number,
    newParent: number | null,
    sortOrder?: number
  ) => void;
  /** 站酷式分组布局时传 false：标题由 Sidebar 分组行承担（zcool-light-redesign） */
  showHeader?: boolean;
}) {
  const [expanded, setExpanded] = React.useState<Set<number>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const raw = localStorage.getItem(EXPAND_KEY);
      return raw ? new Set(JSON.parse(raw) as number[]) : new Set();
    } catch {
      return new Set();
    }
  });
  const [creatingParent, setCreatingParent] = React.useState<number | null | "root">(
    null
  );
  const [newName, setNewName] = React.useState("");
  // 「换外观」弹层目标（sync-tags-and-collection-icons task 4.2）
  const [appearanceTarget, setAppearanceTarget] =
    React.useState<CollectionRow | null>(null);

  React.useEffect(() => {
    try {
      localStorage.setItem(EXPAND_KEY, JSON.stringify([...expanded]));
    } catch {
      // localStorage 不可用时静默（隐私模式等）
    }
  }, [expanded]);

  const byParent = React.useMemo(() => {
    const m = new Map<number | null, CollectionRow[]>();
    for (const c of collections) {
      const list = m.get(c.parentId) ?? [];
      list.push(c);
      m.set(c.parentId, list);
    }
    for (const list of m.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
    return m;
  }, [collections]);

  function toggle(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function submitCreate() {
    const name = newName.trim();
    if (!name) return;
    const parentArg = creatingParent === "root" ? null : creatingParent;
    fetch("/api/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, parentId: parentArg ?? null }),
    }).then((r) => {
      if (r.ok) {
        setNewName("");
        setCreatingParent(null);
        onChanged();
      } else {
        r.json().then((d) => window.alert(d.error ?? "创建失败"));
      }
    });
  }

  function rename(c: CollectionRow) {
    const name = window.prompt("重命名分类", c.name);
    if (!name || name.trim() === c.name) return;
    fetch(`/api/collections/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    }).then((r) => {
      if (r.ok) onChanged();
      else r.json().then((d) => window.alert(d.error ?? "重命名失败"));
    });
  }

  function remove(c: CollectionRow) {
    // spec：删除分类只解除分组，条目保留；子分类提升一级（design D6）
    if (!window.confirm(`删除分类「${c.name}」？其中条目不会被删除，子分类将提升一级。`))
      return;
    fetch(`/api/collections/${c.id}`, { method: "DELETE" }).then((r) => {
      if (r.ok) onChanged();
      else r.json().then((d) => window.alert(d.error ?? "删除失败"));
    });
  }

  const rootNodes = byParent.get(null) ?? [];

  // 前端祖先校验（task 4.3 双份之一）：目标不得为自身后代；服务端 PATCH 再校验一次
  function handleMove(
    id: number,
    newParent: number | null,
    sortOrder?: number
  ) {
    if (newParent != null && isDescendantOf(collections, id, newParent)) {
      window.alert("不能移动到自己的子分类下");
      return;
    }
    onMoveCollection(id, newParent, sortOrder);
  }

  return (
    <section>
      {showHeader && (
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            分类
          </h3>
          <button
            onClick={() => {
              setCreatingParent("root");
              setNewName("");
            }}
            className="rounded-xs p-1 text-muted-foreground hover:text-foreground"
            aria-label="新建顶层分类"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 常驻范围：全部 / 未分类（站酷行：hover 浅底圆角，选中洋红浅底） */}
      <ul className="flex flex-col gap-0.5">
        <li>
          <button
            onClick={() => onScopeChange("all")}
            className={`side-row flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
              scope === "all"
                ? "bg-accent-soft font-medium text-accent-ink"
                : "text-foreground/80 hover:text-foreground"
            }`}
          >
            <Images className="h-4 w-4 shrink-0" />
            全部
            <span
              className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                scope === "all"
                  ? "bg-accent-ink text-white"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {totalCount}
            </span>
          </button>
        </li>
        <li>
          <button
            onClick={() => onScopeChange("none")}
            className={`side-row flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
              scope === "none"
                ? "bg-accent-soft font-medium text-accent-ink"
                : "text-foreground/80 hover:text-foreground"
            }`}
          >
            <Inbox className="h-4 w-4 shrink-0" />
            未分类
            <span
              className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                scope === "none"
                  ? "bg-accent-ink text-white"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {uncategorizedCount}
            </span>
          </button>
        </li>
        {rootNodes.map((node) => (
          <TreeNode
            key={node.id}
            node={node}
            children={byParent}
            scope={scope}
            expanded={expanded}
            onToggle={toggle}
            onScopeChange={onScopeChange}
            onCreateChild={(parentId) => {
              setCreatingParent(parentId);
              setNewName("");
              setExpanded((prev) => new Set(prev).add(parentId));
            }}
            onRename={rename}
            onDelete={remove}
            onMoveCollection={handleMove}
            dropItemsRef={dropItemsRef}
            dropCollectionRef={dropCollectionRef}
            onAssignItems={onAssignItems}
            onChanged={onChanged}
            onAppearance={setAppearanceTarget}
            depth={0}
          />
        ))}
        {/* 新建分类入口（showHeader=false 时标题行 ➕ 由本虚行替代，Notion/站酷列表式） */}
        {creatingParent === null && (
          <li>
            <button
              onClick={() => {
                setCreatingParent("root");
                setNewName("");
              }}
              className="side-row flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:text-foreground"
            >
              <Plus className="h-4 w-4 shrink-0" />
              新建分类
            </button>
          </li>
        )}
      </ul>

      {/* 换外观弹层（task 4.2）：图标 + 主题色 */}
      <CollectionAppearanceDialog
        collection={appearanceTarget}
        onClose={() => setAppearanceTarget(null)}
        onChanged={onChanged}
      />

      {/* 新建输入框 */}
      {creatingParent !== null && (
        <div className="mt-1 flex gap-1">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitCreate();
              if (e.key === "Escape") setCreatingParent(null);
            }}
            placeholder="分类名称"
            className="h-7 w-full rounded-xs border border-border bg-background px-2 text-sm focus-visible:outline-none"
          />
          <button
            onClick={submitCreate}
            className="shrink-0 rounded-xs px-2 text-sm text-foreground hover:bg-secondary"
          >
            新建
          </button>
          <button
            onClick={() => {
              setCreatingParent(null);
              setNewName("");
            }}
            className="shrink-0 rounded-xs px-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            取消
          </button>
        </div>
      )}
    </section>
  );
}
