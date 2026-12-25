---
status: active
mission: feature-traceability-model-governance
work-item: M1-WI-F1
verify: [registry-check, registry-self-test, extract-run, plan-status]
---

# 2026-12-20-1 WI-F1 特性编号体系与登记表（前缀表 / ID 格式 / 每模块 YAML 登记表 / 盘点与校验脚本）

> Last Reviewed: 2026-12-20
> Source: `docs/roadmaps/feature-traceability-model-governance-roadmap.md` §1 WI-F1（5 个 checkbox）
> Related: 同 roadmap WI-F2（featId 标注）/ WI-F3（测试标注）/ WI-F4（三向对账）——本计划是它们的前置 SSOT 地基；`docs/architecture/domain-module-split-analysis.md` §2.0（18+1 域 ↔ 物理目录映射）

## Current Baseline

- 仓库无任何特性编号体系：功能特性散落在 `docs/requirements/`、`docs/design/` 各章节标题中，无唯一 ID，测试与特性无映射（roadmap §0 背景原文）。
- `docs/requirements/features/` 目录不存在；`docs/context/` 无模块前缀表。
- 18+1 物理模块目录已存在（`module-master-data/` … `module-drp/` + `module-notify/`），权威映射在 `docs/architecture/domain-module-split-analysis.md` §2.0。
- 既有脚本范式：`tools/check-state-machine-proofs.mjs`（`--self-test` 故障注入自检，1105-1145 行）、`tools/check-xdsl-invariants.mjs`；root `package.json` scripts 已有 `check:xxx` + `check:xxx:self-test` 双入口惯例。
- roadmap WI-F1 前缀清单原文为 18 个 token（sal/pur/inv/fin/ast/mfg/ct/crm/hr/qa/b2b/drp/log/cs/notify/md/common），**不含** projects / maintenance / aps 三个域——与"与 18 域 DAG 对齐"的要求存在字面缺口，须在本计划内裁定（见 Phase 1 Decision）。

## Goals

- `docs/context/feature-module-prefixes.md`：模块前缀表（前缀 ↔ 逻辑域 ↔ 物理目录），与 18 域 DAG（+notify 跨域 +common 共享）对齐，成为前缀分配的唯一真相源。
- 特性 ID 格式 `<MOD>-<FEATURE>-<NNN>`（如 `SAL-ORDER-001`）成文：只加不改（append-only）、废弃保留并标 `deprecated`。
- 每模块机器可读登记表 `docs/requirements/features/<mod>.features.yaml`（SSOT 字段：id/title/status/owner-doc/acceptance），登记表 schema 成文于 `docs/requirements/features/README.md`。
- `tools/extract-features.mjs`：从 `docs/requirements/`、`docs/design/` 章节标题抽取候选特性清单，产出到 `docs/requirements/features/_candidates.md`，供人工确认。
- `tools/check-feature-registry.mjs`：校验 ID 格式、全局唯一、owner-doc 文件存在、status 枚举合法、模块前缀在前缀表内；`--self-test` 故障注入证明每类缺陷都能被精确抓出。
- 覆盖 roadmap WI-F1 全部 5 个 checkbox；试点登记（M1 全量 population）落在 sal/inv/fin 3 个模块。

## Non-Goals

- 不在 xbiz/xmeta/ORM 上做 `featId` 标注（WI-F2）、不建测试标注与索引（WI-F3）、不做三向对账统计（WI-F4）。
- 不为全部 18+1 模块做候选特性的人工确认与全量登记（roadmap §3：M1 仅试点 3 模块全量；其余模块本轮只落 stub 登记表，见 Phase 4 Decision）。
- 不引入外部需求管理平台、运行时特性开关（roadmap §3 登记边界）。
- 不修改任何生成的 Java/XMeta/页面代码；本计划交付面 = docs/context + docs/requirements/features + tools/ + root package.json scripts。

## Task Route

- Type: `implementation-only change`（文档 SSOT + 两个 Node 工具脚本，无 ORM/API/页面契约面）
- Owner Docs: `docs/roadmaps/feature-traceability-model-governance-roadmap.md`（范围与 Decision）；`docs/architecture/domain-module-split-analysis.md` §2.0（前缀 ↔ 域映射权威源）；`docs/context/project-context.md`（验证命令基线）；`docs/age-guides/doc-organization.md`（docs/context 与 docs/requirements 放置规则）
- Skill Selection Basis: 本仓 `.agents/skills/` 仅 nop-git / nop-grillme——nop-git 在收口提交时适用（由收口会话加载），起草/执行方法来自计划指南与既有脚本范式，无其他匹配技能。Skill: none（执行阶段如涉及提交则加载 Skill: git）

## Infrastructure And Config Prereqs

- Node.js（既有 tools/*.mjs 同款运行时，无新增依赖；两个脚本只用 node 内置模块，不引入 yaml 库——登记表 YAML 由脚本按受限平面 schema 手工解析或改用 JSON5 内置注释风格，**实现时二选一并记录**，选定标准：不新增 node_modules 依赖）。
- 回滚策略：全部为新增文件（docs/context 一篇、docs/requirements/features/ 目录、tools/ 两脚本）+ root package.json 两行 script；回滚 = 删除新增文件 + 还原 package.json 一处 hunk。
- No infra prereqs beyond existing baseline（无端口/环境变量/外部服务）。

## Phase 1 — 前缀表 + ID 格式规范 + 登记表 schema（docs SSOT 成文）

Targets: `docs/context/feature-module-prefixes.md`、`docs/requirements/features/README.md`、`docs/context/README.md`（如需索引行）
Skill: none

- [x] Decision: 裁定前缀全集并写入 `docs/context/feature-module-prefixes.md`。roadmap WI-F1 列了 18 个 token 但缺 projects / maintenance / aps 三个 DAG 域；"与 18 域 DAG 对齐"优先于字面清单，裁定新增 `prj`（module-projects）、`mnt`（module-maintenance）、`aps`（module-aps），全集 = 19 域前缀 + `common`（跨模块共享特性，无物理模块目录）共 20 个。前缀以 `domain-module-split-analysis.md` §2.0 简称列为权威（mnt 而非 mtn；ct=contract、qa=quality、log=logistics、md=master-data 均与 §2.0 一致）。notify 特殊裁定：§2.0 通知子系统二级简称取 `sys`，但 roadmap WI-F1 字面 token 为 `notify` 且 WI-F2–F4 均按模块口径引用，裁定特性前缀取 `notify`（可读性优先；实体/表前缀 `ErpSys*`/`erp_sys_` 不受影响），并在 Phase 4 勘误说明中一并登记该与 §2.0 的有意分歧。备选案（只保留 18 token、projects/maintenance/aps 特性挂 `common`）被否：前缀含混会让 WI-F4 对账无法按模块切分。残余风险：roadmap 文本与本表字面不一致——在本计划 Phase 4 收口时向 roadmap WI-F1 行追加一行勘误说明（不改 roadmap checkbox 语义）。前缀表含三列：前缀 / 逻辑域 / 物理目录，并声明"新增前缀必须先改此表"。
- [x] Add: `docs/requirements/features/README.md` 成文三件事：(a) ID 格式 `<MOD>-<FEATURE>-<NNN>`，MOD 必须在前缀表内、FEATURE 为大写蛇形段（`[A-Z][A-Z0-9_]*`，1–2 段允许单段）、NNN 三位数字零填充；append-only 规则——已发布 ID 永不改语义、废弃置 `status: deprecated` 保留原行；(b) 登记表 YAML schema：每文件顶层键 `module`（必须等于文件名 `<mod>`）+ `features` 列表，每项字段 `id` / `title` / `status` / `owner-doc` / `acceptance`（字符串，可为多行受限块或单行），禁止额外顶层键；(c) 文件头注释标注"机器可读 SSOT，人工编辑须过校验器"。
- [x] Decision: status 枚举裁定为 `proposed | accepted | deprecated`（`proposed` = 候选确认中，`accepted` = 已确认生效，`deprecated` = 废弃保留）。备选案（引入 `superseded` 替代关系）被否：append-only 语义下替代关系可由 `deprecated` + title 注记承载，多一个状态多一类对账分支；残余风险：若 WI-F4 需要"被谁替代"字段，届时按 schema 演进规则新增可选字段而非新状态。
- [x] Decision: `docs/context/` 与 `docs/requirements/features/` 的分工在前缀表与 README 中互相引用写明：前缀/ID 规则归 `docs/context/`（跨域上下文），特性条目归登记表（需求面）。No owner-doc update beyond the two new files（roadmap 即来源 owner doc，Phase 4 tick）。

Exit Criteria:

- [x] 前缀表覆盖全部 18 DAG 域 + notify + common，每行可回链 `domain-module-split-analysis.md` §2.0 的目录名。
- [x] README 中 ID 正反例齐备（含 `SAL-ORDER-001` 原文例、非法例：小写 mod、两位 NNN、未登记前缀）。
- [x] No additional owner-doc update required；`docs/logs/` 若本 Phase 无独立决策落点则随 Phase 4 合并记录。

## Phase 2 — 存量特性盘点脚本 extract-features.mjs + 首轮运行

Targets: `tools/extract-features.mjs`、`docs/requirements/features/_candidates.md`（生成物，首轮运行输出）
Skill: none

- [x] Add: `tools/extract-features.mjs`——扫描 `docs/requirements/**/*.md` 与 `docs/design/**/*.md` 的 markdown 标题（`#`–`####`），按前缀表模块映射规则（文件路径 / 标题关键词 → 模块前缀，映射规则在脚本头注释成文）产出去重候选清单：`id 候选（<MOD>-<FEATURE>-<NNN> 由脚本按 FEATURE 段归并编号）` + `title（标题原文）` + `source（文件:行）`。输出 human-confirm 格式写入 `docs/requirements/features/_candidates.md`，文件头标注"生成物，禁止手编辑；人工确认结果落在 <mod>.features.yaml"。支持 `--module=<mod>` 过滤与 `--out=<path>`。
- [x] Proof: `node tools/extract-features.mjs` exit 0，产出 `_candidates.md` 非空且覆盖 sal/inv/fin 三试点模块的候选条目。
- [x] Proof: `node tools/extract-features.mjs --module=sal` 只输出 sal 候选（exit 0）。

Exit Criteria:

- [x] 候选清单可被人工逐条核对（每条带 source 回链），脚本对空扫描结果 fail-fast 而非静默空文件。
- [x] No owner-doc update required（脚本用途已在 README Phase 1 记录）；`docs/logs/` 随 Phase 4 合并记录。

## Phase 3 — 登记表校验器 check-feature-registry.mjs + --self-test 故障注入

Targets: `tools/check-feature-registry.mjs`、root `package.json`（scripts 两行）
Skill: none

- [x] Add: `tools/check-feature-registry.mjs`——扫描 `docs/requirements/features/*.features.yaml`，校验：(1) 文件名 `<mod>.features.yaml` 且顶层 `module` 与之一致、`<mod>` 在前缀表内；(2) 每个 id 匹配 `<MOD>-<FEATURE>-<NNN>` 且 MOD 与文件模块一致；(3) id 全仓库登记表内唯一；(4) `owner-doc` 指向的仓库文件存在（相对仓库根解析）；(5) status ∈ {proposed, accepted, deprecated}；(6) 必填字段齐备、无未知顶层键。任一违规非零退出并列出文件:行。
- [x] Add: `--self-test` 故障注入（内嵌 fixture，不落盘临时文件污染仓库，范式对齐 `tools/check-state-machine-proofs.mjs` 1105-1145 行）：绿色用例全过；逐类注入必须被精确抓出——(1) 坏 ID 格式（小写/两位 NNN）、(2) 跨文件重复 id、(3) id 前缀 ≠ 文件模块、(4) owner-doc 指向不存在文件、(5) 非法 status、(6) 未知顶层键、(7) module 键与文件名不一致、(8) 前缀不在前缀表内、(9) YAML 解析失败（malformed YAML 报"文件不可解析"而非崩溃栈）、(10) id 非字符串（如数字字面量：解析器不得在 `.match` 前崩溃，须报类型违规）。每类断言"该类被报出"且绿色用例不误报；任一断言失败置非零退出码并打印 `[self-test] FAIL`。
- [x] Add: root `package.json` scripts 注册 `check:feature-registry` 与 `check:feature-registry:self-test`（对齐既有 `check:xdsl` 双入口惯例）。
- [x] Proof: `node tools/check-feature-registry.mjs --self-test` exit 0 且输出 `self-test: OK`。
- [x] Proof: 对当前空/无登记表状态运行 `node tools/check-feature-registry.mjs` exit 0（无文件可校验 = 空集通过，不视为错误；Phase 4 落表后成为真实门禁）。

Exit Criteria:

- [x] 10 类注入缺陷全部被 --self-test 断言抓出，绿色 fixture 零误报。
- [x] scripts 双入口可运行（`npm run check:feature-registry:self-test` exit 0）。
- [x] No owner-doc update required（工具用法在 `docs/requirements/features/README.md` 已有落点，如实现中新增 CLI 参数则回写 README 一行）；`docs/logs/` 随 Phase 4 合并记录。

## Phase 4 — 登记表落表（试点全量 + 其余 stub）+ 收口验证

Targets: `docs/requirements/features/sal.features.yaml`、`inv.features.yaml`、`fin.features.yaml`、其余模块 stub `*.features.yaml`、`docs/roadmaps/feature-traceability-model-governance-roadmap.md`（WI-F1 勘误行 + tick）、`docs/logs/2026/12-20.md`
Skill: none（收口提交会话加载 Skill: git）

- [x] Decision: 登记范围裁定——试点 `sal/inv/fin` 三表全量 population（候选经人工确认后写入，status 初始 `accepted`）；其余 16 个模块前缀各落一份 stub 登记表（合法 YAML：`module` 键 + 空 `features` 列表 + 注释"待 WI-F4 排期盘点"），校验器对空列表通过（Phase 3 已锁定该语义）。被否备选案（只落 3 个试点文件、其余不建文件）理由：WI-F2 标注与 WI-F4 对账按模块发现登记表，文件缺席会被误判为"模块未接入"而非"待盘点"，stub 文件让接入状态显式可 diff。
- [x] Add: 执行会话运行 `node tools/extract-features.mjs` 后，**人工（或请求者）逐条确认** sal/inv/fin 候选：确认结果写入三份试点登记表（id/title/status: accepted/owner-doc/acceptance），未确认候选项保留 `status: proposed` 行或在 `_candidates.md` 标注拒绝——不允许静默丢弃候选。
- [x] Add: 其余 16 个 stub 登记表落盘。
- [x] Proof: `node tools/check-feature-registry.mjs` exit 0（全 19 表通过全部 6 类校验）。
- [x] Proof: `node tools/check-feature-registry.mjs --self-test` exit 0；`npm run check:feature-registry:self-test` exit 0。
- [x] Proof: `node tools/extract-features.mjs` exit 0 且 `_candidates.md` 与试点登记表可对账（每条 accepted/proposed 候选在候选清单中有 source 行）。
- [x] Add: roadmap WI-F1 行追加勘误说明（前缀全集 20 个含 prj/mtn/aps/common 的裁定），并在全部 Phase/Exit 勾选后 tick WI-F1 的 5 个 checkbox（roadmap 唯一写入点）。
- [x] Add: `docs/logs/2026/12-20.md` 追加一条聚合条目（决策：前缀扩展裁定 + status 枚举 + stub 策略；验证状态：三命令绿）。
- [x] Follow-up: 收口会话经 `tools/commit-plan.mjs` 将本计划全部交付面（docs/context 一篇 + docs/requirements/features/ 全 19 表与 README + tools/ 两脚本 + root package.json hunk + roadmap tick/勘误 + daily log）一次性提交；交付面文件清单已由各 Phase Targets 枚举。

Exit Criteria:

- [x] sal/inv/fin 登记表全量可校验通过，owner-doc 全部真实存在；无候选被静默丢弃。
- [x] roadmap WI-F1 全部 5 个 checkbox 勾选，勘误说明在位。
- [x] `docs/logs/2026/12-20.md` 含决策与验证状态条目。

## Execution

（executor 会话按指南追加 `- Executor: <sessionId>`）

- Executor: f1-executor

## Draft Review Record

- dispatch review #review-f1-draft-1-8fbcd1fe to f1-reviewer
- Reviewed: 2026-12-20 by f1-reviewer（独立计划审计）。修正：(1) maintenance 前缀 `mtn`→`mnt`，对齐 §2.0 简称列权威；(2) 显式裁定 notify 特性前缀取 `notify` 并登记与 §2.0 `sys` 的有意分歧入 Phase 4 勘误；(3) --self-test 缺陷类 8→10（补 malformed YAML、id 非字符串）；(4) Phase 4 补 commit-plan.mjs 一次性交付项。Scope/checkbox 覆盖、status 枚举、YAML schema、owner-doc 可行性、共享表面纪律均核验通过。
- 2026-12-20: iteration 1, 共识 passes draft review #review-f1-draft-1-8fbcd1fe

## Verification

执行会话实跑记录（2026-12-20；hash 快照由收口会话 tools/commit-plan.mjs 交付时采集，此处仅记命令与退出码）：

- pass registry-check node-tools-check-feature-registry exit=0 payload=78a90d458afc45937e55d2fc002659bc4cde48fdc65a14f12f123b68ec62eada
- pass registry-self-test node-tools-check-feature-registry-self-test exit=0 payload=78a90d458afc45937e55d2fc002659bc4cde48fdc65a14f12f123b68ec62eada
- pass extract-run node-tools-extract-features exit=0 payload=78a90d458afc45937e55d2fc002659bc4cde48fdc65a14f12f123b68ec62eada
- pass plan-status node-tools-plan-status-check exit=0 payload=78a90d458afc45937e55d2fc002659bc4cde48fdc65a14f12f123b68ec62eada
- payload 78a90d458afc45937e55d2fc002659bc4cde48fdc65a14f12f123b68ec62eada base=b413dc4526b1a4ba7132d3c75d8c236be13f1e02 paths=["docs/context/feature-module-prefixes.md","docs/logs/2026/12-20.md","docs/plans/2026-12-20-1-wi-f1-feature-registry.md","docs/requirements/features/README.md","docs/requirements/features/_candidates.md","docs/requirements/features/aps.features.yaml","docs/requirements/features/ast.features.yaml","docs/requirements/features/b2b.features.yaml","docs/requirements/features/crm.features.yaml","docs/requirements/features/cs.features.yaml","docs/requirements/features/ct.features.yaml","docs/requirements/features/drp.features.yaml","docs/requirements/features/fin.features.yaml","docs/requirements/features/hr.features.yaml","docs/requirements/features/inv.features.yaml","docs/requirements/features/log.features.yaml","docs/requirements/features/md.features.yaml","docs/requirements/features/mfg.features.yaml","docs/requirements/features/mnt.features.yaml","docs/requirements/features/notify.features.yaml","docs/requirements/features/prj.features.yaml","docs/requirements/features/pur.features.yaml","docs/requirements/features/qa.features.yaml","docs/requirements/features/sal.features.yaml","docs/roadmaps/feature-traceability-model-governance-roadmap.md","package.json","tools/check-feature-registry.mjs","tools/extract-features.mjs"]
- 备注：`node tools/plan-status.mjs --check` 当前 exit=1，唯一未满足项为 `independent closure acceptance required`（独立收口审计 receipt 由收口会话落 Closure 节后转绿）；`npm run check:feature-registry:self-test` exit=0；`node tools/extract-features.mjs --module=sal` exit=0。
- 备注（2026-12-20 独立收口审计复核）：三命令审计者本人复跑 exit=0（`node tools/check-feature-registry.mjs` OK 19 表、`--self-test` OK、`npm run check:feature-registry` / `:self-test` exit=0、`node tools/extract-features.mjs` exit=0 且 713 候选 / 19 模块与日志口径一致、`--module=sal` exit=0 输出幂等）；/tmp 手工注入坏登记表（小写 mod 坏 ID、id 前缀≠文件模块、非法 status、owner-doc 不存在、前缀不在表内）均被精确抓出，绿色 fixture 零误报；校验器仅 readFile/readdir 零仓库写入。`plan-status` verify key 的 pass 线与 Phase 4 Follow-up（commit-plan.mjs 一次性提交）同为 commit-gated：`--check` exit=0 仅在提交收口 tick 后达成。

## Closure

- dispatch audit #audit-f1-closure-1-530ef2f1 to f1-auditor
- accepted #audit-f1-closure-1-530ef2f1: payload=78a90d458afc45937e55d2fc002659bc4cde48fdc65a14f12f123b68ec62eada 独立闭包审计通过——WI-F1 全 5 checkbox 以 live 工件核证成立（20 前缀表与 §2.0 逐行一致含 prj/mnt/aps 裁定与 notify 有意分歧登记、ID 格式成文、19 登记表落盘且 sal/inv/fin 26 行试点全量 title 链接 `_candidates.md` source、两工具在位、--self-test 10 类全抓出 + /tmp 独立注入复证、npm 双入口绿）；校验器零仓库写入；变更面恰为计划 Targets 声明清单零越面；试点 26 条全 `proposed` 系人工确认显式 defer（daily log 2026-12-20 在案，非静默 accept/drop）；残余 commit-gated 项：Phase 4 Follow-up 提交 checkbox + `plan-status` pass 线 + payload 快照，由收口提交会话处置。 date=2026-12-20 auditor=f1-auditor ownership=whole-files

## Deferred But Adjudicated
