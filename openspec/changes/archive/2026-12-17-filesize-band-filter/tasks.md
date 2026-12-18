# Tasks

## 1. 后端档位重定义

- [x] 1.1 `lib/filters.ts`：FileSizeKey 改四档区间 + `FILE_SIZE_BANDS`（min/max）+ `fileSizeSql` 多选 OR
- [x] 1.2 `lib/filters.test.ts` 同步（含边界互斥断言）
- [x] 1.3 `/api/items`：filesize 参数多值化

## 2. 前端

- [x] 2.1 FilterBar：label 改「文件大小」、选项四档、多选 toggle
- [x] 2.2 WallShell：fileSize 改数组 state，load/clearFilters/hasFilters 同步

## 3. 验证

- [x] 3.1 走查脚本 filesize block 按区间口径重写并全量跑绿
- [x] 3.2 tsc + 单测 + build 全绿
- [x] 3.3 浏览器实测：四档显示、多选并集、档位互斥
- [x] 3.4 精准重启 3210

## 4. 收尾

- [x] 4.1 `docs/用户操作手册.md` 同步
- [x] 4.2 validate → sync 主 spec → archive
