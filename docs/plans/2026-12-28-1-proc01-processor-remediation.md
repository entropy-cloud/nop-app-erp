# Plan: PROC-01 processor-per-mutation 整改（roadmap WI2）

- Status: in-progress
- Date: 2026-12-28
- Roadmap: `docs/roadmaps/processor-per-mutation-remediation-roadmap.md` WI2
- 裁决台账: `docs/analysis/2026-12-28-proc01-adjudication.json`（HEAD `67780e794`）
- Skill: none（模式权威已读：`docs/architecture/processor-extension-pattern.md`、`docs/architecture/processor-per-mutation-exemption-registry.md`、`docs/analysis/per-mutation-processor-split-plan.md`）

## 范围

WI1 裁决 confirm-defect 的 **11 条 PROC-01**（PROC-03 镜像不产生独立代码改动）：

| # | subject | 模块 | 目标 Processor |
|---|---------|------|---------------|
| 1 | ErpCrmLeadBizModel.assignLead | module-crm/erp-crm-service | `ErpCrmLeadAssignLeadProcessor` |
| 2 | ErpCtContractBizModel.expireOverdueContracts | module-contract/erp-ct-service | `ErpCtContractExpireOverdueContractsProcessor` |
| 3 | ErpCtDocumentBizModel.archive | 同上 | `ErpCtDocumentArchiveProcessor` |
| 4 | ErpCtDocumentBizModel.archiveOverdueDocuments | 同上 | `ErpCtDocumentArchiveOverdueDocumentsProcessor` |
| 5 | ErpCtDocumentBizModel.purge | 同上 | `ErpCtDocumentPurgeProcessor` |
| 6 | ErpCtDocumentBizModel.purgeOverdueDocuments | 同上 | `ErpCtDocumentPurgeOverdueDocumentsProcessor` |
| 7 | ErpCtDocumentBizModel.setLegalHold | 同上 | `ErpCtDocumentSetLegalHoldProcessor` |
| 8 | ErpCtDocumentBizModel.submitOcrText | 同上 | `ErpCtDocumentSubmitOcrTextProcessor` |
| 9 | ErpCtRebateAgreementBizModel.activate | 同上 | `ErpCtRebateAgreementActivateProcessor` |
| 10 | ErpInvStockTakeLineBizModel.scanSave | module-inventory/erp-inv-service | `ErpInvStockTakeLineScanSaveProcessor` |
| 11 | ErpSalOrderBizModel.applyPricingRules | module-sales/erp-sal-service | `ErpSalOrderApplyPricingRulesProcessor` |

不改动：exempt-register 16 条（提议已记录，转人工登记裁决，AI 不代写 registry）；false-positive 1 条（`ErpCtContractBizModel.rejectTermination`，理由在台账）。

## 路线（Decision）

**D1 修复形态**：BizModel 保留唯一 `@BizMutation` 方法，`@Inject` 对应 per-mutation Processor，方法体改为一行委托（与 `ErpCtRebateAgreementBizModel.activate → runAccrualProcessor.runAccrual` 既有先例一致）。编排代码**逐字搬移**进 Processor（行为等价），BizModel 保留 `require*`/守卫 helper 若被多 mutation 共用（Processor 自带或回调 BizModel 公有 helper 时需评估依赖方向——默认 Processor 自包含，`requireAgreement`/`requireDocument` 等单用 helper 随迁）。

**D2 共享组件处置**：`TerritoryAssignmentEngine`、`ErpSalPricingRuleEngine`、`EmployeeAdvancePostingDispatcher`（非本批次）、OCR Registry 等**保留不动**——缺陷是 BizModel mutation 路径委托，移入 Processor 后委托链变为 Processor→共享引擎（引擎为纯计算/基础设施，与 `RunAccrualProcessor→RebateEngine` 先例同形）。

**D3 bean 注册**：每 Processor 在所属模块 `_vfs/erp/<short>/beans/app-service.beans.xml` 注册 `<bean id="FQCN" class="FQCN"/>`；`@Inject` 非 private 字段；字段名 `<method>Processor`。

**D4 批次**（每批独立验证、独立提交，开工前核对 git status 模块冲突）：
- Batch A：module-contract（8 条，#2-#9）
- Batch B：module-crm（#1）
- Batch C：module-inventory（#10）
- Batch D：module-sales（#11）
B/C/D 相互独立可并行；A 内部 CtDocument 六个 Processor 共享同一 BizModel，串行处理。

**D5 验证**：每批 `mvn -pl <module-dir> test`（如 `-pl module-contract/erp-ct-service`）全绿；全部批次后 `~/nop-ib/bin/ib-run check --paths <变更文件>` + KMS 侧 `npm run check:arch` 复核 PROC-01 下降（WI3）。

## 退出标准

- [x] 11 个 Processor 落地，BizModel 方法均为单行委托，无编排逻辑残留（2026-12-28，4 批次全落地；helper 处置：单用 helper 随迁，共用 helper BizModel 保留 + Processor 私有副本）
- [x] 每批模块测试全绿，无行为变更（搬移等价）：crm 199/199、contract 184/184（含唯一键 EAGER 预检等价修复，testSingleContractFailureIsolated）、inventory 49 类 0 失败、sales 332/332；聚合 `mvn -pl module-crm/erp-crm-service,module-contract/erp-ct-service,module-inventory/erp-inv-service,module-sales/erp-sal-service test` BUILD SUCCESS exit=0
- [ ] `docs/logs/` 记录；roadmap WI2 勾选（本条随提交完成）
- [ ] false-positive 条目理由已在台账（WI3 供 KMS 复核）

## 风险

- helper 随迁造成 BizModel 与 Processor 重复代码 → 仅单用 helper 迁移，共用 helper 保留 BizModel 并设为 public/protected 供 Processor 复用会引入反向依赖；若发生则以 Processor 自包含优先。
- `archiveOverdueDocuments`/`purgeOverdueDocuments` 循环调用同实体另一 mutation：Processor 内部直接调用对应 Processor（`archiveProcessor.archive(...)`），不再回调 BizModel，避免事务/代理语义歧义。
