# Design: sync-tags-and-collection-icons

## Context

上一变更（upgrade-collections-gallery-browse）已完成树形分类与单页浏览。本变更纯增量：一张小表、四个可空列、两组新端点、若干前端弹层。无页面结构改动、无路由变化。

用户已确认的三个交互决定：

1. 标签树化后**保留**现有平铺标签列表做多选 AND 筛选（树负责浏览、平铺列表负责交集筛选，能力不丢）。
2. 拖拽打标**只支持拖到单个标签**，拖到标签组不触发。
3. 标签分组**只有一层**（Billfish 原样），组不可嵌套组。

## Goals

- 标签：颜色属性 + 一层分组 + 浏览范围 + 批量打标/拖拽打标 + 输入补全
- 分类：图标 + 主题色标记
- 未设置时 UI 与现状完全一致（渐进增强）

## Decisions

- **D1 数据模型（一张表 + 四个可空列）**：
  - 新表 `tag_groups(id, name UNIQUE, sort_order REAL, created_at)`——一层组的语义下独立表最简：无自引用、无递归、无环校验（组没有父）。
  - `tags.group_id INTEGER NULL REFERENCES tag_groups(id) ON DELETE SET NULL`——删除组时组内标签自动回顶层，正是「解散」语义，应用层无需迁移脚本。
  - `tags.color TEXT NULL`；`collections.icon TEXT NULL`、`collections.color TEXT NULL`。
  - 迁移 `drizzle/0003_tag_colors_collection_icons.sql`（1 CREATE TABLE + 3 ALTER ADD COLUMN）+ snapshot + journal 三件套，沿用 0002 的手工同步流程。存量标签 group_id/color 为 NULL，即顶层散标签、无色。
- **D2 色板即约束（预定义 12 色 hex）**：`lib/tag-colors.ts` 导出 `TAG_COLORS`（键名 + hex，红/橙/琥珀/黄/青柠/绿/青/天蓝/蓝/紫/粉/灰，语义色 400 档亮度）。标签与分类共用同一色板。服务端校验 `color === null || 色板内 hex`，不收任意值。理由：视觉统一；避免与条目主色筛选（oklch 自动提取）混淆——标记色是人工属性，必须一眼可辨且不随图片变化。
- **D3 图标清单即约束（约 40 个 Lucide）**：`lib/collection-icons.ts` 导出 `COLLECTION_ICONS: { key, label, icon: LucideIcon }[]`（色板、画笔、钢笔、字体、网格、布局、图片、相机、图层、星形、心形、书签、灯泡、火箭、指南针、魔棒、宝石、拼图、礼盒、地球等设计元素向）。服务端校验 `icon === null || key 在清单内`。icon 列存 key 字符串，前端按 key 取组件，未命中回退 Folder。
- **D4 API 形状**：
  - `GET/POST /api/tag-groups`：列表返回 `{ id, name, sortOrder, itemCount }`（itemCount = 组内标签关联条目去重数：`COUNT(DISTINCT item_tags.item_id)`）；POST `{ name }`。
  - `PATCH/DELETE /api/tag-groups/:id`：PATCH `{ name?, sortOrder? }`；DELETE 靠 FK `ON DELETE SET NULL` 解散（事务内再删行兜底校验返回组内标签数）。
  - `PATCH /api/tags`（既有端点扩展）：body `{ id, name?, color?, groupId? }`，`color: null` 清色、`groupId: null` 移出组；非法 color 400。重命名撞名合并时保留存活标签的颜色与分组（被合并行删除）。
  - `DELETE /api/tags`（新，body `{ id }`）：事务内删 item_tags 关联再删标签行（确认提示在前端）。
  - `POST /api/items/bulk-tags`（新端点）：body `{ itemIds: number[], add?: string[], remove?: string[] }`。单事务：先 `INSERT OR IGNORE` 建 add 中缺失标签，再按 itemIds 幂等关联/解除。响应 `{ updated: n }`。`itemIds` 空或超 500 返回 400。拖拽打标复用此端点（单卡即 `itemIds: [id]`）。
  - `GET /api/items`：条目 `tags` 元素从 `{ id, name }` 扩为 `{ id, name, color }`；新增 `tag=<id>` 浏览参数——先查 tags 表命中即单标签 `EXISTS item_tags`，未命中查 tag_groups 命中即组并集（`tag_id IN (组内标签集)` + `GROUP BY items.id`，OR 语义）；两者都不中视为无效范围返回空集。与现有 `tags=`（名称 AND 筛选）正交并存。
  - `POST /api/collections` / `PATCH /api/collections/:id`：接受 `icon?`、`color?`（null 清除），白名单校验失败 400 带原因。GET 返回两字段。
- **D5 展示规则**：
  - 标签树（新，浏览用）：顶层 = 标签组（folder 图标，可折叠）+ 散标签；组下缩进列出成员标签。节点 = [色点(有 color 时)][名称][计数]；点击 = 浏览（`?tag=<id>`）；标签节点为拖拽打标落点（组节点不是）。展开状态存 localStorage（与分类树同法）。
  - 平铺筛选列表（现状保留）：多选 AND 交集、点选筛选，chip 前色点；悬停有取色/重命名/删除入口。
  - 分类树节点：`[标记][名称][计数]`，标记 = 图标（有 icon 时着 color；无 color 用前景色）→ 无 icon 有 color 时纯色点 → 都无时默认 Folder。「换外观」入口挂在既有悬停操作区，弹层 = 图标格（约 40 格，选中高亮）+ 色板行 + 清除 + 保存。
  - 面包屑：分类范围显示 `全部 / 分类 / 子分类`；标签范围显示 `全部 / @组 / 标签` 或 `全部 / @标签`（@ 前缀区分两类范围）。
- **D6 范围状态（WallShell）**：scope 扩展为 `{ kind: 'all' | 'collection' | 'none' | 'tag', id }`；URL 互斥承载（`?collection=` 与 `?tag=` 互写，设一个清另一个）；useSearchParams + router.push（可回退）；`?tag=` 无效 id 显示「标签不存在」空态（复用分类不存在空态模式）。
- **D7 自动补全（自制下拉，不用 datalist）**：数据源复用侧栏已有全量标签列表（GET /api/tags 含计数），无新请求。输入非空时取「名称包含输入串」前 8 个，高亮命中段；↑↓ 移动、Enter 选中、Esc 关闭；按光标所在逗号段替换。封装 `components/item/TagAutoComplete.tsx` 供详情页与批量弹窗复用。
- **D8 批量打标弹窗（BulkTagDialog）**：操作条在「加入分类 / 批量删除」旁加「打标签」。弹窗 = TagAutoComplete 单输入 + 「添加 / 移除」segmented + 确认；调 bulk-tags，成功后整墙 refresh + 侧栏 reload；toast「已为 n 个条目添加/移除标签」。
- **D9 拖拽通道扩展**：现有 drop 分发（内部归类 / 外部采集 / 文件上传）不动；标签树节点注册为新的内部 drop 目标——`dataTransfer` 含 `application/x-designseek-items` 且落点是标签节点时，取出 dragIds 调 bulk-tags（add 该标签），成功 toast + 侧栏计数刷新；组节点不注册 drop，天然不触发。
- **D10 兼容与回退**：新列全可空；读取处 `color ?? null`、`groupId ?? null` 容错；图标 key 渲染查不到组件回退 Folder；`?tag=` 指向已删除标签/组时空态可回「全部」。

## Risks / Trade-offs

- 色板限定 12 色而非自由取色：牺牲灵活性换辨识度与一致性（Billfish 同为有限色板）。
- 侧栏「树 + 平铺筛选」两块标签区：列表偏长；树支持折叠缓解，个人库标签量级可接受（用户已确认保留两块）。
- bulk-tags 单事务全量成功或全量回滚：语义简单可预期；上限 500 条防长事务。
- 组并集计数与浏览都用 `DISTINCT item_id`：与单标签计数口径一致，无误读。

## Migration Plan

1. 停服 → 备份 `data/` → 跑 `npm run db:migrate`（0003 一表三列，存量无损）→ 起服验证。
2. 走查脚本在备份恢复后的副本库上跑（沿用既有流程）。

## Open Questions

- 无。
