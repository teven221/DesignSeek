"use client";

import * as React from "react";
import { ExternalLink, ImageOff, Search } from "lucide-react";
import type { WebCategoryRow, WebSiteRow } from "@/lib/types";
import { Input } from "@/components/ui/input";

// 聚合直达搜索（task 3.3 / spec：关键词 + 单分类 + 勾选 ≤5 → ≤5 张直达卡片）
// 链接在浏览器端拼接（design D4），点击新标签页打开该站搜索结果页

const MAX_PICK = 5;

/** 模板填词：{query} → URL 编码后的关键词（可多处出现） */
function buildSearchUrl(template: string, keyword: string) {
  return template.replaceAll("{query}", encodeURIComponent(keyword));
}

/** 站点 icon：有图显示图，无图首字母占位（spec：界面不中断） */
function SiteIcon({ site, size }: { site: WebSiteRow; size: number }) {
  if (site.iconUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- 本地 API 流出的 icon，无需 next/image 优化
      <img
        src={site.iconUrl}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-xs bg-surface-3 object-contain"
      />
    );
  }
  return (
    <span
      style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-xs bg-surface-3 text-xs font-medium text-muted-foreground"
    >
      {site.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function AggregateSearch({
  categories,
  sites,
}: {
  categories: WebCategoryRow[];
  sites: WebSiteRow[];
}) {
  // "" = 未分类
  const [categoryId, setCategoryId] = React.useState("");
  const [picked, setPicked] = React.useState<Set<number>>(new Set());
  const [keyword, setKeyword] = React.useState("");

  const selectedId = categoryId === "" ? null : Number(categoryId);
  const inCategory = sites.filter((s) => s.categoryId === selectedId);
  const eligible = inCategory.filter((s) => s.searchTemplate);
  const pickedList = eligible.filter((s) => picked.has(s.id));
  const full = picked.size >= MAX_PICK;
  const q = keyword.trim();

  function toggle(id: number) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else if (next.size < MAX_PICK) {
        next.add(id);
      }
      return next;
    });
  }

  return (
    <section aria-label="聚合直达搜索">
      <h2 className="mb-3 text-sm font-medium">聚合直达搜索</h2>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          分类
          <select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPicked(new Set());
            }}
            className="h-9 rounded-xs border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-none"
          >
            {categories.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}（{c.siteCount}）
              </option>
            ))}
            <option value="">未分类</option>
          </select>
        </label>
        <span className="text-xs text-muted-foreground">
          勾选站点（最多 {MAX_PICK} 个，已选 {picked.size}）
        </span>
      </div>

      {inCategory.length === 0 ? (
        <p className="mt-3 rounded-xs border border-border bg-surface-3 px-3 py-2 text-sm text-muted-foreground">
          该分类下还没有站点，先在下方仓库里添加。
        </p>
      ) : eligible.length === 0 ? (
        // spec：分类下无可勾选站点时提示
        <p className="mt-3 rounded-xs border border-border bg-surface-3 px-3 py-2 text-sm text-muted-foreground">
          <ImageOff className="mr-1 inline h-3.5 w-3.5" />
          该分类下的站点都没有登记搜索模板，无法参与聚合搜索（编辑站点补上模板即可）。
        </p>
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {eligible.map((s) => {
            const checked = picked.has(s.id);
            const disabled = !checked && full;
            return (
              <li key={s.id}>
                <label
                  className={`flex cursor-pointer items-center gap-2 rounded-xs border px-2.5 py-2 text-sm ${
                    checked
                      ? "border-accent bg-accent-soft text-accent-foreground"
                      : "border-border text-foreground"
                  } ${disabled ? "cursor-not-allowed opacity-40" : ""}`}
                  title={disabled ? `最多勾选 ${MAX_PICK} 个站点` : undefined}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggle(s.id)}
                    className="accent-[var(--accent)]"
                  />
                  <SiteIcon site={s} size={20} />
                  <span className="truncate">{s.name}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex items-center gap-3">
        <div className="relative max-w-md flex-1">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="输入关键词，在勾选的站点里搜索…"
            className="pl-8"
          />
        </div>
        {q && pickedList.length > 0 && (
          <span className="text-xs text-muted-foreground">
            将打开 {pickedList.length} 个站点
          </span>
        )}
      </div>

      {/* 直达卡片：≤5 张（spec），点击新标签页打开 */}
      {q && pickedList.length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
          {pickedList.map((s) => (
            <a
              key={s.id}
              href={buildSearchUrl(s.searchTemplate!, q)}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-3 rounded-xs border border-border bg-card p-3 transition-colors hover:border-accent"
            >
              <SiteIcon site={s} size={40} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-sm font-medium text-foreground">
                  <span className="truncate">{s.name}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground group-hover:text-accent" />
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  搜索「{q.slice(0, 12)}{q.length > 12 ? "…" : ""}」
                </span>
              </span>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
