# Design

## Context

全新项目，仓库当前只有 `openspec/` 规划目录，无任何代码。约束来自 proposal：私有化部署、个人专用（无账号体系）、一期无 AI 模型、单进程运行、数据不出本机。需求细节见三个 spec delta（library-ingest / library-search / library-organize）。

## Goals / Non-Goals

**Goals:**

- 两条命令完成部署（`npm install` 后 `npm start`），升级 = git pull 后重启进程
- 入库、检索全链路在单进程内完成，无外部服务依赖
- 数据模型为二期（AI 打标、语义检索）预留无损升级路径

**Non-Goals:**

- 不做认证与多用户（部署文档注明仅限内网使用）
- 不做对象存储、数据库服务、消息队列等外部组件
- 不为抓取执行 JavaScript（不内嵌无头浏览器）
- 不预设百万级图片规模，按个人库（万级以内）设计

## Decisions

### D1：Next.js 全栈单仓（React + Server Actions）

前后端一体框架，API 与页面同仓同进程。

- 备选：FastAPI/Vue 前后端分离——两套技术栈、两份构建产物，个人维护成本高，否决；SvelteKit 更轻但生态与组件库选择少，否决。
- 假设：用户无既定栈偏好，若评审时提出偏好按其调整，不影响其余决策。

### D2：SQLite + Drizzle ORM

SQLite 零运维、单文件备份，个人专用场景无并发压力；Drizzle 提供类型安全与声明式迁移。

- 备选：Postgres——需独立服务进程与账号配置，对单人库属于过度设计；裸 better-sqlite3 写 SQL——可行但失去类型与迁移工具，否决。
- 表结构：`items`（条目与元数据，含主色 oklch 三分量列）、`tags`、`item_tags`、`collections`、`collection_items`（含排序权重列）、`ingest_jobs`（抓取/上传任务状态）。`items` 预留 `embedding BLOB NULL` 列，二期启用时零迁移成本。

### D3：sharp 负责缩略图、尺寸与主色

sharp（libvips）覆盖全部支持格式的解码，缩略图统一转 webp（宽 400px）；主色用 `stats().dominant` 取得后换算 oklch 三分量入库。

- 备选：jimp（纯 JS，慢且 avif 支持差）、独立色彩库（多一次解码），均否决。
- SVG 特例：栅格化后提主色；栅格化失败则主色留空，与 spec 一致。

### D4：主色筛选 = SQL 粗筛 + 应用层精筛

oklch 感知距离无法用 SQL 直接表达。方案：主色入库时拆为 oklch_l / oklch_c / oklch_h 三列，筛选时先按色相范围与亮度范围 SQL 粗筛，再在应用层按 oklch 欧氏距离与阈值精筛。

- 备选：全量主色载入内存过滤——万级条目也可行，但随库增长劣化；预计算颜色分桶表——查询实现复杂，收益不足。均否决。

### D5：关键词搜索用 LIKE 子串匹配

命中字段（标题/描述/标签/来源域名）做多条件 LIKE，中文按子串匹配符合直觉，无分词歧义。

- 备选：SQLite FTS5——中文需额外 tokenizer，收益在万级规模下不成立，二期量级上来再引入，否决。

### D6：URL 抓取 = 静态解析（fetch + cheerio），进程内任务队列

服务端拉取 HTML，cheerio 提取 og:title/description 与图片候选（og:image、img/srcset 取最大者），相对地址补全后下载；下载带 Referer 头以绕过基础防盗链。抓取与缩略图生成走进程内小并发队列，状态写入 `ingest_jobs`。

- 备选：Playwright 无头浏览器——可抓 SPA，但依赖体积与内存成本陡增，一期否决；用户遇 JS 渲染页面时走"手动下载后上传"路径兜底。
- 下载失败（反爬、过期链接）在任务上标明原因，不入残缺条目，与 spec 一致。

### D7：存储布局与本地进程运行

```
data/
  db.sqlite
  images/{yyyy}/{mm}/{contenthash}.{ext}     # 原图，内容哈希命名支撑去重
  thumbs/{contenthash}.webp                  # 缩略图
```

本地进程运行：Node.js ≥ 22，`npm install` → `npm run build` → `npm start`，端口 3000。数据目录默认 `./data`（环境变量 `DATA_DIR` 可指向其他位置），备份 = 复制 data 目录。长期常驻为可选项：pm2、systemd 或 macOS launchd，README 提供参考配置。

### D8：内容哈希去重

入库前计算 SHA-256，命中已有条目则按 spec 提示并默认跳过；URL 抓取与本地上传共用该逻辑。

### D9：前端样式架构——语义 token 主题层，初始主题蒸馏自 save.design

页面代码只引用语义 token（颜色、圆角、阴影、动效时长均为 CSS 变量），禁止裸色值；样式引擎用 Tailwind CSS v4，组件库用 shadcn/ui（组件源码复制进仓库，可自由修改）。美化页面的升级路径 = 改 token 文件与组件源码，页面零改动。

初始主题取自 save.design 生产 CSS 的实际参数（只蒸馏设计参数，不复制其代码与资源文件）：

- 中性 12 级灰阶：#fafafa / #f4f4f4 / #e4e4e4 / #d4d4d4 / #a3a3a3 / #747474 / #262626 / #1e1e1e / #181818 / #131313 / #0e0e0e / #090909
- 深色为默认主题（class 切换浅色）：底色 #0e0e0e，卡片层 #181818，更浅层 #1e1e1e；文字主级 #e4e4e4、次级 #a3a3a3、禁用 #747474
- 品牌色：单一洋红 #f845fa，仅做点缀（选中态、强调标签、logo 类元素），hover 浅档 #fba2fc，浅色模式品牌深档 #1a1319
- 字体：Geist（正文与标题，OFL 开源许可，经 npm 包接入），Geist Mono（等宽与元数据）；标题走细字重大字号；像素字点缀用开源替代或一期省略
- 形状与质感：锐利小圆角（基础 2–4px，个别卡片直角）、纸片感轻阴影、深色下大面积柔和投影
- 动效：时长分 hover / transition / travel / reveal 四档，弹性缓动 cubic-bezier(0.34, 1.56, 0.64, 1)

- 备选：Ant Design/MUI——组件全但视觉强绑定，后期美化等于与组件库默认风格对抗，否决；styled-components——运行时开销大且与 React 服务端组件兼容差，否决；纯手写 CSS——自由但交互组件从零造、样式散落难收敛，否决。

## Risks / Trade-offs

- [sharp 的 avif 解码依赖平台预编译产物] → 依赖安装后以真实 avif 样张跑冒烟脚本；若目标平台预编译产物缺 avif 支持，改用带 heif 支持的 sharp 构建
- [静态抓取抓不到 JS 渲染页面的图] → 已在 D6 声明为产品边界，详情页提供来源链接，手动上传兜底
- [无认证暴露风险] → 部署文档明确"仅内网/本机使用，勿暴露公网"；二期可加环境变量级访问令牌，不改数据模型
- [SQLite 单写者] → 个人使用无并发写压力，入库队列天然串行化写操作
- [LIKE 无索引，库增大后搜索变慢] → 个人库万级以内无感知；二期引入 FTS5 的迁移路径已在 D5 说明
- [URL 图片下载受防盗链/热链保护] → 带 Referer 与浏览器 UA 重试一次，仍失败则该项任务失败并展示原因

## Migration Plan

全新部署，无存量迁移。部署步骤：安装 Node.js ≥ 22 → `npm install` → `npm run build` → `npm start`，数据落在本机 data 目录。回滚 = 停进程，数据不受影响。二期升级（embedding 列启用、FTS5）均通过 Drizzle 迁移增量完成，不改动一期数据。

## Open Questions

- 部署机是否需要长期开机常驻——只影响是否在 README 附 pm2/systemd/launchd 指引，不改变设计。
