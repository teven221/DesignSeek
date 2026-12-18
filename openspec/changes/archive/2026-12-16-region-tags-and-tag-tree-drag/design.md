# Design

## Context

- 项目为 Next.js 15 + SQLite（better-sqlite3 + drizzle）单仓全栈，手写 SQL 迁移文件（`drizzle/0000`–`0003` + `meta/_journal.json`），`npm run db:migrate` 按 journal 顺序应用，`DATA_DIR` 可覆盖数据目录。
- 既有模式可直接复用：
  - 三段拖拽已在与分类树（`components/wall/CollectionTree.tsx`）中实现：`dragOverKind` 按落点竖直三等分判定 before/in/after，before/after 显示 `bg-accent` 插入线、in 显示行高亮框，drop 走 `onMoveCollection`；排序权重用相邻兄弟均值（`sort_order` 为 real 浮点，可无限细分）。
  - 标签区（`components/wall/TagTree.tsx`）已有拖拽骨架：HTML5 DnD、`dropCollectionRef` 式 ref 双通道传 dragId、组名 drop 入组、`sortBefore`（`PATCH /api/tags` body `{id, sortOrder}`、`refSortOrder - 1` 魔数）。
  - API 已具备：`PATCH /api/tags` 支持 `groupId` + `sortOrder`，`PATCH /api/tag-groups/[id]` 支持 `sortOrder`；标签/组排序无新增 API 需求。
  - 关键词搜索在 `app/api/items/route.ts` L60–68，命中域为标题/描述/来源/标签（多词 AND，每词一条 OR 子句 EXISTS/LIKE）。
  - 详情页 `components/item/ItemDetailClient.tsx` 图片为 `<img>` 直出（`max-h-[72vh] object-contain`），重命名等交互已用 `window.prompt`，无弹层组件依赖。
- 全程浏览器验收依赖 OpenChamber 面板：程序化 drag 落点固定在元素中心，只能触发「中间」段；「边缘」段（插入线）靠代码审查 + 用户人工验收——与分类树重做时相同。

## Goals / Non-Goals

**Goals:**

- 区域标注：建表 + CRUD API + 详情页框选/叠加/改名/删除 + 搜索命中，全程独立于标签体系。
- 标签区拖拽与分类树交互模型完全一致（三段语义 + 插入线/高亮框视觉 + 均值排序）。
- 删除标签区的小投放区（「拖到此处移出组」），出组靠拖到顶层序列或其它组。
- 走查断言覆盖：区域 CRUD、区域搜索命中、区域不进 tags、标签/组排序持久化。
- 存量数据零影响（新增表，不改既有表）。

**Non-Goals:**

- 不做区域的多边形/任意形状（只矩形）、不做区域内颜色提取。
- 不在图墙卡片上显示区域角标（卡片保持现状）。
- 不做区域级筛选（区域不进标签筛选体系）。
- 不做图片内文字识别等自动标注。
- 子树浏览下的卡片手动拖拽排序语义维持现状（只影响直接归属行），本次不动。

## Decisions

- **D1 区域坐标用归一化 real（0–1），相对原图**：换设备/窗口尺寸不失效；写入时 clamp 到 [0,1] 并要求 w/h > 0（服务端与前端双份校验）；显示时乘以原图渲染尺寸。备选「像素坐标」被否——缩放后错位。
- **D2 区域独立成表 `item_regions`，不塞进 tags**：语义不同（图上位置 vs 全局标签），且用户明确要求不污染标签面板；表结构 `id, item_id FK ON DELETE CASCADE, label text NOT NULL, x/y/w/h real NOT NULL, created_at`，条目删除时区域级联消失（与 collection_items 一致）。
- **D3 API 走轻量单条目子资源**：`/api/items/[id]/regions` GET（列表）/ POST（单条新建）/ PATCH（改名）/ DELETE（`?regionId=`），风格对齐 `collections/[id]/items`；不做批量接口（个人库规模，一次框选一条）。
- **D4 框选交互复用既有模式**：详情页图片容器加 `relative` 包裹层 + 框选 toggle 按钮；框选模式下 mousedown→mousemove 画半透明预览矩形→mouseup 用 `window.prompt` 命名（与重命名一致，无需新弹层）；叠加层渲染为绝对定位小方块（边框 + 左上角名称），非框选模式 hover 显示删除按钮；组件独立成 `components/item/RegionOverlay.tsx`，ItemDetailClient 只做接入。
- **D5 搜索命中走 EXISTS 分支**：关键词循环里每个词的 OR 子句追加 `OR EXISTS (SELECT 1 FROM item_regions ir WHERE ir.item_id = i.id AND ir.label LIKE ${like})`——与标签命中同构，多词 AND 语义天然成立。
- **D6 标签三段拖拽照搬 CollectionTree 模式**：
  - 标签行 `dragOverKind`：before/after = 插入线 + 兄弟均值排序（兄弟集合按 `groupId` 过滤，排除被拖者自身）；**散标签行中间按半分归入 before/after**（标签不可嵌套，无 in 语义，用户拖到中间也能得到明确的排序反馈）；组内标签与顶层散标签同一套逻辑，跨组拖到边缘 = 换组 + 排序（PATCH 同时带 `groupId` 与 `sortOrder`）。
  - 组名行三段：before/after = 组间排序插入线（`tag_groups.sort_order` 均值，PATCH `/api/tag-groups/[id]`）；in（中间）= 标签入组（高亮框）；组名拖组名时中间段按半分归入边缘（组不可嵌套）。组名行的 before/after 对**标签拖源**意味着插入组内头/尾（组内最小 sort − 5 / 最大 sort + 5，换组同理）。
  - 删除「拖到此处移出组」投放区及其 hot state；出组路径 = 拖到顶层散标签边缘（出组并排序）或其它组（换组）。
- **D7 排序权重仍用均值 + 端点 ±5 兜底**：与分类树一致；`sort_order` 是 real，均值不撞值。
- **D8 走查断言新增 8 项左右**：区域 CRUD 回读、clamp 拒绝、区域名搜索命中与 AND 组合、区域不出现在 `/api/tags`、标签排序持久（PATCH 回读顺序）、标签换组带排序、组排序持久。区域部分断言走 API（拖选交互无法在走查中模拟，UI 侧浏览器验收）。

## Risks / Trade-offs

- **框选的 mouse 坐标与原图渲染区域的对齐**：`object-contain` 会在容器内留白，落点必须按图片实际渲染矩形（`img.getBoundingClientRect()`）折算归一化坐标，不能按容器矩形算——预览矩形与保存坐标统一用同一折算函数，风险可控。
- **`window.prompt` 命名在自动化测试中不可输入**：与既有重命名一致，走查走 API，浏览器面板用空值 accept 验证 UI 分支，正常输入由用户验收。
- **组名行三段语义对两类拖源（标签/组）含义不同**：实现上按 `dragId` 类型分派，视觉一致（都是插入线/高亮框），用户学习成本一次。
- **删除投放区后「出组」没有显式提示**：靠组内标签拖到顶层序列的插入线反馈；手册同步说明。
- **迁移文件手写 journal 条目**：照 `0003` 的 meta 格式抄，先在副本库跑 `db:migrate` 验证再动真库。
