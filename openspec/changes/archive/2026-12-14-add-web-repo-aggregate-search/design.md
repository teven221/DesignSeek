# Design: add-web-repo-aggregate-search

## 背景

用户想把常去的灵感网站按分类收进 DesignSeek，并在一处输入关键词后直达多个站点的搜索结果页。前期实测（2026-12-14，curl 直连）：dribbble 搜索页返回 HTTP 202 空体（反爬质询），behance / pinterest / godly.website 直连超时。因此本变更采用**直达聚合**形态：后台不抓取、不缓存站外搜索结果，只负责管理站点与拼接搜索链接；点击直达卡片后由用户浏览器（带真实指纹与网络环境）访问目标站。

## 目标

- 网页仓库：分类 + 站点（名称、地址、可选搜索模板）+ 站点 icon 上传/替换
- 聚合直达搜索：关键词 + 单分类 + 勾选 ≤5 站点 → ≤5 张直达卡片，新标签页打开
- 复用现有数据层、上传处理与 UI 组件模式，不改既有三个能力的任何行为

## 决策

### D1 数据模型：两张新表，外键置空实现「未分类」

```
web_categories: id, name (unique), created_at
web_sites:      id, category_id (FK → web_categories.id, ON DELETE SET NULL, 可空),
                name, url, search_template (可空), icon_path (可空), icon_hash (可空),
                created_at
```

- 「未分类」不是一行数据，而是 `category_id IS NULL` 的站点集合，前端分组展示。
- `search_template` 可空：无模板站点作为书签保留（spec：不可勾选聚合搜索）。
- `icon_hash` 单独存列：引用计数清理 icon 文件时按它统计，不必解析路径。
- 迁移文件 `drizzle/0001_web_repo.sql`，入口沿用 `npm run db:migrate`。
- 写语句一律 `db.run()`（better-sqlite3 的 `db.all` 不能执行写语句，前次踩坑）。

### D2 icon 处理：sharp 统一缩放 128×128 webp

- 输入：png/jpeg/webp/gif/avif/svg（与站点支持格式一致），上限 **5MB**（icon 无需 50MB）。
- `sharp(input).resize(128, 128, { fit: "cover" }).webp({ quality: 80 })` → `icons/{sha256}.webp`。
- svg 含透明背景时用 `flatten` 深色底会导致失真，不做 flatten，保留 alpha。
- 处理失败（如畸形文件）返回 400，不影响站点本体数据。

### D3 icon 引用计数：与 deleteItem 同模式

- 多站点可引用同一 `icon_hash` 文件（上传同一张图时内容哈希相同）。
- 替换/移除/删除站点后，`SELECT COUNT(*) FROM web_sites WHERE icon_hash = ?` 为 0 才删除 `icons/{hash}.webp`。

### D4 搜索链接拼接：纯浏览器端完成

- 拼接公式：`searchTemplate.replaceAll("{query}", encodeURIComponent(keyword))`。
- 模板校验在 API 层：POST/PATCH 时，模板**非空则必须含** `{query}`，否则 422；空值合法（书签站点）。
- 无后端转发、无服务端请求，零网络依赖，永不因目标站反爬失效。

### D5 API 形状（沿用现有 route 风格）

| 端点 | 方法 | 行为 |
| --- | --- | --- |
| `/api/web-categories` | GET / POST | 列表（含各分类站点数）；重名 409 |
| `/api/web-categories/[id]` | PATCH / DELETE | 重命名（重名 409）；删除（站点 SET NULL） |
| `/api/web-sites` | GET / POST | `?categoryId=` 过滤；创建（校验模板，分类可空） |
| `/api/web-sites/[id]` | PATCH / DELETE | 编辑（改名/地址/模板/换分类）；删除（icon 引用计数清理） |
| `/api/web-sites/[id]/icon` | POST / DELETE | 上传替换（multipart 单文件）/ 移除 |

### D6 前端：单页 `/explore`，上下两区

- 侧栏底部新增「网页搜索」链接（不动收藏集/标签两区布局）。
- `/explore` 上区「聚合直达搜索」：分类下拉 → 站点复选列表（无模板的禁用并注明，勾满 5 个后其余禁用）→ 关键词输入 → 卡片网格（≤5 张，icon + 站名 + 域名，`target="_blank"` `rel="noopener"`）；分类下无可勾选站点时显示提示。
- `/explore` 下区「网页仓库」：左侧分类列表（增删改），右侧站点卡片网格（icon 缺省用首字母占位）；添加/编辑走 Dialog（名称、地址、模板、分类、icon 上传/替换/移除）；删除有确认。
- 空仓库时下区显示添加引导（spec：空态引导）。
- 全部走语义 token 与现有 Dialog/Input/Button/Textarea，不引入裸色值（全局规则 D9 延续）。

### D7 静态服务零改动

`/api/files/[...path]` 对 DATA_DIR 下任意相对路径成立，`icons/{hash}.webp` 直接由现有路由流出（路径穿越防护已覆盖）；`lib/storage.ts` 仅需新增 `ICONS_DIR` 常量并纳入 `ensureDataDirs()`。

## 明确不做

- 不抓取站外搜索结果、不做站内结果缓存（实测不可行 + 维护成本高）
- 不做站点 favicon 自动抓取（手动上传已满足诉求，自动抓取受同样反爬限制）
- 不做批量导入书签 HTML
- 不改 library-ingest / library-search / library-organize 的任何需求
