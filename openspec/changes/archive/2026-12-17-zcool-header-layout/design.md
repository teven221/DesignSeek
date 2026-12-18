# Design

## Decisions

### D1 通栏 header（站酷结构）
`fixed inset-x-0 top-0 z-40 h-14 bg-background`，flex 三段：BrandMark（flex-none）/ 搜索框（flex-1 居中容器，max-w-md）/ 右侧操作组（上传、网页抓取、ThemeToggle，flex-none）。ThemeToggle 从筛选行移入此处（站酷右上角常驻）。搜索胶囊样式沿用。

### D2 侧栏与内容区
- aside：`fixed left-0 top-14 bottom-0 w-60`，删除品牌区（logo 已上移）
- main：`pl-60 pt-14`；工具条在内容容器内：行 1 = 树导航 + 面包屑 + FilterBar + 列数滑块（ml-auto）；行 2 = 计数 + 清除筛选 + 范围说明；容器 pt-5 留白
- 工具条随内容滚动（站酷筛选条行为）；header 常驻
- 详情面板高度 calc(100vh - 11rem) 按新堆叠重算，目检校准

### D3 层次与色差
header 与主区同为 --background（#fafafa），侧栏白（--card），色差自然分层，不引入分割线（延续用户"减少分割线"要求）。

## Risks

- 筛选下拉面板原挂在 fixed header 下、z-50；下沉到内容流后仍为绝对定位面板，滚动时随工具条移动（站酷同行为），无裁剪问题（根容器无 overflow 限制不变）
- 详情态工具条仍显示（导航/面包屑可用），与原三行 header 行为一致
