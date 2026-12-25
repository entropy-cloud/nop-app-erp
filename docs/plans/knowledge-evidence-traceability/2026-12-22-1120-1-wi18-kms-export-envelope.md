---
status: active
mission: knowledge-evidence-traceability
work-item: M6-WI18
verify: [export-knowledge-self-test, export-knowledge, traceability, plan-status]
---

# 2026-12-22-1120-1 WI18 KMS 导出信封

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M6 WI18（把 FEAT/TC/ISSUE/RUN/ANN/DOC 导出为带 schema 版本、source commit、provenance、content hash、typed links、anchors 的知识对象信封；对齐 `knowledge-report-v1` 四通道与 KMS `model-check-ingestion` 契约；导出物落 KMS `analyzed/`，KMS 只读文件）
> Related: `docs/architecture/ai-annotation-protocol.md`（owner）· `../nop-app-kms/docs/design/knowledge-surface-epistemics.md`（KMS 四通道契约）· `../nop-app-kms/analyzed/erp-annotations/manifest.json`（KMS 摄取格式先例）

## Current Baseline

- **ERP 侧登记面已齐**（WI1–WI15 交付）：features 135 · TC 268 · ISSUE 32 · RUN 2 · ANN 5 · DOC 391。各登记表 schema 均为 `*​/v1` 信封。
- **KMS analyzed/ 已有先例格式**：`erp-annotations/manifest.json`（anchorRegistries/files/records）、`erp-orm/`（模型包）。本 WI 新增 `erp-knowledge/` 目录（KMS 只读文件）。
- **`docs/architecture/knowledge-export-envelope.md` 与 `tools/export-knowledge.mjs` 尚不存在**。

## Goals

- 新增 `tools/export-knowledge.mjs`：从 ERP 登记面读取 FEAT/TC/ISSUE/RUN/ANN/DOC 六族，输出 `docs/generated/knowledge-export/`（每族一个 JSON 文件 + manifest）。
- 每个知识对象带：`schemaVersion`（`knowledge-export/v1`）、`sourceCommit`（当前 HEAD）、`provenance`（登记表路径 + 行来源，canonical JSON 序列化 hex16）、`contentHash`（SHA-256 of canonical serialization）、`anchors`（登记表定义面锚点：FEAT→features.yaml 行 + owner-doc 路径；TC→test-cases.yaml 行 + test-index spec 路径；ISSUE→issues.yaml 行 + foundBy；RUN→registry 行 + manifest 路径；ANN→annotations.yaml 条目；DOC→doc-registry 行）、`typedLinks`（跨族引用，闭集 link types：`covers` FEAT→TC、`covered-by` TC→FEAT、`tracks` TC→ISSUE、`tracked-by` ISSUE→TC、`evidenced-by` TC→RUN、`evidence-for` RUN→TC、`annotates` ANN→{FEAT/entity/stateId}、`documented-in` DOC→FEAT；目标 id 语法复用 `docs/context/id-namespaces.md` 各族 Grammar；dangling link = 结构违规 exit 1）。
- 新增 `docs/architecture/knowledge-export-envelope.md`：信封 schema 唯一表述 + 四通道映射表 + adapter 声明。
- 导出物输出到 ERP 仓 `docs/generated/knowledge-export/`（KMS 侧自行同步 `analyzed/erp-knowledge/`，符合 C6 只读边界）。
- `--self-test` 故障注入 + `--check` 确定性校验；接入 `check:traceability`。

### Decision 1 — 导出物落 ERP 仓 `docs/generated/knowledge-export/`（roadmap WI18 行 "落 KMS analyzed/" 移入 Deferred）

C6 跨仓边界（`docs/architecture/registry-schema.md` §C6）：ERP 不得写 KMS 仓。KMS 先例（`analyzed/erp-annotations/`、`analyzed/erp-orm/`）由 KMS 侧 ingest 工具写入，从不由 ERP 写。因此本工具产出 `docs/generated/knowledge-export/`，KMS 侧 `analyzed/erp-knowledge/` 由 WI19 落地。roadmap WI18 行的 "导出物落 KMS `analyzed/`" 与 C6 矛盾，移入 Deferred But Adjudicated 以 WI19 为 successor。

## Non-Goals

- 不做 KMS 侧 ingest/查询配方（WI19）；不做 trace 接入（WI20）；不做联合推导（WI21）。

## Task Route

- Type: `implementation-only change`（导出工具 + 信封 schema 文档）
- Owner Docs: `docs/architecture/ai-annotation-protocol.md` · `docs/architecture/registry-schema.md` · `docs/context/id-namespaces.md`
- Skill Selection Basis: 无匹配技能；实现 `Skill: none`；提交 `Skill: git`。

## Infrastructure And Config Prereqs

- 仅 Node.js + `tools/vendor/js-yaml.mjs`；`git rev-parse HEAD` 取 sourceCommit。

## Phase 1 — 导出工具与信封 schema

Targets: `tools/export-knowledge.mjs`, `docs/architecture/knowledge-export-envelope.md`, `package.json`
Skill: none

- [x] Add: `export-knowledge.mjs`（六族读取 + manifest 生成 + `--self-test` + `--check` 确定性 + canonical serialization：KMS epistemics §4.3 同口径，keys 按字母序、无空白、hex16 hash）。`--check` 不变量：hash 重算一致、typed links 全部可解析、byte determinism、schemaVersion 一致。
- [x] Add: `knowledge-export-envelope.md`（schema 版本/provenance/hash/anchors/typed links 语义 + 各族字段映射 + 四通道映射表 + adapter 声明）。四通道映射：FEAT/TC/ISSUE/RUN/DOC 五族映射至 `facts` 通道（已登记的结构事实）；ANN 映射至 `signals` 通道（AI 产出信号，人审状态独立）；`checks` 通道由 KMS 侧 check-report-v1 承载（本工具不产出）；`judgments` 通道由 KMS 人审流程承载（本工具不产出）。adapter：`knowledge-export/v1` 由 `docs/architecture/knowledge-export-envelope.md` 拥有（本计划交付），KMS 侧 `model-check-ingestion` adapter 归 WI19 交付（本仓不代做）。
- [x] Proof: `--self-test` exit 0；`--check` exit 0；两次生成逐字节一致。

Exit Criteria:

- [x] 六族 JSON + manifest 全产出且确定性。
- [x] `check:traceability` exit 0。

## Phase 2 — 收口

Targets: `docs/generated/knowledge-export/`, `docs/logs/2026/12-22.md`
Skill: git

- [x] Proof: 全量聚合 exit 0。
- [x] Add: 日志收口条目。

Exit Criteria:

- [x] `npm run check:traceability` exit 0。
- [x] 日志有条目；`plan-status --check` 通过。

## Execution

- Executor: wi18-executor

## Draft Review Record

- dispatch review #review-20261222T1125-2026-12-22-1120-1-wi18-kms-export-envelope-1-c3f7e9a2 to wi18-reviewer
- reject
- BLOCKING 1（anchors 缺失）：roadmap WI18 行明确要求信封含 "anchors"，但 Goals 与 Phase 1 的 `knowledge-export-envelope.md` 条目均未包含 anchors 字段语义（锚点如何从各登记表/ANN/DOC 提取、与 KMS anchorRegistries 的关系）。必须在信封 schema 中补充 anchors 定义。
- BLOCKING 2（四通道对齐未具体化）：roadmap 要求 "对齐 knowledge-report-v1 四通道与 KMS model-check-ingestion 契约"，计划只引入新 `schemaVersion: knowledge-export/v1`，未说明六族（FEAT/TC/ISSUE/RUN/ANN/DOC）与 checks/facts/signals/judgments 的映射或派生关系，也未声明 knowledge-export/v1 与 knowledge-report-v1 的兼容/适配立场（参照 epistemics §4.4 具名适配器规则）。冷启动会话无法据此实现。
- BLOCKING 3（Decision 1 与 WI18 行矛盾未裁决）：WI18 行写 "导出物落 KMS `analyzed/`"，Decision 1 改为 ERP 仓 `docs/generated/knowledge-export/` 且 KMS 侧自行同步。C6 只读边界（ERP 不得写 KMS 仓）支持 ERP 侧产出，但该路线变更属于对 roadmap 行的范围裁决，应进入 Deferred But Adjudicated（写明 WI19 在 KMS 侧落 `analyzed/erp-knowledge/` + reopen trigger），当前未裁决即偏离 roadmap 原文。
- BLOCKING 4（typedLinks 欠规范）：仅举 "FEAT→TC/ISSUE、TC→ISSUE/FEAT" 一例，未定义封闭的 link type 词表、目标 id 引用语法（应复用 docs/context/id-namespaces.md 的命名空间）、悬空链接（dangling link）是 FAIL 还是 fact、以及跨族去重/排序规则。
- Non-blocking：provenance 与 contentHash 未给 canonical 序列化规则（可参照 KMS epistemics §4.3 canonicalJson/hex16 先例，避免跨仓两套口径）；`--check` 校验哪些不变量（hash 重算一致、链接可解析、确定性）未列举。

- dispatch review #review-20261222T1140-2026-12-22-1120-1-wi18-kms-export-envelope-2-e9a1c6f4 to wi18-reviewer
- 2026-12-22：iteration 2，共识 pass #review-20261222T1140-2026-12-22-1120-1-wi18-kms-export-envelope-2-e9a1c6f4
  - iteration 1 四项 blocking（anchors / 四通道映射与 adapter / Decision 1 裁决 / typedLinks 闭集）均已落实；canonical 序列化与 --check 不变量已补充。

## Verification

- payload 060cf8484b92c87e9839fd3dbeb3db316edd2b11147d277c970fe8da552dbe50 base=050ea4f00253b856f6fd9b54f77b31247ba255bc paths=["docs/architecture/customization-capabilities.md","docs/architecture/knowledge-export-envelope.md","docs/context/doc-registry.yaml","docs/context/id-ledger.json","docs/generated/doc-index.md","docs/generated/knowledge-export/annotations.json","docs/generated/knowledge-export/docs.json","docs/generated/knowledge-export/features.json","docs/generated/knowledge-export/issues.json","docs/generated/knowledge-export/manifest.json","docs/generated/knowledge-export/runs.json","docs/generated/knowledge-export/test-cases.json","docs/generated/orphan-report.md","docs/references/erp-dev-guide/derived-fields.md","docs/logs/2026/2026-12-22.md","docs/plans/knowledge-evidence-traceability/2026-12-22-1120-1-wi18-kms-export-envelope.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","package.json","tools/export-knowledge.mjs"]
- pass export-knowledge-self-test 20261222T1153 exit=0 payload=060cf8484b92c87e9839fd3dbeb3db316edd2b11147d277c970fe8da552dbe50
- pass export-knowledge 20261222T1153 exit=0 payload=060cf8484b92c87e9839fd3dbeb3db316edd2b11147d277c970fe8da552dbe50
- pass traceability 20261222T1153 exit=0 payload=060cf8484b92c87e9839fd3dbeb3db316edd2b11147d277c970fe8da552dbe50
- pass plan-status 20261222T1153 exit=0 payload=060cf8484b92c87e9839fd3dbeb3db316edd2b11147d277c970fe8da552dbe50

## Closure

- dispatch audit #audit-20261222T2010-2026-12-22-1120-1-wi18-kms-export-envelope-1-d1f0e8c5 to wi18-auditor
- accepted #audit-20261222T2010-2026-12-22-1120-1-wi18-kms-export-envelope-1-d1f0e8c5: 独立复跑 --self-test/--check/traceability 全 exit 0，两次生成逐字节一致；独立重算 834 对象全部 contentHash/sourceCommit/provenance/anchors（抽验 13 对象含 rowHash 对登记行复算一致），1278 条 typedLinks 闭集/方向/目标解析/逆对全通过；信封文档覆盖全部字段+四通道映射+adapter+字节序 canonical 规则+逐族 anchors 表；snapshot 重算=060cf848…be50（base=HEAD 050ea4f0），payload 19 路径与计划一致，roadmap WI18 保持未勾，无关 app-erp-all/_gen 工作区改动系本计划外既有变更未入 payload；plan-status 仅因本验收未记录而 pending，记录后复跑通过 payload=060cf8484b92c87e9839fd3dbeb3db316edd2b11147d277c970fe8da552dbe50 ownership=whole-files

## Deferred But Adjudicated

### KMS 侧摄取与检索验收

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: WI19 的交付范围（KMS 侧操作）。
- Successor Required: `yes`（WI19）
- Reopen Trigger: WI19 启动时。

### canonical serialization 与 dangling link

- Classification: `watch-only residual`
- Why Not Blocking Closure: canonical JSON 序列化与 KMS epistemics §4.3 同口径（keys 字母序、hex16）；dangling link = 结构违规 exit 1。
- Successor Required: `no`
- Reopen Trigger: KMS 侧 canonical 规范变更时。

### roadmap "导出物落 KMS analyzed/" 与 C6 的偏差

- Classification: `watch-only residual`
- Why Not Blocking Closure: C6 禁止 ERP 写 KMS 仓；KMS 先例由 KMS 侧工具写入 analyzed/。本工具产出 ERP 侧投影，WI19 落地 KMS 侧 analyzed/erp-knowledge/。
- Successor Required: `yes`（WI19）
- Reopen Trigger: WI19 启动时。
