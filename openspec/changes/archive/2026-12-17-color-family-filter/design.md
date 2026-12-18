# Design

## Context

现状：`/api/items?color=<hex>` 走「SQL 粗筛（亮度 ±0.25、色相 ±45°）→ 应用层 OKLab 感知距离精筛（≤0.05）」。数据库条目表已存 `oklch_l / oklch_c / oklch_h` 三列（`lib/ingest.ts` 入库时由 `rgbToOklch` 提取）。前端 `components/wall/ColorPicker.tsx` 渲染 10 个 `--swatch-*` 变量色块 + 原生取色 `<input type="color">`。

缺陷动机见 proposal。关键事实：中性色（黑/白/灰）主色 `oklch_c` 近 0，色相角无意义（数值噪声大），现有色相窗口粗筛把它们排除在外——大类模型按彩度 + 亮度分档即可命中。

## Goals / Non-Goals

**Goals**
- 12 大类筛选：点一个类返回该色系全部条目（含深浅变体），黑白灰可筛
- `color=<hex>` 自定义取色链路原样保留
- 单一数值表同时驱动 JS 判定与 SQL 条件生成，避免两处维护漂移

**Non-Goals**
- 不改入库主色提取逻辑（`lib/ingest.ts` 不动）
- 不做基于色相的多选组合筛选（一次一个大类）
- 不把颜色条件加入 URL 同步（保持现状仅组件状态）

## Decisions

### D1 数值表单一来源：`lib/color-family.ts`

新建模块，导出：

- `COLOR_FAMILIES`：12 项数组 `{ key, name(中文), cssVar, hue: [start, end) | null, light: [min, max) | null, chroma: {min} | null }`，每类一段可判定的数值区间
- `familyOf(o: Oklch): FamilyKey | null`：纯函数判定，单元测试用它校准典型色
- `familySqlCondition(key): SQL | null`：由同一张表生成 drizzle SQL 片段，保证与 `familyOf` 数值一致

### D2 大类判定数值（OKLCH）

彩色类（`c ≥ 0.04`）按色相 `h` 分区间（Oklab 色相环，0° 为品红方向）：

| key | 名称 | hue 区间 | 附加条件 |
| --- | --- | --- | --- |
| pink | 粉 | [310,360) ∪ [0,20)（环绕） | — |
| red | 红 | [20,45) | — |
| orange | 橙 | [45,75) | l ≥ 0.45 |
| brown | 棕 | [45,75) | l < 0.45 |
| yellow | 黄 | [75,105) | — |
| green | 绿 | [105,155) | — |
| cyan | 青 | [155,210) | — |
| blue | 蓝 | [210,265) | — |
| purple | 紫 | [265,310) | — |

中性类（`c < 0.04`）按亮度 `l` 分档：black `l < 0.30`；gray `[0.30,0.85)`；white `l ≥ 0.85`。

数值为初始档位，实现时以单测校准典型色（#ff0000、#0000ff、#00ff00、#ffff00、#00ffff、#ff00ff、#ff8000、#8b4513、#ffc0cb、#ff69b4、#000000、#ffffff、#808080、#e8e8e8、#1a1a1a）归类正确为准，微调只动表内数值。

### D3 SQL 一次判定，不走应用层精筛

大类 = 宽分区，SQL 直接表达（hue 环绕类拆 `(h >= start OR h < end)`），无应用层精筛；`color=<hex>` 模式保留现有粗筛 + 精筛不变。两者互斥分支，互不影响。

### D4 参数协议

- `family=<key>`：新增；非法 key 忽略（与现有无效 `color` 行为一致）
- `color=<hex>`：保留
- 同时出现时 `family` 优先，`color` 忽略（spec 场景固化）

### D5 前端 `ColorPicker`

- 状态类型扩展为 `null | { mode: "family"; key: FamilyKey } | { mode: "hex"; hex: string }`
- 色板渲染 `COLOR_FAMILIES`，代表色用 `--family-<key>` CSS 变量（`globals.css` 定义 12 个恒定数据色，主题无关，不引入裸色值）
- 「全部」清除按钮与原生取色入口保留；选中态描边沿用现有 accent ring 模式

## Risks / Trade-offs

- 色相边界具主观性（橙红交界、青绿交界处的主观归类可能不符个别直觉）：用典型色单测固定档位，边界微调只改数值表
- 极低彩度彩色（如米色 c≈0.02）落入中性档而非彩色档：符合「感知上接近灰白」的预期，接受
- 旧 `--swatch-*` 变量仅色板使用，改造后残留 `globals.css` 定义：一并清理
