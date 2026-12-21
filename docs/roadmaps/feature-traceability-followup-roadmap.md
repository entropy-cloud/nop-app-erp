# Roadmap：特性追溯 follow-up（traceability follow-ups）

> **Status**: active
> **来源**：feature-traceability-model-governance-roadmap（done，2026-12-21）收口总结的未修复发现 + 双独立子 agent 裁决残余，经协调会话自动排期登记。
> **验收权威**：各行 Owner / Deliverable 所指；不在本文件复述业务规则。

## Work Item Status

### M1 特性裁决与缺口补齐

- [x] WI-T1 裁决残余 2 条（2026-12-21 完成三次独立裁决）：SAL-USECASE-007 → deprecated（judge-2/3 多数：规格索引非特性，UC 行为被 7 条具体行全覆盖，judge-1 少数 ACCEPT 记录在案）；SAL-WIZARD-010 → deprecated + 迁移 CRM-CPQ-001（crm.features.yaml，双 judge 一致；实现面全在 module-crm）。 Owner: `docs/requirements/features/sal.features.yaml` Deliverable: 2 行 status 裁决 + 归属调整
- [x] WI-T2 缺口特性补实现与测试：INV-AUDIT-007（设计态，audit-snapshot-cycle-count.md；实现面 snapshot 已有 TestErpInvSnapshotAndStockCheck 雏形）、CRM-CPQ-001（实现/单测已在 module-crm，需 MODULE_DIRS 扩 crm + feat:featId 锚点 + test-index 标注后方可 full；SAL-USECASE-007 已 deprecated 移出缺口面）。 Owner: `docs/requirements/features/` Deliverable: 缺口特性实现侧锚点接线完成，feature-coverage.json none=0（CRM-CPQ-001 / INV-AUDIT-007 均 impl-only——测试面为存量无 TC 标记，规范零存量改造，full 需未来新测试承载 TC）；周期盘点（CycleCountTask）实现维持 owner doc 触发条件门控（真实业务需求 + ABC 数据就绪），不在本 WI 实现面

### M2 一致性发现治理（数据源：kms consistency-report.json；T3~T5 已按双 judge 共识完成口径治理，kms mk5c 1d994bb）

- [x] WI-T3R 残余评审（数据支撑：consistency-report 计数器）：非 substring paraphrase 1360 warn 全分域逐条裁定登记完成（docs/testing/label-paraphrase-review-register.md：111 真实语义漂移 / 19 簇，8.2%；其余 1249 条 ACCEPT-UI-REFINEMENT 批量 disposition 为 wontfix-meta）；view 侧 ≈103 findings label 修复已落地（fin 52 / mfg 28 / ast 7 / crm 5 / qa 1 / hr 1 / inv 3 / sal 3 / pur 3，xmllint + label diff audit vs register 1:1 + check-view-cols 全绿）；add-edit-layout-divergence 1 处已由 erp commit d7b38cd6a 在册外解决（kms consistency-report 已再生 0 divergence）；meta/ORM 侧 3 簇（crm expectedClosedRevenue / log apiSecret / ast billingDate）与 prj/hr meta en 清理转 follow-up（见 M2-WI-T7/T8/T9）。 Owner: `module-*/erp-*-meta|web` Deliverable: 逐条裁定登记（评审批次）+ view 侧 label 修复（plan docs/plans/2026-12-21-2-wi-t3r-label-drift-fixes.md）
- [ ] WI-T7 meta/ORM label 修正（双批准）：crm ErpCrmForecast.expectedClosedRevenue ORM:863/_xmeta zh `实际已关闭收入`→`预期已成交收入`（en 已正确）；log ErpLogCarrierConfig.apiSecret `_xmeta:50` zh `API密钥`→`API密钥(Secret)`。保护区 displayName 修改，须 dual-approval 流程（`docs/context/ai-autonomy-policy.md`）。 Owner: `module-crm/model` · `module-log/erp-log-meta` Deliverable: 双批准下的 meta/ORM zh displayName 修正
- [ ] WI-T8 ast ErpAstCipProgressBilling.billingDate owner 裁决：ORM:956 zh=付款日期 vs 自身 en='Billing Date' 元数据自相矛盾，修哪侧由业务语义 owner 拍板（付款日期→同步 meta en Payment Date；或账单日期→反向修 meta zh），裁决后并入 meta/ORM follow-up 批次落地。 Owner: owner 裁决 + `module-assets` Deliverable: 中文权威裁决 + meta 两侧一致
- [ ] WI-T9 prj/hr meta en displayName 系统性清理（可选低优）：generated meta en 翻译质量（prj subjectId 族 Subject→Account 等 5+ props）；view 侧 en 已是正确 ERP 英语，用户可见面无错，并入 meta/ORM follow-up 计划（同 dual-approval 批次）或 meta 再生批次。 Owner: `module-prj/erp-prj-meta` · `module-hr/erp-hr-meta` Deliverable: meta en displayName 与 view en 对齐

- [x] WI-T3 MC-01 label 口径治理（kms mk5c 1d994bb，双 judge 共识 POLICY-ADJUST）：同语言配对修复（跨语言 112 转计数-only 诊断）、substring 1163→info、真实 paraphrase 1360 warn 保留 + 每实体计数器（ErpAstAssetCategory 科目标签族等残余 → 残余评审 backlog 行）。 Owner: `tools/check-model-consistency.mjs`（kms） Deliverable: 口径修复 + 计数器在案
- [x] WI-T4 unknown-view-field 78 条全量核实：78/78 均带 custom="true"（约定文档 page-structure-patterns.md:243）→ 拆分 custom-view-field@info（36）+ 无标记 unknown-view-field 保持 error（43，当前全为 grid 侧真实信号）。 Owner: `tools/check-model-consistency.mjs`（kms mk5c） Deliverable: 代码拆分 + 计数器
- [x] WI-T5 MC-05 CRUD 表单矛盾治理（kms mk5c）：审计/系统列（1311 条 insertable=false&&updatable=false）→ audit-*-info@info；crud-insert/update-contradiction 归 0；readonly-mandatory 108 warn 保留（测量推翻 updatable=false 预判，诚实偏差在案）；新增 add-edit-layout-divergence 规则（真发现 1：ErpInvLandedCost）+ x:prototype 解析。 Owner: `tools/check-model-consistency.mjs`（kms） Deliverable: error 归零 + 分歧规则
- [x] WI-T6 84 条 dangling ext:dict refs → 全部裁定为假阳性（kms mk5d 58c4e46，双独立批准一致 + 独立闭包审计）：字典运行时经合并 VFS `/dict/<name>.dict.yaml` 解析（DictProvider），8 个名称全部存在（wf/approve-status 平台 nop-wf-meta；erp/doc-status 等 7 个仓内 dict.yaml，a5d0320cf）；零 ORM 改动（保护区未触碰）。ingest-orm 1.2.0 字典清单三源并集（orm 293 ∪ app VFS 300 ∪ platform 163），danglingDictRefs 84→0。 Owner: kms `tools/ingest-orm.mjs` Deliverable: danglingDictRefs=0 ✅

## 关联

- 上游：`feature-traceability-model-governance-roadmap.md`（done）；kms `model-knowledge-ingestion-roadmap.md`（M-K 系列已交付）
