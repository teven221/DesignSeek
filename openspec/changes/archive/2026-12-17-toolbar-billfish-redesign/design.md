# Design

## Context

现状：顶栏单行（`WallShell.tsx` line 696-744，`h-14` fixed）：搜索框 + 12 色块色板（`ColorPicker`）+ 计数 + 上传/网页抓取。图墙为 CSS 多列瀑布流（`columns-2 sm:3 lg:4 xl:5` 固定断点，line 863）。面包屑与筛选摘要在 main 区内（line 782-834）。`/api/items` 已支持 `q / tags / family / color / collection / tag / page`。无 radix 依赖，Popover 需手写。分类树数据在 `collections`（`CollectionRow` 含 `parentId / sortOrder`），树序导航可直接在前端构建。

## Goals / Non-Goals

**Goals**
- 顶栏三行结构复刻参考图：①`< >` 树序导航 + 面包屑 + 居中搜索 + 缩放滑块 + 上传/抓取入口；②筛选下拉条；③素材计数 + 清除筛选
- 新增 5 个筛选维度（导入时间/类型/形状/尺寸/文件大小），与现有条件交集
- 图墙列数滑块化（2~10），localStorage 持久化

**Non-Goals**
- 不做视图切换（列表/网格按钮）——用户明确不要
- 不做评分筛选——本站无评分功能
- 不改左侧栏结构、不改排序规则、颜色筛选判定逻辑不动（仅改为弹出式入口）

## Decisions

### D1 顶栏结构（`WallShell.tsx`）

`header` 由 `h-14` 单行改为自适应高度三行容器（fixed 保留，`left-64` 不变；`main` 的 `pt-14` 相应调整为 `pt-[auto]` 方案——用固定三行高度估算 `pt-32`，三行均紧凑（行高约 40/36/28px），总高约 7rem）：

- 第一行：`ChevronLeft/ChevronRight` 导航按钮 + 面包屑（scopePath + 分类图标，标签范围保留 `@` 前缀与说明）+ 居中搜索框（现有，`max-w-md mx-auto`）+ 右侧滑块（`input range` 2~10，styled）+ 上传 + 网页抓取
- 第二行：`FilterBar`（新组件，见 D3）
- 第三行：`素材（N）`（无筛选 N=总数、有筛选 N=结果数）+ 有筛选时「清除筛选」链接；范围说明（标签组并集/未分类提示）并入此行右侧

原 main 区面包屑与筛选摘要 JSX 删除（功能并入顶栏）。

### D2 树序导航（`< >`）

深度优先展开分类树为顺序数组（同级按 `sortOrder`），`<` 上一个 / `>` 下一个：

- 当前在分类：数组内前后移动；越界禁用对应按钮
- 当前在「全部」：`>` 进第一个顶层分类，`<` 禁用
- 「未分类」与标签范围（标签/标签组）：两按钮均禁用（title 提示）
- 实现：`useMemo` 由 `collections` 构建 `treeOrder: number[]` + `Map<id, index>`

### D3 筛选下拉条（新组件 `components/wall/FilterBar.tsx`）

手写轻量 `FilterDropdown`：触发按钮（图标/文字 + `ChevronDown`，选中态 accent 高亮并显示已选数）+ 绝对定位面板（`absolute top-full mt-1 rounded-sm border bg-card shadow-lg p-2`）+ 文档级 pointerdown 关闭 + Escape 关闭；单实例展开（state 提升）。

7 个下拉：

| 下拉 | 形态 | 选项 |
| --- | --- | --- |
| 颜色 | 单选 | 弹出面板内复用 `ColorPicker`（12 大类 + 全部 + 自定义取色），触发钮显示当前色点 |
| 导入时间 | 单选 | 全部 / 今天 / 近 7 天 / 近 30 天 / 近一年 |
| 类型 | 多选 | png / jpeg / webp / gif / avif / svg |
| 形状 | 多选 | 横图 / 竖图 / 方图 / 全景 |
| 尺寸 | 多选 | 小(≤500px) / 中(500~1500) / 大(1500~4000) / 超大(>4000) |
| 文件大小 | 多选 | 小(≤100KB) / 中(100KB~1MB) / 大(>1MB) |
| 标签 | 多选 | 全部标签 chips（现 `activeTags` 迁入，AND 语义不变） |

面板内多选项为 checkbox 行；面板底部「清空本维度」次操作。所有下拉受控 state 提升到 `WallShell`（`datePreset / formats / shapes / sizes / fileSizes`），`load()` 拼参数。

### D4 API 新参数（`/api/items`）

| 参数 | 取值 | SQL（SQLite） |
| --- | --- | --- |
| `date` | `today/7d/30d/year` 单值 | `i.created_at >= datetime('now', '-N day(s)')`（today=`'-0 day'` 起点 + `>= date('now','start of day')`） |
| `format` | 逗号多值 | `i.mime IN ('image/png',…)`（jpg 规范化为 `image/jpeg`） |
| `shape` | 逗号多值 | landscape: `w>h AND w<3h AND h<3w`；portrait: `h>w AND w<3h AND h<3w`；square: `w BETWEEN 0.95*h AND 1.05*h`；panorama: `w>=3h OR h>=3w`；均要求 `w/h NOT NULL` |
| `size` | 逗号多值 | `MAX(w,h)`：small `<=500`；medium `>500 AND <=1500`；large `>1500 AND <=4000`；huge `>4000` |
| `filesize` | 逗号多值 | `i.file_size`：small `<=102400`；medium `>102400 AND <=1048576`；large `>1048576` |

无效值忽略；维度内多值 OR（`OR` 连接各自条件组）。实现放 `lib/filters.ts`（纯函数生成 SQL 片段 + 档位常量表），便于单测。

### D5 滑块调列数

`cols` state（默认 5），`localStorage['wall-cols']` 持久化（懒初始化 + `useEffect` 写回）；图墙容器改 `style={{ columnCount: cols }} className="gap-3"`（响应式断点类移除）；滑块 `input[type=range] min=2 max=10 step=1`，accent 着色，`title` 提示。

## Risks / Trade-offs

- 三行顶栏总高约 7rem，压缩图墙纵向空间：行高紧凑化（第二行下拉钮 `py-1`）；接受
- `square` 用 0.95~1.05 比例带判定，极接近方的横竖图会被归方：与用户感知一致性优先，接受
- 手写 Popover 无动画：功能优先，接受
- `date=today` 用 SQLite `datetime('now')` 为 UTC 与本地时差 ±8h：档位语义为粗粒度，接受；后续需要再改本地时区
