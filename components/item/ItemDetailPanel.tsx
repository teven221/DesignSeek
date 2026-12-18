"use client";

/* eslint-disable @next/next/no-img-element */
import * as React from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FlipHorizontal2,
  FlipVertical2,
  Loader2,
  Maximize,
  Pencil,
  RotateCcw,
  RotateCw,
  SquareDashed,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TagAutoComplete } from "@/components/item/TagAutoComplete";
import { RegionOverlay, type Region } from "@/components/item/RegionOverlay";
import { ColorDistribution } from "@/components/item/ColorDistribution";
import type { CollectionRow, ItemDetail, ItemSummary, TagRow } from "@/lib/types";
import { cn } from "@/lib/utils";

// 条目详情面板（Billfish 式）：不再独立跳页，由图墙壳层嵌在右侧打开，左侧栏/图墙保留可见。
// 工具栏——前后切换 + 位置指示、缩放（25%–200%，画板固定大小，超出出滚动条）、
// 全屏、水平/垂直翻转、框选标注（icon 化）；
// 底部略图条（触底续页，点击切换条目）；
// 右侧栏——标签、区域标注 chips（可叉掉删除）、备注、来源网址、所属收藏集、素材信息

const STRIP_PAGE_SIZE = 60;
const ZOOM_MIN = 25;
const ZOOM_MAX = 200;
const ZOOM_STEP = 5;

// 收藏集树序展开（归属规则）：含子分类的母集只作分组标题不可勾选（查看时点它聚合全部子集图片），
// 条目归属到叶子分类；无子集的分类（含顶级叶子）可直接勾选。按 sortOrder 深度优先排。
function collectionsTreeRows(
  rows: CollectionRow[]
): { row: CollectionRow; depth: number; isParent: boolean }[] {
  const byParent = new Map<number | null, CollectionRow[]>();
  for (const r of rows) {
    const list = byParent.get(r.parentId) ?? [];
    list.push(r);
    byParent.set(r.parentId, list);
  }
  const parentIds = new Set(rows.map((r) => r.parentId));
  const out: { row: CollectionRow; depth: number; isParent: boolean }[] = [];
  const walk = (parentId: number | null, depth: number) => {
    for (const r of (byParent.get(parentId) ?? []).sort(
      (a, b) => a.sortOrder - b.sortOrder
    )) {
      const isParent = parentIds.has(r.id);
      out.push({ row: r, depth, isParent });
      if (isParent) walk(r.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function ItemDetailPanel({
  itemId,
  onClose,
  onNavigate,
}: {
  itemId: number;
  /** 关闭面板（删除成功 / 点 × / ESC） */
  onClose: () => void;
  /** 略图条/前后按钮切换到另一条目 */
  onNavigate: (id: number) => void;
}) {
  const [item, setItem] = React.useState<ItemDetail | null>(null);
  const [error, setError] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [tagsText, setTagsText] = React.useState("");
  const [allTags, setAllTags] = React.useState<TagRow[]>([]);
  const [tagGroups, setTagGroups] = React.useState<{ id: number; name: string }[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [savedFlash, setSavedFlash] = React.useState(false);
  const [collections, setCollections] = React.useState<CollectionRow[]>([]);
  const [deleting, setDeleting] = React.useState(false);
  const [regionsMode, setRegionsMode] = React.useState(false);
  const [regions, setRegions] = React.useState<Region[]>([]);
  // 右栏区域 chip 悬浮时在图上高亮对应区域（默认不显示任何区域框）
  const [hoverRegionId, setHoverRegionId] = React.useState<number | null>(null);

  // 查看器状态：缩放（百分比）/ 水平镜像 / 垂直镜像 / 旋转（90° 步进）/ 全屏
  const [zoom, setZoom] = React.useState(100);
  const [flipH, setFlipH] = React.useState(false);
  const [flipV, setFlipV] = React.useState(false);
  const [rotation, setRotation] = React.useState(0);
  const [fullscreen, setFullscreen] = React.useState(false);
  const stageRef = React.useRef<HTMLDivElement>(null);

  // 底部略图条数据（入库时间倒序，触底续页）
  const [strip, setStrip] = React.useState<ItemSummary[]>([]);
  const [stripTotal, setStripTotal] = React.useState(0);
  const stripPageRef = React.useRef(0);
  const stripRef = React.useRef<HTMLDivElement>(null);

  const loadItem = React.useCallback(async () => {
    const resp = await fetch(`/api/items/${itemId}`);
    const data = await resp.json();
    if (!resp.ok) {
      setError(data.error ?? "加载失败");
      return;
    }
    const it: ItemDetail = data.item;
    setItem(it);
    setDescription(it.description);
    setTagsText(it.tags.map((t) => t.name).join(", "));
  }, [itemId]);

  React.useEffect(() => {
    if (Number.isInteger(itemId)) loadItem();
  }, [itemId, loadItem]);

  // 区域标注：与图上叠加层共用一份状态（右栏 chips 同源）
  const loadRegions = React.useCallback(async () => {
    const resp = await fetch(`/api/items/${itemId}/regions`);
    if (!resp.ok) return;
    const data = await resp.json();
    setRegions((data.regions ?? []) as Region[]);
  }, [itemId]);

  React.useEffect(() => {
    if (Number.isInteger(itemId)) void loadRegions();
  }, [itemId, loadRegions]);

  // 切换条目：查看器状态复位（新图从 100% 正向看起）
  React.useEffect(() => {
    setZoom(100);
    setFlipH(false);
    setFlipV(false);
    setRotation(0);
    setRegionsMode(false);
  }, [itemId]);

  const loadCollections = React.useCallback(async () => {
    const resp = await fetch(`/api/collections?item=${itemId}`);
    const data = await resp.json();
    setCollections(data.collections ?? []);
  }, [itemId]);

  React.useEffect(() => {
    if (Number.isInteger(itemId)) loadCollections();
  }, [itemId, loadCollections]);

  // 全量标签（自动补全数据源）
  React.useEffect(() => {
    fetch("/api/tags")
      .then((r) => r.json())
      .then((d) => setAllTags(d.tags ?? []))
      .catch(() => {});
  }, []);

  // 标签组（已有标签点选区按组分组展示）
  React.useEffect(() => {
    fetch("/api/tag-groups")
      .then((r) => r.json())
      .then((d) => setTagGroups(d.groups ?? []))
      .catch(() => {});
  }, []);

  // 已有标签点选：输入框里已有的名字集合（以输入框为准）
  const selectedTagNames = React.useMemo(
    () =>
      new Set(
        tagsText
          .split(/[,，]/)
          .map((t) => t.trim())
          .filter(Boolean)
      ),
    [tagsText]
  );

  function toggleTag(name: string) {
    const parts = tagsText
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const idx = parts.indexOf(name);
    if (idx >= 0) parts.splice(idx, 1);
    else parts.push(name);
    setTagsText(parts.join(", "));
  }

  // ESC 关闭面板
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // ---- 略图条：按页拉取；首载后若当前条目还没出现则继续翻页直到找到（保证 N/M 与前后切换正确）
  const fetchStripPage = React.useCallback(async (page: number) => {
    const resp = await fetch(`/api/items?page=${page}&pageSize=${STRIP_PAGE_SIZE}`);
    const data = await resp.json();
    return {
      items: (data.items ?? []) as ItemSummary[],
      total: Number(data.total ?? 0),
    };
  }, []);

  React.useEffect(() => {
    if (!Number.isInteger(itemId)) return;
    let cancelled = false;
    (async () => {
      let list = stripPageRef.current === 0 ? [] : strip;
      let total = stripTotal;
      let page = stripPageRef.current;
      const contains = () => list.some((i) => i.id === itemId);
      if (list.length === 0 || !contains()) {
        if (list.length === 0) {
          const first = await fetchStripPage(1);
          if (cancelled) return;
          list = first.items;
          total = first.total;
          page = 1;
        }
        while (!contains() && list.length < total) {
          const next = await fetchStripPage(page + 1);
          if (cancelled) return;
          if (next.items.length === 0) break;
          list = [...list, ...next.items];
          total = next.total;
          page += 1;
        }
      }
      stripPageRef.current = page;
      setStrip(list);
      setStripTotal(total);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, fetchStripPage]);

  const loadMoreStrip = React.useCallback(async () => {
    if (strip.length >= stripTotal || stripPageRef.current === 0) return;
    const next = await fetchStripPage(stripPageRef.current + 1);
    if (next.items.length === 0) return;
    stripPageRef.current += 1;
    setStrip((prev) => {
      const seen = new Set(prev.map((i) => i.id));
      return [...prev, ...next.items.filter((i) => !seen.has(i.id))];
    });
    setStripTotal(next.total);
  }, [strip.length, stripTotal, fetchStripPage]);

  function onStripScroll() {
    const el = stripRef.current;
    if (!el) return;
    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 48) void loadMoreStrip();
  }

  const stripIndex = strip.findIndex((i) => i.id === itemId);
  const goItem = (targetId: number) => onNavigate(targetId);

  // 缩放/翻转/旋转后把内容中心滚到画板中心：超出画板后继续放大仍以图片居中为锚点
  React.useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
      el.scrollTop = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
    });
    return () => cancelAnimationFrame(raf);
  }, [zoom, flipH, flipV, rotation]);

  // ---- 全屏（对画板区域 requestFullscreen；ESC 或再点退出）
  React.useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stageRef.current?.requestFullscreen().catch(() => {});
  }

  async function save() {
    setSaving(true);
    try {
      const resp = await fetch(`/api/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description,
          tags: tagsText
            .split(/[,，]/)
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      if (resp.ok) {
        setSavedFlash(true);
        setTimeout(() => setSavedFlash(false), 2000);
        await loadItem();
      } else {
        const d = await resp.json();
        window.alert(d.error ?? "保存失败");
      }
    } finally {
      setSaving(false);
    }
  }

  async function removeRegionChip(r: Region) {
    const resp = await fetch(`/api/items/${itemId}/regions?regionId=${r.id}`, {
      method: "DELETE",
    });
    if (resp.ok) void loadRegions();
  }

  async function renameRegionChip(r: Region) {
    const label = window.prompt("重命名区域", r.label);
    if (!label || !label.trim() || label.trim() === r.label) return;
    const resp = await fetch(`/api/items/${itemId}/regions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regionId: r.id, label: label.trim() }),
    });
    if (resp.ok) void loadRegions();
  }

  async function toggleCollection(c: CollectionRow) {
    if (c.containsItem) {
      await fetch(`/api/collections/${c.id}/items?itemId=${itemId}`, {
        method: "DELETE",
      });
    } else {
      await fetch(`/api/collections/${c.id}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemIds: [itemId] }),
      });
    }
    loadCollections();
  }

  async function remove() {
    if (
      !window.confirm(
        "删除该条目？图墙、搜索、收藏集中都会消失，磁盘原图与缩略图一并清除。"
      )
    )
      return;
    setDeleting(true);
    try {
      const resp = await fetch(`/api/items/${itemId}`, { method: "DELETE" });
      if (resp.ok) onClose();
      else {
        const d = await resp.json();
        window.alert(d.error ?? "删除失败");
        setDeleting(false);
      }
    } catch {
      setDeleting(false);
    }
  }

  // 进入框选模式时复位缩放/翻转/旋转：标注坐标以原图正向视角为准
  function toggleRegionsMode() {
    setRegionsMode((v) => {
      if (!v) {
        setZoom(100);
        setFlipH(false);
        setFlipV(false);
        setRotation(0);
      }
      return !v;
    });
  }

  if (!Number.isInteger(itemId)) {
    return <p className="p-8 text-muted-foreground">无效条目 id</p>;
  }
  if (error) {
    return <p className="p-8 text-destructive">{error}</p>;
  }
  if (!item) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        加载中…
      </div>
    );
  }

  const toolBtn =
    "rounded-xs p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground";

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto px-4 pt-2 pb-4">
      {/* 顶栏：返回 + 当前素材名 + 删除（顶距对齐左侧栏「分类」标题） */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            onClick={onClose}
            className="inline-flex shrink-0 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            返回列表
          </button>
          <span className="truncate text-sm text-foreground">
            {item ? item.title || `素材 #${itemId}` : ""}
          </span>
        </div>
        <Button
          variant="destructive"
          size="sm"
          onClick={remove}
          disabled={deleting}
        >
          <Trash2 />
          删除条目
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-6 lg:flex-row">
        {/* 左列：工具栏 + 固定画板 + 略图条 */}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* 工具栏：前后切换 / 缩放 / 全屏 / 翻转 / 框选标注 */}
          <div className="flex flex-wrap items-center gap-3 rounded-sm border border-border bg-card px-2 py-1.5">
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => stripIndex > 0 && goItem(strip[stripIndex - 1].id)}
                disabled={stripIndex <= 0}
                className={`${toolBtn} disabled:opacity-30`}
                aria-label="上一条"
                title="上一条"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() =>
                  stripIndex >= 0 &&
                  stripIndex < strip.length - 1 &&
                  goItem(strip[stripIndex + 1].id)
                }
                disabled={stripIndex < 0 || stripIndex >= strip.length - 1}
                className={`${toolBtn} disabled:opacity-30`}
                aria-label="下一条"
                title="下一条"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <span className="ml-1 min-w-14 text-center text-xs tabular-nums text-muted-foreground">
                {stripIndex >= 0
                  ? `${stripIndex + 1}/${stripTotal}`
                  : `–/${stripTotal}`}
              </span>
            </div>

            <div className="flex min-w-40 flex-1 items-center gap-2 sm:max-w-60">
              <input
                type="range"
                min={ZOOM_MIN}
                max={ZOOM_MAX}
                step={ZOOM_STEP}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full accent-[var(--accent)]"
                aria-label="缩放"
              />
              <button
                onClick={() => setZoom(100)}
                className="w-11 shrink-0 text-right text-xs tabular-nums text-muted-foreground hover:text-foreground"
                title="点击复位 100%"
              >
                {zoom}%
              </button>
            </div>

            <div className="flex items-center gap-0.5">
              <button
                onClick={toggleFullscreen}
                className={toolBtn}
                aria-label={fullscreen ? "退出全屏" : "全屏查看"}
                title={fullscreen ? "退出全屏" : "全屏查看"}
              >
                <Maximize className="h-4 w-4" />
              </button>
              <button
                onClick={() => setFlipH((v) => !v)}
                className={cn(toolBtn, flipH && "bg-secondary text-accent")}
                aria-label="水平翻转"
                title="水平翻转（左右镜像）"
              >
                <FlipHorizontal2 className="h-4 w-4" />
              </button>
              <button
                onClick={() => setFlipV((v) => !v)}
                className={cn(toolBtn, flipV && "bg-secondary text-accent")}
                aria-label="垂直翻转"
                title="垂直翻转（上下镜像）"
              >
                <FlipVertical2 className="h-4 w-4" />
              </button>
              <button
                onClick={() => setRotation((r) => (r + 270) % 360)}
                className={cn(toolBtn, rotation !== 0 && "bg-secondary text-accent")}
                aria-label="向左旋转"
                title="向左旋转 90°"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className={cn(toolBtn, rotation !== 0 && "bg-secondary text-accent")}
                aria-label="向右旋转"
                title="向右旋转 90°"
              >
                <RotateCw className="h-4 w-4" />
              </button>
              <button
                onClick={toggleRegionsMode}
                className={cn(
                  toolBtn,
                  regionsMode && "bg-accent text-accent-foreground"
                )}
                aria-label="框选标注"
                title="框选标注：在图上拖矩形命名区域，区域名参与搜索"
              >
                <SquareDashed className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* 画板：固定高度，图片缩放超出时出现滚动条并以图片中心为锚点；内层 min-w-max
              保证放大溢出后滚动可达（规避 flex 居中溢出裁剪） */}
          <div
            ref={stageRef}
            className={cn(
              "scroll-on-hover relative h-[480px] flex-none overflow-auto rounded-sm border border-border bg-surface-3",
              fullscreen && "h-screen",
              regionsMode && "cursor-crosshair"
            )}
          >
            <div className="flex min-h-full min-w-max items-center justify-center p-4">
              <div
                className="relative inline-block"
                style={{
                  zoom: zoom / 100,
                  transform: `rotate(${rotation}deg) scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`,
                }}
              >
                <img
                  src={item.fileUrl}
                  alt={item.title || `素材 #${item.id}`}
                  draggable={false}
                  className={cn(
                    "max-w-full object-contain select-none",
                    fullscreen ? "max-h-[88vh]" : "max-h-[52vh]"
                  )}
                />
                <RegionOverlay
                  itemId={item.id}
                  active={regionsMode}
                  regions={regions}
                  highlightId={hoverRegionId}
                  onRefresh={() => void loadRegions()}
                  onDone={() => setRegionsMode(false)}
                />
              </div>
            </div>
            {regionsMode && (
              <span className="pointer-events-none sticky left-2 top-2 z-10 inline-block rounded-xs bg-accent px-1.5 py-0.5 text-xs text-accent-foreground">
                框选标注中：拖矩形 → 命名保存，完成后自动退出
              </span>
            )}
          </div>

          {/* 底部滚动略图条：点击切换条目，触底自动加载下一页 */}
          <div
            ref={stripRef}
            onScroll={onStripScroll}
            className="flex shrink-0 gap-2 overflow-x-auto rounded-sm border border-border bg-card p-2"
          >
            {strip.map((it) => (
              <button
                key={it.id}
                onClick={() => goItem(it.id)}
                className={cn(
                  "h-16 w-24 shrink-0 overflow-hidden rounded-xs border bg-surface-3",
                  it.id === itemId
                    ? "border-accent ring-1 ring-accent"
                    : "border-transparent opacity-70 hover:opacity-100"
                )}
                title={it.title || `素材 #${it.id}`}
              >
                <img
                  src={it.thumbUrl}
                  alt={it.title || `素材 #${it.id}`}
                  draggable={false}
                  className="h-full w-full object-cover select-none"
                  loading="lazy"
                />
              </button>
            ))}
            {strip.length < stripTotal && (
              <span className="flex h-16 shrink-0 items-center px-2 text-xs text-muted-foreground">
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                加载中…
              </span>
            )}
            {strip.length === 0 && (
              <span className="flex h-16 items-center px-2 text-xs text-muted-foreground">
                暂无其它素材
              </span>
            )}
          </div>
        </div>

        {/* 右列：缩略图 + 主色分布 / 标签 / 区域标注 / 备注 / 来源 / 收藏集 / 素材信息 */}
        <div className="flex w-80 shrink-0 flex-col gap-4 overflow-y-auto pr-1">
          {/* 缩略图预览 + 主色分布（Billfish 式，色条由前端 canvas 从缩略图提取） */}
          <section className="flex flex-col gap-2">
            <img
              src={item.thumbUrl}
              alt={item.title || `素材 #${item.id}`}
              draggable={false}
              className="h-40 w-full select-none rounded-xs border border-border bg-surface-3 object-contain p-1"
            />
            <ColorDistribution src={item.thumbUrl} />
            <p className="text-xs text-muted-foreground">
              主色分布（悬浮色块查看色值与占比）
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              标签（逗号分隔，输入时可自动补全已有标签）
            </label>
            <TagAutoComplete
              value={tagsText}
              onChange={setTagsText}
              allTags={allTags}
              placeholder="如：ui, 深色, dashboard"
            />
            {/* 已有标签点选（按标签组分组）：点选加入输入框，再点移出，保存后生效 */}
            {allTags.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-muted-foreground">
                  已有标签（点选加入，再点移出）
                </span>
                {tagGroups.map((g) => {
                  const members = allTags.filter((t) => t.groupId === g.id);
                  if (members.length === 0) return null;
                  return (
                    <div key={g.id} className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-muted-foreground">
                        {g.name}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {members.map((t) => (
                          <TagChip
                            key={t.id}
                            tag={t}
                            selected={selectedTagNames.has(t.name)}
                            onToggle={toggleTag}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
                {(() => {
                  const loose = allTags.filter((t) => t.groupId == null);
                  if (loose.length === 0) return null;
                  return (
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-muted-foreground">
                        未分组
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {loose.map((t) => (
                          <TagChip
                            key={t.id}
                            tag={t}
                            selected={selectedTagNames.has(t.name)}
                            onToggle={toggleTag}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
            {/* 当前生效标签（task 3.6 色点展示）：未保存的编辑以输入框为准 */}
            {item.tags.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {item.tags.map((t) => (
                  <span
                    key={t.id}
                    className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs"
                  >
                    {t.color && (
                      <span aria-hidden style={{ color: t.color }}>
                        ●
                      </span>
                    )}
                    {t.name}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* 区域标注 chips：与图上叠加层同源，叉掉即删除该区域 */}
          {regions.length > 0 && (
            <section className="flex flex-col gap-2">
              <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                区域标注（叉掉删除，区域名可被搜索）
              </label>
              <div className="flex flex-wrap gap-1.5">
                {regions.map((r) => (
                  <span
                    key={r.id}
                    onMouseEnter={() => setHoverRegionId(r.id)}
                    onMouseLeave={() => setHoverRegionId(null)}
                    className={cn(
                      "inline-flex cursor-default items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors",
                      hoverRegionId === r.id
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-accent/50 bg-accent-soft/40"
                    )}
                  >
                    {r.label}
                    <button
                      onClick={() => void renameRegionChip(r)}
                      aria-label={`重命名区域 ${r.label}`}
                      className="rounded-full opacity-60 hover:opacity-100"
                      title="重命名"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => void removeRegionChip(r)}
                      aria-label={`删除区域 ${r.label}`}
                      className="ml-0.5 rounded-full opacity-60 hover:opacity-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </section>
          )}

          <section className="flex flex-col gap-2">
            <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              备注
            </label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              placeholder="记录灵感来源、使用场景…"
            />
            <div className="flex items-center gap-3">
              <Button size="sm" onClick={save} disabled={saving}>
                {saving && <Loader2 className="animate-spin" />}
                保存
              </Button>
              {savedFlash && (
                <span className="text-xs text-accent">已保存，搜索即时生效</span>
              )}
            </div>
          </section>

          <section className="rounded-xs border border-border bg-card p-3 text-sm">
            <dl className="grid grid-cols-[72px_1fr] gap-y-1.5">
              <dt className="text-muted-foreground">来源</dt>
              <dd className="min-w-0">
                {item.sourceUrl ? (
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    title={item.sourceUrl}
                    className="inline-flex max-w-full items-center gap-0.5 truncate text-accent hover:underline"
                  >
                    <span className="truncate">{item.sourceUrl}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                ) : (
                  <span className="truncate">{item.source}</span>
                )}
              </dd>
              <dt className="text-muted-foreground">尺寸</dt>
              <dd className="font-mono text-xs">
                {item.width ?? "?"} × {item.height ?? "?"}
              </dd>
              <dt className="text-muted-foreground">大小</dt>
              <dd className="font-mono text-xs">
                {item.fileSize >= 1024 * 1024
                  ? `${(item.fileSize / 1024 / 1024).toFixed(2)} MB`
                  : `${Math.max(1, Math.round(item.fileSize / 1024))} KB`}
              </dd>
              <dt className="text-muted-foreground">格式</dt>
              <dd className="font-mono text-xs">{item.mime}</dd>
              <dt className="text-muted-foreground">入库时间</dt>
              <dd className="font-mono text-xs">
                {item.createdAt.slice(0, 19).replace("T", " ")}
              </dd>
            </dl>
          </section>

          {/* 收藏集归属（task 4.2 详情页入口） */}
          <section>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              所属收藏集
            </h3>
            {collections.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                暂无收藏集，可在图墙左侧新建。
              </p>
            ) : (
              <div className="flex flex-col gap-0.5">
                {collectionsTreeRows(collections).map(
                  ({ row: c, depth, isParent }) =>
                    isParent ? (
                      // 母集：分组标题，不收图（归属请选子分类）；侧栏点它聚合查看全部子集图片
                      <div
                        key={c.id}
                        className="mt-1 flex items-center gap-1.5 py-1 text-xs font-medium text-muted-foreground"
                        style={{ paddingLeft: 8 + depth * 12 }}
                        title="该分类含子分类，不直接收纳图片；在左侧栏点它可查看全部子分类图片"
                      >
                        {c.name}
                        <span className="text-[10px]">（含子分类）</span>
                      </div>
                    ) : (
                      <label
                        key={c.id}
                        className="flex cursor-pointer items-center gap-2 rounded-xs py-1.5 pr-2 text-sm hover:bg-secondary"
                        style={{ paddingLeft: 8 + depth * 12 }}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(c.containsItem)}
                          onChange={() => toggleCollection(c)}
                        />
                        {c.name}
                      </label>
                    )
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

// 已有标签点选 chip：选中态 = 已在输入框中；点击 toggle（保存后生效）
function TagChip({
  tag,
  selected,
  onToggle,
}: {
  tag: TagRow;
  selected: boolean;
  onToggle: (name: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onToggle(tag.name)}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors",
        selected
          ? "border-accent bg-accent text-accent-foreground"
          : "border-border bg-secondary text-foreground hover:border-accent/60"
      )}
      title={selected ? "点选移出该标签" : "点选加入该标签"}
    >
      {tag.color && (
        <span aria-hidden style={{ color: tag.color }}>
          ●
        </span>
      )}
      {tag.name}
    </button>
  );
}
