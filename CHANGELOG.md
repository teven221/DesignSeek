# 更新日志

所有显著变更记录在本文件。版本号自 v1.0.0（MVP）起补记，格式参照语义化版本。

## v1.9.9 (2026-12-23)

- Drag-in image download reliability: optional outbound proxy via HTTP(S)_PROXY (undici ProxyAgent, applied at startup); download retry now varies the Referer (page/site-root first, then none) instead of repeating the identical request; failures surface readable Chinese causes (timeout, DNS/network unreachable, hotlink 403, expired 404)

## v1.9.8 (2026-12-23)

- Detail view cleanup: removed the tree-order prev/next buttons, the item-count row and the in-panel "back to list" button; returning now goes through the breadcrumb or the sidebar collection tree (any scope change exits the detail view; Esc still closes)

## v1.9.7 (2026-12-18)

- Renamed the project to **DesignSeek** (typo fix) across code, branding, docs, storage keys and the GitHub repo

## v1.9.6 (2026-12-18)

- Repository cleanup: all code comments translated to concise English and redundant/changelog-style comments removed across 76 files (~700 lines); README rewritten (project structure & features, no duplicated copy); openspec skills removed from the repo

## v1.9.5 (2026-12-17)

- 滚动隔离与自适应（\`scroll-isolation-adaptive\`）：改为 App 式布局——页面本体不再滚动，图墙列表是唯一滚动区，鼠标在侧栏/顶栏/工具条上滚轮不再带动页面；筛选工具条固定不滚；详情面板改为填满滚动区，滚动位置记忆迁移到图墙容器；窗口宽度 <1280px 时侧栏自动收起、拉宽自动恢复（手动选择在宽窗口下优先保留）；全交互流程自检通过（滚动穿透/详情恢复/自适应收起/下拉面板/explore 页）

## v1.9.4 (2026-12-17)

- 站酷交互对齐（\`zcool-sidebar-collapse\`，对照 zcool.com.cn 实测）：侧栏可收起成纯 icon 列（header logo 右侧新增收起/展开按钮，收起态保留点击浏览，管理操作仅展开态；状态记忆 + 内容区宽度联动过渡）；筛选工具条 sticky 固定在 header 下方，滚动时只有图墙滚动；筛选触发钮新增下拉箭头（展开时旋转 180°）

## v1.9.3 (2026-12-17)

- 站酷 layout 布局适配（\`zcool-header-layout\`）：顶栏重构为站酷式单行通栏 header（logo + 居中搜索 + 上传/网页抓取/主题切换）；品牌 logo 从侧栏上移入 header，侧栏改为从 header 下方开始；分类导航、筛选条、列数滑块、计数行下沉为内容区工具条（随内容滚动，站酷同行为）；内容区与视口顶部间距明显加大（修复贴顶问题）

## v1.9.2 (2026-12-17)

- 顶栏 UI 微调（\`ui-refinements-1\`）：上传按钮加深底色并修复 hover 态（secondary variant 原 hover 色与底色同值）；图墙顶部间距加大；新增深/浅主题切换按钮（筛选栏最右，localStorage 记忆 + 防闪烁脚本）；筛选触发钮与下拉选项字号 text-xs → text-sm、选项行距拉高；窄视口下触发钮文字防折行

## v1.9.1 (2026-12-17)

- 顶栏站酷化打磨（`zcool-toolbar-polish`）：移除顶栏全部三条分割线；搜索框胶囊化（浅灰底无边框、聚焦白底 + 洋红细环）；筛选下拉触发钮改文字型（去描边，hover 浅底）；下拉面板去边框改轻投影；上传按钮去描边改浅灰底；图墙卡片去边框改轻投影托底

## v1.9.0 (2026-12-17)

- 站酷（ZCOOL）风格视觉改版（`zcool-light-redesign`）：
  - 全站切白底浅色主题（token 层双主题设计，摘除 `.dark` 即切换；深色 token 保留可随时切回）
  - 左侧栏站酷式分组行导航：素材库 / 标签 / 服务 三组（大图标 + 粗体标题），子项挂竖线缩进；「新建分类 / 新建标签组」改为列表虚行入口
  - 计数徽标胶囊化；选中态洋红浅底 + 深洋红文字（新增 --accent-ink token 保证白底对比度）
  - 交互动效：图墙卡片悬停浮起 + 图片微缩放、筛选面板 / 弹层 pop-in 进入、行与按钮 150ms 过渡
  - 主题色保持品牌洋红 #f845fa；圆角基准 4px → 6px

## v1.8.0 (2026-12-17)

- 「文件大小」筛选改为四档互斥区间多选：≤1MB / 1~10MB / 10~50MB / >50MB，边界约定「大于下界且不超过上界」，每文件恰落一档；下拉名从「大小」更名「文件大小」与像素尺寸区分（`filesize-band-filter`）

## v1.7.0 (2026-12-17)

- 筛选维度按实际需要精简重定义（`filter-dims-v2`）：
  - 导入时间改为 今日 / 本周 / 本月 三档（本周一零点起 / 本月 1 号零点起，服务端本机时区现算）
  - 文件大小改为阈值单选 >1MB / >10MB / >50MB（后又被 v1.8.0 的区间制取代）
  - 移除形状、像素尺寸、标签三个下拉（标签筛选仍走左侧栏）
- 根因修复窄窗口下筛选下拉点不开：移除筛选条容器 `overflow-x-auto`（横向溢出时成为滚动容器裁剪向下弹出的面板）

## v1.6.0 (2026-12-17)

- 顶栏 Billfish 式三行改版（`toolbar-billfish-redesign`）：
  - 第一行：`<` `>` 分类树序导航（深度优先遍历，母集与叶子集间跳转）+ 面包屑 + 居中搜索 + 缩略图列数滑块（2~10 列，localStorage 持久化）+ 上传/网页抓取
  - 第二行：筛选下拉条（颜色 / 导入时间 / 类型 / 形状 / 尺寸 / 文件大小 / 标签）
  - 第三行：结果计数 + 清除筛选
- 新增筛选参数：date 档位、format 多选、shape 多选、size 档位多选、filesize 多选（维度内并集、维度间交集、无效值忽略）

## v1.5.0 (2026-12-17)

- 主色筛选改为颜色系筛选（`color-family-filter`）：12 大类色板（红橙黄绿青蓝紫粉棕灰黑白），按感知色距归系，同系深浅全命中；黑/白/灰无色相也可正常筛出；自定义取色保留

## v1.4.0 (2026-12-16)

- 图片区域标注（`region-tags-and-tag-tree-drag`）：图片上框选局部命名（如「人物」），参与全局关键词搜索命中，不进入标签体系
- 标签树拖拽整理

## v1.3.0 (2026-12-15)

- 收藏集升级为图库浏览（`upgrade-collections-gallery-browse`）：左侧范围树 + 右侧网格单页切换、收藏集多级分层、拖拽归类、「未分类」视图、收藏集内继续筛选

## v1.2.0 (2026-12-15)

- 标签体系增强（`sync-tags-and-collection-icons`）：标签颜色标记、批量加/删标签、打标自动补全（防同名重复）、收藏集图标

## v1.1.0 (2026-12-14)

- 网页仓库与聚合直达搜索（`add-web-repo-aggregate-search`）：常去网站按分类收录，一处输入关键词直达多站点搜索结果页

## v1.0.0 (2026-12-14)

- MVP 全栈交付（`add-designseek-mvp`）：
  - 入库：拖拽 / 文件选择 / 剪贴板粘贴 / URL 抓取；png/jpeg/webp/gif/avif/svg，单文件 50MB；SHA-256 去重；入库队列状态可见
  - 图墙：瀑布流 + 滚动分页；关键词（标题/备注/标签/来源域名）+ 标签多选 AND + 主色筛选，组合取交集并实时计数
  - 整理：收藏集增删改、条目多归属、集内拖拽排序、批量操作、全局标签重命名合并
  - 主题：语义 token + Tailwind v4，深色默认、洋红点缀、Geist 字体
  - 部署：Node 22 本机直跑，launchd 托管（端口 3210）
