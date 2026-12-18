# Tasks

## 1. 后端筛选参数

- [x] 1.1 新建 `lib/filters.ts`：五个维度的档位常量表 + 纯函数生成 SQL 片段（date/format/shape/size/filesize），无效值忽略，多值 OR
- [x] 1.2 新建 `lib/filters.test.ts`：档位映射、SQL 片段生成、无效值忽略、多值 OR 的单元测试
- [x] 1.3 `/api/items` 接入五个新参数（与现有条件交集拼入 `conditions`）

## 2. 顶栏三行重构

- [x] 2.1 新建 `components/wall/FilterBar.tsx`：手写 `FilterDropdown`（弹出面板、点外关闭、Esc 关闭、选中态高亮显示已选数）+ 7 个下拉（颜色弹出色板复用 `ColorPicker`、导入时间、类型、形状、尺寸、文件大小、标签）
- [x] 2.2 `WallShell.tsx` 顶栏改三行结构：第一行 `< >` 树序导航 + 面包屑 + 居中搜索 + 滑块 + 上传/抓取；第二行 FilterBar；第三行素材计数 + 清除筛选；删除 main 区原面包屑与筛选摘要
- [x] 2.3 树序导航逻辑：`collections` 深度优先展开 `treeOrder`，`< >` 前后移动，「全部」`>` 进第一个分类，未分类/标签范围禁用，越界禁用
- [x] 2.4 滑块调列数：`cols` state + localStorage 持久化（默认 5），图墙 `columnCount` 受控，移除固定断点类

## 3. 验证与走查

- [x] 3.1 `scripts/integration-check.mjs` 新增断言：date/format/shape/size/filesize 各维度命中与排除、多值 OR、维度交集、无效值忽略；确认旧断言全过
- [x] 3.2 `tsc --noEmit` + 单元测试 + `npm run build` 全绿
- [x] 3.3 副本实测（`DATA_DIR=.walk-data PORT=3211`）：浏览器面板检查三行布局、各下拉弹出与筛选生效、滑块调列数、树序导航 `< >`
- [x] 3.4 精准重启 3210（`lsof -ti:3210 -sTCP:LISTEN | xargs kill -9`，launchd 自动拉起）

## 4. 文档与收尾

- [x] 4.1 `docs/用户操作手册.md` 同步：顶栏三行说明、筛选下拉用法、滑块、`< >` 树序导航
- [x] 4.2 `openspec validate --all --strict` 通过，sync library-search 主 spec 后 archive change
