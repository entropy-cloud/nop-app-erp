# 手段 G：模块化组装与垂直扩展工程（module-assembly）

> 归属：[[erp-dev-guide/README.md](README.md)](README.md)。权威：`../../docs/architecture/module-boundaries.md`（依赖方向）、`domain-module-split-analysis.md`（18 域拆分与命名映射）、`data-dependency-matrix.md`（DAG 实证）。

## 机制

- 18 个业务域各自独立 Maven 工程（`module-*`，内部再拆 api/dao/meta/service/web/codegen/app）。
- 域间依赖是 **DAG**：`master-data ← inventory ← purchase/sales ← finance`，扩展域（assets/projects/manufacturing/quality/maintenance 等）依赖核心域；方向不可反向。
- 域间调用只走 dao 层 `IErp<Xxx>Biz` 接口（全仓 376 个），不依赖他域实现——dao-only 依赖解耦。
- `app-erp-all` 聚合工程按客户选装模块。

## 适用

- **裁剪业务域**：纯商贸客户只装 master-data/inventory/purchase/sales/finance（不装制造/质量/维护）；轻量客户只装主数据/库存/财务。
- **引入扩展域**：制造客户加第一批扩展域。
- **垂直行业包**：行业差异化能力建独立扩展工程（如 `app-erp-pharma-ext`），依赖相关核心域，经 Maven 依赖 + Delta 组装到交付应用。

## 步骤

1. 按客户需求圈定模块集合，核对依赖 DAG 无反向边。
2. 在交付应用的聚合 pom 中声明依赖。
3. 裁剪后构建验证（实证：裁剪 manufacturing 后 finance 可构建）。
4. 未装模块的功能面（如条码/PDA 面）按档位约定处理（`customization-capabilities.md` §条码/PDA）。

## 升级影响

✅ 实证安全：客户组装的模块集合独立于基线模块演进；基线升级按模块对齐即可。

## 数学面

模块 DAG 的无环性属可机器证明性质（nop-app-kms roadmap C3 的 DAG 环检测工作项覆盖此校验）。
