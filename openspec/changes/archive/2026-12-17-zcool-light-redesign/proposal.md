# Proposal

## Why

用户要求参考站酷（ZCOOL）的设计规范改版 DesignSeek：白底浅色的页面风格、左侧操作栏按站酷截图的行式导航结构（分组大标题 + 子项缩进竖线 + 胶囊徽标）、轻快的交互动效；主题色仍用 logo 洋红（#f845fa）。

## What Changes

- 全站从深色切浅色主题：layout 摘除 `.dark`（token 层 `:root` 浅色值当时已备好）；浅色下校准 accent 系 token 的可读性（accent-soft 加深一档、洋红按钮文字色、hover 语义）
- 圆角体系站酷化：--radius 4px → 6px，卡片/行/弹层用更大圆角，徽标胶囊化
- 侧栏站酷化重构（参照截图）：
  - 分组标题行式导航：线性大图标 + 粗体标题（素材库 / 标签 / 服务 三组）
  - 分类树、标签组子项统一为「缩进 + 左侧竖线连接线」层级语言
  - 行 hover 浅灰圆角底（150ms 过渡），选中态洋红高亮
  - 计数与「未分类」等徽标改胶囊样式
- 全局交互动效（站酷语言，150-250ms ease-out）：
  - 图墙卡片 hover 上浮 + 投影加深 + 图片微缩放
  - 筛选下拉 / 弹层展开 fade+scale 进入
  - 按钮/行/输入框 hover 过渡统一
- 主题色保持 --accent: #f845fa（logo 洋红），品牌区渐变不变

## Capabilities

### New Capabilities

（无——纯视觉与交互层改造，不改任何 API 与数据行为）

### Modified Capabilities

（无 spec 级行为变化；UI 布局细节不在 spec 契约内）
