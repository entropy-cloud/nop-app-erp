---
status: active
mission: knowledge-evidence-traceability
work-item: M7-WI21
verify: [derive-pilot, traceability, plan-status]
---

# 2026-12-22-1400-1 WI21 flux/表达式/模型联合推导

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` WI21（以导出 flux 页面 + ORM/xmeta/xbiz + 表达式 AST 建类型化中间图，先证一个跨层性质并按 KMS 认识论标注 proved/measured/heuristic/judged，记录假设账本与不可判定项）
> Related: `docs/architecture/flux-page-export-and-validation.md` · `docs/architecture/ai-annotation-protocol.md` · `tools/trace-query.mjs`

## Current Baseline

- flux 页面已可导出：nop-entropy `WebPageExporter.exportPages()`（`docs/architecture/flux-page-export-and-validation.md`，落盘 `target/flux-pages/*.page.json` + `manifest.json`，`Erp*WebPagesTest` 生成测试类触发）；ORM 模型 19 份（`module-*/model/*.orm.xml`）；xmeta 源文件在 `erp-*-meta/src/main/resources/_vfs/erp/*/model/`（`target/classes/` 为构建产物，工具读 `_vfs` 源为准）。
- `docs/architecture/flux-page-export-and-validation.md` 已有导出/校验管道描述。
- 无联合推导试点工具。

## Goals

- 新增 `tools/derive-page-contract.mjs` 试点：从 1 个代表性页面（如 `ErpPurOrder` 主页）提取字段绑定（导出 `.page.json` 的 AMIS schema 中控件的 `name` 字段绑定）+ ORM 字段定义 + xmeta displayName，做三方交叉比对（page↔ORM↔meta），证明一个跨层性质：**page 中引用的每个 ORM 字段在 ORM 模型中存在且类型一致**。
- 按认识论标注 proved（机械可验证）/ measured（实测计数）/ heuristic（名称匹配）/ judged（人工裁决），记录假设账本与不可判定项。
- 产出分析文档 `docs/analysis/2026-12-23-0000-joint-derivation-pilot.md`（roadmap 交付格式 `YYYY-MM-DD-HHmm`）。

### Decision 1 — 试点选 1 个代表性页面

`ErpPurOrder` 主页（CRUD + 子表 + 审批流，跨 fin/inventory/通知三域）。1 页即可证明跨层方法可行。

### Decision 2 — 推导性质选"page↔ORM 字段一致性"

这是可机械验证的最强性质：page YAML 中每个字段绑定 → ORM 模型中存在同名字段。 proved 级（AST 级比对）。

## Non-Goals

- 不做全量 295 页面的形式化验证（roadmap 明确"不承诺全量形式化"）；不做 UI 语义验证。

## Task Route

- Type: `implementation-only change`（推导工具 + 分析文档）
- Owner Docs: `docs/architecture/flux-page-export-and-validation.md`
- Skill Selection Basis: `Skill: none`。

## Infrastructure And Config Prereqs

- 仅 Node.js；`flux-bundle` 导出的 page JSON。

## Phase 1 — derive-page-contract 工具 + 分析文档

Targets: `tools/derive-page-contract.mjs`, `docs/analysis/2026-12-23-0000-joint-derivation-pilot.md`
Skill: none

- [x] Add: `derive-page-contract.mjs` 试点（读取 ErpPurOrder 导出 `.page.json`（经 `Erp*WebPagesTest` 导出或 `render-pages.xrun` 产出）+ `module-purchase/model/app-erp-purchase.orm.xml` + `_vfs` 下 xmeta，提取三方字段清单，比对一致性，输出 proved/measured/heuristic/judged 标注 + 假设账本 + 不可判定项）。
- [x] Add: 分析文档（试点结果 + 性质标注 + 假设账本 + 不可判定项 + 可扩展性评估）。
- [x] Proof: 工具对 ErpPurOrder 页面 exit 0 且输出三方比对结果。

Exit Criteria:

- [x] 工具 exit 0 且输出跨层性质比对结果。
- [x] 分析文档完成。

## Phase 2 — 收口

Targets: `docs/logs/2026/12-22.md`
Skill: git

- [x] Proof: `check:traceability` exit 0。
- [x] Add: 日志条目。

Exit Criteria:

- [x] `check:traceability` exit 0。
- [x] `plan-status --check` 通过。

## Execution

- Executor: wi21-executor

## Draft Review Record

- dispatch review #review-20261222T1355-2026-12-22-1400-1-wi21-joint-derivation-pilot-1-be5443ac to wi21-reviewer
- 2026-12-22：iteration 1，共识 pass #review-20261222T1355-2026-12-22-1400-1-wi21-joint-derivation-pilot-1-be5443ac

## Verification

- payload c4a78de44d15aaa200dbb8860d9992c9ed7083f7c92c312d209018f6aa4470cf base=857192fcd48c800937fc7bacf342994c69c31848 paths=["docs/analysis/2026-12-23-0000-joint-derivation-pilot.md","docs/logs/2026/2026-12-23.md","docs/plans/knowledge-evidence-traceability/2026-12-22-1350-1-wi20-trace-pilot.md","docs/plans/knowledge-evidence-traceability/2026-12-22-1400-1-wi21-joint-derivation-pilot.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","tools/derive-page-contract.mjs"]
- pass derive-pilot 20261223T0140 exit=0 payload=c4a78de44d15aaa200dbb8860d9992c9ed7083f7c92c312d209018f6aa4470cf
- pass traceability 20261223T0140 exit=0 payload=c4a78de44d15aaa200dbb8860d9992c9ed7083f7c92c312d209018f6aa4470cf
- pass plan-status 20261223T0140 exit=0 payload=c4a78de44d15aaa200dbb8860d9992c9ed7083f7c92c312d209018f6aa4470cf

## Closure

- dispatch audit #audit-20261223T0145-2026-12-22-1400-1-wi21-joint-derivation-pilot-1-d3a9f1c6 to wi21-auditor
- accepted #audit-20261223T0145-2026-12-22-1400-1-wi21-joint-derivation-pilot-1-d3a9f1c6: independent closure audit pass — derive-page-contract rerun exit 0 with property P proved, 71/71 page field bindings exist in ORM (and 48/48 main-entity xmeta coverage via tool default xmeta dir); check:traceability exit 0; payload recomputed c4a78de44d15aaa200dbb8860d9992c9ed7083f7c92c312d209018f6aa4470cf over exactly the 5-path list + roadmap, base 857192fc; unrelated worktree changes belong to WI20, absent from WI21 payload; ledger A1–A6 + 5 undecidable classes documented payload=c4a78de44d15aaa200dbb8860d9992c9ed7083f7c92c312d209018f6aa4470cf ownership=whole-files

## Deferred But Adjudicated

### 全量形式化

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: roadmap 明确"不承诺全量形式化"。
- Successor Required: `no`
- Reopen Trigger: 有消费方需要时。
