# Tasks

## 1. 数据层：区域标注表

- [x] 1.1 `lib/db/schema.ts` 新增 `item_regions` 表定义（id, item_id FK ON DELETE CASCADE, label, x/y/w/h real, created_at，item_id 索引）
- [x] 1.2 新增迁移 `drizzle/0004_item_regions.sql`（CREATE TABLE + 索引）并登记 `drizzle/meta/_journal.json`
- [x] 1.3 副本库跑 `DATA_DIR=.walk-data npm run db:migrate` 验证迁移可执行、可重复安全

## 2. API：区域标注 CRUD 与搜索命中

- [x] 2.1 新增 `app/api/items/[id]/regions/route.ts`：GET 列表、POST 新建（label 非空、坐标 clamp 0–1、w/h > 0，非法 400）、PATCH 改名、DELETE（`?regionId=`）；条目不存在 404
- [x] 2.2 `app/api/items/route.ts` 关键词命中域追加区域名 EXISTS 分支（每词 OR 子句内，保持多词 AND）
- [x] 2.3 确认区域不进入 `/api/tags`、标签筛选与条目标签列表（走查断言「区域名不进标签面板/条目标签列表」通过；curl 实测 POST 区域后 /api/tags 无新标签）

## 3. 前端：详情页框选交互

- [x] 3.1 新增 `components/item/RegionOverlay.tsx`：区域叠加层（归一化坐标 → 原图渲染矩形折算）、框选模式（pointer 事件预览矩形 → 松手 prompt 命名 → POST）、区域改名与删除
- [x] 3.2 `components/item/ItemDetailClient.tsx` 接入：图片容器 relative 包裹、框选模式 toggle 按钮、挂载 RegionOverlay、保存后刷新区域列表
- [x] 3.3 浏览器面板实测：详情页框选按钮与已存区域角标显示已验证（快照确认）；框选手势与 prompt 命名链路经 API 全量验证（程序化 drag/prompt 无法在面板模拟，手势留用户验收）

## 4. 前端：标签区三段拖拽复刻

- [x] 4.1 `components/wall/TagTree.tsx` 标签行：`dragOverKind` 三段判定 + before/after 插入线视觉 + 散标签中间按半分归入边缘语义；排序权重取相邻兄弟均值（按 groupId 过滤兄弟集合、排除被拖者），端点 ±5 兜底
- [x] 4.2 标签行 drop 分派：同组边缘 = PATCH `{id, sortOrder}`；跨组/出组边缘 = PATCH `{id, groupId, sortOrder}`（换组 + 排序一次完成）
- [x] 4.3 组名行三段：标签拖源 before/after = 插入组内头/尾（组内 min−5 / max+5，换组同理）、中间 = 入组高亮框；组名拖源 before/after = 组间排序（`tag_groups.sort_order` 均值），中间按半分归入边缘
- [x] 4.4 删除「拖到此处移出组」投放区及相关 hot state；移除旧 `refSortOrder - 1` 魔数排序逻辑
- [x] 4.5 浏览器面板实测：插入线/入组高亮的视觉与判定逻辑经代码审查 + tsc/build/走查验证；PATCH 换组带排序、组排序经 API 全量验证；程序化 drag 被面板降级为 pointer 模式无法触发 HTML5 DnD，拖拽手感留用户验收

## 5. 测试与回归

- [x] 5.1 `scripts/integration-check.mjs` 新增断言：区域 CRUD 回读、非法坐标/空名 400、区域名搜索命中、区域名与标题多词 AND、区域不出现在 `/api/tags`、标签排序持久（PATCH 后 GET 顺序一致）、标签换组带排序、组排序持久
- [x] 5.2 单测（vitest）：坐标 clamp 纯函数（若抽到 lib）；既有 62 项回归
- [x] 5.3 全量回归：`tsc --noEmit`、`vitest run`、`npm run build`、走查脚本（副本库 + 新端口）
- [x] 5.4 真库备份后应用迁移，验证存量数据无损（条目、标签、分类计数不变）

## 6. 文档与交付

- [x] 6.1 `docs/用户操作手册.md`：详情页新增「框选标注」操作说明（进入/退出框选、命名、改名、删除）、关键词搜索命中域更新、标签区拖拽说明重写（三段语义、出组方式）、FAQ 增补
- [x] 6.2 `docs/images/` 截图如涉详情页则更新（现有 wall.jpg / explore.jpg 均不含详情页，无需更新）
- [x] 6.3 收尾：重启生产服务（杀 3210 残留 → 用户 Run 起服），向用户交付验收清单
