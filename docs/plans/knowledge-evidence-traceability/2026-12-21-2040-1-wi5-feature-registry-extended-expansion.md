---
status: active
mission: knowledge-evidence-traceability
work-item: M2-WI5
verify: [feature-registry, adjudication, id-check, traceability, plan-status]
---

# 2026-12-21-2040-1 WI5 特性登记扩面（扩展与第二批 9 域 + common）

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M2 WI5（crm/cs/hr/aps/log/ct/drp/b2b/notify/common，口径同 WI4）
> Related: `docs/requirements/features/README.md` §5（裁决方法，WI4 交付）· `docs/plans/knowledge-evidence-traceability/2026-12-21-1911-1-wi4-feature-registry-core-expansion.md`（同口径先例与 worked examples）· `docs/context/id-namespaces.md`（FEAT 族）· `docs/age-guides/doc-organization.md`（design 目录→MOD 表）

## Current Baseline

以 2026-12-21 实仓为准（命令可复跑）：

- **WI4 已交付**（commit `2f11ec17a`）：`_adjudication.yaml`（`feature-adjudication/v1`）、features README §5 方法、`check-feature-registry.mjs --adjudication`、`check:adjudication` 接入聚合、10 域 449 候选已裁决、52 条新行。
- **本 WI 的 9 域登记表**：crm 1 行（`CRM-CPQ-001`，`proposed`）；cs/hr/aps/log/ct/drp/b2b/notify 八表为空；`common.features.yaml` 不存在。
- **候选 264 条**（`_candidates.md`，生成物）：crm 32 · cs 52 · hr 47 · aps 19 · log 25 · ct 33 · drp 30 · b2b 18 · notify 8。**没有 COMMON 段**：`tools/extract-features.mjs` 只扫描 `docs/requirements` 与 `docs/design`。
- **抽取器的已知缺陷（本 WI 不修）**：`tools/extract-features.mjs:63-68` 的 `mapModule` 检查 `parts[0] === 'design'`，但 `rel` 是相对各自 base 的路径（design 文件形如 `sales/x.md`），该分支永不命中——模块归属实际全靠标题关键词。修它会让现有 713 条候选 id 重排并破坏 WI4 账本，故只登记为 Deferred，本 WI 的 common 支持必须用"新 base + 显式路径优先规则"实现，不触碰既有映射。
- **docs/context 标题面**：8 个文件共 79 个 `#`–`####` 标题（`grep -rhE '^#{1,4} ' docs/context/*.md | wc -l`）。经抽取器既有规则（`walkMd` 跳过 `README.md`、同模块同名标题去重）后是 **70 条唯一候选**，是 common 候选的可复现来源。
- **`common` 当前不能通过 registry 门禁**：`tools/check-feature-registry.mjs` 的 `loadPrefixes()` 只解析物理目录单元为反引号的表行（`` `module-…/` `` 或 `` `（无物理目录）` ``），而 `docs/context/feature-module-prefixes.md:37` 的 common 行写作无反引号的 `（无物理目录）` → 实测只加载 19 个前缀、无 `common`。`common.features.yaml` 与账本 common 模块都会因此报「不在前缀表」；必须在 Phase 5 一并修（改表行格式 + 校验器自检断言）。
- **合并约束**：一旦 `_candidates.md` 出现 COMMON 段，`check:adjudication` 会要求每条当前候选都有账本条目；因此 common 的抽取与裁决必须在同一 Phase 内完成，不得跨 Phase 留红。
- **门禁基线**：`npm run check:traceability` 当前 exit 0（含 `check:adjudication`）。

## Goals

- 9 域 **264 条候选**全部裁决入账本（WI4 §5 口径），accepted 能力登记进 9 份登记表；crm 既有 `CRM-CPQ-001`（proposed）被候选认领且字段不变。
- 扩展 `extract-features.mjs`：新增 `docs/context` 扫描 base，路径优先映射到 `common`，生成 COMMON 段；再生成前后必须证明既有 713 条候选的 **id+标题集合**零变化（只新增 COMMON 段；source 行号因 `_candidates.md` 自身在扫描面内允许位移；只允许一次再生成）。
- 裁决 COMMON 候选并新建 `common.features.yaml`（`COMMON-<FEATURE>-<NNN>`，owner-doc 为跨模块机制 owner）。
- 账本对全部模块（10 + 9 + common）可对账；再生成投影；`npm run check:traceability` exit 0。

### Decision 1 — 口径继承 WI4，本计划只记录差异

裁决方法、粒度、决策枚举、优先级、合并编码、`registry:<id>` 约定、id 分配与 pending 上限全部沿用 `docs/requirements/features/README.md` §5（WI4 交付）；本计划不重述，只记录 WI5 特有的差异（common 候选源、crm proposed 行、抽取器扩展）。冷启动执行者必须先读 README §5 与 WI4 计划的 worked examples。理由：单一方法规范面，避免两份漂移。备选"在本计划重抄方法"被否（双维护）。

### Decision 2 — common 候选源限定 `docs/context`，路径优先映射

`extract-features.mjs` 增加 `docs/context` 扫描 base，并在 `mapModule` 最前面（仅对该 base）返回 `common`，先于关键词映射，保证 docs/context 的标题不会漂到业务模块、也不改变既有模块的编号。`docs/age-guides` 与 `docs/architecture` **不**纳入 common 候选源：前者是方法文档、后者是技术基线，能力 owner 应先是 `docs/context` 的跨切面机制文档（若未来需要另开 WI）。理由：79 个标题经既有规则（README 跳过 + 同名去重）得到 70 条唯一候选的封闭输入面，可复现；不触碰既有映射分支（其缺陷见 Deferred）。备选"手工在账本里编 COMMON 候选"被否：不可复现、无生成物对账。

### Decision 3 — COMMON id 与 owner

`COMMON-<FEATURE>-<NNN>`：MOD token 取前缀表已登记的 `common`（小写），MOD 段比较大小写不敏感（`id-namespaces.md` §1/§2）、canonical 输出大写 `COMMON`，登记表 `module` 字段为 `common`。owner-doc 必须是 `docs/context/**` 或 `docs/architecture/**` 的真实文件（跨模块机制的 owner），`owner`（文档登记表侧）为 `common`。理由：与 `id-namespaces.md` 的大小写归一规则一致，不新增前缀 token。备选"新增 `CMN` 前缀"被否：改前缀表属 MOD token 变更，无必要。

### Decision 4 — crm proposed 行只认领不改写

`CRM-CPQ-001`（`proposed`）必须被 crm 候选以 `existing` 认领（README §5.2 允许 proposed 目标）；其 `id/title/status/owner-doc/acceptance` 一律不改（status 裁决不是本 WI 范围）。无候选描述它时按 §5.3 补 `registry:CRM-CPQ-001` 条目。

### Decision 5 — 既有行零改动，编号口径同 WI4

9 域既有行只有 crm 1 行；其余从 `NNN=001` 起；crm 新能力从 `002` 起。写后经 `node tools/lib/registry.mjs --normalize feature-registry <文件>` 保持 id 有序；既有行字段零改动（唯一允许变化是顺序）。

## Non-Goals

- 不修 `extract-features.mjs` 的 design 子目录映射缺陷（会重排候选 id、破坏 WI4/WI5 账本；登记为 Deferred）。
- 不把 `docs/age-guides` / `docs/architecture` 纳入 common 候选源。
- 不改 crm 既有行的任何字段，不改业务代码、不加测试、不修覆盖缺口、不合并文档。
- 不做 WI6+（TC 登记表、测试注解、E2E 证据、ISSUE、文档规范化、KMS 导出）。
- 不改 kms、模型、Java 代码或生成物的手写内容。

## Task Route

- Type: `implementation-only change`（登记表数据填充 + 账本 + 抽取器小扩展 + 生成物再生成）
- Owner Docs: `docs/requirements/features/README.md` · `docs/context/id-namespaces.md` · `docs/age-guides/doc-organization.md` · `docs/architecture/feature-coverage.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）无特性裁决类方法；`grillme` 输入已细化。实现阶段 `Skill: none`；交付提交阶段 `Skill: git`。

## Infrastructure And Config Prereqs

- 仅 Node.js + `tools/vendor/js-yaml.mjs`；零新依赖、无服务/端口/数据库。
- 回滚：`git checkout -- docs/requirements/features/*.features.yaml docs/requirements/features/_candidates.md tools/extract-features.mjs tools/check-feature-registry.mjs docs/context/feature-module-prefixes.md docs/context/id-namespaces.md docs/architecture/feature-coverage.md docs/requirements/features/README.md docs/context/id-ledger.json docs/context/doc-registry.yaml docs/generated/flow-report state-machines/README.md docs/testing/feature-coverage.json docs/logs/2026/12-21.md` 并删除 `common.features.yaml`（账本 `_adjudication.yaml` 的 COMMON 段随同回滚）。

## Phase 1 — crm（32）+ cs（52）

Targets: `docs/requirements/features/crm.features.yaml`, `docs/requirements/features/cs.features.yaml`, `docs/requirements/features/_adjudication.yaml`
Skill: none

- [x] Add: crm 32 条、cs 52 条候选裁决（README §5 口径）；crm 既有 `CRM-CPQ-001` 以 existing 认领，新能力从 `CRM-…-002` 起；cs 从 `CS-…-001` 起；accepted 行带真实 owner-doc + 可观察 acceptance + ≥1 evidence。
- [x] Proof: `npm run check:adjudication` exit 0（模块 crm/cs 全覆盖，既有行全认领）；`npm run check:feature-registry` exit 0；crm 32/32、cs 52/52。

Exit Criteria:

- [x] 两模块候选全覆盖；每行被认领；owner-doc 全部存在；pending ≤ `max(1, ceil(5%))` 且每条带 owner/reopen/blocker。
- [x] crm 既有行 `CRM-CPQ-001` 的 id/title/status/owner-doc/acceptance 字段值逐字段不变（脚本比较，允许 `--normalize` 造成的行位移）。

## Phase 2 — hr（47）+ aps（19）

Targets: `docs/requirements/features/hr.features.yaml`, `docs/requirements/features/aps.features.yaml`, `docs/requirements/features/_adjudication.yaml`
Skill: none

- [x] Add: hr 47 条、aps 19 条候选裁决；两表为空，分别从 `HR-…-001`、`APS-…-001` 起。
- [x] Proof: `npm run check:adjudication` exit 0；`npm run check:feature-registry` exit 0；hr 47/47、aps 19/19。

Exit Criteria:

- [x] 两模块候选全覆盖；每行被认领；owner-doc 全部存在；pending 合规。

## Phase 3 — log（25）+ ct（33）+ drp（30）

Targets: `docs/requirements/features/log.features.yaml`, `docs/requirements/features/ct.features.yaml`, `docs/requirements/features/drp.features.yaml`, `docs/requirements/features/_adjudication.yaml`
Skill: none

- [x] Add: log 25、ct 33、drp 30 条候选裁决；三表为空，各从 `…-001` 起。
- [x] Proof: `npm run check:adjudication` exit 0；`npm run check:feature-registry` exit 0；25/25、33/33、30/30。

Exit Criteria:

- [x] 三模块候选全覆盖；每行被认领；owner-doc 全部存在；pending 合规。

## Phase 4 — b2b（18）+ notify（8）

Targets: `docs/requirements/features/b2b.features.yaml`, `docs/requirements/features/notify.features.yaml`, `docs/requirements/features/_adjudication.yaml`
Skill: none

- [x] Add: b2b 18、notify 8 条候选裁决；两表为空，各从 `…-001` 起。
- [x] Proof: `npm run check:adjudication` exit 0；`npm run check:feature-registry` exit 0；18/18、8/8。

Exit Criteria:

- [x] 两模块候选全覆盖；每行被认领；owner-doc 全部存在；pending 合规。

## Phase 5 — common（70）+ 生成物 + 全量门禁 + 收口

Targets: `tools/extract-features.mjs`, `tools/check-feature-registry.mjs`, `docs/requirements/features/_candidates.md`, `docs/requirements/features/common.features.yaml`, `docs/context/feature-module-prefixes.md`, `docs/context/id-namespaces.md`, `docs/architecture/feature-coverage.md`, `docs/requirements/features/README.md`, `docs/requirements/features/_adjudication.yaml`, `docs/context/id-ledger.json`, `docs/context/doc-registry.yaml`, `docs/generated/flow-report/`, `docs/testing/feature-coverage.json`, `docs/logs/2026/12-21.md`
Skill: git

- [x] Add: `extract-features.mjs` 增加 `docs/context` base + 路径优先 common 映射（Decision 2）；再生成 `_candidates.md`。
- [x] Proof: 只做**一次**再生成（`_candidates.md` 自身也在扫描面内，二次再生成会让自引用 source 行号漂移）。再生成前后 diff 只新增 `## COMMON` 段与头部文案；既有 713 条候选的 **id + 标题**集合零变化（脚本对比旧文件所有 `- \`` 行的 id/title 键集合 ⊆ 新文件；source 行号因 `_candidates.md` 自引用允许位移）。
- [x] Fix: `feature-module-prefixes.md:37` 的 common 行物理目录单元改为反引号 `` `（无物理目录）` ``，使 `loadPrefixes()` 加载 20 个前缀；`check-feature-registry.mjs --self-test` 增「common 前缀被加载」断言（实测 `loadPrefixes()`=20、`npm run check:feature-registry:self-test` exit 0）。
- [x] Add: COMMON 70 条候选裁决；新建 `common.features.yaml`（`COMMON-…-001` 起）；accepted 的 owner-doc 必须在 `docs/context/**` 或 `docs/architecture/**`。
- [x] Fix: 全量登记后的陈旧计数：`id-namespaces.md` 与 `feature-coverage.md` 的「19 表」改为「20 表」，`features/README.md:64` 的工具描述补上 `docs/context` 扫描面。
- [x] Add: `node tools/check-id-lifecycle.mjs --update`（新 FEAT id 入账本）、`node tools/check-doc-registry.mjs --sync-features`、`npm run gen:flow-report`、`npm run check:feature-coverage`；生成物全部纳入交付。
- [x] Proof: `npm run check:traceability` 全量 exit 0；单跑 `npm run check:feature-registry`、`npm run check:adjudication`、`npm run check:id-lifecycle`、`npm run check:test-index` 留证据。
- [x] Add: 每日开发日志顶部收口条目：9 域 + common 裁决汇总、新登记数、pending 清单、验证状态。
- [x] Follow-up: `## Deferred But Adjudicated` 每条带 owner 与重开触发。

Exit Criteria:

- [x] COMMON 70 条候选全覆盖且 `common.features.yaml` 通过 registry 校验；既有候选 id/title 零漂移；`loadPrefixes()` = 20。
- [x] `npm run check:traceability` exit 0（全量）；生成物无未提交漂移。
- [x] `docs/logs/2026/12-21.md` 有条目；`node tools/plan-status.mjs --check <本计划>` 通过。

## Execution

- Executor: wi5-executor

## Draft Review Record

- dispatch review #review-20261221T2045-2026-12-21-2040-1-wi5-feature-registry-extended-expansion-1-c3e8a15d to wi5-reviewer
- 2026-12-21：iteration 1，共识 reject #review-20261221T2045-2026-12-21-2040-1-wi5-feature-registry-extended-expansion-1-c3e8a15d
  - 阻塞：`common` 在登记表校验器的前缀解析中不可用。`tools/check-feature-registry.mjs:39-46` 的 `loadPrefixes` 只接受带反引号的 `` `module-…/` `` 或 `` `（无物理目录）` ``，而 `docs/context/feature-module-prefixes.md:37` 的 common 行写作 `（无物理目录）`（无反引号）；实测解析只得 19 个 token、不含 common。故 Phase 5 新建 `common.features.yaml` 会以「模块前缀 common 不在前缀表内」失败，账本 `common` 模块同样失败，而 Targets 未含前缀表或该解析器。需加修正步骤（优先给 common 行补反引号）并纳入 Targets/回滚。
  - 阻塞：COMMON 候选不是 79 条。`tools/extract-features.mjs:78-84` 的 walkMd 跳过 README.md（`docs/context/README.md` 有 5 个标题），且 :101 按标题去重（「目的」出现 5 次合并为 1）；实测 7 个被扫描文件共 74 个标题、70 个唯一标题 = 70 条候选。:120/:127「common（79）/COMMON 79 条候选裁决」与 Decision 2 :38「79 个标题」混淆标题数与候选数；计划的子集证明抓不到该误差。
  - 非阻塞：crm 既有行口径自相矛盾。Decision 5 :50 允许既有行「唯一变化是顺序」，Phase 1 exit :82 却要求 `git diff` 中该行无 `-` 行；`registry.mjs --normalize` 按 id 排序（tools/lib/registry.mjs:32/:312），新 id 如 `CRM-CALENDAR_CRM-002` 会排在 `CRM-CPQ-001` 之前，该行必然移动并出现 `-`/`+`。exit 应改为字段级比较。
  - 非阻塞：新增第 20 份登记表后，`docs/context/id-namespaces.md:37` 与 `docs/architecture/feature-coverage.md:13` 的「19 表」、`docs/requirements/features/README.md:64` 的抽取器扫描面描述会过期；计划 Targets 未含这些 owner doc。建议补更新步骤，或显式写「No owner-doc update required」及理由。
  - 非阻塞：`tools/extract-features.mjs` 的 `mapModule` 实际在 :63-68（design 分支 :65），:20 引用 :63-66；缺陷判断正确，行号需校正。Decision 3 :42「FEAT 语法大小写不敏感比较」用语不准：大小写不敏感的是 MOD 段（`docs/context/id-namespaces.md:26`/:121），canonical 输出大写。
  - 非阻塞：:126 的证明脚本只比较 `- \`` 候选行，不校验 source 行；`_candidates.md` 自身在扫描面内（6 条自引用 source），首次再生成的 source 行号不变，但第二次再生成会移位。建议把证明口径限定为候选 id/标题不变，或注明只允许一次再生成。

- dispatch review #review-20261221T2100-2026-12-21-2040-1-wi5-feature-registry-extended-expansion-2-f7b2d60e to wi5-reviewer
- 2026-12-21：iteration 2，共识 pass #review-20261221T2100-2026-12-21-2040-1-wi5-feature-registry-extended-expansion-2-f7b2d60e

## Verification

- payload 0d471e5f394fa6ba98aee983319614dead3d107cea3252021dd0f8ebb1ec2ba7 base=2f11ec17a1bdcba9cc5554f573db0e3e9c19f4de paths=["docs/context/doc-registry.yaml","docs/context/feature-module-prefixes.md","docs/context/id-ledger.json","docs/context/id-namespaces.md","docs/generated/flow-report/coverage.html","docs/generated/flow-report/index.html","docs/generated/flow-report/md/ErpApsOperationOrderStateMachine.md","docs/generated/flow-report/md/ErpAstAssetCapitalizationApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstAssetCapitalizationDocumentStateMachine.md","docs/generated/flow-report/md/ErpAstAssetStateMachine.md","docs/generated/flow-report/md/ErpAstDepreciationScheduleStateMachine.md","docs/generated/flow-report/md/ErpAstDisposalApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstDisposalDocumentStateMachine.md","docs/generated/flow-report/md/ErpAstInventoryStateMachine.md","docs/generated/flow-report/md/ErpAstMaintenanceStateMachine.md","docs/generated/flow-report/md/ErpAstMergeApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstMergeDocumentStateMachine.md","docs/generated/flow-report/md/ErpAstMovementApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstSplitApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstSplitDocumentStateMachine.md","docs/generated/flow-report/md/ErpAstValueAdjustmentApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstValueAdjustmentDocumentStateMachine.md","docs/generated/flow-report/md/ErpB2bAsnStateMachine.md","docs/generated/flow-report/md/ErpB2bEdiDocStateMachine.md","docs/generated/flow-report/md/ErpB2bPartnerProfileStateMachine.md","docs/generated/flow-report/md/ErpCrmEventStateMachine.md","docs/generated/flow-report/md/ErpCrmLeadStateMachine.md","docs/generated/flow-report/md/ErpCsTicketStateMachine.md","docs/generated/flow-report/md/ErpCtContractStateMachine.md","docs/generated/flow-report/md/ErpCtContractVersionStateMachine.md","docs/generated/flow-report/md/ErpCtRebateAgreementStateMachine.md","docs/generated/flow-report/md/ErpCtRebateSettlementStateMachine.md","docs/generated/flow-report/md/ErpDrpLineStateMachine.md","docs/generated/flow-report/md/ErpDrpPlanStateMachine.md","docs/generated/flow-report/md/ErpFinAccountingPeriodStateMachine.md","docs/generated/flow-report/md/ErpFinBadDebtApprovalStateMachine.md","docs/generated/flow-report/md/ErpFinBudgetScenarioApprovalStateMachine.md","docs/generated/flow-report/md/ErpFinBudgetScenarioDocumentStateMachine.md","docs/generated/flow-report/md/ErpFinEmployeeAdvanceApprovalStateMachine.md","docs/generated/flow-report/md/ErpFinEmployeeAdvanceDocumentStateMachine.md","docs/generated/flow-report/md/ErpFinExpenseClaimApprovalStateMachine.md","docs/generated/flow-report/md/ErpFinExpenseClaimDocumentStateMachine.md","docs/generated/flow-report/md/ErpFinNotesPayableStateMachine.md","docs/generated/flow-report/md/ErpFinNotesReceivableStateMachine.md","docs/generated/flow-report/md/ErpFinReconciliationDocumentStateMachine.md","docs/generated/flow-report/md/ErpFinVoucherDocumentStateMachine.md","docs/generated/flow-report/md/ErpHrEmploymentContractStateMachine.md","docs/generated/flow-report/md/ErpHrLeaveRequestStateMachine.md","docs/generated/flow-report/md/ErpHrSalaryApprovalStateMachine.md","docs/generated/flow-report/md/ErpHrSalaryPaymentStateMachine.md","docs/generated/flow-report/md/ErpHrTimesheetStateMachine.md","docs/generated/flow-report/md/ErpInvCostAdjustStateMachine.md","docs/generated/flow-report/md/ErpInvLandedCostStateMachine.md","docs/generated/flow-report/md/ErpInvOwnershipTransferStateMachine.md","docs/generated/flow-report/md/ErpInvStockMoveStateMachine.md","docs/generated/flow-report/md/ErpInvStockTakeStateMachine.md","docs/generated/flow-report/md/ErpInvTransferOrderStateMachine.md","docs/generated/flow-report/md/ErpLogShipmentStateMachine.md","docs/generated/flow-report/md/ErpMdSupplierApprovalStateMachine.md","docs/generated/flow-report/md/ErpMfgForecastStateMachine.md","docs/generated/flow-report/md/ErpMfgJobCardStateMachine.md","docs/generated/flow-report/md/ErpMfgMaterialIssueStateMachine.md","docs/generated/flow-report/md/ErpMfgMrpPlanStateMachine.md","docs/generated/flow-report/md/ErpMfgSubcontractOrderApprovalStateMachine.md","docs/generated/flow-report/md/ErpMfgSubcontractOrderDocumentStateMachine.md","docs/generated/flow-report/md/ErpMfgWorkOrderApprovalStateMachine.md","docs/generated/flow-report/md/ErpMfgWorkOrderDocumentStateMachine.md","docs/generated/flow-report/md/ErpMntRequestStateMachine.md","docs/generated/flow-report/md/ErpMntSparePartUsageApprovalStateMachine.md","docs/generated/flow-report/md/ErpMntSparePartUsageDocumentStateMachine.md","docs/generated/flow-report/md/ErpMntVisitStateMachine.md","docs/generated/flow-report/md/ErpPrjProjectSettlementApprovalStateMachine.md","docs/generated/flow-report/md/ErpPrjProjectSettlementDocumentStateMachine.md","docs/generated/flow-report/md/ErpPrjProjectStateMachine.md","docs/generated/flow-report/md/ErpPrjTaskStateMachine.md","docs/generated/flow-report/md/ErpPrjTimesheetStateMachine.md","docs/generated/flow-report/md/ErpPurInvoiceApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurInvoiceDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurOrderApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurOrderDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurPaymentApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurPaymentDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurQuotationApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurQuotationDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurReceiveApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurReceiveDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurRequisitionApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurRequisitionDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurReturnApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurReturnDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurRfqApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurRfqDocumentStateMachine.md","docs/generated/flow-report/md/ErpQaInspectionApprovalStateMachine.md","docs/generated/flow-report/md/ErpQaInspectionResultStateMachine.md","docs/generated/flow-report/md/ErpQaNonConformanceStateMachine.md","docs/generated/flow-report/md/ErpQaRecallApprovalStateMachine.md","docs/generated/flow-report/md/ErpQaRecallStateMachine.md","docs/generated/flow-report/md/ErpSalDeliveryApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalDeliveryDocumentStateMachine.md","docs/generated/flow-report/md/ErpSalInvoiceApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalInvoiceDocumentStateMachine.md","docs/generated/flow-report/md/ErpSalOrderApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalOrderDocumentStateMachine.md","docs/generated/flow-report/md/ErpSalQuotationApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalQuotationDocumentStateMachine.md","docs/generated/flow-report/md/ErpSalReceiptApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalReceiptDocumentStateMachine.md","docs/generated/flow-report/md/ErpSalReturnApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalReturnDocumentStateMachine.md","docs/generated/flow-report/md/ct-contract.md","docs/generated/flow-report/md/fin-voucher.md","docs/generated/flow-report/md/inv-move.md","docs/generated/flow-report/md/sal-approval.md","docs/generated/flow-report/model-ErpApsOperationOrderStateMachine.html","docs/generated/flow-report/model-ErpAstAssetCapitalizationApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstAssetCapitalizationDocumentStateMachine.html","docs/generated/flow-report/model-ErpAstAssetStateMachine.html","docs/generated/flow-report/model-ErpAstDepreciationScheduleStateMachine.html","docs/generated/flow-report/model-ErpAstDisposalApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstDisposalDocumentStateMachine.html","docs/generated/flow-report/model-ErpAstInventoryStateMachine.html","docs/generated/flow-report/model-ErpAstMaintenanceStateMachine.html","docs/generated/flow-report/model-ErpAstMergeApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstMergeDocumentStateMachine.html","docs/generated/flow-report/model-ErpAstMovementApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstSplitApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstSplitDocumentStateMachine.html","docs/generated/flow-report/model-ErpAstValueAdjustmentApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstValueAdjustmentDocumentStateMachine.html","docs/generated/flow-report/model-ErpB2bAsnStateMachine.html","docs/generated/flow-report/model-ErpB2bEdiDocStateMachine.html","docs/generated/flow-report/model-ErpB2bPartnerProfileStateMachine.html","docs/generated/flow-report/model-ErpCrmEventStateMachine.html","docs/generated/flow-report/model-ErpCrmLeadStateMachine.html","docs/generated/flow-report/model-ErpCsTicketStateMachine.html","docs/generated/flow-report/model-ErpCtContractStateMachine.html","docs/generated/flow-report/model-ErpCtContractVersionStateMachine.html","docs/generated/flow-report/model-ErpCtRebateAgreementStateMachine.html","docs/generated/flow-report/model-ErpCtRebateSettlementStateMachine.html","docs/generated/flow-report/model-ErpDrpLineStateMachine.html","docs/generated/flow-report/model-ErpDrpPlanStateMachine.html","docs/generated/flow-report/model-ErpFinAccountingPeriodStateMachine.html","docs/generated/flow-report/model-ErpFinBadDebtApprovalStateMachine.html","docs/generated/flow-report/model-ErpFinBudgetScenarioApprovalStateMachine.html","docs/generated/flow-report/model-ErpFinBudgetScenarioDocumentStateMachine.html","docs/generated/flow-report/model-ErpFinEmployeeAdvanceApprovalStateMachine.html","docs/generated/flow-report/model-ErpFinEmployeeAdvanceDocumentStateMachine.html","docs/generated/flow-report/model-ErpFinExpenseClaimApprovalStateMachine.html","docs/generated/flow-report/model-ErpFinExpenseClaimDocumentStateMachine.html","docs/generated/flow-report/model-ErpFinNotesPayableStateMachine.html","docs/generated/flow-report/model-ErpFinNotesReceivableStateMachine.html","docs/generated/flow-report/model-ErpFinReconciliationDocumentStateMachine.html","docs/generated/flow-report/model-ErpFinVoucherDocumentStateMachine.html","docs/generated/flow-report/model-ErpHrEmploymentContractStateMachine.html","docs/generated/flow-report/model-ErpHrLeaveRequestStateMachine.html","docs/generated/flow-report/model-ErpHrSalaryApprovalStateMachine.html","docs/generated/flow-report/model-ErpHrSalaryPaymentStateMachine.html","docs/generated/flow-report/model-ErpHrTimesheetStateMachine.html","docs/generated/flow-report/model-ErpInvCostAdjustStateMachine.html","docs/generated/flow-report/model-ErpInvLandedCostStateMachine.html","docs/generated/flow-report/model-ErpInvOwnershipTransferStateMachine.html","docs/generated/flow-report/model-ErpInvStockMoveStateMachine.html","docs/generated/flow-report/model-ErpInvStockTakeStateMachine.html","docs/generated/flow-report/model-ErpInvTransferOrderStateMachine.html","docs/generated/flow-report/model-ErpLogShipmentStateMachine.html","docs/generated/flow-report/model-ErpMdSupplierApprovalStateMachine.html","docs/generated/flow-report/model-ErpMfgForecastStateMachine.html","docs/generated/flow-report/model-ErpMfgJobCardStateMachine.html","docs/generated/flow-report/model-ErpMfgMaterialIssueStateMachine.html","docs/generated/flow-report/model-ErpMfgMrpPlanStateMachine.html","docs/generated/flow-report/model-ErpMfgSubcontractOrderApprovalStateMachine.html","docs/generated/flow-report/model-ErpMfgSubcontractOrderDocumentStateMachine.html","docs/generated/flow-report/model-ErpMfgWorkOrderApprovalStateMachine.html","docs/generated/flow-report/model-ErpMfgWorkOrderDocumentStateMachine.html","docs/generated/flow-report/model-ErpMntRequestStateMachine.html","docs/generated/flow-report/model-ErpMntSparePartUsageApprovalStateMachine.html","docs/generated/flow-report/model-ErpMntSparePartUsageDocumentStateMachine.html","docs/generated/flow-report/model-ErpMntVisitStateMachine.html","docs/generated/flow-report/model-ErpPrjProjectSettlementApprovalStateMachine.html","docs/generated/flow-report/model-ErpPrjProjectSettlementDocumentStateMachine.html","docs/generated/flow-report/model-ErpPrjProjectStateMachine.html","docs/generated/flow-report/model-ErpPrjTaskStateMachine.html","docs/generated/flow-report/model-ErpPrjTimesheetStateMachine.html","docs/generated/flow-report/model-ErpPurInvoiceApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurInvoiceDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurOrderApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurOrderDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurPaymentApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurPaymentDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurQuotationApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurQuotationDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurReceiveApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurReceiveDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurRequisitionApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurRequisitionDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurReturnApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurReturnDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurRfqApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurRfqDocumentStateMachine.html","docs/generated/flow-report/model-ErpQaInspectionApprovalStateMachine.html","docs/generated/flow-report/model-ErpQaInspectionResultStateMachine.html","docs/generated/flow-report/model-ErpQaNonConformanceStateMachine.html","docs/generated/flow-report/model-ErpQaRecallApprovalStateMachine.html","docs/generated/flow-report/model-ErpQaRecallStateMachine.html","docs/generated/flow-report/model-ErpSalDeliveryApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalDeliveryDocumentStateMachine.html","docs/generated/flow-report/model-ErpSalInvoiceApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalInvoiceDocumentStateMachine.html","docs/generated/flow-report/model-ErpSalOrderApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalOrderDocumentStateMachine.html","docs/generated/flow-report/model-ErpSalQuotationApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalQuotationDocumentStateMachine.html","docs/generated/flow-report/model-ErpSalReceiptApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalReceiptDocumentStateMachine.html","docs/generated/flow-report/model-ErpSalReturnApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalReturnDocumentStateMachine.html","docs/generated/flow-report/model-ct-contract.html","docs/generated/flow-report/model-fin-voucher.html","docs/generated/flow-report/model-inv-move.html","docs/generated/flow-report/model-sal-approval.html","docs/generated/flow-report/validation.html","docs/architecture/feature-coverage.md","docs/logs/2026/12-21.md","docs/plans/knowledge-evidence-traceability/2026-12-21-2040-1-wi5-feature-registry-extended-expansion.md","docs/requirements/features/README.md","docs/requirements/features/_adjudication.yaml","docs/requirements/features/_candidates.md","docs/requirements/features/aps.features.yaml","docs/requirements/features/b2b.features.yaml","docs/requirements/features/common.features.yaml","docs/requirements/features/crm.features.yaml","docs/requirements/features/cs.features.yaml","docs/requirements/features/ct.features.yaml","docs/requirements/features/drp.features.yaml","docs/requirements/features/hr.features.yaml","docs/requirements/features/log.features.yaml","docs/requirements/features/notify.features.yaml","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","docs/testing/feature-coverage.json","state-machines/README.md","tools/check-feature-registry.mjs","tools/extract-features.mjs"]
- pass feature-registry 20261221T2125 exit=0 payload=0d471e5f394fa6ba98aee983319614dead3d107cea3252021dd0f8ebb1ec2ba7
- pass adjudication 20261221T2125 exit=0 payload=0d471e5f394fa6ba98aee983319614dead3d107cea3252021dd0f8ebb1ec2ba7
- pass id-check 20261221T2125 exit=0 payload=0d471e5f394fa6ba98aee983319614dead3d107cea3252021dd0f8ebb1ec2ba7
- pass traceability 20261221T2125 exit=0 payload=0d471e5f394fa6ba98aee983319614dead3d107cea3252021dd0f8ebb1ec2ba7
- pass plan-status 20261221T2125 exit=0 payload=0d471e5f394fa6ba98aee983319614dead3d107cea3252021dd0f8ebb1ec2ba7

## Closure

- dispatch audit #audit-20261221T2135-2026-12-21-2040-1-wi5-feature-registry-extended-expansion-1-9e0b37c2 to wi5-auditor
- accepted #audit-20261221T2135-2026-12-21-2040-1-wi5-feature-registry-extended-expansion-1-9e0b37c2: WI5 extended expansion verified (334 candidates=264+70 / 57 rows / loadPrefixes=20 / candidates 713→783 with zero pre-existing id-title loss or module move / CRM-CPQ-001 fields identical / all gates exit 0 / payload snapshot recomputed) sample=37 disagreements=2 rate=5.4% (HR-CUSTOM_TABLE-044 merged into HR-SHIFT-010 though content is leave-calendar matrix; CS-SUBCONTRACTORDER-043 rejected though MFG-STATE-003 already registers the manufacturing state machine) non-blocking residual: 6 entity evidence strings cite abbreviated ORM filenames app-erp-ct/app-erp-log that do not exist (entities ErpCtDocument/ErpLogShipment/ErpLogCarrier/ErpLogCarrierConfig/ErpCtContract do exist) payload=0d471e5f394fa6ba98aee983319614dead3d107cea3252021dd0f8ebb1ec2ba7 ownership=whole-files

## Deferred But Adjudicated

### extract-features 的 design 子目录映射缺陷

- Classification: `watch-only residual`
- Why Not Blocking Closure: `mapModule` 的 design 分支永不命中（路径相对 base），导致模块归属全靠关键词。修复会重排全部候选 id、使 WI4/WI5 账本键失效，需要一次带迁移方案的独立重建；本 WI 用路径优先规则绕开而不触碰该分支。
- Successor Required: `yes`（backlog: feature-extraction；下一次候选清单重建）
- Reopen Trigger: 决定重建候选清单并同步迁移账本时。

### common 候选未覆盖 docs/age-guides / docs/architecture

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: Decision 2 明确本轮 common 候选源限 docs/context；guides/architecture 的跨切面能力可由后续裁决补登（账本允许追加条目）。
- Successor Required: `yes`（WI17 文档规范化盘点时再裁决）
- Reopen Trigger: WI17 或下一轮 common 扩面。

### accepted 特性的实现/测试缺口

- Classification: `watch-only residual`
- Why Not Blocking Closure: 覆盖缺口是 report-only 交付物；补测试/实现锚点归 WI7/WI13/WI16。
- Successor Required: `yes`（WI7/WI13）
- Reopen Trigger: WI7/WI13 启动或 coverage 缺口清单更新时。
