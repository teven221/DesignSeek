# Proposal: add-web-repo-aggregate-search

## Why

日常找设计灵感需要在多个网站之间来回开标签页，同一个关键词要在每个站点重复输入一遍。把常去的网站按分类收进 DesignSeek 统一管理，一处输入关键词即可直达多个站点的搜索结果页，省掉重复操作。

## What Changes

- 新增「网页仓库」：自定义分类收录常用网站，每个站点登记名称、地址与可选的搜索 URL 模板（含 `{query}` 占位符）
- 每个站点支持上传与替换 icon 图片（缩放为 128×128 webp 存储），仓库与搜索结果卡片更直观
- 新增「聚合直达搜索」：输入关键词、选一个分类、勾选最多 5 个站点，生成对应数量的站点直达卡片（icon + 站名 + 拼好的搜索链接），点击在新标签页打开该站的搜索结果页
- 明确边界：后台**不代替用户抓取**站外搜索结果内容（实测主流设计站直连不可达或反爬拒绝，采用「直达聚合」形态）；无模板的站点可留在仓库中作为书签，但不可参与聚合搜索勾选
- 现有素材入库/检索/整理能力不受影响

## Capabilities

### New Capabilities

- `web-repo`：网页仓库管理（分类、站点、icon）与多站聚合直达搜索

### Modified Capabilities

（无——`library-ingest` / `library-search` / `library-organize` 的需求不变）

## Impact

- 数据库：新增 `web_categories`、`web_sites` 两张表（新增迁移文件）
- 存储：新增 `data/icons/` 目录存放站点 icon（内容哈希命名 + 引用计数，与现有 images/thumbs 同模式）
- API：新增 `/api/web-categories`、`/api/web-sites` 两组端点；`/api/files/[...path]` 静态服务扩展 icons 目录
- 前端：侧栏新增「网页搜索」入口；新增 `/explore` 页（上半聚合搜索、下半仓库管理），复用现有 Dialog/Input/Button 与语义 token
- 搜索链接拼接在浏览器端完成，无新增后端网络请求
