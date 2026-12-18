import { NextResponse } from "next/server";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { tag_groups, tags } from "@/lib/db/schema";
import { rgbToOklch, oklchDistance, COLOR_MATCH_THRESHOLD } from "@/lib/color";
import { isFamilyKey, familySqlCondition, type FamilyKey } from "@/lib/color-family";
import { FORMAT_MIMES } from "@/lib/filters";
import {
  parseDatePreset,
  parseMulti,
  parseFileSizeKeys,
  dateSql,
  formatSql,
  fileSizeSql,
  FILE_SIZE_KEYS,
  type FormatKey,
  type FileSizeKey,
} from "@/lib/filters";

// Item list: pagination + keyword/tag/color filters (AND semantics) + total count

function parseColorToOklch(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return rgbToOklch((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

interface Row {
  id: number;
  title: string;
  description: string;
  source: string;
  source_url: string | null;
  thumb_path: string;
  file_path: string;
  mime: string;
  width: number | null;
  height: number | null;
  oklch_l: number | null;
  oklch_c: number | null;
  oklch_h: number | null;
  created_at: string;
}

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const q = sp.get("q")?.trim() || undefined;
  const tagFilter = sp.get("tags")
    ? sp.get("tags")!.split(",").map((s) => s.trim()).filter(Boolean)
    : undefined;
  const collectionRaw = sp.get("collection");
  const collectionNone = collectionRaw === "none";
  const collectionId =
    collectionRaw && !collectionNone && Number(collectionRaw) > 0
      ? Number(collectionRaw)
      : undefined;
  const collectionInvalid =
    collectionRaw && !collectionNone && !(Number(collectionRaw) > 0);
  // Tag browse scope (tag=<id>): the server resolves a single tag (EXISTS) or
  // a group (union of member tags); invalid ids yield an empty set
  const tagScopeRaw = sp.get("tag");
  const tagScopeId =
    tagScopeRaw && Number(tagScopeRaw) > 0 ? Number(tagScopeRaw) : undefined;
  const tagScopeInvalid = tagScopeRaw != null && tagScopeRaw !== "" && !tagScopeId;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(60, Math.max(6, Number(sp.get("pageSize") ?? 24)));

  const conditions: SQL[] = [];

  // Keywords: match title/description/source domain/tag names/region labels, terms ANDed
  if (q) {
    for (const term of q.split(/\s+/).filter(Boolean)) {
      const like = `%${term}%`;
      conditions.push(
        sql`(i.title LIKE ${like} OR i.description LIKE ${like} OR i.source LIKE ${like}
          OR EXISTS (SELECT 1 FROM item_tags it JOIN tags t ON t.id = it.tag_id
                     WHERE it.item_id = i.id AND t.name LIKE ${like})
          OR EXISTS (SELECT 1 FROM item_regions ir
                     WHERE ir.item_id = i.id AND ir.label LIKE ${like}))`
      );
    }
  }

  // Tag AND: items must contain every selected tag
  if (tagFilter && tagFilter.length > 0) {
    conditions.push(
      sql`(SELECT COUNT(DISTINCT t.name) FROM item_tags it JOIN tags t ON t.id = it.tag_id
        WHERE it.item_id = i.id AND t.name IN (${sql.join(tagFilter.map((n) => sql`${n}`), sql`, `)})) = ${tagFilter.length}`
    );
  }

  // Color filter: family= (broad bucket, resolved entirely in SQL) takes
  // precedence over color= (coarse SQL pre-filter + perceptual-distance
  // refinement). Invalid values are ignored (no color filter applied).
  const familyRaw = sp.get("family") || undefined;
  const familyKey: FamilyKey | null =
    familyRaw && isFamilyKey(familyRaw) ? familyRaw : null;
  const color = familyKey ? undefined : sp.get("color") || undefined;
  const target = color ? parseColorToOklch(color) : null;
  if (familyKey) {
    const cond = familySqlCondition(familyKey);
    conditions.push(cond);
  } else if (target) {
    conditions.push(
      sql`i.oklch_h IS NOT NULL AND i.oklch_l IS NOT NULL
        AND i.oklch_l BETWEEN ${target.l - 0.25} AND ${target.l + 0.25}
        AND MIN(ABS(i.oklch_h - ${target.h}), 360 - ABS(i.oklch_h - ${target.h})) <= 45`
    );
  }

  // Structured filters: date=today/week/month, multi-value format, filesize thresholds.
  // Invalid values are dropped at parse time; empty options add no condition.
  const datePreset = parseDatePreset(sp.get("date") || undefined);
  if (datePreset) conditions.push(dateSql(datePreset));

  const formats = parseMulti<FormatKey>(
    sp.get("format") || undefined,
    Object.keys(FORMAT_MIMES) as FormatKey[]
  );
  if (formats.length > 0) conditions.push(formatSql(formats));

  const fileSizeKeys = parseMulti<FileSizeKey>(sp.get("filesize") || undefined, FILE_SIZE_KEYS);
  if (fileSizeKeys.length > 0) conditions.push(fileSizeSql(fileSizeKeys));

  // Tag browse scope is mutually exclusive with collection scope: when tag= is
  // present, collection= is ignored (frontend enforces, server backs up);
  // an empty group yields an empty union.
  let tagScopeApplied = false;
  if (tagScopeId != null) {
    const [hitTag] = await db
      .select({ id: tags.id })
      .from(tags)
      .where(sql`${tags.id} = ${tagScopeId}`)
      .limit(1);
    if (hitTag) {
      conditions.push(
        sql`EXISTS (SELECT 1 FROM item_tags it WHERE it.item_id = i.id AND it.tag_id = ${tagScopeId})`
      );
      tagScopeApplied = true;
    } else {
      const [hitGroup] = await db
        .select({ id: tag_groups.id })
        .from(tag_groups)
        .where(sql`${tag_groups.id} = ${tagScopeId}`)
        .limit(1);
      if (hitGroup) {
        conditions.push(
          sql`EXISTS (SELECT 1 FROM item_tags it WHERE it.item_id = i.id
            AND it.tag_id IN (SELECT id FROM tags WHERE group_id = ${tagScopeId}))`
        );
        tagScopeApplied = true;
      } else {
        conditions.push(sql`1 = 0`);
        tagScopeApplied = true;
      }
    }
  } else if (tagScopeInvalid) {
    conditions.push(sql`1 = 0`);
    tagScopeApplied = true;
  }

  // Scope filter: collection=<id> matches the collection and its entire
  // subtree (union, consistent with sidebar subtree counts);
  // collection=none = uncategorized; invalid ids return an empty set;
  // tag= takes precedence over collection=.
  let scopeIdList: ReturnType<typeof sql.join> | null = null;
  if (!tagScopeApplied) {
    if (collectionNone) {
      conditions.push(
        sql`NOT EXISTS (SELECT 1 FROM collection_items ci WHERE ci.item_id = i.id)`
      );
    } else if (collectionInvalid) {
      conditions.push(sql`1 = 0`);
    } else if (collectionId) {
      const colRows = await db.all<{ id: number; parentId: number | null }>(
        sql`SELECT id, parent_id AS parentId FROM collections`
      );
      const childrenOf = new Map<number, number[]>();
      for (const r of colRows) {
        if (r.parentId != null) {
          const list = childrenOf.get(r.parentId) ?? [];
          list.push(r.id);
          childrenOf.set(r.parentId, list);
        }
      }
      const scopeIds: number[] = [];
      const stack = [collectionId];
      while (stack.length > 0) {
        const cur = stack.pop()!;
        scopeIds.push(cur);
        for (const ch of childrenOf.get(cur) ?? []) stack.push(ch);
      }
      scopeIdList = sql.join(scopeIds.map((v) => sql`${v}`), sql`, `);
      conditions.push(
        sql`EXISTS (SELECT 1 FROM collection_items ci WHERE ci.item_id = i.id AND ci.collection_id IN (${scopeIdList}))`
      );
    }
  }

  const whereClause =
    conditions.length > 0 ? sql` WHERE ${sql.join(conditions, sql` AND `)}` : sql``;

  // Manual in-collection ordering applies only without keyword/tag/color filters; filtered views disable drag-sort
  const hasActiveFilter = Boolean(
    q || (tagFilter && tagFilter.length > 0) || target
  );

  // Ordering: inside a collection, ascending by the earliest position across
  // the subtree; otherwise by created_at descending. The JOIN must precede
  // WHERE (SQL syntax order); the in-collection subquery is aliased ci_sort,
  // and MIN(sort_order) picks the parent's order for direct members or the
  // child's order otherwise.
  const inCollection = collectionId != null && !hasActiveFilter;
  const joinCiSort = inCollection
    ? sql`JOIN (SELECT item_id, MIN(sort_order) AS sort_order FROM collection_items WHERE collection_id IN (${scopeIdList}) GROUP BY item_id) ci_sort ON ci_sort.item_id = i.id`
    : sql``;
  const orderBy = inCollection
    ? sql` ORDER BY ci_sort.sort_order ASC, i.id ASC`
    : sql` ORDER BY i.created_at DESC, i.id DESC`;
  const selectBase = sql`
    SELECT i.id, i.title, i.description, i.source, i.source_url, i.thumb_path,
           i.file_path, i.mime, i.width, i.height,
           i.oklch_l, i.oklch_c, i.oklch_h, i.created_at
    FROM items i ${joinCiSort}${whereClause}${orderBy}
  `;

  let rows: Row[];
  let total: number;

  if (target) {
    // With a color filter: fetch all coarse matches, refine in JS, then slice so count matches rows
    const all = (await db.all<Row>(selectBase)).filter(
      (r) =>
        r.oklch_l !== null &&
        r.oklch_c !== null &&
        r.oklch_h !== null &&
        oklchDistance({ l: r.oklch_l, c: r.oklch_c, h: r.oklch_h }, target) <=
          COLOR_MATCH_THRESHOLD
    );
    total = all.length;
    rows = all.slice((page - 1) * pageSize, page * pageSize);
  } else {
    rows = await db.all<Row>(
      sql`${selectBase} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`
    );
    const [countRes] = await db.all<{ n: number }>(
      sql`SELECT COUNT(*) AS n FROM items i${whereClause}`
    );
    total = countRes?.n ?? 0;
  }

  // Attach tags (array of { id, name, color })
  const ids = rows.map((r) => r.id);
  const tagMap = new Map<number, { id: number; name: string; color: string | null }[]>();
  if (ids.length > 0) {
    const tagRows = await db.all<{
      item_id: number;
      id: number;
      name: string;
      color: string | null;
    }>(sql`
      SELECT it.item_id, t.id, t.name, t.color FROM item_tags it
      JOIN tags t ON t.id = it.tag_id
      WHERE it.item_id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
      ORDER BY t.name
    `);
    for (const tr of tagRows) {
      const list = tagMap.get(tr.item_id) ?? [];
      list.push({ id: tr.id, name: tr.name, color: tr.color });
      tagMap.set(tr.item_id, list);
    }
  }

  return NextResponse.json({
    total,
    page,
    pageSize,
    items: rows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      source: r.source,
      sourceUrl: r.source_url,
      thumbUrl: `/api/files/${r.thumb_path}`,
      fileUrl: `/api/files/${r.file_path}`,
      mime: r.mime,
      width: r.width,
      height: r.height,
      createdAt: r.created_at,
      tags: tagMap.get(r.id) ?? [],
    })),
  });
}
