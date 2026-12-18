# Proposal

## Why

用户对照站酷实际站点（浏览器实测 zcool.com.cn）指出三处不符：站酷侧栏可收缩成纯 icon 列（收起按钮在 header logo 右侧）；筛选条固定在顶部、只有图片列表滚动；筛选触发钮应有下拉箭头 icon。

## What Changes

- 侧栏可收缩：header logo 右侧加 PanelLeft 切换按钮（站酷同位置）；收起态侧栏 w-14 纯 icon 导航（分组大图标 + 全部/未分类/顶层分类/标签组/标签色点/网页搜索，均保留点击浏览行为，管理操作仅展开态提供）；状态存 localStorage，main 左 padding 联动过渡
- 工具条 sticky：分类导航/筛选/滑块/计数两行 sticky top-14 + bg-background，滚动时固定在 header 下方，只有图墙滚动
- FilterDropdown 触发钮加 ChevronDown 下拉箭头

## Capabilities

（无——纯交互/布局，无 API 变化）
