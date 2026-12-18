"use client";

import * as React from "react";
import { Dialog } from "@/components/ui/dialog";
import { TagAutoComplete } from "@/components/item/TagAutoComplete";
import { cn } from "@/lib/utils";
import type { TagRow } from "@/lib/types";

// Bulk tagging dialog:
// Both add/remove sections pair an input (with autocomplete) with a clickable list of existing tags.
// The list lets users reuse existing tags directly; the input can still create new ones.
// The bulk-tags endpoint auto-creates missing tags, is idempotent, and returns an updated count

export function BulkTagDialog({
  open,
  itemIds,
  allTags,
  onClose,
  onDone,
}: {
  open: boolean;
  itemIds: number[];
  allTags: TagRow[];
  onClose: () => void;
  onDone: (updated: number) => void;
}) {
  const [addText, setAddText] = React.useState("");
  const [removeText, setRemoveText] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setAddText("");
      setRemoveText("");
      setError("");
    }
  }, [open]);

  const parse = (v: string) =>
    v
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean);

  const addNames = parse(addText);
  const removeNames = parse(removeText);

  /** Sync pick list with input: toggling an existing tag rewrites the input content */
  function toggleName(text: string, set: (v: string) => void, name: string) {
    const names = parse(text);
    const next = names.includes(name)
      ? names.filter((n) => n !== name)
      : [...names, name];
    set(next.join(", "));
  }

  function TagPickList({
    text,
    set,
  }: {
    text: string;
    set: (v: string) => void;
  }) {
    if (allTags.length === 0) return null;
    const selected = parse(text);
    return (
      <div className="mt-1.5 max-h-32 overflow-y-auto rounded-xs border border-border p-1.5">
        <p className="mb-1 text-[10px] text-muted-foreground">
          点选已有标签（选中 {selected.length} 个）：
        </p>
        <div className="flex flex-wrap gap-1">
          {allTags.map((t) => {
            const active = selected.includes(t.name);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleName(text, set, t.name)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-xs border px-1.5 py-0.5 text-xs",
                  active
                    ? "border-accent bg-accent-soft text-accent-foreground"
                    : "border-border text-muted-foreground hover:text-foreground"
                )}
              >
                {t.color && (
                  <span aria-hidden style={{ color: t.color }}>
                    ●
                  </span>
                )}
                {t.name}
                <span className="opacity-60">{t.count}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  async function submit() {
    const add = parse(addText);
    const remove = parse(removeText);
    if (add.length === 0 && remove.length === 0) {
      setError("请填写要添加或移除的标签");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const resp = await fetch("/api/items/bulk-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemIds, add, remove }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error ?? "操作失败");
        return;
      }
      onDone(data.updated ?? 0);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`批量打标（${itemIds.length} 个条目）`}
      className="max-w-md"
    >
      <div className="flex flex-col gap-4">
        <div>
          <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
            添加标签（点选或输入，逗号分隔；不存在的将新建）
          </label>
          <TagAutoComplete
            value={addText}
            onChange={setAddText}
            allTags={allTags}
            placeholder="如：ui, 深色"
          />
          <TagPickList text={addText} set={setAddText} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
            移除标签（点选或输入，逗号分隔）
          </label>
          <TagAutoComplete
            value={removeText}
            onChange={setRemoveText}
            allTags={allTags}
            placeholder="要从此批条目移除的标签"
          />
          <TagPickList text={removeText} set={setRemoveText} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <p className="text-xs text-muted-foreground">
          已含某标签的条目不会被重复添加；移除后无人使用的标签自动消失；输入的名字与已有标签相同时关联到该标签，不会重复新建。
        </p>
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-xs px-3 py-1.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            取消
          </button>
          <button
            onClick={submit}
            disabled={busy}
            className="rounded-xs bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            {busy ? "执行中…" : "应用"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
