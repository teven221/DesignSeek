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

// 条目列表（task 3.1–3.6）：分页 + 关键词/标签/颜色组合筛选（交集）+ 结果计数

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
  // 标签浏览范围（sync-tags-and-collection-icons task 2.3）：tag=<id>，
  // 服务端判别标签（单标签 EXISTS）或标签组（组内标签集 OR 并集）；无效 id 空集
  const tagScopeRaw = sp.get("tag");
  const tagScopeId =
    tagScopeRaw && Number(tagScopeRaw) > 0 ? Number(tagScopeRaw) : undefined;
  const tagScopeInvalid = tagScopeRaw != null && tagScopeRaw !== "" && !tagScopeId;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(60, Math.max(6, Number(sp.get("pageSize") ?? 24)));

  const conditions: SQL[] = [];

  // 关键词：命中标题/描述/来源域名/标签/区域标注名，多词 AND（spec 3.2 + region-tags-and-tag-tree-drag）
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

  // 标签 AND（spec 3.3）：条目必须同时含全部所选标签
  if (tagFilter && tagFilter.length > 0) {
    conditions.push(
      sql`(SELECT COUNT(DISTINCT t.name) FROM item_tags it JOIN tags t ON t.id = it.tag_id
        WHERE it.item_id = i.id AND t.name IN (${sql.join(tagFilter.map((n) => sql`${n}`), sql`, `)})) = ${tagFilter.length}`
    );
  }

  // 主色筛选（color-family-filter）：family= 大类优先，color= 具体色其次，同传互斥
  // 大类 = 宽分区，SQL 一次判定（无需应用层精筛）；具体色保留「粗筛 + 感知距离精筛」
  // 无效 family key / 无效 color 一律忽略（视为未应用颜色筛选）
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

  // 结构化筛选维度（filter-dims-v2）：date=today/week/month、format 多值、filesize 单选阈值
  // 无效档位值解析时忽略，空选项不生成条件
  const datePreset = parseDatePreset(sp.get("date") || undefined);
  if (datePreset) conditions.push(dateSql(datePreset));

  const formats = parseMulti<FormatKey>(
    sp.get("format") || undefined,
    Object.keys(FORMAT_MIMES) as FormatKey[]
  );
  if (formats.length > 0) conditions.push(formatSql(formats));

  const fileSizeKeys = parseMulti<FileSizeKey>(sp.get("filesize") || undefined, FILE_SIZE_KEYS);
  if (fileSizeKeys.length > 0) conditions.push(fileSizeSql(fileSizeKeys));

  // 标签浏览范围（sync-tags-and-collection-icons task 2.3）：与 collection 范围互斥
  // （tag 存在时忽略 collection，前端保证互斥、服务端兜底）；组存在但为空组 → 并集为空集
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

  // 范围过滤（upgrade-collections-gallery-browse task 2.4 + 用户反馈修复）：
  // collection=<id> 命中该分类**及其全部子分类**（子树并集，与侧栏的子树计数一致）；
  // collection=none 未分类（不属于任何分类）；无效 id 返回空集；
  // tag= 存在时 collection 被忽略（tag 优先，前端保证互斥、服务端兜底）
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

  // 分类内人工排序仅在无关键词/标签/主色筛选时生效（task 3.5：有筛选按相关序、禁用拖拽排序）
  const hasActiveFilter = Boolean(
    q || (tagFilter && tagFilter.length > 0) || target
  );

  // 排序（task 3.5）：分类范围内按「子树内最靠前的归属位置」升序；其余按入库时间倒序。
  // JOIN 必须在 WHERE 之前（SQL 语法顺序）：集内序子查询别名为 ci_sort；
  // MIN(sort_order)：条目直接归属父分类时用父序，仅归属子分类时用其在子分类中的序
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
    // 有颜色筛选时先取全量粗筛结果，应用层精筛后切片，保证计数与结果一致（spec 3.6）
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

  // 附带标签（对象数组含 id/name/color，sync-tags-and-collection-icons task 2.3）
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
