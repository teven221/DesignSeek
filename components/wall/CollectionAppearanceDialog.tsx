"use client";

import * as React from "react";
import { Dialog } from "@/components/ui/dialog";
import { COLLECTION_ICONS, getCollectionIcon } from "@/lib/collection-icons";
import { TAG_COLORS } from "@/lib/tag-colors";
import { Folder } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CollectionRow } from "@/lib/types";

// Collection appearance dialog:
// icon grid (rendered from the whitelist, selection highlighted, click again to clear) + color palette + save;
// the server re-validates against the whitelist, so the client only offers valid values

export function CollectionAppearanceDialog({
  collection,
  onClose,
  onChanged,
}: {
  collection: CollectionRow | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [icon, setIcon] = React.useState<string | null>(null);
  const [color, setColor] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (collection) {
      setIcon(collection.icon);
      setColor(collection.color);
    }
  }, [collection]);

  if (!collection) return null;

  async function save() {
    if (!collection) return;
    setSaving(true);
    try {
      await fetch(`/api/collections/${collection.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ icon, color }),
      });
      onChanged();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={Boolean(collection)}
      onClose={onClose}
      title={`「${collection.name}」的外观`}
      className="max-w-xl"
    >
      <p className="mb-2 text-xs text-muted-foreground">
        选择标记图标（可选），再选主题色；两者都设置时图标以主题色显示。
      </p>

      {/* Icon grid */}
      <div className="mb-4 grid max-h-52 grid-cols-8 gap-1 overflow-y-auto rounded-xs border border-border p-2">
        <button
          onClick={() => setIcon(null)}
          className={cn(
            "flex flex-col items-center gap-0.5 rounded-xs p-1.5 text-muted-foreground hover:bg-secondary",
            icon === null && "bg-secondary text-accent"
          )}
          title="默认文件夹图标"
        >
          <Folder className="h-4.5 w-4.5" />
          <span className="text-[10px]">默认</span>
        </button>
        {COLLECTION_ICONS.map((def) => {
          const Icon = def.icon;
          return (
            <button
              key={def.key}
              onClick={() => setIcon(icon === def.key ? null : def.key)}
              className={cn(
                "flex flex-col items-center gap-0.5 rounded-xs p-1.5 hover:bg-secondary",
                icon === def.key && "bg-secondary text-accent"
              )}
              title={def.label}
            >
              <Icon className="h-4.5 w-4.5" />
              <span className="text-[10px]">{def.label}</span>
            </button>
          );
        })}
      </div>

      {/* Color palette */}
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-muted-foreground">主题色：</span>
        <button
          onClick={() => setColor(null)}
          className={cn(
            "flex h-6 items-center rounded-full border border-border px-2 text-[10px] text-muted-foreground hover:text-foreground",
            color === null && "border-accent text-accent"
          )}
        >
          无
        </button>
        {TAG_COLORS.map((c) => (
          <button
            key={c.key}
            onClick={() => setColor(color === c.hex ? null : c.hex)}
            className="flex h-6 w-6 items-center justify-center rounded-full"
            style={{ background: c.hex }}
            title={c.label}
            aria-label={`主题色 ${c.label}`}
          >
            {color?.toLowerCase() === c.hex.toLowerCase() && (
              <span className="text-[10px] leading-none text-black/60">✓</span>
            )}
          </button>
        ))}
      </div>

      {/* Preview */}
      <div className="mb-4 flex items-center gap-2 rounded-xs border border-dashed border-border p-2 text-sm">
        <span className="text-xs text-muted-foreground">预览：</span>
        {(() => {
          const Icon = getCollectionIcon(icon) ?? Folder;
          return color ? (
            <Icon className="h-4 w-4" style={{ color }} />
          ) : (
            <Icon className="h-4 w-4" />
          );
        })()}
        <span>{collection.name}</span>
      </div>

      <div className="flex justify-end gap-2">
        <button
          onClick={onClose}
          className="rounded-xs px-3 py-1.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          取消
        </button>
        <button
          onClick={save}
          disabled={saving}
          className="rounded-xs bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          {saving ? "保存中…" : "保存"}
        </button>
      </div>
    </Dialog>
  );
}
