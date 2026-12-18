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

// Media items: image files live on disk; the DB stores paths and metadata only
export const items = sqliteTable(
  "items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull().default(""),
    description: text("description").notNull().default(""),
    // Source: domain (URL fetch) or the local-upload marker
    source: text("source").notNull().default("本地上传"),
    // Original page URL, only for URL-fetched items
    source_url: text("source_url"),
    // Storage path relative to DATA_DIR
    file_path: text("file_path").notNull(),
    thumb_path: text("thumb_path").notNull(),
    // SHA-256 content hash; duplicates allowed (forced saves), dedup lookup via index
    content_hash: text("content_hash").notNull(),
    mime: text("mime").notNull(),
    file_size: integer("file_size").notNull().default(0),
    width: integer("width"),
    height: integer("height"),
    // OKLCH components of the dominant color; NULL when extraction fails (does not block ingestion)
    oklch_l: real("oklch_l"),
    oklch_c: real("oklch_c"),
    oklch_h: real("oklch_h"),
    // Placeholder for future semantic search (TEXT affinity can also hold BLOBs)
    embedding: text("embedding"),
    created_at,
  },
  (t) => [
    index("items_hash_idx").on(t.content_hash),
    index("items_created_idx").on(t.created_at),
  ]
);

// Tag groups: one level, no nesting; deleting a group resets member tags to top level via FK SET NULL
export const tag_groups = sqliteTable(
  "tag_groups",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    // Sibling sort weight among groups (sparse numbering, like collections.sort_order)
    sortOrder: real("sort_order").notNull().default(0),
    created_at,
  },
  (t) => [index("tag_groups_name_unique").on(t.name)]
);

export const tags = sqliteTable("tags", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  // Owning group; NULL = loose top-level tag (set NULL when the group is deleted)
  groupId: integer("group_id").references(() => tag_groups.id, {
    onDelete: "set null",
  }),
  // Marker color (palette hex from lib/tag-colors.ts); NULL = unset
  color: text("color"),
  // Sort weight among loose top-level tags (sparse numbering); also orders tags within groups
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

// Collections: a tree; parentId NULL = top level
export const collections = sqliteTable("collections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  // Parent collection; NULL = top level. The app promotes children before delete; FK set null is a fallback
  parentId: integer("parent_id").references((): AnySQLiteColumn => collections.id, {
    onDelete: "set null",
  }),
  // Sibling sort weight within the tree (sparse numbering)
  sortOrder: real("sort_order").notNull().default(0),
  // Marker icon (key from lib/collection-icons.ts); NULL = default folder
  icon: text("icon"),
  // Theme color (palette hex from lib/tag-colors.ts); NULL = unset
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
    // Sort weight within a collection (drag-to-reorder persistence)
    sort_order: real("sort_order").notNull().default(0),
    added_at: created_at,
  },
  (t) => [
    primaryKey({ columns: [t.collection_id, t.item_id] }),
    index("collection_items_order_idx").on(t.collection_id, t.sort_order),
  ]
);

// Ingest job status; a failed item does not affect the rest of the batch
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

// Web-repo categories
export const web_categories = sqliteTable("web_categories", {  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  created_at,
});

// Web-repo sites
// category_id NULL = uncategorized; deleting a category keeps sites via SET NULL
export const web_sites = sqliteTable(
  "web_sites",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    category_id: integer("category_id").references(() => web_categories.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    url: text("url").notNull(),
    // Search URL template with a {query} placeholder; empty = bookmark site (no aggregate search)
    search_template: text("search_template"),
    // Site icon: path relative to DATA_DIR + content hash (ref-count cleanup key)
    icon_path: text("icon_path"),
    icon_hash: text("icon_hash"),
    created_at,
  },
  (t) => [index("web_sites_category_idx").on(t.category_id)]
);

// Image region annotations: named rectangles drawn on the detail page,
// separate from tags; matched only by global keyword search
export const item_regions = sqliteTable(
  "item_regions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    item_id: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    // Normalized coords (0–1) relative to the original image; scaled to render size on display
    x: real("x").notNull(),
    y: real("y").notNull(),
    w: real("w").notNull(),
    h: real("h").notNull(),
    created_at,
  },
  (t) => [index("item_regions_item_idx").on(t.item_id)]
);
