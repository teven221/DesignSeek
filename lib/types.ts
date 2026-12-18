// Item/collection/tag shapes shared by frontend and backend

/** Tag on an item (with palette color) */
export interface ItemTag {
  id: number;
  name: string;
  /** Palette hex; null = unset */
  color: string | null;
}

export interface ItemSummary {
  id: number;
  title: string;
  description: string;
  source: string;
  sourceUrl: string | null;
  thumbUrl: string;
  fileUrl: string;
  mime: string;
  width: number | null;
  height: number | null;
  createdAt: string;
  tags: ItemTag[];
}

export interface ItemDetail extends ItemSummary {
  fileSize: number;
}

export interface ItemsResponse {
  total: number;
  page: number;
  pageSize: number;
  items: ItemSummary[];
}

export interface TagRow {
  id: number;
  name: string;
  /** Owning tag group; null = top-level loose tag */
  groupId: number | null;
  /** Palette color (hex); null = unset */
  color: string | null;
  /** Sort weight among top-level loose tags */
  sortOrder: number;
  count: number;
}

/** Tag group (single level of grouping) */
export interface TagGroupRow {
  id: number;
  name: string;
  sortOrder: number;
  /** Deduped count of items linked to any tag in the group */
  itemCount: number;
  created_at: string;
}

export interface CollectionRow {
  id: number;
  name: string;
  parentId: number | null;
  sortOrder: number;
  /** Items directly in this collection */
  itemCount: number;
  /** Items in the subtree (multi-owned items count in every matching collection) */
  descendantCount: number;
  /** Icon key from lib/collection-icons.ts; null = default folder */
  icon: string | null;
  /** Theme color (palette hex); null = unset */
  color: string | null;
  created_at: string;
  containsItem?: boolean;
}

export interface IngestJob {
  id: number;
  kind: string;
  status: "pending" | "running" | "success" | "failed";
  payload: string;
  error: string | null;
  item_id: number | null;
}

export interface UploadResult {
  filename: string;
  status: "saved" | "duplicate" | "failed";
  itemId?: number;
  existingItemId?: number;
  error?: string;
}

// ---------- Web repo ----------

export interface WebCategoryRow {
  id: number;
  name: string;
  siteCount: number;
}

export interface WebCategoriesResponse {
  categories: WebCategoryRow[];
  /** Sites with category_id IS NULL ("Uncategorized" is not a row) */
  uncategorizedCount: number;
}

export interface WebSiteRow {
  id: number;
  /** null = uncategorized */
  categoryId: number | null;
  name: string;
  url: string;
  /** null = bookmark-only site (excluded from aggregated search) */
  searchTemplate: string | null;
  iconUrl: string | null;
  createdAt: string;
}

export interface WebSitesResponse {
  sites: WebSiteRow[];
}
