# Design

## Context

- 现状数据模型（`lib/db/schema.ts`）：`collections` 平铺（仅 `id`/`name`），`collection_items` 多对多带 `sort_order`；条目可多归属。
- `/api/items` 已支持 `?collection=<id>` 且与关键词/标签/主色条件 AND 组合（`app/api/items/route.ts` 78–80 行），单页范围浏览的后端过滤已存在，缺 `none`（未分类）语义。
- 前端：`WallShell`（图墙）与 `/collections/[id]` 页面（`CollectionViewClient`）分立；侧栏 `Sidebar` 平铺 Link 列表；`CollectionViewClient` 已有一套 HTML5 卡片拖拽排序实现可参考。
- 迁移设施：drizzle SQL 迁移（`drizzle/0000_init.sql`、`0001_web_repo.sql`），`npm run db:migrate` 应用。库规模为个人级（数百到数千条目），任何全量聚合查询成本可忽略。

## Goals / Non-Goals

**Goals**

- 一次迁移内完成树形化，无数据丢失；旧链接与新入口全兼容。
- 浏览、归类、筛选在同一页面完成，交互贴合 Billfish 的「左树右网格」模式。
- 保持既有 spec 行为不回退（多归属、删除只解除分组、集内排序持久化、标签管理）。

**Non-Goals**

- 不做分类的图标/颜色/描述等附加属性。
- 不做拖拽移出（从分类视图拖回「未分类」）——保留勾选移出入口即可。
- 不做跨分类「移动」（单归属移动语义）；条目保持多归属。
- 不引入右键菜单体系；侧栏操作沿用悬停按钮。

## Decisions

### D1 分类 = 现有 collections 表加列，不新建表

`collections` 增加 `parent_id`（INTEGER NULL，NULL = 顶层，自引用）与 `sort_order`（REAL，同级排序权重，沿用 `collection_items.sort_order` 的间断数值法）。不新建 `folders` 表：条目归类、计数、排序逻辑全部已在 collections/collection_items 上实现，新建表意味着全量搬迁与双重概念。

*替代方案*：新建独立 folder 表——拒绝，理由如上；沿用「分类」为 UI 术语、`/api/collections` 为 API 路径，代码零路由迁移。

### D2 迁移：一次性 SQL 加列 + 全 NULL 初始化

新迁移 `0002_collection_tree.sql`：`ALTER TABLE collections ADD COLUMN parent_id` + `ADD COLUMN sort_order`（存量行两列为 NULL，即顶层、按现有 name 排序顺序初始化 sort_order 为行号×10）。SQLite 的 `ALTER TABLE ADD COLUMN` 对存量行填默认 NULL，无需回写；`sort_order` 用 `UPDATE ... SET sort_order = (ROW_NUMBER())*10` 初始化保证现有显示顺序不变。回滚 = 恢复 `data/` 备份（手册已有备份指引）。

### D3 树读取：API 返回平铺 + 计数，前端组树

`GET /api/collections` 返回平铺数组（`id`、`name`、`parentId`、`sortOrder`、`itemCount`、`descendantCount`），一次 SQL 用 LEFT JOIN + GROUP BY 出直接计数；后代计数在服务层对平铺数据递归累加（个人库深度 ≤5，成本可忽略）。前端 `Sidebar` 由平铺组树并维护展开状态。*替代方案*：服务端返回嵌套 JSON——拒绝，前端组树后可复用同一份数据做拖拽落点的祖先校验，避免两套结构。

### D4 范围承载：URL searchParams，`?collection=<id>` 与 `?collection=none`

图墙页用 `useSearchParams` 读取范围，`router.push` 切换（浏览器可回退、可分享、SSR 无关紧要——本应用全客户端）。`collection=none` 由 `/api/items` 解释为 `NOT EXISTS (SELECT 1 FROM collection_items ...)`。`/collections/[id]` 路由保留但只做 `redirect("/?collection=<id>")`，旧链接与旧收藏夹不 404（**BREAKING 的软化**：独立页面不再存在，但 URL 语义保留）。

### D5 拖拽语义：加入，不移动；两种拖源不冲突

卡片拖拽到侧栏分类 = 批量加入（复用 `POST /api/collections/[id]/items` 既有批量端点，多归属语义不变）。「未分类」视图下加入后条目自然消失（NOT EXISTS 语义推导，无需特判）。分类视图内卡片仍可拖拽做**集内排序**（沿用现有 sort_order 逻辑）：拖拽开始时记录拖源（侧栏分类节点为 drop target，网格为排序 target），依据释放位置分发，互不干扰。*替代方案*：拖拽时弹「加入还是移动」菜单——拒绝，打断操作流；多归属下「加入」无破坏性。

### D6 层级调整与删除的边界规则

- 拖拽分类换父：目标不得是自身或自身后代（前端用平铺数据做祖先链校验，服务端 `PATCH` 再次校验，防环）。
- 删除分类：事务内 `UPDATE collections SET parent_id = <被删者的 parent_id> WHERE parent_id = <被删者 id>` 提升子级，再删该行；`collection_items` 级联清掉该分类的关联（条目本身不动）。与现有「删除只解除分组」精神一致。
- 树深度不设硬限制，但 UI 缩进上限 5 层后保持缩进（防御性展示，避免无限缩进）。

### D7 计数与展示

`itemCount` = 直接归属该分类的条目数；`descendantCount` = 子树内条目数（不去重——多归属条目在每个命中分类都计入，与「分类是视图」语义一致）。侧栏树节点显示 `itemCount`，「全部」节点显示总条目数。计数变化由归类操作后前端 refetch（沿用 `onCollectionsChanged` 模式）。

### D8 术语与文案

UI 全部改用「分类」（按钮「加入分类」、空态文案、手册章节）；数据库表名与 API 路径保持 `collections`（实现细节，不暴露给用户）。手册「六、整理素材」与「四、浏览图墙」两章重写为「分类浏览」模型。

### D9 拖拽采集：按 `dataTransfer.types` 分发，一条 drop 通道三种去向

图墙是统一的 drop 目标，分发依据 `dragover` 阶段可读的 `dataTransfer.types`（`getData` 按规范仅在 drop 时可读）：

1. `types` 含内部自定义标记 `application/x-designseek-items`（内部卡片拖拽时写入）→ 归类/排序处理；
2. 否则含 `text/uri-list` 或 `text/html` → 外部网页图片采集：URL 提取优先 `text/uri-list`，回退从 `text/html` 提取 `img src`；批量调 `POST /api/fetch/download` 建任务，进度走既有 `JobToasts`；
3. 否则 `items` 中存在 `kind=file`（位图或本地文件）→ 取出 `File` 走既有 `handleUpload`（FormData 上传）。

配套改动与边界：

- `POST /api/fetch/download` 的 `pageUrl` 放宽为可选，缺省用图片 URL 自身作来源记录（拖拽采集没有「来源页面」概念）。
- 下载链路已有图片 MIME 校验与失败原因输出，拖入非图片 URL 会以「格式不支持/下载失败」逐项提示，与网页抓取体验一致，无安全新增面。
- 拖入悬停反馈：现有文件拖拽的 `dragging` 遮罩复用，文案按分发结果显示「松开即入库」。
- 内部标记命名不可被网页伪造出语义冲突：外部页面不会写入 `application/x-designseek-*` 前缀类型，分发顺序先内后外。

*验证边界（诚实声明）*：跨标签页拖拽的 `dataTransfer` 内容无法用自动化工具模拟人手产生，Chrome 标准行为为拖拽 `<img>` 携带 `text/uri-list` + `text/html`，实现后在 drop 处理加临时日志，由用户真实拖拽实测（含反爬站失败提示场景）；走查覆盖 API 层（`pageUrl` 可选的批量下载直入库）。

## Risks / Trade-offs

- [拖拽命中区域过小、误落到错误分类] → 树节点 hover 高亮 drop target + 释放前显示目标名预览；节点整行可落。
- [HTML5 DnD 与现有卡片点击/多选交互冲突] → 拖源判定延迟到 `dragstart`（移动阈值后才置拖态）；点击行为不受影响；走查覆盖。
- [`?collection=` 参数被手改无效值] → 服务端按「范围不存在」返回空集并在页面显示「分类不存在」，提供回「全部」入口。
- [存量 `/collections/:id` 旧链接] → 保留路由重定向（D4），无 404。
- [树形 UI 状态（展开/折叠）丢失] → 展开状态存 localStorage，刷新保持。

## Migration Plan

1. 合入代码后执行 `npm run db:migrate`（`0002_collection_tree.sql`），存量收藏集变为顶层分类，顺序与名称不变。
2. 构建部署后旧链接自动重定向；无需手动数据修正。
3. 回滚：停服 → 恢复 `data/` 备份 → 回退代码版本。

## Open Questions

（无——范围语义、拖拽语义、删除规则均已在本文件定案；展示细节（缩进像素、动画）属实现层自由度。）
