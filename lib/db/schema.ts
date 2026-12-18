import { sql } from "drizzle-orm";
import {
  AnySQLiteColumn,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

const created_at = text("created_at")
  .notNull()
  .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);

// 素材条目（design D2）：图片本体在磁盘，库里只存路径与元数据
export const items = sqliteTable(
  "items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull().default(""),
    description: text("description").notNull().default(""),
    // 来源：域名（URL 抓取）或「本地上传」
    source: text("source").notNull().default("本地上传"),
    // 原页面链接，仅 URL 抓取条目有
    source_url: text("source_url"),
    // 相对 DATA_DIR 的存储路径
    file_path: text("file_path").notNull(),
    thumb_path: text("thumb_path").notNull(),
    // SHA-256 内容哈希，可重复（允许强制保存重复项），靠索引查重
    content_hash: text("content_hash").notNull(),
    mime: text("mime").notNull(),
    file_size: integer("file_size").notNull().default(0),
    width: integer("width"),
    height: integer("height"),
    // 主色 oklch 三分量；提取失败为 NULL（spec：主色留空不中断入库）
    oklch_l: real("oklch_l"),
    oklch_c: real("oklch_c"),
    oklch_h: real("oklch_h"),
    // 二期语义检索占位（design D2：启用时零迁移成本；TEXT 亲和在 SQLite 下同样可存 BLOB）
    embedding: text("embedding"),
    created_at,
  },
  (t) => [
    index("items_hash_idx").on(t.content_hash),
    index("items_created_idx").on(t.created_at),
  ]
);

// 标签组（sync-tags-and-collection-icons D1）：一层分组，组不可嵌套；删除组时组内标签经 FK SET NULL 回顶层
export const tag_groups = sqliteTable(
  "tag_groups",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    // 组在标签区的同级排序权重（间断数值法，与 collections.sort_order 一致）
    sortOrder: real("sort_order").notNull().default(0),
    created_at,
  },
  (t) => [index("tag_groups_name_unique").on(t.name)]
);

export const tags = sqliteTable("tags", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  // 归属的标签组；NULL = 顶层散标签。删除组时置 NULL（解散语义）
  groupId: integer("group_id").references(() => tag_groups.id, {
    onDelete: "set null",
  }),
  // 标记色（预定义色板 hex，lib/tag-colors.ts）；NULL = 未设置
  color: text("color"),
  // 标签区顶层散列的同级排序权重（间断数值法）；组内顺序按组内权重排序
  sortOrder: real("sort_order").notNull().default(0),
  created_at,
});

export const item_tags = sqliteTable(
  "item_tags",
  {
    item_id: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    tag_id: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.item_id, t.tag_id] }),
    index("item_tags_tag_idx").on(t.tag_id),
  ]
);

// 收藏集（upgrade-collections-gallery-browse 后即「分类」）：树形，parentId 为 NULL 即顶层
export const collections = sqliteTable("collections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  // 父分类；NULL = 顶层。删除父分类时应用层先把子分类提升一级，此 FK 的 set null 仅兜底
  parentId: integer("parent_id").references((): AnySQLiteColumn => collections.id, {
    onDelete: "set null",
  }),
  // 树内同级排序权重（间断数值法，与 collection_items.sort_order 一致）
  sortOrder: real("sort_order").notNull().default(0),
  // 分类标记图标（lib/collection-icons.ts 的 key）；NULL = 默认文件夹图标
  icon: text("icon"),
  // 分类主题色（预定义色板 hex，lib/tag-colors.ts）；NULL = 未设置
  color: text("color"),
  created_at,
});

export const collection_items = sqliteTable(
  "collection_items",
  {
    collection_id: integer("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    item_id: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    // 集内排序权重（spec：收藏集内拖拽排序持久化）
    sort_order: real("sort_order").notNull().default(0),
    added_at: created_at,
  },
  (t) => [
    primaryKey({ columns: [t.collection_id, t.item_id] }),
    index("collection_items_order_idx").on(t.collection_id, t.sort_order),
  ]
);

// 入库任务状态（spec：进行中/成功/失败，单项失败不影响批量）
export const ingest_jobs = sqliteTable("ingest_jobs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // upload | fetch_analyze | fetch_download
  kind: text("kind").notNull(),
  // pending | running | success | failed
  status: text("status").notNull().default("pending"),
  payload: text("payload").notNull().default("{}"),
  error: text("error"),
  item_id: integer("item_id").references(() => items.id, {
    onDelete: "set null",
  }),
  created_at,
  updated_at: text("updated_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
});

// 网页仓库分类（add-web-repo-aggregate-search D1）
export const web_categories = sqliteTable("web_categories", {  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  created_at,
});

// 网页仓库站点（add-web-repo-aggregate-search D1）
// category_id 为 NULL 即「未分类」：删除分类时 SET NULL，站点保留（spec）
export const web_sites = sqliteTable(
  "web_sites",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    category_id: integer("category_id").references(() => web_categories.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    url: text("url").notNull(),
    // 搜索 URL 模板，含 {query} 占位符；空值 = 书签站点（不可参与聚合搜索）
    search_template: text("search_template"),
    // 站点 icon：相对 DATA_DIR 的路径 + 内容哈希（引用计数清理依据，D3）
    icon_path: text("icon_path"),
    icon_hash: text("icon_hash"),
    created_at,
  },
  (t) => [index("web_sites_category_idx").on(t.category_id)]
);

// 图片区域标注（region-tags-and-tag-tree-drag D2）：详情页框选矩形 + 命名，
// 独立于标签体系（不进 tags/标签面板/筛选），仅参与全局关键词搜索命中
export const item_regions = sqliteTable(
  "item_regions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    item_id: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    // 相对原图的归一化坐标（0–1，浮点），显示时按原图渲染尺寸等比折算
    x: real("x").notNull(),
    y: real("y").notNull(),
    w: real("w").notNull(),
    h: real("h").notNull(),
    created_at,
  },
  (t) => [index("item_regions_item_idx").on(t.item_id)]
);
