# Tasks

## 1. 大类数值表与判定（后端基础）

- [x] 1.1 新建 `lib/color-family.ts`：`COLOR_FAMILIES` 数值表（12 类，design D2）、`familyOf` 纯函数、`familySqlCondition` SQL 条件生成
- [x] 1.2 新建 `lib/color-family.test.ts`：用 design D2 的 15 个典型色校准归类，含棕/橙分档、粉环绕区间、中性色三档、边界微调
- [x] 1.3 清理 `globals.css` 中不再使用的 `--swatch-*` 定义，新增 `--family-<key>` 12 个恒定数据色变量

## 2. 筛选 API

- [x] 2.1 `/api/items` 新增 `family=<key>` 参数：非法 key 忽略；合法 key 用 `familySqlCondition` 加入 SQL 条件；`family` 与 `color` 同传时 `family` 优先（忽略 `color`）
- [x] 2.2 `color=<hex>` 链路回归确认不受影响（现有粗筛 + 精筛行为不变）

## 3. 前端色板

- [x] 3.1 `components/wall/ColorPicker.tsx`：状态类型扩展为 family/hex/null 三态，色板渲染 `COLOR_FAMILIES`（`--family-*` 变量），保留「全部」与原生取色入口，选中态样式沿用 accent ring
- [x] 3.2 `WallShell.tsx` 适配新状态类型：请求参数按 `family=` / `color=` 正确携带，计数与重置逻辑不受影响

## 4. 验证与走查

- [x] 4.1 `scripts/integration-check.mjs` 新增断言：纯色图（红/蓝/棕/黑/白/灰）上传后 `family=` 各类命中与排除正确、互斥参数生效、无效 key 忽略；确认旧 `color=hex` 断言仍全过
- [x] 4.2 `tsc --noEmit` + 单元测试 + `npm run build` 全绿
- [x] 4.3 副本实测（`DATA_DIR=.walk-data PORT=3211`）：浏览器面板检查色板渲染、大类筛选结果与计数提示
- [x] 4.4 精准重启 3210（`lsof -ti:3210 -sTCP:LISTEN | xargs kill -9`，launchd 自动拉起）

## 5. 文档与收尾

- [x] 5.1 `docs/用户操作手册.md` 同步：色板 12 大类说明、黑白灰可筛、自定义取色定位
- [x] 5.2 `openspec validate --all --strict` 通过，sync library-search 主 spec 后 archive change
