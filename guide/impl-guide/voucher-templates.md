# 配置面：凭证模板（voucher-templates）

> 归属：[erp-impl-guide/README.md](README.md)。过账体系权威：`../../docs/architecture/`（posting-exemptions.md、tax-framework.md）；模板实体 `ErpFinVoucherTemplateHead` / `ErpFinVoucherTemplateLine`。

## 机制

过账凭证模板是**数据库实体**，不是静态文件：

- 模板头绑定业务类型；模板行定义借贷方向、科目、辅助核算维度、摘要措辞。
- 按账套差异化：模板头 `acctSchemaId` 指向对应账套（`ErpMdAcctSchema`），留空表示所有账套通用（`module-finance/model/app-erp-finance.orm.xml:594`）。
- 过账引擎按业务类型取模板渲染分录：`ErpFinVoucherTemplateRenderTemplateProcessor` → `ErpFinTemplateAcctDocProvider`（`module-finance/erp-fin-service/src/main/java/app/erp/fin/service/`）。
- 过账守卫在状态机层：`state-machines/fin-voucher.fsm.xml` 的 `<when>` 要求 `debitTotal==creditTotal` 且会计期间未关，才允许 DRAFT→POSTED。

## 适用

- 行业化科目映射（借贷科目替换、辅助核算维度增减、摘要措辞）。
- 新业务类型的凭证模板配置（配合 posting-exemptions 的豁免登记口径）。

## 步骤

1. 在财务域维护模板头 + 模板行，**借贷必须配平**。
2. 模板行绑定业务类型与科目（科目来自科目表配置，见 `master-data-config.md` 账套部分）。
3. 用测试单据走完"业务单据→过账"链路。

## 验证

- 过账守卫（借贷平衡 + 期间未关）天然拦截错配模板；验收时过账一笔并核对分录金额与源单回链（voucher-back-link 模式）。
- 对照 `docs/design/finance/posting.md` 的业务类型清单核对模板覆盖完整性。

## 升级影响

模板数据独立于基线升级。若升级新增/调整业务类型集合，需对账：每个业务类型是否有模板、模板科目是否仍存在于客户科目表。

## 与 Delta 的边界

本面只吸收**数据级**定制（模板数据、科目映射值、账套差异化取值）；**结构级**定制（模板定义/表结构变化、新增科目维度字段）超出配置能力，转 dev 手段（见 `../dev-guide/README.md`，判定以 `../../docs/architecture/customization-capabilities.md` 为准）。
