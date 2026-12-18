# Design

## Context

`filter-dims-v2` 刚归档，「大小」为单选阈值（>1MB / >10MB / >50MB）。用户反馈选项间有歧义并已确认改法：四档互斥区间 + 多选。

## Goals / Non-Goals

**Goals**
- 消除选项间包含关系歧义（每文件恰落一档）
- 保留 1 / 10 / 50MB 三个边界值；「大于 10MB」类阈值需求用多选表达
- 交互与「类型」下拉统一（多选）

**Non-Goals**
- 不动其他三个下拉（颜色 / 导入时间 / 类型）
- 不引入像素尺寸维度

## Decisions

### D1 档位 key 与边界

`FileSizeKey = le1m | 1m-10m | 10m-50m | gt50m`；SQL 条件 `file_size > min AND file_size <= max`（min 缺省即无下界，gt50m 上界取 `Number.MAX_SAFE_INTEGER`）。下界严格大于、上界含于本档：恰好 1MB 归 `≤1MB`，恰好 10MB 归 `1~10MB`，互斥且全覆盖。

### D2 API 参数多值化

`filesize=1m-10m,gt50m` 逗号分隔，复用 `parseMulti`；档位表 `FILE_SIZE_BANDS`（label + min/max）替代原 `FILE_SIZE_BYTES` 阈值表。旧取值（1m/10m/50m）不在新集合内，解析时忽略——与「无效档位忽略」口径一致。

### D3 前端多选

FilterBar 的 `fileSize: FileSizeKey | null` 改回 `fileSizes: FileSizeKey[]` + toggle（与 formats 同构）；下拉 label 改「文件大小」；WallShell state / load / clearFilters / hasFilters 同步。文案纯数值区间，不用模糊档位词。

## Risks / Trade-offs

- 「>1MB」从一次点击变两次（勾两档）：已与用户确认接受
- API 参数取值集合变更属破坏性变更：单客户端（自家前端）同步改，接受
