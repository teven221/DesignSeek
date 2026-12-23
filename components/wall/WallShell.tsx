"use client";

/* eslint-disable @next/next/no-img-element */
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  ImagePlus,
  Link2,
  Loader2,
  PanelLeft,
  Search,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { JobToasts } from "./JobToasts";
import { FetchDialog } from "./FetchDialog";
import { Sidebar } from "./Sidebar";
import { ThemeToggle } from "./ThemeToggle";
import { BrandMark } from "./BrandMark";
import type { ColorFilter } from "./ColorPicker";
import { FilterBar } from "./FilterBar";
import type { DatePreset, FormatKey, FileSizeKey } from "@/lib/filters";
import { ItemCard } from "./ItemCard";
import { ItemDetailPanel } from "@/components/item/ItemDetailPanel";
import { DRAG_ITEM_TYPE, DRAG_COLLECTION_TYPE } from "./CollectionTree";
import { DRAG_TAG_TYPE, DRAG_TAG_GROUP_TYPE } from "./TagTree";
import type {
  CollectionRow,
  IngestJob,
  ItemSummary,
  ItemsResponse,
  TagGroupRow,
  TagRow,
  UploadResult,
} from "@/lib/types";
import { BulkTagDialog } from "./BulkTagDialog";
import { cn } from "@/lib/utils";
import { getCollectionIcon } from "@/lib/collection-icons";

type Notice = {
  id: number;
  kind: "success" | "duplicate" | "error" | "info";
  title: string;
  message?: string;
  /** Duplicate entries offer one-click forced save */
  forceFiles?: File[];
};

let noticeSeq = 1;

// Wall shell: scope-scoped browsing (?collection= / ?tag= carried in the URL, back-navigable),
// card drag-to-collect, in-collection reorder, and external drop ingest
// (internal markers → collect/reorder; URLs → download; files → upload).

function extractImageUrls(dt: DataTransfer): string[] {
  const urls: string[] = [];
  // Prefer text/uri-list (Chrome always provides it when dragging <img>); # lines are comments
  const uriList = dt.getData("text/uri-list");
  if (uriList) {
    for (const line of uriList.split(/\r?\n/)) {
      const u = line.trim();
      if (u && !u.startsWith("#") && /^https?:\/\//.test(u)) urls.push(u);
    }
  }
  // Fallback: pull img src out of text/html
  if (urls.length === 0) {
    const html = dt.getData("text/html");
    if (html) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      doc.querySelectorAll("img").forEach((img) => {
        const src = img.getAttribute("src");
        if (src && /^https?:\/\//.test(src)) urls.push(src);
      });
    }
  }
  return [...new Set(urls)];
}

function WallShellInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // ---- Scope: ?collection=all|none|<id> or ?tag=<id>, carried in the URL so it is
  // back-navigable; the two are mutually exclusive (tag wins, each clears the other) ----
  const scopeRaw = searchParams.get("collection") ?? "all";
  const tagScopeRaw = searchParams.get("tag");
  const tagScopeId =
    tagScopeRaw && Number(tagScopeRaw) > 0 ? Number(tagScopeRaw) : null;
  const scope = tagScopeId != null ? "all" : scopeRaw || "all";
  const scopeCollectionId =
    tagScopeId == null &&
    scope !== "all" &&
    scope !== "none" &&
    Number(scope) > 0
      ? Number(scope)
      : null;

  function changeScope(v: string) {
    // Switching to a collection scope exits the tag scope (mutually exclusive)
    const target = v === "all" ? "/" : `/?collection=${v}`;
    router.push(target);
  }

  function changeTagScope(id: number | null) {
    const target = id == null ? "/" : `/?tag=${id}`;
    router.push(target);
  }

  // ---- Filter state ----
  const [q, setQ] = React.useState("");
  const [debouncedQ, setDebouncedQ] = React.useState("");
  const [activeTags, setActiveTags] = React.useState<string[]>([]);
  const [color, setColor] = React.useState<ColorFilter>(null);
  // Structured filter dimensions: import date / format / filesize
  const [datePreset, setDatePreset] = React.useState<DatePreset | null>(null);
  const [formats, setFormats] = React.useState<FormatKey[]>([]);
  const [fileSizes, setFileSizes] = React.useState<FileSizeKey[]>([]);
  // Only one filter dropdown open at a time (FilterBar is controlled)
  const [filterOpenId, setFilterOpenId] = React.useState<string | null>(null);
  // Sidebar collapse: manual preference persisted in localStorage; without one it
  // follows the window width (auto-collapse below 1280px)
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const sidebarPrefRef = React.useRef<"collapsed" | "expanded" | null>(null);
  React.useEffect(() => {
    try {
      sidebarPrefRef.current = localStorage.getItem(
        "designseek-sidebar"
      ) as "collapsed" | "expanded" | null;
    } catch {
      sidebarPrefRef.current = null;
    }
    const apply = () => {
      // Narrow windows force collapse; wide windows use the manual preference (expanded by default)
      if (window.innerWidth < 1280) {
        setSidebarCollapsed(true);
        return;
      }
      const pref = sidebarPrefRef.current;
      setSidebarCollapsed(pref ? pref === "collapsed" : false);
    };
    apply();
    window.addEventListener("resize", apply);
    return () => window.removeEventListener("resize", apply);
  }, []);
  function toggleSidebar() {
    const next = !sidebarCollapsed;
    sidebarPrefRef.current = next ? "collapsed" : "expanded";
    setSidebarCollapsed(next);
    try {
      localStorage.setItem("designseek-sidebar", next ? "collapsed" : "expanded");
    } catch {
      // Preference only lasts for this session
    }
  }
  // Wall column count: slider 2-10, persisted in localStorage
  const [cols, setCols] = React.useState(5);

  // ---- List state ----
  const [items, setItems] = React.useState<ItemSummary[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [hasMore, setHasMore] = React.useState(false);
  const [reloadTick, setReloadTick] = React.useState(0);
  const refresh = React.useCallback(() => setReloadTick((t) => t + 1), []);

  // ---- Sidebar data ----
  const [collections, setCollections] = React.useState<CollectionRow[]>([]);
  const [tags, setTags] = React.useState<TagRow[]>([]);
  const [tagGroups, setTagGroups] = React.useState<TagGroupRow[]>([]);
  const [totalItems, setTotalItems] = React.useState(0);
  const [uncategorizedCount, setUncategorizedCount] = React.useState(0);

  // ---- Upload / notices ----
  const [notices, setNotices] = React.useState<Notice[]>([]);
  const [dragging, setDragging] = React.useState(false);
  // Detail view opens in place of the wall list (sidebar/topbar kept); scroll restored on return
  const [detailId, setDetailId] = React.useState<number | null>(null);
  const savedScrollRef = React.useRef(0);
  // The wall's only scroll container (the page body never scrolls); scroll memory lives here
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);

  function openDetail(id: number) {
    savedScrollRef.current = scrollContainerRef.current?.scrollTop ?? 0;
    setDetailId(id);
  }

  function closeDetail() {
    const y = savedScrollRef.current;
    setDetailId(null);
    // Restore the scroll position after the list remounts
    requestAnimationFrame(() => scrollContainerRef.current?.scrollTo(0, y));
  }

  // Any scope change (breadcrumb / sidebar collection / tag) exits the detail view
  React.useEffect(() => {
    setDetailId(null);
  }, [scope, tagScopeId]);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const handleUploadRef = React.useRef<(files: File[], force?: boolean) => void>(
    () => {}
  );

  // ---- Drag-to-collect: written on dragstart, read on drop onto a sidebar collection ----
  const dropItemsRef = React.useRef<number[]>([]);
  const dropCollectionRef = React.useRef<number | null>(null);

  // ---- URL fetch jobs ----
  const [fetchOpen, setFetchOpen] = React.useState(false);
  const [jobIds, setJobIds] = React.useState<number[]>([]);
  const [jobs, setJobs] = React.useState<IngestJob[]>([]);

  // ---- Bulk selection ----
  const [selectedIds, setSelectedIds] = React.useState<Set<number>>(new Set());
  const [collectDialogOpen, setCollectDialogOpen] = React.useState(false);
  // Bulk tagging
  const [bulkTagOpen, setBulkTagOpen] = React.useState(false);

  const hasFilters = Boolean(
    debouncedQ || activeTags.length > 0 || color || datePreset || formats.length > 0 || fileSizes.length > 0
  );
  // Manual in-collection reorder only inside a collection scope with no filters
  const reorderEnabled = scopeCollectionId != null && !hasFilters;

  // Breadcrumb path of the current scope; tag scopes use an @ prefix (names resolve
  // from the sidebar's tag/group lists; unknown ids fall back to @#<id>)
  const scopePath = React.useMemo(() => {
    if (tagScopeId != null) {
      const tag = tags.find((t) => t.id === tagScopeId);
      if (tag) return [`@${tag.name}`];
      const group = tagGroups.find((g) => g.id === tagScopeId);
      return group ? [`@${group.name}`] : [`@#${tagScopeId}`];
    }
    if (scope === "all") return ["全部"];
    if (scope === "none") return ["未分类"];
    const byId = new Map(collections.map((c) => [c.id, c]));
    const chain: string[] = [];
    let cur = byId.get(scopeCollectionId ?? -1);
    let guard = 0;
    while (cur && guard < 10) {
      chain.unshift(cur.name);
      cur = cur.parentId != null ? byId.get(cur.parentId) : undefined;
      guard++;
    }
    return chain.length > 0 ? chain : [`#${scope}`];
  }, [scope, scopeCollectionId, collections, tagScopeId, tags, tagGroups]);
  const scopeExists =
    scope === "all" ||
    scope === "none" ||
    collections.some((c) => c.id === scopeCollectionId);
  // Invalid tag scope: the id matches neither a tag nor a group → reuse the not-found empty state
  const tagScopeExists =
    tags.some((t) => t.id === tagScopeId) ||
    tagGroups.some((g) => g.id === tagScopeId);

  // ---- Tree-order navigation: < > step between parent/child collections ----
  // The collection tree is flattened depth-first (siblings by sortOrder then id);
  // ">" from All enters the first top-level collection; disabled for uncategorized/tag scopes
  const treeOrder = React.useMemo(() => {
    const byParent = new Map<number | null, CollectionRow[]>();
    for (const c of collections) {
      const key = c.parentId ?? null;
      const list = byParent.get(key) ?? [];
      list.push(c);
      byParent.set(key, list);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    }
    const out: number[] = [];
    const walk = (parent: number | null) => {
      for (const c of byParent.get(parent) ?? []) {
        out.push(c.id);
        walk(c.id);
      }
    };
    walk(null);
    return out;
  }, [collections]);
  const treeIndex = React.useMemo(
    () => new Map(treeOrder.map((id, i) => [id, i])),
    [treeOrder]
  );
  const curTreeIdx =
    scopeCollectionId != null
      ? (treeIndex.get(scopeCollectionId) ?? null)
      : null;
  const treeNavEnabled = tagScopeId == null && scope !== "none";
  const canTreePrev =
    treeNavEnabled &&
    (scope === "all" ? false : curTreeIdx != null && curTreeIdx > 0);
  const canTreeNext =
    treeNavEnabled &&
    (scope === "all"
      ? treeOrder.length > 0
      : curTreeIdx != null && curTreeIdx < treeOrder.length - 1);

  function treeNavigate(dir: 1 | -1) {
    if (tagScopeId != null || scope === "none") return;
    if (scope === "all") {
      if (dir === 1 && treeOrder.length > 0) changeScope(String(treeOrder[0]));
      return;
    }
    if (curTreeIdx == null) return;
    const next = treeOrder[curTreeIdx + dir];
    if (next != null) changeScope(String(next));
  }

  // Keyword debounce
  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const loadSidebar = React.useCallback(async () => {
    const [c, t, g] = await Promise.all([
      fetch("/api/collections").then((r) => r.json()),
      fetch("/api/tags").then((r) => r.json()),
      fetch("/api/tag-groups").then((r) => r.json()),
    ]);
    setCollections(c.collections ?? []);
    setTotalItems(c.total ?? 0);
    setUncategorizedCount(c.uncategorized ?? 0);
    setTags(t.tags ?? []);
    setTagGroups(g.groups ?? []);
  }, []);

  React.useEffect(() => {
    loadSidebar();
  }, [loadSidebar]);

  // ---- List loading: filter/scope changes reset to page 1, infinite scroll appends ----
  const load = React.useCallback(
    async (targetPage: number, append: boolean) => {
      setLoading(true);
      const sp = new URLSearchParams();
      if (debouncedQ) sp.set("q", debouncedQ);
      if (activeTags.length > 0) sp.set("tags", activeTags.join(","));
      if (color?.mode === "family") sp.set("family", color.key);
      else if (color?.mode === "hex") sp.set("color", color.hex);
      if (tagScopeId != null) sp.set("tag", String(tagScopeId));
      else if (scope !== "all") sp.set("collection", scope);
      // Structured dimensions: format/filesize take comma-separated values, date is single
      if (datePreset) sp.set("date", datePreset);
      if (formats.length > 0) sp.set("format", formats.join(","));
      if (fileSizes.length > 0) sp.set("filesize", fileSizes.join(","));
      sp.set("page", String(targetPage));
      try {
        const resp = await fetch(`/api/items?${sp.toString()}`);
        const data: ItemsResponse = await resp.json();
        setTotal(data.total);
        setItems((prev) => (append ? [...prev, ...data.items] : data.items));
        setHasMore(data.page * data.pageSize < data.total);
      } finally {
        setLoading(false);
      }
    },
    [
      debouncedQ,
      activeTags,
      color,
      scope,
      tagScopeId,
      datePreset,
      formats,
      fileSizes,
    ]
  );

  React.useEffect(() => {
    load(1, false);
  }, [load, reloadTick]);

  React.useEffect(() => {
    setPage(1);
  }, [
    debouncedQ,
    activeTags,
    color,
    scope,
    tagScopeId,
    datePreset,
    formats,
    fileSizes,
  ]);

  // Column count persistence: read once on mount, write back on change
  React.useEffect(() => {
    const saved = Number(window.localStorage.getItem("wall-cols"));
    if (saved >= 2 && saved <= 10) setCols(saved);
  }, []);
  React.useEffect(() => {
    window.localStorage.setItem("wall-cols", String(cols));
  }, [cols]);

  // Infinite scroll paging
  const sentinelRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const ob = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !loading) {
          setPage((p) => p + 1);
        }
      },
      { rootMargin: "400px" }
    );
    ob.observe(el);
    return () => ob.disconnect();
  }, [hasMore, loading]);

  React.useEffect(() => {
    if (page > 1) load(page, true);
    // Fires on page changes only; filter-driven loads are handled by the effect above
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  // ---- Upload: shared by the file picker / drag-drop / paste entry points ----
  const pushNotice = React.useCallback((n: Omit<Notice, "id">) => {
    const id = noticeSeq++;
    setNotices((prev) => [...prev, { ...n, id }]);
    if (n.kind === "success" || n.kind === "info") {
      setTimeout(() => {
        setNotices((prev) => prev.filter((x) => x.id !== id));
      }, 6000);
    }
  }, []);

  // ---- Auto-assign newly ingested items to the current collection scope ----
  // The assign API rejects parents that have children (400); fall back to a manual-assign hint
  const autoAssignScope = React.useCallback(
    async (itemIds: number[]): Promise<void> => {
      if (scopeCollectionId == null || itemIds.length === 0) return;
      const scopeName =
        collections.find((c) => c.id === scopeCollectionId)?.name ?? "当前分类";
      try {
        const resp = await fetch(`/api/collections/${scopeCollectionId}/items`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemIds }),
        });
        if (resp.ok) {
          pushNotice({
            kind: "info",
            title: "已归入分类",
            message: `${itemIds.length} 张新图已归入「${scopeName}」`,
          });
        } else {
          const d = await resp.json().catch(() => ({}));
          pushNotice({
            kind: "info",
            title: "图片已入总库",
            message:
              d.error ??
              `「${scopeName}」包含子分类，请在详情或拖拽中归属到子分类`,
          });
        }
      } catch {
        pushNotice({
          kind: "error",
          title: "自动归类失败",
          message: "图片已入总库，可稍后在详情中手动归入当前分类",
        });
      }
    },
    [pushNotice, scopeCollectionId, collections]
  );

  const handleUpload = React.useCallback(
    async (files: File[], force = false) => {
      if (files.length === 0) return;
      const fd = new FormData();
      for (const f of files) fd.append("files", f);
      try {
        const resp = await fetch(
          `/api/items/upload${force ? "?force=1" : ""}`,
          { method: "POST", body: fd }
        );
        const data = await resp.json();
        const results: UploadResult[] = data.results ?? [];
        const dupFiles: File[] = [];
        // Ids actually saved this round (duplicates/failures contribute none)
        const savedIds = results
          .filter((r) => r.status === "saved" && r.itemId != null)
          .map((r) => r.itemId!);
        for (const r of results) {
          if (r.status === "saved") {
            pushNotice({ kind: "success", title: r.filename, message: "已入库" });
          } else if (r.status === "duplicate") {
            const f = files.find((x) => x.name === r.filename);
            if (f) dupFiles.push(f);
            pushNotice({
              kind: "duplicate",
              title: r.filename,
              message: `已存在相同图片（#${r.existingItemId}），已跳过`,
              forceFiles: f ? [f] : undefined,
            });
          } else {
            pushNotice({
              kind: "error",
              title: r.filename,
              message: r.error ?? "入库失败",
            });
          }
        }
        await autoAssignScope(savedIds);
        if (results.length > 0) {
          refresh();
          loadSidebar();
        }
      } catch (err) {
        pushNotice({
          kind: "error",
          title: "上传失败",
          message: err instanceof Error ? err.message : "网络错误",
        });
      }
    },
    [pushNotice, refresh, loadSidebar, autoAssignScope]
  );

  // Paste/drop listeners always see the latest callback (forwarded via ref)
  handleUploadRef.current = handleUpload;

  // Paste entry point
  React.useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length > 0) {
        e.preventDefault();
        handleUploadRef.current(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  // ---- External drop dispatch ----
  // dragover inspects types only: internal markers never trigger the overlay (collect/
  // reorder is handled at the component level); Files/URL data show it, drop routes by type.
  const ingestUrlsRef = React.useRef<(urls: string[]) => void>(() => {});

  const submitDownloadJobs = React.useCallback(
    async (urls: string[]) => {
      if (urls.length === 0) {
        pushNotice({
          kind: "info",
          title: "拖入内容未包含图片",
          message: "只支持拖拽网页图片或图片文件",
        });
        return;
      }
      try {
        // pageUrl omitted: drag ingest only carries direct image links
        const resp = await fetch("/api/fetch/download", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ urls }),
        });
        if (!resp.ok) {
          const d = await resp.json().catch(() => ({}));
          pushNotice({
            kind: "error",
            title: "采集失败",
            message: d.error ?? "网络错误",
          });
          return;
        }
        const d = await resp.json();
        setJobIds((prev) => [...prev, ...d.jobIds]);
      } catch {
        pushNotice({ kind: "error", title: "采集失败", message: "网络错误" });
      }
    },
    [pushNotice]
  );
  ingestUrlsRef.current = submitDownloadJobs;

  React.useEffect(() => {
    // Only external Files/uri-list signatures trigger ingest; internal drag markers
    // (cards/collections/tags/tag groups) never do; in-page img drags are harmless.
    const isExternalIngest = (types: ArrayLike<string>) => {
      const arr = Array.from(types);
      if (
        arr.includes(DRAG_ITEM_TYPE) ||
        arr.includes(DRAG_COLLECTION_TYPE) ||
        arr.includes(DRAG_TAG_TYPE) ||
        arr.includes(DRAG_TAG_GROUP_TYPE)
      )
        return false;
      return arr.includes("Files") || arr.includes("text/uri-list");
    };
    const onOver = (e: DragEvent) => {
      if (e.dataTransfer && isExternalIngest(e.dataTransfer.types)) {
        e.preventDefault();
        setDragging(true);
      }
    };
    const onLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      const dt = e.dataTransfer;
      if (!dt || !isExternalIngest(dt.types)) return;
      e.preventDefault();
      setDragging(false);
      const files = Array.from(dt.files ?? []);
      if (files.length > 0) {
        handleUploadRef.current(files);
        return;
      }
      // Web image ingest: extract URLs into the download pipeline; same-origin URLs are ignored
      const urls = extractImageUrls(dt).filter((u) => {
        try {
          return new URL(u, location.href).origin !== location.origin;
        } catch {
          return false;
        }
      });
      ingestUrlsRef.current(urls);
    };
    // Collapse the overlay when the drag ends in any way (ESC, drop back at source) to avoid sticking
    const onEnd = () => setDragging(false);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("dragend", onEnd);
    return () => {
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragend", onEnd);
    };
  }, []);

  // ---- Drag-to-collect: dropping onto a sidebar collection batch-adds ----
  const assignItems = React.useCallback(
    async (collectionId: number) => {
      const ids = dropItemsRef.current;
      dropItemsRef.current = [];
      if (ids.length === 0) return;
      const resp = await fetch(`/api/collections/${collectionId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemIds: ids }),
      });
      if (resp.ok) {
        const target = collections.find((c) => c.id === collectionId);
        pushNotice({
          kind: "success",
          title: `已加入「${target?.name ?? "分类"}」`,
          message: ids.length > 1 ? `共 ${ids.length} 项` : undefined,
        });
        refresh();
        loadSidebar();
      } else {
        const data = await resp.json().catch(() => ({}));
        pushNotice({
          kind: "error",
          title: "加入分类失败",
          message: typeof data.error === "string" ? data.error : undefined,
        });
      }
    },
    [collections, pushNotice, refresh, loadSidebar]
  );

  // Collection reparent / sibling insert / move to top: server-side cycle check alerts on failure
  const moveCollection = React.useCallback(
    async (id: number, newParent: number | null, sortOrder?: number) => {
      dropCollectionRef.current = null;
      const resp = await fetch(`/api/collections/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentId: newParent,
          ...(sortOrder !== undefined ? { sortOrder } : {}),
        }),
      });
      if (resp.ok) {
        loadSidebar();
      } else {
        const d = await resp.json().catch(() => ({}));
        window.alert(d.error ?? "移动失败");
      }
    },
    [loadSidebar]
  );

  // ---- In-collection reorder: dropping on a card inserts before it; full order persisted ----
  const reorderDrop = React.useCallback(
    async (targetItemId: number, draggedIds: number[]) => {
      if (scopeCollectionId == null) return;
      const dragged = new Set(draggedIds);
      const rest = items.filter((i) => !dragged.has(i.id));
      const idx = rest.findIndex((i) => i.id === targetItemId);
      if (idx === -1) return;
      const draggedItems = draggedIds
        .map((id) => items.find((i) => i.id === id))
        .filter((i): i is ItemSummary => Boolean(i));
      const next = [...rest.slice(0, idx), ...draggedItems, ...rest.slice(idx)];
      // Optimistic update, then persist
      setItems(next);
      const resp = await fetch(`/api/collections/${scopeCollectionId}/items`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedItemIds: next.map((i) => i.id) }),
      });
      if (!resp.ok) refresh();
    },
    [items, scopeCollectionId, refresh]
  );

  // ---- Fetch job polling: per-job status; refresh the wall when new items land ----
  const prevStatuses = React.useRef<Map<number, string>>(new Map());
  React.useEffect(() => {
    if (jobIds.length === 0) return;
    const timer = setInterval(async () => {
      try {
        const resp = await fetch(`/api/jobs?ids=${jobIds.join(",")}`);
        const data = await resp.json();
        const fresh: IngestJob[] = data.jobs ?? [];
        setJobs(fresh);
        let changed = false;
        // Jobs newly turned success: auto-assign their items to the current scope
        const newlySaved: number[] = [];
        for (const j of fresh) {
          const prev = prevStatuses.current.get(j.id);
          if (prev !== j.status) {
            changed = true;
            if (j.status === "success" && prev !== "success" && j.item_id != null) {
              newlySaved.push(j.item_id);
            }
            prevStatuses.current.set(j.id, j.status);
          }
        }
        const allDone = fresh.every(
          (j) => j.status === "success" || j.status === "failed"
        );
        if (changed && fresh.some((j) => j.status === "success")) {
          await autoAssignScope(newlySaved);
          refresh();
          loadSidebar();
        }
        if (allDone) clearInterval(timer);
      } catch {
        // Poll failures are silent; retried on the next tick
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [jobIds, refresh, loadSidebar, autoAssignScope]);

  function dismissJob(id: number) {
    setJobIds((prev) => prev.filter((x) => x !== id));
    setJobs((prev) => prev.filter((j) => j.id !== id));
  }

  function dismissNotice(id: number) {
    setNotices((prev) => prev.filter((x) => x.id !== id));
  }

  // ---- Drag-to-tag: dropping cards on a tag node bulk-adds that tag ----
  const assignTags = React.useCallback(
    async (itemIds: number[], tagName: string) => {
      const resp = await fetch("/api/items/bulk-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemIds, add: [tagName] }),
      });
      if (resp.ok) {
        const data = await resp.json();
        pushNotice({
          kind: "success",
          title: `已打标「${tagName}」`,
          message: data.updated > 1 ? `${data.updated} 项更新` : undefined,
        });
        refresh();
        loadSidebar();
      } else {
        const data = await resp.json().catch(() => ({}));
        pushNotice({ kind: "error", title: data.error ?? "打标失败" });
      }
    },
    [pushNotice, refresh, loadSidebar]
  );

  // ---- Bulk actions ----
  function toggleSelect(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function batchDelete() {
    if (
      !window.confirm(
        `删除选中的 ${selectedIds.size} 个条目？磁盘原图与缩略图将一并清除。`
      )
    )
      return;
    for (const id of selectedIds) {
      await fetch(`/api/items/${id}`, { method: "DELETE" });
    }
    setSelectedIds(new Set());
    refresh();
    loadSidebar();
    pushNotice({ kind: "info", title: "批量删除完成" });
  }

  function toggleTag(name: string) {
    setActiveTags((prev) =>
      prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name]
    );
  }

  function clearFilters() {
    setQ("");
    setDebouncedQ("");
    setActiveTags([]);
    setColor(null);
    setDatePreset(null);
    setFormats([]);
    setFileSizes([]);
  }

  return (
    <>
      {/* Top bar: single-row header — logo + centered search + right-side actions;
          tree nav/filters/slider/counters live in the content toolbar below */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-4 bg-background px-4">
        {/* Brand mark + sidebar collapse toggle */}
        <div className="flex flex-none items-center gap-2">
          <BrandMark />
          <button
            type="button"
            onClick={toggleSidebar}
            className="side-row rounded-md p-1.5 text-muted-foreground hover:text-foreground"
            title={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
            aria-label={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        </div>
        {/* Centered pill search box, white on focus with a thin accent ring */}
        <div className="flex min-w-0 flex-1 justify-center">
          <div className="relative w-full min-w-40 max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索标题、描述、标签、来源…（多词空格分隔）"
              className="h-8 rounded-full border-0 bg-muted pl-9 focus-visible:bg-card focus-visible:ring-1 focus-visible:ring-accent/40 hover:bg-secondary"
            />
            {q && (
              <button
                onClick={() => setQ("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="清空关键词"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        {/* Right-side actions */}
        <div className="flex flex-none items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            className="rounded-md bg-border hover:bg-muted-foreground/15"
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus />
            上传
          </Button>
          <Button size="sm" className="rounded-md" onClick={() => setFetchOpen(true)}>
            <Link2 />
            网页抓取
          </Button>
          <ThemeToggle />
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml"
          multiple
          hidden
          onChange={(e) => {
            handleUploadRef.current(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </header>

      <Sidebar
        collections={collections}
        totalCount={totalItems}
        uncategorizedCount={uncategorizedCount}
        scope={scope}
        onScopeChange={changeScope}
        tags={tags}
        tagGroups={tagGroups}
        tagScopeId={tagScopeId}
        onTagScope={changeTagScope}
        activeTags={activeTags}
        onToggleTag={toggleTag}
        onCollectionsChanged={loadSidebar}
        onTagsChanged={loadSidebar}
        onAssignTags={assignTags}
        dropItemsRef={dropItemsRef}
        dropCollectionRef={dropCollectionRef}
        onAssignItems={assignItems}
        onMoveCollection={moveCollection}
        collapsed={sidebarCollapsed}
      />

      {/* Wall: CSS multi-column masonry ordered by in-collection/import time;
          while detailId is set the list area swaps to the detail panel (topbar/sidebar kept) */}
      <main
        className={cn(
          "flex h-screen flex-col overflow-hidden pt-14 transition-[padding] duration-200",
          sidebarCollapsed ? "pl-14" : "pl-60"
        )}
      >
        {/* Toolbar stays fixed; the wheel only scrolls the wall below */}
        <div className="z-20 bg-background px-4 pb-2 pt-5">
          <div className="flex items-center gap-2">
            {/* Tree-order prev/next only makes sense on the list view */}
            {detailId == null && (
            <div className="flex flex-none items-center gap-0.5">
              <button
                onClick={() => treeNavigate(-1)}
                disabled={!canTreePrev}
                className={cn(
                  "rounded-xs p-1 transition-colors",
                  canTreePrev
                    ? "text-muted-foreground hover:bg-secondary hover:text-foreground"
                    : "cursor-not-allowed text-muted-foreground/40"
                )}
                title={canTreePrev ? "上一个分类（树序）" : "无上一个分类"}
                aria-label="上一个分类"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => treeNavigate(1)}
                disabled={!canTreeNext}
                className={cn(
                  "rounded-xs p-1 transition-colors",
                  canTreeNext
                    ? "text-muted-foreground hover:bg-secondary hover:text-foreground"
                    : "cursor-not-allowed text-muted-foreground/40"
                )}
                title={canTreeNext ? "下一个分类（树序）" : "无下一个分类"}
                aria-label="下一个分类"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            )}
            {/* Breadcrumb: tag scopes use an @ prefix */}
            <div className="flex min-w-0 flex-none items-center gap-1 text-sm">
              {(scope !== "all" || tagScopeId != null) && (
                <>
                  <button
                    onClick={() =>
                      tagScopeId != null ? changeTagScope(null) : changeScope("all")
                    }
                    className="text-muted-foreground hover:text-foreground"
                  >
                    全部
                  </button>
                  <span className="text-muted-foreground">/</span>
                </>
              )}
              <span className="truncate font-medium">{scopePath.join(" / ")}</span>
              {/* Small marker: current collection's icon and accent color */}
              {(() => {
                const cur = collections.find((c) => c.id === scopeCollectionId);
                if (!cur || (!cur.icon && !cur.color)) return null;
                const Icon = getCollectionIcon(cur.icon);
                if (!Icon) return null;
                return cur.color ? (
                  <Icon className="h-3 w-3 flex-none" style={{ color: cur.color }} />
                ) : (
                  <Icon className="h-3 w-3 flex-none" />
                );
              })()}
            </div>
            <div className="ml-3 flex items-center">
              <FilterBar
                openId={filterOpenId}
                onOpenChange={setFilterOpenId}
                color={color}
                onColorChange={setColor}
                datePreset={datePreset}
                onDatePresetChange={setDatePreset}
                formats={formats}
                onFormatsChange={setFormats}
                fileSizes={fileSizes}
                onFileSizesChange={setFileSizes}
              />
            </div>
            {/* Column slider: 2-10 columns, persisted in localStorage */}
            <div
              className="ml-auto flex flex-none items-center gap-1.5"
              title="调整缩略图大小（列数）"
            >
              <input
                type="range"
                min={2}
                max={10}
                step={1}
                value={cols}
                onChange={(e) => setCols(Number(e.target.value))}
                className="w-24"
                style={{ accentColor: "var(--accent)" }}
                aria-label="缩略图列数"
              />
              <span className="w-5 text-right text-xs tabular-nums text-muted-foreground">
                {cols}
              </span>
            </div>
          </div>
          {/* Count + clear filters + scope hint (list view only) */}
          {detailId == null && (
          <div className="mt-1.5 flex h-7 items-center justify-between text-xs text-muted-foreground">
            <div className="flex items-center gap-3">
              <span>{hasFilters ? `${total} 个结果` : `${total} 个素材`}</span>
              {hasFilters && (
                <button
                  onClick={clearFilters}
                  className="text-accent-ink hover:underline"
                >
                  清除筛选
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              {tagScopeId != null && <span>标签范围：组为组内标签素材并集</span>}
              {scope === "none" && <span>不属于任何分类</span>}
            </div>
          </div>
          )}
        </div>
        {/* Wall: the only scrollable region (wheel over sidebar/topbar/toolbar never scrolls) */}
        <div ref={scrollContainerRef} className="min-h-0 flex-1 overflow-y-auto">
          <div className="p-4 pt-3">
          {detailId != null ? (
            <div className="h-full">
              <ItemDetailPanel
                itemId={detailId}
                onClose={closeDetail}
                onNavigate={setDetailId}
              />
            </div>
          ) : (
            <>
          {tagScopeId != null && !tagScopeExists && !loading ? (
            /* Invalid tag scope reuses the not-found empty state */
            <div className="mx-auto mt-16 max-w-md rounded-sm border border-border bg-card p-8 text-center">
              <p className="text-sm text-muted-foreground">标签或标签组不存在或已被删除</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => changeTagScope(null)}
              >
                回到全部
              </Button>
            </div>
          ) : scope !== "all" && !scopeExists && !loading ? (
            /* Invalid collection id shows the back-to-all empty state */
            <div className="mx-auto mt-16 max-w-md rounded-sm border border-border bg-card p-8 text-center">
              <p className="text-sm text-muted-foreground">分类不存在或已被删除</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => changeScope("all")}
              >
                回到全部
              </Button>
            </div>
          ) : items.length > 0 ? (
            <div className="gap-3" style={{ columnCount: cols }}>
              {items.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  selected={selectedIds.has(item.id)}
                  onToggleSelect={() => toggleSelect(item.id)}
                  dragIds={
                    selectedIds.size > 0 && selectedIds.has(item.id)
                      ? [...selectedIds]
                      : [item.id]
                  }
                  onDragIds={(ids) => {
                    dropItemsRef.current = ids;
                  }}
                  reorderable={reorderEnabled}
                  onReorderDrop={(draggedIds) =>
                    reorderDrop(item.id, draggedIds)
                  }
                  onOpen={openDetail}
                />
              ))}
            </div>
          ) : loading ? (
            <div className="flex h-64 items-center justify-center text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              加载中…
            </div>
          ) : total === 0 && !hasFilters ? (
            scope === "none" ? (
              /* Empty uncategorized state */
              <div className="mx-auto mt-16 max-w-md rounded-sm border border-border bg-card p-8 text-center">
                <h2 className="text-lg font-light">没有未分类的素材</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  所有素材都已归入分类。把卡片拖到左侧分类上即可重新归类。
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => changeScope("all")}
                >
                  查看全部
                </Button>
              </div>
            ) : (
              /* Empty-library onboarding */
              <div className="mx-auto mt-16 max-w-md rounded-sm border border-border bg-card p-8 text-center">
                <h2 className="text-lg font-light">图墙还是空的</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  三种方式保存第一张图片：把图片文件拖进页面、
                  直接粘贴剪贴板里的图、或从网页 URL 抓取。
                </p>
                <div className="mt-5 flex justify-center gap-2">
                  <Button onClick={() => fileInputRef.current?.click()}>
                    <ImagePlus />
                    选择文件上传
                  </Button>
                  <Button variant="outline" onClick={() => setFetchOpen(true)}>
                    <Link2 />
                    从网页抓取
                  </Button>
                </div>
              </div>
            )
          ) : (
            !loading &&
            hasFilters && (
              /* No-match empty state */
              <div className="mx-auto mt-16 max-w-md rounded-sm border border-border bg-card p-8 text-center">
                <p className="text-sm text-muted-foreground">
                  没有符合当前筛选的素材
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={clearFilters}
                >
                  清除筛选，查看全部
                </Button>
              </div>
            )
          )}

          <div ref={sentinelRef} className="h-10" />
          {loading && items.length > 0 && (
            <div className="flex justify-center py-4 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          )}
            </>
          )}
          </div>
        </div>
      </main>

      {/* Drag overlay: external drops show "drop to save" */}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/70">
          <div className="rounded-sm border-2 border-dashed border-accent px-10 py-6 text-lg">
            松开即入库
          </div>
        </div>
      )}

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-sm border border-border bg-card px-3 py-2 shadow-lg">
          <span className="text-sm">已选 {selectedIds.size} 项</span>
          <Button size="sm" onClick={() => setCollectDialogOpen(true)}>
            <FolderPlus />
            加入分类
          </Button>
          <Button size="sm" onClick={() => setBulkTagOpen(true)}>
            <Tag />
            打标签
          </Button>
          <Button variant="destructive" size="sm" onClick={batchDelete}>
            <Trash2 />
            删除
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSelectedIds(new Set())}
          >
            取消
          </Button>
        </div>
      )}

      <FetchDialog
        open={fetchOpen}
        onClose={() => setFetchOpen(false)}
        onSubmitted={(ids) => {
          setJobIds((prev) => [...prev, ...ids]);
          prevStatuses.current.clear();
        }}
      />

      <AddToCollectionsDialog
        open={collectDialogOpen}
        onClose={() => setCollectDialogOpen(false)}
        itemIds={[...selectedIds]}
        onDone={() => {
          setSelectedIds(new Set());
          pushNotice({ kind: "success", title: "已加入分类" });
        }}
      />

      {/* Bulk tag dialog */}
      <BulkTagDialog
        open={bulkTagOpen}
        itemIds={[...selectedIds]}
        allTags={tags}
        onClose={() => setBulkTagOpen(false)}
        onDone={(updated) => {
          setSelectedIds(new Set());
          refresh();
          loadSidebar();
          pushNotice({
            kind: "success",
            title: "批量打标完成",
            message: `${updated} 项更新`,
          });
        }}
      />

      {/* Upload result notices */}
      <div className="fixed bottom-4 right-4 z-40 flex w-80 flex-col gap-2">
        {notices.map((n) => (
          <div
            key={n.id}
            className={cn(
              "rounded-xs border bg-card p-3 text-sm shadow-lg",
              n.kind === "error" ? "border-destructive/50" : "border-border"
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 truncate font-medium">{n.title}</p>
              <button
                onClick={() => dismissNotice(n.id)}
                className="shrink-0 text-muted-foreground hover:text-foreground"
                aria-label="忽略"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
            {n.message && (
              <p className="mt-0.5 text-xs text-muted-foreground">{n.message}</p>
            )}
            {n.forceFiles && n.forceFiles.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => {
                  handleUploadRef.current(n.forceFiles!, true);
                  dismissNotice(n.id);
                }}
              >
                仍要保存
              </Button>
            )}
          </div>
        ))}
      </div>

      <JobToasts jobs={jobs} onDismiss={dismissJob} />
    </>
  );
}

// useSearchParams requires a Suspense boundary (Next.js requirement)
export function WallShell() {
  return (
    <React.Suspense
      fallback={
        <div className="flex h-64 items-center justify-center text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          加载中…
        </div>
      }
    >
      <WallShellInner />
    </React.Suspense>
  );
}

// Add-to-collections dialog: multi-select targets; one item can join multiple collections
function AddToCollectionsDialog({
  open,
  onClose,
  itemIds,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  itemIds: number[];
  onDone: () => void;
}) {
  const [rows, setRows] = React.useState<CollectionRow[]>([]);
  const [checked, setChecked] = React.useState<Set<number>>(new Set());
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setChecked(new Set());
    fetch("/api/collections")
      .then((r) => r.json())
      .then((d) => setRows(d.collections ?? []));
  }, [open]);

  async function submit() {
    setSaving(true);
    try {
      for (const cid of checked) {
        await fetch(`/api/collections/${cid}/items`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemIds }),
        });
      }
      onDone();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="加入分类">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          还没有分类，可先在左侧「新建分类」。
        </p>
      ) : (
        <>
          <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            {rows.map((c) => {
              // Membership rule: parents with children never take items directly; disabled here
              const isParent = rows.some((r) => r.parentId === c.id);
              return (
                <label
                  key={c.id}
                  className={`flex items-center gap-2 rounded-xs px-2 py-1.5 text-sm ${
                    isParent
                      ? "cursor-default text-muted-foreground"
                      : "cursor-pointer hover:bg-secondary"
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={isParent}
                    checked={checked.has(c.id)}
                    onChange={() =>
                      setChecked((prev) => {
                        const next = new Set(prev);
                        if (next.has(c.id)) next.delete(c.id);
                        else next.add(c.id);
                        return next;
                      })
                    }
                  />
                  {c.parentId != null && (
                    <span className="text-muted-foreground">↳</span>
                  )}
                  {c.name}
                  {isParent && (
                    <span className="text-xs text-muted-foreground">
                      （含子分类，请选具体子分类）
                    </span>
                  )}
                </label>
              );
            })}
          </div>
          <div className="mt-4 flex justify-end">
            <Button onClick={submit} disabled={saving || checked.size === 0}>
              {saving && <Loader2 className="animate-spin" />}
              加入 {checked.size > 0 ? `${checked.size} 个分类` : ""}
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
