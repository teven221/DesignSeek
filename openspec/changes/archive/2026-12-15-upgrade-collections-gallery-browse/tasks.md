# Tasks

## 1. 数据与迁移

- [x] 1.1 新增迁移 `drizzle/0002_collection_tree.sql`：`collections` 加 `parent_id`（自引用，NULL = 顶层）与 `sort_order`；存量行初始化为顶层并按名称顺序写 sort_order（×10）；跑 `npm run db:migrate` 验证存量库无损升级
- [x] 1.2 更新 `lib/db/schema.ts`：`collections` 增加 `parentId`、`sortOrder` 字段与自引用声明

## 2. API 扩展

- [x] 2.1 `GET /api/collections`：返回平铺数组，含 `parentId`、`sortOrder`、`itemCount`（直接计数）与 `descendantCount`（子树计数，服务层累加）；`POST` 支持 `parentId`（校验父存在）
- [x] 2.2 `PATCH /api/collections/[id]`：支持换父（服务端环校验：目标不得为自身或后代）、同级 sort_order 更新
- [x] 2.3 `DELETE /api/collections/[id]`：事务内子分类提升一级后删除，`collection_items` 级联清理，条目不动
- [x] 2.4 `/api/items`：`collection=none` 解释为未分类（NOT EXISTS）；`collection=<无效 id>` 返回空集
- [x] 2.5 单测：环校验、子分类提升、未分类查询语义（`lib/` 层新增用例）

## 3. 前端：范围浏览

- [x] 3.1 `WallShell` 范围状态：读 `useSearchParams` 的 `collection`（id 或 none），传入 `/api/items` 请求；顶部显示当前范围名与「全部 / 未分类 / 分类」面包屑
- [x] 3.2 `Sidebar` 重写为分类树：平铺数据组树、展开/折叠（localStorage 持久化）、节点计数显示、悬停操作按钮（新建子分类 / 重命名 / 删除）
- [x] 3.3 范围切换改为 `router.push(?collection=...)`，浏览器可回退；「全部」「未分类」为常驻节点
- [x] 3.4 `/collections/[id]` 路由改为服务端 `redirect(/?collection=<id>)`；`CollectionViewClient` 退役，其集内拖拽排序逻辑并入图墙分类范围
- [x] 3.5 分类范围内条目顺序按 `sort_order` 展示；无筛选时可拖拽排序（沿用既有 PATCH 端点）；有筛选时按相关度排序且禁用拖拽排序
- [x] 3.6 范围内关键词 / 标签 / 主色筛选联动（复用现有条件组合）；「分类不存在」空态提供回「全部」入口
- [x] 3.7 `ItemCard` 悬停元数据增加入库时间行（格式 `YYYY-MM-DD HH:mm`，数据已有 `createdAt` 无需改 API）

## 4. 前端：拖拽归类与层级调整

- [x] 4.1 卡片拖源：单卡与多选整体可拖（dragstart 阈值判定，不影响点击与多选）；释放到侧栏分类节点 = 批量加入（复用既有批量端点），计数即时刷新
- [x] 4.2 侧栏 drop target：节点整行可落、hover 高亮、释放前显示目标名；「未分类」视图拖入后条目消失
- [x] 4.3 分类节点拖拽换父与同级排序：祖先校验（前端 + 服务端双份）、拖到根区域回顶层
- [x] 4.4 「加入收藏集」对话框改「加入分类」：支持勾选树中任意分类，多归属语义与提示不变

## 5. 验证与文档

- [x] 5.1 `scripts/integration-check.mjs` 增补：树形 CRUD、换父环校验拒绝、删除提升、未分类进出、无效 collection 空集、计数一致性；存量场景（原收藏集用例）全部改写为分类语义且保持通过
- [x] 5.2 全量回归：`npx tsc --noEmit`、`npm test`、走查 77+ 新增断言全绿、`npm run build` 通过
- [x] 5.3 浏览器面板实测：范围切换不跳页、回退可用、拖拽加入/换父、集内排序、未分类进出
- [x] 5.4 `docs/用户操作手册.md`：第三章「浏览图墙」与第六章「整理素材」重写为分类浏览模型（含拖拽归类、未分类、树操作、旧链接重定向说明）；FAQ 增补树形与拖拽常见问题

## 6. 网页图片拖拽采集

- [x] 6.1 `POST /api/fetch/download`：`pageUrl` 放宽可选（缺省用图片 URL 自身作来源），补单测
- [x] 6.2 `WallShell` drop 分发：`dragover` 按 `dataTransfer.types` 分流（内部标记 `application/x-desginseek-items` → 归类/排序；`text/uri-list`/`text/html` → 采集；`kind=file` → 上传），悬停遮罩文案「松开即入库」
- [x] 6.3 URL 采集执行：`text/uri-list` 优先提取、`text/html` 提取 `img src` 回退，批量调 download 端点，进度与失败提示走既有 `JobToasts`（与网页抓取一致）
- [x] 6.4 位图/文件拖入走既有 `handleUpload`，重复提示「仍要保存」一致
- [x] 6.5 走查增补：`pageUrl` 可选的批量下载直入库、拖入多 URL 单项失败不影响其余；drop 处理加临时日志，由用户在 Chrome 真实跨标签拖拽实测（含反爬站失败提示）后移除日志
- [x] 6.6 用户在 Chrome 真实跨标签页拖图实测（其他网页图片拖进图墙入库、反爬站失败提示），确认后移除 drop 处理的临时 `console.debug` 日志
