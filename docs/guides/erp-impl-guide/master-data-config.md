# 配置面：基础数据（master-data-config）

> 归属：[erp-impl-guide/README.md](README.md)。域权威：`docs/design/master-data/`、`docs/design/finance/costing-methods.md`、`docs/architecture/multi-company.md`。

## 机制

组织结构、账套、仓库、计量单位、定价策略、编码规则均为**数据配置**，不涉及任何文件改动。

## 覆盖范围与步骤

### 组织与多公司

- 公司/部门/往来单位（客户、供应商）档案：主数据域维护。
- 多公司数据隔离口径见 `docs/architecture/multi-company.md`。

### 多账套（并行账簿）

- 凭证行、存货成本层、余额均携带 `acctSchemaId`，一笔业务可同时入财务账、管理账、税务账。
- 配置账套（`ErpMdAcctSchema`）并给科目表、成本方法指定账套级口径。

### 仓库/库位/计量单位

- 仓库与库位层级、SKU 多单位换算、条码：主数据域维护（条码面档位随 inventory 模块组装，见 `customization-capabilities.md` §条码/PDA）。

### 定价策略

- 价格策略与规则栈基础数据 + `erp-sal.pricing-rule-stack-default`（见 `feature-flags.md`）。

### 编码规则

- 单据编号规则/序列：主数据域编码规则配置调整前缀、步长、重置周期。

## 验证

- 每类基础数据配置后用一条真实业务单据端到端走查（建单→审批→过账→报表）。
- 账套变更后核对余额层/凭证行的 `acctSchemaId` 分布。

## 升级影响

无。升级新增主数据字段/类型时按发布说明补录即可。
