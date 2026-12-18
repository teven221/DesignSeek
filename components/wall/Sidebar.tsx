"use client";

import * as React from "react";
import Link from "next/link";
import {
  Folder,
  FolderOpen,
  Globe,
  Images,
  Inbox,
  Palette,
  Pencil,
  Tag as TagIcon,
  Tags,
  Trash2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { CollectionRow, TagGroupRow, TagRow } from "@/lib/types";
import { TAG_COLORS } from "@/lib/tag-colors";
import { getCollectionIcon } from "@/lib/collection-icons";
import { cn } from "@/lib/utils";
import { CollectionTree } from "./CollectionTree";
import { TagTree } from "./TagTree";
// Sidebar:
// Expanded: zcool-style row navigation (group headers + children indented along a vertical line);
// Collapsed: icon-only column (group icons + child icons stacked, browsing kept, management actions only when expanded).

/** Zcool-style group: large icon + bold title row, children hang under a left vertical line */
function SideGroup({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="flex h-10 items-center gap-2.5 px-2">
        <Icon className="h-5 w-5 shrink-0 text-foreground" strokeWidth={1.8} />
        <span className="text-[15px] font-bold text-foreground">{label}</span>
      </div>
      {/* Vertical line drops from the group icon center; children align along it (zcool hierarchy language) */}
      <div className="ml-[19px] border-l border-border pl-2.5">{children}</div>
    </section>
  );
}

/** Collapsed row: rounded icon button, soft accent background when active */
function CollapsedRow({
  active,
  title,
  onClick,
  children,
  href,
}: {
  active: boolean;
  title: string;
  onClick?: () => void;
  children: React.ReactNode;
  href?: string;
}) {
  const cls = cn(
    "side-row flex h-10 w-10 items-center justify-center rounded-md",
    active
      ? "bg-accent-soft text-accent-ink"
      : "text-muted-foreground hover:text-foreground"
  );
  if (href) {
    return (
      <Link href={href} className={cls} title={title} aria-label={title}>
        {children}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={cls}
      title={title}
      aria-label={title}
    >
      {children}
    </button>
  );
}

export function Sidebar({
  collections,
  totalCount,
  uncategorizedCount,
  scope,
  onScopeChange,
  tags,
  tagGroups,
  tagScopeId,
  onTagScope,
  activeTags,
  onToggleTag,
  onCollectionsChanged,
  onTagsChanged,
  onAssignTags,
  dropItemsRef,
  dropCollectionRef,
  onAssignItems,
  onMoveCollection,
  collapsed,
}: {
  collections: CollectionRow[];
  totalCount: number;
  uncategorizedCount: number;
  scope: string;
  onScopeChange: (v: string) => void;
  tags: TagRow[];
  tagGroups: TagGroupRow[];
  tagScopeId: number | null;
  onTagScope: (id: number | null) => void;
  activeTags: string[];
  onToggleTag: (name: string) => void;
  onCollectionsChanged: () => void;
  onTagsChanged: () => void;
  onAssignTags: (itemIds: number[], tagName: string) => void;
  dropItemsRef: React.MutableRefObject<number[]>;
  dropCollectionRef: React.MutableRefObject<number | null>;
  onAssignItems: (collectionId: number) => void;
  onMoveCollection: (id: number, newParent: number | null) => void;
  /** Collapsed: icon-only column */
  collapsed: boolean;
}) {
  const [colorTarget, setColorTarget] = React.useState<TagRow | null>(null);

  const rootCollections = collections.filter((c) => c.parentId === null);
  const looseTags = tags.filter((t) => t.groupId == null);

  // Collapsed: icon-only column (browsing kept, management actions only when expanded)
  if (collapsed) {
    return (
      <aside className="fixed bottom-0 left-0 top-14 z-30 flex w-14 flex-col items-center overflow-y-auto border-r border-border bg-card py-4">
        {/* Library */}
        <div className="flex flex-col items-center gap-1">
          <span className="flex h-8 w-10 items-center justify-center" title="素材库">
            <FolderOpen className="h-5 w-5 text-foreground" strokeWidth={1.8} />
          </span>
          <CollapsedRow active={scope === "all"} title={`全部（${totalCount}）`} onClick={() => onScopeChange("all")}>
            <Images className="h-4.5 w-4.5" />
          </CollapsedRow>
          <CollapsedRow
            active={scope === "none"}
            title={`未分类（${uncategorizedCount}）`}
            onClick={() => onScopeChange("none")}
          >
            <Inbox className="h-4.5 w-4.5" />
          </CollapsedRow>
          {rootCollections.map((node) => {
            const Icon = getCollectionIcon(node.icon) ?? Folder;
            return (
              <CollapsedRow
                key={node.id}
                active={scope === String(node.id)}
                title={node.name}
                onClick={() => onScopeChange(String(node.id))}
              >
                <Icon
                  className="h-4.5 w-4.5"
                  style={node.color ? { color: node.color } : undefined}
                />
              </CollapsedRow>
            );
          })}
        </div>

        {/* Tags */}
        <div className="mt-6 flex flex-col items-center gap-1">
          <span className="flex h-8 w-10 items-center justify-center" title="标签">
            <Tags className="h-5 w-5 text-foreground" strokeWidth={1.8} />
          </span>
          {tagGroups.map((g) => (
            <CollapsedRow
              key={g.id}
              active={tagScopeId === g.id}
              title={g.name}
              onClick={() => onTagScope(tagScopeId === g.id ? null : g.id)}
            >
              <Folder className="h-4.5 w-4.5" />
            </CollapsedRow>
          ))}
          {looseTags.map((t) => (
            <CollapsedRow
              key={t.id}
              active={tagScopeId === t.id}
              title={t.name}
              onClick={() => onTagScope(tagScopeId === t.id ? null : t.id)}
            >
              {t.color ? (
                <span
                  aria-hidden
                  className="h-3 w-3 rounded-full"
                  style={{ background: t.color }}
                />
              ) : (
                <TagIcon className="h-4 w-4" />
              )}
            </CollapsedRow>
          ))}
        </div>

        {/* Services */}
        <div className="mt-6 flex flex-col items-center gap-1">
          <span className="flex h-8 w-10 items-center justify-center" title="服务">
            <Globe className="h-5 w-5 text-foreground" strokeWidth={1.8} />
          </span>
          <CollapsedRow active={false} title="网页搜索" href="/explore">
            <Globe className="h-4.5 w-4.5" />
          </CollapsedRow>
        </div>
      </aside>
    );
  }

  async function renameTag(t: TagRow) {
    const name = window.prompt("全局重命名标签（所有条目同步更新）", t.name);
    if (!name || name.trim() === t.name) return;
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

  async function setTagColor(t: TagRow, color: string | null) {
    await fetch("/api/tags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: t.id, color }),
    });
    setColorTarget(null);
    onTagsChanged();
  }

  return (
    <aside className="fixed bottom-0 left-0 top-14 z-30 flex w-60 flex-col border-r border-border bg-card">
      <div className="flex flex-1 flex-col gap-7 overflow-y-auto px-3 py-5">
        {/* Group 1: library (collection tree) */}
        <SideGroup icon={FolderOpen} label="素材库">
          <CollectionTree
            showHeader={false}
            collections={collections}
            totalCount={totalCount}
            uncategorizedCount={uncategorizedCount}
            scope={scope}
            onScopeChange={onScopeChange}
            onChanged={onCollectionsChanged}
            dropItemsRef={dropItemsRef}
            dropCollectionRef={dropCollectionRef}
            onAssignItems={onAssignItems}
            onMoveCollection={onMoveCollection}
          />
        </SideGroup>

        {/* Group 2: tags (group tree browsing + multi-select AND filtering) */}
        <SideGroup icon={Tags} label="标签">
          <TagTree
            showHeader={false}
            tags={tags}
            groups={tagGroups}
            tagScopeId={tagScopeId}
            onTagScope={onTagScope}
            onTagsChanged={onTagsChanged}
            onAssignTags={onAssignTags}
            dropItemsRef={dropItemsRef}
          />

          {/* Filter by tag (multi-select AND): color dot + color picker + rename + delete */}
          <div className="mt-4">
            <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">
              按标签筛选（多选为 AND）
            </p>
            {tags.length === 0 && (
              <p className="px-1 text-sm text-muted-foreground">暂无标签</p>
            )}
            <div className="flex flex-wrap gap-1.5 px-1 pb-1">
              {tags.map((t) => {
                const active = activeTags.includes(t.name);
                return (
                  <span
                    key={t.id}
                    className={`group inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors duration-150 ${
                      active
                        ? "border-accent bg-accent-soft text-accent-ink"
                        : "border-border text-muted-foreground hover:border-muted-foreground/40 hover:text-foreground"
                    }`}
                  >
                    {t.color && (
                      <span aria-hidden style={{ color: t.color }}>
                        ●
                      </span>
                    )}
                    <button onClick={() => onToggleTag(t.name)}>
                      {t.name}
                      <span className="ml-1 opacity-60">{t.count}</span>
                    </button>
                    <span className="hidden items-center gap-0.5 group-hover:inline-flex">
                      <button
                        onClick={() =>
                          setColorTarget(colorTarget?.id === t.id ? null : t)
                        }
                        className="opacity-60 hover:!opacity-100"
                        aria-label={`调整标签颜色 ${t.name}`}
                      >
                        <Palette className="h-2.5 w-2.5" />
                      </button>
                      <button
                        onClick={() => renameTag(t)}
                        className="opacity-60 hover:!opacity-100"
                        aria-label={`重命名标签 ${t.name}`}
                      >
                        <Pencil className="h-2.5 w-2.5" />
                      </button>
                      <button
                        onClick={() => deleteTag(t)}
                        className="opacity-60 hover:!opacity-100"
                        aria-label={`删除标签 ${t.name}`}
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  </span>
                );
              })}
            </div>

            {/* Color picker popover: 12-color palette + clear (zcool pop-in animation) */}
            {colorTarget && (
              <div className="pop-in mt-2 rounded-md border border-border bg-card p-2 shadow-lg">
                <p className="mb-1.5 text-xs text-muted-foreground">
                  「{colorTarget.name}」的标记色
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {TAG_COLORS.map((c) => (
                    <button
                      key={c.key}
                      onClick={() => setTagColor(colorTarget, c.hex)}
                      className="flex h-5 w-5 items-center justify-center rounded-full transition-transform duration-150 hover:scale-110"
                      style={{ background: c.hex }}
                      title={c.label}
                      aria-label={`标记色 ${c.label}`}
                    >
                      {colorTarget.color?.toLowerCase() === c.hex.toLowerCase() && (
                        <span className="text-[10px] leading-none text-black/60">✓</span>
                      )}
                    </button>
                  ))}
                  <button
                    onClick={() => setTagColor(colorTarget, null)}
                    className="flex h-5 items-center rounded-full border border-border px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
                    aria-label="清除标记色"
                  >
                    清除
                  </button>
                </div>
              </div>
            )}
          </div>
        </SideGroup>

        {/* Group 3: services (web repo and aggregated search) */}
        <SideGroup icon={Globe} label="服务">
          <Link
            href="/explore"
            className="side-row flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <Globe className="h-4 w-4 shrink-0" />
            网页搜索
          </Link>
        </SideGroup>
      </div>
    </aside>
  );
}
