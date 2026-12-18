# Proposal

## Why

用户指出：鼠标在左侧菜单上滚动时整个页面会滚（滚动穿透），而滑动应该只发生在图库列表里；另外窗口自适应变化时左侧菜单不自动收起/展开。要求全交互流程自检。

## What Changes

- 滚动隔离（App 式布局）：main 变为 h-screen overflow-hidden 的纵向 flex 容器——工具条普通块不滚，图墙容器是唯一 `overflow-y-auto` 滚动区；侧栏/header/工具条上滚轮一律不产生页面滚动
- 详情面板高度从 calc(100vh-…) 改为填满滚动容器（h-full）；滚动位置记忆从 window.scrollY 迁移到滚动容器 ref
- 侧栏自适应：窗口 <1280px 自动收起、≥1280px 恢复用户手动偏好（无手动记录则展开）；手动切换写入 localStorage 优先于自动行为
- 全交互自检：滚动穿透、图墙滚动、详情开/关滚动恢复、自适应收起、下拉面板、收起态导航

## Capabilities

（无——交互层重构，无 API 变化）
