// 前后端共享的条目/分类/标签形状

/** 条目上的标签（sync-tags-and-collection-icons：附带标记色） */
export interface ItemTag {
  id: number;
  name: string;
  /** 预置色板 hex；null = 未设置 */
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
  /** 归属的标签组；null = 顶层散标签 */
  groupId: number | null;
  /** 标记色（预置色板 hex）；null = 未设置 */
  color: string | null;
  /** 顶层散列排序权重 */
  sortOrder: number;
  count: number;
}

/** 标签组（sync-tags-and-collection-icons：一层分组） */
export interface TagGroupRow {
  id: number;
  name: string;
  sortOrder: number;
  /** 组内全部标签关联条目的去重数 */
  itemCount: number;
  created_at: string;
}

export interface CollectionRow {
  id: number;
  name: string;
  parentId: number | null;
  sortOrder: number;
  /** 直接归属该分类的条目数 */
  itemCount: number;
  /** 子树内条目数（多归属条目在每个命中分类都计入） */
  descendantCount: number;
  /** 标记图标（lib/collection-icons.ts 的 key）；null = 默认文件夹 */
  icon: string | null;
  /** 主题色（预置色板 hex）；null = 未设置 */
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

// ---------- 网页仓库（add-web-repo-aggregate-search） ----------

export interface WebCategoryRow {
  id: number;
  name: string;
  siteCount: number;
}

export interface WebCategoriesResponse {
  categories: WebCategoryRow[];
  /** category_id IS NULL 的站点数（「未分类」不是一行数据，design D1） */
  uncategorizedCount: number;
}

export interface WebSiteRow {
  id: number;
  /** null = 未分类 */
  categoryId: number | null;
  name: string;
  url: string;
  /** null = 书签站点（不可参与聚合搜索） */
  searchTemplate: string | null;
  iconUrl: string | null;
  createdAt: string;
}

export interface WebSitesResponse {
  sites: WebSiteRow[];
}
