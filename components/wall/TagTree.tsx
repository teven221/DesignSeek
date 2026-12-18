"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { TagGroupRow, TagRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DRAG_ITEM_TYPE } from "./CollectionTree";

// 标签组树（sync-tags-and-collection-icons task 3.1/3.2 + region-tags-and-tag-tree-drag 重做）：
// 一层分组——组节点（folder，可折叠）+ 组内标签 + 顶层散标签；
// 点击节点 = 浏览范围（?tag=<id>，组 = 组内标签素材并集）；
// 拖拽三段语义与分类树一致（application/x-desginseek-tag / -tag-group）：
//   标签拖到标签上/下边缘 = 插入线排序（浮点均值；散标签中间按半分归入边缘语义），
//   标签拖到组名中间 = 入组（高亮框）、组名上/下边缘 = 插入组内头/尾（跨组即换组），
//   组名拖到组名上/下边缘 = 组间排序（中间按半分归入边缘语义，组不可嵌套）；
// 原小型投放区「拖到此处移出组」已删除——出组 = 拖到顶层散标签序列或其它组；
// 标签节点为卡片拖拽打标落点（application/x-desginseek-items），组节点不是（design D9）
// 展开状态存 localStorage

const TAG_EXPAND_KEY = "desginseek-tag-tree-expanded";
export const DRAG_TAG_TYPE = "application/x-desginseek-tag";
export const DRAG_TAG_GROUP_TYPE = "application/x-desginseek-tag-group";

interface TagNodeProps {
  tag: TagRow;
  active: boolean;
  inGroup: boolean;
  tagScopeId: number | null;
  onTagScope: (id: number | null) => void;
  onRename: (t: TagRow) => void;
  onDelete: (t: TagRow) => void;
  onRemoveFromGroup: (t: TagRow) => void;
  onAssignTags: (itemIds: number[], tagName: string) => void;
  dropItemsRef: React.MutableRefObject<number[]>;
  dropTagRef: React.MutableRefObject<number | null>;
  /** 边缘落点排序（region-tags-and-tag-tree-drag task 4.1）：均值计算在 TagTree 层 */
  onTagDrop: (dragId: number, target: TagRow, pos: "before" | "after") => void;
}

function TagNode(props: TagNodeProps) {
  const {
    tag,
    active,
    inGroup,
    tagScopeId,
    onTagScope,
    onRename,
    onDelete,
    onRemoveFromGroup,
    onAssignTags,
    dropItemsRef,
    dropTagRef,
    onTagDrop,
  } = props;
  // drop 反馈：卡片拖入 = 整行高亮；标签拖源 = 上/下插入线（中间按半分归入边缘语义）
  const [dropKind, setDropKind] = React.useState<
    "item" | "before" | "after" | null
  >(null);

  function dragOverKind(e: React.DragEvent): "item" | "before" | "after" | null {
    const arr = Array.from(e.dataTransfer.types);
    if (arr.includes(DRAG_ITEM_TYPE)) return "item";
    if (!arr.includes(DRAG_TAG_TYPE)) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientY - rect.top) / rect.height;
    return ratio < 0.5 ? "before" : "after";
  }

  return (
    <div className={cn("relative", inGroup && "pl-5")}
      onDragOver={(e) => {
        const kind = dragOverKind(e);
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
          // 卡片拖入 = 拖拽打标（design D9）
          const ids = dropItemsRef.current;
          dropItemsRef.current = [];
          if (ids.length > 0) onAssignTags(ids, tag.name);
          return;
        }
        // 标签边缘排序（含跨组：分组归属随目标标签，均值权重）
        const tid = dropTagRef.current;
        dropTagRef.current = null;
        if (tid != null && tid !== tag.id) onTagDrop(tid, tag, kind);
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
      <div
        className={cn(
          "group side-row flex items-center gap-1 rounded-md px-1.5 py-1",
          dropKind === "item" && "bg-accent-soft",
          active && "bg-accent-soft"
        )}
      >
        <button
          onClick={() => onTagScope(active ? null : tag.id)}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG_TAG_TYPE, String(tag.id));
            e.dataTransfer.effectAllowed = "move";
            dropTagRef.current = tag.id;
          }}
          className={`flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left text-sm ${
            active ? "font-medium text-accent-ink" : "text-foreground/80 hover:text-foreground"
          }`}
        >
          {tag.color && (
            <span aria-hidden className="shrink-0" style={{ color: tag.color }}>
              ●
            </span>
          )}
          <span className="truncate">{tag.name}</span>
          <span
            className={cn(
              "ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums",
              active ? "bg-accent-ink text-white" : "bg-muted text-muted-foreground"
            )}
          >
            {tag.count}
          </span>
        </button>
        {/* 悬停操作：移出组（仅组内）/ 重命名 / 删除 */}
        <span className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
          {inGroup && (
            <button
              onClick={() => onRemoveFromGroup(tag)}
              className="opacity-60 hover:!opacity-100"
              aria-label={`移出标签 ${tag.name}`}
              title="移出组"
            >
              <X className="h-3 w-3" />
            </button>
          )}
          <button
            onClick={() => onRename(tag)}
            className="opacity-60 hover:!opacity-100"
            aria-label={`重命名标签 ${tag.name}`}
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            onClick={() => onDelete(tag)}
            className="opacity-60 hover:!opacity-100"
            aria-label={`删除标签 ${tag.name}`}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </span>
        {tagScopeId === tag.id && (
          <span className="sr-only">当前浏览范围</span>
        )}
      </div>
    </div>
  );
}

export function TagTree({
  tags,
  groups,
  tagScopeId,
  onTagScope,
  onTagsChanged,
  onAssignTags,
  dropItemsRef,
  showHeader = true,
}: {
  tags: TagRow[];
  groups: TagGroupRow[];
  tagScopeId: number | null;
  onTagScope: (id: number | null) => void;
  onTagsChanged: () => void;
  onAssignTags: (itemIds: number[], tagName: string) => void;
  dropItemsRef: React.MutableRefObject<number[]>;
  /** 站酷式分组布局时传 false：标题由 Sidebar 分组行承担（zcool-light-redesign） */
  showHeader?: boolean;
}) {
  const [expanded, setExpanded] = React.useState<Set<number>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const raw = localStorage.getItem(TAG_EXPAND_KEY);
      return raw ? new Set(JSON.parse(raw) as number[]) : new Set();
    } catch {
      return new Set();
    }
  });
  const dropTagRef = React.useRef<number | null>(null);
  const dropGroupRef = React.useRef<number | null>(null);
  // 组名行 drop 反馈：标签拖源 head/in/tail；组名拖源 group-before/group-after
  const [groupDropKind, setGroupDropKind] = React.useState<
    "tag-head" | "tag-in" | "tag-tail" | "group-before" | "group-after" | null
  >(null);

  const byGroup = React.useMemo(() => {
    const map = new Map<number, TagRow[]>();
    for (const t of tags) {
      if (t.groupId == null) continue;
      const list = map.get(t.groupId) ?? [];
      list.push(t);
      map.set(t.groupId, list);
    }
    for (const list of map.values())
      list.sort((a, b) => a.sortOrder - b.sortOrder);
    return map;
  }, [tags]);
  const loose = React.useMemo(
    () =>
      tags
        .filter((t) => t.groupId == null)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [tags]
  );

  /**
   * 标签边缘落点（task 4.1/4.2）：排序权重取相邻兄弟均值（sort_order 为浮点可细分），
   * 无前/后兄弟退回 ±5；分组归属随目标标签——跨组拖拽一次完成换组 + 排序
   */
  const moveTag = async (
    dragId: number,
    target: TagRow,
    pos: "before" | "after"
  ) => {
    const siblings = tags
      .filter((t) => t.groupId === target.groupId && t.id !== dragId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = siblings.findIndex((t) => t.id === target.id);
    let sortOrder: number;
    if (pos === "before") {
      const prev = idx > 0 ? siblings[idx - 1].sortOrder : null;
      sortOrder = prev != null ? (prev + target.sortOrder) / 2 : target.sortOrder - 5;
    } else {
      const next =
        idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1].sortOrder : null;
      sortOrder = next != null ? (target.sortOrder + next) / 2 : target.sortOrder + 5;
    }
    await fetch("/api/tags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: dragId, groupId: target.groupId, sortOrder }),
    });
    onTagsChanged();
  };

  /** 标签落到组名（task 4.3）：head/tail = 组内头/尾，in = 入组（排组内末尾） */
  const moveTagToGroup = async (
    dragId: number,
    group: TagGroupRow,
    pos: "head" | "tail" | "in"
  ) => {
    const members = (byGroup.get(group.id) ?? []).filter((t) => t.id !== dragId);
    const orders = members.map((t) => t.sortOrder);
    const min = orders.length > 0 ? Math.min(...orders) : null;
    const max = orders.length > 0 ? Math.max(...orders) : null;
    const sortOrder =
      pos === "head"
        ? min != null
          ? min - 5
          : 5
        : max != null
          ? max + 5
          : 5;
    await fetch("/api/tags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: dragId, groupId: group.id, sortOrder }),
    });
    onTagsChanged();
  };

  /** 组间边缘落点（task 4.3）：组排序权重取相邻组均值，无前/后组退回 ±5 */
  const moveGroup = async (
    dragGroupId: number,
    target: TagGroupRow,
    pos: "before" | "after"
  ) => {
    const siblings = groups
      .filter((g) => g.id !== dragGroupId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = siblings.findIndex((g) => g.id === target.id);
    let sortOrder: number;
    if (pos === "before") {
      const prev = idx > 0 ? siblings[idx - 1].sortOrder : null;
      sortOrder = prev != null ? (prev + target.sortOrder) / 2 : target.sortOrder - 5;
    } else {
      const next =
        idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1].sortOrder : null;
      sortOrder = next != null ? (target.sortOrder + next) / 2 : target.sortOrder + 5;
    }
    await fetch(`/api/tag-groups/${dragGroupId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sortOrder }),
    });
    onTagsChanged();
  };

  /** 组名行三段判定（task 4.3）：标签拖源上/中/下 = 组内头/入组/组内尾；组名拖源按半分归入前后（不可嵌套） */
  function groupDragOverKind(e: React.DragEvent) {
    const arr = Array.from(e.dataTransfer.types);
    const isTag = arr.includes(DRAG_TAG_TYPE);
    const isGroup = arr.includes(DRAG_TAG_GROUP_TYPE);
    if (!isTag && !isGroup) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientY - rect.top) / rect.height;
    if (isGroup) return ratio < 0.5 ? "group-before" : "group-after";
    if (ratio < 1 / 3) return "tag-head";
    if (ratio > 2 / 3) return "tag-tail";
    return "tag-in";
  }

  const toggle = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      localStorage.setItem(TAG_EXPAND_KEY, JSON.stringify([...next]));
      return next;
    });
  };

  async function createGroup() {
    const name = window.prompt("新建标签组");
    if (!name || !name.trim()) return;
    const resp = await fetch("/api/tag-groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      window.alert(data.error ?? "创建失败");
      return;
    }
    onTagsChanged();
  }

  async function renameGroup(g: TagGroupRow) {
    const name = window.prompt("重命名标签组", g.name);
    if (!name || !name.trim() || name.trim() === g.name) return;
    await fetch(`/api/tag-groups/${g.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    });
    onTagsChanged();
  }

  async function deleteGroup(g: TagGroupRow) {
    if (!window.confirm(`删除标签组「${g.name}」？组内标签回到顶层，不受其他影响。`))
      return;
    await fetch(`/api/tag-groups/${g.id}`, { method: "DELETE" });
    // 正在浏览该组则回全部
    if (tagScopeId === g.id) onTagScope(null);
    onTagsChanged();
  }

  async function renameTag(t: TagRow) {
    const name = window.prompt("全局重命名标签（所有条目同步更新）", t.name);
    if (!name || !name.trim() || name.trim() === t.name) return;
    await fetch("/api/tags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: t.id, name: name.trim() }),
    });
    onTagsChanged();
  }

  async function deleteTag(t: TagRow) {
    if (!window.confirm(`删除标签「${t.name}」？将从 ${t.count} 个条目上移除该标签。`))
      return;
    await fetch("/api/tags", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: t.id }),
    });
    if (tagScopeId === t.id) onTagScope(null);
    onTagsChanged();
  }

  async function removeFromGroup(t: TagRow) {
    await fetch("/api/tags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: t.id, groupId: null }),
    });
    onTagsChanged();
  }

  return (
    <section>
      {showHeader && (
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            标签（点击浏览）
          </h3>
          <button
            onClick={createGroup}
            className="text-muted-foreground hover:text-foreground"
            aria-label="新建标签组"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {groups.length === 0 && loose.length === 0 && (
        <p className="px-1 text-sm text-muted-foreground">暂无标签</p>
      )}

      {/* 组节点 */}
      <div className="flex flex-col">
        {groups.map((g) => {
          const members = byGroup.get(g.id) ?? [];
          const open = expanded.has(g.id);
          const groupActive = tagScopeId === g.id;
          const kind = groupDropKind;
          const lineBefore =
            kind === "group-before" || kind === "tag-head";
          const lineAfter = kind === "group-after" || kind === "tag-tail";
          return (
            <div key={g.id}>
              <div
                className="relative"
                onDragOver={(e) => {
                  const k = groupDragOverKind(e);
                  if (k) {
                    e.preventDefault();
                    e.stopPropagation();
                    setGroupDropKind(k);
                  }
                }}
                onDragLeave={() => setGroupDropKind(null)}
                onDrop={(e) => {
                  const k = groupDragOverKind(e);
                  if (!k) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setGroupDropKind(null);
                  if (k === "group-before" || k === "group-after") {
                    // 组间排序
                    const gid = dropGroupRef.current;
                    dropGroupRef.current = null;
                    if (gid != null && gid !== g.id)
                      void moveGroup(gid, g, k === "group-before" ? "before" : "after");
                    return;
                  }
                  const tid = dropTagRef.current;
                  dropTagRef.current = null;
                  if (tid == null) return;
                  // head/tail = 组内头/尾（跨组即换组）；in = 入组（组内末尾）
                  void moveTagToGroup(
                    tid,
                    g,
                    k === "tag-head" ? "head" : k === "tag-tail" ? "tail" : "in"
                  );
                }}
              >
                {lineBefore && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-1 top-0 z-10 h-0.5 rounded-full bg-accent"
                  />
                )}
                {lineAfter && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-1 bottom-0 z-10 h-0.5 rounded-full bg-accent"
                  />
                )}
                <div
                  className={cn(
                    "group side-row flex items-center gap-1 rounded-md px-1.5 py-1",
                    kind === "tag-in" && "bg-secondary ring-1 ring-accent"
                  )}
                >
                  <button
                    onClick={() => toggle(g.id)}
                    className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
                    aria-label={open ? "折叠" : "展开"}
                  >
                    {open ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    onClick={() => onTagScope(groupActive ? null : g.id)}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(DRAG_TAG_GROUP_TYPE, String(g.id));
                      e.dataTransfer.effectAllowed = "move";
                      dropGroupRef.current = g.id;
                    }}
                    className={`flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left text-sm ${
                      groupActive ? "font-medium text-accent-ink" : "text-foreground/80"
                    }`}
                  >
                    {open ? (
                      <FolderOpen className="h-4 w-4 shrink-0" />
                    ) : (
                      <Folder className="h-4 w-4 shrink-0" />
                    )}
                    <span className="truncate">{g.name}</span>
                    <span
                      className={cn(
                        "ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums",
                        groupActive
                          ? "bg-accent-ink text-white"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {g.itemCount}
                    </span>
                  </button>
                  <span className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                    <button
                      onClick={() => renameGroup(g)}
                      className="opacity-60 hover:!opacity-100"
                      aria-label={`重命名标签组 ${g.name}`}
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => deleteGroup(g)}
                      className="opacity-60 hover:!opacity-100"
                      aria-label={`删除标签组 ${g.name}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                </div>
              </div>
              {open &&
                members.map((t) => (
                  <TagNode
                    key={t.id}
                    tag={t}
                    inGroup
                    active={tagScopeId === t.id}
                    tagScopeId={tagScopeId}
                    onTagScope={onTagScope}
                    onRename={renameTag}
                    onDelete={deleteTag}
                    onRemoveFromGroup={removeFromGroup}
                    onAssignTags={onAssignTags}
                    dropItemsRef={dropItemsRef}
                    dropTagRef={dropTagRef}
                    onTagDrop={moveTag}
                  />
                ))}
            </div>
          );
        })}

        {/* 顶层散标签 */}
        {loose.map((t) => (
          <TagNode
            key={t.id}
            tag={t}
            inGroup={false}
            active={tagScopeId === t.id}
            tagScopeId={tagScopeId}
            onTagScope={onTagScope}
            onRename={renameTag}
            onDelete={deleteTag}
            onRemoveFromGroup={removeFromGroup}
            onAssignTags={onAssignTags}
            dropItemsRef={dropItemsRef}
            dropTagRef={dropTagRef}
            onTagDrop={moveTag}
          />
        ))}

        {/* 新建标签组入口（showHeader=false 时标题行 ➕ 由本虚行替代） */}
        <button
          onClick={createGroup}
          className="side-row mt-0.5 flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <Plus className="h-4 w-4 shrink-0" />
          新建标签组
        </button>
      </div>
    </section>
  );
}
