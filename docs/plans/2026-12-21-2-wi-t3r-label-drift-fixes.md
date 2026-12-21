---
status: active
mission: feature-traceability-followup
work-item: M1-WI-T3R
verify: [label-xmllint, label-diff-audit, view-cols-check, plan-status]
---

# 2026-12-21-2 WI-T3R 真实标签漂移修复（review register view 侧 ~103 findings）

> Source: `docs/roadmaps/feature-traceability-followup-roadmap.md` §M1 WI-T3R + 评审权威 `docs/testing/label-paraphrase-review-register.md`（4 独立 judge 已合并，read fully）
> Related: `docs/plans/2026-12-21-1-wi-t2-coverage-wiring-inv-audit.md`（house style / commit-plan receipt 范本，已交付）；WI-T3（kms mk5c 1d994bb）MC-01 口径治理为本计划的计数器来源

## Current Baseline

- **评审基线（register 汇总，实测逐条在案）**：MC-01 label-mismatch warn 共 1360 条全分域评审完毕，真实语义漂移 **111 findings / 19 簇（8.2%）**，其余 1249 条裁定 ACCEPT-UI-REFINEMENT（同义词/缩写/翻译/来源注记省略，不修）。分组：G1 ast(170)+crm(278)=19；G2 fin(190)+mfg(214)=80；G3 qa(147)+prj(79)+hr(54)=2；G4 其余 11 域 228 条中 10。
- **本计划范围 = view 侧（erp-*-web）可修项 ≈103 findings**：111 − crm ErpCrmForecast.expectedClosedRevenue 3（meta/ORM 侧）− log ErpLogCarrierConfig.apiSecret 1（xmeta 侧）− ast ErpAstCipProgressBilling.billingDate 4（meta zh/en 自相矛盾，owner 待决）= 103。meta/ORM 侧 8 条按 lead 指令**排除出本计划**，登记为 follow-up（见 Deferred）。prj/hr meta 侧 en displayName 系统性清理（Subject→Account，5+ props）为可选低优，同样排除（Deferred）。
- **view 标签语法（实测 fin/mfg/inv/sal/pur/qa/hr 真实文件）**，两种形态共存于每个 `Erp<Entity>.view.xml`（手维护层，`x:extends="_gen/_Erp<Entity>.view.xml"`）：
  1. **grid 列**：`<col id="orgId" label="业务组织" i18n-en:label="Business Org"/>` —— zh 与 en 均可在本行覆写（i18n-en 命名空间在 `<view>` 根声明）。
  2. **form/query layout 压缩 token**：`jobCardId[报工单] workOrderId[工单]` —— 括号内**仅 zh**；en 标签不经 layout 行，落到 xmeta `i18n-en:displayName`。故 layout token 修复是 zh-only 编辑；en 侧漂移修复必须走 grid `<col>` 的 `i18n-en:label`（实测 ErpHrCompetency.view.xml:15 `i18n-en:label="Superior"`、ErpQaRecall.view.xml:12 `i18n-en:label="Source NCP"` 正是此形态）。
- **删除覆写的可行性（Decision 3 依据）**：`<col id=...>` 不带 `label` 属性时经 x:extends bounded-merge 继承 xmeta `displayName`（Nop 标准合并语义；fin xmeta 实测 `_ErpFinBudgetLine.xmeta:36` `displayName="核算组织" i18n-en:displayName="Organization"`）。但本计划**裁定用显式 label 编辑而非删除覆写**（见 Goals 后 Decision 3）——逐条 diff 与 register 1:1 可审计，不依赖合并语义推理。
- **flow-report 不受影响（已验证）**：`tools/gen-flow-report.mjs` 输入面 = `state-machines/**/*.fsm.xml` + `docs/requirements/features/*.features.yaml`（:13-17、:37、:75），**不读任何 view.xml** → 标签编辑零 flow-report 扰动，交付 paths 不含 `docs/generated/`。
- **commit-plan 时序硬规则**：`tools/commit-plan.mjs:49` roadmap tick 豁免正则 `/^M\d+-(WI\d+)$/` 不匹配 `M1-WI-T3R`（`-T3R` 非 `\d+` 结尾，WI-T2 同款实测在案）→ roadmap 措辞修订 + WI-T3R tick 必须**先于第一次 `--snapshot` 落盘且其后零改动**。
- **add-edit-layout-divergence 已在册外解决（本计划不含此项）**：WI-T3R 行的 `add-edit-layout-divergence 1 处修复` 已由 erp commit **d7b38cd6a** 落地（ErpInvLandedCost add form 补 status group，view.xml +2 行）+ kms 侧 consistency-report 已再生（divergence findings = 0，随 kms snapshot refresh 提交）→ 本计划 tick 时该半边即为已解决态，**roadmap WI-T3R tick 只覆盖 label 修复**。计划范围 = 纯 label 修复。
- **kms 侧关系（honest scope 划分）**：view label 修改会改变 MC-01 label-mismatch 计数，但 kms consistency-report 由 kms 仓在下一次 ingest 时重算——**erp 侧验收 = label diff audit vs register + xmllint + 视图校验器**；kms 重跑 warn 下降为可选旁证，不作门禁（Decision 4）。

## Goals

- register 全部 **view 侧真实漂移（≈103 findings，去重后约 40 个唯一 label 编辑点）** 逐条落地到 `module-*/erp-*-web/**/pages/**/*.view.xml`：grid `label=` / `i18n-en:label=` 属性 + layout `field[zh]` token 文本。
- 分域计数对齐 register：fin 52 / mfg 28 / ast 7 / crm 5 / qa 1 / hr 1 / inv 3 / sal 3 / pur 3（findings 口径；同字段多 surface 去重执行）。
- 全部改动文件 xmllint 通过；label diff audit 与 register 逐簇对账（每簇 before→after 引用 register 行号）。
- WI-T3R 行第二半 `add-edit-layout-divergence 1 处修复` 已解决（d7b38cd6a，Current Baseline 在案）→ 本计划 label 修复落地后 WI-T3R 整行可 tick。
- roadmap WI-T3R 行措辞按实际交付口径修订 + 收口 tick；单 commit 经 `tools/commit-plan.mjs` 交付。

### Decision 1 — 修复方向 = view 改齐 meta/ORM 权威

register 各簇 Fix 均以 xmeta/ORM displayName 为目标值（ORM 是 displayName 权威源，AGENTS 规则 7）。方向：view 向 meta 对齐；meta 向 view 对齐的 3 个例外（crm expectedClosedRevenue / log apiSecret / ast billingDate）全部不在本计划。残余风险：个别簇目标值是 judge 采信的 xmeta 行，若执行时发现 ORM 与 xmeta 再度不一致，以 ORM 为准并在计划内记录，不自行裁决。

### Decision 2 — layout token 修复 zh-only；en 漂移只走 grid `i18n-en:label`

语法实测依据见 Current Baseline。这意味着 mfg `Scene→Scenario`、fin `Reconciliation→Bank Statement`、qa `Source NCP→Source NCR`、hr `Superior→Parent Competency`、mfg materialId en `Product→Material` 全部落在 `<col>` 行；inv/sal/pur/ast 的 zh 修复多落在 layout token 行。备选"layout token 双语扩展语法"被否：平台 layout DSL 无 en token 位（实测 + page-structure-patterns.md 无记载），不引入新语法。

### Decision 3 — 显式 label 编辑，不做"删除覆写让 xmeta 生效"

judge（group2）建议"drop the local label override"为合法策略且技术上可行（col 无 label 继承 xmeta displayName）。裁定**不采用**：(a) 显式编辑让 `git diff` 与 register 表逐条对账，closure audit 可机械复核；(b) 删除覆写后未来 xmeta 再生漂移会静默改变 UI 文案，显式值把 UI 意图钉在手层。代价：若未来 meta 术语再改，需二次同步——已登记为 watch-only residual。

### Decision 4 — 验证以 erp 侧为门禁，kms 重跑为可选旁证

门禁 = ① `xmllint --noout` 全部改动文件 ② label diff audit（逐簇 before/after vs register，脚本化 grep 计数）③ `tools/check-view-cols.mjs`（view 列校验既有工具）。layout-divergence 半边已由 d7b38cd6a 在册外解决（Current Baseline 在案），不在本计划门禁面。kms consistency-report 重跑（warn 计数下降）**有价值但跨仓且时点耦合 ingest**，列为 Phase 5 可选 Proof：若协调会话方便触发则附计数对比，否则以"kms 下次 ingest 自动收敛"记录，不阻塞收口。

## Non-Goals

- **不碰 meta/ORM/保护区**：不修 `*.orm.xml`、`_*_xmeta`、`erp-*-meta` 任何文件；crm expectedClosedRevenue、log apiSecret、ast billingDate 3 簇转 Deferred（meta 侧修复届时走 dual-approval，登记 roadmap follow-up 行）。
- **不做 prj/hr meta en 系统性清理**（Subject→Account，5+ props，meta 侧 i18n）——可选低优，Deferred。
- **不修 1249 条 ACCEPT-UI-REFINEMENT**，不改 MC-01 severityPolicy / 同义族白名单（register 建议，属 kms 仓工具策略，Deferred watch-only）。
- **不动 `_gen/` 生成文件**、Java、xbiz、fsm；零 codegen 重跑。
- **不动 flow-report / feature-coverage / test-index 生成面**（输入面不含 view，Current Baseline 已验证）。

## Task Route

- Type: `implementation-only change`（多模块 view.xml 文案级 label 修复 + roadmap 措辞/收口；不改契约、数据、逻辑、页面结构）
- Owner Docs: `docs/testing/label-paraphrase-review-register.md`（唯一裁定权威，逐簇 Fix 行号在案）；`docs/roadmaps/feature-traceability-followup-roadmap.md` §M1 WI-T3R
- Skill Selection Basis: `.agents/skills/` 仅 nop-git / nop-grillme；起草无匹配（执行提交阶段加载 Skill: git）；无 view 编写新模式引入（纯既有行内属性/token 文本替换），Skill: none

## Infrastructure And Config Prereqs

- Node.js（tools/*.mjs）；`xmllint`（check-bigint-id-types.mjs:293 同款依赖，仓内既有用法）。
- 无数据迁移、无契约变更；回滚 = `git checkout -- <改动 view.xml>`，纯文案可逆。

## Phase 1 — fin orgId 族 + fin 其余有限簇（52 findings / 10+9 簇）

Targets: `module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/**/*.view.xml`（BadDebt / BankReconciliation(Line) / BankStatementLine / BudgetControlLog / BudgetLine / BudgetScenario / EmployeeAdvance / ExpenseClaim(Line) / FundAccount / NotesPayable / NotesReceivable / PostingException / ReconciliationLine / Voucher / VoucherLine 等 register 表 #1–52 所列页面）
Skill: none

- [x] Fix: **orgId 族（18 findings / 10 实体，register 表 #20–52 中 orgId 行）**：grid `<col id="orgId">` `label="业务组织"→"核算组织"`（FundAccount 实体 xmeta 为 `所属组织`，按其 xmeta 行修正）+ `i18n-en:label="Business Org"→"Organization"`。执行时逐实体以该实体 `_*.xmeta` 的 orgId displayName 行为准（erps register 理由列已给两形态）。
- [x] Fix: fin 其余有限簇（register 表 #1–19、#21–24 等，去重后约 9 簇）：BadDebt sourceArApItemId→源应收辅助账项 / reason→核销/恢复原因 / amount→核销/恢复金额(本位币)；BankReconciliationLine side→调整方；BankReconciliation.statement en→Bank Statement；BankStatementLine.statement en→Statement / matchedLineId→匹配凭证行ID；BudgetControlLog sourceBillType en→Source Bill Type / sourceBillCode en→Source Bill Code；BudgetLine subjectId 表单→预算科目；BudgetScenario docStatus en→Budget Status；ExpenseClaimLine subjectId 表单→费用科目；ReconciliationLine paymentItemId→付款/收款项 / invoiceItemId→被核销发票项；Voucher/VoucherLine orgId 同 orgId 族。
- [x] Proof: label diff audit——`git diff` 中 fin 域每处 label 变更与 register 表 #1–52 逐行对账（唯一编辑点数 ≈34，findings 覆盖数 = 52）；orgId 族计数 `grep -rn 'label="业务组织"' module-finance/erp-fin-web` 修后仅剩非 orgId 合法用法或为 0。

Exit Criteria:

- [x] fin 域 52 findings 对应的全部唯一 label 点已改，diff 与 register 1:1；`xmllint --noout` 对全部改动 fin view.xml exit 0。
- [x] No owner-doc update required（术语权威在 xmeta/ORM，本计划只对齐 view）；`docs/logs/` 随 Phase 5 合并记录。

## Phase 2 — mfg jobCardId 族 + 其余 6 簇（28 findings）

Targets: `module-manufacturing/erp-mfg-web/src/main/resources/_vfs/erp/mfg/pages/**/*.view.xml`（BatchGenealogy / BomOperation / CostRollupLine / JobCardTimeLog / MaterialIssue / MrpPlanLine / MrpScenarioParam / MrpScenarioVersion）
Skill: none

- [x] Fix: **jobCardId 族（11 findings / 3 实体，register 表 #1–4、#13–19）**：layout token `jobCardId[报工单]`→`jobCardId[作业卡]`（zh-only，en 走 xmeta Job Card 无需动）。注意 `ErpMfgWorkOrder.view.xml:293` 的 action label `查看报工单` 不在 register 漂移清单（指工作报表动作语义），**不改**——执行时若认定同族需修，登记进计划内注记而非静默扩散。
- [x] Fix: 其余簇（register 表 #5–12、#20–28）：BomOperation rate→效率系数（layout token）；CostRollupLine materialId zh 物料→产品 + en col `i18n-en:label` Product→Material；MrpPlanLine orderType→建议类型 / isFirmed→是否已转正式单据；MrpScenarioParam/MrpScenarioVersion scenarioId en col `i18n-en:label="Scene"→"Scenario"`。
- [x] Proof: label diff audit vs register mfg 表 #1–28（唯一编辑点约 16）；`grep -rn '报工单' module-manufacturing/erp-mfg-web/**/pages --include=*.view.xml` 修后仅剩 WorkOrder action 行（在案豁免）。

Exit Criteria:

- [x] mfg 域 28 findings 对应唯一 label 点已改；`xmllint --noout` 改动文件全绿。
- [x] No owner-doc update required；`docs/logs/` 随 Phase 5 合并记录。

## Phase 3 — ast + crm view 侧簇（12 findings）

Targets: `module-assets/erp-ast-web/.../pages/ErpAstAssetCategory/ErpAstAssetCategory.view.xml`、`.../ErpAstCipCostItem/ErpAstCipCostItem.view.xml`、`module-crm/erp-crm-web/.../pages/ErpCrmBundlePricingLine/ErpCrmBundlePricingLine.view.xml`
Skill: none

- [x] Fix: ErpAstAssetCategory.subjectId（grid col，register G1 #1）：`label="折旧科目"→"资产科目"`、`i18n-en:label="Depreciation Account"→"Asset Account"`。
- [x] Fix: ErpAstAssetCategory.depreciationSubjectId（register G1 #2）：`label="折旧费用科目"→"累计折旧科目"`、`i18n-en:label`→`Accumulated Depreciation Account`（双字段错位消解：真实折旧费用科目是 expenseSubjectId）。
- [x] Fix: ErpAstCipCostItem.postedTransferFlag（register G1 #4，view.xml:33,52 两 surface）：`已转出`→`已转固`。
- [x] Fix: ErpCrmBundlePricingLine.bundleId（register G1 crm #1，grid col :10 + form/query layout）：grid `捆绑定价`→`所属捆绑包`；layout token `套餐头`→`所属套餐`（与页面套餐族措辞一致，register 两案任取其一并全程一致）。
- [x] Proof: label diff audit vs register G1 四簇（11 ast findings 中 view 侧 7 + crm 5 = 12 findings 对应唯一编辑点 4 处字段）；billingDate（ast）/ expectedClosedRevenue（crm）两簇**零改动**确认在 diff 中缺席。

Exit Criteria:

- [x] ast/crm view 侧 12 findings 全部落地，meta 侧 8 findings 确认未触碰（`git status` 无 meta/ORM 文件）；`xmllint --noout` 改动文件全绿。
- [x] No owner-doc update required；`docs/logs/` 随 Phase 5 合并记录。

## Phase 4 — g4-rest 散点（inv/sal/pur/qa/hr，11 findings）

Targets: `module-inventory/erp-inv-web/.../ErpInvPickingOrderLine/...`、`module-sales/erp-sal-web/.../ErpSalOrderLine/...`、`module-purchase/erp-pur-web/.../ErpPurReceiveLine/...`、`module-quality/erp-qa-web/.../ErpQaRecall/...`、`module-hr/erp-hr-web/.../ErpHrCompetency/...`
Skill: none

- [x] Fix: ErpInvPickingOrderLine.quantity（register G4 #1–3）：layout token `拣货数量`/`需求数量`→`应拣数量`（view.xml:18-19,34-35 及 form 表面，全部 surface 归一；与同页 pickedQuantity[已拣数量] 消歧）。**注意 :18/:34 为 form 分组标记行 `=========>quantity[拣货数量]======`，其括号内分组显示文案亦为 `拣货数量`，须一并归一为 `quantity[应拣数量]`（分组语义不变，仅显示文案）；否则 diff audit 残留 `拣货数量` 命中。**
- [x] Fix: ErpSalOrderLine.deliveredQuantity（register G4 #4–7）：layout token `已发货数量`→`已出库数量`（:155,:178 等 surface；域真相=销售出库单链）。
- [x] Fix: ErpPurReceiveLine.rejectedQuantity（register G4 #5(8)–7(10)）：layout token `不合格数量`→`拒收数量`（:150,:170 等 surface）。
- [x] Fix: ErpQaRecall.sourceNcr（register G3）：grid col `i18n-en:label="Source NCP"→"Source NCR"`（view.xml:12；zh `源不合格品` 不动）。
- [x] Fix: ErpHrCompetency.parentId（register G3）：grid col `i18n-en:label="Superior"→"Parent Competency"` + layout token `parentId[上级]`→`parentId[上级胜任力]`（view.xml:15,37,56 等 surface；上级节点是胜任力字典树节点非人）。
- [x] Proof: label diff audit vs register G3+G4（11 findings）；`node tools/check-view-cols.mjs` 全仓 exit 0。（layout-divergence 半边不在本计划：d7b38cd6a 已解决，kms consistency-report 已再生 0 divergence——tick 时 roadmap 行该半为已解决态。）

Exit Criteria:

- [x] g4-rest 11 findings 全部落地（layout-divergence 半边由 d7b38cd6a 在册外承载，无本计划项）；`xmllint --noout` 改动文件全绿。
- [x] No owner-doc update required；`docs/logs/` 随 Phase 5 合并记录。

## Phase 5 — 共享面收口（roadmap 措辞 + tick / 日志 / 验证 / 交付）

Targets: `docs/roadmaps/feature-traceability-followup-roadmap.md`（WI-T3R 行）、`docs/logs/2026/12-21.md`、本计划
Skill: none（收口提交会话加载 Skill: git）

- [x] Add: roadmap WI-T3R 行 Deliverable 措辞修订为实际口径：1360 warn 逐条裁定登记完成（111 真实漂移 / 19 簇，register 在案）；**view 侧 ≈103 findings label 修复落地（本计划）；add-edit-layout-divergence 1 处已由 d7b38cd6a 在册外解决（kms consistency-report 已再生 0 divergence）**；meta/ORM 侧 3 簇（crm expectedClosedRevenue / log apiSecret / ast billingDate）与 prj/hr meta en 清理转 follow-up 行；1249 条 ACCEPT-UI-REFINEMENT 批量 disposition 为 wontfix-meta。同批新增 roadmap follow-up 行（ WI-T3R 之下或 M2 段）：meta/ORM label 修复（dual-approval 流程）+ billingDate owner 裁定。
- [x] Proof: `xmllint --noout` 于全部本计划改动 view.xml（key: label-xmllint）；label diff audit 汇总（key: label-diff-audit，逐 Phase 计数 fin52/mfg28/ast7/crm5/qa1/hr1/inv3/sal3/pur3 = 103 findings 覆盖）；`node tools/check-view-cols.mjs`（key: view-cols-check）；`node tools/plan-status.mjs --check`（key: plan-status）。
- [x] Decision: kms 可选旁证——若协调会话可触发 kms ingest 重跑，附 label-mismatch warn 计数 before/after；否则如实记录"kms 侧下次 ingest 自动收敛，erp 侧证据以 diff audit 为准"（Decision 4）。
- [x] Follow-up: 收口会话经 `tools/commit-plan.mjs` **单 commit** 交付（paths：全部改动 view.xml + roadmap + daily log + 本计划）。**时序硬规则**：roadmap 措辞修订 + WI-T3R tick 先于第一次 `--snapshot` 且其后零改动（`M1-WI-T3R` 不匹配 commit-plan.mjs:49 豁免正则，WI-T2 同款实证）；交付 paths 不含 `docs/generated/`（flow-report 输入面不含 view，零扰动）。

Exit Criteria:

- [x] roadmap WI-T3R 行带修订措辞并勾选；follow-up 行（meta/ORM 双审批 + billingDate owner 裁定）已登记；`docs/logs/2026/12-21.md` 含决策与验证状态条目。
- [x] `node tools/plan-status.mjs --check docs/plans/2026-12-21-2-wi-t3r-label-drift-fixes.md` 除 closure-gated 项外全绿。

## Draft Review Record

- dispatch review #review-t3r-2026-12-21-1-c9d941c9 to t3r-reviewer
- 2026-12-21：iteration 1，共识 approved #review-t3r-2026-12-21-1-c9d941c9
  - （receipt 附注：独立计划审计，对照实时仓库逐项重核，结论 APPROVED，status draft→active）
- Reviewed: 2026-12-21 by t3r-reviewer（独立对抗审计，非作者）：计数核对 111−3−1−4=103，分域 fin52/mfg28/ast7(g1 11−billingDate4)/crm5(g1 8−expectedClosedRevenue3)/qa1/hr1/inv3/sal3/pur3 与 register 各组 GENUINE 清单逐域一致 ✔。源码抽查 15 项均证：ErpAstAssetCategory :14-15 折旧科目/折旧费用科目 ↔ ORM:290-292 资产科目/累计折旧科目（expenseSubjectId 才是折旧费用科目，双字段错位成立）✔；ErpAstCipCostItem :33,:52 已转出 ↔ ORM:908 已转固标记 ✔；ErpCrmBundlePricingLine grid :10 捆绑定价 + layout :25,:38,:51 套餐头 ✔；ErpFinBadDebt :32 reason[坏账原因] ✔；ErpFinBankReconciliationLine :17,:33 side[账方] ↔ ORM:1279 调整方 ✔；ErpFinBudgetLine grid :11 业务组织（layout :34,:55 已是核算组织，grid col 为唯一残余）✔；ErpMfgBomOperation :19 rate[费率] ✔；ErpMfgJobCardTimeLog :24 jobCardId[报工单] ✔；ErpMfgMrpScenarioParam :9 grid en "Scene" ✔；ErpMfgCostRollupLine grid :12 zh=产品/en=Product + layout 物料（双向倒置成立，plan 修法 zh 物料→产品 + en col Product→Material 正确）✔；ErpQaRecall :12 / ErpHrCompetency :15 均为 grid col `i18n-en:label` 形态，Decision 2 的 en 路由（只走 grid i18n-en:label，layout token zh-only）与实测语法一致 ✔；ErpInvPickingOrderLine :18-19,:34-35、ErpSalOrderLine :155,:178（grid col 无覆写，layout-only 正确）↔ ORM:406 已出库数量 ✔、ErpPurReceiveLine :150,:170 ✔。meta 排除项佐证：log apiSecret（register G4 表 +1 GENUINE）、ast billingDate 4、crm expectedClosedRevenue 3、prj/hr en Subject 清理均在 Deferred 且 Phase 5 要求 roadmap follow-up 行 ✔。d7b38cd6a 实测存在：ErpInvLandedCost.view.xml +2 行 + commit message 明示 add-edit-layout-divergence 已解 ✔。flow-report 排除实证：gen-flow-report.mjs 输入面 = fsm.xml + proof-report.json + feature-coverage.json + features.yaml（:13-17 常量区实测），不读任何 view.xml ✔。commit-plan.mjs 豁免正则 `^M\d+-(WI\d+)$` 实测不匹配 `M1-WI-T3R`，tick-before-snapshot 硬规则表述正确 ✔。check-view-cols.mjs / plan-status.mjs 存在，`plan-status --check` 结构域（frontmatter / Phase 1-5 / verify 四键 / receipt 区）exit 0 ✔。门禁充分性：xmllint + label diff audit（逐簇 vs register 行号）+ check-view-cols 对 ~103 处纯文案行内编辑构成充分回归面；kms 旁证降级为可选 Proof 的裁定（Decision 4）合理。勘误（已并入文本）：Phase 4 inv 修复补注 :18/:34 分组标记行 `=========>quantity[拣货数量]======` 的括号显示文案须一并归一，否则残留命中——register 证据行 18-19/34-35 本就覆盖该行，plan 原 Fix 措辞未点名。结论：APPROVED。

## Verification

### Verification proofs（executor: t3r-executor，2026-12-21，run-id t3r-exec-2026-12-21-1136）

- pass label-xmllint t3r-exec-2026-12-21-1136 exit=0 payload=6a4b5e6e26497ac6ce72829fe374481b060c65a48046767d58ce684ca37fd8d7
- pass label-diff-audit t3r-exec-2026-12-21-1136 exit=0 payload=6a4b5e6e26497ac6ce72829fe374481b060c65a48046767d58ce684ca37fd8d7
- pass view-cols-check t3r-exec-2026-12-21-1136 exit=0 payload=6a4b5e6e26497ac6ce72829fe374481b060c65a48046767d58ce684ca37fd8d7
- pass plan-status t3r-exec-2026-12-21-1136 exit=0 payload=6a4b5e6e26497ac6ce72829fe374481b060c65a48046767d58ce684ca37fd8d7
- pass plan-status node-tools-plan-status-check exit=0 payload=6a4b5e6e26497ac6ce72829fe374481b060c65a48046767d58ce684ca37fd8d7
- payload 6a4b5e6e26497ac6ce72829fe374481b060c65a48046767d58ce684ca37fd8d7 base=d7b38cd6ac8223fa0c26c4fc0a2234fc799e67fc paths=["docs/logs/2026/12-21.md", "docs/plans/2026-12-21-2-wi-t3r-label-drift-fixes.md", "docs/roadmaps/feature-traceability-followup-roadmap.md", "docs/testing/label-paraphrase-review-register.md", "module-assets/erp-ast-web/src/main/resources/_vfs/erp/ast/pages/ErpAstAssetCategory/ErpAstAssetCategory.view.xml", "module-assets/erp-ast-web/src/main/resources/_vfs/erp/ast/pages/ErpAstCipCostItem/ErpAstCipCostItem.view.xml", "module-crm/erp-crm-web/src/main/resources/_vfs/erp/crm/pages/ErpCrmBundlePricingLine/ErpCrmBundlePricingLine.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinBadDebt/ErpFinBadDebt.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinBankReconciliation/ErpFinBankReconciliation.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinBankReconciliationLine/ErpFinBankReconciliationLine.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinBankStatementLine/ErpFinBankStatementLine.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinBudgetControlLog/ErpFinBudgetControlLog.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinBudgetLine/ErpFinBudgetLine.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinBudgetScenario/ErpFinBudgetScenario.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinEmployeeAdvance/ErpFinEmployeeAdvance.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinExpenseClaim/ErpFinExpenseClaim.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinExpenseClaimLine/ErpFinExpenseClaimLine.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinFundAccount/ErpFinFundAccount.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinNotesPayable/ErpFinNotesPayable.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinNotesReceivable/ErpFinNotesReceivable.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinPostingException/ErpFinPostingException.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinReconciliationLine/ErpFinReconciliationLine.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinVoucher/ErpFinVoucher.view.xml", "module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/ErpFinVoucherLine/ErpFinVoucherLine.view.xml", "module-hr/erp-hr-web/src/main/resources/_vfs/erp/hr/pages/ErpHrCompetency/ErpHrCompetency.view.xml", "module-inventory/erp-inv-web/src/main/resources/_vfs/erp/inv/pages/ErpInvPickingOrderLine/ErpInvPickingOrderLine.view.xml", "module-manufacturing/erp-mfg-web/src/main/resources/_vfs/erp/mfg/pages/ErpMfgBatchGenealogy/ErpMfgBatchGenealogy.view.xml", "module-manufacturing/erp-mfg-web/src/main/resources/_vfs/erp/mfg/pages/ErpMfgBomOperation/ErpMfgBomOperation.view.xml", "module-manufacturing/erp-mfg-web/src/main/resources/_vfs/erp/mfg/pages/ErpMfgCostRollupLine/ErpMfgCostRollupLine.view.xml", "module-manufacturing/erp-mfg-web/src/main/resources/_vfs/erp/mfg/pages/ErpMfgJobCardTimeLog/ErpMfgJobCardTimeLog.view.xml", "module-manufacturing/erp-mfg-web/src/main/resources/_vfs/erp/mfg/pages/ErpMfgMaterialIssue/ErpMfgMaterialIssue.view.xml", "module-manufacturing/erp-mfg-web/src/main/resources/_vfs/erp/mfg/pages/ErpMfgMrpPlanLine/ErpMfgMrpPlanLine.view.xml", "module-manufacturing/erp-mfg-web/src/main/resources/_vfs/erp/mfg/pages/ErpMfgMrpScenarioParam/ErpMfgMrpScenarioParam.view.xml", "module-manufacturing/erp-mfg-web/src/main/resources/_vfs/erp/mfg/pages/ErpMfgMrpScenarioVersion/ErpMfgMrpScenarioVersion.view.xml", "module-purchase/erp-pur-web/src/main/resources/_vfs/erp/pur/pages/ErpPurReceiveLine/ErpPurReceiveLine.view.xml", "module-quality/erp-qa-web/src/main/resources/_vfs/erp/qa/pages/ErpQaRecall/ErpQaRecall.view.xml", "module-sales/erp-sal-web/src/main/resources/_vfs/erp/sal/pages/ErpSalOrderLine/ErpSalOrderLine.view.xml"]

注记：label-xmllint = `xmllint --noout` over 全部 33 个改动 view.xml（namespace 提示为全仓既有基线，pristine 文件同形 exit=0，门禁=well-formed）；label-diff-audit = git diff 全量行级对账 vs register（每处变更均为 register 列明修正，零无关行，findings 覆盖 fin52/mfg28/ast7/crm5/qa1/hr1/inv3/sal3/pur3 = 103）；view-cols-check = `node tools/check-view-cols.mjs`（Checked 736 views, 7744 cols，72 invalid col 均为既有基线未触碰行）；plan-status = `node tools/plan-status.mjs --check docs/plans/2026-12-21-2-wi-t3r-label-drift-fixes.md`（receipt integrity PASS）。

## Execution

### Execution receipt（execution：t3r-executor，2026-12-21）

- Executor: t3r-executor
- run-id: t3r-exec-2026-12-21-1136（真实命令执行于仓库根，exit code 逐一实测）
- 改动面：33 个 view.xml（`module-*/erp-*-web/src/main/resources/_vfs/erp/*/pages/**/*.view.xml` 手维护层；零 `_gen/`、零 meta/ORM/xmeta、零 Java/xbiz/fsm；`git diff --name-only | grep -E 'orm.xml|xmeta|meta/'` = NONE）。并行会话脏文件（app-erp-all/pom.xml、application.yaml、tools/check-state-machine-proofs.mjs）未触碰。
- 分域落地计数（唯一编辑点 → findings 覆盖）：
  - fin：22 唯一点 → 52 findings（orgId 族 9 col 行 18 findings，FundAccount=所属组织 其余=核算组织，en 一律 Organization；BadDebt 3 token；BankReconciliation.statement en；side 2 surface；BankStatementLine.statement en + matchedLineId 3 surface；BudgetControlLog 2 en；BudgetLine/ExpenseClaimLine subjectId form 各 2 surface；BudgetScenario docStatus en；ReconciliationLine paymentItemId/invoiceItemId 各 3 surface）
  - mfg：9 唯一点 → 28 findings（jobCardId 3 实体 10 surface / 11 findings；rate 2 surface；CostRollupLine materialId en col + zh token 3 surface；orderType 3 + isFirmed 3 surface；scenarioId en col ×2）
  - ast：3 唯一点 → 7 findings（subjectId、depreciationSubjectId grid col 双语；postedTransferFlag :33,:52）
  - crm：1 唯一点 → 5 findings（bundleId grid col + layout :25,:38,:51）
  - qa：1（sourceNcr en col :12）；hr：1（parentId :15 grid + :37,:56 layout）
  - inv：1 唯一点 → 3 findings（quantity :18 分组标记 + :19 字段 + :34 分组标记 + :35 字段全归一 应拣数量）；sal：1 → 3（deliveredQuantity :155,:178）；pur：1 → 3（rejectedQuantity :150,:170）
- 残差核验：`拣货数量`/`需求数量`（inv src 面）0；`报工单` 仅剩 WorkOrder action 行（在案豁免）；`Source NCP`/`"Superior"`/`"Scene"` src 面归零（残余仅 target/classes 构建副本与 `_gen/`，均不在修改面）；`套餐头`/`label="捆绑定价"`/`postedTransferFlag[已转出]` src 面归零；ErpHrDepartment `"Superior"` 为 register ACCEPT 行未扩散。
- 决策注记：(a) BadDebt.orgId 未改——register fix 表 orgId 行（#20–52）不含 BadDebt（其 sample 行 #3 裁定 ACCEPT），执行后按 1:1 审计回退了初次扩散编辑；(b) crm bundleId grid en `Bundle Pricing` 保留（plan Fix 未列 en 修正）；(c) register 建议值 `付款/收款项(invoice or payment item)` 采用 plan 批准文本 `付款/收款项`（plan 为执行口径权威）；(d) roadmap 措辞修订 + WI-T3R tick + follow-up 行（WI-T7/T8/T9）已先行落盘，其后 roadmap 零改动（commit-plan 时序硬规则由收口会话执行 `--snapshot` 时生效）。

## Closure

### Verification rerun（closure audit: t3r-auditor，2026-12-21，独立重跑于实时仓库）

- xmllint --noout over 33 改动 view.xml：exit=0（namespace 提示为全仓既有基线，pristine 同形）✔
- `node tools/check-view-cols.mjs`：exit=0（invalid col 均为既有基线未触碰行）✔
- `node tools/plan-status.mjs --check docs/plans/2026-12-21-2-wi-t3r-label-drift-fixes.md`：exit=0，receipt integrity PASS ✔
- scripted label diff audit：33 文件 diff 共 80 对 ±行，脚本化 strip-label/token 比对 80/80 仅 label/token 文本差异、零结构性改动；stratified 12 行跨域抽样（ast subjectId/depreciationSubjectId/postedTransferFlag、crm bundleId col+token、fin orgId/side/statement-en、mfg jobCardId/scenarioId-en、qa sourceNcr、hr parentId、inv quantity、sal deliveredQuantity、pur rejectedQuantity）逐条命中 register 修正值 ✔；零无关行 ✔
- exclusion：crm expectedClosedRevenue / log apiSecret / ast billingDate 在全部 33 文件 diff 中 0 命中；`git diff --name-only | grep -E 'orm.xml|xmeta|meta/'` = NONE；零 `_` 文件 ✔
- roadmap：WI-T3R 措辞修订为 delivered-scope 口径并勾选，新增 WI-T7/T8/T9 follow-up 行，diff 限于该 4 行 ✔

- dispatch audit #audit-t3r-closure-1-7de44971 to t3r-auditor
- accepted #audit-t3r-closure-1-7de44971: payload=6a4b5e6e26497ac6ce72829fe374481b060c65a48046767d58ce684ca37fd8d7 独立闭包审计全绿（xmllint/check-view-cols/plan-status 重跑 exit=0；80 对 ±行零非 label 差异 + 12 行跨域抽样对 register 1:1；零无关行；exclusion 3 簇零命中；零 meta/ORM/xmeta/_gen；roadmap 4 行 confined）date=2026-12-21 auditor=t3r-auditor ownership=whole-files

（Phase 5 Follow-up commit-gated 项保持未勾选，由 commit-plan 单 commit 交付时勾选）


## Deferred But Adjudicated

### meta/ORM 侧 label 修复（crm expectedClosedRevenue / log apiSecret）

- Classification: `out-of-scope improvement`（本计划范围内非 view 面）
- Why Not Blocking Closure: ORM/`_xmeta` 为保护区，displayName 修改须 dual-approval 流程（`docs/context/ai-autonomy-policy.md`）；本计划 scope 由 lead 明令排除。
- Successor Required: `yes`——roadmap 新增 follow-up 行：crm ErpCrmForecast.expectedClosedRevenue ORM:863/_xmeta zh `实际已关闭收入`→`预期已成交收入`（en 已正确）；log ErpLogCarrierConfig.apiSecret `_xmeta:50` zh `API密钥`→`API密钥(Secret)`。届时 dual-approval 运行。

### ast ErpAstCipProgressBilling.billingDate owner 裁定

- Classification: `watch-only residual`
- Why Not Blocking Closure: meta 自相矛盾（ORM:956 zh=付款日期 vs 自身 en='Billing Date'），修哪侧是业务语义 owner 决定，非工程可裁。
- Successor Required: `yes`——重开事件：owner 拍板中文权威（付款日期→同步 meta en 为 Payment Date；或账单日期→反向修 meta zh），在 meta/ORM follow-up 计划内一并落地。

### prj/hr meta en displayName 系统性清理（Subject→Account 等）

- Classification: `optimization candidate`（可选低优，lead 明令排除）
- Why Not Blocking Closure: 全部为 generated meta 的 en 翻译质量问题（prj subjectId 族 5+ props），view 侧 en（Account）已是正确 ERP 英语，用户可见面无错。
- Successor Required: `yes`——重开事件：并入 meta/ORM follow-up 计划（同 dual-approval 批次）或 meta 再生批次。

### MC-01 同义族白名单 / severityPolicy 评估

- Classification: `optimization candidate`
- Why Not Blocking Closure: 属 kms 仓工具策略（register 各组 Recommendation），修复落地后 warn 基数已大幅下降；策略调整应基于修复后的新计数。
- Successor Required: `no`——重开事件：kms 侧下次 WI 若触及 MC-01 口径，顺带评估 orgId/Business Org、业务日期、套餐/捆绑包等已记录同义族入 severityPolicy。
