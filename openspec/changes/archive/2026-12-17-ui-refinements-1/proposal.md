# Proposal

## Why

站酷化上线后用户提出 4 处 UI 微调：上传按钮无 hover 态且背景太淡；图库区域顶部间距太短；缺少黑白主题切换入口；筛选项字号偏小、下拉选项行距太紧。

## What Changes

- Button secondary variant 修 hover（原 hover:bg-surface-3 与底色同值，浅色下无感知）；上传按钮底色加深一档并配可感知 hover
- 图墙 main 顶部 padding 7.5rem → 8rem（header 去分割线后缓冲不足）
- 新增主题切换：layout 加防闪烁内联脚本（hydration 前按 localStorage 恢复 dark class）+ ThemeToggle 组件（Sun/Moon 图标按钮），放在筛选栏最右侧（网页抓取下方）
- FilterBar 触发钮与面板选项字号 text-xs → text-sm，选项行距拉高（py-1 → py-1.5），勾选框同步放大

## Capabilities

（无——纯样式与一个纯客户端交互组件，无 API/数据变化）
