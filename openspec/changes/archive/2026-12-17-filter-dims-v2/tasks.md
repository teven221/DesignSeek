# Tasks

## 1. 后端维度重定义

- [ ] 1.1 `lib/filters.ts`：DATE_PRESETS 改 today/week/month + `dateSql` 服务端现算 cutoff ISO；FileSizeKey 改 `1m/10m/50m` 单选解析；删 shape/size 相关
- [ ] 1.2 `lib/filters.test.ts` 同步重写
- [ ] 1.3 `/api/items`：date 新档位、filesize 单值、删 shape/size 参数

## 2. 前端精简与根因修复

- [ ] 2.1 FilterBar：删形状/标签下拉，导入时间三档，大小单选阈值，根容器移除 `overflow-x-auto`
- [ ] 2.2 WallShell：删 shapes state、fileSizes 改单值 fileSize，load/clearFilters/hasFilters 同步

## 3. 验证

- [x] 3.1 走查脚本筛选维度 block 按新维度重写并全量跑绿
- [x] 3.2 tsc + 单测 + build 全绿
- [x] 3.3 浏览器实测：窄视口下拉可点开、新档位生效、滑块多图/少图双场景复核
- [x] 3.4 精准重启 3210

## 4. 收尾

- [x] 4.1 `docs/用户操作手册.md` 同步新筛选维度
- [x] 4.2 validate → sync 主 spec → archive
