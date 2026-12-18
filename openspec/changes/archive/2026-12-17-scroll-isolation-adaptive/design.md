# Design

## Decisions

### D1 滚动隔离（根治穿透）
- `<main className="flex h-screen flex-col overflow-hidden pt-14 pl-60">`：main 自身不滚
- 工具条 = main 第一个普通子块（去 sticky）；图墙 = `min-h-0 flex-1 overflow-y-auto` 唯一滚动区
- 滚轮在侧栏/header/工具条上：目标元素不可滚 → 无链式目标（body 不滚）→ 页面静止；侧栏自身内容超长时侧栏内部滚动（保留 overflow-y-auto），不再穿透
- explore 页无此 main，文档流滚动不受影响

### D2 详情与滚动记忆
- 详情容器 `h-full` 填满滚动区（原 calc(100vh-11.5rem) 删除）
- `scrollContainerRef` 挂图墙滚动 div：openDetail 存 `scrollTop`，closeDetail 后 rAF 恢复

### D3 侧栏自适应
- `sidebarPref: "collapsed" | "expanded" | null`（null=跟随窗口）；<1280px 强制收起、≥1280px 用 pref（null→展开）
- resize 监听实时切换；手动点击按钮写 pref——手动选择在宽窗口下也保留

## Risks

- body 滚动取消后，`savedScrollRef` 原 window API 全部迁移；瀑布流在滚动容器内分页加载依赖的滚动监听若存在需同步迁移（实施时 grep 确认）
