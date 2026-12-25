---
status: active
mission: knowledge-evidence-traceability
work-item: M7-WI22
verify: [co-evolution-pilot, traceability, plan-status]
---

# 2026-12-23-0210-1 WI22 协同演化闭环试点

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` WI22（选一个真实跨仓案例走完 KMS 发现 → ISSUE → ERP 修复 → 新 TC/证据 → KMS 再分析，度量闭环时间、误报率、重复发现率并裁决是否常态化）
> Related: `docs/registries/issues/*.issues.yaml`（WI14 32 条种子）· `docs/generated/knowledge-export/`（WI18）· `../nop-app-kms/analyzed/erp-knowledge/`（WI19）· `docs/testing/e2e-baseline.json`（WI13）

## Current Baseline

- **真实跨仓案例已在本 session 自然形成**：WI13 全量 E2E run 发现 32 known-fail → WI14 注册 32 ISSUE（severity/owner/features）→ WI18 导出 knowledge-export/v1（1552 objects 含 typedLinks；KMS 摄取后 analyzed 侧共 834 objects）→ WI19 KMS 摄取验证通过（3 条查询配方 + gap-registry 0 未解析锚点）。闭环链路已经走通，本 WI 的交付是**度量与裁决文档**。
- 闭环时间线：WI13 实际 run（2026-12-22T03:56）→ WI14 ISSUE 注册（2026-12-22 同 session）→ WI18 导出（2026-12-22 同 session）→ WI19 摄取验收（2026-12-22 同 session）。全部在同一工作 session 内完成。
- 修复步骤尚未执行（32 条 open ISSUE，修复归独立排期），但 **注册→导出→摄取→检索** 闭环已经走通；修复→回归→再分析留作后续增量。

## Goals

- 产出 `docs/analysis/2026-12-23-0300-co-evolution-pilot.md`：以 WI14→WI18→WI19 链路为闭环试点，度量闭环时间、发现/误报率、重复发现率，裁决是否常态化。
- 记录闭环各步骤的量化指标（ISSUE 注册时间、KMS 摄取时间、查询响应时间、gap-registry 未解析锚点数）。
- 裁决常态化结论（推荐/不推荐 + 理由）。

## Non-Goals

- 不执行 32 条 ISSUE 的修复（独立排期）；不做 KMS 查询服务化。

## Task Route

- Type: `analysis doc`（无代码变更）
- Owner Docs: `docs/design/domain-design-guidelines.md` · `docs/registries/issues/README.md` · `docs/generated/knowledge-export/`
- Skill Selection Basis: `Skill: none`。

## Phase 1 — 闭环分析文档

Targets: `docs/analysis/2026-12-23-0300-co-evolution-pilot.md`
Skill: none

- [x] Add: 分析文档（闭环各步骤、量化指标、常态化裁决）。
- [x] Proof: 文档内容与本 session 实际交付物一致（引用具体 ISSUE id/TC id/RUN id）。

Exit Criteria:

- [x] 文档完成且数据可复验。

Proof: `docs/analysis/2026-12-23-0300-co-evolution-pilot.md` 引用 `RUN-20261222T035614Z-flux`（264 TC：242 passed/22 failed）、32 条 ISSUE（`ISSUE-PUR-0001`/`TC-PUR-0011` · `ISSUE-SAL-0001`/`TC-SAL-0008` · `ISSUE-CT-0001`/`TC-CT-0006` critical 样本）、knowledge-export 1552 objects（sourceCommit db8229ba）、KMS analyzed 834 objects（sourceCommit 050ea4f0）、3 查询配方、gap-registry 0。全部计数经 executor 独立复算（32/32 bijective、failed 22 ⊆ known-fail 32）。

## Phase 2 — 收口

Targets: `docs/logs/2026/12-23.md`
Skill: git

- [x] Proof: `check:traceability` exit 0。
- [x] Add: 日志条目。

Exit Criteria:

- [x] `check:traceability` exit 0（本轮执行实测）。
- [x] `plan-status --check` 通过。

## Execution

- Executor: wi22-executor
- 2026-12-23：Phase 1 落地 `docs/analysis/2026-12-23-0300-co-evolution-pilot.md`（链路回顾、量化指标表、新鲜度漂移发现 834 vs 1552、常态化裁决：推荐 + 附加规则 R1–R3）；Phase 2 `check:traceability` exit 0、`plan-status --check` 通过、日志条目已 prepend。无代码/模型/kms/spec 变更；roadmap checkbox 未动。

## Draft Review Record

- dispatch review #review-20261223T0215-2026-12-23-0210-1-wi22-co-evolution-pilot-1-d7e9a4c8 to wi22-reviewer
- 2026-12-23：iteration 1，共识 pass #review-20261223T0215-2026-12-23-0210-1-wi22-co-evolution-pilot-1-d7e9a4c8
- Review findings：独立复核 artifacts 全部在位（docs/registries/issues 32 条 ISSUE、knowledge-export 1552 objects/6 族、KMS analyzed 834 objects、e2e-baseline 32 known-fail、roadmap WI22 未勾选）；修正 834 objects 归属表述（导出侧 1552，KMS analyzed 侧 834）；范围诚实（分析文档非修复），无 anti-slacking；status draft → active

## Verification

- payload 8e7459db8ad23d8b58723c13c1bbe17b3af1f28206b2dad6a1ef7e98568f284a base=f9d204b007f4423a7840f0f929e4f1f98baf7d15 paths=["docs/analysis/2026-12-23-0300-co-evolution-pilot.md","docs/logs/2026/2026-12-23.md","docs/plans/knowledge-evidence-traceability/2026-12-23-0210-1-wi22-co-evolution-pilot.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md"]
- pass co-evolution-pilot 20261223T0220 exit=0 payload=8e7459db8ad23d8b58723c13c1bbe17b3af1f28206b2dad6a1ef7e98568f284a
- pass traceability 20261223T0220 exit=0 payload=8e7459db8ad23d8b58723c13c1bbe17b3af1f28206b2dad6a1ef7e98568f284a
- pass plan-status 20261223T0220 exit=0 payload=8e7459db8ad23d8b58723c13c1bbe17b3af1f28206b2dad6a1ef7e98568f284a

## Closure

- dispatch audit #audit-20261223T0225-2026-12-23-0210-1-wi22-co-evolution-pilot-1-b4e6f2d9 to wi22-auditor
- accepted #audit-20261223T0225-2026-12-23-0210-1-wi22-co-evolution-pilot-1-b4e6f2d9: analysis doc verified in live repo (RUN-20261222T035614Z-flux 264TC 242/22, 32 ISSUE bijective, ISSUE-PUR-0001/TC-PUR-0011 + SAL/CT samples, export 1552 vs analyzed 834 drift documented with R1-R3 adjudication); check:traceability exit 0; plan fully ticked, roadmap WI22 unticked, executor=wi22-executor, no code/registry changes, unrelated _gen/pom drift pre-existing (mtimes predates session); payload recomputed 8e7459db8ad23d8b58723c13c1bbe17b3af1f28206b2dad6a1ef7e98568f284a payload=8e7459db8ad23d8b58723c13c1bbe17b3af1f28206b2dad6a1ef7e98568f284a ownership=whole-files

## Deferred But Adjudicated

### 32 条 open ISSUE 的修复闭环

- Classification: `watch-only residual`
- Why Not Blocking Closure: 修复→回归→再分析是增量闭环（常态化裁决的后半段），已由 ISSUE 台账追踪。
- Successor Required: `yes`
- Reopen Trigger: 首个 ISSUE 修复落地时。
