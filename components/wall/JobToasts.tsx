"use client";

import { Check, AlertTriangle, Copy, X } from "lucide-react";
import type { IngestJob } from "@/lib/types";

// Ingest job status toasts: pending/running/success/failed visible per item

function payloadOf(job: IngestJob): Record<string, unknown> {
  try {
    return JSON.parse(job.payload || "{}");
  } catch {
    return {};
  }
}

export function JobToasts({
  jobs,
  onDismiss,
}: {
  jobs: IngestJob[];
  onDismiss: (id: number) => void;
}) {
  if (jobs.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-40 flex w-80 flex-col gap-2">
      {jobs.map((job) => {
        const p = payloadOf(job);
        const title = String(p.title || p.url || `任务 #${job.id}`);
        return (
          <div
            key={job.id}
            className="flex items-start gap-2 rounded-xs border border-border bg-card p-3 text-sm shadow-lg"
          >
            {job.status === "pending" || job.status === "running" ? (
              <span className="mt-0.5 h-2 w-2 shrink-0 animate-pulse rounded-full bg-muted-foreground" />
            ) : job.status === "success" ? (
              p.result === "duplicate" ? (
                <Copy className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              ) : (
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
              )
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate">{title}</p>
              <p className="truncate text-xs text-muted-foreground">
                {job.status === "pending" && "排队中"}
                {job.status === "running" && "处理中"}
                {job.status === "success" &&
                  (p.result === "duplicate"
                    ? `已存在相同图片，已跳过（#${p.existingItemId}）`
                    : "已入库")}
                {job.status === "failed" && (job.error ?? "失败")}
              </p>
            </div>
            <button
              onClick={() => onDismiss(job.id)}
              className="shrink-0 rounded-xs p-1 text-muted-foreground hover:bg-secondary"
              aria-label="忽略"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
