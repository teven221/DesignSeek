"use client";

import * as React from "react";
import { Folder, Pencil, Plus, Trash2, Upload } from "lucide-react";
import type {
  WebCategoryRow,
  WebSiteRow,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

// Web repo management: category CRUD + site cards (icon upload/replace/remove)
// Deleting a category keeps its sites (they move to "Uncategorized"); duplicate names are rejected with 409

/** Display hostname; fall back to the raw URL when invalid */
function hostnameOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

interface SiteFormState {
  id: number | null; // null = create
  name: string;
  url: string;
  searchTemplate: string;
  categoryId: string; // "" = uncategorized
  iconUrl: string | null;
}

const EMPTY_FORM: SiteFormState = {
  id: null,
  name: "",
  url: "",
  searchTemplate: "",
  categoryId: "",
  iconUrl: null,
};

export function RepoManager({
  categories,
  uncategorizedCount,
  sites,
  onChanged,
}: {
  categories: WebCategoryRow[];
  uncategorizedCount: number;
  sites: WebSiteRow[];
  onChanged: () => Promise<void> | void;
}) {
  const [newCat, setNewCat] = React.useState("");
  const [catError, setCatError] = React.useState("");
  const [form, setForm] = React.useState<SiteFormState | null>(null);
  const [iconFile, setIconFile] = React.useState<File | null>(null);
  const [iconRemove, setIconRemove] = React.useState(false);
  const [formError, setFormError] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const isEmpty = categories.length === 0 && sites.length === 0;

  async function createCategory() {
    const name = newCat.trim();
    if (!name) return;
    setCatError("");
    const resp = await fetch("/api/web-categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (resp.ok) {
      setNewCat("");
      await onChanged();
    } else {
      const data = await resp.json().catch(() => null);
      setCatError(data?.error ?? "创建失败");
    }
  }

  async function renameCategory(c: WebCategoryRow) {
    const name = window.prompt("重命名分类", c.name);
    if (!name || name.trim() === c.name) return;
    const resp = await fetch(`/api/web-categories/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => null);
      window.alert(data?.error ?? "重命名失败");
      return;
    }
    await onChanged();
  }

  async function deleteCategory(c: WebCategoryRow) {
    // Deleting a category only clears membership; sites move to "Uncategorized"
    if (
      !window.confirm(
        `删除分类「${c.name}」？其中 ${c.siteCount} 个站点会转入「未分类」，不会被删除。`
      )
    )
      return;
    await fetch(`/api/web-categories/${c.id}`, { method: "DELETE" });
    await onChanged();
  }

  function openCreate() {
    setFormError("");
    setIconFile(null);
    setIconRemove(false);
    setForm({ ...EMPTY_FORM });
  }

  function openEdit(s: WebSiteRow) {
    setFormError("");
    setIconFile(null);
    setIconRemove(false);
    setForm({
      id: s.id,
      name: s.name,
      url: s.url,
      searchTemplate: s.searchTemplate ?? "",
      categoryId: s.categoryId === null ? "" : String(s.categoryId),
      iconUrl: s.iconUrl,
    });
  }

  async function saveSite() {
    if (!form) return;
    const name = form.name.trim();
    const url = form.url.trim();
    if (!name || !url) {
      setFormError("名称和地址不能为空");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const payload = {
        name,
        url,
        searchTemplate: form.searchTemplate.trim(),
        categoryId: form.categoryId === "" ? null : Number(form.categoryId),
      };
      let siteId = form.id;
      const resp = await fetch(
        form.id ? `/api/web-sites/${form.id}` : "/api/web-sites",
        {
          method: form.id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      if (!resp.ok) {
        const data = await resp.json().catch(() => null);
        setFormError(data?.error ?? "保存失败");
        return;
      }
      if (!form.id) {
        const data = await resp.json();
        siteId = data.site.id;
      }

      // Icon: upload the new file first; otherwise honor the remove flag (needs a site id, so create-then-upload for new sites)
      if (iconFile && siteId !== null) {
        const fd = new FormData();
        fd.append("file", iconFile);
        const iconResp = await fetch(`/api/web-sites/${siteId}/icon`, {
          method: "POST",
          body: fd,
        });
        if (!iconResp.ok) {
          const data = await iconResp.json().catch(() => null);
          setFormError(`站点已保存，但 icon 上传失败：${data?.error ?? "未知错误"}`);
          await onChanged();
          return;
        }
      } else if (iconRemove && !iconFile && siteId !== null) {
        await fetch(`/api/web-sites/${siteId}/icon`, { method: "DELETE" });
      }

      setForm(null);
      await onChanged();
    } finally {
      setSaving(false);
    }
  }

  async function deleteSite(s: WebSiteRow) {
    if (!window.confirm(`删除站点「${s.name}」？其 icon 文件会一并清除。`)) return;
    await fetch(`/api/web-sites/${s.id}`, { method: "DELETE" });
    await onChanged();
  }

  return (
    <section aria-label="网页仓库">
      <h2 className="mb-3 text-sm font-medium">网页仓库</h2>

      {/* Empty repo onboarding */}
      {isEmpty ? (
        <div className="rounded-xs border border-dashed border-border p-10 text-center">
          <p className="mb-4 text-sm text-muted-foreground">
            还没有收录任何网站。把常去的设计站加进来，之后就能一处输入关键词、直达多个站点的搜索结果页。
          </p>
          <Button onClick={openCreate}>添加第一个站点</Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_1fr]">
          {/* Category column */}
          <div className="flex flex-col gap-1">
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                分类
              </h3>
            </div>
            <div className="rounded-xs border border-border px-2.5 py-1.5 text-sm text-muted-foreground">
              未分类
              <span className="ml-1 opacity-60">{uncategorizedCount}</span>
            </div>
            {categories.map((c) => (
              <div
                key={c.id}
                className="group flex items-center rounded-xs px-2.5 py-1.5 hover:bg-secondary"
              >
                <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                  <Folder className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{c.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground opacity-60">
                    {c.siteCount}
                  </span>
                </span>
                <span className="hidden shrink-0 gap-0.5 pl-1 group-hover:flex">
                  <button
                    onClick={() => renameCategory(c)}
                    className="rounded-xs p-1 text-muted-foreground hover:text-foreground"
                    aria-label={`重命名分类 ${c.name}`}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => deleteCategory(c)}
                    className="rounded-xs p-1 text-muted-foreground hover:text-destructive"
                    aria-label={`删除分类 ${c.name}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              </div>
            ))}
            <div className="mt-1">
              <div className="flex gap-1">
                <input
                  value={newCat}
                  onChange={(e) => setNewCat(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") createCategory();
                  }}
                  placeholder="新分类名称"
                  className="h-8 w-full rounded-xs border border-border bg-background px-2 text-sm focus-visible:outline-none"
                />
                <button
                  onClick={createCategory}
                  className="shrink-0 rounded-xs border border-border px-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
                  aria-label="创建分类"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              {catError && (
                <p className="mt-1 text-xs text-destructive">{catError}</p>
              )}
            </div>
          </div>

          {/* Site grid */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                {sites.length} 个站点
              </span>
              <Button variant="secondary" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                添加站点
              </Button>
            </div>
            {sites.length === 0 ? (
              <p className="rounded-xs border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                还没有站点。点「添加站点」把常去的网站收进来。
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {sites.map((s) => (
                  <li
                    key={s.id}
                    className="group flex items-center gap-2.5 rounded-xs border border-border bg-card p-2.5"
                  >
                    {/* Clicking the card body opens the site home in a new tab (works for bookmark and template sites alike) */}
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`打开 ${s.name} 首页`}
                      className="flex min-w-0 flex-1 items-center gap-2.5"
                    >
                    {s.iconUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- icon served by the local API
                      <img
                        src={s.iconUrl}
                        alt=""
                        width={32}
                        height={32}
                        className="shrink-0 rounded-xs bg-surface-3 object-contain"
                      />
                    ) : (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xs bg-surface-3 text-sm text-muted-foreground">
                        {s.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-sm group-hover:text-accent">
                        <span className="truncate">{s.name}</span>
                        {!s.searchTemplate && (
                          <span
                            className="shrink-0 rounded-xs border border-border px-1 text-[10px] text-muted-foreground"
                            title="未登记搜索模板，仅作书签，不参与聚合搜索"
                          >
                            书签
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {hostnameOf(s.url)}
                      </span>
                    </span>
                    </a>
                    <span className="hidden shrink-0 gap-0.5 group-hover:flex">
                      <button
                        onClick={() => openEdit(s)}
                        className="rounded-xs p-1 text-muted-foreground hover:text-foreground"
                        aria-label={`编辑站点 ${s.name}`}
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => deleteSite(s)}
                        className="rounded-xs p-1 text-muted-foreground hover:text-destructive"
                        aria-label={`删除站点 ${s.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Add / edit site dialog */}
      <Dialog
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.id ? "编辑站点" : "添加站点"}
      >
        {form && (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">
              名称
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="如：Dribbble"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              站点地址
              <Input
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="https://dribbble.com"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              搜索 URL 模板（可选）
              <Input
                value={form.searchTemplate}
                onChange={(e) =>
                  setForm({ ...form, searchTemplate: e.target.value })
                }
                placeholder="如：https://dribbble.com/search/{query}"
              />
              <span className="text-xs text-muted-foreground">
                必须包含 {"{query}"} 占位符；留空则只作书签，不参与聚合搜索。
              </span>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              所属分类
              <select
                value={form.categoryId}
                onChange={(e) =>
                  setForm({ ...form, categoryId: e.target.value })
                }
                className="h-9 rounded-xs border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-none"
              >
                <option value="">未分类</option>
                {categories.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            {/* Icon area: preview + upload + remove */}
            <div className="flex items-center gap-3">
              <span className="text-sm">icon</span>
              {iconFile ? (
                // eslint-disable-next-line @next/next/no-img-element -- local file pending upload
                <img
                  src={URL.createObjectURL(iconFile)}
                  alt=""
                  width={32}
                  height={32}
                  className="rounded-xs bg-surface-3 object-contain"
                />
              ) : form.iconUrl && !iconRemove ? (
                // eslint-disable-next-line @next/next/no-img-element -- icon served by the local API
                <img
                  src={form.iconUrl}
                  alt=""
                  width={32}
                  height={32}
                  className="rounded-xs bg-surface-3 object-contain"
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-xs bg-surface-3 text-xs text-muted-foreground">
                  无
                </span>
              )}
              <label className="flex cursor-pointer items-center gap-1.5 rounded-xs border border-border px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground">
                <Upload className="h-3.5 w-3.5" />
                {form.iconUrl || iconFile ? "替换" : "上传"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setIconFile(f);
                    if (f) setIconRemove(false);
                    e.target.value = "";
                  }}
                />
              </label>
              {(form.iconUrl || iconFile) && (
                <button
                  onClick={() => {
                    setIconFile(null);
                    setIconRemove(true);
                  }}
                  className="text-sm text-muted-foreground hover:text-destructive"
                >
                  移除
                </button>
              )}
            </div>

            {formError && (
              <p className="text-sm text-destructive">{formError}</p>
            )}
            <div className="mt-2 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setForm(null)}>
                取消
              </Button>
              <Button onClick={saveSite} disabled={saving}>
                {saving ? "保存中…" : "保存"}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </section>
  );
}
