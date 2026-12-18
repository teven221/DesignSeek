# Tasks: add-web-repo-aggregate-search

## 1. 数据层

- [x] 1.1 `lib/db/schema.ts` 新增 `web_categories`、`web_sites` 两表（字段与外键按 design D1）；新增迁移文件 `drizzle/0001_web_repo.sql` 并通过 `npm run db:migrate` 在真实库验证
- [x] 1.2 `lib/storage.ts` 新增 `ICONS_DIR` 常量与 `iconFile(hash)` 路径函数，纳入 `ensureDataDirs()`
- [x] 1.3 `lib/webRepo.ts`（或就近模块）：模板校验函数（非空必含 `{query}`）、icon 引用计数清理函数（count 为 0 才删文件）

## 2. API

- [x] 2.1 `/api/web-categories`：GET（含各分类站点数）/ POST（重名 409）；`/api/web-categories/[id]`：PATCH 重命名 / DELETE（站点转未分类，返回 200）
- [x] 2.2 `/api/web-sites`：GET（`?categoryId=` 过滤，含未分类）/ POST（模板校验 422、分类不存在 404）；`/api/web-sites/[id]`：PATCH（改名/地址/模板/换分类）/ DELETE（icon 引用计数清理）
- [x] 2.3 `/api/web-sites/[id]/icon`：POST 上传替换（sharp 128×128 webp、5MB 上限、旧 icon 引用计数清理）/ DELETE 移除（恢复无 icon 态）
- [x] 2.4 单元测试：模板校验（合法/缺占位符/空值）、icon 缩放与哈希命名、引用计数清理（多站点共享同一 icon 时互不影响）

## 3. 前端

- [x] 3.1 `/explore` 页面骨架与侧栏「网页搜索」入口；空仓库引导文案与添加入口
- [x] 3.2 仓库管理区：分类增删改（重名错误提示）、站点卡片网格（icon/首字母占位）、添加与编辑 Dialog（名称、地址、模板、分类、icon 上传/替换/移除）、删除确认
- [x] 3.3 聚合直达搜索区：分类选择 → 站点复选（无模板禁用并注明、勾满 5 个后其余禁用并提示）→ 关键词输入 → 直达卡片（≤5 张，icon + 站名 + 域名，`encodeURIComponent` 拼链接，新标签页打开）；分类下无可勾选站点时提示

## 4. 验证与文档

- [x] 4.1 `scripts/integration-check.mjs` 扩展 web-repo 场景（分类 CRUD/重名、站点 CRUD/模板校验/换分类、icon 上传替换移除与文件清理、删除分类站点转未分类、删除站点清 icon），全部断言通过且结束清场
- [x] 4.2 `npm run build` 通过；`README.md` 与 `docs/用户操作手册.md` 补充网页仓库与聚合搜索用法
- [x] 4.3 `openspec validate "add-web-repo-aggregate-search" --strict` 通过
