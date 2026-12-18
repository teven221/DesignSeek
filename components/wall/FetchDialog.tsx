"use client";

import * as React from "react";
import { Link2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface AnalyzeResult {
  domain: string;
  title: string;
  description: string;
  candidates: string[];
}

// URL fetch flow: submit URL, pick candidates, queue downloads
export function FetchDialog({
  open,
  onClose,
  onSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  onSubmitted: (jobIds: number[]) => void;
}) {
  const [url, setUrl] = React.useState("");
  const [analyzing, setAnalyzing] = React.useState(false);
  const [error, setError] = React.useState("");
  const [result, setResult] = React.useState<AnalyzeResult | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  const reset = () => {
    setUrl("");
    setError("");
    setResult(null);
    setSelected(new Set());
  };

  async function analyze() {
    if (!url.trim()) return;
    setAnalyzing(true);
    setError("");
    setResult(null);
    try {
      const resp = await fetch("/api/fetch/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error ?? "分析失败");
      } else {
        setResult(data);
        setSelected(new Set(data.candidates.slice(0, 6)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "网络错误");
    } finally {
      setAnalyzing(false);
    }
  }

  async function saveSelected() {
    if (!result || selected.size === 0) return;
    const resp = await fetch("/api/fetch/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pageUrl: url,
        urls: [...selected],
        title: result.title,
        description: result.description,
      }),
    });
    const data = await resp.json();
    if (resp.ok) {
      onSubmitted(data.jobIds ?? []);
      reset();
      onClose();
    } else {
      setError(data.error ?? "提交失败");
    }
  }

  function toggle(u: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(u)) next.delete(u);
      else next.add(u);
      return next;
    });
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="从网页保存图片"
    >
      <div className="flex gap-2">
        <Input
          placeholder="粘贴网页 URL，回车分析"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") analyze();
          }}
        />
        <Button onClick={analyze} disabled={analyzing || !url.trim()}>
          {analyzing ? <Loader2 className="animate-spin" /> : <Link2 />}
          分析
        </Button>
      </div>

      {error && (
        <p className="mt-3 rounded-xs border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-4">
          <div className="mb-3 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{result.domain}</span>
            {result.title && ` · ${result.title}`}
            {` · 发现 ${result.candidates.length} 张候选图`}
          </div>
          <div className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
            {result.candidates.map((u) => (
              <button
                key={u}
                onClick={() => toggle(u)}
                className={`group relative overflow-hidden rounded-xs border ${
                  selected.has(u)
                    ? "border-accent ring-1 ring-accent"
                    : "border-border"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={u}
                  alt=""
                  className="h-24 w-full bg-surface-3 object-cover"
                  onError={(e) => {
                    (e.target as HTMLImageElement).parentElement?.classList.add(
                      "opacity-40"
                    );
                  }}
                />
                {selected.has(u) && (
                  <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent" />
                )}
              </button>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              已选 {selected.size} 张
            </span>
            <Button onClick={saveSelected} disabled={selected.size === 0}>
              保存选中
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
