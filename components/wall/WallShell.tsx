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
  /** 重复项可一键强制保存（spec 2.6） */
  forceFiles?: File[];
};

let noticeSeq = 1;

// 图墙主壳（upgrade-collections-gallery-browse task 3.1–3.7、4.1–4.4、6.2–6.4）：
// 单页范围浏览（URL ?collection= 承载，可回退）、卡片拖拽归类、集内排序、
// 外部拖入采集（types 分发：内部标记 → 归类/排序；URL → 下载入库；文件 → 上传，design D9）

function extractImageUrls(dt: DataTransfer): string[] {
  const urls: string[] = [];
  // text/uri-list 优先（拖 <img> 时 Chrome 必带），# 开头是注释行
  const uriList = dt.getData("text/uri-list");
  if (uriList) {
    for (const line of uriList.split(/\r?\n/)) {
      const u = line.trim();
      if (u && !u.startsWith("#") && /^https?:\/\//.test(u)) urls.push(u);
    }
  }
  // 回退：从 text/html 里取 img src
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

  // ---- 范围（task 3.1/3.3 + sync-tags-and-collection-icons task 4.1）：
  // ?collection=all|none|<id> 或 ?tag=<id>，URL 承载可回退；两者互斥（tag 优先，互写清除对方） ----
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
    // 切到分类范围即退出标签范围（互斥互写，design D8）
    const target = v === "all" ? "/" : `/?collection=${v}`;
    router.push(target);
  }

  function changeTagScope(id: number | null) {
    const target = id == null ? "/" : `/?tag=${id}`;
    router.push(target);
  }

  // ---- 筛选状态 ----
  const [q, setQ] = React.useState("");
  const [debouncedQ, setDebouncedQ] = React.useState("");
  const [activeTags, setActiveTags] = React.useState<string[]>([]);
  const [color, setColor] = React.useState<ColorFilter>(null);
  // 结构化筛选维度（filter-dims-v2）：导入时间/类型/大小
  const [datePreset, setDatePreset] = React.useState<DatePreset | null>(null);
  const [formats, setFormats] = React.useState<FormatKey[]>([]);
  const [fileSizes, setFileSizes] = React.useState<FileSizeKey[]>([]);
  // 筛选下拉单实例展开（FilterBar 受控）
  const [filterOpenId, setFilterOpenId] = React.useState<string | null>(null);
  // 侧栏收起（zcool-sidebar-collapse + scroll-isolation-adaptive）：
  // 手动偏好存 localStorage；无偏好时跟随窗口宽度（<1280px 自动收起）
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const sidebarPrefRef = React.useRef<"collapsed" | "expanded" | null>(null);
  React.useEffect(() => {
    try {
      sidebarPrefRef.current = localStorage.getItem(
        "desginseek-sidebar"
      ) as "collapsed" | "expanded" | null;
    } catch {
      sidebarPrefRef.current = null;
    }
    const apply = () => {
      // 窄窗口强制收起（自适应优先）；宽窗口用手动偏好（无偏好则展开）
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
      localStorage.setItem("desginseek-sidebar", next ? "collapsed" : "expanded");
    } catch {
      // 仅本次会话生效
    }
  }
  // 图墙列数（task 2.4）：滑块 2~10，localStorage 持久化
  const [cols, setCols] = React.useState(5);

  // ---- 列表状态 ----
  const [items, setItems] = React.useState<ItemSummary[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [hasMore, setHasMore] = React.useState(false);
  const [reloadTick, setReloadTick] = React.useState(0);
  const refresh = React.useCallback(() => setReloadTick((t) => t + 1), []);

  // ---- 侧栏数据 ----
  const [collections, setCollections] = React.useState<CollectionRow[]>([]);
  const [tags, setTags] = React.useState<TagRow[]>([]);
  const [tagGroups, setTagGroups] = React.useState<TagGroupRow[]>([]);
  const [totalItems, setTotalItems] = React.useState(0);
  const [uncategorizedCount, setUncategorizedCount] = React.useState(0);

  // ---- 上传 / 提示 ----
  const [notices, setNotices] = React.useState<Notice[]>([]);
  const [dragging, setDragging] = React.useState(false);
  // 详情查看：在图墙列表区域原地打开（左侧栏/顶栏保留），返回后恢复列表滚动位置
  const [detailId, setDetailId] = React.useState<number | null>(null);
  const savedScrollRef = React.useRef(0);
  // 图墙唯一滚动容器（scroll-isolation-adaptive）：页面本体不滚，滚动记忆也挂这里
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);

  function openDetail(id: number) {
    savedScrollRef.current = scrollContainerRef.current?.scrollTop ?? 0;
    setDetailId(id);
  }

  function closeDetail() {
    const y = savedScrollRef.current;
    setDetailId(null);
    // 列表重新挂载后恢复原滚动位置
    requestAnimationFrame(() => scrollContainerRef.current?.scrollTo(0, y));
  }
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const handleUploadRef = React.useRef<(files: File[], force?: boolean) => void>(
    () => {}
  );

  // ---- 拖拽归类（task 4.1/4.2）：dragstart 写入、drop 到侧栏分类时读取 ----
  const dropItemsRef = React.useRef<number[]>([]);
  const dropCollectionRef = React.useRef<number | null>(null);

  // ---- URL 抓取任务 ----
  const [fetchOpen, setFetchOpen] = React.useState(false);
  const [jobIds, setJobIds] = React.useState<number[]>([]);
  const [jobs, setJobs] = React.useState<IngestJob[]>([]);

  // ---- 批量选择 ----
  const [selectedIds, setSelectedIds] = React.useState<Set<number>>(new Set());
  const [collectDialogOpen, setCollectDialogOpen] = React.useState(false);
  // 批量打标（sync-tags-and-collection-icons task 3.4/3.5）
  const [bulkTagOpen, setBulkTagOpen] = React.useState(false);

  const hasFilters = Boolean(
    debouncedQ || activeTags.length > 0 || color || datePreset || formats.length > 0 || fileSizes.length > 0
  );
  // 集内人工排序仅在分类范围内且无筛选时开放（task 3.5）
  const reorderEnabled = scopeCollectionId != null && !hasFilters;

  // 当前范围的名称与面包屑路径（task 3.1 + sync-tags-and-collection-icons task 4.4）：
  // 标签范围用 @ 前缀（标签 <id> 无名称稳定来源，取侧栏当前标签/组名；组名加 @组/ 形态）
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
  // 标签范围失效（task 4.1）：id 不在标签也不在组里 → 复用「不存在」空态
  const tagScopeExists =
    tags.some((t) => t.id === tagScopeId) ||
    tagGroups.some((g) => g.id === tagScopeId);

  // ---- 树序导航（toolbar-billfish-redesign task 2.3）：< > 在母集与子集间上下跳转 ----
  // 深度优先展开分类树为顺序数组（同级按 sortOrder，再按 id 稳定排序），
  // 「全部」按 > 进第一个顶层分类；未分类与标签范围不支持（按钮禁用）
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

  // 关键词防抖（task 3.2）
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

  // ---- 列表加载：筛选/范围变化重置到第 1 页，滚动翻页追加 ----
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
      // 结构化筛选维度（filesize-band-filter）：format/filesize 多值逗号分隔，date 单值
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

  // 列数持久化（task 2.4）：挂载读一次，变化写回
  React.useEffect(() => {
    const saved = Number(window.localStorage.getItem("wall-cols"));
    if (saved >= 2 && saved <= 10) setCols(saved);
  }, []);
  React.useEffect(() => {
    window.localStorage.setItem("wall-cols", String(cols));
  }, [cols]);

  // 滚动翻页（task 3.1）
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
    // 仅翻页触发；筛选变化的加载由上面 effect 负责
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  // ---- 上传（task 2.3）：文件选择 / 拖拽 / 粘贴 三入口共用 ----
  const pushNotice = React.useCallback((n: Omit<Notice, "id">) => {
    const id = noticeSeq++;
    setNotices((prev) => [...prev, { ...n, id }]);
    if (n.kind === "success" || n.kind === "info") {
      setTimeout(() => {
        setNotices((prev) => prev.filter((x) => x.id !== id));
      }, 6000);
    }
  }, []);

  // ---- 上传/采集自动归类（scope 为具体分类时）----
  // 新入库条目直接归入当前分类；归属 API 自带规则：含子分类的母集返回 400，此时提示手动归类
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
        // 本次实际入库的新条目 id（duplicate/failed 无新条目）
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
        // 上传自动归类：当前在具体分类范围时，新入库条目直接归入该分类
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

  // 粘贴/拖拽监听里的回调始终保持最新（ref 转发）
  handleUploadRef.current = handleUpload;

  // 粘贴入口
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

  // ---- 拖入分发（task 6.2/6.3/6.4，design D9）----
  // dragover 只看 types：内部标记不触发遮罩（归类/排序在组件层处理）；
  // Files / URL 数据 → 显示「松开即入库」遮罩；drop 时按类型分流。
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
        // pageUrl 缺省（task 6.1）：拖拽采集只有图片直链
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
    // 只认外部图片/文件特征：内部标记（卡片/分类/标签/标签组）永不触发采集遮罩；
    // 站内 img 默认拖拽（详情大图/略图已禁 draggable）即使漏出也不带这些特征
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
      // 网页图片采集（task 6.3）：提取 URL 走下载链路；站内 URL（误拖站内图）忽略
      const urls = extractImageUrls(dt).filter((u) => {
        try {
          return new URL(u, location.href).origin !== location.origin;
        } catch {
          return false;
        }
      });
      ingestUrlsRef.current(urls);
    };
    // 拖拽以任何方式结束（含 ESC 取消、拖回源处松手）都收起遮罩，避免卡死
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

  // ---- 拖拽归类执行（task 4.2）：drop 到侧栏分类 = 批量加入 ----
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

  // 分类换父 / 同级插入 / 回顶层（task 4.3）：服务端环校验，失败弹原因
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

  // ---- 集内排序（task 3.5）：拖放目标卡片 = 插到它前面，全量序回传 ----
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
      // 乐观更新，再持久化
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

  // ---- 抓取任务轮询（task 2.5）：状态逐项可见；有新入库则刷新墙 ----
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
        // 新变为 success 的 job：其入库条目要自动归入当前分类范围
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
          // 采集自动归类：与上传同规则（scope 为具体分类时归入，母集由 API 拒绝并提示）
          await autoAssignScope(newlySaved);
          refresh();
          loadSidebar();
        }
        if (allDone) clearInterval(timer);
      } catch {
        // 轮询失败静默，下个周期重试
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

  // ---- 拖拽打标（sync-tags-and-collection-icons task 3.2/D9）：卡片拖到标签节点 = 批量加该标签 ----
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

  // ---- 批量操作（task 4.2）----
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
      {/* 顶栏（zcool-header-layout）：站酷式单行通栏——logo + 居中搜索 + 右侧操作组；
          树导航/筛选/滑块/计数下沉为内容区工具条（随内容滚动，站酷同行为） */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-4 bg-background px-4">
        {/* 品牌（从侧栏上移，站酷通栏 logo 位）+ 侧栏收起开关（站酷同位置） */}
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
        {/* 居中搜索框（胶囊浅底无边框，聚焦白底 + 洋红细环） */}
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
        {/* 右侧操作组 */}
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

      {/* 图墙（task 3.1）：CSS 多列瀑布流，范围内按集内序/入库时间序；
          detailId 时列表区域原地切换为详情面板（顶栏/侧栏保留） */}
      <main
        className={cn(
          "flex h-screen flex-col overflow-hidden pt-14 transition-[padding] duration-200",
          sidebarCollapsed ? "pl-14" : "pl-60"
        )}
      >
        {/* 工具条（scroll-isolation-adaptive）：固定不滚；滚轮只作用于下方图墙 */}
        <div className="z-20 bg-background px-4 pb-2 pt-5">
          {/* 工具条（zcool-header-layout）：站酷式随内容滚动——树导航/面包屑/筛选/滑块/计数 */}
          <div className="flex items-center gap-2">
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
            {/* 面包屑：标签范围 @ 前缀 */}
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
              {/* 分类标记小号同步（task 4.4）：当前分类的图标与主题色 */}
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
            {/* 列数滑块（task 2.4）：2~10 列，localStorage 持久化 */}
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
          {/* 计数 + 清除筛选 + 范围说明 */}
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
        </div>
        {/* 图墙：唯一滚动区（鼠标在侧栏/顶栏/工具条上滚动不产生页面滚动） */}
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
            /* 标签范围不存在（task 4.1）：无效 id 复用「不存在」空态模式 */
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
            /* 分类不存在（task 3.6）：无效 id 显示回全部入口 */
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
              /* 未分类清空（task 3.1） */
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
              /* 空库引导（task 3.1） */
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
              /* 无匹配空态（task 3.2） */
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

      {/* 拖拽遮罩（task 6.2）：外部拖入显示「松开即入库」 */}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/70">
          <div className="rounded-sm border-2 border-dashed border-accent px-10 py-6 text-lg">
            松开即入库
          </div>
        </div>
      )}

      {/* 右侧详情面板（已改为列表区原地查看，见 main 内条件渲染） */}

      {/* 批量操作条（task 4.2） */}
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

      {/* 批量打标弹层（sync-tags-and-collection-icons task 3.4） */}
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

      {/* 上传结果提示 */}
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

// useSearchParams 需要 Suspense 边界（Next.js 要求）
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

// 批量加入分类对话框（task 4.4）：多选目标分类，一个条目可属多个分类（多归属不变）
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
              // 归属规则：含子分类的母集不直接收图（仅查看聚合），弹窗内禁选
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
