# 测试-ISSUE 关联规则（issue linkage）

> Owner: 本文件（`issue:` 关联规则的唯一表述）。计划: WI15（`docs/plans/knowledge-evidence-traceability/2026-12-22-1310-1-wi15-issue-linkage.md` Decision 1–4）。
> Related: `docs/architecture/test-annotation.md`（TC 登记 `issue` 字段与 spec 头注解）· `docs/registries/issues/README.md`（ISSUE 契约与 `links`/`regression` 字段）· `tools/check-issues.mjs`（双向一致校验）· `tools/e2e-report.mjs`（issueLinkage 报告段）· `docs/testing/e2e-baseline.json`（known-fail 基线）

## 1. 关联的三层承载与单一聚合（Decision 1）

`issue:` 关联可写在三处，权威层级不同：

| 承载面 | 位置 | 角色 |
| --- | --- | --- |
| TC 登记条目 `issue` 字段 | `docs/testing/test-cases.yaml` | **权威**（关联的写入面） |
| spec 头 `issue:` 键 | `tests/e2e/flux/**` 文件头注释块 | 引用（子集语义，见下） |
| Java `@CoversIssue` 注解 | 测试类 | 引用（子集语义，见下） |

规则：

- **spec 头与注解的 issue 集合必须 ⊆ 该 TC 登记条目的 issue 集合**（登记表是权威，引用面不能比登记面宽；一个 TC 可覆盖多 spec，单 spec 不必列全）。
- **聚合视图只从 TC 登记表生成**（`e2e-report.mjs` 的 issueLinkage 段），不扫 spec/注解——避免与 test-index 双写（C2）。spec 级 issue 投影仍归 `gen-test-index.mjs`（WI7），TC 级聚合以登记表为唯一源。
- 语法（id 形态、存在性）校验挂 `check-issues.mjs` / `check-test-metadata.mjs`（各按既有挂载点，不在本文件重复定义）。

## 2. 回归义务规则（Decision 2）

| ISSUE status | `regression` 字段 | 语义 | 违规分级 |
| --- | --- | --- | --- |
| `resolved` / `closed` | **必填**：TC id 或 `exempt` + `resolution` 关闭理由 | 修复后必须通过的回归测试（硬义务） | 缺失 / 悬空 TC / 双向不一致 = exit 1 |
| `open` / `in-progress` | 留空合法 | 无修复事实，不虚构回归义务 | — |
| `open` / `in-progress`（已知失败） | 留空；但必须有**定向 TC**（§3） | 复测义务在报告面可见 | 无定向 TC = report-only（不阻塞） |

双向一致不变量（`check-issues.mjs`，exit 1）：

- `resolved`/`closed` 的 `regression` TC 必须已登记，且该 TC 登记条目的 `issue` 列表**必须含本 ISSUE**（否则回归测试与本 ISSUE 脱钩）。
- ISSUE `links` 中 TC 形态的 id 必须 ⊆ 该 ISSUE 的 TC.issue 反向投影（见 §3 边规则）。
- `exempt` 豁免的关闭理由写在 `resolution`（必填，非空）。

## 3. 定向 TC（targetedTc）≠ 回归 TC（Decision 3）

- **定向 TC**：已知失败的 ISSUE 的复测载体 = 失败 spec 自己的 TC（它就是失败的测试）。写入方式：TC 登记条目 `issue` 加对应 ISSUE id；ISSUE 侧**不写** `regression`（open 态语义），关联经 `e2e-report` 的 `targetedTcs` 反向投影呈现（由 TC.issue 聚合，零登记表额外改动）。
- **回归 TC**：`regression` 字段，语义是"修复后须通过的回归测试"，只在 ISSUE 转 `resolved`/`closed` 时填写。两者不可混用——把当前失败的定向测试填进 `regression` 会误触发 closed 校验。
- 已知失败的判据：ISSUE `foundBy` 指向某 RUN 的失败 spec，且该 spec 在 `docs/testing/e2e-baseline.json` 中 `lastResult: known-fail` 并登记了 TC。豁免 spec（`exempt: true`，无 TC 登记）产生的 ISSUE 无法落地定向 TC，维持 open + report-only，修复排期时再按本规则增量登记。
- 未来新 RUN 产生新失败 spec 时按本节规则增量登记（新失败 → 开 ISSUE → 该 spec 的 TC.issue 填新 ISSUE）。

## 4. ISSUE.links 与 TC.issue：同一条边的两个承载

- **TC.issue 是权威反向投影**（写入面）；**ISSUE.links 是人读指针**（含 TC id、run、审计等指针的展示面）。
- 漂移约束（`check-issues.mjs` exit 1）：`links 中的 TC id ⊆ 该 ISSUE 的反向 TC.issue 投影`。即：在 ISSUE.links 里挂一个 TC 前，先把该 ISSUE 写进这个 TC 的 `issue` 列表；反之只写 TC.issue、不写 links 合法（投影视图不受影响）。
- 报告面（`e2e-report.mjs --issue-linkage`）对同一不变量做汇总对账并打印每-ISSUE 定向 TC 清单。

## 5. 覆盖报告字段（issueLinkage，Decision 4）

`e2e-report.mjs` 在每份 RUN 报告（`report.json`/`report.md`）输出确定性 `issueLinkage` 区，每 ISSUE：

| 字段 | 含义 |
| --- | --- |
| `id` / `status` | ISSUE id 与登记状态（未登记投影为 `unregistered`） |
| `targetedTcs` | 反向投影：`issue` 含该 ISSUE 的全部已登记 TC（排序） |
| `lastEvidence` | `{runId, verdict}`：定向 TC 在**本 RUN** 的最坏结果（failed > unknown > skipped > passed）；无本 RUN 结果则 null |
| `regressionTc` / `regressionExempt` | 登记表 `regression` 的投影（仅 resolved/closed 携带） |
| `openWithoutTargetedTc`（汇总） | open/in-progress 且无定向 TC 的计数（report-only） |

确定性：输入只有 RUN 目录、TC 登记表与 ISSUE 登记表；按 id 排序、无时钟，同输入两次生成逐字节一致。校验：`npm run check:e2e-report`（逐字节 diff）+ `npm run check:issue-linkage`（links ⊆ 投影汇总）+ `--self-test`（fixture 故障注入）。

## 6. 本轮落地（WI15）

- 首批真实关联：RUN-20261222T035614Z-flux 的 32 条 known-fail spec 中，22 条有 TC 登记的 spec 已完成 TC.issue ↔ ISSUE 关联；其余 10 条为豁免 spec（无 TC 登记），其 ISSUE 维持 open 无定向 TC（report-only），见计划 Deferred 区。
- spec 头 `issue:` 注解本轮**不写**（保持空）；引用面补齐归后续批次，规则以本文件为准。
