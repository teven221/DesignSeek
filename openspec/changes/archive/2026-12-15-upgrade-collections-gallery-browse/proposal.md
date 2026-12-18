# Proposal: upgrade-collections-gallery-browse

## Why

当前收藏集是「分组功能」而非「图库浏览」：图墙与收藏集分属两个页面、浏览来回跳转；收藏集平铺一层无法按项目/类型分层；归类只能靠勾选加对话框；没有「未分类」视图；收藏集内不能继续筛选。对照 Billfish 的素材库产品逻辑（左侧范围树 + 右侧网格单页切换 + 拖拽归类），浏览主路径的体验与「本质是个图库，自由分类查看」的定位不符。`/api/items` 已支持 `collection` 过滤与关键词/标签/主色的组合查询，单页浏览的后端基础已存在，改造主要落在数据模型与前端交互。

## What Changes

- **分类树形化**：收藏集升级为支持多级嵌套的分类（`collections` 表增加 `parent_id` 与树内排序权重）；侧栏改为可展开/折叠的分类树，显示各分类条目计数。现有平铺收藏集迁移为顶层分类，数据无损（**BREAKING**：`/collections/:id` 独立页面移除，改为重定向到图墙对应范围）。
- **单页浏览**：图墙成为唯一浏览容器，侧栏「全部 / 未分类 / 各分类」切换浏览范围，右侧网格即时切换，不跳页；范围通过 URL query 承载，可分享、可回退。
- **未分类视图**：新增「未分类」范围，聚合不属于任何分类的条目（`/api/items` 新增 `collection=none` 语义）。
- **拖拽归类**：图墙卡片（含多选）可拖拽到侧栏分类上完成加入；保留既有「勾选 → 加入收藏集」对话框作为等价入口；条目多归属语义不变。
- **范围内筛选**：任一范围内可继续使用关键词、标签、主色筛选（复用现有组合查询）；范围内条目计数展示在侧栏。
- **卡片时间展示**：图墙卡片悬停信息中展示条目入库时间（详情页已有该字段，补齐浏览视图）。
- **网页图片拖拽采集**（对齐 Billfish 采集体验）：从其他网页标签把图片直接拖进图墙即入库——drop 处理识别 `dataTransfer` 中的图片 URL（`text/uri-list` / `text/html` 内嵌 `img src`）走既有下载入库链路，识别位图数据（`image/*` 文件项）走既有上传链路；与「网页抓取」共享失败提示（反爬站抓不到不算故障）。
- **分类维护交互**：侧栏支持新建子分类、拖拽分类改变层级、重命名、删除；删除分类只解除分组——其条目保留，子分类提升一级。

## Capabilities

### Modified Capabilities

- `library-organize`：分类树形管理（新增 Requirement：分类层级与树操作）、条目归类（扩展拖拽入口）、浏览视图（重写为单页范围浏览 + 未分类 + 范围内筛选）、集内排序保留。
- `library-ingest`：新增网页图片拖拽采集入口（Requirement：拖图入库），下载与上传链路复用现有实现。

## Impact

- **数据**：`lib/db/schema.ts` 的 `collections` 增加 `parent_id`（NULL = 顶层）与 `sort_order`；需要一次性迁移（现有行全部置顶层，数据无损）。
- **API**：
  - `app/api/collections/route.ts`：列表返回树形结构（含子分类与计数）；POST 支持指定父分类。
  - `app/api/collections/[id]/route.ts`：PATCH 支持换父/排序；DELETE 处理子分类提升。
  - `app/api/items/route.ts`：`collection` 参数扩展 `none`（未分类）语义。
  - `app/api/fetch/download/route.ts`：`pageUrl` 放宽为可选（拖拽采集场景只有图片直链、没有来源页面），缺省时以图片 URL 自身作来源记录。
- **前端**：`components/wall/Sidebar.tsx` 重写为分类树（展开/折叠、拖放目标、计数）；`components/wall/WallShell.tsx` 增加范围状态、卡片拖拽源与外部拖入采集分发；`app/collections/[id]` 页面移除并重定向；`components/collection/CollectionViewClient.tsx` 退役（其拖拽排序能力并入图墙范围内视图）。
- **验证**：`scripts/integration-check.mjs` 增补树形操作、未分类、拖拽语义、拖拽采集 API 的走查；`docs/用户操作手册.md` 浏览、整理与采集章节更新。
