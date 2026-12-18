# Design

## Decisions

### D1 secondary 按钮 hover 与上传按钮
- Button 组件 secondary variant：`hover:bg-surface-3` → `hover:bg-border`（浅色 #f4f4f4 → #e4e4e4 深一档可感知；深色 #262626 vs #1e1e1e 同样成立）
- 上传按钮实例：`bg-border hover:bg-muted-foreground/15`（底色再深一档解决"太淡"，hover 用半透明前景叠加继续加深）

### D2 主题切换
- layout `<head>` 加内联 script：读 `localStorage["designseek-theme"]`，值为 dark 时给 html 加 `dark` class（hydration 前执行，防深色用户刷新闪白）；html 保留 `suppressHydrationWarning`
- `components/wall/ThemeToggle.tsx`：mounted 后读 localStorage 定图标（Sun=当前浅色，Moon=当前深色），点击切换 class + 写 localStorage；按钮样式沿用行式 hover（rounded-md hover:bg-muted）
- 位置：WallShell 第二行容器内 FilterBar 之后 `ml-auto`（筛选栏最右、网页抓取正下方）

### D3 图库顶部间距
- `pt-[7.5rem]` → `pt-32`（128px；header 三行 112px，缓冲 8px → 16px）

### D4 筛选字号
- 触发钮/选项行/清空钮/「全部」胶囊：text-xs → text-sm；选项行 py-1 → py-1.5；勾选框 3.5 → 4
