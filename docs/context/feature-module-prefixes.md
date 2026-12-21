# 特性模块前缀表（唯一规范）

> Last Reviewed: 2026-12-20
> 权威源：`docs/architecture/domain-module-split-analysis.md` §2.0（二级简称列）。本表是**特性 ID 前缀分配的唯一真相源**；新增前缀必须先改此表。
> 特性 ID 格式与登记表 schema 见 `docs/requirements/features/README.md`。
> ID 族、生命周期、墓碑与别名见 `docs/context/id-namespaces.md`（本表只拥有 MOD token，不复制族表）。

## 规则

- 特性 ID 形如 `<MOD>-<FEATURE>-<NNN>`，`MOD` 必须取自下表。
- `common` 为跨模块共享特性前缀，**无对应物理模块目录**。
- **有意分歧登记**：通知子系统在 §2.0 的二级简称为 `sys`（实体前缀 `ErpSys*`/表前缀 `erp_sys_` 不受影响），但特性前缀裁定取 `notify`——可读性优先且 WI-F2–F4 均按模块口径引用（裁定过程见 `docs/plans/2026-12-20-1-wi-f1-feature-registry.md` Phase 1 / Phase 4 勘误）。

## 前缀表

| 前缀 | 逻辑域 | 物理目录 |
|---|---|---|
| md | 主数据 | `module-master-data/` |
| inv | 库存 | `module-inventory/` |
| pur | 采购 | `module-purchase/` |
| sal | 销售 | `module-sales/` |
| fin | 财务 | `module-finance/` |
| ast | 固定资产 | `module-assets/` |
| prj | 项目管理 | `module-projects/` |
| mfg | 制造 | `module-manufacturing/` |
| qa | 质量管理 | `module-quality/` |
| mnt | 设备维护 | `module-maintenance/` |
| crm | 客户关系 | `module-crm/` |
| cs | 客户服务 | `module-cs/` |
| hr | 人力资源 | `module-hr/` |
| aps | 高级排程 | `module-aps/` |
| ct | 合同 | `module-contract/` |
| drp | 分销资源 | `module-drp/` |
| log | 物流 | `module-logistics/` |
| b2b | B2B | `module-b2b/` |
| notify | 通知派发（跨域子系统） | `module-notify/` |
| common | 跨模块共享特性 | `（无物理目录）` |

合计 20 个前缀 = 19 域前缀（18 业务域 + notify）+ `common`。

> 分工：前缀/ID 规则归本表与 `docs/requirements/features/README.md`（跨域上下文）；特性条目本身归 `docs/requirements/features/<mod>.features.yaml` 登记表（需求面）。
