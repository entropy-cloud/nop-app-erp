# 手段 H：租户级覆盖（tenant-overlay）

> 归属：[[erp-dev-guide/README.md](README.md)](README.md)。机制出处：nop-entropy `DeltaResourceStore.java`（`useTenantStore`）。

## 机制

VFS 最优先层：`_vfs/_tenant/{tenantId}/` 下与原文件同路径的文件覆盖一切 delta 与基线——查找顺序为租户层 → delta 层（app→product→platform）→ 基线。

## 适用

SaaS 多租户部署中，**每个租户各自**的页面/配置差异（如租户 A 的物料分类树、租户 B 的页面按钮），不需要为每个租户建独立 deltaDir 工件。

## 与多 deltaDir 的取舍

| | 多 deltaDir（`default/pharma/retail`） | 租户层 |
|---|---|---|
| 粒度 | 行业/客户档位，构建期选定 | 运行时按租户生效 |
| 工件 | 部署包内目录 | 每租户路径 |
| 适用 | 私有化部署、少数档位 | SaaS 多租户 |

## 步骤

1. 确认运行时启用 `useTenantStore`。
2. 在 `_vfs/_tenant/{tenantId}/` 放同路径覆盖文件（遵守 `x:extends="super"` 纪律，见 delta-customization.md 陷阱节）。
3. 用目标租户身份验证，其他租户回归确认不受影响。

## 实证状态

⚠️ 平台机制可用，本项目未启用（当前无 `_tenant/` 目录）。首客户 SaaS 多租户场景启用时按 successor 约定补实证。
