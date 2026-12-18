# Design

## Context

`toolbar-billfish-redesign` 刚归档：FilterBar 手写 Popover、`lib/filters.ts` 五维度 SQL 生成、WallShell 三行顶栏 + 滑块列数。用户反馈三点：窄窗口下拉点不开、维度集合需精简重定义、滑块少图时表现存疑。

## Goals / Non-Goals

**Goals**
- 根因修复下拉点不开（overflow 裁剪）
- 维度精简为颜色/导入时间/类型/大小，口径按用户定义
- 滑块行为实测复核并给出结论

**Non-Goals**
- 不改瀑布流布局方案（CSS columns 保留）
- 不动颜色大类判定逻辑、侧栏标签筛选

## Decisions

### D1 下拉点不开根因与修复

FilterBar 根 `<div class="flex items-center gap-1.5 overflow-x-auto">`：CSS 规范 `overflow-x: auto` 时 `overflow-y` 计算为 `auto`，元素成为滚动容器；面板 `absolute top-full` 在其 containing block（`.relative` FilterDropdown）内、超出容器下边界 → 被裁剪。桌面宽视口（≥1200px）内容不溢出时实测未裁剪（浏览器优化），窄窗口横向溢出后裁剪必现——与「用户点不开、我实测正常」吻合。

修复：移除 `overflow-x-auto`。4 个下拉宽度远小于最窄合理窗口，无需横向滚动；同时第二行容器保持 `h-9` 不变。

### D2 导入时间三档（today/week/month）

SQLite `datetime('now', 'weekday 1', …)` 在「今天是周一」时回退到上周一，边界错误；且 created_at 为 UTC ISO 存储、与 localtime 混比有偏移。改为：**服务端 Node（用户本机跑，时区即用户时区）现算 cutoff 的 UTC ISO 字符串**，SQL 直接 `i.created_at >= ${cutoff}`：

- today：本日零点
- week：本周一零点（`(getDay()+6)%7` 天前）
- month：本月 1 号零点

字符串同格式 ISO，字典序即时间序，口径稳定可测。

### D3 大小阈值单选（1m/10m/50m）

`filesize=1m/10m/50m` 单值，`i.file_size > 阈值`（1048576 / 10485760 / 52428800）。单选语义（>10MB 蕴含 >1MB，多选无意义）；面板内点击已选项再次取消。API 参数名不变，取值集合变。

### D4 移除 shape/size 维度

`lib/filters.ts` 删 SHAPE_KEYS/shapeSql/SIZE_KEYS/sizeSql；route 删对应参数解析；FilterBar 删两个下拉与标签下拉；WallShell 删 shapes state、`fileSizes` 数组改 `fileSize` 单值 state；clearFilters/hasFilters 同步。

### D5 滑块复核

实测两种场景：① 多图（≥24 张）滑块 4↔5↔6，截图对比列数；② 少图（1~4 张）同样操作。预期：CSS columns 下少图时列数变化不可辨（单图恒在首列），只有列宽变化（图片缩小）——这正是用户看到的现象，非状态 bug；多图时列数清晰变化。结论写入交付说明，不改布局。

## Risks / Trade-offs

- 服务端重启后时区不变（本机部署），cutoff 现算每次请求执行，无缓存失效问题
- `filesize` 参数取值集合变更属破坏性 API 变更：本站自用单客户端（自家前端同步改），接受
- 移除标签下拉后，侧栏「按标签筛选」仍是唯一标签入口（原设计本就如此），接受
