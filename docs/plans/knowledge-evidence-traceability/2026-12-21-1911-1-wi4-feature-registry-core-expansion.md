---
status: active
mission: knowledge-evidence-traceability
work-item: M2-WI4
verify: [feature-registry, adjudication, id-check, traceability, plan-status]
---

# 2026-12-21-1911-1 WI4 特性登记扩面（核心与运营 10 域）

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M2 WI4（md/inv/pur/sal/fin/ast/prj/mfg/qa/mnt 逐域裁决 `_candidates.md` 候选（粒度按业务能力而非实体）并补 owner-doc 与 acceptance；每域批次为计划内阶段）
> Related: `docs/requirements/features/README.md`（owner）· `docs/architecture/feature-coverage.md` · `docs/architecture/feature-annotation.md` · `docs/context/id-namespaces.md`（FEAT 族）· `docs/architecture/registry-schema.md`（登记表信封）· `docs/plans/2026-12-20-1-wi-f1-feature-registry.md`（试点裁决先例）

## Current Baseline

以 2026-12-21 实仓为准（命令可复跑）：

- **已登记特性 27 条 / 4 个模块**：本 WI 10 域内既有 **26 条**——sal 10（`SAL-QUOTATION-001`、`SAL-ORDER-002`、`SAL-SHIPMENT-003`、`SAL-INVOICE-004`、`SAL-RETURN-005`、`SAL-STATE-006`、`SAL-USECASE-007`（deprecated）、`SAL-DASHBOARD-008`、`SAL-PRICE-009`、`SAL-WIZARD-010`（deprecated，successor 为 crm `CRM-CPQ-001`））、inv 8（`INV-<FEATURE>-001`…`-008`，FEATURE 段各异，完整列表见登记表）、fin 8（`FIN-<FEATURE>-001`…`-008`，同）；crm 1 条（`CRM-CPQ-001`）属 WI5 面、不在本 WI 认领范围。md/pur/ast/prj/mfg/qa/mnt 七域登记表为空（`grep -c 'id: <MOD>-'` = 0）。
- **候选清单 449 条（本 WI 的 10 域）**：`docs/requirements/features/_candidates.md`（生成物，`node tools/extract-features.mjs` 从 `docs/requirements/**` 与 `docs/design/**` 的 markdown 标题抽取）——md 36 · inv 82 · pur 44 · sal 40 · fin 106 · ast 23 · prj 55 · mfg 37 · qa 23 · mnt 3（全仓 713，其余 264 属 WI5）。候选 id 形如 `FIN-DOC-012` / `MD-MASTER_DATA-001`，每条带 `source: 文件:行`。
- **候选不是特性**：抽取面是标题，含大量文档结构标题（如 `AST-DOC-005`「1.3 折旧金额计算规则」）、术语表条目、集成测试场景标题、以及同一能力在 README/UC/状态机文档中的重复面。试点 sal/inv/fin 的 26 条登记是人工/AI 逐条确认的产物，但**没有裁决账本**：确认过程只在登记表注释与日志里。
- **无候选覆盖校验**：`tools/check-feature-registry.mjs`（245 行）只校验登记表 schema/前缀/owner-doc/status；`_candidates.md` 与登记表之间没有任何机械对账，未确认候选会被静默遗忘（`_candidates.md` 头部只写「拒绝条目在下方逐条标注」，但它是生成物，没有承载面）。
- **文档登记表的反向约束**：`docs/context/doc-registry.yaml`（WI3，368 条）的 `features` 必须是特性 `owner-doc` 反向映射的**超集**，由 `tools/check-doc-registry.mjs` 在 `check:traceability` 内强制（`tools/check-doc-registry.mjs:306-307`、`package.json:46`）。新增 owner-doc 映射会让该检查变红，而该工具目前只有 `--register/--move/--set-status/--retire`，没有写 `features` 的命令。
- **特性驱动的生成物**：`tools/gen-flow-report.mjs` 输入含 `docs/requirements/features/*.features.yaml`，产出 `docs/generated/flow-report/`（217 个文件）；`tools/check-feature-coverage.mjs` 缺省模式重写 `docs/testing/feature-coverage.json`。登记新特性后两者必须再生成，否则 `npm run check:traceability` 的 `check:flow-report --check` / 覆盖率生成物会漂移。
- **覆盖缺口是 report-only**：新特性初期大多无 xbiz 锚点/TC，`check-feature-coverage` 只报告缺口、exit 0；缺口修复归 WI7/WI13/WI16。
- **门禁基线**：`npm run check:traceability` 当前 exit 0（HEAD `40ea316a5`）。

## Goals

- 对 10 域全部 **449 条候选**逐条裁决，写入机器可读裁决账本 `docs/requirements/features/_adjudication.yaml`：每条候选恰好一条记录（accepted / existing / deprecated / rejected / pending），accepted/existing/deprecated 必须带 feature id，rejected/pending 必须带 rationale。
- 把全部 accepted 业务能力登记进 10 份 `<mod>.features.yaml`（`status: accepted`，真实 `owner-doc`，可观察 `acceptance`），id 按模块单调分配、绝不复用。
- 扩展 `tools/check-feature-registry.mjs` 做候选↔账本↔登记表三方对账（`--adjudication`）：候选全覆盖、accepted 必有登记行、每行必被账本认领、决策枚举合法、id 不复用。
- 再生成 flow-report 与 feature-coverage.json，全量 `npm run check:traceability` exit 0。
- pending 与 rejected 都留痕：不得静默丢弃候选（roadmap Non-Goals 明列）。

### Decision 1 — 粒度 = 业务能力，不是标题、章节或实体

一个登记特性 = 一个**可独立验收的业务能力**（有明确业务结果、可被至少一个 UC/xbiz 方法/测试锚定）。合并规则：文档章节编号与子标题（`1.1`、`五、`）并入所属能力；README 概述、术语表、集成场景标题并入其描述的能力或拒绝；同一能力在 README/UC/状态机/页面文档中的多个候选合并为一条。实体 CRUD 不按实体拆（"粒度按业务能力而非实体"）：除非该实体有独立状态机或独立业务规则，否则归入域级能力。拆分规则：两个候选若各自有独立的业务规则且可分别验收，则拆成两条。理由：候选来自标题层级，直接映射会得到章节树而不是产品能力面。

**优先级（冷启动必须能复现同一结果）**：

1. 候选描述的能力已被任何模块登记（含跨域） → `existing`/`deprecated`，`feature` 指向该行，不改建新行。
2. 未被登记、属本 WI 模块、且有真实锚点 → `accepted`（新行）。
3. 未被登记、锚点属于本 WI 之外的模块 → 该模块已有行则 `existing`；该模块不在本 WI 范围（如 crm）则 `pending`（owner = 该模块的 WI，如 WI5），rationale 写明归属。
4. 非能力标题 / 无锚点 → `rejected` 或 `pending`（Decision 2）。

**worked examples（同一规则的正反例）**：

- `SAL-DOC-003`（`_candidates.md:1423`）同时指向 sal `SAL-WIZARD-010`（deprecated）与 crm `CRM-CPQ-001`（successor）→ 记 `deprecated`，`feature: SAL-WIZARD-010`，rationale 注明 successor。
- `SAL-ERPCRMTERRITORY-004`（`_candidates.md:1425`）是 crm 能力却被抽取器归到 sal（`extract-features.mjs:63-66` 的子目录映射缺陷）→ crm 无 territory 登记行，记 `pending`（owner: WI5，blocker: crm 域裁决不在 WI4，reopen: WI5 启动），**不得**在 sal 新建重复能力。
- `AST-DOC-005`「1.3 折旧金额计算规则」→ 并入折旧计提能力，不得因标题独立成行。
- 带章节编号的 `FIN-DOC-0xx` → 并入所属能力；若整章是一个独立业务结果（如期末结账）则保留一条。

### Decision 2 — 决策枚举与证据门槛

账本 `decision` ∈ `accepted | existing | deprecated | rejected | pending`：

- `accepted`：本 WI 新增登记行（必有 `feature`，且该 id 在本 WI 新建）。
- `existing`：映射到既有登记行（status 为 `accepted` 或 `proposed`；10 域内 24 条 accepted + crm `CRM-CPQ-001` proposed；必有 `feature`；可跨模块）。认领义务只对 in-scope 模块的登记行成立。
- `deprecated`：映射到既有 **deprecated** 行（`SAL-USECASE-007`、`SAL-WIZARD-010`；必有 `feature`）。与 `existing` 按目标行 status 互斥，不重叠。
- `rejected`：非业务能力 / 与既有重复 / 无实现证据；必有 `rationale`。
- `pending`：证据不足无法裁决；必有 `rationale` + `owner` + `reopen`，全部列在报告里。

`accepted` 的硬门槛：`owner-doc` 是真实存在且确实拥有该能力的设计文档（不是随便一个链接）；`acceptance` 是可观察结果而非标题复述；`evidence` 至少 1 个真实锚点（xbiz 方法 / view 页面 / processor / UC 定义 / TC）。零锚点 → 只能 `rejected` 或 `pending`，不得 accepted。理由：登记不是许愿池；覆盖对账消费登记表，假 accepted 会制造假覆盖。这些义务是 `--adjudication` 的机器校验项（evidence 非空、feature 归属性、owner/reopen/blocker 完整性）。备选"只有 accepted/rejected 两态"被否：会迫使证据不足的候选被硬判，重开时无历史。残余风险：5 个决策态的语义边界仍需裁决者判断，由 worked examples 与审计采样收敛。

### Decision 3 — ID 分配：模块内单调、永不复用

`NNN` = 该模块现存全部行（含 deprecated）的最大编号 + 1，随后按候选 id 升序逐个递增。`FEATURE` 段由能力名英文/域术语归一为 1–2 段大写蛇形（`[A-Z][A-Z0-9_]*`），同一模块内避免与既有段重复（可读性，非唯一性约束）。不重编号、不补空洞、不复用 deprecated 编号；新行一律 `status: accepted`。写入后必须跑 `node tools/lib/registry.mjs --normalize feature-registry <改动的 features 文件...>` 使文件保持 id 有序（WI2 信封）；既有行的字段零改动，唯一允许的变化是文件内顺序。理由：C1 身份不变量；编号不连续是合法状态。备选"复用最小空号"被否：会让已废弃编号指向新语义，破坏可解析性。

### Decision 4 — 账本 schema 与候选对齐

`docs/requirements/features/_adjudication.yaml`：顶层 `schema: feature-adjudication/v1` + `modules: {<mod>: [entries]}`，条目字段 `candidate`（`_candidates.md` 的 id，必填且全局唯一）、`title`、`source`、`decision`、`feature`、`rationale`、`evidence`（列表）、`owner`/`reopen`/`blocker`（pending 必填）、`history`（可选，改判记录）。对账语义：

- 当前候选集合 ⊆ 账本 candidate 集合（历史条目保留）。
- 账本 accepted/existing/deprecated 的 `feature` 必须存在于登记表。
- 每个 in-scope 登记行必须被**至少一个** accepted/existing/deprecated 条目认领（允许多对一：多个候选描述同一能力）；同一 feature 不得同时被 `accepted` 与 `existing`/`deprecated` 认领，`accepted` 的 feature 必须是本 WI 新建的行。
- 对账范围按账本 `modules` 中**已出现的模块**逐模块执行；未出现的模块在对应阶段前为 report-only（"尚未裁决"）。跨域条目归属其 `candidate` 的模块前缀（候选生成时的模块），`feature` 可指向别的模块。
- 改判**不追加重复 candidate 条目、不删除旧条目**：在条目的 `history` 列表追加 `{date, decision, feature?, rationale}`（history 只增；非空时顶层当前裁决必须等于最后一条 history 的 decision/feature）。这样候选唯一、合并（多候选→一 feature）与历史保留三者同时成立。

`_candidates.md` 仍只由 `extract-features` 生成，**不手写**。

### Decision 5 — rejected 不是删除，pending 不是免罪

rejected 候选永久留在账本（可复查、可改判：经 `history` 记录，见 Decision 4）。pending 必须有 owner（后继 WI 或某域负责人）、reopen 触发与 blocker（缺什么证据）；每域 pending 上限 = `max(1, ceil(5% × 该域候选数))`；单域候选 ≤10 时上限为 1 且该条必须由结束审计逐条复核；超限则该域阶段不得标完成。不得为了"全绿"把证据不足的候选硬判 accepted。备选"允许无限 pending"被否：roadmap 要求全量裁决，pending 只能是少数证据黑洞。

### Decision 6 — 文档登记表的反向特性面由 `--sync-features` 机械补齐

`check-doc-registry.mjs` 的 `features ⊇ reverse(owner-doc)` 不变量在新增 owner-doc 后必然触发红。裁定：给 `check-doc-registry.mjs` 增加 `--sync-features`：读取特性登记表的 `owner-doc` 反向映射，对每个文档条目做**并集补齐**（只增不减，保留人工额外关联），然后经登记表序列化写回；`docs/context/doc-registry.yaml` 纳入本 WI 交付路径。备选"手工逐条编辑 368 条登记表"被否：易漏且不可复现；备选"放宽不变量"被否：那是 WI3 已接受的机器一致性保证。

### Decision 7 — 一 WI 一计划、域批次为计划内阶段；以阶段门禁与审计采样控制质量风险

roadmap WI4 行明写「每域批次为计划内阶段」，而计划格式上限 6 个 Phase，故把 10 域按 2–3 域一组编成 5 个阶段；不把 WI4 拆成两个 work item（拆分需改 roadmap 与依赖图，且与该行措辞冲突）。规模风险（449 条 > 试点 26 条）用三重控制：每阶段独立 exit gate、Decision 1 的确定性优先级 + worked examples、结束审计的独立复裁决采样。采样规则是可执行的：

- **抽样**：每模块按 `sha256(candidate id)` 升序取前 `ceil(10%)`，全仓合计不足 20 条时按同一哈希序跨模块补足到 20；样本清单写入 `## Closure` 收据。
- **比较单元**：每条样本比较三元组 `{decision, feature|null, 合并组}`（合并组 = 与样本候选共享同一 feature 的候选集合）；任一不同即分歧，rationale 文字差异不算。
- **报告位置**：`## Closure` 收据必须含字段 `sample=<n> disagreements=<k> rate=<pct>`，并逐条列出分歧（`candidate: executor→auditor`）。
- **后果**：rate > 10% → 拒绝收口，受影响域重做；rate ≤ 10% 才能 accepted。

备选"拆成 WI4a/WI4b"被记录为审查建议，理由如上不采纳；备选"每域双独立裁决者"被否：成本翻倍且与既有单执行者+独立审计的流程模型不一致。

## Non-Goals

- 不做 WI5 的 9 域 + common（aps/crm/cs/hr/ct/drp/log/b2b/notify/common）。
- 不改业务代码、不加测试、不修覆盖缺口（report-only；归 WI7/WI13/WI16）。
- 不重命名/合并/删除既有 27 条特性，不改其 id/title/owner-doc/acceptance（10 域内 26 条；crm 那条不动）。
- 不合并或规范化设计文档（WI17），不改 `_candidates.md` 生成物，不改 `extract-features.mjs` 抽取规则。
- 不改 `id-namespaces.md` 的 FEAT 族语法（已够用），不新增 ID 族。
- 不改 kms、模型文件、Java 代码或任何生成物手写内容（生成物只由工具再生成）。

## Task Route

- Type: `implementation-only change`（登记表数据填充 + 账本 + 校验器扩展 + 生成物再生成；不改运行时行为/契约/模型）
- Owner Docs: `docs/requirements/features/README.md` · `docs/architecture/feature-coverage.md` · `docs/architecture/feature-annotation.md` · `docs/context/id-namespaces.md` · `docs/architecture/registry-schema.md` · `docs/age-guides/doc-organization.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）无特性裁决类方法；`grillme` 的输入是已细化的 WI4 行。实现阶段 `Skill: none`；交付提交阶段 `Skill: git`。

## Infrastructure And Config Prereqs

- 仅 Node.js + `tools/vendor/js-yaml.mjs`；零新依赖、无服务/端口/数据库。
- 回滚：`git checkout -- docs/requirements/features/*.features.yaml tools/check-feature-registry.mjs tools/check-doc-registry.mjs docs/context/doc-registry.yaml docs/context/id-ledger.json docs/generated/flow-report docs/testing/feature-coverage.json package.json docs/requirements/features/README.md docs/age-guides/doc-organization.md docs/architecture/registry-schema.md` 并删除 `_adjudication.yaml`（账本与登记表同交付原子）。

## Phase 1 — 裁决基础设施 + md（36）

Targets: `docs/requirements/features/_adjudication.yaml`, `tools/check-feature-registry.mjs`, `docs/requirements/features/README.md`, `docs/requirements/features/md.features.yaml`, `docs/architecture/registry-schema.md`, `package.json`
Skill: none

- [x] Add: `_adjudication.yaml` schema（Decision 4）与首域 `md` 的 36 条裁决；`md.features.yaml` 写入 accepted 行（owner-doc 指向 `docs/design/master-data/**` 真实文件，acceptance 可观察）。
- [x] Add: `check-feature-registry.mjs` 增 `--adjudication` 模式：账本 schema/决策枚举/候选全覆盖/feature 归属性/登记行必有认领/多对一合并合法/pending 三字段与 5% 上限/历史条目 report-only；`--self-test` 增对应故障类；`package.json` 增 `check:adjudication` 并接入 `check:traceability`。
- [x] Add: `docs/requirements/features/README.md` 增"候选与裁决账本"章节（决策枚举、粒度规则、id 分配、pending 义务、账本与 `_candidates.md` 的关系）。
- [x] Add: `docs/architecture/registry-schema.md` 的 kind 表增加 `_adjudication.yaml` 行（`feature-adjudication/v1`，excluded：决策记录非 ID 登记表，schema 归 features README）。
- [x] Proof: `node tools/check-feature-registry.mjs --adjudication` exit 0；`npm run check:feature-registry` exit 0；`md` 域候选 36/36 有账本条目。

Exit Criteria:

- [x] md 登记表含全部 accepted 能力行，id 合法且不复用；owner-doc 全部存在。
- [x] 账本对 md 36 条候选全覆盖，无重复 candidate；每个 accepted 条目有登记行，且每个 md 登记行至少被一条条目认领（多对一合法）。
- [x] 校验器 `--adjudication` 与其自检通过；README 裁决规则成文。

## Phase 2 — inv（82）+ pur（44）

Targets: `docs/requirements/features/inv.features.yaml`, `docs/requirements/features/pur.features.yaml`, `docs/requirements/features/_adjudication.yaml`
Skill: none

- [x] Add: inv 82 条候选裁决；既有 8 行（`INV-001`–`008`）逐条 `existing` 认领；新能力登记并分配 `INV-009` 起。
- [x] Add: pur 44 条候选裁决；pur 空表，新能力从 `PUR-001` 起分配。
- [x] Proof: `node tools/check-feature-registry.mjs --adjudication` exit 0；`npm run check:feature-registry` exit 0；inv 82/82、pur 44/44 覆盖。

Exit Criteria:

- [x] 两域候选全覆盖；每行被账本认领；owner-doc 全部存在；每域 pending ≤ 5% 且每条带 owner/reopen/blocker。
- [x] 无 id 重复、无 deprecated 编号复用；登记表按 id 有序（WI2 信封）。

## Phase 3 — sal（40）+ fin（106）

Targets: `docs/requirements/features/sal.features.yaml`, `docs/requirements/features/fin.features.yaml`, `docs/requirements/features/_adjudication.yaml`
Skill: none

- [x] Add: sal 40 条候选裁决；既有 10 行（含 2 条 deprecated：`SAL-USECASE-007`、`SAL-WIZARD-010`）逐条 `existing`/`deprecated` 认领；新能力从 `SAL-011` 起。
- [x] Add: fin 106 条候选裁决；既有 8 行认领；新能力从 `FIN-009` 起。
- [x] Proof: `node tools/check-feature-registry.mjs --adjudication` exit 0；sal 40/40、fin 106/106 覆盖；`npm run check:feature-registry` exit 0。

Exit Criteria:

- [x] 两域候选全覆盖；既有行**字段**零改动（唯一允许的文件变化是新增行与按 id 重排）。
- [x] 每域 pending ≤ 5% 且每条带 owner/reopen/blocker；owner-doc 全部存在。

## Phase 4 — ast（23）+ prj（55）+ mfg（37）

Targets: `docs/requirements/features/ast.features.yaml`, `docs/requirements/features/prj.features.yaml`, `docs/requirements/features/mfg.features.yaml`, `docs/requirements/features/_adjudication.yaml`
Skill: none

- [x] Add: ast 23 条（从 `AST-001` 起）、prj 55 条（`PRJ-001` 起）、mfg 37 条（`MFG-001` 起）裁决与登记；三表当前为空。
- [x] Proof: `node tools/check-feature-registry.mjs --adjudication` exit 0；三域覆盖 23/23、55/55、37/37；`npm run check:feature-registry` exit 0。

Exit Criteria:

- [x] 三域候选全覆盖；owner-doc 全部存在；每域 pending ≤ 5% 且每条带 owner/reopen/blocker。

## Phase 5 — qa（23）+ mnt（3）+ 生成物 + 全量门禁 + 收口

Targets: `docs/requirements/features/qa.features.yaml`, `docs/requirements/features/mnt.features.yaml`, `docs/generated/flow-report/`, `docs/testing/feature-coverage.json`, `docs/context/id-ledger.json`, `docs/context/doc-registry.yaml`, `tools/check-doc-registry.mjs`, `docs/age-guides/doc-organization.md`, `docs/logs/2026/12-21.md`
Skill: git

- [x] Add: qa 23 条（`QA-001` 起）、mnt 3 条（`MNT-001` 起）裁决与登记。
- [x] Add: 运行 `node tools/check-id-lifecycle.mjs --update` 把全部新 FEAT id 写入账本（append-only）。
- [x] Add: `check-doc-registry.mjs` 实现 `--sync-features`（并集补齐反向 owner-doc 映射，序列化写回，`--self-test` 增故障类），更新 `doc-organization.md` 的写命令清单（现有四个 + `--sync-features`），运行它并交付 `docs/context/doc-registry.yaml`。
- [x] Add: 再生成依赖特性的投影：`npm run gen:flow-report` 与 `npm run check:feature-coverage`（缺省模式写 `feature-coverage.json`）；生成物全部纳入交付路径。
- [x] Proof: `npm run check:traceability` 全量 exit 0；单跑 `npm run check:feature-registry`、`node tools/check-feature-registry.mjs --adjudication`、`npm run check:id-lifecycle`、`npm run check:test-index` 留证据。
- [x] Add: 每日开发日志 `docs/logs/2026/12-21.md` 顶部（倒序）收口条目：10 域 449 候选裁决汇总（accepted/existing/deprecated/rejected/pending 计数）、新登记数、pending 清单、验证状态。
- [x] Follow-up: `## Deferred But Adjudicated` 每条带 owner WI 与重开触发条件。

Exit Criteria:

- [x] 10 域 449/449 候选有账本条目；summary 计数与账本一致。
- [x] `npm run check:traceability` exit 0（全量）；flow-report 与 feature-coverage.json 无未提交漂移。
- [x] `docs/logs/2026/12-21.md` 有条目；`node tools/plan-status.mjs --check <本计划>` 通过。

## Execution

- Executor: wi4-executor

## Draft Review Record

- dispatch review #review-20261221T1920-2026-12-21-1911-1-wi4-feature-registry-core-expansion-1-d5b3a807 to wi4-reviewer
- 2026-12-21：iteration 1，共识 reject #review-20261221T1920-2026-12-21-1911-1-wi4-feature-registry-core-expansion-1-d5b3a807
  - 账本 schema 自相矛盾，合并/改判不可执行：Decision 1（:35）要求同一能力的多个候选「合并为一条」，Decision 4（:55）却要求 `candidate` 唯一且「每个登记行的 id 必须被恰好一个 accepted/existing/deprecated 条目认领」，Decision 5（:59）又要求改判「追加新条目而不是删除旧条目」。合并后多条 accepted 指向同一 feature 即违反「恰好一个」；只留一条 accepted 则合并语义无承载字段；改判追加同 candidate 条目违反唯一性。需定义合并条目形态（merged-into/current 标记）与「当前条目」判据，并把 accepted evidence 非空、pending owner/reopen 非空写成校验不变量（Goal 3 :29 目前只有四项结构对账）。
  - 既有行全集口径错误且越界：:17/:42 写「27 条试点行」并含 crm 1 条，:55 要求每个登记行被认领，但 Non-Goal :65 明确不做 WI5（crm）。10 域内实际 26 行（sal 10/inv 8/fin 8），且 sal 有两条 deprecated：`SAL-USECASE-007`（sal.features.yaml:46）与 `SAL-WIZARD-010`（sal.features.yaml:52，后继 `CRM-CPQ-001`，crm.features.yaml:5）；Phase 3（:116）只提前者。Decision 2 的 existing（:42，27 行）与 deprecated（:43，既有 deprecated 行）枚举还互相重叠。需把对账范围限定到 10 域/本账本模块，明确两条 deprecated sal 行的 decision，使 existing/deprecated 互斥，并写清 crm 行归 WI5。
  - 交付面漏 `docs/context/doc-registry.yaml`，Phase 5 门禁不可绿：`tools/check-doc-registry.mjs:306-307` 强制 `features ⊇ reverse(owner-doc)`，而 `package.json:46` 的 `check:traceability` 含 `check:doc-registry`。本计划 Targets（:139）与回滚（:79）都没有该文件；doc-registry 已登记全部 normative 文档（如 `docs/design/sales/ui-patterns.md` 在 doc-registry.yaml:1386-1392 已列 SAL-ORDER-002 等）。新增 accepted 行的 owner-doc 一旦指向已登记文档，就必须把新 FEAT id 加进该文档 features，但 `check-doc-registry.mjs` 只有 --register/--move/--set-status/--retire，没有 features 写命令。需加入 Targets/Proof/回滚并定义写入路径。
  - 粒度与跨域归属不可复现（冷启动会得到不同结果）：Decision 1（:33-35）只有原则，没有「候选 vs 既有行」优先级，也没有已裁决样例；同一候选集可给出多种合法结果。典型歧义：`SAL-DOC-003`（_candidates.md:1423）对应既有 `SAL-WIZARD-010`，也对应 crm 的 `CRM-CPQ-001`；`SAL-ERPCRMTERRITORY-004`（:1425，源自 docs/design/crm/territory.md）是 crm 能力却落在 sal（extract-features.mjs:63-66 的路径映射实际不命中 docs/design 子目录）。计划没有跨域候选规则（reject as cross-domain？登到 sal 用 crm owner-doc？）。需补既有行 scope 与优先级、跨域处置、1-2 个正反例，并安排第二独立裁决/共识（试点 :19 提到双裁，本 WI 没有）。
  - 规模与 WI4 行不符，建议拆工作项：roadmap:22 明写「每域批次为计划内阶段」，本计划把 10 域压成 5 阶段（Phase 3 一阶段 146 条候选）且无 Decision 解释分组；449 条逐条找 owner-doc/acceptance/evidence 远大于试点 26 条。我的判断：应拆成两个工作项（如 WI4a: md/inv/pur/sal + 账本/校验器，WI4b: fin/ast/prj/mfg/qa/mnt），每个 2-5 阶段，而不是一个 5 阶段计划。
  - （非阻塞）`--adjudication` 未接入常驻门禁：Goal 3（:29）新增的对账只以直接命令出现在 Phase 1/5 Proof，package.json 无对应 script，`check:traceability`（package.json:46）也不调用；账本日后漂移不会被门禁抓住。建议加 `check:adjudication` 并纳入聚合，或写明为何保持独立。
  - （非阻塞）登记表排序写入路径未写：Phase 2 Exit（:109）要求按 id 有序，但新增 100+ 行后需 `node tools/lib/registry.mjs --normalize feature-registry ...`（registry-schema §5 的唯一信封写入口）；计划未列该命令。
  - （非阻塞）Baseline 事实误差：:20 称 `tools/check-feature-registry.mjs`（279 行），实测 245 行；:17 用 `SAL-001–010` 表示 10 行，实际 id 带 FEATURE 段（如 SAL-ORDER-002）；:122「既有行零改动」与同句「排序变化」自相矛盾。
  - （非阻塞）Decision 2-5 缺「备选案被否 + 残留风险」（指南 Rule 9）；`_adjudication.yaml` 使用 `feature-adjudication/v1` schema id，却未在 registry-schema.md §6 kind 表裁决（adopted/excluded + 理由）。
  - （非阻塞）:108/:123/:135 的「零 pending 或逐条带 owner/reopen」是 or 门，允许无限 pending；建议设上限或要求每条 pending 附 blocker 证据。

- dispatch review #review-20261221T1945-2026-12-21-1911-1-wi4-feature-registry-core-expansion-2-8e1c4a72 to wi4-reviewer
- 2026-12-21：iteration 2，共识 reject #review-20261221T1945-2026-12-21-1911-1-wi4-feature-registry-core-expansion-2-8e1c4a72
  - `--adjudication` 的核对范围未定义，Phase 1 Proof 不可达：Decision 4（:72/:74）按全局写「当前候选集合 ⊆ 账本」「每个 in-scope 登记行必须被至少一个条目认领」，但 Phase 1（:119）只落 md 一个模块，此时 413 条候选与 sal/inv/fin 26 行都不在账本里，命令不可能 exit 0。需明确：只对 `modules` 中出现的模块做候选/登记行核对，未出现的模块 report-only（Phase 5 全 10 域时才全量）；并规定跨域条目挂在候选原模块还是目标模块。
  - Phase 1 Exit（:124）「accepted 行与登记行一一对应」与 Decision 4（:74）的「至少一个」多对一矛盾。应改为「每个 accepted 条目有登记行；每个登记行至少被一个条目认领」。
  - `existing` 口径仍自相矛盾且 worked example 错误：Decision 2（:57）说 existing = active 行，却「可跨模块指向 crm」，而 `CRM-CPQ-001` 是 `proposed`（crm.features.yaml:5-7），且 :17 说 crm 不在本 WI 认领范围。示例（:48）把 crm 的 territory 候选 `SAL-ERPCRMTERRITORY-004` 指到 `CRM-CPQ-001`，但 crm 对该能力另有候选（`_candidates.md:156` `CRM-CRM_TERRITORY-011`），crm 登记表也没有 territory 行。需给 proposed 目标一个合法 decision（或明确跨域一律 rejected/pending 归 WI5），并修正示例。
  - `--sync-features` 只有运行项、没有实现项与 owner-doc：Decision 6（:85）要求给 `check-doc-registry.mjs` 加命令，Phase 5（:173）只运行它，但 Phase 5 Targets（:169）没有该工具，也没有 Add 项实现它或扩 `--self-test`；`docs/age-guides/doc-organization.md:55` 仍写「唯一写路径是四个写命令」。另 Phase 1（:117）改 `package.json`，Phase 1 Targets（:113）也没有它（回滚 :109 却包含）。需把两个工具/包文件写进对应 Phase Targets、加实现与自检项、更新 doc-organization.md；回滚还漏了 `docs/requirements/features/README.md`。
  - Decision 7 的审计控制不可执行且判据未定义：:89 要求结束审计复裁决 ≥10%/≥20 条并以 >10% 分歧拒绝收口，但没有任何 Phase/Exit/Closure 项承载它，也没有定义「分歧」的比较单位（decision？feature id？合并/拆分？）与记录位置；20 条样本对 10% 误差的检出功也很低。Decision 7 是不拆工作项的主要理由，需把它落成可勾选项（抽样方法、比较单位、报告位置、超限后果），或改为每域双独立裁决。
  - （非阻塞）`pending` 5% 上限（:81）对 mnt 3 条 = ceil(0.15) = 1 条 = 33%，与「5%」名不符；建议 floor 或写明小域最小值。
  - （非阻塞）Baseline（:17）inv/fin 仍用 `INV-001–008` / `FIN-001–008` 简写，真实 id 带 FEATURE 段（如 `INV-MOVE-001`）；:132/:146/:160/:172 的 `INV-009`/`SAL-011`/`AST-001` 等不是合法 FEAT id（缺 FEATURE 段），应写成「NNN 从 011 起」。
  - （非阻塞）`_adjudication.yaml` 使用 `feature-adjudication/v1`，但 `registry-schema.md` §6 kind 表仍未裁决（adopted/excluded + 理由）；Decision 2-5 仍无「备选案被否 + 残留风险」。
  - （非阻塞）`history` 条目 schema，以及同一 feature 同时被 accepted 与 existing 认领的禁止规则，尚未写进 Decision 4。
  - （非阻塞）规模判断：Decision 7 之后我不再把「拆分工作项」作为阻塞项——账本是一个 append-only 文件，且指南禁止一个工作项跨多个计划；但上一条的审计控制必须先可执行，否则不拆的理由不成立。

- dispatch review #review-20261221T1955-2026-12-21-1911-1-wi4-feature-registry-core-expansion-3-4a7f0b93 to wi4-reviewer
- 2026-12-21：iteration 3，共识 pass #review-20261221T1955-2026-12-21-1911-1-wi4-feature-registry-core-expansion-3-4a7f0b93

## Verification

- payload 453de454c9c1c3a8280c2a38a54f0752603dc788d5fa38b9c518ef62850a5c51 base=30f1a998fac9e9fe012006da0da48f528ae4936c paths=["docs/context/doc-registry.yaml","docs/context/id-ledger.json","docs/generated/flow-report/coverage.html","docs/generated/flow-report/index.html","docs/generated/flow-report/md/ErpApsOperationOrderStateMachine.md","docs/generated/flow-report/md/ErpAstAssetCapitalizationApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstAssetCapitalizationDocumentStateMachine.md","docs/generated/flow-report/md/ErpAstAssetStateMachine.md","docs/generated/flow-report/md/ErpAstDepreciationScheduleStateMachine.md","docs/generated/flow-report/md/ErpAstDisposalApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstDisposalDocumentStateMachine.md","docs/generated/flow-report/md/ErpAstInventoryStateMachine.md","docs/generated/flow-report/md/ErpAstMaintenanceStateMachine.md","docs/generated/flow-report/md/ErpAstMergeApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstMergeDocumentStateMachine.md","docs/generated/flow-report/md/ErpAstMovementApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstSplitApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstSplitDocumentStateMachine.md","docs/generated/flow-report/md/ErpAstValueAdjustmentApprovalStateMachine.md","docs/generated/flow-report/md/ErpAstValueAdjustmentDocumentStateMachine.md","docs/generated/flow-report/md/ErpB2bAsnStateMachine.md","docs/generated/flow-report/md/ErpB2bEdiDocStateMachine.md","docs/generated/flow-report/md/ErpB2bPartnerProfileStateMachine.md","docs/generated/flow-report/md/ErpCrmEventStateMachine.md","docs/generated/flow-report/md/ErpCrmLeadStateMachine.md","docs/generated/flow-report/md/ErpCsTicketStateMachine.md","docs/generated/flow-report/md/ErpCtContractStateMachine.md","docs/generated/flow-report/md/ErpCtContractVersionStateMachine.md","docs/generated/flow-report/md/ErpCtRebateAgreementStateMachine.md","docs/generated/flow-report/md/ErpCtRebateSettlementStateMachine.md","docs/generated/flow-report/md/ErpDrpLineStateMachine.md","docs/generated/flow-report/md/ErpDrpPlanStateMachine.md","docs/generated/flow-report/md/ErpFinAccountingPeriodStateMachine.md","docs/generated/flow-report/md/ErpFinBadDebtApprovalStateMachine.md","docs/generated/flow-report/md/ErpFinBudgetScenarioApprovalStateMachine.md","docs/generated/flow-report/md/ErpFinBudgetScenarioDocumentStateMachine.md","docs/generated/flow-report/md/ErpFinEmployeeAdvanceApprovalStateMachine.md","docs/generated/flow-report/md/ErpFinEmployeeAdvanceDocumentStateMachine.md","docs/generated/flow-report/md/ErpFinExpenseClaimApprovalStateMachine.md","docs/generated/flow-report/md/ErpFinExpenseClaimDocumentStateMachine.md","docs/generated/flow-report/md/ErpFinNotesPayableStateMachine.md","docs/generated/flow-report/md/ErpFinNotesReceivableStateMachine.md","docs/generated/flow-report/md/ErpFinReconciliationDocumentStateMachine.md","docs/generated/flow-report/md/ErpFinVoucherDocumentStateMachine.md","docs/generated/flow-report/md/ErpHrEmploymentContractStateMachine.md","docs/generated/flow-report/md/ErpHrLeaveRequestStateMachine.md","docs/generated/flow-report/md/ErpHrSalaryApprovalStateMachine.md","docs/generated/flow-report/md/ErpHrSalaryPaymentStateMachine.md","docs/generated/flow-report/md/ErpHrTimesheetStateMachine.md","docs/generated/flow-report/md/ErpInvCostAdjustStateMachine.md","docs/generated/flow-report/md/ErpInvLandedCostStateMachine.md","docs/generated/flow-report/md/ErpInvOwnershipTransferStateMachine.md","docs/generated/flow-report/md/ErpInvStockMoveStateMachine.md","docs/generated/flow-report/md/ErpInvStockTakeStateMachine.md","docs/generated/flow-report/md/ErpInvTransferOrderStateMachine.md","docs/generated/flow-report/md/ErpLogShipmentStateMachine.md","docs/generated/flow-report/md/ErpMdSupplierApprovalStateMachine.md","docs/generated/flow-report/md/ErpMfgForecastStateMachine.md","docs/generated/flow-report/md/ErpMfgJobCardStateMachine.md","docs/generated/flow-report/md/ErpMfgMaterialIssueStateMachine.md","docs/generated/flow-report/md/ErpMfgMrpPlanStateMachine.md","docs/generated/flow-report/md/ErpMfgSubcontractOrderApprovalStateMachine.md","docs/generated/flow-report/md/ErpMfgSubcontractOrderDocumentStateMachine.md","docs/generated/flow-report/md/ErpMfgWorkOrderApprovalStateMachine.md","docs/generated/flow-report/md/ErpMfgWorkOrderDocumentStateMachine.md","docs/generated/flow-report/md/ErpMntRequestStateMachine.md","docs/generated/flow-report/md/ErpMntSparePartUsageApprovalStateMachine.md","docs/generated/flow-report/md/ErpMntSparePartUsageDocumentStateMachine.md","docs/generated/flow-report/md/ErpMntVisitStateMachine.md","docs/generated/flow-report/md/ErpPrjProjectSettlementApprovalStateMachine.md","docs/generated/flow-report/md/ErpPrjProjectSettlementDocumentStateMachine.md","docs/generated/flow-report/md/ErpPrjProjectStateMachine.md","docs/generated/flow-report/md/ErpPrjTaskStateMachine.md","docs/generated/flow-report/md/ErpPrjTimesheetStateMachine.md","docs/generated/flow-report/md/ErpPurInvoiceApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurInvoiceDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurOrderApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurOrderDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurPaymentApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurPaymentDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurQuotationApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurQuotationDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurReceiveApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurReceiveDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurRequisitionApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurRequisitionDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurReturnApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurReturnDocumentStateMachine.md","docs/generated/flow-report/md/ErpPurRfqApprovalStateMachine.md","docs/generated/flow-report/md/ErpPurRfqDocumentStateMachine.md","docs/generated/flow-report/md/ErpQaInspectionApprovalStateMachine.md","docs/generated/flow-report/md/ErpQaInspectionResultStateMachine.md","docs/generated/flow-report/md/ErpQaNonConformanceStateMachine.md","docs/generated/flow-report/md/ErpQaRecallApprovalStateMachine.md","docs/generated/flow-report/md/ErpQaRecallStateMachine.md","docs/generated/flow-report/md/ErpSalDeliveryApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalDeliveryDocumentStateMachine.md","docs/generated/flow-report/md/ErpSalInvoiceApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalInvoiceDocumentStateMachine.md","docs/generated/flow-report/md/ErpSalOrderApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalOrderDocumentStateMachine.md","docs/generated/flow-report/md/ErpSalQuotationApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalQuotationDocumentStateMachine.md","docs/generated/flow-report/md/ErpSalReceiptApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalReceiptDocumentStateMachine.md","docs/generated/flow-report/md/ErpSalReturnApprovalStateMachine.md","docs/generated/flow-report/md/ErpSalReturnDocumentStateMachine.md","docs/generated/flow-report/md/ct-contract.md","docs/generated/flow-report/md/fin-voucher.md","docs/generated/flow-report/md/inv-move.md","docs/generated/flow-report/md/sal-approval.md","docs/generated/flow-report/model-ErpApsOperationOrderStateMachine.html","docs/generated/flow-report/model-ErpAstAssetCapitalizationApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstAssetCapitalizationDocumentStateMachine.html","docs/generated/flow-report/model-ErpAstAssetStateMachine.html","docs/generated/flow-report/model-ErpAstDepreciationScheduleStateMachine.html","docs/generated/flow-report/model-ErpAstDisposalApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstDisposalDocumentStateMachine.html","docs/generated/flow-report/model-ErpAstInventoryStateMachine.html","docs/generated/flow-report/model-ErpAstMaintenanceStateMachine.html","docs/generated/flow-report/model-ErpAstMergeApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstMergeDocumentStateMachine.html","docs/generated/flow-report/model-ErpAstMovementApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstSplitApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstSplitDocumentStateMachine.html","docs/generated/flow-report/model-ErpAstValueAdjustmentApprovalStateMachine.html","docs/generated/flow-report/model-ErpAstValueAdjustmentDocumentStateMachine.html","docs/generated/flow-report/model-ErpB2bAsnStateMachine.html","docs/generated/flow-report/model-ErpB2bEdiDocStateMachine.html","docs/generated/flow-report/model-ErpB2bPartnerProfileStateMachine.html","docs/generated/flow-report/model-ErpCrmEventStateMachine.html","docs/generated/flow-report/model-ErpCrmLeadStateMachine.html","docs/generated/flow-report/model-ErpCsTicketStateMachine.html","docs/generated/flow-report/model-ErpCtContractStateMachine.html","docs/generated/flow-report/model-ErpCtContractVersionStateMachine.html","docs/generated/flow-report/model-ErpCtRebateAgreementStateMachine.html","docs/generated/flow-report/model-ErpCtRebateSettlementStateMachine.html","docs/generated/flow-report/model-ErpDrpLineStateMachine.html","docs/generated/flow-report/model-ErpDrpPlanStateMachine.html","docs/generated/flow-report/model-ErpFinAccountingPeriodStateMachine.html","docs/generated/flow-report/model-ErpFinBadDebtApprovalStateMachine.html","docs/generated/flow-report/model-ErpFinBudgetScenarioApprovalStateMachine.html","docs/generated/flow-report/model-ErpFinBudgetScenarioDocumentStateMachine.html","docs/generated/flow-report/model-ErpFinEmployeeAdvanceApprovalStateMachine.html","docs/generated/flow-report/model-ErpFinEmployeeAdvanceDocumentStateMachine.html","docs/generated/flow-report/model-ErpFinExpenseClaimApprovalStateMachine.html","docs/generated/flow-report/model-ErpFinExpenseClaimDocumentStateMachine.html","docs/generated/flow-report/model-ErpFinNotesPayableStateMachine.html","docs/generated/flow-report/model-ErpFinNotesReceivableStateMachine.html","docs/generated/flow-report/model-ErpFinReconciliationDocumentStateMachine.html","docs/generated/flow-report/model-ErpFinVoucherDocumentStateMachine.html","docs/generated/flow-report/model-ErpHrEmploymentContractStateMachine.html","docs/generated/flow-report/model-ErpHrLeaveRequestStateMachine.html","docs/generated/flow-report/model-ErpHrSalaryApprovalStateMachine.html","docs/generated/flow-report/model-ErpHrSalaryPaymentStateMachine.html","docs/generated/flow-report/model-ErpHrTimesheetStateMachine.html","docs/generated/flow-report/model-ErpInvCostAdjustStateMachine.html","docs/generated/flow-report/model-ErpInvLandedCostStateMachine.html","docs/generated/flow-report/model-ErpInvOwnershipTransferStateMachine.html","docs/generated/flow-report/model-ErpInvStockMoveStateMachine.html","docs/generated/flow-report/model-ErpInvStockTakeStateMachine.html","docs/generated/flow-report/model-ErpInvTransferOrderStateMachine.html","docs/generated/flow-report/model-ErpLogShipmentStateMachine.html","docs/generated/flow-report/model-ErpMdSupplierApprovalStateMachine.html","docs/generated/flow-report/model-ErpMfgForecastStateMachine.html","docs/generated/flow-report/model-ErpMfgJobCardStateMachine.html","docs/generated/flow-report/model-ErpMfgMaterialIssueStateMachine.html","docs/generated/flow-report/model-ErpMfgMrpPlanStateMachine.html","docs/generated/flow-report/model-ErpMfgSubcontractOrderApprovalStateMachine.html","docs/generated/flow-report/model-ErpMfgSubcontractOrderDocumentStateMachine.html","docs/generated/flow-report/model-ErpMfgWorkOrderApprovalStateMachine.html","docs/generated/flow-report/model-ErpMfgWorkOrderDocumentStateMachine.html","docs/generated/flow-report/model-ErpMntRequestStateMachine.html","docs/generated/flow-report/model-ErpMntSparePartUsageApprovalStateMachine.html","docs/generated/flow-report/model-ErpMntSparePartUsageDocumentStateMachine.html","docs/generated/flow-report/model-ErpMntVisitStateMachine.html","docs/generated/flow-report/model-ErpPrjProjectSettlementApprovalStateMachine.html","docs/generated/flow-report/model-ErpPrjProjectSettlementDocumentStateMachine.html","docs/generated/flow-report/model-ErpPrjProjectStateMachine.html","docs/generated/flow-report/model-ErpPrjTaskStateMachine.html","docs/generated/flow-report/model-ErpPrjTimesheetStateMachine.html","docs/generated/flow-report/model-ErpPurInvoiceApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurInvoiceDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurOrderApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurOrderDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurPaymentApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurPaymentDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurQuotationApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurQuotationDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurReceiveApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurReceiveDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurRequisitionApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurRequisitionDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurReturnApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurReturnDocumentStateMachine.html","docs/generated/flow-report/model-ErpPurRfqApprovalStateMachine.html","docs/generated/flow-report/model-ErpPurRfqDocumentStateMachine.html","docs/generated/flow-report/model-ErpQaInspectionApprovalStateMachine.html","docs/generated/flow-report/model-ErpQaInspectionResultStateMachine.html","docs/generated/flow-report/model-ErpQaNonConformanceStateMachine.html","docs/generated/flow-report/model-ErpQaRecallApprovalStateMachine.html","docs/generated/flow-report/model-ErpQaRecallStateMachine.html","docs/generated/flow-report/model-ErpSalDeliveryApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalDeliveryDocumentStateMachine.html","docs/generated/flow-report/model-ErpSalInvoiceApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalInvoiceDocumentStateMachine.html","docs/generated/flow-report/model-ErpSalOrderApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalOrderDocumentStateMachine.html","docs/generated/flow-report/model-ErpSalQuotationApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalQuotationDocumentStateMachine.html","docs/generated/flow-report/model-ErpSalReceiptApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalReceiptDocumentStateMachine.html","docs/generated/flow-report/model-ErpSalReturnApprovalStateMachine.html","docs/generated/flow-report/model-ErpSalReturnDocumentStateMachine.html","docs/generated/flow-report/model-ct-contract.html","docs/generated/flow-report/model-fin-voucher.html","docs/generated/flow-report/model-inv-move.html","docs/generated/flow-report/model-sal-approval.html","docs/generated/flow-report/validation.html","docs/age-guides/doc-organization.md","docs/architecture/registry-schema.md","docs/logs/2026/12-21.md","docs/plans/knowledge-evidence-traceability/2026-12-21-1911-1-wi4-feature-registry-core-expansion.md","docs/requirements/features/README.md","docs/requirements/features/_adjudication.yaml","docs/requirements/features/ast.features.yaml","docs/requirements/features/fin.features.yaml","docs/requirements/features/inv.features.yaml","docs/requirements/features/md.features.yaml","docs/requirements/features/mfg.features.yaml","docs/requirements/features/mnt.features.yaml","docs/requirements/features/prj.features.yaml","docs/requirements/features/pur.features.yaml","docs/requirements/features/qa.features.yaml","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","docs/testing/feature-coverage.json","package.json","state-machines/README.md","tools/check-doc-registry.mjs","tools/check-feature-registry.mjs"]
- pass feature-registry 20261221T2017 exit=0 payload=453de454c9c1c3a8280c2a38a54f0752603dc788d5fa38b9c518ef62850a5c51
- pass adjudication 20261221T2017 exit=0 payload=453de454c9c1c3a8280c2a38a54f0752603dc788d5fa38b9c518ef62850a5c51
- pass id-check 20261221T2017 exit=0 payload=453de454c9c1c3a8280c2a38a54f0752603dc788d5fa38b9c518ef62850a5c51
- pass traceability 20261221T2017 exit=0 payload=453de454c9c1c3a8280c2a38a54f0752603dc788d5fa38b9c518ef62850a5c51
- pass plan-status 20261221T2017 exit=0 payload=453de454c9c1c3a8280c2a38a54f0752603dc788d5fa38b9c518ef62850a5c51

## Closure

- dispatch audit #audit-20261221T2030-2026-12-21-1911-1-wi4-feature-registry-core-expansion-1-6b9d2f84 to wi4-auditor
- accepted #audit-20261221T2030-2026-12-21-1911-1-wi4-feature-registry-core-expansion-1-6b9d2f84: sample=50 disagreements=3 rate=6%; all 5 gates exit 0; snapshot 453de454 reproduced from 240 paths; ledger 449 entries/10 modules (accepted 171 existing 126 deprecated 2 rejected 144 pending 6); 78 in-scope rows all claimed, no mixed accepted/existing claims, ids monotone; 26 existing rows unchanged (sal 0, inv +25, fin +30, crm untouched); generated surfaces in sync (flow-report 218 byte-identical, coverage.json idempotent, doc-registry 368/368, id-ledger +52/-0); 5/5 accepted-feature anchors real; disagreements PUR-SALES-010 rejected→accepted(FIN-BUDGET-013), SAL-DOC-019 rejected→accepted(PRJ-COST-002), FIN-COMMITMENT_PROVIDER-051 existing(FIN-POSTING-002)→accepted(FIN-INTERCOMPANY-010); residual risk cross-module duplicate-face reject-vs-pending ambiguity payload=453de454c9c1c3a8280c2a38a54f0752603dc788d5fa38b9c518ef62850a5c51 ownership=whole-files

## Deferred But Adjudicated

### accepted 特性无实现锚点/无测试

- Classification: `watch-only residual`
- Why Not Blocking Closure: 覆盖缺口是 report-only 交付物（`feature-coverage.md` §3）；本 WI 只负责登记与裁决，补测试标注/实现锚点归 WI7（简单测试注解）与 WI13（E2E 基线）。
- Successor Required: `yes`（WI7/WI13）
- Reopen Trigger: WI7/WI13 启动时；`check:feature-coverage` 缺口清单更新时。

### pending 候选

- Classification: `watch-only residual`
- Why Not Blocking Closure: 每条 pending 在账本内带 rationale/owner/reopen；硬判 accepted 会伪造覆盖。若某域 pending 非零，roadmap 该域仍算全量裁决（决策已给出），但能力面未定。
- Successor Required: `yes`（owner 由账本逐条声明，默认 WI5/WI17）
- Reopen Trigger: 账本 owner/reopen 字段声明的时点。

### 候选 id 随 `_candidates.md` 再生成而漂移

- Classification: `optimization candidate`
- Why Not Blocking Closure: 账本按 candidate id 对齐、历史条目保留；若抽取规则变化产生新 id，`--adjudication` 会红并要求新条目（正是设计意图）。本次不改抽取规则。
- Successor Required: `no`
- Reopen Trigger: 下次修改 `extract-features.mjs` 时。
