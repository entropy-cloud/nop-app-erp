---
status: active
mission: knowledge-evidence-traceability
work-item: M5-WI16
verify: [trace-query-self-test, trace-query, traceability-v2, traceability, plan-status]
---

# 2026-12-22-1340-1 WI16 统一查询与门禁聚合

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M5 WI16（`trace-query` 按 ID 查邻域（feature/TC/issue/run/doc）并提供 gaps/orphans/stale/retired/issue-without-regression 固定查询；结构违规 exit 1、覆盖缺口 report-only exit 0、工具错误 exit 2；聚合为一条门禁）
> Related: `docs/architecture/feature-coverage.md`（owner）· `docs/context/id-namespaces.md`（十族）· `docs/architecture/issue-linkage.md`（WI15 关联规则）· 各登记表与既有校验器（消费面）

## Current Baseline

以 2026-12-22 实仓为准（命令可复跑）：

- **登记面已齐**（WI1–WI15 交付）：features（19 表）、annotations、test-cases（268 TC）、doc-registry（390）、id-ledger、test-exemptions、use-case-crosswalk、issues（32 seed）、run-registry、legacy-specs、e2e-baseline。校验器各自为战：`check-feature-registry`/`check-test-registry`/`check-issues`/`check-doc-registry`/`check-use-case-refs`/`check-test-metadata`/`check:e2e-*`，聚合在 `check:traceability`（顺序硬编码、无邻域查询、无跨族固定查询）。
- **查询缺口**：没有按 ID 查邻域的入口（一个 FEAT 的 TC/ISSUE/文档/run 证据要人肉 grep 五个登记表）；没有 gaps/orphans/stale/retired/issue-without-regression 固定查询。
- **`check:traceability:v2` 不存在**；`check:traceability`（v1）exit 0（HEAD 含 WI15 交付 `3788ee3e6`）。

## Goals

- 新增 `tools/trace-query.mjs`：
  - `--id <ID>`：按 ID 查邻域（识别族并输出该 id 的定义面、引用面：FEAT→登记行/TC/ISSUE/cases/owner-doc；TC→登记行/spec/ISSUE/baseline；ISSUE→TC/links/alias；RUN→manifest/report/archive；DOC→登记行；UC/US→crosswalk）。
  - 固定查询：`--gaps`（feature-coverage none/impl-only/test-only 清单）、`--orphans`（已引用未登记 id 全族）、`--stale`（exempt 过期、baseline 与 registry 漂移）、`--retired`（各登记表墓碑/retired 条目）、`--issue-without-regression`（open ISSUE 的 targetedTc 状态 + resolved/closed 无回归违规）。
  - 退出码语义：结构违规 exit 1、覆盖缺口/查询结果 exit 0、用法/IO 错 exit 2；`--json` 机器可读。
- 新增 `check:traceability:v2`：聚合 v1 全部段 + `trace-query` 固定查询的结构违规段（gaps/orphans 等为 report-only 输出，不阻塞）；v1 保持不变（回滚面）。
- fixture 驱动 `--self-test`（≥10 类故障注入 + 绿色零误报）。
- 接入 `package.json`；v2 接入 CI 面的 `check:traceability:v2` 独立脚本（不替换 v1）。

### Decision 1 — trace-query 是只读投影消费者，不重复校验

邻域与固定查询从各登记表/生成物读取（复用既有校验器导出的解析函数：`parseSpecDoc`/`parsePrefixes`/`parseLedgerText`/registry lib），**聚合 exit 1 只对"跨族结构违规"**（孤儿引用、ID 不一致），单族深度校验仍归各自校验器（v1 链已保证）。理由：C2 一事实一写入者；避免第二个校验实现漂移。

### Decision 2 — gaps 为 report-only，v2 不比 v1 更严

`check:traceability:v2` = v1 段 + `trace-query --orphans --stale --retired --issue-without-regression` 的**结构违规段**；gaps（覆盖缺口）永远 exit 0 输出（C4）。理由：roadmap 明确"结构违规 exit 1、覆盖缺口 report-only exit 0"；v1 已绿，v2 增量只加跨族视角。

### Decision 3 — issue-without-regression 的口径

`resolved/closed` 无合法 regression = 结构违规（exit 1，与 WI14/WI15 校验一致）；`open` 无 targetedTc（10 条豁免 spec 的 ISSUE）= report-only 列表（WI15 Deferred 已登记 owner/reopen）。

## Non-Goals

- 不替换/修改 v1 `check:traceability` 链与任何既有校验器行为；不做 MCP/服务化。
- 不修 32 条 known-fail；不做文档规范化（WI17）；不做 KMS 导出（WI18）。
- 不改业务代码、模型、pom、spec。

## Task Route

- Type: `implementation-only change`（查询工具 + 聚合脚本）
- Owner Docs: `docs/architecture/feature-coverage.md` · `docs/context/id-namespaces.md` · `docs/architecture/issue-linkage.md` · `docs/testing/index.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）无查询聚合方法；`grillme` 输入已细化。实现阶段 `Skill: none`；交付提交阶段 `Skill: git`。

## Infrastructure And Config Prereqs

- 仅 Node.js + `tools/vendor/js-yaml.mjs`；零新依赖。
- 回滚：`git checkout -- package.json docs/architecture/feature-coverage.md docs/testing/index.md docs/logs/2026/12-22.md` 并删除 `tools/trace-query.mjs`。

## Phase 1 — trace-query 工具与固定查询

Targets: `tools/trace-query.mjs`, `package.json`
Skill: none

- [x] Add: `trace-query.mjs`（Decision 1/3）：`--id` 邻域、五个固定查询、`--json`、`--self-test`（≥10 类：孤儿引用、跨族 ID 不一致、retired 仍被引用、registry/目录漂移、links 越投影、stale exempt 过期、gaps 口径、bad json、unknown family、绿色零误报）。
- [x] Add: `package.json` 增 `trace-query` 使用说明注释与 `check:traceability:v2` 骨架。
- [x] Proof: `node tools/trace-query.mjs --self-test` exit 0；对实仓 `--id TC-SAL-0001`、`--id FIN-VOUCHER-001`、`--issue-without-regression` 输出合理（人工核对样例入计划；样例见本文档末尾 Addendum 与 `docs/logs/2026/2026-12-22.md` WI16 条目）。

Exit Criteria:

- [x] 五个固定查询 + 邻域可用；退出码语义正确。
- [x] 自检逐类精确；绿色零误报。
- [x] 实仓查询输出与登记面一致（样例核对在案）。

## Phase 2 — v2 聚合与收口

Targets: `package.json`, `docs/architecture/feature-coverage.md`, `docs/testing/index.md`, `docs/logs/2026/12-22.md`
Skill: git

- [x] Add: `check:traceability:v2` = v1 段 + trace-query 结构违规段；`feature-coverage.md` 增 v2/查询章节（§7）；testing index 指针。
- [x] Proof: `npm run check:traceability:v2` exit 0（全量）；fixture 注入孤儿引用后 v2 exit 1（自检/scratch：scratch 树 `TC-SAL-0001.issue` 注入 `ISSUE-SAL-9999` → `--orphans` exit 1，记录见日志）；v1 仍独立 exit 0。
- [x] Add: 每日开发日志顶部收口条目；Follow-up 各带 owner 与重开触发。

Exit Criteria:

- [x] v2 exit 0；v1 不受影响。
- [x] `docs/logs/2026/2026-12-22.md` 有条目；`node tools/plan-status.mjs --check <本计划>` 通过。

## Execution

- Executor: wi16-executor

## Addendum — 实仓查询样例核对（20261222T0525）

```text
node tools/trace-query.mjs --id TC-SAL-0001
  定义 test-cases.yaml：features=[SAL-RETURN-005] type=e2e automation=automated issue=[] status=active
  引用 test-index：tests/e2e/flux/business-actions/sal-return.action.flux-spec.ts（feat=[SAL-RETURN-005]）
  引用 e2e-baseline：同 spec，lastResult=pass

node tools/trace-query.mjs --id FIN-VOUCHER-001
  定义 fin.features.yaml：会计凭证录入 accepted，owner-doc=docs/design/finance/ui-patterns.md
  覆盖 full；impl 1 锚点；tests=TC-FIN-0001/0014/0015/0018/0045/0046/0047/0049/0054
  引用 issue-registry：ISSUE-FIN-0005（open，经 TC-FIN-0049）；doc-registry：DOC-0167（owner-doc 反查）

node tools/trace-query.mjs --gaps            # 30 条 report-only（none/impl-only/test-only）
node tools/trace-query.mjs --orphans         # 0 条结构违规，exit 0
node tools/trace-query.mjs --stale           # 过期豁免 0、漂移 0，exit 0
node tools/trace-query.mjs --retired         # 墓碑/retired 条目 0、仍被引用 0，exit 0
node tools/trace-query.mjs --issue-without-regression
  # open 无定向 TC（report-only）10 条（ISSUE-COMMON-0001..0010，豁免 spec 无 TC 登记）；结构违规 0 条
```

## Draft Review Record

- dispatch review #review-20261222T1345-2026-12-22-1340-1-wi16-trace-query-gate-1-5a8e3d17 to wi16-reviewer
- 2026-12-22：iteration 1，共识 pass #review-20261222T1345-2026-12-22-1340-1-wi16-trace-query-gate-1-5a8e3d17

## Verification

- payload ec96c2afe628447a6cb45baa6efeb03f477cb9e0208e94724e47ee6d99f6e15a base=3788ee3e61cef76a1792367791515b20d86b617d paths=["docs/architecture/feature-coverage.md","docs/logs/2026/2026-12-22.md","docs/plans/knowledge-evidence-traceability/2026-12-22-1340-1-wi16-trace-query-gate.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","docs/testing/index.md","package.json","tools/trace-query.mjs"]
- pass trace-query-self-test 20261222T0525 exit=0 payload=ec96c2afe628447a6cb45baa6efeb03f477cb9e0208e94724e47ee6d99f6e15a
- pass trace-query 20261222T0525 exit=0 payload=ec96c2afe628447a6cb45baa6efeb03f477cb9e0208e94724e47ee6d99f6e15a
- pass traceability-v2 20261222T0525 exit=0 payload=ec96c2afe628447a6cb45baa6efeb03f477cb9e0208e94724e47ee6d99f6e15a
- pass traceability 20261222T0525 exit=0 payload=ec96c2afe628447a6cb45baa6efeb03f477cb9e0208e94724e47ee6d99f6e15a
- pass plan-status 20261222T0530 exit=0 payload=ec96c2afe628447a6cb45baa6efeb03f477cb9e0208e94724e47ee6d99f6e15a

## Closure

- dispatch audit #audit-20261222T1400-2026-12-22-1340-1-wi16-trace-query-gate-1-3b7f6a92 to wi16-auditor
- accepted #audit-20261222T1400-2026-12-22-1340-1-wi16-trace-query-gate-1-3b7f6a92: 实仓复核全绿 — self-test 13 组断言 exit 0；TC-SAL-0001/FIN-VOUCHER-001/ISSUE-FIN-0005 邻域逐字段对照 test-cases.yaml/test-index.json/e2e-baseline.json/fin.features.yaml/fin.issues.yaml/doc-registry 一致；--gaps 30 = coverage none12+impl-only4+test-only14 与 feature-coverage.json 分类吻合 exit 0；--orphans/--stale/--retired 实树 0 违规 exit 0（各登记表 tombstones 均空）；--issue-without-regression exit 0 且 10 条 open report-only 与 common.issues.yaml 一致；scratch 树注入孤儿引用/翻转为 resolved 无回归 → exit 1 精确定位，非法族 id → exit 2，gaps 恒 exit 0；解析复用 parseSpecDoc/parsePrefixes/parseLedgerText + registry lib（内嵌族 regex 仅在 --self-test fixtureData 内）；v2 脚本逐字符 = v1 + trace-query 结构段，v1/v2 独立 exit 0；payload 7 路径完整覆盖交付，roadmap 未勾选、无关脏文件（app-erp-all/_gen）不在 payload；snapshot 复算 ec96c2af…e15a 与 base=3788ee3e6 吻合 payload=ec96c2afe628447a6cb45baa6efeb03f477cb9e0208e94724e47ee6d99f6e15a ownership=whole-files

## Deferred But Adjudicated

### gaps 清单的消费（修复排期）

- Classification: `watch-only residual`
- Why Not Blocking Closure: gaps 是 report-only 投影；修复归各域排期。
- Successor Required: `no`
- Reopen Trigger: 消费方（如看板/报告）出现时。

### MCP/服务化查询入口

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: CLI 已满足 roadmap 交付；服务化无消费方。
- Successor Required: `no`
- Reopen Trigger: KMS 或外部工具需要服务化入口时。
