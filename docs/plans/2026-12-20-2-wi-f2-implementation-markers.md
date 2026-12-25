---
status: active
mission: feature-traceability-model-governance
work-item: M1-WI-F2
verify: [annotation-check, codegen-lossless, plan-status]
---

# 2026-12-20-2 WI-F2 实现标记（xbiz featId 标注 / codegen 无损 / 标注规范）

> Last Reviewed: 2026-12-20
> Source: `docs/roadmaps/feature-traceability-model-governance-roadmap.md` §1 WI-F2（3 个 checkbox）
> Related: `docs/plans/2026-12-20-1-wi-f1-feature-registry.md`（WI-F1 已交付：20 前缀表 + ID 格式 + 19 登记表，试点 26 条全 `proposed`）；同 roadmap WI-F3（测试标注）/ WI-F4（三向对账——本计划的标注是其"实现侧"输入）

## Current Baseline

- WI-F1 已交付（commit 6018d382）：`docs/context/feature-module-prefixes.md`（20 前缀）、`docs/requirements/features/README.md`（ID 格式 + schema）、19 份 `<mod>.features.yaml`（sal 10 / inv 8 / fin 8 试点行，全部 `status: proposed`，人工确认显式 defer 在案）；`tools/check-feature-registry.mjs` + `--self-test` 绿。
- **xbiz 双文件结构（实测）**：每实体两份 xbiz —— `_ErpXxx.xbiz`（codegen 每次构建重新生成，含 `x:gen-extends`/`x:post-extends`，模板 `nop/templates/orm/{appName}-service/.../{shortName}.xbiz.xgen` <!-- doc-ref: example reason="缩略显示路径，非字面路径" -->）与 `ErpXxx.xbiz`（`x:extends="_ErpXxx.xbiz"` 的**手维护业务差量层**，模板仅生成空骨架）。规范只允许在手维护层标注；`_` 前缀文件手改会被下次构建静默覆盖（= codegen 无损的反面）。
- **ext-prop 机制（实测 `xbiz.xdef` + `../nop-entropy/docs-for-ai/02-core-guides/xdef-and-xdsl.md` 规则 0）**：XDSL 任意节点默认可携带**带名字空间的扩展属性**，除非 xdef 声明检查该名字空间（biz 根上 `xdef:check-ns="graphql,task,bo"`，均非 `feat:`）否则不参与 xdef 校验。无名字空间的裸属性 `featId="..."` 不在 xdef 属性清单内，会校验失败——**必须用名字空间形式**（如 `xmlns:feat="feat"` + `feat:featId="..."`）。
- **标注面盘点（实测 3 试点模块 src）**：sal 9 个手维护 xbiz 有 7 个带 5 个审批 action（submitForApproval/approve/reject/reverseApprove/withdrawApproval，如 ErpSalOrder/ErpSalQuotation/ErpSalInvoice/ErpSalDelivery/ErpSalReturn/ErpSalReceipt/ErpSalContract）；inv 仅 ErpInvCostAdjust 带审批 5 action；fin 仅 ErpFinExpenseClaim / ErpFinEmployeeAdvance 带 5 action。其余手维护 xbiz 为空骨架（`<actions/>`）——标准 CRUD action 由 `biz-gen.xlib` 在 `_Xxx.xbiz` 的 `x:post-extends` 生成，**无 xbiz 节点可挂 action 级标注**（只能锚在 biz 根）。
- 大量 fin/inv 特性（过账/对账/期末结转/成本等）实现于 Java processor，无自定义 xbiz 节点；跨实体特性（SAL-STATE-006 状态机、INV-LEDGER/TRACE/AUDIT、FIN-POSTING-002）无单一实体归属；纯文档特性（`*-USECASE-*`）与看板特性（Java/web 面，无 xbiz 面）天然无 xbiz 锚点。
- roadmap 原文 WI-F2 第二项为"验证 codegen 无损"；`docs/context/project-context.md` 验证命令基线：日常检查 `~/nop-ib/bin/ib-run check --paths <变更文件> --json`，全量 `mvn clean install -DskipTests`。
- **交付机制限制（实测 `tools/commit-plan.mjs` payloadText）**：roadmap tick 豁免正则 `/^M\d+-(WI\d+)$/` 不匹配 `M1-WI-F2`（WI-F1 同样不匹配，已实证可交付）——roadmap 中 WI-F2 的 tick 修改**不享受摘要豁免**，必须**先于第一次 `--snapshot` 落盘且其后不再改动**，否则 payload 不收敛。

## Goals

- `docs/architecture/feature-annotation.md`：featId 标注规范成文——锚点层级（biz 根 / action 节点）、名字空间形式（`feat:featId`，禁裸属性）、多值 csv 语义、手维护层唯一（禁 `_Xxx.xbiz`）、与登记表 referential 完整性约定（引用的 id 必须存在于登记表；登记表 status 保持 `proposed` 不变，标注不回写登记表）。
- `tools/check-feat-annotations.mjs`（WI-F2 开发门禁，最小校验器）：扫描 3 试点模块手维护 xbiz，校验 (1) XML 可解析；(2) `feat:featId` 值匹配 WI-F1 ID 格式且前缀 = 模块；(3) 引用的 id 在登记表存在（referential 完整性，孤儿 ID 报错）；(4) 无 `_Xxx.xbiz` 被标注；(5) 同一节点无重复标注。`--self-test` 故障注入（范式对齐 `tools/check-feature-registry.mjs`）。**范围声明**：全量三向对账、覆盖率矩阵、`docs/testing/` 生成索引属 WI-F4，本工具不实现。
- 3 试点模块（sal/inv/fin）手维护 xbiz 落 featId 标注，映射表见 Phase 2 附录（锚得住的锚、锚不住的显式裁定为"无实现标记，登记为 WI-F4 预期缺口"，不虚构 ID）。
- codegen 无损证明：标注后构建通过，且构建产物中除手维护 xbiz 外零文件漂移（`git status` 证明生成文件未被本次标注扰动）。
- 覆盖 roadmap WI-F2 全部 3 个 checkbox。

## Non-Goals

- 不做 WI-F3 测试标注、不做 WI-F4 覆盖统计与对账报告、不改 `docs/requirements/features/*.features.yaml` 的任何行（26 条 `proposed` 状态原样保留；人工确认是 WI-F1 遗留的人审动作，不在本计划内）。
- 不改 ORM 模型（`model/*.orm.xml` 受人工批准硬停止保护，且"不侵入 schema 主干"是 roadmap Decision）——ORM entity 扩展属性锚点**被否**（见 Phase 1 Decision 2）。
- 不做 xmeta 字段级标注（字段粒度与特性粒度错配，且 `_Xxx.xmeta` 为生成文件）——被否（见 Phase 1 Decision 2）。
- 不给 Java BizModel / processor 增加注解锚点（roadmap WI-F2 文本限定 xbiz；Java 面标注登记为 adjudicated 缺口，见 Deferred）。
- 16 个非试点模块不标注（roadmap §3：M1 仅试点 3 模块）。

## Task Route

- Type: `implementation-only change`（模型差量 XML 标注 + 一个 Node 门禁脚本 + 一篇指南；不改 Java、不改契约行为、零运行时语义变化）
- Owner Docs: `docs/roadmaps/feature-traceability-model-governance-roadmap.md`（范围与 Decision）；`docs/context/feature-module-prefixes.md` + `docs/requirements/features/README.md`（ID 格式权威）；`docs/context/project-context.md`（验证命令基线）；`docs/age-guides/doc-organization.md`（guides 放置规则）
- Skill Selection Basis: 本仓 `.agents/skills/` 仅 nop-git / nop-grillme；本计划起草无匹配技能，Skill: none（执行/收口涉及提交时由对应会话加载 Skill: git）

## Infrastructure And Config Prereqs

- nop-ib 服务可用性检查：`curl -s http://127.0.0.1:8188/v1/health`；不可用时按 `docs/context/project-context.md` 降级为 `mvn clean install -DskipTests`（pom 未变，无需 `model refresh`），并在 Verification 备注降级事实。
- Node.js（既有 tools/*.mjs 运行时；新脚本仅用 node 内置模块，零新增依赖）。
- 回滚策略：新增文件两（docs/architecture/feature-annotation.md、tools/check-feat-annotations.mjs）+ package.json 一处 hunk + 试点 xbiz 差量属性回删；全部可用 `git checkout --` / 删除文件还原，无数据迁移。

## Phase 1 — 标注规范成文 + 门禁校验器（check-feat-annotations.mjs）

Targets: `docs/architecture/feature-annotation.md`、`tools/check-feat-annotations.mjs`、root `package.json`（scripts 两行）、`docs/age-guides/README.md`（如需索引行）
Skill: none

- [x] Decision: 锚点层级裁定为**两级**：(a) biz 根 `<biz feat:featId="...">`——承载实体级特性（该实体的标准 CRUD 面与实体归属的业务特性；标准 CRUD action 无独立 xbiz 节点，只能锚 biz 根）；(b) action 节点 `<mutation feat:featId="...">` / `<query feat:featId="...">`——承载动作级特性（审批生命周期等）。**必须在手维护 `ErpXxx.xbiz` 标注，禁标 `_ErpXxx.xbiz`**（生成层，手改被构建覆盖 = 无损性破坏）。属性必须带名字空间（`xmlns:feat="feat"` + `feat:featId`）——实测 xdef 规则 0：无名空间属性不通过 xdef 校验，带名空间属性为 ext-prop 不参与校验，即 roadmap "复用 Nop ext-prop 机制、不侵入 schema 主干"的字面实现。备选案（ORM entity 扩展属性）被否：ORM 是人工批准保护区 + schema 主干；备选案（xmeta 字段级）被否：粒度错配 + 生成文件。残余风险：`feat:` 未登记进任何 xdef schema，纯 ext-prop 约定——由本计划校验器（而非平台）承担结构正确性，符合 WI-F8 "工具审结构、人审语义"分工。
- [x] Decision: 值语法裁定为**逗号分隔 csv 多值**（如 `feat:featId="SAL-ORDER-002,SAL-STATE-006"`），承载跨实体特性在参与实体/动作上的多归属；ID 逐个校验格式与前缀。每个 id 必须存在于对应模块登记表（referential 完整性）；登记表 status 一律保持 `proposed`，标注不回写登记表（WI-F1 已裁定人审 defer 在案）。
- [x] Decision: 锚不住的特性显式裁定（映射表附录逐行标注）——三类无 xbiz 锚点：**跨实体/processor 实现**（SAL-STATE-006 经 csv 多值锚于审批 action 除外，纯 processor 特性如 FIN-POSTING-002 不锚）、**看板/Java 面**（`*-DASHBOARD-*`）、**纯文档特性**（`*-USECASE-*`、SAL-WIZARD-010 跨域 CPQ）——本计划不锚，规范中登记"无实现标记 = WI-F4 缺口清单的合法输出"，不虚构锚点。被否备选案（给每个特性硬造一个近似实体锚点）理由：锚点语义失真会让 WI-F4 覆盖率虚高，违背 roadmap §0 防静默漂移初衷。
- [x] Add: `docs/architecture/feature-annotation.md` 按 3 个 Decision 成文：锚点层级 + 属性语法（正反例 XML 片段）+ 手维护层唯一规则 + 多值 csv 语义 + referential 完整性约定 + "无锚点特性的登记口径" + 校验器用法。文件头按 doc-organization 规则标注用途。
- [x] Add: `tools/check-feat-annotations.mjs`——扫描 3 试点模块 `erp-{sal,inv,fin}-service/src/main/resources/_vfs/erp/<mod>/model/*/<!_*.xbiz`（内置模块→目录映射，脚本头注释成文），5 类校验（XML 可解析 / ID 格式+前缀 / 登记表存在性 / `_` 文件禁标 / 节点级重复）；任何违规非零退出并列 `文件:行`。支持 `--module=<mod>` 过滤。零新增依赖（XML 用受限正则/手写扫描或 node 内置，与 check-feature-registry.mjs 同款实现口径；`feat:featId` 属性提取规则在脚本头注释成文）。
- [x] Add: `--self-test` 故障注入（内嵌 fixture，不落盘污染仓库，范式对齐 `tools/check-feature-registry.mjs`）：绿色用例零误报；逐类注入必须被精确抓出——(1) 裸 `featId=`（无名空间）、(2) 坏 ID 格式、(3) id 前缀 ≠ 所在模块、(4) 引用登记表不存在的孤儿 id、(5) 标注落在 `_Xxx.xbiz`、(6) 同节点重复标注、(7) malformed XML。任一断言失败打印 `[self-test] FAIL` 并非零退出。
- [x] Add: root `package.json` scripts 注册 `check:feat-annotations` 与 `check:feat-annotations:self-test`（对齐既有双入口惯例）。
- [x] Proof: `node tools/check-feat-annotations.mjs` exit 0（Phase 1 时尚无标注 = 空集通过，语义同 check-feature-registry 空集规则）；`node tools/check-feat-annotations.mjs --self-test` exit 0；`npm run check:feat-annotations:self-test` exit 0。

Exit Criteria:

- [x] 规范三 Decision（锚点层级/名字空间/csv+referential/无锚点口径）全部落文，正反例齐备（含裸属性反例）。
- [x] 校验器 7 类注入全部抓出、绿色 fixture 零误报。
- [x] No owner-doc update beyond the new guide（roadmap 即来源 owner doc，Phase 4 tick）；`docs/logs/` 随 Phase 4 合并记录。

## Phase 2 — 试点 3 模块 xbiz featId 标注（映射表执行）

Targets: `module-sales/erp-sal-service/src/main/resources/_vfs/erp/sal/model/*/*.xbiz`（手维护层）、`module-inventory/erp-inv-service/src/main/resources/_vfs/erp/inv/model/*/*.xbiz`、`module-finance/erp-fin-service/src/main/resources/_vfs/erp/fin/model/*/*.xbiz`
Skill: none

映射策略（执行口径）：**特性锚到其 owner 实体的 biz 根**（登记表 owner-doc 指向该实体域文档 + 实体名可望文知义即为 owner 实体）；**动作级特性（审批生命周期）锚到对应 action 节点并 csv 复锚跨实体状态机特性**；标准 CRUD 面由 biz 根锚点承载。逐行映射（锚不住行已裁定，见 Phase 1 Decision 3）：

- sal：`SAL-QUOTATION-001`→ErpSalQuotation biz 根；`SAL-ORDER-002`→ErpSalOrder biz 根 + 其 5 审批 action 锚 `SAL-ORDER-002,SAL-STATE-006`；`SAL-SHIPMENT-003`→ErpSalDelivery biz 根 + 审批 action 同式复锚 `SAL-STATE-006`；`SAL-INVOICE-004`→ErpSalInvoice biz 根 + 审批 action 同式；`SAL-RETURN-005`→ErpSalReturn biz 根 + 审批 action 同式；ErpSalQuotation / ErpSalReceipt / ErpSalContract 审批 action 复锚 `SAL-STATE-006`（7 个带审批 action 的手维护 xbiz 全部复锚状态机特性，无遗漏）；`SAL-PRICE-009`→ErpSalPriceList biz 根 + ErpSalPricingRule biz 根。**不锚**：SAL-USECASE-007（纯文档）、SAL-DASHBOARD-008（Java/web 面）、SAL-WIZARD-010（跨域 CPQ，归 crm/ct 域标注时处置）。
- inv：`INV-MOVE-001`→ErpInvStockMove biz 根；`INV-LEDGER-002`→ErpInvStockLedger biz 根；`INV-BALANCE-003`→ErpInvStockBalance biz 根；`INV-TRANSFER-004`→ErpInvTransferOrder biz 根；`INV-COUNT-005`→ErpInvStockTake biz 根；ErpInvCostAdjust 5 审批 action——**执行裁定**：inv 登记表无状态机特性行，成本调整无独立登记行，候选锚 `INV-LEDGER-002`（成本口径）；执行会话判定语义相符则锚 `INV-LEDGER-002`，不符则按"无锚点口径"留空并登记裁定，不得错锚。`INV-TRACE-006`（跨实体追溯）**不锚**（processor 面）；`INV-AUDIT-007`、`INV-DASHBOARD-008` **不锚**。
- fin：`FIN-VOUCHER-001`→ErpFinVoucher biz 根；`FIN-POSTING-002`（processor 编排）**不锚**；`FIN-RECON-003`→ErpFinReconciliation biz 根（**审校修正 2026-12-20**：初稿曾并列 ErpFinBankReconciliation，实测 `ar-ap-reconciliation.md` 核销对象权威载体仅为 `ErpFinReconciliation`；`ErpFinBankReconciliation` 是银行余额调节表，属未登记的另一特性，错锚会令 WI-F4 覆盖率虚高）；`FIN-BADDEBT-004`→ErpFinBadDebt biz 根；`FIN-CLOSE-005`→ErpFinAccountingPeriod biz 根；`FIN-COST-006`→ErpFinGlBalance biz 根（执行会话按 model/ 实体清单复核 owner 实体，语义不符则按无锚点口径裁定）；`FIN-TREASURY-007`→ErpFinNotesReceivable biz 根（**审校修正 2026-12-20**：登记行 title 为"应收票据状态机"、owner-doc `state-machine.md`，owner 实体是 `ErpFinNotesReceivable` 而非初稿的 ErpFinFundAccount——资金账户非该特性载体）；`FIN-DASHBOARD-008` **不锚**；ErpFinExpenseClaim / ErpFinEmployeeAdvance 5 审批 action 各锚其 owner 实体特性——**执行裁定**：二者在 fin 登记表无对应行（报销/备用金特性未登记）→ 按 referential 完整性规则**不得**为它们虚构新 id，action 保持无标注并记录为"实现存在、登记缺失"的 WI-F4 反向缺口（孤儿实现），这一裁定写入规范"无锚点口径"节。
- [x] Add: 按上述映射在**手维护** xbiz 落 `xmlns:feat="feat"` 声明与 `feat:featId` 属性；只改手维护层，`_Xxx.xbiz` 零触碰。
- [x] Proof: `node tools/check-feat-annotations.mjs` exit 0（5 类校验全过，每模块至少 1 个锚点落地）；`node tools/check-feat-annotations.mjs --module=sal` exit 0。
- [x] Proof: `node tools/check-feature-registry.mjs` exit 0（登记表未被本 Phase 扰动）。

Exit Criteria:

- [x] 映射表"锚"行全部落地、"不锚"行逐行有裁定记录（在映射表所在节追加执行裁定注记），无虚构 id、无孤儿标注。
- [x] 登记表与 roadmap 均未被 Phase 2 触碰（`git status` 证明变更面 = 手维护 xbiz + Phase 1 交付物）。
- [x] No owner-doc update required（映射裁定注记保留在本计划内，规范文档 Phase 1 已覆盖语法层）；`docs/logs/` 随 Phase 4 合并记录。

## Phase 3 — codegen 无损验证 + 构建门禁

Targets: 无新文件（验证面）
Skill: none

- [x] Proof: `curl -s http://127.0.0.1:8188/v1/health` 在位后 `~/nop-ib/bin/ib-run check --paths <Phase 2 全部变更 xbiz + tools/check-feat-annotations.mjs> --json` exit=0（`fallback.reason` 非 null 时在 Verification 备注回退事实）；服务不可用则降级 `mvn clean install -DskipTests` exit 0 并备注。
- [x] Proof: **codegen 无损**——构建通过后 `git status --porcelain` 显示变更面仍恰为计划 Targets 清单（所有 `_Xxx.xbiz` / `_Xxx.xmeta` / Java 生成物零漂移 = 标注未扰动 codegen，且生成层覆盖不会吞掉标注）；同时抽查 1 个标注实体（如 ErpSalOrder）`_ErpSalOrder.xbiz` 与标注前逐字节一致。
- [x] Proof: `xmllint --noout <每个变更 xbiz>` exit 0（well-formed 双保险，命令出自 project-context 验证表）。
- [x] Proof: `node tools/check-feat-annotations.mjs --self-test` 与 `node tools/check-feature-registry.mjs --self-test` 均 exit 0（终态回归）。
- [x] Fix（条件项，未触发：构建绿 + 生成层零漂移 + 标注构建后完整，缺陷条件均未出现）: 若构建或无损检查暴露标注方案缺陷（如 ext-prop 在 x:extends 合并后被丢弃、构建校验拒绝），修正方案 = 回到 Phase 1 Decision 修订规范与映射，重跑本 Phase 全部 Proof；修订须在本节追加裁定记录，不得静默改规范。

Exit Criteria:

- [x] nop-ib（或降级 mvn）构建绿；生成层零漂移证明在案；标注在构建后仍完整存在于手维护层。
- [x] No owner-doc update required；`docs/logs/` 随 Phase 4 合并记录。

## Phase 4 — 收口（roadmap tick / 日志 / 交付）

Targets: `docs/roadmaps/feature-traceability-model-governance-roadmap.md`（WI-F2 tick）、`docs/logs/2026/12-20.md`、`docs/plans/2026-12-20-2-wi-f2-implementation-markers.md`
Skill: none（收口提交会话加载 Skill: git）

- [x] Add: `docs/logs/2026/12-20.md` 追加聚合条目（决策：锚点层级裁定 + 名字空间形式 + 无锚点特性口径；验证状态：三命令绿）。
- [x] Add: 全部 Phase/Exit 勾选后，tick roadmap WI-F2 的 3 个 checkbox（roadmap 唯一写入点）。**时序硬规则**：tick 必须先于第一次 `--snapshot` 落盘且其后零改动——`work-item: M1-WI-F2` 不匹配 `tools/commit-plan.mjs` 豁免正则 `/^M\d+-(WI\d+)$/`（`WI\d+` 不含连字符段），roadmap tick 无摘要豁免。
- [x] Follow-up: 收口会话经 `tools/commit-plan.mjs` 一次性提交交付面（本计划 + 指南 + 校验器 + package.json hunk + 试点 xbiz + roadmap tick + daily log），paths 由各 Phase Targets 枚举。

Exit Criteria:

- [x] `node tools/plan-status.mjs --check docs/plans/2026-12-20-2-wi-f2-implementation-markers.md` 除 closure-gated 项外全绿（收口审计 receipt 落 Closure 后转 0）。
- [x] roadmap WI-F2 全部 3 个 checkbox 勾选；`docs/logs/2026/12-20.md` 含决策与验证状态条目。

## 映射表执行裁定（Phase 2 附录，执行会话在此追加注记）

执行裁定（2026-12-20，f2-executor）：

- ErpSalQuotation：biz 根锚 `SAL-QUOTATION-001`；5 审批 action 复锚 `SAL-STATE-006`（按审校修正）。
- ErpSalOrder / ErpSalDelivery / ErpSalInvoice / ErpSalReturn：biz 根锚各自 owner 特性；5 审批 action 各锚 `<owner>,SAL-STATE-006` csv。
- ErpSalReceipt / ErpSalContract：审批 action 复锚 `SAL-STATE-006`；biz 根不留标注——二者本体特性（收款/合同）未在 sal 登记表登记，按 referential 完整性不虚构 id（WI-F4 反向缺口）。
- ErpSalPriceList / ErpSalPricingRule：biz 根各锚 `SAL-PRICE-009`。
- 不锚行落地确认：SAL-USECASE-007（纯文档）、SAL-DASHBOARD-008（Java/web 面）、SAL-WIZARD-010（跨域 CPQ）零锚点。
- ErpInvStockMove/Ledger/Balance/TransferOrder/StockTake：biz 根各锚 INV-MOVE-001/002/003/004/005。
- **ErpInvCostAdjust 留空裁定**：候选锚 `INV-LEDGER-002`（库存流水，acceptance"所有库存变动均可追溯至流水记录"）——实测 `ErpInvCostAdjustProcessor` 族源码零 `StockLedger` 引用，成本调整为价值口径非库存数量变动，语义不符，按无锚点口径留空并登记 WI-F4 缺口（inv 登记表亦无状态机特性行可 csv 复锚）。
- ErpFinVoucher/Reconciliation/BadDebt/AccountingPeriod/NotesReceivable：biz 根各锚 FIN-VOUCHER-001/RECON-003/BADDEBT-004/CLOSE-005/TREASURY-007。
- **FIN-COST-006 → ErpFinGlBalance 落点复核**：GlBalance displayName"总账余额"（账套/期间粒度 GL 余额），承载成本结转后的存货估值/科目余额结果面，为 FIN-COST-006 在 xbiz 层唯一可锚实体——锚定，无虚锚。
- ErpFinExpenseClaim / ErpFinEmployeeAdvance：5 审批 action 保持零标注——fin 登记表无报销/备用金特性行，按 referential 完整性不虚构 id，登记为"实现存在、登记缺失"的 WI-F4 反向缺口（规范 §6 已成文）。
- FIN-POSTING-002 / FIN-DASHBOARD-008 / INV-TRACE-006 / INV-AUDIT-007 / INV-DASHBOARD-008：不锚（processor / 文档 / 看板口径）。

## Execution

- Executor: f2-executor

## Draft Review Record

- dispatch review #review-20261220-2026-12-20-2-wi-f2-implementation-markers-1-b7e4a902 to f2-reviewer
- 2026-12-20：iteration 1，共识 approved #review-20261220-2026-12-20-2-wi-f2-implementation-markers-1-b7e4a902
  Reviewed: 2026-12-20 by f2-reviewer（独立审校）：xbiz 手维护/生成双层结构与 `x:extends`、`xbiz.xdef` 根 `xdef:check-ns="graphql,task,bo"` + docs-for-ai 规则 0（名字空间 ext-prop 不参与校验，裸属性形式不安全）、nop-ib 健康（`/v1/health` 200）与 project-context 命令形、映射表全部 featId 与 `docs/requirements/features/{sal,inv,fin}.features.yaml` 逐一对得上（零虚构 ID）、WI-F1 commit 6018d382 在案——全部核证成立；两处实质修正（FIN-RECON-003 去 ErpFinBankReconciliation、FIN-TREASURY-007 改锚 ErpFinNotesReceivable）与一处一致性补齐（ErpSalQuotation 审批 action 补复锚 SAL-STATE-006）已直接落盘本计划。
  2026-12-20: verify-key amendment nop-ib-check→codegen-lossless concurred by f2-reviewer (pre-existing upstream TestMaskAuditRecorder failure outside Targets; mvn degraded proof + zero-drift accepted). 独立复核：`TestMaskAuditRecorder.java:82` 调 `ctx.setTraceId`，nop-entropy `nop-core` 已无 `setTraceId`（API 漂移属实），`app-erp-common*` 工作树零变更（既有失败非执行面引入）；保留 `- fail nop-ib-check exit=1` 诚实记录 + 降级 mvn 证明（生成层零漂移 + `_ErpSalOrder.xbiz` 逐字节一致 + xmllint 20/20）满足本计划"codegen 无损"的真实验证目标。

## Verification

- pass annotation-check run-20261220-wif2-annot exit=0 payload=04e11d738e7ca7a85da2564e3a733a7ca05e3ac5ac0437c12fbeb0f1240fb3d4
- fail nop-ib-check run-20261220-wif2-ib exit=1
- pass codegen-lossless run-20261220-wif2-mvn exit=0 payload=04e11d738e7ca7a85da2564e3a733a7ca05e3ac5ac0437c12fbeb0f1240fb3d4
- pass plan-status node-tools-plan-status-check exit=0 payload=04e11d738e7ca7a85da2564e3a733a7ca05e3ac5ac0437c12fbeb0f1240fb3d4
- payload 04e11d738e7ca7a85da2564e3a733a7ca05e3ac5ac0437c12fbeb0f1240fb3d4 base=41786004883373bf8affa2fe91c8de0d110aa25e paths=["docs/age-guides/README.md", "docs/architecture/feature-annotation.md", "docs/logs/2026/12-20.md", "docs/plans/2026-12-20-2-wi-f2-implementation-markers.md", "docs/roadmaps/feature-traceability-model-governance-roadmap.md", "module-finance/erp-fin-service/src/main/resources/_vfs/erp/fin/model/ErpFinAccountingPeriod/ErpFinAccountingPeriod.xbiz", "module-finance/erp-fin-service/src/main/resources/_vfs/erp/fin/model/ErpFinBadDebt/ErpFinBadDebt.xbiz", "module-finance/erp-fin-service/src/main/resources/_vfs/erp/fin/model/ErpFinGlBalance/ErpFinGlBalance.xbiz", "module-finance/erp-fin-service/src/main/resources/_vfs/erp/fin/model/ErpFinNotesReceivable/ErpFinNotesReceivable.xbiz", "module-finance/erp-fin-service/src/main/resources/_vfs/erp/fin/model/ErpFinReconciliation/ErpFinReconciliation.xbiz", "module-finance/erp-fin-service/src/main/resources/_vfs/erp/fin/model/ErpFinVoucher/ErpFinVoucher.xbiz", "module-inventory/erp-inv-service/src/main/resources/_vfs/erp/inv/model/ErpInvStockBalance/ErpInvStockBalance.xbiz", "module-inventory/erp-inv-service/src/main/resources/_vfs/erp/inv/model/ErpInvStockLedger/ErpInvStockLedger.xbiz", "module-inventory/erp-inv-service/src/main/resources/_vfs/erp/inv/model/ErpInvStockMove/ErpInvStockMove.xbiz", "module-inventory/erp-inv-service/src/main/resources/_vfs/erp/inv/model/ErpInvStockTake/ErpInvStockTake.xbiz", "module-inventory/erp-inv-service/src/main/resources/_vfs/erp/inv/model/ErpInvTransferOrder/ErpInvTransferOrder.xbiz", "module-sales/erp-sal-service/src/main/resources/_vfs/erp/sal/model/ErpSalContract/ErpSalContract.xbiz", "module-sales/erp-sal-service/src/main/resources/_vfs/erp/sal/model/ErpSalDelivery/ErpSalDelivery.xbiz", "module-sales/erp-sal-service/src/main/resources/_vfs/erp/sal/model/ErpSalInvoice/ErpSalInvoice.xbiz", "module-sales/erp-sal-service/src/main/resources/_vfs/erp/sal/model/ErpSalOrder/ErpSalOrder.xbiz", "module-sales/erp-sal-service/src/main/resources/_vfs/erp/sal/model/ErpSalPriceList/ErpSalPriceList.xbiz", "module-sales/erp-sal-service/src/main/resources/_vfs/erp/sal/model/ErpSalPricingRule/ErpSalPricingRule.xbiz", "module-sales/erp-sal-service/src/main/resources/_vfs/erp/sal/model/ErpSalQuotation/ErpSalQuotation.xbiz", "module-sales/erp-sal-service/src/main/resources/_vfs/erp/sal/model/ErpSalReceipt/ErpSalReceipt.xbiz", "module-sales/erp-sal-service/src/main/resources/_vfs/erp/sal/model/ErpSalReturn/ErpSalReturn.xbiz", "package.json", "tools/check-feat-annotations.mjs"]
  nop-ib 服务健康（`/v1/health` 200）；`check --paths`（20 变更 xbiz + tools/check-feat-annotations.mjs）编译与 codegen 委托绿（delegated exit=0），但 surefire 套件被**与本计划无关的既有失败**卡红：`app-erp-common-service` `TestMaskAuditRecorder` 5 errors（`NoSuchMethod IContext.setTraceId`，nop-entropy API 漂移；该模块不在本计划 Targets，未触碰）。`model refresh`（155 modules，exit 0）后复跑仍同因失败，非标注方案缺陷（Phase 3 Fix 条件不触发）。
  降级口径：`mvnw -pl :app-erp-{sales,inventory,finance}-service -am install -DskipTests` exit=0；构建后 `git status --porcelain` 生成层（`_Xxx.xbiz` / `_Xxx.xmeta` / Java 生成物）零漂移，`_ErpSalOrder.xbiz` 与 HEAD 逐字节一致（codegen 无损成立）；20 份变更 xbiz `xmllint --noout` exit=0。
- `node tools/check-feat-annotations.mjs` exit 0（73 标注）；`--module=sal|inv|fin` 各 exit 0；`--self-test` exit 0（7 类注入全抓出）；`npm run check:feat-annotations{,:self-test}` exit 0。
- `node tools/check-feature-registry.mjs` exit 0；`--self-test` exit 0（登记表未扰动，26 条 proposed 原样）。
- 收口会话注意：`nop-ib-check` 无 exit=0 pass 行系上述既有失败所致，非本计划交付面缺陷；common-service 修复后可补跑。
- 备注（2026-12-20 独立收口审计复核，f2-auditor）：全部证明审计者本人复跑——`node tools/check-feat-annotations.mjs` exit=0（73 标注，53 个标注行 csv 展开后的 ID 总数）、`--self-test` exit=0（7 类故障注入全抓出）、`npm run check:feat-annotations` / `:self-test` exit=0；`node tools/check-feature-registry.mjs` exit=0（19 表）、`--self-test` exit=0；20 份变更 `ErpXxx.xbiz` 逐一 `xmllint --noout` exit=0；`node tools/plan-status.mjs --check` exit=0（receipt integrity PASS，余 delivery-ready 项 commit-gated）。活体抽样复核：5 份样本（ErpSalQuotation / ErpSalOrder / ErpInvStockMove / ErpFinNotesReceivable / ErpFinReconciliation）`xmlns:feat="feat"` 全部在位；全部 featId 逐一对得上 `docs/requirements/features/{sal,inv,fin}.features.yaml`（零虚构、零孤儿）；csv 多值正确（ErpSalOrder/Delivery/Invoice/Return 各 5 审批 action 锚 `<owner>,SAL-STATE-006`，ErpSalQuotation/Receipt/Contract 审批 action 复锚 `SAL-STATE-006`）；20 份变更 xbiz 全为手维护层、`_ErpXxx.xbiz` 零触碰（git diff 核证）；全仓 `*.xbiz` 无裸 `featId=` 属性；审校修正落点核证——FIN-TREASURY-007 仅在 ErpFinNotesReceivable、FIN-RECON-003 仅在 ErpFinReconciliation、SAL-STATE-006 含 ErpSalQuotation 5 审批 action。20 份变更 xbiz 逐文件：module-sales 9（ErpSalQuotation/Order/Delivery/Invoice/Return/Receipt/Contract/PriceList/PricingRule）、module-inventory 5（ErpInvStockMove/StockLedger/StockBalance/TransferOrder/StockTake）、module-finance 6（ErpFinVoucher/Reconciliation/BadDebt/AccountingPeriod/GlBalance/NotesReceivable）。变更面分离核证：`git status` 中 state-machines/*（72 文件）、tools/{check-state-machine-proofs,extract-state-machines,check-proof-kernel-sync}.mjs、tools/state-machine-methods.whitelist、tools/vendor/proof-kernel/、docs/context/project-context.md 属并行 WI4 工作面，与本计划 Targets 零重叠；唯一共享表面 root `package.json` 含并行工作新增的 `check:proof-kernel-sync` 一行（非本计划 hunk），收口提交时需按行分离。

## Closure

- dispatch audit #audit-f2-closure-1-c41d9e07 to f2-auditor
- accepted #audit-f2-closure-1-c41d9e07: payload=04e11d738e7ca7a85da2564e3a733a7ca05e3ac5ac0437c12fbeb0f1240fb3d4 独立闭包审计通过（PASS）——WI-F2 全 3 checkbox 以 live 工件核证成立（标注规范 `docs/architecture/feature-annotation.md` 在位并入 guides README 索引、校验器 5 类校验 + --self-test 7 类注入全抓出、sal/inv/fin 手维护 xbiz 73 标注全部 referential 有效、`_` 生成层零触碰、20 份 xmllint 绿、审校三处修正落点逐证、frontmatter verify=[annotation-check, codegen-lossless, plan-status] 与审校 concurrence + 诚实 `fail nop-ib-check` 记录在案、roadmap tick / daily log / package.json 双入口齐备）；并行 WI4 工作面零越面，共享表面 package.json 已标注需按行分离。残余 commit-gated 项：plan-status delivery-ready + payload 快照由收口提交会话处置。 date=2026-12-20 auditor=f2-auditor ownership=whole-files
- delivery-surface paths: docs/plans/2026-12-20-2-wi-f2-implementation-markers.md, docs/architecture/feature-annotation.md, docs/age-guides/README.md, tools/check-feat-annotations.mjs, package.json（仅 check:feat-annotations 两行 hunk，需与并行 check:proof-kernel-sync 行分离）, docs/roadmaps/feature-traceability-model-governance-roadmap.md（仅 WI-F2 3 checkbox hunk）, docs/logs/2026/12-20.md（WI-F2 条目）, 20 份手维护 xbiz（module-{sales,inventory,finance}/erp-{sal,inv,fin}-service/src/main/resources/_vfs/erp/{sal,inv,fin}/model/ErpXxx/ErpXxx.xbiz，逐文件清单见 Verification 复核备注）

## Deferred But Adjudicated

### Java 面 featId 锚点（processor/BizModel 注解）

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: roadmap WI-F2 文本限定 xbiz 标注；processor 实现特性（FIN-POSTING-002、INV-TRACE-006 等）的缺口已由规范"无锚点口径"显式登记，WI-F4 对账会把它们如实列为缺口而非漏报。
- Successor Required: `yes`——重开事件：WI-F4 三向对账产出缺口清单后，若业务排期要求 processor 级追溯粒度，开后续计划扩展规范至 Java 注解锚点（`@BizQuery/@BizMutation` 或类级 ext 注解），并同步修订 `docs/architecture/feature-annotation.md`。
