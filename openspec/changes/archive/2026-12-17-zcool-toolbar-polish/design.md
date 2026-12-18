# Design

## Context

v1.9.0 已完成浅色站酷化与侧栏重构（定稿）。顶栏仍是「边框 + 描边按钮 + 描边面板」的旧语言，与站酷的「无边框 + 浅底 + 投影」不符，且顶栏区域分割线多（3 条）。

## Goals / Non-Goals

**Goals**
- 顶栏零分割线；搜索框胶囊化；筛选触发钮文字化；面板投影化；卡片去描边
- token 驱动，无裸色值

**Non-Goals**
- 不动侧栏（定稿）、不动任何逻辑与 API
- 不做主题切换等新功能

## Decisions

### D1 分割线策略

header 三条线全去：顶栏与图墙同底色（--background），靠 44px 行高、字重与灰阶区分层级；下拉面板边界靠 shadow-lg。侧栏 border-r 保留（左侧定稿范围）。

### D2 搜索框（仅顶栏定制）

className 覆盖 Input 基础样式：`rounded-full border-0 bg-muted hover:bg-secondary focus-visible:bg-card focus-visible:ring-1 focus-visible:ring-accent/40`——浅灰胶囊静置、聚焦白底浮起 + 洋红细环。Input 基础组件不改（侧栏新建输入框、详情页等仍用描边风格，属各自已定稿/低频区域）。

### D3 筛选触发钮文字化

FilterDropdown 触发钮：去 border，默认 `text-muted-foreground hover:bg-muted hover:text-foreground rounded-md`；激活 `bg-accent-soft text-accent-ink`；计数徽标激活时 `bg-accent-ink text-white`。面板 `rounded-lg shadow-lg`（去 border）。OptionRow 选中态 `bg-accent-soft text-accent-ink`（去掉 /40 透明度——浅色下不可感知）。

### D4 按钮与卡片

上传按钮 outline → secondary（浅灰底无描边）；网页抓取保留黑实色（default）。ItemCard `border border-border` → 无边框 `shadow-sm hover:shadow-md`（与 hover 上浮叠加）；多选框、信息浮层样式不变。

## Risks / Trade-offs

- 无边框卡片依赖投影区分，浅色下投影极淡——若用户觉得层次不足再回调
- 面板去边框后白底面板贴白底顶栏，靠投影；shadow-lg 幅度足够
