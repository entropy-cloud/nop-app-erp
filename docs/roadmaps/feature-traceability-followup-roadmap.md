# Roadmap：特性追溯 follow-up（traceability follow-ups）

> **Status**: active
> **来源**：feature-traceability-model-governance-roadmap（done，2026-12-21）收口总结的未修复发现 + 双独立子 agent 裁决残余，经协调会话自动排期登记。
> **验收权威**：各行 Owner / Deliverable 所指；不在本文件复述业务规则。

## Work Item Status

### M1 特性裁决与缺口补齐

- [ ] WI-T1 裁决残余 2 条：SAL-USECASE-007（用例规格文档注册为特性的登记语义）与 SAL-WIZARD-010（跨域归属：owner-doc 为 crm/cpq.md、sal 侧零锚点，候选迁移 crm 登记表）——均 adj-a/adj-b 2026-12-21 双裁决 HOLD，登记表 adjudication 字段在案。 Owner: `docs/requirements/features/sal.features.yaml` Deliverable: 2 行 status 裁决 + 归属调整
- [ ] WI-T2 缺口特性补实现与测试：INV-AUDIT-007（设计态，audit-snapshot-cycle-count.md；实现面 snapshot 已有 TestErpInvSnapshotAndStockCheck 雏形）、SAL-USECASE-007、SAL-WIZARD-010（依赖 T1 归属裁决）。 Owner: `docs/requirements/features/` Deliverable: 三特性 full 覆盖（feature-coverage.json none=0）

### M2 一致性发现治理（数据源：kms consistency-report.json 2912 findings）

- [ ] WI-T3 MC-01 label-mismatch 1903 条分域治理：以 xmeta displayName 为权威或确认 view 覆盖合法（分批 per-domain）。 Owner: `module-*/erp-*-meta` Deliverable: MC-01 error/warn 归零或逐条裁定登记
- [ ] WI-T4 MC-01 unknown-view-field 78 条（custom="true" UI 字段）裁定：合法 UI-only（登记白名单）vs 应入 xmeta。 Owner: `tools/check-model-consistency.mjs` severityPolicy Deliverable: 白名单/迁移清单
- [ ] WI-T5 MC-05 CRUD 表单矛盾 823 条治理：add/edit 表单展示 insertable/updatable=false 审计字段的分域清理（161 error 优先）。 Owner: `module-*/erp-*-web` Deliverable: error 归零
- [ ] WI-T6 84 条 dangling ext:dict refs（erp/doc-status、wf/approve-status 等占位/未定义字典）补齐或替换（kms gap-registry 已回链 field 级）。 Owner: `module-*/model/*.orm.xml` Deliverable: danglingDictRefs=0（ORM 保护区，plan-first + 按保护区表）

## 关联

- 上游：`feature-traceability-model-governance-roadmap.md`（done）；kms `model-knowledge-ingestion-roadmap.md`（M-K 系列已交付）
