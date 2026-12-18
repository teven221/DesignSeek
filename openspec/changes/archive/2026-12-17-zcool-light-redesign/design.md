# Design

## Context

D9 token 层本就是双主题（`:root` 浅色 #fafafa、`.dark` 深色 #0e0e0e），layout 恒挂 `dark`。用户给出站酷侧栏截图（白底、行式导航、分组竖线、HOT 胶囊）并要求套用其页面风格与动效，主题色保持洋红。

## Goals / Non-Goals

**Goals**
- 全站浅色站酷观感；侧栏结构对齐截图；全局轻快动效
- token 驱动改造（组件零裸色值原则不破）

**Non-Goals**
- 不做主题切换开关（先看效果，定稿后再议）
- 不改任何 API、数据、交互逻辑（只动样式与类名）

## Decisions

### D1 切浅色 = 摘 `.dark` + 校准浅色 token

layout 移除 `dark` class。浅色 accent 系校准：`--accent-soft` #fff6ff → #fdf1fd（可感知的洋红浅底）；`--accent-foreground` 保持深色文字（洋红底白字对比度 2.9:1 不达标）；新增 `--accent-ink`（白底上洋红文字用深一档 #d620d8，保证 4.5:1）供选中态文字/图标引用；`--radius` 4 → 6px。深色块保留不动（随时可切回）。

### D2 侧栏站酷结构（对齐截图）

- 三组行式导航：**素材库**（FolderOpen 图标，含 全部/未分类/分类树）、**标签**（Tags 图标，含标签组树 + 筛选区并入组内）、**服务**（Globe，网页搜索入口）
- 分组标题：22px 线性图标 + 15px 粗体，行高 44px
- 子项容器 `ml-[19px] border-l border-border pl-2.5`（竖线从标题图标中心垂下），子项行 32px 高、20px 图标 + 14px 文字、hover `bg-muted rounded-md`
- 选中态：文字/图标洋红（--accent-ink）+ 行底 accent-soft
- 计数徽标：全圆角胶囊（bg-muted），选中时 accent-soft/accent-ink
- 树操作按钮（+/铅笔/垃圾桶）保留悬停浮现逻辑不变

### D3 动效（globals.css keyframes + utility）

- `--pop-in`：opacity 0→1 + scale .96→1 + translateY(-4px)→0，160ms cubic-bezier(.2,.8,.3,1)；用于筛选面板/取色弹层/下拉
- 卡片：根 `transition-[transform,box-shadow] 200ms`，hover `-translate-y-0.5 shadow-lg`；图片容器 `overflow-hidden` 内 img `transition-transform 300ms`，hover `scale-[1.03]`
- 行/按钮/输入：统一 `transition-colors 150ms`（已有散落 transition 补齐）
- 详情面板打开 fade-in（120ms）——已就近有过渡则不加

### D4 顶栏/图墙浅色适配

token 驱动理论自动适配；逐组件目检浅色下的阴影/边框/半透明叠加（卡片信息浮层 bg-background/85、侧栏 border、滑块轨道），裸色值一律换 token。BrandMark 渐变引 token 不动。

## Risks / Trade-offs

- 浅色下洋红 #f845fa 做按钮底/选中底对比度不足的场景，用 --accent-ink 深洋红补位
- 个别组件可能残留深色假设（如 box-shadow 黑值），实施时逐个目检
- 摘 `.dark` 是全局视觉转向：一次到位，效果不满意可回滚一行（layout 加回 class）
