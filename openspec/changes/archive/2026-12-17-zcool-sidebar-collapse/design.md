# Design

## Decisions

### D1 侧栏收起态（w-14 icon 列）
- 状态提升到 WallShell（`desginseek-sidebar` localStorage；main pl-60 ↔ pl-14 加 200ms padding 过渡）
- 收起态渲染简化导航（不渲染树组件）：分组大图标（素材库/标签/服务）+ 子项 icon 竖排；行 w-10 h-10 圆角 hover:bg-muted，选中 bg-accent-soft + text-accent-ink；原生 title 提示名称
- 收起态保留核心浏览行为：scope 切换（全部/未分类/顶层分类）、tagScope（标签组/散标签色点）、网页搜索入口；新建/重命名/拖拽/取色等管理操作仅展开态提供
- 顶层分类 icon：自选图标 + 主题色逻辑沿用 getCollectionIcon；标签无色时用 Tag 图标

### D2 工具条 sticky
- 工具条两行移入 `sticky top-14 z-20 bg-background px-4 pb-2 pt-5` 容器；图墙独立容器 p-4 pt-3
- 滚动时工具条贴 header 下沿，图墙从其下穿过被遮挡——"只有图片列表滚动"的观感；不加分割线（延续减线原则），bg-background 遮挡即分层

### D3 下拉箭头
- FilterDropdown 触发钮 label 后加 ChevronDown（h-3.5 w-3.5 opacity-60），激活态不变

## Risks

- 收起态简化导航不提供拖拽归类（树不在场）——用户收起即专注浏览，属预期取舍
- sticky 遮挡瞬间卡片从工具条下穿过，无阴影/分割线时边界靠色差（#fafafa 工具条底 vs 卡片白）——目检不足再补 shadow-sm
