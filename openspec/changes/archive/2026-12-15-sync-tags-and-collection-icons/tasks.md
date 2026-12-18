# Tasks: sync-tags-and-collection-icons

## 1. 数据与基础

- [x] 1.1 迁移三件套：`drizzle/0003_tag_colors_collection_icons.sql`（CREATE `tag_groups`；ALTER `tags` ADD `group_id`/`color`；ALTER `collections` ADD `icon`/`color`；FK ON DELETE SET NULL）+ `meta/_0003_snapshot.json` + journal；`npm run db:migrate` 在备份副本上跑通，验证存量行新列全 NULL
- [x] 1.2 `lib/db/schema.ts`：新增 `tag_groups` 表，`tags` 加 `groupId`/`color`，`collections` 加 `icon`/`color`
- [x] 1.3 `lib/tag-colors.ts`：`TAG_COLORS`（12 色键名 + hex）与 `isValidTagColor`；单测覆盖合法/非法/null
- [x] 1.4 `lib/collection-icons.ts`：`COLLECTION_ICONS`（约 40 个设计相关 Lucide，key + label + 组件）与 `isValidCollectionIcon`；单测覆盖清单存在性、非法 key 拒绝

## 2. API

- [x] 2.1 新增 `app/api/tag-groups/route.ts`（GET 含去重 itemCount、POST 建组）与 `[id]/route.ts`（PATCH 重命名/排序、DELETE 解散——组内标签回顶层，验证 FK SET NULL 生效）
- [x] 2.2 `app/api/tags/route.ts`：GET 返回 `color`/`groupId`；PATCH 扩 `color`（null 清色）与 `groupId`（null 移出组），非法 color 400；重命名合并保留存活标签颜色与分组；新增 DELETE（事务内解除全部关联后删行）
- [x] 2.3 `app/api/items/route.ts`：条目 `tags` 元素携带 `color`；新增 `tag=<id>` 浏览参数（单标签 EXISTS；组展开标签集 OR 并集 `GROUP BY items.id`；无效 id 空集；与 `tags=` AND 筛选正交）
- [x] 2.4 新增 `app/api/items/bulk-tags/route.ts`：POST `{ itemIds, add?, remove? }` 单事务（自动建缺失标签、幂等关联/解除、空/超 500 拒绝、返回 `{ updated }`）
- [x] 2.5 `app/api/collections/route.ts` 与 `[id]/route.ts`：POST/PATCH 接受 `icon`/`color`（白名单校验、null 清除、非法 400），GET 返回两字段

## 3. 前端：标签

- [x] 3.1 `Sidebar.tsx` 标签区改造：上方标签组树（组 folder 节点可折叠、组下成员标签、散标签并列顶层；节点色点 + 计数；点击浏览；展开状态存 localStorage）；下方保留现有平铺多选 AND 筛选列表（chip 色点、取色/重命名/删除入口）
- [x] 3.2 标签树节点拖拽落点：接受内部 `DRAG_ITEM_TYPE`，drop 调 bulk-tags 打标（组节点不注册）；标签树内拖拽（标签入组、组/散标签排序）
- [x] 3.3 `components/item/TagAutoComplete.tsx`：补全下拉（包含匹配前 8、含计数、↑↓/Enter/Esc、按光标段替换），封装可复用
- [x] 3.4 `components/wall/BulkTagDialog.tsx`：输入（带补全）+ 添加/移除 segmented + 确认；成功 toast「已为 n 个条目…」并 refresh 全量
- [x] 3.5 `WallShell.tsx`：操作条加「打标签」按钮挂 BulkTagDialog
- [x] 3.6 `ItemCard.tsx` 与 `ItemDetailClient.tsx`：标签 chips 色点；详情页标签输入接入 TagAutoComplete

## 4. 前端：范围与分类标记

- [x] 4.1 `WallShell.tsx` 范围状态扩 `tag`：URL `?tag=<id>` 与 `?collection=` 互斥互写；标签/组范围加载与计数；面包屑 `全部 / @组 / 标签`；范围失效空态复用「不存在」模式
- [x] 4.2 `components/wall/CollectionAppearanceDialog.tsx`：图标格（清单渲染、选中高亮）+ 色板行 + 清除 + 保存
- [x] 4.3 `CollectionTree.tsx`：节点标记渲染三级规则（图标着色 → 纯色点 → 默认 Folder）；悬停操作区加「换外观」；渲染对脏值回退 Folder
- [x] 4.4 面包屑当前分类旁同步显示标记（小号）

## 5. 验证与文档

- [x] 5.1 `scripts/integration-check.mjs` 增补：组 CRUD 与解散回顶层、组不可嵌套约束（如 API 层无父概念即验证无此字段）、`tag=` 单标签/组并集/无效 id、范围内与 `tags=` AND 组合、PATCH 标签颜色与移组、重命名合并保留颜色、删除标签、bulk-tags 添加（含自动建标签、部分已含、移除后孤儿清理）、collections icon/color 合法设置与非法 400、GET 字段回读；基线相对计数沿用
- [x] 5.2 全量回归：`npx tsc --noEmit`、`npm test`、走查全绿、`npm run build`
- [x] 5.3 浏览器面板实测：标签树浏览（含组并集）与分类互斥、拖卡打标、标签入组/排序、批量打标（含补全键盘操作）、标签取色即时生效、分类换图标/着色、清除恢复默认、刷新持久
- [x] 5.4 `docs/用户操作手册.md`：第五章标签筛选、第六章整理素材增补（标签颜色、分组、树浏览、批量打标、拖拽打标、补全、分类换外观）；FAQ 增补；界面截图更新
