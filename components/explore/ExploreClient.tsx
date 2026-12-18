"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Globe } from "lucide-react";
import type {
  WebCategoriesResponse,
  WebCategoryRow,
  WebSiteRow,
} from "@/lib/types";
import { AggregateSearch } from "./AggregateSearch";
import { RepoManager } from "./RepoManager";

// Web search page: data hub with a two-section layout
// Aggregate search on top, repo management below; both share the same data, refreshed together on change

export function ExploreClient() {
  const [categories, setCategories] = React.useState<WebCategoryRow[]>([]);
  const [uncategorizedCount, setUncategorizedCount] = React.useState(0);
  const [sites, setSites] = React.useState<WebSiteRow[]>([]);
  const [loading, setLoading] = React.useState(true);

  const refresh = React.useCallback(async () => {
    const [cats, sts] = await Promise.all([
      fetch("/api/web-categories").then(
        (r) => r.json() as Promise<WebCategoriesResponse>
      ),
      fetch("/api/web-sites").then(
        (r) => r.json() as Promise<{ sites: WebSiteRow[] }>
      ),
    ]);
    setCategories(cats.categories);
    setUncategorizedCount(cats.uncategorizedCount);
    setSites(sts.sites);
  }, []);

  React.useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  return (
    <div className="min-h-screen">
      {/* Top bar: back link + title */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 px-6 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回图墙
          </Link>
          <h1 className="flex items-center gap-2 text-base font-medium">
            <Globe className="h-4 w-4 text-accent" />
            网页搜索
          </h1>
          <span className="text-xs text-muted-foreground">
            一处输入关键词，直达多个站点的搜索结果页
          </span>
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-10 p-6">
        {loading ? (
          <p className="py-20 text-center text-sm text-muted-foreground">
            加载中…
          </p>
        ) : (
          <>
            <AggregateSearch categories={categories} sites={sites} />
            <RepoManager
              categories={categories}
              uncategorizedCount={uncategorizedCount}
              sites={sites}
              onChanged={refresh}
            />
          </>
        )}
      </main>
    </div>
  );
}
