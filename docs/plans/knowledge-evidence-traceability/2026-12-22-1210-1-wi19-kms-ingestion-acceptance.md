---
status: active
mission: knowledge-evidence-traceability
work-item: M6-WI19
verify: [kms-ingest, kms-query, traceability, plan-status]
---

# 2026-12-22-1210-1 WI19 KMS 摄取与检索验收

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M6 WI19（在 KMS 侧接入新对象类型，跑 ingest 与查询配方（按 feature 查用例/issue/证据、按 issue 查回归、按 run 查录屏），未解析锚点进 gap-registry；未通过不勾）
> Related: `docs/architecture/knowledge-export-envelope.md`（WI18 信封 schema）· `../nop-app-kms/docs/design/knowledge-surface-epistemics.md`（KMS 四通道契约）· `docs/generated/knowledge-export/`（WI18 导出物）

## Current Baseline

- **ERP 侧导出物已就绪**：`docs/generated/knowledge-export/` 含 6 族 JSON + manifest（834 objects，schemaVersion knowledge-export/v1，sourceCommit 050ea4f00…）。
- **KMS 侧**：`tools/ingest-annotations.mjs`、`ingest-model.mjs`、`ingest-orm.mjs`、`ingest-runtime.mjs` 已存在；`analyzed/erp-annotations/`、`erp-orm/`、`erp-model/` 先例格式为 model-package-v1。`analyzed/erp-knowledge/` 尚不存在（WI19 交付）。
- **KMS governance roadmap WI19 对应面**：KMS `nop-platform-knowledge-governance-roadmap.md` M1 WI1-WI3 已勾（knowledge object schema / producer adapters / lifecycle governance），但尚未含 ERP knowledge-export/v1 的专用 adapter。

## Goals

- 在 KMS 侧新建 `tools/ingest-knowledge-export.mjs`（消费 ERP `docs/generated/knowledge-export/` 的 manifest + 六族 JSON，验证 schema/provenance/hash/anchors/typedLinks，产出 `analyzed/erp-knowledge/`）。
- 验收查询配方：(a) 按 feature 查 TC/ISSUE；(b) 按 ISSUE 查回归 TC + evidence RUN；(c) 按 RUN 查归档录屏指针。查询走 KMS `knowledge-query` FTS5 或直接 JSON 遍历。
- 未解析锚点进 KMS `gap-registry`。
- 验收记录落 KMS `docs/testing/knowledge-ingestion-acceptance.md` + ERP 侧 `docs/analysis/` 记录指针。

### Decision 1 — KMS 侧新工具 vs 复用既有 ingest

新写 `ingest-knowledge-export.mjs`（不复用 ingest-annotations）：knowledge-export/v1 的 schema（含 anchors + typedLinks + canonical hash）与 annotations 的 model-package-v1 不同族。复用 KMS 通用模式（schema 验证 + FTS5 chunk + gap-registry）但不共享代码路径。

### Decision 2 — 跨仓写入

KMS 侧工具有权写 `../nop-app-kms/analyzed/erp-knowledge/`（C6 反向：KMS 对 ERP 只读，ERP 对 KMS 只读导出）。本 WI 在 KMS 仓新增文件并提交，不改 ERP 仓。

## Non-Goals

- 不做 KMS 全量 knowledge-query 服务化（deferred）；不修改 WI18 的导出 schema。

## Task Route

- Type: `cross-repo implementation change`（KMS 侧新增 + ERP 侧验收记录）
- Owner Docs: `../nop-app-kms/docs/roadmaps/nop-platform-knowledge-governance-roadmap.md` · `docs/architecture/knowledge-export-envelope.md`
- Skill Selection Basis: 无匹配技能；实现 `Skill: none`；提交 `Skill: git`。

## Infrastructure And Config Prereqs

- Node.js + KMS 仓 `tools/vendor/js-yaml.mjs`；保护区：KMS 仓（auto + dual-agent-approval）。

## Phase 1 — KMS ingest 工具与验收

Targets: `../nop-app-kms/tools/ingest-knowledge-export.mjs`, `../nop-app-kms/analyzed/erp-knowledge/`, `../nop-app-kms/docs/testing/knowledge-ingestion-acceptance.md`
Skill: none

- [x] Add: `ingest-knowledge-export.mjs`（schema 校验 + hash 重算 + FTS5 chunk + gap-registry 更新 + `analyzed/erp-knowledge/` 产出）。
- [x] Add: 验收文档（三条查询配方的实测记录 + gap-registry 更新 + counts）。
- [x] Proof: 三条查询配方各返回合理结果；未解析锚点进 gap-registry（如有）。

Exit Criteria:

- [x] `analyzed/erp-knowledge/` 存在且 schema/counts 正确。
- [x] 三条查询配方均返回合理结果。
- [x] 验收文档在案。

## Phase 2 — ERP 侧收口

Targets: `docs/analysis/2026-12-22-kms-knowledge-ingestion-acceptance.md`, `docs/logs/2026/12-22.md`
Skill: git

- [x] Add: ERP 侧分析记录（指针到 KMS 验收文档 + 查询结果摘要 + gap-registry 差异）。
- [x] Proof: ERP 侧记录与 KMS 侧验收一致；`check:traceability` exit 0。

Exit Criteria:

- [x] ERP 侧记录完成；`check:traceability` exit 0。
- [x] 日志有条目；`plan-status --check` 通过。

## Execution

- Executor: wi19-executor

## Draft Review Record

- dispatch review #review-20261222T1215-2026-12-22-1210-1-wi19-kms-ingestion-acceptance-1-f8a3d6b1 to wi19-reviewer
- 2026-12-22：iteration 1，共识 pass #review-20261222T1215-2026-12-22-1210-1-wi19-kms-ingestion-acceptance-1-f8a3d6b1

## Verification

- payload 18d68b4fc5734c25718cdfea5735ea480f54fb5d4ee50d073f689fd35a94a1d7 base=9eff5601cfa4203ede859aca0101637fb13c7c17 paths=["docs/analysis/2026-12-22-kms-knowledge-ingestion-acceptance.md","docs/architecture/knowledge-export-envelope.md","docs/logs/2026/2026-12-22.md","docs/plans/knowledge-evidence-traceability/2026-12-22-1210-1-wi19-kms-ingestion-acceptance.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md"]
- pass kms-ingest 20261222T2015 exit=0 payload=18d68b4fc5734c25718cdfea5735ea480f54fb5d4ee50d073f689fd35a94a1d7
- pass kms-query 20261222T2015 exit=0 payload=18d68b4fc5734c25718cdfea5735ea480f54fb5d4ee50d073f689fd35a94a1d7
- pass traceability 20261222T2015 exit=0 payload=18d68b4fc5734c25718cdfea5735ea480f54fb5d4ee50d073f689fd35a94a1d7
- pass plan-status 20261222T2015 exit=0 payload=18d68b4fc5734c25718cdfea5735ea480f54fb5d4ee50d073f689fd35a94a1d7

## Closure

- dispatch audit #audit-20261222T2020-2026-12-22-1210-1-wi19-kms-ingestion-acceptance-1-f2c4b7d9 to wi19-auditor
- accepted #audit-20261222T2020-2026-12-22-1210-1-wi19-kms-ingestion-acceptance-1-f2c4b7d9: live re-verification all green — ERP gates (doc-references/timeliness/code-anchors/garbled/check:traceability) exit 0, plan-status not delivery-ready only pending this audit; KMS ingest exit 0 violations=0 gaps=0 total=834; three recipes exit 0 with non-empty results (FIN-VOUCHER-001 → 9 TC + ISSUE-FIN-0005 + RUN-20261222T035614Z-flux; ISSUE-PUR-0001 → TC-PUR-0011 → RUN-20261222T035614Z-flux; RUN-20261222T035614Z-flux → report/registry pointers + 264 evidenced TC); analyzed/erp-knowledge counts DOC 392/FEAT 135/ISSUE 32/RUN 2/ANN 5/TC 268 = 834; KMS changes new-files-only, ERP roadmap WI19 still unticked, snapshot recomputed to identical payload. payload=18d68b4fc5734c25718cdfea5735ea480f54fb5d4ee50d073f689fd35a94a1d7 ownership=whole-files

## Deferred But Adjudicated

### 未解析锚点的 gap-registry 清理

- Classification: `watch-only residual`
- Why Not Blocking Closure: 未解析锚点如实进 gap-registry 是验收的一部分（发现≠缺陷）。
- Successor Required: `no`
- Reopen Trigger: 有消费方需要解析全部锚点时。
