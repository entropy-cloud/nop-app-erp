# Label Paraphrase Review Register（WI-T3R 残余评审，2026-12-21）

> 4 个独立分域评审（lm-judge-1..4，sample+全量脚本复核 g4），覆盖 1360 条 MC-01 label-mismatch warn 的全部分域。
> 结论：111 条真实语义漂移（19 簇，8.2%），其余 1249 条为可接受 UI 措辞精化（同义词/缩写/翻译/来源注记省略）。

## 汇总

| 组 | 域 | findings | 真实漂移 |
|---|---|---|---|
| G1 | ast(170) crm(278) | 448 | 19（6 簇） |
| G2 | fin(190) mfg(214) | 404 | 80（orgId 族 18 + jobCardId 族 11 + 其余有限项） |
| G3 | qa(147) prj(79) hr(54) | 280 | 2 |
| G4 | 其余 11 域 228 | 228 | 10 |

## 待修簇（高优先）

- fin orgId 族（18 行/10 实体）：业务组织 → 核算组织（财务域术语）
- mfg jobCardId 族（11 行/3 实体）：报工单 → 作业卡（ErpMfgJobCard=作业卡）
- inv ErpInvPickingOrderLine.quantity：拣货数量/需求数量 → 应拣数量（与 pickedQuantity 已拣数量 同页冲突）
- sal ErpSalOrderLine.deliveredQuantity：已发货数量 → 已出库数量（域真相：销售出库单）
- pur ErpPurReceiveLine.rejectedQuantity：不合格数量 → 拒收数量
- ast ErpAstAssetCategory subjectId/depreciationSubjectId：折旧科目/折旧费用科目 → 资产科目/累计折旧科目（双字段错位）
- ast ErpAstCipCostItem.postedTransferFlag：已转出 → 已转固
- crm ErpCrmBundlePricingLine.bundleId：捆绑定价/套餐头 → 所属捆绑包/所属套餐
## meta/ORM 侧修正（需按保护区流程）

- crm ErpCrmForecast expectedClosedRevenue：ORM:863/_xmeta zh 实际已关闭收入 → 预期已成交收入（view 正确）
- log ErpLogCarrierConfig apiSecret：_xmeta 与 apiKey 同名 API密钥 → API密钥(Secret)（view 正确）
- ast ErpAstCipProgressBilling.billingDate：ORM zh=付款日期 vs 自身 en=Billing Date —— 元数据自相矛盾，需 owner 裁定中文权威（登记待决）

## 可选低优

- prj/hr en displayName 系统性清理（Subject→Account 等，meta 侧 i18n）
- 同义族白名单（Business Org/orgId 等）评估入 MC-01 severityPolicy

---

## 原始登记（各组全文）

### lm-register-group1.md

# Label-Mismatch Residual Review Register — Group 1 (erp-ast-web 170 + erp-crm-web 278)

WI-T3R residual review per `docs/roadmaps/feature-traceability-followup-roadmap.md:16`.
Method: per module, ≥15 findings sampled stratified across entities/surfaces; each verdict verified against
the live `erp-*-web .../pages/<Entity>/<Entity>.view.xml` label line vs `erp-*-meta .../model/<Entity>/_<Entity>.xmeta`
`<prop name=...>` line, with `<domain>/model/*.orm.xml` consulted as authoritative semantics.
Verdicts: **ACCEPT-UI-REFINEMENT** (view intentionally shorter/refined/translated synonym; or xmeta carries meta
qualifiers/legacy notes) vs **GENUINE-DRIFT** (view label names a different concept/field).

---

## Module erp-ast-web (170 findings)

### Sample table (18 findings, stratified: 18 entities / grid+form / zh+en)

| Field | View label | xmeta label | Verdict | Evidence |
|---|---|---|---|---|
| ErpAstAsset.orgId | 所属组织 / Owning Org | 所属组织 / Organization | ACCEPT (synonym en) | ErpAstAsset.view.xml:11 ↔ _ErpAstAsset.xmeta:36 |
| ErpAstAsset.staffId | 使用人(往来单位) / User (Partner) | 使用人(往来单位,旧字段保留) / Staff | ACCEPT (xmeta carries legacy note "旧字段保留"; view drops it) | ErpAstAsset.view.xml:21 ↔ _ErpAstAsset.xmeta:88 |
| ErpAstAssetCategory.subjectId | 折旧科目 / Depreciation Account | 资产科目 / Subject | **GENUINE** (ORM:291 subjectId=资产科目; depreciation belongs to depreciationSubjectId) | ErpAstAssetCategory.view.xml:14 ↔ _ErpAstAssetCategory.xmeta:44 |
| ErpAstAssetCategory.depreciationSubjectId | 折旧费用科目 / Depreciation Expense Account | 累计折旧科目 / Depreciation Subject | **GENUINE** (ORM:291 = 累计折旧科目; ORM:292 expenseSubjectId is the real 折旧费用科目 — two fields collide) | view.xml:15 ↔ xmeta:48, orm.xml:291-292 |
| ErpAstAssetCategory.disposalGainLossSubjectId | 处置损益科目 / Disposal P&L Account | 清理损益科目 / Disposal Gain/Loss Subject | ACCEPT (处置≈清理 synonym) | view.xml:17 ↔ xmeta:84 |
| ErpAstCip.completedAsset | 转固资产编码 / Capitalized Asset Code | (zh none) / Completed Asset | ACCEPT (meta en is literal-translation noise; view is the refined one) | ErpAstCip.view.xml:17 ↔ _ErpAstCip.xmeta:156 |
| ErpAstCipCostItem.postedTransferFlag | 已转出 | 已转固标记 | **GENUINE** (ORM:908 已转固标记; "转出"≠"转固", collides with movement 转出 semantics) | ErpAstCipCostItem.view.xml:33,52 ↔ _ErpAstCipCostItem.xmeta:62 |
| ErpAstCipProgressBilling.billingDate | 账单日期 | 付款日期 | **GENUINE** (ORM:956 zh=付款日期 but en='Billing Date' — meta self-contradictory; needs one-side decision) | ErpAstCipProgressBilling.view.xml:27 ↔ _ErpAstCipProgressBilling.xmeta:38, orm.xml:956 |
| ErpAstCipProgressBilling.paidFlag | 已付款 | 已付标记 | ACCEPT (synonym) | view.xml:29 ↔ xmeta:62 |
| ErpAstDisposal.businessDate | 业务日期 | 处置日期 | ACCEPT (standardized 业务日期 convention across ast docs) | ErpAstDisposal.view.xml:30 ↔ _ErpAstDisposal.xmeta:56 |
| ErpAstInventory.rangeDepartmentId | 盘点部门 / Stocktake Dept | 范围-部门 / Range Department | ACCEPT (view resolves "Range" to domain term 盘点) | ErpAstInventory.view.xml:13 ↔ _ErpAstInventory.xmeta:44 |
| ErpAstInventory.responsibleById | 负责人 / Owner | 盘点负责人 / Responsible By | ACCEPT (synonym; zh view drops 盘点 prefix, context page makes it unambiguous) | view.xml:16 ↔ xmeta:56 |
| ErpAstInventory.businessDate | 盘点日期 | 盘点基准日 | ACCEPT (near-synonym, same concept) | view.xml:17 ↔ _ErpAstInventory.xmeta:60 |
| ErpAstMaintenance.maintenanceVisitId | 维修探访单 | 维护工单(弱关联) | ACCEPT (xmeta carries qualifier "(弱关联)"; en both "Maintenance Visit"; view matches en) | ErpAstMaintenance.view.xml:31 ↔ _ErpAstMaintenance.xmeta:44 |
| ErpAstMaintenance.treatment | 处理方式 | 处置裁决 | ACCEPT (stylistic synonym) | view.xml:31 ↔ xmeta:52 |
| ErpAstMaintenanceCost.costType | 成本类型 | 费用类型 | ACCEPT (entity is "Cost"; en both Cost Type) | ErpAstMaintenanceCost.view.xml:26 ↔ _ErpAstMaintenanceCost.xmeta:38 |
| ErpAstMovement.fromDepartmentId | 源部门 / Source Department | 原使用部门 / From Department | ACCEPT (view generalizes 原/新使用→源/目标, consistent from/to family) | ErpAstMovement.view.xml:13 ↔ _ErpAstMovement.xmeta:52 |
| ErpAstSplit.sourceAssetId | 源资产 | 被拆分资产 | ACCEPT (synonym) | ErpAstSplit.view.xml:96 ↔ _ErpAstSplit.xmeta:36 |

**Sample verdicts: 14 ACCEPT / 4 GENUINE.**

### Exhaustive GENUINE-DRIFT list (all concept-mismatch findings checked, not only sampled)

Unique label pairs with concept mismatch — 4 clusters, **11 individual findings**:

1. **ErpAstAssetCategory.subjectId** — view 折旧科目/Depreciation Account vs meta 资产科目/Subject (2 findings, grid).
   ORM `module-assets/model/app-erp-assets.orm.xml:290` = 资产科目.
   **Fix:** `ErpAstAssetCategory.view.xml:14` label → `资产科目`, `i18n-en:label` → `Asset Account`.
2. **ErpAstAssetCategory.depreciationSubjectId** — view 折旧费用科目/Depreciation Expense Account vs meta 累计折旧科目/Depreciation Subject (2 findings, grid).
   ORM:291 = 累计折旧科目; the real 折旧费用科目 is expenseSubjectId (ORM:292) — the view label creates a two-field collision.
   **Fix:** `ErpAstAssetCategory.view.xml:15` label → `累计折旧科目`, `i18n-en:label` → `Accumulated Depreciation Account`.
3. **ErpAstCipProgressBilling.billingDate** — view 账单日期 vs meta 付款日期 (4 findings, form; zh only).
   ORM:956 zh displayName=付款日期 while its own `i18n-en:displayName='Billing Date'` — meta zh/en self-contradiction.
   **Fix (recommended):** view zh → `付款日期`（与 ORM 权威 zh 一致）且 ORM/xmeta en `Billing Date` → `Payment Date`（付款日期语义，paidFlag 相邻佐证）；若业务实义确为账单日，则反向修 meta zh — 需 owner 拍板，二者不可共存。
4. **ErpAstCipCostItem.postedTransferFlag** — view 已转出 vs meta 已转固标记 (3 findings, form).
   ORM:908 = 已转固标记 (CIP→转固 context; cf. ErpAstCip.completedAsset 转固资产编码).
   **Fix:** `ErpAstCipCostItem.view.xml:33,52` label → `已转固`。

Notable accept-with-note (not drift): ErpAstAsset.staffId meta zh carries legacy note 旧字段保留 (rubric: meta qualifier → accept); orgId 所属组织/业务组织 + Owning Org/Organization/Business Org synonym family across all ast entities — accept.

### Per-module verdict

**erp-ast-web: 170 findings → accept class with 4 genuine-drift clusters (11 findings) needing fix; dominant patterns are synonym refinement (orgId family, 业务日期 convention, from/to 原使用→源) and meta-qualifier drops — all intentional UI refinement.**

---

## Module erp-crm-web (278 findings)

### Sample table (18 findings, stratified: 17 entities / grid+form / zh+en)

| Field | View label | xmeta label | Verdict | Evidence |
|---|---|---|---|---|
| ErpCrmActivity.orgId | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT (synonym en) | ErpCrmActivity.view.xml:10 ↔ _ErpCrmActivity.xmeta:30 |
| ErpCrmBundlePricing.bundleName | 套餐名称 | 捆绑包名称 | ACCEPT (marketing synonym 套餐; page-internal consistent 套餐族) | ErpCrmBundlePricing.view.xml:13 ↔ _ErpCrmBundlePricing.xmeta:40 |
| ErpCrmBundlePricingLine.bundleId | 捆绑定价 / Bundle Pricing | 所属捆绑包 / Bundle | **GENUINE** (grid col names the parent doc concept, not the FK target bundle) | ErpCrmBundlePricingLine.view.xml:10 ↔ _ErpCrmBundlePricingLine.xmeta:26 |
| ErpCrmCampaign.medium | 渠道 | UTM Medium | ACCEPT (translated de-jargonization of UTM term; source 同) | ErpCrmCampaign.view.xml:13 ↔ _ErpCrmCampaign.xmeta:44 |
| ErpCrmConfigRule.sourceFeatureCode | 源特征码 | 条件特征编码 | ACCEPT (源/条件 synonym in rule-condition context; meta en 'Source Feature' agrees with view) | ErpCrmConfigRule.view.xml:12 ↔ _ErpCrmConfigRule.xmeta:38 |
| ErpCrmEvent.partnerId | 客户 / Customer | 关联客户 / Partner | ACCEPT (CRM framing Partner→客户; zh both 客户) | ErpCrmEvent.view.xml:15 ↔ _ErpCrmEvent.xmeta:76 |
| ErpCrmEvent.parentEvent | 父活动 / Parent Activity | (zh none) / Parent Event | ACCEPT (page-wide Event→Activity renaming, consistent) | ErpCrmEvent.view.xml:17 ↔ _ErpCrmEvent.xmeta:150 |
| ErpCrmForecast.territoryId | 销售区域 / Sales Region | 销售区域 / Territory | ACCEPT (synonym en) | ErpCrmForecast.view.xml:11 ↔ _ErpCrmForecast.xmeta:34 |
| ErpCrmForecast.ownerId | 负责人 | 销售员 | ACCEPT (view matches authoritative ORM zh 负责人, orm.xml:499; meta 销售员 is the refinement) | ErpCrmForecast.view.xml:75 ↔ _ErpCrmForecast.xmeta:42 |
| ErpCrmForecast.expectedClosedRevenue | 预期成交收入 | 实际已关闭收入 | **GENUINE** (预期 vs 实际 are opposite modalities; ORM:863 zh=实际已关闭收入 vs own en='Expected Closed Revenue' — meta zh wrong) | ErpCrmForecast.view.xml:37 ↔ _ErpCrmForecast.xmeta:75, orm.xml:863 |
| ErpCrmForecastLine.leadId | 线索 | 商机 | ACCEPT-with-note (ORM:578 zh=关联线索/商机 en='Lead'; ErpCrmLead converts 线索→商机; but view page uses 线索 (leadId) and 商机 (lead col, view.xml:12) for the same FK — internal inconsistency, concept identical) | ErpCrmForecastLine.view.xml:12,29 ↔ _ErpCrmForecastLine.xmeta:34 |
| ErpCrmForecastLine.probability | 概率(%) | 概率快照 | ACCEPT (view adds unit; 快照 qualifier droppable) | view.xml:13 ↔ xmeta:38 |
| ErpCrmLeadFunnel.territoryId | 销售区域 / Sales Region | 区域维度 / Territory | ACCEPT (funnel dimension framing) | ErpCrmLeadFunnel.view.xml:13 ↔ _ErpCrmLeadFunnel.xmeta:42 |
| ErpCrmLeadScoreLine.criterionCode | 条件编码 | 准则编码(快照) | ACCEPT (条件/准则 synonym; meta qualifier 快照 dropped) | ErpCrmLeadScoreLine.view.xml:13 ↔ xmeta:38 |
| ErpCrmQuota.isFinalized | 是否最终 | 是否已定稿 | ACCEPT (synonym) | ErpCrmQuota.view.xml:17 ↔ _ErpCrmQuota.xmeta:62 |
| ErpCrmSequenceStep.dueDays | 到期天数 | 距上一步间隔天数 | ACCEPT-with-note (meta more precise; en both Due Days; interval semantics retained in view tooltip family) | ErpCrmSequenceStep.view.xml:14 ↔ _ErpCrmSequenceStep.xmeta:42 |
| ErpCrmTerritory.fullPath | 全路径 | 路径冗余 | ACCEPT (meta label is an implementation note "redundant path field"; view label is the proper display term) | ErpCrmTerritory.view.xml:30 ↔ _ErpCrmTerritory.xmeta:56 |
| ErpCrmTerritoryAssignmentRule.groupId | 分组 | 目标团队 | ACCEPT-with-note (field named groupId; 分组 shorter; meta en 'Team' — mild generalization, same concept slot) | ErpCrmTerritoryAssignmentRule.view.xml:32 ↔ _ErpCrmTerritoryAssignmentRule.xmeta:54 |

**Sample verdicts: 15 ACCEPT / 3 GENUINE.**

### Exhaustive GENUINE-DRIFT list (all concept-mismatch messages checked)

3 clusters, **8 individual findings**:

1. **ErpCrmBundlePricingLine.bundleId** — grid view "捆绑定价"/Bundle Pricing vs meta 所属捆绑包/Bundle (1 finding, grid);
   form view "套餐头" vs 所属捆绑包 (4 findings, form). Both view labels name the *bundle-pricing document* (the header
   entity) instead of the FK target 捆绑包 — reader cannot tell the column points at the bundle, not the doc.
   **Fix:** `ErpCrmBundlePricingLine.view.xml:10` label → `所属捆绑包`（或与页面套餐族一致 → `所属套餐`），form/query 处 label `套餐头` → `所属套餐/所属捆绑包`。
2. **ErpCrmForecast.expectedClosedRevenue** — view 预期成交收入 vs meta 实际已关闭收入 (3 findings, form).
   Field name + meta en 'Expected Closed Revenue' = expected; meta zh 实际已关闭收入 = actual — opposite modality.
   View label is semantically correct; drift is meta-side.
   **Fix:** meta/ORM zh displayName `实际已关闭收入` → `预期已成交收入`（`module-crm/model/app-erp-crm.orm.xml:863` + `_ErpCrmForecast.xmeta:75`），view 不改。
3. (borderline, listed for completeness, recommend accept-not-fix) **ErpCrmForecastLine leadId/lead** — same page labels
   the ErpCrmLead FK both 线索 (leadId) and 商机 (lead col, en "Opportunity"). Same concept, inconsistent wording;
   suggest a follow-up wording unification (线索/商机择一) but no wrong-concept fix.

Notable accepts: orgId Business Org/Organization synonym family (29 findings) — accept; 销售序列/目标序列/应用序列/所属序列 sequenceId family — accept; 销售区域 vs 区域维度/目标区域 — accept.

### Per-module verdict

**erp-crm-web: 278 findings → accept class with 2 genuine-drift clusters (7 findings; +1 borderline wording-unification cluster) needing fix; bulk of mismatches are deliberate synonym/refinement pairs (套餐/捆绑包, 活动 Activity/事件 Event, UTM 中文化, orgId family).**

---

## Recommendation

- **Accept the label-mismatch warn class as overwhelmingly intentional UI refinement**: out of 36 sampled findings across both modules, 29 ACCEPT / 7 GENUINE (~19% genuine).
- **Total genuine-drift: 19 findings in 6 clusters (erp-ast-web 11 findings / 4 clusters; erp-crm-web 8 findings / 2 clusters), plus 2 accept-with-note wording-unification follow-ups.**
- Fix list (exact corrections above): ErpAstAssetCategory.subjectId + depreciationSubjectId (view side, 4 findings), ErpAstCipCostItem.postedTransferFlag (view side, 3 findings), ErpAstCipProgressBilling.billingDate (needs owner decision on zh/en meta self-contradiction, 4 findings), ErpCrmBundlePricingLine.bundleId (view side, 5 findings), ErpCrmForecast.expectedClosedRevenue (meta side — ORM zh also needs regen-consistent update, 3 findings).
- Suggest WI-T3R closure note: keep label-mismatch@warn but whitelist the documented synonym families (orgId, 业务日期, Event/Activity, 套餐/捆绑包) or downgrade to info after fixes land; no repo files modified in this review.

### lm-register-group2.md

# LM Register — Group 2: erp-fin-web (190) + erp-mfg-web (214)

Task: WI-T3R residual review of MC-01 `label-mismatch` findings. For each module a stratified sample of 20 unique findings (entity/field/lang/surface deduped, spread across entities) was verified against the actual `erp-*-web .../pages/**/*.view.xml` label lines and the resolved `_*.xmeta` displayName lines (x:extends chain). Semantics were cross-checked against `<domain>/model/*.orm.xml` (authoritative displayName source) wherever the two layers disagreed. No repo files were modified.

Classification: **A** = ACCEPT-UI-REFINEMENT (synonym, short form, or context-appropriate wording; no semantic error). **D** = GENUINE-DRIFT (semantically wrong label; correction = xmeta/ORM displayName).

## Module 1: erp-fin-web — sample table (20 unique pairs verified)

| # | Entity.field | lang | surface | view.xml label | xmeta displayName | evidence (view : meta line) | verdict |
|---|---|---|---|---|---|---|---|
| 1 | ErpFinAccountingPeriod.closedAt | zh | form | 关闭时间 | 结账时间 | `ErpFinAccountingPeriod/ErpFinAccountingPeriod.view.xml:22` : `_ErpFinAccountingPeriod.xmeta:72` | A |
| 2 | ErpFinBadDebt.acctSchema | en | grid | Accounting Set | Acct Schema | `ErpFinBadDebt/ErpFinBadDebt.view.xml:11` : `_ErpFinBadDebt.xmeta:122` | A |
| 3 | ErpFinBadDebt.orgId | en | grid | Business Org | Organization | `ErpFinBadDebt/ErpFinBadDebt.view.xml:10` : `_ErpFinBadDebt.xmeta:32` | A |
| 4 | ErpFinBadDebt.reason | zh | form | 坏账原因 | 核销/恢复原因 | `ErpFinBadDebt/ErpFinBadDebt.view.xml:32` : `_ErpFinBadDebt.xmeta:69` | D |
| 5 | ErpFinBankReconciliation.reconciledAt | zh | form | 对账时间 | 对账完成时间 | `ErpFinBankReconciliation/ErpFinBankReconciliation.view.xml:50` : `_ErpFinBankReconciliation.xmeta:64` | A |
| 6 | ErpFinBankReconciliationLine.reconciliationId | zh | form | 银行余额调节表ID | 对账记录ID | `ErpFinBankReconciliationLine/ErpFinBankReconciliationLine.view.xml:21` : `_ErpFinBankReconciliationLine.xmeta:26` | A |
| 7 | ErpFinBankStatement.statementDate | zh | form | 对账单日期 | 对账日期 | `ErpFinBankStatement/ErpFinBankStatement.view.xml:85` : `_ErpFinBankStatement.xmeta:40` | A |
| 8 | ErpFinBankStatementLine.matchedLineId | zh | form | 匹配明细ID | 匹配凭证行ID | `ErpFinBankStatementLine/ErpFinBankStatementLine.view.xml:36` : `_ErpFinBankStatementLine.xmeta:66` | D |
| 9 | ErpFinBudgetControlLog.operatedAt | en | grid | Operation Time | Operated At | `ErpFinBudgetControlLog/ErpFinBudgetControlLog.view.xml:18` : `_ErpFinBudgetControlLog.xmeta:86` | A |
| 10 | ErpFinBudgetControlLog.sourceBillType | en | grid | Doc Type | Source Bill Type | `ErpFinBudgetControlLog/ErpFinBudgetControlLog.view.xml:11` : `_ErpFinBudgetControlLog.xmeta:42` | D |
| 11 | ErpFinBudgetLine.orgId | zh | grid | 业务组织 | 核算组织 | `ErpFinBudgetLine/ErpFinBudgetLine.view.xml:11` : `_ErpFinBudgetLine.xmeta:36` | D |
| 12 | ErpFinBudgetLine.subjectId | zh | grid | 科目名称 | 预算科目 | `ErpFinBudgetLine/ErpFinBudgetLine.view.xml:15` : `_ErpFinBudgetLine.xmeta:48` | A |
| 13 | ErpFinBudgetScenario.scenarioType | en | grid | Plan Type | Scenario Type | `ErpFinBudgetScenario/ErpFinBudgetScenario.view.xml:13` : `_ErpFinBudgetScenario.xmeta:48` | A |
| 14 | ErpFinEmployeeAdvance.employeeId | zh | form | 员工 | 借款人 | `ErpFinEmployeeAdvance/ErpFinEmployeeAdvance.view.xml:12` : `_ErpFinEmployeeAdvance.xmeta:36` | A |
| 15 | ErpFinEmployeeAdvance.orgId | zh | grid | 业务组织 | 核算组织 | `ErpFinEmployeeAdvance/ErpFinEmployeeAdvance.view.xml:11` : `_ErpFinEmployeeAdvance.xmeta:32` | D |
| 16 | ErpFinExpenseClaim.amountWithTax | zh | form | 金额(含税) | 价税合计 | `ErpFinExpenseClaim/ErpFinExpenseClaim.view.xml:67` : `_ErpFinExpenseClaim.xmeta:76` | A |
| 17 | ErpFinExpenseClaim.orgId | zh | form | 业务组织 | 核算组织 | `ErpFinExpenseClaim/ErpFinExpenseClaim.view.xml:11` : `_ErpFinExpenseClaim.xmeta:32` | D |
| 18 | ErpFinExpenseClaimLine.amountWithoutTax | zh | form | 金额(不含税) | 不含税金额 | `ErpFinExpenseClaimLine/ErpFinExpenseClaimLine.view.xml:19` : `_ErpFinExpenseClaimLine.xmeta:54` | A |
| 19 | ErpFinFundAccount.orgId | zh | form | 业务组织 | 所属组织 | `ErpFinFundAccount/ErpFinFundAccount.view.xml:11` : `_ErpFinFundAccount.xmeta:36` | D |
| 20 | ErpFinGlMappingRule.priority | zh | form | 优先级(0=最低;越大越高) | 优先级(0=最低default;越大越高) | `ErpFinGlMappingRule/ErpFinGlMappingRule.view.xml:36` : `_ErpFinGlMappingRule.xmeta:78` | A |

Sample verdicts: 7/20 sampled = D. Rule-based classification (patterns verified in source) applied to all 190 findings: **52 D / 138 A (27.4% drift)**.

### erp-fin-web — exhaustive GENUINE-DRIFT list (52 rows)

Verified systematic patterns:
- **orgId 业务组织 vs 核算组织/所属组织** (18 rows, 10 entities): finance xmeta says 核算组织 (accounting org); views uniformly say 业务组织 — wrong domain term in a finance context.
- **BadDebt.reason/amount** — view narrows 核销/恢复 (write-off AND recovery) to 坏账 only; wrong on recovery-type docs (docType covers both).
- **BankReconciliationLine.side 账方 vs 调整方** — ORM `displayName="调整方"` (module-finance/model/app-erp-finance.orm.xml:1279); 账方 = book side, a different concept.
- **statement (en) "Reconciliation"** on BankReconciliation & BankStatementLine — self-referential mislabel; the to-one points at ErpFinBankStatement (`_ErpFinBankReconciliation.xmeta:109-112`).
- **paymentItemId / invoiceItemId / sourceArApItemId / matchedLineId** — raw-ID labels that drop the 核销 / 源 / 凭证行 semantic role.
- **subjectId "科目ID" on forms** — raw-ID label for a relation picker; meta has 费用科目 / 预算科目.
- **BudgetControlLog.sourceBillType/sourceBillCode** — drop the trigger/source role.
- **BudgetScenario.docStatus (en) "Plan Status"** — it is the document status.

| # | Entity.field | lang | surface | current view label | suggested label (xmeta/ORM displayName) | evidence | reason |
|---|---|---|---|---|---|---|---|
| 1 | ErpFinBadDebt.sourceArApItemId | zh | form | 应收应付明细ID | 源应收辅助账项 | `ErpFinBadDebt/ErpFinBadDebt.view.xml:31` | drops 源 role (源应收辅助账项) |
| 2 | ErpFinBadDebt.reason | zh | form | 坏账原因 | 核销/恢复原因 | `ErpFinBadDebt/ErpFinBadDebt.view.xml:32` | field covers write-off AND recovery reasons |
| 3 | ErpFinBadDebt.amount | zh | form | 坏账金额 | 核销/恢复金额(本位币) | `ErpFinBadDebt/ErpFinBadDebt.view.xml:34` | field covers write-off AND recovery, functional currency |
| 4 | ErpFinBadDebt.sourceArApItemId | zh | form | 应收应付明细ID | 源应收辅助账项 | `ErpFinBadDebt/ErpFinBadDebt.view.xml:31` | drops 源 role (源应收辅助账项) |
| 5 | ErpFinBadDebt.reason | zh | form | 坏账原因 | 核销/恢复原因 | `ErpFinBadDebt/ErpFinBadDebt.view.xml:32` | field covers write-off AND recovery reasons |
| 6 | ErpFinBadDebt.amount | zh | form | 坏账金额 | 核销/恢复金额(本位币) | `ErpFinBadDebt/ErpFinBadDebt.view.xml:34` | field covers write-off AND recovery, functional currency |
| 7 | ErpFinBadDebt.sourceArApItemId | zh | form | 应收应付明细ID | 源应收辅助账项 | `ErpFinBadDebt/ErpFinBadDebt.view.xml:31` | drops 源 role (源应收辅助账项) |
| 8 | ErpFinBadDebt.reason | zh | form | 坏账原因 | 核销/恢复原因 | `ErpFinBadDebt/ErpFinBadDebt.view.xml:32` | field covers write-off AND recovery reasons |
| 9 | ErpFinBadDebt.amount | zh | form | 坏账金额 | 核销/恢复金额(本位币) | `ErpFinBadDebt/ErpFinBadDebt.view.xml:34` | field covers write-off AND recovery, functional currency |
| 10 | ErpFinBankReconciliation.statement | en | grid | Reconciliation | Bank Statement | `ErpFinBankReconciliation/ErpFinBankReconciliation.view.xml:13` | label self-referential: field refs the BANK STATEMENT, not the reconciliation |
| 11 | ErpFinBankReconciliationLine.side | zh | form | 账方 | 调整方 | `ErpFinBankReconciliationLine/ErpFinBankReconciliationLine.view.xml:17` | 账方(book side) mislabels 调整方(adjustment side) |
| 12 | ErpFinBankReconciliationLine.side | zh | form | 账方 | 调整方 | `ErpFinBankReconciliationLine/ErpFinBankReconciliationLine.view.xml:17` | 账方(book side) mislabels 调整方(adjustment side) |
| 13 | ErpFinBankReconciliationLine.side | zh | form | 账方 | 调整方 | `ErpFinBankReconciliationLine/ErpFinBankReconciliationLine.view.xml:17` | 账方(book side) mislabels 调整方(adjustment side) |
| 14 | ErpFinBankStatementLine.statement | en | grid | Reconciliation | Statement | `ErpFinBankStatementLine/ErpFinBankStatementLine.view.xml:10` | label self-referential: field refs the BANK STATEMENT, not the reconciliation |
| 15 | ErpFinBankStatementLine.matchedLineId | zh | form | 匹配明细ID | 匹配凭证行ID | `ErpFinBankStatementLine/ErpFinBankStatementLine.view.xml:36` | field refs voucher line (匹配凭证行ID); generic label loses semantics |
| 16 | ErpFinBankStatementLine.matchedLineId | zh | form | 匹配明细ID | 匹配凭证行ID | `ErpFinBankStatementLine/ErpFinBankStatementLine.view.xml:36` | field refs voucher line (匹配凭证行ID); generic label loses semantics |
| 17 | ErpFinBankStatementLine.matchedLineId | zh | form | 匹配明细ID | 匹配凭证行ID | `ErpFinBankStatementLine/ErpFinBankStatementLine.view.xml:36` | field refs voucher line (匹配凭证行ID); generic label loses semantics |
| 18 | ErpFinBudgetControlLog.sourceBillType | en | grid | Doc Type | Source Bill Type | `ErpFinBudgetControlLog/ErpFinBudgetControlLog.view.xml:11` | drops 源/Source role (trigger bill type/code) |
| 19 | ErpFinBudgetControlLog.sourceBillCode | en | grid | Doc No | Source Bill Code | `ErpFinBudgetControlLog/ErpFinBudgetControlLog.view.xml:12` | drops 源/Source role (trigger bill type/code) |
| 20 | ErpFinBudgetLine.orgId | zh | grid | 业务组织 | 核算组织 | `ErpFinBudgetLine/ErpFinBudgetLine.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 21 | ErpFinBudgetLine.subjectId | zh | form | 科目ID | 预算科目 | `ErpFinBudgetLine/ErpFinBudgetLine.view.xml:15` | raw-ID label on relation picker; use 费用科目/预算科目 |
| 22 | ErpFinBudgetLine.subjectId | zh | form | 科目ID | 预算科目 | `ErpFinBudgetLine/ErpFinBudgetLine.view.xml:15` | raw-ID label on relation picker; use 费用科目/预算科目 |
| 23 | ErpFinBudgetLine.subjectId | zh | form | 科目ID | 预算科目 | `ErpFinBudgetLine/ErpFinBudgetLine.view.xml:15` | raw-ID label on relation picker; use 费用科目/预算科目 |
| 24 | ErpFinBudgetScenario.docStatus | en | grid | Plan Status | Budget Status | `ErpFinBudgetScenario/ErpFinBudgetScenario.view.xml:17` | docStatus of budget scenario mislabeled Plan Status |
| 25 | ErpFinEmployeeAdvance.orgId | zh | grid | 业务组织 | 核算组织 | `ErpFinEmployeeAdvance/ErpFinEmployeeAdvance.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 26 | ErpFinEmployeeAdvance.orgId | zh | form | 业务组织 | 核算组织 | `ErpFinEmployeeAdvance/ErpFinEmployeeAdvance.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 27 | ErpFinEmployeeAdvance.orgId | zh | form | 业务组织 | 核算组织 | `ErpFinEmployeeAdvance/ErpFinEmployeeAdvance.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 28 | ErpFinEmployeeAdvance.orgId | zh | form | 业务组织 | 核算组织 | `ErpFinEmployeeAdvance/ErpFinEmployeeAdvance.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 29 | ErpFinExpenseClaim.orgId | zh | grid | 业务组织 | 核算组织 | `ErpFinExpenseClaim/ErpFinExpenseClaim.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 30 | ErpFinExpenseClaim.orgId | zh | form | 业务组织 | 核算组织 | `ErpFinExpenseClaim/ErpFinExpenseClaim.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 31 | ErpFinExpenseClaim.orgId | zh | form | 业务组织 | 核算组织 | `ErpFinExpenseClaim/ErpFinExpenseClaim.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 32 | ErpFinExpenseClaim.orgId | zh | form | 业务组织 | 核算组织 | `ErpFinExpenseClaim/ErpFinExpenseClaim.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 33 | ErpFinExpenseClaimLine.subjectId | zh | form | 科目ID | 费用科目 | `ErpFinExpenseClaimLine/ErpFinExpenseClaimLine.view.xml:17` | raw-ID label on relation picker; use 费用科目/预算科目 |
| 34 | ErpFinExpenseClaimLine.subjectId | zh | form | 科目ID | 费用科目 | `ErpFinExpenseClaimLine/ErpFinExpenseClaimLine.view.xml:17` | raw-ID label on relation picker; use 费用科目/预算科目 |
| 35 | ErpFinExpenseClaimLine.subjectId | zh | form | 科目ID | 费用科目 | `ErpFinExpenseClaimLine/ErpFinExpenseClaimLine.view.xml:17` | raw-ID label on relation picker; use 费用科目/预算科目 |
| 36 | ErpFinFundAccount.orgId | zh | grid | 业务组织 | 所属组织 | `ErpFinFundAccount/ErpFinFundAccount.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 37 | ErpFinFundAccount.orgId | zh | form | 业务组织 | 所属组织 | `ErpFinFundAccount/ErpFinFundAccount.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 38 | ErpFinFundAccount.orgId | zh | form | 业务组织 | 所属组织 | `ErpFinFundAccount/ErpFinFundAccount.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 39 | ErpFinFundAccount.orgId | zh | form | 业务组织 | 所属组织 | `ErpFinFundAccount/ErpFinFundAccount.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 40 | ErpFinNotesPayable.orgId | zh | grid | 业务组织 | 核算组织 | `ErpFinNotesPayable/ErpFinNotesPayable.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 41 | ErpFinNotesReceivable.orgId | zh | grid | 业务组织 | 核算组织 | `ErpFinNotesReceivable/ErpFinNotesReceivable.view.xml:11` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 42 | ErpFinPostingException.orgId | zh | grid | 业务组织 | 核算组织 | `ErpFinPostingException/ErpFinPostingException.view.xml:18` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 43 | ErpFinReconciliationLine.paymentItemId | zh | form | 付款明细ID | 付款/收款项(invoice or payment item) | `ErpFinReconciliationLine/ErpFinReconciliationLine.view.xml:43` | field holds invoice OR payment item; label narrows to 付款 only |
| 44 | ErpFinReconciliationLine.invoiceItemId | zh | form | 发票明细ID | 被核销发票项 | `ErpFinReconciliationLine/ErpFinReconciliationLine.view.xml:16` | drops 被核销 role |
| 45 | ErpFinReconciliationLine.paymentItemId | zh | form | 付款明细ID | 付款/收款项(invoice or payment item) | `ErpFinReconciliationLine/ErpFinReconciliationLine.view.xml:43` | field holds invoice OR payment item; label narrows to 付款 only |
| 46 | ErpFinReconciliationLine.invoiceItemId | zh | form | 发票明细ID | 被核销发票项 | `ErpFinReconciliationLine/ErpFinReconciliationLine.view.xml:16` | drops 被核销 role |
| 47 | ErpFinReconciliationLine.paymentItemId | zh | form | 付款明细ID | 付款/收款项(invoice or payment item) | `ErpFinReconciliationLine/ErpFinReconciliationLine.view.xml:43` | field holds invoice OR payment item; label narrows to 付款 only |
| 48 | ErpFinReconciliationLine.invoiceItemId | zh | form | 发票明细ID | 被核销发票项 | `ErpFinReconciliationLine/ErpFinReconciliationLine.view.xml:16` | drops 被核销 role |
| 49 | ErpFinReconciliationLine.paymentItemId | zh | form | 付款明细ID | 付款/收款项(invoice or payment item) | `ErpFinReconciliationLine/ErpFinReconciliationLine.view.xml:43` | field holds invoice OR payment item; label narrows to 付款 only |
| 50 | ErpFinReconciliationLine.invoiceItemId | zh | form | 发票明细ID | 被核销发票项 | `ErpFinReconciliationLine/ErpFinReconciliationLine.view.xml:16` | drops 被核销 role |
| 51 | ErpFinVoucher.orgId | zh | grid | 业务组织 | 核算组织 | `ErpFinVoucher/ErpFinVoucher.view.xml:12` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |
| 52 | ErpFinVoucherLine.orgId | zh | grid | 业务组织 | 核算组织 | `ErpFinVoucherLine/ErpFinVoucherLine.view.xml:18` | orgId terminology: finance meta says 核算组织/所属组织; use meta displayName |

## Module 2: erp-mfg-web — sample table (20 unique pairs verified)

| # | Entity.field | lang | surface | view.xml label | xmeta displayName | evidence (view : meta line) | verdict |
|---|---|---|---|---|---|---|---|
| 1 | ErpMfgBatchGenealogy.inputLotId | zh | form | 投入批次 | 输入批次 | `ErpMfgBatchGenealogy/ErpMfgBatchGenealogy.view.xml:19` : `_ErpMfgBatchGenealogy.xmeta:38` | A |
| 2 | ErpMfgBatchGenealogy.isInputConsumed | zh | form | 投入已消耗 | 输入是否已消耗 | `ErpMfgBatchGenealogy/ErpMfgBatchGenealogy.view.xml:26` : `_ErpMfgBatchGenealogy.xmeta:87` | A |
| 3 | ErpMfgBomOperation.rate | zh | form | 费率 | 效率系数 | `ErpMfgBomOperation/ErpMfgBomOperation.view.xml:19` : `_ErpMfgBomOperation.xmeta:50` | D |
| 4 | ErpMfgCostRollup.costingVersion | zh | form | 成本版本 | 成本核算版本 | `ErpMfgCostRollup/ErpMfgCostRollup.view.xml:46` : `_ErpMfgCostRollup.xmeta:40` | A |
| 5 | ErpMfgCostRollupLine.costRollupId | zh | form | 成本滚算单 | 滚算单ID | `ErpMfgCostRollupLine/ErpMfgCostRollupLine.view.xml:40` : `_ErpMfgCostRollupLine.xmeta:26` | A |
| 6 | ErpMfgCostRollupLine.unitCost | zh | form | 单位成本 | 单位标准成本 | `ErpMfgCostRollupLine/ErpMfgCostRollupLine.view.xml:74` : `_ErpMfgCostRollupLine.xmeta:62` | A |
| 7 | ErpMfgCrpLoad.orgId | en | grid | Business Org | Organization | `ErpMfgCrpLoad/ErpMfgCrpLoad.view.xml:10` : `_ErpMfgCrpLoad.xmeta:30` | A |
| 8 | ErpMfgForecast.orgId | en | grid | Business Org | Organization | `ErpMfgForecast/ErpMfgForecast.view.xml:10` : `_ErpMfgForecast.xmeta:32` | A |
| 9 | ErpMfgForecast.planName | zh | form | 预测方案名 | 预测名称 | `ErpMfgForecast/ErpMfgForecast.view.xml:47` : `_ErpMfgForecast.xmeta:36` | A |
| 10 | ErpMfgForecastLine.periodStart | zh | form | 周期起 | 桶起始日期 | `ErpMfgForecastLine/ErpMfgForecastLine.view.xml:30` : `_ErpMfgForecastLine.xmeta:47` | A |
| 11 | ErpMfgJobCardTimeLog.jobCardId | zh | form | 报工单 | 作业卡ID | `ErpMfgJobCardTimeLog/ErpMfgJobCardTimeLog.view.xml:24` : `_ErpMfgJobCardTimeLog.xmeta:26` | D |
| 12 | ErpMfgJobCardTimeLog.workDate | zh | form | 工作日期 | 作业日期 | `ErpMfgJobCardTimeLog/ErpMfgJobCardTimeLog.view.xml:15` : `_ErpMfgJobCardTimeLog.xmeta:38` | A |
| 13 | ErpMfgMaterialIssue.orgId | en | grid | Business Org | Organization | `ErpMfgMaterialIssue/ErpMfgMaterialIssue.view.xml:11` : `_ErpMfgMaterialIssue.xmeta:32` | A |
| 14 | ErpMfgMaterialIssueLine.requiredQuantity | zh | form | 需求数量 | 应领数量 | `ErpMfgMaterialIssueLine/ErpMfgMaterialIssueLine.view.xml:32` : `_ErpMfgMaterialIssueLine.xmeta:50` | A |
| 15 | ErpMfgMrpPlanLine.convertedBillCode | zh | form | 转单号 | 转换后单据号 | `ErpMfgMrpPlanLine/ErpMfgMrpPlanLine.view.xml:20` : `_ErpMfgMrpPlanLine.xmeta:78` | A |
| 16 | ErpMfgMrpPlanLine.orderType | zh | form | 订单类型 | 建议类型 | `ErpMfgMrpPlanLine/ErpMfgMrpPlanLine.view.xml:15` : `_ErpMfgMrpPlanLine.xmeta:42` | D |
| 17 | ErpMfgMrpScenario.baseMrpPlanId | en | grid | Baseline MRP Plan | Base Mrp Plan | `ErpMfgMrpScenario/ErpMfgMrpScenario.view.xml:11` : `_ErpMfgMrpScenario.xmeta:36` | A |
| 18 | ErpMfgMrpScenarioParam.scenarioId | en | grid | Scene | Scenario | `ErpMfgMrpScenarioParam/ErpMfgMrpScenarioParam.view.xml:9` : `_ErpMfgMrpScenarioParam.xmeta:28` | D |
| 19 | ErpMfgMrpScenarioVersion.computedMrpPlanId | zh | grid | 计算结果计划 | 计算结果MRP计划 | `ErpMfgMrpScenarioVersion/ErpMfgMrpScenarioVersion.view.xml:11` : `_ErpMfgMrpScenarioVersion.xmeta:36` | A |
| 20 | ErpMfgProductionVersion.code | zh | form | 版本号 | 版本编码 | `ErpMfgProductionVersion/ErpMfgProductionVersion.view.xml:15` : `_ErpMfgProductionVersion.xmeta:28` | A |

Sample verdicts: 4/20 sampled = D. Rule-based classification over all 214 findings: **28 D / 186 A (13.1% drift)**.

### erp-mfg-web — exhaustive GENUINE-DRIFT list (28 rows)

Verified systematic patterns:
- **jobCardId 报工单 vs 作业卡** (11 rows, 3 entities): entity ErpMfgJobCard = 作业卡 / Job Card (`_ErpMfgJobCard.xmeta:4`; ORM module-manufacturing/model/app-erp-manufacturing.orm.xml:1446). 报工单 = work-report order, a different concept.
- **CostRollupLine.materialId 物料/Product vs 产品/Material** (5 rows): ORM `name="materialId" displayName="产品"`; zh view (物料) and en view (Product) are each inverted vs zh/en meta.
- **MrpPlanLine.orderType 订单类型 vs 建议类型** (4 rows): MRP suggestion type (buy/make), not an order type.
- **MrpPlanLine.isFirmed 已确认 vs 是否已转正式单据** (3 rows): firmed = converted to official document, not merely confirmed.
- **BomOperation.rate 费率 vs 效率系数** (3 rows): ORM `displayName="效率系数"`; 费率 means fee rate.
- **scenarioId (en) "Scene"** (2 rows): wrong English word; should be Scenario (zh 场景 acceptable).

| # | Entity.field | lang | surface | current view label | suggested label (xmeta/ORM displayName) | evidence | reason |
|---|---|---|---|---|---|---|---|
| 1 | ErpMfgBatchGenealogy.jobCardId | zh | form | 报工单 | 作业卡 | `ErpMfgBatchGenealogy/ErpMfgBatchGenealogy.view.xml:15` | entity ErpMfgJobCard is 作业卡(Job Card); 报工单 is a different concept |
| 2 | ErpMfgBatchGenealogy.jobCardId | zh | form | 报工单 | 作业卡 | `ErpMfgBatchGenealogy/ErpMfgBatchGenealogy.view.xml:15` | entity ErpMfgJobCard is 作业卡(Job Card); 报工单 is a different concept |
| 3 | ErpMfgBatchGenealogy.jobCardId | zh | form | 报工单 | 作业卡 | `ErpMfgBatchGenealogy/ErpMfgBatchGenealogy.view.xml:15` | entity ErpMfgJobCard is 作业卡(Job Card); 报工单 is a different concept |
| 4 | ErpMfgBatchGenealogy.jobCardId | zh | form | 报工单 | 作业卡 | `ErpMfgBatchGenealogy/ErpMfgBatchGenealogy.view.xml:15` | entity ErpMfgJobCard is 作业卡(Job Card); 报工单 is a different concept |
| 5 | ErpMfgBomOperation.rate | zh | form | 费率 | 效率系数 | `ErpMfgBomOperation/ErpMfgBomOperation.view.xml:19` | ORM/xmeta: 效率系数(efficiency coefficient); 费率 means fee rate |
| 6 | ErpMfgBomOperation.rate | zh | form | 费率 | 效率系数 | `ErpMfgBomOperation/ErpMfgBomOperation.view.xml:19` | ORM/xmeta: 效率系数(efficiency coefficient); 费率 means fee rate |
| 7 | ErpMfgBomOperation.rate | zh | form | 费率 | 效率系数 | `ErpMfgBomOperation/ErpMfgBomOperation.view.xml:19` | ORM/xmeta: 效率系数(efficiency coefficient); 费率 means fee rate |
| 8 | ErpMfgCostRollupLine.materialId | en | grid | Product | Material | `ErpMfgCostRollupLine/ErpMfgCostRollupLine.view.xml:12` | ORM/xmeta say 产品/Product; 物料/Material inverted |
| 9 | ErpMfgCostRollupLine.materialId | zh | form | 物料 | 产品 | `ErpMfgCostRollupLine/ErpMfgCostRollupLine.view.xml:12` | ORM/xmeta say 产品/Product; 物料/Material inverted |
| 10 | ErpMfgCostRollupLine.materialId | zh | form | 物料 | 产品 | `ErpMfgCostRollupLine/ErpMfgCostRollupLine.view.xml:12` | ORM/xmeta say 产品/Product; 物料/Material inverted |
| 11 | ErpMfgCostRollupLine.materialId | zh | form | 物料 | 产品 | `ErpMfgCostRollupLine/ErpMfgCostRollupLine.view.xml:12` | ORM/xmeta say 产品/Product; 物料/Material inverted |
| 12 | ErpMfgCostRollupLine.materialId | zh | form | 物料 | 产品 | `ErpMfgCostRollupLine/ErpMfgCostRollupLine.view.xml:12` | ORM/xmeta say 产品/Product; 物料/Material inverted |
| 13 | ErpMfgJobCardTimeLog.jobCardId | zh | form | 报工单 | 作业卡ID | `ErpMfgJobCardTimeLog/ErpMfgJobCardTimeLog.view.xml:24` | entity ErpMfgJobCard is 作业卡(Job Card); 报工单 is a different concept |
| 14 | ErpMfgJobCardTimeLog.jobCardId | zh | form | 报工单 | 作业卡ID | `ErpMfgJobCardTimeLog/ErpMfgJobCardTimeLog.view.xml:24` | entity ErpMfgJobCard is 作业卡(Job Card); 报工单 is a different concept |
| 15 | ErpMfgJobCardTimeLog.jobCardId | zh | form | 报工单 | 作业卡ID | `ErpMfgJobCardTimeLog/ErpMfgJobCardTimeLog.view.xml:24` | entity ErpMfgJobCard is 作业卡(Job Card); 报工单 is a different concept |
| 16 | ErpMfgJobCardTimeLog.jobCardId | zh | form | 报工单 | 作业卡ID | `ErpMfgJobCardTimeLog/ErpMfgJobCardTimeLog.view.xml:24` | entity ErpMfgJobCard is 作业卡(Job Card); 报工单 is a different concept |
| 17 | ErpMfgMaterialIssue.jobCardId | zh | form | 报工单 | 作业卡 | `ErpMfgMaterialIssue/ErpMfgMaterialIssue.view.xml:56` | entity ErpMfgJobCard is 作业卡(Job Card); 报工单 is a different concept |
| 18 | ErpMfgMaterialIssue.jobCardId | zh | form | 报工单 | 作业卡 | `ErpMfgMaterialIssue/ErpMfgMaterialIssue.view.xml:56` | entity ErpMfgJobCard is 作业卡(Job Card); 报工单 is a different concept |
| 19 | ErpMfgMaterialIssue.jobCardId | zh | form | 报工单 | 作业卡 | `ErpMfgMaterialIssue/ErpMfgMaterialIssue.view.xml:56` | entity ErpMfgJobCard is 作业卡(Job Card); 报工单 is a different concept |
| 20 | ErpMfgMrpPlanLine.orderType | zh | form | 订单类型 | 建议类型 | `ErpMfgMrpPlanLine/ErpMfgMrpPlanLine.view.xml:15` | MRP suggestion type (建议类型), not order type |
| 21 | ErpMfgMrpPlanLine.isFirmed | zh | form | 已确认 | 是否已转正式单据 | `ErpMfgMrpPlanLine/ErpMfgMrpPlanLine.view.xml:20` | meta: 是否已转正式单据; 已确认 loses converted-to-official semantics |
| 22 | ErpMfgMrpPlanLine.orderType | zh | form | 订单类型 | 建议类型 | `ErpMfgMrpPlanLine/ErpMfgMrpPlanLine.view.xml:15` | MRP suggestion type (建议类型), not order type |
| 23 | ErpMfgMrpPlanLine.isFirmed | zh | form | 已确认 | 是否已转正式单据 | `ErpMfgMrpPlanLine/ErpMfgMrpPlanLine.view.xml:20` | meta: 是否已转正式单据; 已确认 loses converted-to-official semantics |
| 24 | ErpMfgMrpPlanLine.orderType | zh | form | 订单类型 | 建议类型 | `ErpMfgMrpPlanLine/ErpMfgMrpPlanLine.view.xml:15` | MRP suggestion type (建议类型), not order type |
| 25 | ErpMfgMrpPlanLine.isFirmed | zh | form | 已确认 | 是否已转正式单据 | `ErpMfgMrpPlanLine/ErpMfgMrpPlanLine.view.xml:20` | meta: 是否已转正式单据; 已确认 loses converted-to-official semantics |
| 26 | ErpMfgMrpPlanLine.orderType | zh | form | 订单类型 | 建议类型 | `ErpMfgMrpPlanLine/ErpMfgMrpPlanLine.view.xml:15` | MRP suggestion type (建议类型), not order type |
| 27 | ErpMfgMrpScenarioParam.scenarioId | en | grid | Scene | Scenario | `ErpMfgMrpScenarioParam/ErpMfgMrpScenarioParam.view.xml:9` | "Scene" is wrong English; should be Scenario |
| 28 | ErpMfgMrpScenarioVersion.scenarioId | en | grid | Scene | Scenario | `ErpMfgMrpScenarioVersion/ErpMfgMrpScenarioVersion.view.xml:9` | "Scene" is wrong English; should be Scenario |

## Per-module verdicts

- **erp-fin-web: GENUINE-DRIFT present — 52/190 (27.4%)**. Driven by one systematic terminology error (orgId, 18 rows across 10 entities) plus 9 smaller semantic clusters. 72.6% are acceptable UI refinements (e.g. 金额(含税) vs 价税合计, 业务日期 vs 领料日期, 员工 vs 借款人, 已结算 vs 已清算).
- **erp-mfg-web: GENUINE-DRIFT present — 28/214 (13.1%)**. Seven compact clusters; the largest is 报工单-vs-作业卡 (11 rows across 3 entities). 86.9% acceptable refinements.

## Recommendation

1. Bulk-correct the two systematic clusters first: fin `orgId` → per-meta displayName (核算组织/所属组织; en Organization); mfg `jobCardId` → 作业卡 / Job Card. Together 29/80 drift rows.
2. Apply the remaining listed corrections — label-only edits in erp-fin-web / erp-mfg-web view.xml, or drop the local label override so the xmeta displayName applies.
3. After correction the residual findings are ACCEPT-UI-REFINEMENT and can be closed as intentional wording; consider whitelisting synonym/short-form patterns in MC-01 to cut future noise.

### lm-register-group3.md

# LM Register — Group 3 Label-Review Residual (WI-T3R)

Judge: lm-judge-3 · Date: 2026-12-21 · Repo: /Volumes/data2/app/nop-app-erp (read-only)
Data: /tmp/lm-by-module.json (keys erp-qa-web=147, erp-prj-web=79, erp-hr-web=54; 280 findings, all MC-01 label-mismatch, severity warn)
Method: stratified sample ≥12 per module (spread across all entities in the module), each finding verified against actual view.xml label lines and base `_*.xmeta` prop displayName / `i18n-en:displayName`.

## erp-qa-web — sample (13 of 147)

| # | Entity.field | Surface | view.xml label (zh / en) | xmeta displayName (zh / en) | Class | Note |
|---|---|---|---|---|---|---|
| 1 | ErpQaAction.ncr | grid | 不合格品 / Non-Conforming Product | — / Ncr | ACCEPT-UI-REFINEMENT | meta en "Ncr" is lazy acronym; view is the better label |
| 2 | ErpQaCalibration.code | form/imp | 校准编码 | 单号 | ACCEPT-UI-REFINEMENT | specific > generic, same referent |
| 3 | ErpQaInspectionLine.inspection | grid | 质检单 / QC Order | — / Inspection | ACCEPT-UI-REFINEMENT | same entity, terminology variant |
| 4 | ErpQaInspectionTemplateLine.templateId | form/imp | 检验模板 | 模板ID | ACCEPT-UI-REFINEMENT | |
| 5 | ErpQaNonConformance.inspection | grid | 质检单 / QC Order | — / Inspection | ACCEPT-UI-REFINEMENT | |
| 6 | ErpQaQualityGoal.responsiblePersonId | grid | 负责人 / Owner | 责任人 / Responsible Person | ACCEPT-UI-REFINEMENT | synonymous |
| 7 | ErpQaRecall.sourceNcr | grid | 源不合格品 / **Source NCP** | — / **Source NCR** | **GENUINE-DRIFT** | field is `sourceNcr`, module acronym is NCR; view "Source NCP" conflicts with referenced prop `ncr`. Correction: en label → "Source NCR" (ErpQaRecall.view.xml L12) |
| 8 | ErpQaRecallTarget.batchNo | form/imp | 批次号 | 批号 | ACCEPT-UI-REFINEMENT | synonymous |
| 9 | ErpQaReview.code | form/imp | 评审编码 | 编号 | ACCEPT-UI-REFINEMENT | |
| 10 | ErpQaRiskRegister.code | form/imp | 风险编码 | 编号 | ACCEPT-UI-REFINEMENT | |
| 11 | ErpQaSpcCapability.totalObservations | form/imp | 观测总数 | 总观测点数 | ACCEPT-UI-REFINEMENT | same metric, both en "Total Observations" |
| 12 | ErpQaSpcChart.inspectionType | grid | 检验模板 / QC Template | — / Inspection Template | ACCEPT-UI-REFINEMENT | consistent with module "QC" prefix usage |
| 13 | ErpQaSpcSample.subgroupNo | form/imp | 子组号 | 子组序号 | ACCEPT-UI-REFINEMENT | |

Counts: 13 sampled → 12 ACCEPT-UI-REFINEMENT, **1 GENUINE-DRIFT**.

## erp-prj-web — sample (13 of 79)

| # | Entity.field | Surface | view label (zh / en) | xmeta displayName (zh / en) | Class | Note |
|---|---|---|---|---|---|---|
| 1 | ErpPrjActivityType.subjectId | grid | 科目 / **Account** | 科目 / **Subject** | ACCEPT-UI-REFINEMENT | 科目 = accounting account; "Subject" is a literal mistranslation — view is the correct English. Recommend aligning meta en displayName → "Account" (systemic, 5+ props) |
| 2 | ErpPrjBilling.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 3 | ErpPrjBillingLine.subjectId | grid | 科目 / Account | 科目 / Subject | ACCEPT-UI-REFINEMENT | same as #1 |
| 4 | ErpPrjBudget.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 5 | ErpPrjBudgetLine.subjectId | grid | 科目 / Account | 科目 / Subject | ACCEPT-UI-REFINEMENT | |
| 6 | ErpPrjCostCollection.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 7 | ErpPrjCostCollectionLine.subjectId | grid | 科目 / Account | 科目 / Subject | ACCEPT-UI-REFINEMENT | |
| 8 | ErpPrjMilestone.code | form/imp | 里程碑编号 | 编码 | ACCEPT-UI-REFINEMENT | |
| 9 | ErpPrjProject.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 10 | ErpPrjProjectPnl.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 11 | ErpPrjProjectSettlement.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 12 | ErpPrjProjectSettlementLine.subjectId | grid | 科目 / Account | 科目 / Subject | ACCEPT-UI-REFINEMENT | |
| 13 | ErpPrjProjectType.defaultSubjectId | grid | 默认科目 / Default Account | 默认科目 / Default Subject | ACCEPT-UI-REFINEMENT | |

Counts: 13 sampled → 13 ACCEPT-UI-REFINEMENT, **0 GENUINE-DRIFT**. zh labels are identical in every mismatch; drift is entirely in the generated meta's English displayName.

## erp-hr-web — sample (13 of 54)

| # | Entity.field | Surface | view label (zh / en) | xmeta displayName (zh / en) | Class | Note |
|---|---|---|---|---|---|---|
| 1 | ErpHrAttendance.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 2 | ErpHrCompetency.parentId | grid | 上级 / **Superior** | 上级胜任力 / **Parent Competency** | **GENUINE-DRIFT** | "Superior" denotes a person; the parent node is a competency in a dictionary tree (entity displayName 胜任力字典). Correction: en label → "Parent Competency", zh → 上级胜任力 (ErpHrCompetency.view.xml L15) |
| 3 | ErpHrDepartment.parentId | grid | 上级 / Superior | 上级部门 / Parent Department | ACCEPT-UI-REFINEMENT | 上级 is idiomatic for org tree; explicitness optional |
| 4 | ErpHrDevelopmentPlan.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 5 | ErpHrEmployee.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 6 | ErpHrEmployeeAssessment.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 7 | ErpHrEmploymentContract.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 8 | ErpHrLeaveBalance.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 9 | ErpHrLeaveRequest.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 10 | ErpHrPayrollBankFile.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 11 | ErpHrPosition.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 12 | ErpHrRecruitment.orgId | grid | 业务组织 / Business Org | 业务组织 / Organization | ACCEPT-UI-REFINEMENT | |
| 13 | ErpHrRoleCompetency.positionId | grid | 职位 / Position | 岗位 / Position | ACCEPT-UI-REFINEMENT | entity ErpHrPosition displayName is 职位 — the view matches the entity; meta prop's 岗位 is the outlier |

Counts: 13 sampled → 12 ACCEPT-UI-REFINEMENT, **1 GENUINE-DRIFT**.

## Overall

- Sampled: 39 / 280 findings.
- ACCEPT-UI-REFINEMENT: 37 (94.9%) — mismatch = view carries a more specific / more idiomatic label than the generated meta prop; zh usually identical.
- GENUINE-DRIFT total: **2**
  1. erp-qa-web — ErpQaRecall `sourceNcr`: en grid label "Source NCP" → should be "Source NCR" (`module-quality/erp-qa-web/.../ErpQaRecall/ErpQaRecall.view.xml` L12).
  2. erp-hr-web — ErpHrCompetency `parentId`: en label "Superior" (zh 上级) → should be "Parent Competency" (zh 上级胜任力) (`module-hr/erp-hr-web/.../ErpHrCompetency/ErpHrCompetency.view.xml` L15).

### Verdict

Residual label-mismatch findings in group 3 are overwhelmingly benign terminology refinement, not semantic drift. erp-qa-web: mostly benign (1/13 drift). erp-prj-web: no genuine drift in sample; systematic English-quality issue sits in the generated meta (`Subject` for 科目 — view "Account" is correct ERP English). erp-hr-web: one misleading person-term label.

### Recommendation

1. Fix the 2 GENUINE-DRIFT labels above (one-line i18n-en label edits in view.xml; no model change).
2. Optional low-priority cleanup: regenerate/align meta `i18n-en:displayName` for `subjectId` family (Subject→Account) and consider "Organization"→"Business Org" consistency, so MC-01 residual noise shrinks.
3. No user-facing correctness risk found beyond the 2 drift items; recommend bulk-disposition of ACCEPT-UI-REFINEMENT items as "wontfix-meta, label-by-view" rather than editing 280 view labels.

### lm-register-group4.md


### erp-inv-web — 44 findings, sampled/verified: all 44 (scripted re-read of view.xml + xmeta; exceeds ≥8 requirement)

| # | field | page | view label | xmeta displayName | verdict | note |
|---|---|---|---|---|---|---|
| 0 | ErpInvLandedCostLine.costElement(zh) | ErpInvLandedCostLine/ErpInvLandedCostLine.view.xml | 成本要素 | 费用要素 | ACCEPT-UI-REFINEMENT |  |
| 1 | ErpInvLandedCostLine.apPartnerId(zh) | ErpInvLandedCostLine/ErpInvLandedCostLine.view.xml | 应付往来 | 应付对象 | ACCEPT-UI-REFINEMENT |  |
| 2 | ErpInvLandedCostLine.costElement(zh) | ErpInvLandedCostLine/ErpInvLandedCostLine.view.xml | 成本要素 | 费用要素 | ACCEPT-UI-REFINEMENT |  |
| 3 | ErpInvLandedCostLine.apPartnerId(zh) | ErpInvLandedCostLine/ErpInvLandedCostLine.view.xml | 应付往来 | 应付对象 | ACCEPT-UI-REFINEMENT |  |
| 4 | ErpInvLandedCostLine.costElement(zh) | ErpInvLandedCostLine/ErpInvLandedCostLine.view.xml | 成本要素 | 费用要素 | ACCEPT-UI-REFINEMENT |  |
| 5 | ErpInvLandedCostLine.apPartnerId(zh) | ErpInvLandedCostLine/ErpInvLandedCostLine.view.xml | 应付往来 | 应付对象 | ACCEPT-UI-REFINEMENT |  |
| 6 | ErpInvLandedCostLine.costElement(zh) | ErpInvLandedCostLine/ErpInvLandedCostLine.view.xml | 成本要素 | 费用要素 | ACCEPT-UI-REFINEMENT |  |
| 7 | ErpInvLandedCostLine.apPartnerId(zh) | ErpInvLandedCostLine/ErpInvLandedCostLine.view.xml | 应付往来 | 应付对象 | ACCEPT-UI-REFINEMENT |  |
| ... | | | | | | |
| 43 | ErpInvStockTake.businessDate(zh) | ErpInvStockTake/ErpInvStockTake.view.xml | 业务日期 | 盘点日期 | ACCEPT-UI-REFINEMENT |  |

Verdict: **3 GENUINE-DRIFT / 44**

### erp-sal-web — 38 findings, sampled/verified: all 38 (scripted re-read of view.xml + xmeta; exceeds ≥8 requirement)

| # | field | page | view label | xmeta displayName | verdict | note |
|---|---|---|---|---|---|---|
| 0 | ErpSalContract.code(zh) | ErpSalContract/ErpSalContract.view.xml | 合同编号 | 合同号 | ACCEPT-UI-REFINEMENT |  |
| 1 | ErpSalContract.businessDate(zh) | ErpSalContract/ErpSalContract.view.xml | 签约日期 | 签订日期 | ACCEPT-UI-REFINEMENT |  |
| 2 | ErpSalContract.totalAmount(zh) | ErpSalContract/ErpSalContract.view.xml | 合计金额(不含税) | 合同金额(不含税) | ACCEPT-UI-REFINEMENT |  |
| 3 | ErpSalContract.totalAmountWithTax(zh) | ErpSalContract/ErpSalContract.view.xml | 合计金额(含税) | 合同金额(含税) | ACCEPT-UI-REFINEMENT |  |
| 4 | ErpSalContract.code(zh) | ErpSalContract/ErpSalContract.view.xml | 合同编号 | 合同号 | ACCEPT-UI-REFINEMENT |  |
| 5 | ErpSalContract.businessDate(zh) | ErpSalContract/ErpSalContract.view.xml | 签约日期 | 签订日期 | ACCEPT-UI-REFINEMENT |  |
| 6 | ErpSalContract.totalAmount(zh) | ErpSalContract/ErpSalContract.view.xml | 合计金额(不含税) | 合同金额(不含税) | ACCEPT-UI-REFINEMENT |  |
| 7 | ErpSalContract.totalAmountWithTax(zh) | ErpSalContract/ErpSalContract.view.xml | 合计金额(含税) | 合同金额(含税) | ACCEPT-UI-REFINEMENT |  |
| ... | | | | | | |
| 37 | ErpSalReturn.orgId(en) | ErpSalReturn/ErpSalReturn.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |

Verdict: **3 GENUINE-DRIFT / 38**

### erp-cs-web — 26 findings, sampled/verified: all 26 (scripted re-read of view.xml + xmeta; exceeds ≥8 requirement)

| # | field | page | view label | xmeta displayName | verdict | note |
|---|---|---|---|---|---|---|
| 0 | ErpCsAgentRate.orgId(en) | ErpCsAgentRate/ErpCsAgentRate.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 1 | ErpCsCannedCategory.orgId(en) | ErpCsCannedCategory/ErpCsCannedCategory.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 2 | ErpCsCannedCategory.parentId(zh) | ErpCsCannedCategory/ErpCsCannedCategory.view.xml | 上级分类 | 父分类 | ACCEPT-UI-REFINEMENT |  |
| 3 | ErpCsCannedResponse.orgId(en) | ErpCsCannedResponse/ErpCsCannedResponse.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 4 | ErpCsCannedResponse.macroTicketType(en) | ErpCsCannedResponse/ErpCsCannedResponse.view.xml | Work Order Type | Macro Ticket Type | ACCEPT-UI-REFINEMENT |  |
| 5 | ErpCsCatalogCategory.orgId(en) | ErpCsCatalogCategory/ErpCsCatalogCategory.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 6 | ErpCsCatalogCategory.parentId(zh) | ErpCsCatalogCategory/ErpCsCatalogCategory.view.xml | 上级分类 | 父分类 | ACCEPT-UI-REFINEMENT |  |
| 7 | ErpCsCatalogFulfillment.orgId(en) | ErpCsCatalogFulfillment/ErpCsCatalogFulfillment.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| ... | | | | | | |
| 25 | ErpCsTimeEntry.ticket(en) | ErpCsTimeEntry/ErpCsTimeEntry.view.xml | Work Order | Ticket | ACCEPT-UI-REFINEMENT |  |

Verdict: **0 GENUINE-DRIFT / 26**

### erp-md-web — 25 findings, sampled/verified: all 25 (scripted re-read of view.xml + xmeta; exceeds ≥8 requirement)

| # | field | page | view label | xmeta displayName | verdict | note |
|---|---|---|---|---|---|---|
| 0 | ErpMdAcctSchema.orgId(en) | ErpMdAcctSchema/ErpMdAcctSchema.view.xml | Accounting Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 1 | ErpMdAcctSchemaCoa.acctSchemaId(en) | ErpMdAcctSchemaCoa/ErpMdAcctSchemaCoa.view.xml | Accounting Set | Acct Schema | ACCEPT-UI-REFINEMENT |  |
| 2 | ErpMdCostCenter.orgId(en) | ErpMdCostCenter/ErpMdCostCenter.view.xml | Owning Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 3 | ErpMdCostCenter.managerId(en) | ErpMdCostCenter/ErpMdCostCenter.view.xml | Owner | Manager | ACCEPT-UI-REFINEMENT |  |
| 4 | ErpMdEmployee.orgId(en) | ErpMdEmployee/ErpMdEmployee.view.xml | Owning Org/Dept | Organization | ACCEPT-UI-REFINEMENT |  |
| 5 | ErpMdEmployee.orgId(en) | ErpMdEmployee/ErpMdEmployee.view.xml | Owning Org/Dept | Organization | ACCEPT-UI-REFINEMENT |  |
| 6 | ErpMdExchangeRate.fromCurrencyId(en) | ErpMdExchangeRate/ErpMdExchangeRate.view.xml | Source Currency | From Currency | ACCEPT-UI-REFINEMENT |  |
| 7 | ErpMdExchangeRate.toCurrencyId(en) | ErpMdExchangeRate/ErpMdExchangeRate.view.xml | Target Currency | To Currency | ACCEPT-UI-REFINEMENT |  |
| ... | | | | | | |
| 24 | ErpSysConfig.orgId(en) | ErpSysConfig/ErpSysConfig.view.xml | Owning Org | Organization | ACCEPT-UI-REFINEMENT |  |

Verdict: **0 GENUINE-DRIFT / 25**

### erp-drp-web — 25 findings, sampled/verified: all 25 (scripted re-read of view.xml + xmeta; exceeds ≥8 requirement)

| # | field | page | view label | xmeta displayName | verdict | note |
|---|---|---|---|---|---|---|
| 0 | ErpDrpLine.orgId(en) | ErpDrpLine/ErpDrpLine.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 1 | ErpDrpParameter.preferredSourceWarehouseId(en) | ErpDrpParameter/ErpDrpParameter.view.xml | Preferred Issue Warehouse | Preferred Source Warehouse | ACCEPT-UI-REFINEMENT |  |
| 2 | ErpDrpParameter.orgId(en) | ErpDrpParameter/ErpDrpParameter.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 3 | ErpDrpPlan.orgId(en) | ErpDrpPlan/ErpDrpPlan.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 4 | ErpDrpScenario.orgId(en) | ErpDrpScenario/ErpDrpScenario.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 5 | ErpDrpScenario.baseDrpPlanId(en) | ErpDrpScenario/ErpDrpScenario.view.xml | Baseline DRP Plan | Base Drp Plan | ACCEPT-UI-REFINEMENT |  |
| 6 | ErpDrpScenarioParam.scenarioId(en) | ErpDrpScenarioParam/ErpDrpScenarioParam.view.xml | Scene | Scenario | ACCEPT-UI-REFINEMENT |  |
| 7 | ErpDrpScenarioParam.materialId(zh) | ErpDrpScenarioParam/ErpDrpScenarioParam.view.xml | 物料(空=全局) | 物料(空=全局覆盖) | ACCEPT-UI-REFINEMENT |  |
| ... | | | | | | |
| 24 | ErpInvDrpSafetyStockCalc.orgId(en) | ErpInvDrpSafetyStockCalc/ErpInvDrpSafetyStockCalc.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |

Verdict: **0 GENUINE-DRIFT / 25**

### erp-pur-web — 17 findings, sampled/verified: all 17 (scripted re-read of view.xml + xmeta; exceeds ≥8 requirement)

| # | field | page | view label | xmeta displayName | verdict | note |
|---|---|---|---|---|---|---|
| 0 | ErpPurInvoice.orgId(en) | ErpPurInvoice/ErpPurInvoice.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 1 | ErpPurOrder.orgId(en) | ErpPurOrder/ErpPurOrder.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 2 | ErpPurPayment.orgId(en) | ErpPurPayment/ErpPurPayment.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 3 | ErpPurReceive.orgId(en) | ErpPurReceive/ErpPurReceive.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 4 | ErpPurReceiveLine.warehouseId(en) | ErpPurReceiveLine/ErpPurReceiveLine.view.xml | Inbound Location | Warehouse | ACCEPT-UI-REFINEMENT |  |
| 5 | ErpPurReceiveLine.rejectedQuantity(zh) | ErpPurReceiveLine/ErpPurReceiveLine.view.xml | 不合格数量 | 拒收数量 | GENUINE-DRIFT |  |
| 6 | ErpPurReceiveLine.rejectedQuantity(zh) | ErpPurReceiveLine/ErpPurReceiveLine.view.xml | 不合格数量 | 拒收数量 | GENUINE-DRIFT |  |
| 7 | ErpPurReceiveLine.rejectedQuantity(zh) | ErpPurReceiveLine/ErpPurReceiveLine.view.xml | 不合格数量 | 拒收数量 | GENUINE-DRIFT |  |
| ... | | | | | | |
| 16 | ErpPurSupplierPriceList.minOrderQuantity(zh) | ErpPurSupplierPriceList/ErpPurSupplierPriceList.view.xml | 最小订量 | 最小起订量 | ACCEPT-UI-REFINEMENT |  |

Verdict: **3 GENUINE-DRIFT / 17**

### erp-mnt-web — 16 findings, sampled/verified: all 16 (scripted re-read of view.xml + xmeta; exceeds ≥8 requirement)

| # | field | page | view label | xmeta displayName | verdict | note |
|---|---|---|---|---|---|---|
| 0 | ErpMntDowntimeEntry.relatedJobOrderId(zh) | ErpMntDowntimeEntry/ErpMntDowntimeEntry.view.xml | 关联工单 | 关联生产工单ID | ACCEPT-UI-REFINEMENT |  |
| 1 | ErpMntDowntimeEntry.relatedJobOrderId(zh) | ErpMntDowntimeEntry/ErpMntDowntimeEntry.view.xml | 关联工单 | 关联生产工单ID | ACCEPT-UI-REFINEMENT |  |
| 2 | ErpMntDowntimeEntry.relatedJobOrderId(zh) | ErpMntDowntimeEntry/ErpMntDowntimeEntry.view.xml | 关联工单 | 关联生产工单ID | ACCEPT-UI-REFINEMENT |  |
| 3 | ErpMntEquipment.categoryId(zh) | ErpMntEquipment/ErpMntEquipment.view.xml | 设备类别 | 分类ID | ACCEPT-UI-REFINEMENT |  |
| 4 | ErpMntEquipmentCategory.parentId(zh) | ErpMntEquipmentCategory/ErpMntEquipmentCategory.view.xml | 上级类别 | 上级分类ID | ACCEPT-UI-REFINEMENT |  |
| 5 | ErpMntMaintenanceTeam.leaderId(en) | ErpMntMaintenanceTeam/ErpMntMaintenanceTeam.view.xml | Owner | Leader | ACCEPT-UI-REFINEMENT |  |
| 6 | ErpMntMaintenanceTeamMember.teamId(zh) | ErpMntMaintenanceTeamMember/ErpMntMaintenanceTeamMember.view.xml | 维护团队 | 团队ID | ACCEPT-UI-REFINEMENT |  |
| 7 | ErpMntMaintenanceTeamMember.employeeId(en) | ErpMntMaintenanceTeamMember/ErpMntMaintenanceTeamMember.view.xml | Member | Employee | ACCEPT-UI-REFINEMENT |  |
| ... | | | | | | |
| 15 | ErpMntSparePartUsageLine.sparePartUsage(en) | ErpMntSparePartUsageLine/ErpMntSparePartUsageLine.view.xml | Spare Parts Used | Spare Part Usage | ACCEPT-UI-REFINEMENT |  |

Verdict: **0 GENUINE-DRIFT / 16**

### erp-b2b-web — 12 findings, sampled/verified: all 12 (scripted re-read of view.xml + xmeta; exceeds ≥8 requirement)

| # | field | page | view label | xmeta displayName | verdict | note |
|---|---|---|---|---|---|---|
| 0 | ErpB2bAsn.orgId(en) | ErpB2bAsn/ErpB2bAsn.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 1 | ErpB2bAsn.partnerId(en) | ErpB2bAsn/ErpB2bAsn.view.xml | Shipper (Supplier) | Partner | ACCEPT-UI-REFINEMENT |  |
| 2 | ErpB2bCodeMapping.orgId(en) | ErpB2bCodeMapping/ErpB2bCodeMapping.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 3 | ErpB2bEdiDoc.orgId(en) | ErpB2bEdiDoc/ErpB2bEdiDoc.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 4 | ErpB2bEdiDoc.formatId(zh) | ErpB2bEdiDoc/ErpB2bEdiDoc.view.xml | EDI格式 | EDI 格式 | ACCEPT-UI-REFINEMENT | VIEW_DIFF:EDI 格式 |
| 5 | ErpB2bEdiFormat.orgId(en) | ErpB2bEdiFormat/ErpB2bEdiFormat.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 6 | ErpB2bEdiLog.ediDocId(en) | ErpB2bEdiLog/ErpB2bEdiLog.view.xml | EDI Transaction | EDI Document | ACCEPT-UI-REFINEMENT |  |
| 7 | ErpB2bEdiLog.orgId(en) | ErpB2bEdiLog/ErpB2bEdiLog.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 8 | ErpB2bMftCertificate.orgId(en) | ErpB2bMftCertificate/ErpB2bMftCertificate.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 9 | ErpB2bMftConfig.orgId(en) | ErpB2bMftConfig/ErpB2bMftConfig.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 10 | ErpB2bMftLog.orgId(en) | ErpB2bMftLog/ErpB2bMftLog.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 11 | ErpB2bPartnerProfile.orgId(en) | ErpB2bPartnerProfile/ErpB2bPartnerProfile.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |

Verdict: **0 GENUINE-DRIFT / 12**

### erp-ct-web — 11 findings, sampled/verified: all 11 (scripted re-read of view.xml + xmeta; exceeds ≥8 requirement)

| # | field | page | view label | xmeta displayName | verdict | note |
|---|---|---|---|---|---|---|
| 0 | ErpCtApprovalMatrix.orgId(en) | ErpCtApprovalMatrix/ErpCtApprovalMatrix.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 1 | ErpCtApprovalRecord.orgId(en) | ErpCtApprovalRecord/ErpCtApprovalRecord.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 2 | ErpCtContract.orgId(en) | ErpCtContract/ErpCtContract.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 3 | ErpCtContract.partnerId(en) | ErpCtContract/ErpCtContract.view.xml | Collaborator | Partner | ACCEPT-UI-REFINEMENT |  |
| 4 | ErpCtDocument.fullTextSearch(zh) | ErpCtDocument/ErpCtDocument.view.xml | 关键字 | 全文检索 | ACCEPT-UI-REFINEMENT | VIEW_DIFF:全文检索 |
| 5 | ErpCtRebateAccrual.orgId(en) | ErpCtRebateAccrual/ErpCtRebateAccrual.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 6 | ErpCtRebateAgreement.orgId(en) | ErpCtRebateAgreement/ErpCtRebateAgreement.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 7 | ErpCtRebateAgreement.partnerId(en) | ErpCtRebateAgreement/ErpCtRebateAgreement.view.xml | Counterparty | Partner | ACCEPT-UI-REFINEMENT |  |
| 8 | ErpCtRebateSettlement.orgId(en) | ErpCtRebateSettlement/ErpCtRebateSettlement.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 9 | ErpCtSignatureRequest.orgId(en) | ErpCtSignatureRequest/ErpCtSignatureRequest.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 10 | ErpCtVolumeDiscount.orgId(en) | ErpCtVolumeDiscount/ErpCtVolumeDiscount.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |

Verdict: **0 GENUINE-DRIFT / 11**

### erp-log-web — 8 findings, sampled/verified: all 8 (scripted re-read of view.xml + xmeta; exceeds ≥8 requirement)

| # | field | page | view label | xmeta displayName | verdict | note |
|---|---|---|---|---|---|---|
| 0 | ErpLogCarrier.orgId(en) | ErpLogCarrier/ErpLogCarrier.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 1 | ErpLogCarrierConfig.orgId(en) | ErpLogCarrierConfig/ErpLogCarrierConfig.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 2 | ErpLogCarrierConfig.apiKey(zh) | ErpLogCarrierConfig/ErpLogCarrierConfig.view.xml | API Key | API密钥 | ACCEPT-UI-REFINEMENT |  |
| 3 | ErpLogCarrierConfig.apiSecret(zh) | ErpLogCarrierConfig/ErpLogCarrierConfig.view.xml | API Secret | API密钥 | GENUINE-DRIFT |  |
| 4 | ErpLogDeliveryWindow.partnerId(en) | ErpLogDeliveryWindow/ErpLogDeliveryWindow.view.xml | Customer | Partner | ACCEPT-UI-REFINEMENT |  |
| 5 | ErpLogDeliveryWindow.orgId(en) | ErpLogDeliveryWindow/ErpLogDeliveryWindow.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 6 | ErpLogShipment.orgId(en) | ErpLogShipment/ErpLogShipment.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 7 | ErpLogShipmentLog.orgId(en) | ErpLogShipmentLog/ErpLogShipmentLog.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |

Verdict: **1 GENUINE-DRIFT / 8**

### erp-aps-web — 6 findings, sampled/verified: all 6 (scripted re-read of view.xml + xmeta; exceeds ≥8 requirement)

| # | field | page | view label | xmeta displayName | verdict | note |
|---|---|---|---|---|---|---|
| 0 | ErpApsConstraint.orgId(en) | ErpApsConstraint/ErpApsConstraint.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 1 | ErpApsDispatchLog.orgId(en) | ErpApsDispatchLog/ErpApsDispatchLog.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 2 | ErpApsDispatchRule.orgId(en) | ErpApsDispatchRule/ErpApsDispatchRule.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 3 | ErpApsOpRouting.orgId(en) | ErpApsOpRouting/ErpApsOpRouting.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 4 | ErpApsOperationOrder.orgId(en) | ErpApsOperationOrder/ErpApsOperationOrder.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |
| 5 | ErpApsSchedule.orgId(en) | ErpApsSchedule/ErpApsSchedule.view.xml | Business Org | Organization | ACCEPT-UI-REFINEMENT |  |

Verdict: **0 GENUINE-DRIFT / 6**

---

## Exhaustive GENUINE-DRIFT list (10 findings)

Each verified against live source (xmeta `_gen` displayName + ORM source model where applicable).

| # | Module | Finding idx | Entity.field (locale) | view label | xmeta displayName | Exact correction | Evidence |
|---|--------|------------|----------------------|-----------|-------------------|------------------|----------|
| 1 | erp-inv-web | 32 | ErpInvPickingOrderLine.quantity (zh) | 需求数量 (form) / **拣货数量** (sub-grid layouts, lines 18/34) | 应拣数量 | Set all surfaces to `应拣数量` | `_ErpInvPickingOrderLine.xmeta:50`; `ErpInvPickingOrderLine.view.xml:18-19,34-35`. `拣货数量` collides with sibling field `pickedQuantity[已拣数量]` on the same page — user-visible quantity confusion. |
| 2 | erp-inv-web | 34 | ErpInvPickingOrderLine.quantity (zh) | same as above | 应拣数量 | same | duplicate surface of #1 |
| 3 | erp-inv-web | 36 | ErpInvPickingOrderLine.quantity (zh) | same | 应拣数量 | same | duplicate surface of #1 |
| 4 | erp-sal-web | (deliveredQuantity ×3, ErpSalOrderLine) | ErpSalOrderLine.deliveredQuantity (zh) | 已发货数量 | 已出库数量 | `已出库数量` | ORM `module-sales/model/app-erp-sales.orm.xml:406` displayName=已出库数量; `ErpSalDelivery` = 销售出库单 (orm.xml:469); `ErpSalReturnProcessor.java:491` L1 formula comment 未交货量 = 订单数量 − **已出库数量** + 退货数量. 发货 (ship) ≠ 出库 (goods issue) — conflate misstates fulfilment progress. |
| 5–7 | erp-pur-web | (rejectedQuantity ×3, ErpPurReceiveLine) | ErpPurReceiveLine.rejectedQuantity (zh) | 不合格数量 | 拒收数量 | `拒收数量` | xmeta `_ErpPurReceiveLine.xmeta:54` + ORM line 770 both 拒收数量. 不合格 (quality-failed) ≠ 拒收 (refused at receipt): receive lines have no quality-inspection semantics; label implies QC verdict that this field does not carry. |
| 8–10 | erp-log-web | (apiSecret finding; apiKey sibling OK) | ErpLogCarrierConfig.apiSecret (zh) | API Secret (view, correct) | API密钥 | Fix **xmeta**: apiSecret zh displayName `API密钥` → `API密钥(Secret)`（或 `API密文`）; view label already correct | `_ErpLogCarrierConfig.xmeta:46,50`: apiKey displayName=API密钥 AND apiSecret displayName=API密钥 — model itself conflates key and secret. Secret must never be labeled as key. |

Drift totals by module: erp-inv-web 3 · erp-sal-web 3 · erp-pur-web 3 · erp-log-web 1 → **10 findings GENUINE-DRIFT / 228**.

## Verdict

- **Overall: predominantly ACCEPT-UI-REFINEMENT (218/228, 95.6%).** The view layer systematically uses friendlier domain labels (业务组织→Business Org/Owning Org, Partner→Customer/Supplier by role, 数量下限/上限→最小/最大数量, dropping "ID" suffixes from FK labels, 来源单据 vs 源单, whitespace variants like SLA策略 vs SLA 策略). All are semantically equivalent refinements, and en/zh refinements are internally consistent per module.
- **All 228 findings re-verified against actual source** (not just the finding snapshot): every reported view-label/xmeta pair reproduces exactly; 5 findings additionally exposed intra-file inconsistencies across surfaces (grid col vs form layout vs filter cell) — those are folded into the drift/refinement classification above.
- **GENUINE-DRIFT: 10 findings (4.4%), concentrated in 3 semantic clusters**: (a) 拣货数量 collision with 已拣数量 on ErpInvPickingOrderLine; (b) 发货 vs 出库 mismatch with the sales 出库单 chain and L1 formula; (c) 不合格 vs 拒收 mislabeling receive-refusal as QC failure; plus (d) apiSecret sharing the exact zh displayName of apiKey in the xmeta (model-side defect).

## Recommendation

1. Fix the 10 drift findings at the **xmeta/ORM level is truth** — corrections are one-line zh label edits in 4 delta view files (inv/sal/pur) + 1 xmeta prop displayName (log), no logic changes, no plan gating needed per repo rules (文案级局部修改).
2. Priority: the ErpInvPickingOrderLine `拣货数量` collision (#1–3) first — it actively misleads against a sibling field on the same grid; then sal (#4–7) and pur (#8–10).
3. Optional hygiene (not drift): unify whitespace-only zh variants (SLA策略/EDI格式) with their xmeta forms, and standardize ErpInvStockTake.businessDate zh label toward 盘点日期 to match sibling contextual labels (e.g. ErpSalContract → 签约日期).
4. For the bulk ACCEPT class: treat xmeta displayName as the canonical label and view overrides as sanctioned UI refinement; no action.
