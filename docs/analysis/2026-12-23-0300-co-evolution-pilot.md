# 协同演化闭环试点分析（WI22）

- Date: 2026-12-23
- Plan: `docs/plans/knowledge-evidence-traceability/2026-12-23-0210-1-wi22-co-evolution-pilot.md`
- Roadmap: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` M7-WI22
- 案例: WI13 → WI14 → WI18 → WI19 真实跨仓闭环链（发现 → 登记 → 导出 → 摄取/检索）
- 性质: 分析文档，无代码变更。修复步骤不在本试点范围（见 §7 裁决）。

## 1. 闭环链路回顾

试点使用的是**在本 session 自然形成的真实案例**，而非构造用例。链路四步全部在 2026-12-22 同一工作 session 内完成：

| 步骤 | WI | 交付物 | 时间锚点 |
| --- | --- | --- | --- |
| 1. 发现 | WI13 全量 E2E 标注 | `docs/testing/e2e-runs/RUN-20261222T035614Z-flux/report.json` + `docs/testing/e2e-baseline.json`（295 specs，32 known-fail） | run startedAt 2026-12-22T03:56:14Z，commit 01bf2881 |
| 2. 登记 | WI14 ISSUE 台账 | `docs/registries/issues/*.issues.yaml`（32 条 ISSUE） | 同 session |
| 3. 导出 | WI18 knowledge-export/v1 | `docs/generated/knowledge-export/`（1552 objects，typedLinks 封闭八型） | 同 session |
| 4. 摄取/检索 | WI19 KMS 验收 | `../nop-app-kms/analyzed/erp-knowledge/`（834 objects + 3 查询配方 + gap-registry） | 同 session |

**闭环时间（cycle time）：发现→登记→导出→摄取→检索全链在一个 session 内完成（同一工作日内）。** 其中单步耗时均未被独立计时（各步以验收门而非秒表度量），本试点的闭环时间按 session 粒度记录为 ≤1 个工作 session——对常态化裁决而言，这已满足"闭环可在单 session 内走完"的判定标准。

## 2. 量化指标

### 2.1 发现（WI13 run 基线）

- run：`RUN-20261222T035614Z-flux`，264 evidenced TC：**242 passed / 22 failed / 0 skipped / 0 unknown**（`report.json.summary`）。
- `docs/testing/e2e-baseline.json`：295 注册 spec，其中 **32 条 known-fail**（`lastResult=known-fail`，`knownFailRef` 全部指向本 run，`exempt=false`）。
- 测量口径注记：run 内实际 failed spec 为 22 条，baseline 标注 known-fail 为 32 条（⊆ 关系已复算：22 failed ⊆ 32 known-fail）。差额 10 条为 baseline 刷新时一并标注、以本 run 为证据锚的 known-fail spec。两类均进入 WI14 登记面，不影响下述 bijection 度量。

### 2.2 登记（WI14）

- 32 条 ISSUE，分布于 10 个 `*.issues.yaml` 族文件；**无重复 id**、affectedFeatures 全部可解析（`check:issues` 门）。
- 发现准确率（discovery accuracy）：**32/32 bijective**——baseline 32 条 known-fail spec 与 32 条 ISSUE `foundBy` 引用的 spec 按 basename 一一对应（本次复算 `paths ^ issue_specs = ∅`）。
- 误报率（false discovery rate，seed 面）：**0**——32 条 ISSUE 全部由真实 failed/known-fail spec 驱动，无凭空登记。
- 重复发现率（duplicate discovery rate）：**0**——每条 known-fail spec 恰好 1 条 ISSUE，无同因多开。
- critical 抽样（本次复验在位）：
  - `ISSUE-PUR-0001`（critical，owner pur，GL 过账；foundBy `tests/e2e/flux/orchestration/p2p-chain.flux-spec.ts`；link `TC-PUR-0011`；legacyAlias `docs/bugs/2026-11-29-gl-mapping-cache-seeded-empty.md`）
  - `ISSUE-SAL-0001`（critical，owner sal，O2C 过账；o2c-chain.flux-spec.ts；`TC-SAL-0008`）
  - `ISSUE-CT-0001`（critical，owner ct，返利 postSettlement；ct-rebate-settlement.action.flux-spec.ts；`TC-CT-0006`）

### 2.3 导出与摄取（WI18 → WI19）

- 导出侧（ERP）：`docs/generated/knowledge-export/manifest.json` **total=1552**（DOC 392 · FEAT 135 · ISSUE 32 · RUN 2 · ANN 5 · TC 986），schemaVersion `knowledge-export/v1`，sourceCommit `db8229ba`（WI23–WI25 Java 注解回填后重导出版本）。
- KMS analyzed 侧：`analyzed/erp-knowledge/manifest.json` **objectCount=834**（DOC 392 · FEAT 135 · ISSUE 32 · RUN 2 · ANN 5 · **TC 268**），sourceCommit `050ea4f0`（WI19 摄取时的导出快照）。
- 834 ≠ 1552 的归属澄清（承接计划评审修正）：1552 是**导出侧全量**，834 是 **KMS analyzed 侧对 WI19 时点快照的摄取结果**。差值 718 objects 几乎全部在 TC 族（986 → 268）：WI19 摄取发生在 WI23–WI25 Java 注解回填之前，其后导出被重新生成而 KMS 尚未再摄取。
- 检索：3 条查询配方实测全部 exit 0 且返回非空合理结果（feature-coverage `FIN-VOUCHER-001` → 9 TC + `ISSUE-FIN-0005` + 本 run；issue-regression `ISSUE-PUR-0001` → `TC-PUR-0011` → 本 run evidence；run-evidence 本 run → 264 evidenced TC + report/registry 锚点）。
- gap-registry：**0 条未解析锚点**（`analyzed/erp-knowledge/gap-registry.json.gaps=[]`，watch-only 登记面就位）；连续两次摄取 `diff -r` 为空（字节确定性）。

### 2.4 指标汇总表

| 指标 | 目标度量 | 实测 | 判定 |
| --- | --- | --- | --- |
| 闭环时间 | 发现→检索全链耗时 | 同一 session 内完成（2026-12-22） | 达标（session 粒度） |
| 发现准确率 | known-fail ↔ ISSUE bijective | 32/32（差集为空，复算通过） | 达标 |
| 误报率 | seed 面虚假 ISSUE 数 | 0 | 达标 |
| 重复发现率 | 同因多开 ISSUE 数 | 0 | 达标 |
| 检索配方可用性 | 3 配方 exit 0 非空 | 3/3 | 达标 |
| gap-registry 未解析锚点 | 摄取时点 | 0 | 达标 |
| 导出↔摄取新鲜度 | analyzed 与最新导出一致 | **漂移：834 vs 1552（sourceCommit 050ea4f0 vs db8229ba）** | 未达标（见 §3） |

## 3. 新发现：摄取新鲜度漂移（协同演化的真实样本）

试点本身产出一个新的协同演化发现：上游 WI23–WI25 回填后重导出（TC 268 → 986），KMS analyzed 侧仍停在 WI19 快照。这不是 gap-registry 意义上的未解析锚点（该快照自洽且 gap=0），而是**跨仓工件的新鲜度契约缺失**——exporter 无变更通告通道，KMS 侧无再摄取触发器。这正是"协同演化"需要常态化的核心理由之一：链路能走通 ≠ 链路自动保持同步。该漂移以 ISSUE 台账既有追踪面覆盖（32 条 open ISSUE 的修复→回归→再分析增量同样落在再摄取之后）；建议在 §6 裁决落地时补一条"导出重生成即触发 KMS 再摄取"的运行规则。

## 4. 成本观察

- 单 session 内四步串行完成，无返工；跨仓交接成本集中在 schema 契约（knowledge-export/v1 封闭八型 typedLinks + 内容哈希寻址），契约一旦冻结，两侧工具（`tools/export-knowledge.mjs` ↔ `ingest-knowledge-export.mjs` v1.0.0）零协商对接。
- 验证成本已摊销进既有 gate：`check:issues`、`check:knowledge-export`、`check:traceability` 均为本地秒级命令，无外部服务依赖。

## 5. 与 roadmap WI22 原文的对齐说明

WI22 原文链路为「KMS 发现 → ISSUE → ERP 修复 → 新 TC/证据 → KMS 再分析」。本试点走通的是其**前半环**（发现 → ISSUE → 导出 → 摄取 → 检索）：修复步骤归独立排期（32 条 open ISSUE 由台账追踪），修复→回归→再分析留作增量闭环。裁决（§6）因此针对「前半环 + 后半环路径」整体给出，后半环按已登记路径可复用同一管线，不构成裁决盲区（已在计划 Deferred But Adjudicated 登记 reopen trigger：首个 ISSUE 修复落地时）。

## 6. 常态化裁决

**裁决：推荐常态化（推荐）。**

理由：

1. **闭环时间达标**：全链在单 session 内走完，无跨 session 等待瓶颈；瓶颈不在流程而在修复排期，属资源问题而非机制问题。
2. **发现质量可复验且干净**：32/32 bijective、0 误报、0 重复发现——登记面没有噪音税，常态化不会放大垃圾台账。
3. **契约成本已付且冻结**：knowledge-export/v1 信封 + 封闭八型 typedLinks + 内容哈希寻址使跨仓对接零协商；再摄取是确定性重算（两次摄取字节一致已证）。
4. **缺陷可见**：新鲜度漂移（§3）是机制缺口而非根本缺陷，且已被试点捕获——证明该闭环对自身演化缺口也有发现能力。

常态化附加条件（随裁决生效的建议规则）：

- **R1 再摄取触发**：`docs/generated/knowledge-export/` 重生成（sourceCommit 变化）即触发 KMS 侧再摄取；在 ERP 侧导出 gate（`check:knowledge-export`）后追加一行"再摄取提醒"输出即可，不引入新服务。
- **R2 修复闭环沿用同一管线**：ISSUE 修复落地 → 回归 TC 转绿 → run 重录 → 再导出 → 再摄取 → 检索复验，路径与本次试点相同，无需新建流程。
- **R3 指标随闭环记录**：每轮闭环在分析/日志中记录 §2.4 表的五项核心指标（闭环时间、准确率、误报率、重复率、新鲜度），新鲜度不达标时必须显式登记而非静默。

## 7. 范围诚实声明

- 本试点未执行任何 ISSUE 修复；"修复→回归→再分析"后半环按 roadmap 原文属于闭环全链，但已由 ISSUE 台账追踪并登记为 Deferred But Adjudicated（reopen trigger：首个 ISSUE 修复落地）。
- 闭环时间按 session 粒度记录，各步未做独立秒表计时；如后续需要更细粒度 SLA，可在 gate 工具中加时间戳输出，不影响本裁决。
- 数据可复验：本报告所有 ID/计数均可由上列工件路径直接重算（本次复算命令留痕于本 session 工作记录）。
