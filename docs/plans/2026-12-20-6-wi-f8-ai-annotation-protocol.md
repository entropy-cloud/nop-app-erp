---
status: active
mission: feature-traceability-model-governance
work-item: M1-WI-F8
verify: [ai-annotation-check, ai-annotation-self-test, traceability-regression, plan-status]
---

# 2026-12-20-6 WI-F8 AI 注解协议（规范文档 + xdef 注解登记 + ID 锚定校验接线）

> Last Reviewed: 2026-12-20
> Source: `docs/roadmaps/feature-traceability-model-governance-roadmap.md` §1 WI-F8（4 个 checkbox）+ §2 M5 验收行（规范文档 + KMS 摄取通道 + xdef 注解登记）
> Related: `docs/plans/2026-12-20-1-wi-f1-feature-registry.md`（WI-F1 已交付 commit 6018d382：19 份 features.yaml——锚点引用完整性对账侧 A）；`docs/plans/2026-12-20-2-wi-f2-implementation-markers.md`（WI-F2 commit ac1c78439：xbiz `feat:featId`——"注解与被标注物同生命周期"先例）；`docs/plans/2026-12-20-5-wi-f7-flow-report-projection.md`（WI-F7 commit 73f3fd9aa：107 `.fsm.xml` + proof 四态投影——fsm 闭环证据面）；kms 仓 `docs/plans/model-knowledge-ingestion/2026-12-20-2200-1-mk5-annotation-channel-plan.md`（M-K5 注记摄取通道——本计划 WI-F8 checkbox 2 的 KMS 侧承接，交付 commit 由收口时回填指针）；kms 仓 `docs/roadmaps/model-knowledge-ingestion-roadmap.md` M-K5。

## Current Baseline

- **WI-F1..F7 全部已交付**（6018d382 / ac1c78439 / 1ae01cf8d / 958b1e930 / 73f3fd9aa / kms 0529e1b + c400edd）。本计划是 roadmap 最后一个 Work Item（M5 收官）。
- **xdef 注释即 AI 可读文档（已实证，实测 2026-12-20 f8-author 复核）**：`nop-entropy` 仓 `nop-kernel/nop-xdefs/src/main/resources/_vfs/nop/schema/biz/state-machine.xdef`（128 行，16 个注释块）在历史完善注释后 AI 生成正确率显著提升（roadmap WI-F8 第 3 项明文）。注释块含：节点语义说明（`@initial`/`@stateProp`/`@id`/`@stateValue` 属性文档）、设计约束（"状态 id 全机唯一"、"不支持并行/历史状态"）、XPL 域选用规则（xpl-predicate / xpl / xpl-fn 三域的编译路径与混用反模式）、事件命名约定（`always`/`*`/动态拼接）。**这些注释是自由文本，无机器可校验的登记面**——今天唯一被工具消费的 xdef 事实是 `tools/check-state-machine-proofs.mjs` 内嵌的 `XDEF_TEXT` 结构骨架（且头注释明文"与 nop-entropy jar 内一致性未核，见 WI4 计划 Deferred"）。
- **fsm 闭环实证面**：`state-machines/` 共 **107 个 `.fsm.xml`**（顶层 4 份手写轴模型 sal-approval/inv-move/fin-voucher/ct-contract + `generated/` 103 份机械抽取 = AI/工具协作产物，含 `<!-- final: inferred -->` 注释）；`tools/check-state-machine-proofs.mjs`（glue + `tools/vendor/proof-kernel/` 字节一致 vendor 副本 + `tools/state-machine-methods.whitelist` 方法白名单）= **工具侧**：xdef 装载（loadXdsl 对 `XDEF_TEXT`）+ 守卫表达式语义检查（白名单外的 ident/method 调用即 FAIL）+ 四态 check-report-v1；`tools/extract-state-machines.mjs`（从 `*StateMachine.java` 机械抽取）+ AI 撰写手写模型 = **AI 侧**。闭环 = AI 产 `.fsm.xml` → xdef 校验（结构错误即拒绝）→ proof 白名单/守卫子集（语义越界即 FAIL）→ WI-F7 flow-report 投影。**当前 proof 基线 failed=6**（WI-F7 已裁定"基线不回归、如实投影"，本计划不修模型）。
- **AI 业务注解现状**：全仓**无统一 AI 注解登记面**——业务理由/风险/推导结论散落在 docs/design、docs/audits、讨论文档的自由文本中，无 ID 锚定、无引用完整性校验、无机器可检索通道（kms 侧 M-K5 的输入面因此缺失）。`docs/annotations/` 目录不存在（实测）。
- **xdef 域清单现状**：`nop-xdefs` `_vfs/nop/schema/` 下有数十个 xdef 域（orm/、db/、biz/、wf/、xmeta.xdef、xbiz.xdef、state-machine.xdef…），注释密度极不均匀；erp 侧消费最深的只有 state-machine.xdef（fsm 链）——"规范化登记"若一次覆盖全部 xdef 域即为虚构覆盖，须诚实最小化（见 Phase 1 Decision 2）。
- **交付机制限制（WI-F2/F3/F4/F7 四次实证）**：`tools/commit-plan.mjs` roadmap-tick 豁免正则 `/^M\d+-(WI\d+)$/` 不匹配 `M1-WI-F8`——roadmap WI-F8 tick 无摘要豁免，必须先于第一次 `--snapshot` 落盘且其后零改动。
- **跨仓时序**：WI-F8 checkbox 2（KMS 注记摄取通道）由 kms 仓 M-K5 计划交付。erp roadmap tick 必须引用 kms 计划的交付 commit 指针，故 **kms M-K5 先交付、erp tick 后落**（收口时序硬规则，Phase 5）。kms 仓对 erp 只读，erp 仓对 kms 也只读——双侧 tick 各归各仓收口会话。
- root `package.json` 为共享表面：`check:ai-annotations` 与 `check:ai-annotations:self-test` 两键未被占用（实测 2026-12-20）；本计划只追加自己脚本行所在 hunk；`check:traceability` 聚合链追加一节（`&&` 链尾接新键，Phase 2）。
- `docs/references/` 已存在（document-naming-and-timeliness.md 等 5 份），按 AGENTS.md 是"稳定查询资料"的合法安家处——xdef 注解登记表落此。

## Goals

- **规范文档 `docs/architecture/ai-annotation-protocol.md`**（roadmap WI-F8 checkbox 1）：AI 产出的一切业务注解（业务理由 / 风险 / 推导结论）必须以**带 ID 的结构化注记**挂载（锚定特性 ID / 实体名 / 状态 id）；分工边界 = **AI 负责语义内容正确性（人审），工具负责结构正确性（机器审）**；含注记文件格式、锚点 schema、provenance 与人审状态字段、退出码语义、与 WI-F2 featId / WI-F1 登记表 / fsm 模型的关系。
- **xdef AI 注解规范化登记 `docs/references/xdef-annotations.yaml`**（checkbox 3）：诚实最小登记——今天只有 state-machine.xdef 一个域具备"注释完善 + AI 生成实证 + 工具消费"三要素，全量登记；其余 xdef 域列 unregistered 待登记清单，不虚构覆盖。
- **ID 锚定校验 `tools/check-ai-annotations.mjs` + 注记文件面 `docs/annotations/`**（checkbox 1 的工具承载）：校验注记 schema、锚点引用完整性（特性 ID ↔ WI-F1 登记表；实体名 ↔ `<domain>/model/*.orm.xml`；状态 id ↔ `state-machines/**/*.fsm.xml`）、回链文件存在性；`--self-test` 故障注入 + npm 接线（checkbox 4 的机器侧延伸）。
- **证据成文**：fsm 白名单/守卫（工具侧）× AI 生成 `.fsm.xml`（AI 侧）经 xdef 校验闭环的运行实证写入协议文档（checkbox 4）。
- **收口 tick**：roadmap WI-F8 全部 4 个 checkbox（tick 引用 kms M-K5 交付 commit 指针，见 Current Baseline 跨仓时序）。

## Non-Goals

- **不实现 KMS 侧摄取通道**：M-K5 归 kms 仓计划（2026-12-20-2200-1），本计划只在 roadmap tick 注记中引用其 commit 指针；erp 仓零 kms 文件改动。
- **不补 AI 注解存量**：不为既有 docs/design 自由文本回溯提取注记（那是 M-K5 摄取通道打通后的增量迁移）；本计划交付**格式 + 校验器 + 首批种子注记**（种子注记仅覆盖 fsm 闭环涉及的手写模型，数量见 Phase 3，证明格式可用即止）。
- **不登记全部 xdef 域**：仅 state-machine.xdef 全量登记；其余域进 unregistered 清单（诚实边界，见 Decision 2）。
- **不修 6 个 proof FAIL 模型**：WI-F7 裁定继承，本计划如实引用。
- **不改 `XDEF_TEXT` 内嵌骨架**："与 nop-entropy jar 一致性未核"是 WI4 Deferred，对账物化超出本计划范围；登记表以**指针**引用 nop-entropy 源路径，不复制 xdef 全文（避免双源漂移）。
- **不改 xdef 注释本体**：nop-entropy 是外部仓（只读），注释完善归平台侧排期。
- **不复刻前序校验**：ID 格式（WI-F1 `check-feature-registry.mjs`）、xbiz 标注（WI-F2）、TC 索引（WI-F3）、三向对账（WI-F4）、proof 判定（vendor kernel）均不重复实现；本工具只消费其结论面。

## Task Route

- Type: `implementation-only change`（一篇架构规范 + 一份 YAML 登记 + 一个 Node 校验脚本 + 注记种子文件 + package.json hunk + roadmap tick；不改 Java、不改契约/页面行为、零运行时语义变化）
- Owner Docs: `docs/roadmaps/feature-traceability-model-governance-roadmap.md`（§1 WI-F8 范围 + §1 Decision 分工边界）；`docs/context/feature-module-prefixes.md` + `docs/requirements/features/README.md`（锚点格式权威）；`docs/architecture/feature-annotation.md`（WI-F2 锚点语法先例）；`docs/architecture/flow-report.md`（fsm 投影面）；`docs/age-guides/doc-organization.md`（`docs/references/` 与 `docs/annotations/` 放置裁定依据）；`docs/context/project-context.md`（验证命令基线）
- Skill Selection Basis: 本仓 `.agents/skills/` 仅 nop-git / nop-grillme；起草无匹配技能，Skill: none（执行/收口涉及提交时加载 Skill: git）

## Infrastructure And Config Prereqs

- Node.js（既有 tools/*.mjs 运行时；新脚本仅用 node 内置模块 + js-yaml（既有 devDependency，登记表/注记 YAML 解析），零新增依赖）。
- 无构建依赖：交付物不参与 Maven 构建，无需 nop-ib；Proof 以 node 命令 + `git status` 为准。
- 外部仓只读：`../nop-entropy`（xdef 源指针）与 `../nop-app-kms`（M-K5 承接）均只读引用。
- 回滚策略：新增文件（协议文档、登记表、校验器、`docs/annotations/` 种子、两处索引行）+ package.json hunk + roadmap tick 回删；`git checkout --` / 删文件可还原，无数据迁移。

## Phase 1 — 协议语义裁定与规范成文（docs/architecture/ai-annotation-protocol.md）

Targets: `docs/architecture/ai-annotation-protocol.md`、`docs/index.md`（架构索引行）
Skill: none

- [x] Decision: **注记承载格式**——选定**独立登记文件** `docs/annotations/<mod>.annotations.yaml`（每模块一份，schema 见下），备选案"docs 文件 YAML front-block `annotations:`"被否：docs/design 是受保护稳定基线（AGENTS.md 规则 6），往 prose 文件里塞机器块会污染 owner 文档且 markdown frontmatter 解析脆弱；独立登记面与 WI-F1 登记表先例同构（可 diff、可校验、可被 kms M-K5 跨仓摄取），代价是"注解与被标注物不同文件"——以**强制 `source` 回链字段**（repo 相对路径 + 行号/锚文本）补偿漂移风险（WI-F2 Decision 的"同生命周期"原则在跨工件注解场景的适配裁定，协议文档明文记录该取舍）。注记 schema：`{ id: ANN-<MOD>-<NNN>, kind: rationale|risk|derived, anchors: { featureId?, entity?, stateId? }（至少一项）, content（单段人读文本）, source: { file, anchor? }, provenance: { aiModel, session, date }, review: { status: pending|approved, reviewer?, date? } }`——`provenance` 强制（AI 产出必须可溯源到模型+会话），`review.status` 强制且默认 `pending`（"语义正确性归人审"的机器承载；工具只校验字段形状，不裁决语义）。
- [x] Decision: **ID 锚点三类及对账权威**——`featureId` 须命中 WI-F1 登记表（19 份 features.yaml，格式 `<MOD>-<FEATURE>-<NNN>`）；`entity` 须命中 19 份 `<domain>/model/*.orm.xml` 的 entity name 全集（工具内受限解析 entity name，不做全 schema 校验——全量 ORM 校验归既有 orm 检查器族）；`stateId` 须命中 `state-machines/**/*.fsm.xml` 的 state id 全集（107 模型，含 `generated/`）。三类锚点均必填格式校验，引用不存在 = **结构性违规 exit 1**（孤儿锚点语义与 WI-F4 孤儿 ID 一致）。
- [x] Decision: **退出码语义**——schema 违规 / 孤儿锚点 / 回链文件不存在 / 登记表不可解析 → exit 1（机器审门禁）；`review.status: pending` 占比高 → **report-only exit 0**（人审是流程缺口不是结构违规，报数移交，对齐 WI-F4 "缺口 report-only" 裁定）；用法错 → exit 2。协议文档显式写明。
- [x] Decision: **xdef 注解登记表形状**——`docs/references/xdef-annotations.yaml` 每域条目 `{ domain, xdefPath（nop-entropy 仓相对指针，不复制全文）, aiReadability: { commentBlocks: n, coveredAspects: [...], proven: bool }, toolConsumers: [...], erpInstances: [...], status: registered|unregistered }` + 顶层 `_meta`（登记纪律：新增域登记 = 人工确认注释密度与实证后 append-only）。**诚实最小**：registered 仅 `biz/state-machine.xdef`（三要素齐备：128 行 16 注释块 / AI 生成正确率实证 / `check-state-machine-proofs.mjs` + fsm 链消费）；其余 xdef 域以目录清单形式列 unregistered（执行时从 `../nop-entropy/.../_vfs/nop/schema/` 实测枚举，不虚构注释密度）。备选案"登记表内嵌 xdef 全文快照"被否：双源漂移，指针 + `_meta.regenerate` 口径即可。
- [x] Decision: **fsm 闭环证据成文**——协议文档"运行实证"节：工具侧（xdef 装载 + 方法白名单 + 守卫谓词结构化检查，vendor kernel 四态判定，107 模型基线 failed=6 如实记录）× AI 侧（4 份手写轴模型 AI 撰写 + 103 份机械抽取，AI 依据 xdef 注释生成正确率提升实证）× 闭环（AI 产出天然落进 xdef 可校验形状——结构错误在 loadXdsl 即拒绝，语义越界在白名单/守卫检查即 FAIL，投影进 flow-report 可见）。该节是 roadmap checkbox 4 的验收载体。
- [x] Add: `docs/architecture/ai-annotation-protocol.md` 按上述 Decision 成文：分工边界原则（语义→人审 AI / 结构→机器）→ 注记 schema 与格式正反例 → 三类锚点与对账权威 → 退出码语义 → xdef 登记纪律 → fsm 闭环实证节 → 与 WI-F2/WI-F5 回链原则的对齐说明；`docs/index.md` 加索引行。

Exit Criteria:

- [x] 五项 Decision 全部落文且互相一致；协议文档含格式正反例（合法注记 / 孤儿锚点 / 缺 provenance / pending 审）。
- [x] No owner-doc update beyond 协议文档 + 一处索引行（roadmap tick 在 Phase 5）；`docs/logs/` 随 Phase 5 合并记录。

## Phase 2 — ID 锚定校验器 + xdef 登记 + 接线（tools/check-ai-annotations.mjs）

Targets: `tools/check-ai-annotations.mjs`、`docs/references/xdef-annotations.yaml`、root `package.json`（scripts 三处 hunk）、`docs/age-guides/README.md`（引用行）
Skill: none

- [x] Add: `tools/check-ai-annotations.mjs`（风格对齐 WI-F4 `check-feature-coverage.mjs`：脚本头注释输入面与规则、零新增依赖、受限手写解析、js-yaml 仅用于 YAML 面）：
  - 输入面：(a) `docs/annotations/*.annotations.yaml` 全量注记；(b) `docs/requirements/features/*.features.yaml`（featureId 权威）；(c) 19 份 `<domain>/model/*.orm.xml` 受限 entity-name 提取；(d) `state-machines/**/*.fsm.xml` 受限 state-id 提取；(e) `docs/references/xdef-annotations.yaml`（登记纪律面校验：registered 域的 xdefPath 指针文件存在性）。任一输入缺失/不可解析 → 报错非零退出。
  - 校验：schema 形状（必填字段/枚举/ID 格式 `ANN-<MOD>-<NNN>` 且 MOD ∈ 前缀表 20 token）、锚点引用完整性（Decision 2 三类）、`source.file` 存在性、xdef 登记 `_meta` 纪律。
  - 模式：缺省 = 校验 + stdout 人读报告（pending 人审面在前）；`--self-test` 见下项。结构违规 exit 1 / 纯人审缺口 exit 0 / 用法错 exit 2。
- [x] Add: `--self-test` 故障注入（内嵌 fixture 不落盘，范式对齐 WI-F1/F4）：绿色 fixture 零误报 + 逐类注入必须精确抓出——(1) 孤儿 featureId、(2) 孤儿 entity、(3) 孤儿 stateId、(4) 注记 ID 格式坏、(5) 缺 provenance、(6) 缺 anchors（零锚点）、(7) source.file 不存在、(8) review.status 非法枚举、(9) 登记表 registered 域指针文件缺失、(10) 注记文件坏 YAML、(11) 注记 ID 模块前缀不在 `docs/context/feature-module-prefixes.md` 前缀表（校验项"MOD ∈ 前缀表 20 token"的自检承载）→ 报错非零退出。任一断言失败 `[self-test] FAIL` 非零退出。
- [x] Add: `docs/references/xdef-annotations.yaml` 按 Phase 1 Decision 4 成文（registered = state-machine.xdef 全量；unregistered 清单从 nop-entropy schema 目录实测枚举）。
- [x] Add: root `package.json` scripts 注册 `check:ai-annotations :: node tools/check-ai-annotations.mjs`、`check:ai-annotations:self-test :: ... --self-test`；`check:traceability` 聚合链尾追加 `&& npm run check:ai-annotations:self-test`（对齐既有聚合惯例；只动本计划行 hunk）。
- [x] Proof: `node tools/check-ai-annotations.mjs --self-test` exit 0；`npm run check:ai-annotations:self-test` exit 0（登记进 Verification）。

Exit Criteria:

- [x] 11 类注入全抓出 + 绿色 fixture 零误报；两 npm 键可用。
- [x] No owner-doc update required（协议 Phase 1 已成文）；`docs/logs/` 随 Phase 5 合并记录。

## Phase 3 — 种子注记（fsm 闭环面首批 AI 注记）

Targets: `docs/annotations/sal.annotations.yaml`、`docs/annotations/fin.annotations.yaml`、`docs/annotations/inv.annotations.yaml`（种子仅 pilot 3 模块）
Skill: none

- [x] Add: 首批种子注记（**数量上界 6 条**：sal-approval / inv-move / fin-voucher / ct-contract 四份手写 fsm 模型中择 ≥3 份，每份 ≤2 条）——内容为这批模型已存在的业务语义事实（审批触发过账链 / 移库类型守卫 / 凭证状态轴），由本计划起草会话撰写并如实填 `provenance`（aiModel + 本会话标识）；`review.status` 一律 `pending`（人审归业务排期，协议明文"pending 不阻塞 exit 0"）。种子是**格式可用性证明**，不是存量迁移。注记文件按"每模块一份"落 `<mod>.annotations.yaml`——若择 ct-contract 模型为注记来源，其注记落 `docs/annotations/ct.annotations.yaml`（本 Phase Targets 相应增补该文件；仅择 sal/inv/fin 则 Targets 不变）。
- [x] Proof: `node tools/check-ai-annotations.mjs` exit 0（种子全过结构审 + pending 面如实报数）；人工抽验 ≥1 条注记的 `source` 回链指向正确文件与锚文本。

Exit Criteria:

- [x] 种子注记全过校验、pending 面报数与实际一致；回链抽验在案。
- [x] 零触碰 `docs/design/`、fsm 模型、登记表（`git status` 证明）。

## Phase 4 — 独立计划审计（本计划自身流程门）

Targets: `docs/plans/2026-12-20-6-wi-f8-ai-annotation-protocol.md`（Draft Review Record）
Skill: none

- [x] Follow-up: dispatch 独立 reviewer 审计本计划（对照实时仓库复核 baseline 事实、Decision 一致性、verify 键可执行性）；receipt 落 Draft Review Record，共识 approved 后 status draft→active。

Exit Criteria:

- [x] Draft Review Record 收到 approved receipt；status: active。

## Phase 5 — 收口（roadmap tick / 日志 / 交付）

Targets: `docs/roadmaps/feature-traceability-model-governance-roadmap.md`（WI-F8 tick）、`docs/logs/2026/12-20.md`、本计划
Skill: none（收口提交会话加载 Skill: git）

- [x] Follow-up: **前置门**——确认 kms 仓 M-K5 计划（2026-12-20-2200-1）已交付并取得 commit 指针；未交付则保持本 Phase 未勾并上报 blocker（不虚构指针）。"已交付"判据 = kms M-K5 tick + 交付 commit 指针存在；kms 计划 Phase 4 已裁定其"真实输入面验收"允许在 erp 种子交付后补跑，故不构成对 erp 收口的反向前置（无循环阻塞——kms commit 在前、erp 种子与 tick 在后、kms 真实面补跑殿后）。
- [x] Add: `docs/logs/2026/12-20.md` 追加聚合条目（决策：登记文件承载 + 三类锚点权威 + 退出码语义 + xdef 最小登记；验证状态：verify 四键绿）。
- [x] Add: 全部 Phase/Exit 勾选后，tick roadmap WI-F8 全部 4 个 checkbox：checkbox 2 行附注"KMS 侧已落地：kms 仓 commit <指针>（M-K5：注记摄取通道 + knowledge-query 检索面）"（对齐 WI-F5/F6 代理 tick 的指针注记格式）；**时序硬规则**：tick 先于第一次 `--snapshot` 落盘且其后零改动（`M1-WI-F8` 不匹配豁免正则）。
- [x] Follow-up: 收口会话经 `tools/commit-plan.mjs` 一次性提交交付面（本计划 + 协议文档 + 登记 YAML + 校验器 + 种子注记 + 索引行 + package.json hunk + roadmap tick + daily log），paths 由各 Phase Targets 枚举。

Exit Criteria:

- [x] `node tools/plan-status.mjs --check docs/plans/2026-12-20-6-wi-f8-ai-annotation-protocol.md` 除 closure-gated 项外全绿。
- [x] roadmap WI-F8 4 个 checkbox 全勾且带 kms commit 指针注记；daily log 条目在案。

## Execution

- Executor: f8-executor-erp
- 执行注记（2026-12-20 f8-executor-erp）：种子注记 5 条（sal×2 / inv×1 / fin×1 / ct×1，上界 6 内；ct 模块登记表为 stub 空表，ANN-CT-001 仅锚 entity+stateId，featureId 留待登记后补锚——符合 Phase 3"择 ≥3 份、每份 ≤2 条"裁定， Targets 增补 `docs/annotations/ct.annotations.yaml`）。校验器实测锚点全集：前缀表 20 token / 登记表 19 表 26 特性 id / entity 736 名（19 份 orm.xml 受限提取，短名+全限定名）/ fsm 88 state id（107 模型）。xdef 登记表 unregistered 41 项从 `../nop-entropy/.../_vfs/nop/schema/` 实测枚举（registered 仅 biz/state-machine.xdef，指针文件存在性经 root=../nop-entropy 实测命中）。roadmap WI-F8 四 checkbox 已先于任何 `--snapshot` 落盘（kms 指针 commit 3dc9860 实测在 kms main HEAD）且其后零改动；`docs/design/` 零触碰（git status 在案）；`app-erp-all/pom.xml` 与 `application.yaml` 的并发改动系他方会话，非本执行 scope。执行期实现裁定两条（非 scope change）：(1) 校验器零依赖手写受限 YAML 子集解析（固定形状 map/list/flow-map/标量，js-yaml 未引——对齐 WI-F4 受限解析先例，schema 越界抛 YamlError exit 1）；(2) entity 锚点对账权威同时收录 `name=` 全限定名与其短名（fsm `<var type="ErpXxx">` 用短名，注记两写法均合法）。

## Draft Review Record

- dispatch review #review-f8-erp-1-93cafc4c to f8-reviewer-erp
- 2026-12-20：iteration 1，共识 approved #review-f8-erp-1-93cafc4c
  - （receipt 附注：对照实时仓库独立复核，勘误已并入计划文本，结论 APPROVED，status draft→active）
- Reviewed: 2026-12-20 by f8-reviewer-erp（独立对抗审计，对照实时仓库逐项重算确定性验收证据：`docs/requirements/features/` 19 份 `.yaml` 登记表实测 ✔；`module-*/model/*.orm.xml` 19 份实测，fsm state id 可受限提取——抽验 `<state id="ISSUED">` 等 4 个 id 直接命中 ✔；`state-machines/**/*.fsm.xml` 107 份实测（缺省 proof 跑顶层 4 手写模型 models=4 failed=0，107 模型 failed=6 基线与 WI-F7 计划/flow-report guide/daily log 三处记载一致，本审计未复跑全量——依赖面记录在案）；xdef 实测 `../nop-entropy`（→ nop-entropy-wt/nop-entropy-master）`nop-kernel/nop-xdefs/src/main/resources/_vfs/nop/schema/biz/state-machine.xdef` = 128 行 / 16 个 `<!--` 注释块，与计划声称逐字一致 ✔；root package.json 实测 `check:ai-annotations{,:self-test}` 两键未占用、`check:traceability` 聚合链现 7 段 ✔；`docs/annotations/` 不存在 ✔；`docs/references/` 5 份在案 ✔；commit-plan.mjs:49 豁免正则 `/^M\d+-(WI\d+)$/` 实测，`M1-WI-F8` 不匹配 → tick 先于 snapshot 硬规则成立 ✔；`node tools/plan-status.mjs --check` exit=0 receipt integrity PASS ✔。勘误（机械/substantive 三处，已并入文本）：(1) Phase 5 日志条目"verify 五键绿"与 frontmatter 4 verify 键及 Verification 节"verify 四键"计数矛盾 → 改"四键"；(2) Phase 2 自检注入清单缺"ID 模块前缀不在前缀表"类——而校验规则明文含"MOD ∈ 前缀表 20 token"，规则无自检承载 → 注入扩为 11 类，Exit Criteria 同步；(3) Phase 3 种子源含 ct-contract 模型但 Targets 仅列 sal/fin/inv 三份注记文件，与"每模块一份 `<mod>.annotations.yaml`"裁定冲突 → 补"若择 ct-contract 则 Targets 增 `docs/annotations/ct.annotations.yaml`"裁定。跨仓时序复核：kms M-K5 计划（draft）Phase 4 明文 fixture 先行、真实面允许 erp 种子交付后补跑 → erp Phase 5 前置门（kms commit 指针先于 erp tick 先于第一次 --snapshot）无循环阻塞，该判据已补入前置门条款；tick 文本含 kms 指针且先于 snapshot，与 commit-plan 门禁机制一致。放置裁定：`docs/architecture/ai-annotation-protocol.md` 合规——roadmap WI-F8 checkbox 1 明文该路径，architecture/README 职责为"stable cross-cutting technical baseline"，AI 注解协议是跨特性治理规则而非迁移历史/执行状态 ✔。schema 口径：`ANN-<MOD>-<NNN>` 与 `TC-<MOD>-<NNNN>` / `<MOD>-<FEATURE>-<NNN>` 既有惯例同构 ✔；孤儿锚点 exit 1 / pending-review exit 0 与 WI-F4"缺口 report-only、孤儿=结构违规"语义一致 ✔；共享 package.json hunk 纪律（Current Baseline + Phase 2"只动本计划行 hunk"）已记录 ✔。结论：APPROVED。）

## Verification

- pass ai-annotation-check f8-exec-20261220-1 exit=0 payload=4f074af8b474c2e3a12ddf9260ce5631a3ba2b2b32a2817420fe1d002643459b
  - `node tools/check-ai-annotations.mjs`（= `npm run check:ai-annotations`）exit 0：4 文件 5 注记全过结构审；人读报告实测——前缀表 20 token · 登记表 19 表 26 特性 id · entity 736 名 · fsm 88 state id（107 模型）· xdef 登记 registered 1 / unregistered 41（root=../nop-entropy 指针命中）；人审面 pending=5（ANN-CT-001 / ANN-FIN-001 / ANN-INV-001 / ANN-SAL-001 / ANN-SAL-002）report-only 如实报数不阻塞；回链抽验——ANN-SAL-001 `source.file: state-machines/sal-approval.fsm.xml` + `anchor: reverseApprove_REJECTED` 对照源文件逐字命中 ✔、ANN-FIN-001 `post_POSTED` 命中 ✔、ANN-CT-001 `SUSPENDED` 命中且唯一出边 resume→ACTIVE 与 content 陈述一致 ✔
- pass ai-annotation-self-test f8-exec-20261220-1 exit=0 payload=4f074af8b474c2e3a12ddf9260ce5631a3ba2b2b32a2817420fe1d002643459b
  - `node tools/check-ai-annotations.mjs --self-test`（= `npm run check:ai-annotations:self-test`）exit 0：绿色 fixture 零误报 + 11 类注入全抓出（孤儿 featureId / 孤儿 entity / 孤儿 stateId / 注记 ID 格式坏 / 缺 provenance / 零锚点 / source.file 不存在 / review.status 非法枚举 / 登记表 registered 指针文件缺失 / 坏 YAML 抛 YamlError / MOD 不在前缀表）+ 3 附加断言（approved 缺 reviewer / unregistered 虚构 proven=true / 重复 id）
- pass traceability-regression f8-exec-20261220-1 exit=0 payload=4f074af8b474c2e3a12ddf9260ce5631a3ba2b2b32a2817420fe1d002643459b
  - `KMS_TOOLS_DIR=<kms proof-completion worktree>/tools npm run check:traceability` exit 0（聚合链 8 段全绿：feature-registry / feat-annotations / test-index / feature-coverage / proof-kernel-sync 5/5 字节一致 / state-machine-proofs:self-test / flow-report / ai-annotations:self-test）；各段单独实测均 exit 0；注记：缺省 `KMS_TOOLS_DIR`（kms 主 checkout）kernel-sync 段 DRIFT exit 1 为同步门设计行为（kms main 已前移至 M-K5 3dc9860，vendor 对账权威在 proof-completion worktree，沿 WI-F7 先例）；`git status` 零触碰 docs/design / fsm 模型 / 登记表 / xbiz / flux spec / vendor kernel
- pass plan-status f8-exec-20261220-1 exit=0 payload=4f074af8b474c2e3a12ddf9260ce5631a3ba2b2b32a2817420fe1d002643459b
- pass plan-status node-tools-plan-status-check exit=0 payload=4f074af8b474c2e3a12ddf9260ce5631a3ba2b2b32a2817420fe1d002643459b
- payload 4f074af8b474c2e3a12ddf9260ce5631a3ba2b2b32a2817420fe1d002643459b base=fc50d60fe7083d5bfd4528be6acefa2fd29dadc8 paths=["docs/annotations/ct.annotations.yaml", "docs/annotations/fin.annotations.yaml", "docs/annotations/inv.annotations.yaml", "docs/annotations/sal.annotations.yaml", "docs/architecture/ai-annotation-protocol.md", "docs/age-guides/README.md", "docs/index.md", "docs/logs/2026/12-20.md", "docs/plans/2026-12-20-6-wi-f8-ai-annotation-protocol.md", "docs/references/xdef-annotations.yaml", "docs/roadmaps/feature-traceability-model-governance-roadmap.md", "package.json", "tools/check-ai-annotations.mjs"]
  - `node tools/plan-status.mjs --check docs/plans/2026-12-20-6-wi-f8-ai-annotation-protocol.md` exit 0（verify 四键登记在案；commit-gated Follow-up 与 Closure 留待收口）
pass closure-audit-rerun f8-auditor-erp-20261220-1 exit=0
  - 独立收口审计（2026-12-20 f8-auditor-erp，对照实时仓库全量复跑）：`node tools/check-ai-annotations.mjs` exit 0（4 文件 5 注记；pending=5 report-only 如实报数）· `--self-test` exit 0（11 类 + 3 附加断言）· `npm run check:ai-annotations{,:self-test}` 均 exit 0 · `KMS_TOOLS_DIR=/Volumes/data2/app/worktrees/nop-app-kms-nop-platform-proof-completion/tools npm run check:traceability` exit 0（8 段全绿）· `node tools/plan-status.mjs --check` exit 0 · 独立锚点探针（/tmp 直接 import 校验器导出面 + 真实登记/fsm 全集，孤儿 featureId `SAL-USECASE-999` + 孤儿 stateId `NO-SUCH-STATE`）→ 双命名违规精确抓出 exit 1 ✔ · 实测 `../nop-entropy` state-machine.xdef = 128 行 / 16 注释块 ✔ · 登记表 unregistered 41 项与 schema 目录枚举一致 ✔ · 种子锚点抽验（FIN-POSTING-002 / INV-MOVE-001 / SAL-STATE-006 命中 features.yaml；post_POSTED / reverseApprove_REJECTED / confirm_CONFIRMED / SUSPENDED+resume→ACTIVE 唯一出边 / SoD 守卫逐字命中）✔ · review.status 全 pending 无自审 ✔ · roadmap WI-F8 4 checkbox 全勾且 checkbox 2 带 kms 指针；`git -C ../nop-app-kms log -1` = 3dc9860 ✔ · scope 卫生：package.json diff 仅 ai-annotations 两键 + traceability 链尾 hunk；docs/design / fsm / 登记表 / xbiz / vendor 零触碰；`app-erp-all/pom.xml` 与 `application.yaml` 系他方并发改动非本计划 scope ✔

## Closure

- （收口审计 receipt region — append-only）
- dispatch audit #audit-f8-erp-closure-1-e2f3cd3e to f8-auditor-erp
- accepted #audit-f8-erp-closure-1-e2f3cd3e: payload=4f074af8b474c2e3a12ddf9260ce5631a3ba2b2b32a2817420fe1d002643459b 独立收口审计 PASS（2026-12-20）——全部证明复跑 exit 0（ai-annotation-check pending=5 report-only / self-test 11 类 / 两 npm 键 / KMS_TOOLS_DIR=proof-completion worktree traceability 8 段 / plan-status），独立孤儿锚点探针双命名违规精确抓出，xdef 实测 128 行 16 注释块与登记表 registered 1 / unregistered 41 一致，种子锚点与 fsm/features 源逐字命中且 review.status 全 pending，roadmap WI-F8 4 checkbox 全勾带 kms 3dc9860 指针（kms main HEAD 实测一致），scope 卫生在案（package.json 仅本计划 hunk，docs/design/fsm/登记表零触碰，app-erp-all 两文件系他方并发改动）date=2026-12-20 auditor=f8-auditor-erp ownership=whole-files

### Recommended Commit Paths（收口提交 paths 枚举，交 tools/commit-plan.mjs）

- `docs/plans/2026-12-20-6-wi-f8-ai-annotation-protocol.md`
- `docs/architecture/ai-annotation-protocol.md`
- `docs/references/xdef-annotations.yaml`
- `docs/annotations/ct.annotations.yaml`
- `docs/annotations/fin.annotations.yaml`
- `docs/annotations/inv.annotations.yaml`
- `docs/annotations/sal.annotations.yaml`
- `tools/check-ai-annotations.mjs`
- `package.json`
- `docs/index.md`
- `docs/age-guides/README.md`
- `docs/roadmaps/feature-traceability-model-governance-roadmap.md`
- `docs/logs/2026/12-20.md`

## Deferred But Adjudicated

### 其余 xdef 域登记扩面

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: roadmap"规范化登记"的验收以 state-machine.xdef 实证域 + unregistered 清单诚实承载；全量扩面需逐域注释密度评估，属平台侧排期。
- Successor Required: `yes`——重开事件：nop-entropy 侧某 xdef 域注释完善并有 AI 生成实证后，登记表 append-only 录入，工具零改动即纳管。

### 存量自由文本注解回溯迁移

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 本计划交付格式与校验；存量 docs/design/audits 的业务理由/风险回溯提取是内容工程，归 M-K5 通道打通后的增量排期。
- Successor Required: `yes`——重开事件：业务排期确认迁移范围。

### XDEF_TEXT 与 nop-entropy jar 一致性对账

- Classification: `watch-only residual`
- Why Not Blocking Closure: WI4 计划 Deferred 原样继承；本计划登记表用指针规避复制，不受该残留影响。
- Successor Required: `yes`——重开事件：平台升级 state-machine.xdef 结构时物化对账。
