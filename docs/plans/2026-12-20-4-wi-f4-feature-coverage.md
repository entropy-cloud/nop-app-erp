---
status: active
mission: feature-traceability-model-governance
work-item: M1-WI-F4
verify: [feature-coverage-run, feature-coverage-check, feature-coverage-self-test, traceability-regression, plan-status]
---

# 2026-12-20-4 WI-F4 覆盖统计工具（三向对账 / 缺口清单 / feature-coverage.json）

> Last Reviewed: 2026-12-20
> Source: `docs/roadmaps/feature-traceability-model-governance-roadmap.md` §1 WI-F4（3 个 checkbox）
> Related: `docs/plans/2026-12-20-1-wi-f1-feature-registry.md`（WI-F1 已交付 commit 6018d382：19 登记表 + 前缀表 + `check-feature-registry.mjs`）；`docs/plans/2026-12-20-2-wi-f2-implementation-markers.md`（WI-F2 已交付 commit ac1c78439：xbiz featId 标注 + `check-feat-annotations.mjs` + `docs/architecture/feature-annotation.md`）；`docs/plans/2026-12-20-3-wi-f3-test-annotation-index.md`（WI-F3 已交付 commit 1ae01cf8d：`gen-test-index.mjs` + `docs/testing/test-index.json` + `docs/architecture/test-annotation.md`——本计划"测试侧"输入）

## Current Baseline

- WI-F1/F2/F3 已交付（commit 6018d382 / ac1c78439 / 1ae01cf8d）。三向对账的三侧输入现状（实测 2026-12-20 f4-author 复核）：
  - **登记表侧**：`docs/requirements/features/*.features.yaml` 19 份（20 前缀减 `common` 无表）；试点 sal/inv/fin 合计 26 行，**全部 `status: proposed`**（sal 10 / inv 8 / fin 8，逐 id 清单见下方"预期对账集"）；其余 16 表为 stub（0 行）。
  - **实现侧**：手维护 xbiz `feat:featId` 扫描（`module-{sales,inventory,finance}/erp-{sal,inv,fin}-service/src/main/resources/_vfs/erp/{sal,inv,fin}/model/*/*.xbiz`，扫描面 75 个非 `_` 前缀文件，其中 20 文件带标注）得 **18 个 distinct id**（sal 7 / inv 5 / fin 6）；`target/classes/` 镜像不扫描（对齐 `check-feat-annotations.mjs` 扫描口径）。18 个 id **全部**存在于登记表（实现侧孤儿 = ∅）。
  - **测试侧**：`docs/testing/test-index.json`（WI-F3 生成物）`fluxSpecs=45`（TC-FIN 24 / TC-INV 12 / TC-SAL 9），承载 20 个 distinct feat id；`unitTests=0`（全仓 Java 测试零 `_TC_` 标记，WI-F3 裁定的合法未登记状态）。20 个测试 id **全部**存在于登记表（测试侧孤儿 = ∅）。
- **预期对账集（确定性验收证据，执行结果必须逐条命中）**——26 pilot 行四分：
  - **全证据（实现∩测试）15**：SAL-QUOTATION-001, SAL-ORDER-002, SAL-SHIPMENT-003, SAL-INVOICE-004, SAL-RETURN-005, SAL-STATE-006, INV-MOVE-001, INV-LEDGER-002, INV-BALANCE-003, INV-COUNT-005, FIN-VOUCHER-001, FIN-RECON-003, FIN-BADDEBT-004, FIN-CLOSE-005, FIN-TREASURY-007。
  - **仅实现（缺测试）3**：SAL-PRICE-009, INV-TRANSFER-004, FIN-COST-006。
  - **仅测试（无 xbiz 锚点，`feature-annotation.md` §6 合法：dashboard/processor 编排类）5**：SAL-DASHBOARD-008, INV-DASHBOARD-008, INV-TRACE-006, FIN-POSTING-002, FIN-DASHBOARD-008。
  - **双缺（缺口清单）3**：SAL-USECASE-007, SAL-WIZARD-010, INV-AUDIT-007。
  - 孤儿 ID：实现侧 ∅、测试侧 ∅（双侧引用 id 均已登记）。
- **反向缺口盲区（已裁定）**：ErpFinExpenseClaim / ErpFinEmployeeAdvance 的审批 action 无登记行、也无 featId 标注——**无引用即无孤儿**，三向对账机制上不可见；同理 WI-F3"未标注裁定"的 fin budget/credit-facility 等 spec 与 inv-landed-cost、sal-date-range-validation。它们进入对账的唯一通道是先登记（WI-F1 append-only）。此盲区随缺口清单一并移交业务排期，不虚构 id（`feature-annotation.md` §6 明文）。
- 交付机制限制（WI-F2/F3 实证）：`tools/commit-plan.mjs` roadmap-tick 豁免正则 `/^M\d+-(WI\d+)$/` 不匹配 `M1-WI-F4`——roadmap WI-F4 的 tick 无摘要豁免，必须先于第一次 `--snapshot` 落盘且其后零改动。
- root `package.json` 为共享表面：本计划只追加自己脚本行所在 hunk，与他计划按行分离（WI-F2/F3 已实证该纪律）。

## Goals

- **`tools/check-feature-coverage.mjs` 三向对账**（roadmap WI-F4 checkbox 1）：
  - 缺口清单：已登记特性无实现标注且无测试标注（含"仅缺实现 / 仅缺测试"的中间态分级）；
  - 孤儿 ID：实现/测试引用了登记表不存在的特性 id（含格式校验兜底）；
  - 覆盖率矩阵：模块 × 特性 × 测试数，生成 `docs/testing/feature-coverage.json`（生成物，确定性输出 + DO NOT EDIT 头，禁止手编辑）。
- **接线 `check:feature-coverage` + `--self-test`**（checkbox 2）：故障注入覆盖孤儿 ID / 缺测试 / ID 格式错三类（扩展为 9 类，见 Phase 2）。
- **验收报告**（checkbox 3）：试点 3 模块全量对账报告产出，缺口清单（本计划预期 3 行 + 盲区清单）移交业务排期（落 plan 附录 + 生成 JSON 的 gap 区）。
- 覆盖 roadmap WI-F4 全部 3 个 checkbox。

## Non-Goals

- **不补覆盖**：缺口特性不落地实现/测试/标注；缺口清单是产出物，排期归业务（roadmap 明文"交给业务排期"）。单元测试 TC 存量覆盖同样不碰（WI-F3 Deferred 在案）。
- **不登记新特性行**：expense-claim / employee-advance 等反向缺口不虚构 id、不回写登记表（append-only，登记是人工动作）。
- **不复刻前序校验**：登记表 schema/owner-doc 校验（`check-feature-registry.mjs`）、xbiz 标注语法/生成层锚点校验（`check-feat-annotations.mjs`）、TC 格式校验（`gen-test-index.mjs`）均不重复实现；本工具只在三向集合运算层复用其结论（输入面格式违规按不可解析输入报错）。
- 不改 `docs/requirements/features/*.features.yaml`、xbiz 标注、flux spec 头、`test-index.json`（前序交付面原样）。
- 不做非 pilot 模块的覆盖推进（16 stub 表 = 零行零缺口，工具天然兼容，扩面随 roadmap M2）。

## Task Route

- Type: `implementation-only change`（一个 Node 对账脚本 + 一篇规范指南 + 生成物 JSON + package.json 脚本行；不改 Java、不改契约/页面行为、零运行时语义变化）
- Owner Docs: `docs/roadmaps/feature-traceability-model-governance-roadmap.md`（范围与 Decision）；`docs/requirements/features/README.md` + `docs/context/feature-module-prefixes.md`（登记表 schema 与前缀权威）；`docs/architecture/feature-annotation.md`（实现侧锚点语法与 §6 无锚点口径）；`docs/architecture/test-annotation.md`（测试侧标注与索引边界声明）；`docs/age-guides/doc-organization.md`（生成物放置）；`docs/context/project-context.md`（验证命令基线）
- Skill Selection Basis: 本仓 `.agents/skills/` 仅 nop-git / nop-grillme；起草无匹配技能，Skill: none（执行/收口涉及提交时加载 Skill: git）

## Infrastructure And Config Prereqs

- Node.js（既有 tools/*.mjs 运行时；新脚本仅用 node 内置模块，零新增依赖）。
- 无构建依赖：交付物（.mjs/.md/.json/package.json 脚本行）不参与 Maven 构建，无需 nop-ib；Proof 以 node 命令 + `git status` 为准。
- 回滚策略：新增文件三（`docs/architecture/feature-coverage.md`、`tools/check-feature-coverage.mjs`、`docs/testing/feature-coverage.json`）+ package.json 一处 hunk + 索引行回删；`git checkout --` / 删文件可还原，无数据迁移。

## Phase 1 — 对账语义裁定与规范成文（docs/architecture/feature-coverage.md）

Targets: `docs/architecture/feature-coverage.md`、`docs/age-guides/README.md`（索引行）、`docs/testing/index.md`（引用行）
Skill: none

- [x] Decision: **覆盖义务语义**——`status: proposed` 与 `accepted` 的登记行均要求"实现证据 + 测试证据"（proposed 是 M1 试点既定状态，WI-F1 裁定标注不回写 status，若 proposed 豁免则 26 行全免、工具空转，违背 roadmap 初衷）；`deprecated` 行豁免三向对账（append-only 保留，不产生缺口）。stub 登记表（0 行）= 零特性零缺口，不豁免扫描（未来扩面零工具改动）。备选案（仅 accepted 要求覆盖）被否：M1 全 proposed，等于豁免整个试点。残余风险：proposed 行被人工否决时应置 deprecated 走豁免通道，不得长期滞留 proposed（记入 guide 边界节）。
- [x] Decision: **三侧输入面**——(a) 登记表侧：直接解析全部 19 份 `*.features.yaml`（id/status 两字段）；(b) 实现侧：自扫手维护 xbiz `feat:featId` csv（扫描面与 `check-feat-annotations.mjs` 一致，仅 `src/main/resources`，排除 `_` 前缀生成文件与 `target/`）；(c) 测试侧：**消费 `docs/testing/test-index.json`**（unitTests[].tc + fluxSpecs[].tc/feat），不在本工具内重复扫描测试源——重复扫描即双写，漂移风险正是 roadmap §0 禁止项；新鲜度由既有 `npm run check:test-index` 门禁保证（verify 面引用）。`test-index.json` 缺失/不可解析 → 本工具报错非零退出（依赖生成物先行）。
- [x] Decision: **退出码语义**——结构性违规（孤儿 id、id 格式坏、输入不可解析）exit 1；覆盖缺口（缺实现/缺测试/双缺）**report-only exit 0**：缺口清单是移交业务排期的交付物而非 CI 门禁，若缺口致非零则试点永远红、工具不可接线。guide 中显式写明该口径。
- [x] Decision: **产出物形状**——`docs/testing/feature-coverage.json` 顶层 `{ "_generated": "<DO NOT EDIT + 再生成命令>", "modules": { <mod>: { "features": [ {id, status, impl: [锚点文件...], tests: [TC...], coverage: "full" | "impl-only" | "test-only" | "none" } ], "orphanImplIds": [], "orphanTestIds": [], "specCount": n } }, "gaps": [<coverage: none 的 id 清单>], "summary": { 行数/覆盖率统计 } }`；**确定性输出**（模块/id/TC 全排序、无时间戳）支撑 `--check` 精确 diff（对齐 WI-F3 生成物先例；`docs/testing/` 是既有生成物安家处，test-index.json 先例在案，不新建 `docs/generated/`、不另产生成 md——JSON 为机器 SSOT，人读缺口走工具 stdout + 本计划附录）。孤立引用与缺口同报告输出；孤儿属于违规（exit 1），缺口属于报告（exit 0）。
- [x] Decision: **反向缺口盲区口径成文**——工具只检测"已引用但未登记"的孤儿 id；"已实现/已测试但未登记"（expense-claim / employee-advance 审批 action、WI-F3 未标注 spec）机制上不可见，guide §边界 明文声明：进入对账的唯一通道是先登记（append-only），盲区清单随缺口交付一并移交业务排期，不虚构 id。
- [x] Add: `docs/architecture/feature-coverage.md` 按上述 Decision 成文：三侧输入面 + 覆盖义务语义（status 枚举处理）+ 退出码语义 + 产出物 schema（含示例 JSON 片段）+ 用法（`node tools/check-feature-coverage.mjs` / `--check` / `--self-test` 双入口）+ 盲区边界声明；`docs/age-guides/README.md` 与 `docs/testing/index.md` 加索引行。

Exit Criteria:

- [x] 六项 Decision 全部落文且互相一致（无悬空口径）；guide 正反例覆盖孤儿/缺口/中间态三种输出形态。
- [x] No owner-doc update beyond the new guide + 两处索引行（roadmap 即来源 owner doc，tick 在 Phase 4）；`docs/logs/` 随 Phase 4 合并记录。

## Phase 2 — 三向对账工具 + 接线 + 自检（tools/check-feature-coverage.mjs）

Targets: `tools/check-feature-coverage.mjs`、root `package.json`（scripts 两行）、`docs/testing/feature-coverage.json`（生成物）
Skill: none

- [x] Add: `tools/check-feature-coverage.mjs`（实现口径对齐前序三工具风格：脚本头注释成文输入面与集合运算规则、零新增依赖、受限手写解析）：
  - 登记表解析（19 表，id/status；schema 越界按不可解析输入报错）；实现侧 xbiz csv 提取（锚点文件相对路径随 id 记录）；测试侧读 `test-index.json`（unitTests tc + fluxSpecs tc/feat → id→TC 集合映射）；
  - 三向集合运算：per 模块 per 特性 → `coverage` 四级分类（full / impl-only / test-only / none）+ 孤儿集合（impl 引用、test 引用各一面，含 id 格式兜底校验）+ 模块 × 特性 × 测试数矩阵；
  - 模式：缺省 = 校验 + 生成/覆写 `docs/testing/feature-coverage.json` + stdout 人读报告（缺口清单在前）；`--check` = 重算 + 与磁盘 diff，不一致非零退出（手编辑检测）；`--self-test` 见下项。孤儿/格式/不可解析 exit 1；纯缺口 exit 0。
- [x] Add: `--self-test` 故障注入（内嵌 fixture，不落盘，范式对齐 `check-feature-registry.mjs` / `check-feat-annotations.mjs` / `gen-test-index.mjs`）：绿色 fixture 零误报 + 逐类注入必须精确抓出——(1) 实现侧孤儿 id（featId 引用未登记 id）、(2) 测试侧孤儿 feat id、(3) 实现 id 格式坏（小写/段数错）、(4) 测试 feat id 格式坏、(5) 登记特性双缺（none 级缺口入选 gaps）、(6) deprecated 行豁免（不产生缺口）、(7) `--check` 检出产出物手编辑 diff、(8) 矩阵计数断言（模块 spec 计数与 TC 映射一致）、(9) 测试侧输入面坏（`test-index.json` 缺失 / 不可解析 JSON → 报错非零退出，落 Phase 1 Decision 2 的输入面口径）。任一断言失败打印 `[self-test] FAIL` 并非零退出。
- [x] Add: root `package.json` scripts 注册 `check:feature-coverage :: node tools/check-feature-coverage.mjs`、`check:feature-coverage:self-test :: node tools/check-feature-coverage.mjs --self-test`（对齐既有双入口惯例；roadmap 明文两键，`--check` 经 node 直调验证，不占 npm 键）。
- [x] Proof: `node tools/check-feature-coverage.mjs` exit 0 且产出 `docs/testing/feature-coverage.json`；`node tools/check-feature-coverage.mjs --check` exit 0；`node tools/check-feature-coverage.mjs --self-test` exit 0；`npm run check:feature-coverage:self-test` exit 0（逐条记录进 Verification）。
- [x] Proof: 产出物与 Phase 1"预期对账集"逐条对账（15 full / 3 impl-only / 5 test-only / 3 none / 孤儿双侧 ∅），任何偏离即 stop-and-adjudicate（偏离说明落本 Phase 注记，不得静默放宽断言）。

Exit Criteria:

- [x] 工具三模式 + 9 类注入全抓出 + 绿色 fixture 零误报；确定性输出证明在案（连续两次生成逐字节一致）。
- [x] 试点对账结果与预期集 1:1（26 行四级分类零偏离）；产出物含 DO NOT EDIT 机器头。
- [x] No owner-doc update required（guide Phase 1 已成文）；`docs/logs/` 随 Phase 4 合并记录。

## Phase 3 — 验收：试点 3 模块全量对账报告 + 缺口移交面

Targets: `docs/testing/feature-coverage.json`（生成物终稿）、`docs/plans/2026-12-20-4-wi-f4-feature-coverage.md`（附录）
Skill: none

- [x] Proof: 试点全量报告产出且矩阵正确：SAL 10 行/9 spec、INV 8 行/12 spec、FIN 8 行/24 spec（45 flux spec 全对账）；`summary` 覆盖率统计与四级分类自洽。
- [x] Add: 缺口清单移交面落本计划附录（Appendix A）：双缺 3 行（SAL-USECASE-007 / SAL-WIZARD-010 / INV-AUDIT-007，含各 owner-doc 回链与建议处置）+ 盲区清单（expense-claim / employee-advance 审批 action、WI-F3 未标注 spec 群）——即 roadmap"缺口清单交给业务排期"的验收载体；生成 JSON `gaps` 区与附录一致。
- [x] Proof: 回归面零扰动——`node tools/check-feature-registry.mjs`、`node tools/check-feat-annotations.mjs`、`npm run check:test-index` 均 exit 0（WI-F1/F2/F3 交付面原样）；`git status` 证明零触碰登记表/xbiz/flux spec。

Exit Criteria:

- [x] 三模块全量对账报告产出、矩阵与预期集零偏离、缺口清单移交面成文。
- [x] WI-F1/F2/F3 交付面零扰动证明在案；`docs/logs/` 随 Phase 4 合并记录。

## Phase 4 — 收口（roadmap tick / 日志 / 交付）

Targets: `docs/roadmaps/feature-traceability-model-governance-roadmap.md`（WI-F4 tick）、`docs/logs/2026/12-20.md`、`docs/plans/2026-12-20-4-wi-f4-feature-coverage.md`
Skill: none（收口提交会话加载 Skill: git）

- [x] Add: `docs/logs/2026/12-20.md` 追加聚合条目（决策：覆盖义务语义 + 测试侧消费生成索引 + 退出码语义 + 盲区口径；验证状态：verify 五键绿）。
- [x] Add: 全部 Phase/Exit 勾选后，tick roadmap WI-F4 的 3 个 checkbox（roadmap 唯一写入点）。**时序硬规则**：tick 必须先于第一次 `--snapshot` 落盘且其后零改动——`work-item: M1-WI-F4` 不匹配 `tools/commit-plan.mjs` 豁免正则 `/^M\d+-(WI\d+)$/`（WI-F2/F3 已实证）。
- [x] Follow-up: 收口会话经 `tools/commit-plan.mjs` 一次性提交交付面（本计划 + guide + 工具 + package.json hunk + feature-coverage.json + 两处索引行 + roadmap tick + daily log），paths 由各 Phase Targets 枚举；共享表面 package.json 仅含本计划两行 hunk。

Exit Criteria:

- [x] `node tools/plan-status.mjs --check docs/plans/2026-12-20-4-wi-f4-feature-coverage.md` 除 closure-gated 项外全绿（收口审计 receipt 落 Closure 后转 0）。
- [x] roadmap WI-F4 全部 3 个 checkbox 勾选；`docs/logs/2026/12-20.md` 含决策与验证状态条目。

## Execution

- Executor: f4-executor
- 执行注记（2026-12-20 f4-executor）：对账结果与 Phase 1 预期集 1:1 零偏离（full 15 / impl-only {SAL-PRICE-009, INV-TRANSFER-004, FIN-COST-006} / test-only {SAL-DASHBOARD-008, INV-DASHBOARD-008, FIN-DASHBOARD-008, INV-TRACE-006, FIN-POSTING-002} / none {SAL-USECASE-007, SAL-WIZARD-010, INV-AUDIT-007} / 孤儿双侧 ∅ / 矩阵 fin 24 / inv 12 / sal 9）——stop-and-adjudicate 未触发。执行期口径裁定两条（非偏离）：(1) specCount 按 **spec 计**（TC-<MOD> 前缀归属，一 spec 标多 feat 仍计 1）而非按 TC×feat 映射边计——对齐本计划 Phase 3 验收口径"SAL 10 行/9 spec、INV 8 行/12 spec、FIN 8 行/24 spec（45 flux spec 全对账）"；(2) 登记表解析**不 import** `check-feature-registry.mjs`（该脚本 import 即执行 scan()、无 invokedDirectly 守卫，复用会劫持输出与退出码），改为工具内 id/status 受限解析（schema 越界抛错），全量 schema 校验仍归 WI-F1 门禁。roadmap WI-F4 tick 已先于任何 `--snapshot` 落盘。

## Draft Review Record

- dispatch review #review-f4-draft-1-9b4e2c71 to f4-reviewer
- 2026-12-20：iteration 1，共识 approved #review-f4-draft-1-9b4e2c71
  - （receipt 附注：对照实时仓库独立复核，勘误已并入计划文本，结论 APPROVED，status draft→active）
- Reviewed: 2026-12-20 by f4-reviewer（独立计划审计，对照实时仓库逐项重算确定性验收证据：登记表 pilot 26 行全部 `status: proposed`（sal 10 / inv 8 / fin 8，逐 id 与"预期对账集"一致）✔；实现侧独立 grep `feat:featId` 提取 18 distinct id（sal 7 / inv 5 / fin 6）且全部在登记表（孤儿 ∅）✔；测试侧独立解析 `test-index.json`：fluxSpecs=45（FIN 24 / INV 12 / SAL 9）、unitTests=0、20 distinct feat id 全部在登记表（孤儿 ∅）✔；三向集合运算独立推导与预期集 1:1——full 15 / impl-only {SAL-PRICE-009, INV-TRANSFER-004, FIN-COST-006} / test-only {SAL-DASHBOARD-008, INV-DASHBOARD-008, INV-TRACE-006, FIN-POSTING-002, FIN-DASHBOARD-008} / none {SAL-USECASE-007, SAL-WIZARD-010, INV-AUDIT-007} ✔；回归面 `check-feature-registry.mjs` / `check-feat-annotations.mjs`（73 标注）/ `npm run check:test-index` 均 exit=0 ✔。勘误（机械/substantive）：实现侧 xbiz 计数口径更正为"扫描面 75 个非 `_` 文件、其中 20 文件带标注"（原文"20 文件"混用扫描面与标注面）；`--self-test` 由 8 类扩为 9 类——补"test-index.json 缺失/不可解析"输入面注入，使 Phase 1 Decision 2 的输入报错口径有自检承载（其余输入面如登记表 schema 越界已由既有校验器/解析层覆盖，不重复）。口径确认：缺口 report-only exit 0 与 roadmap"缺口清单交给业务排期"验收语义一致（缺口是交付物非门禁），结构性违规 exit 1；`check:feature-coverage{,:self-test}` 两键在 package.json 均未占用 ✔；消费 `test-index.json` 而非重扫测试源与 WI-F3 格式-only 边界及"标注即登记"一致，新鲜度经既有 `check:test-index` 门禁（Phase 3 回归 Proof 在案，key 实测存在且绿）✔；生成物落 `docs/testing/feature-coverage.json` + DO NOT EDIT 头对齐 test-index.json 先例、不另产生成 md ✔；交付机制（verify keys 均为可执行 node 命令、roadmap tick 先于 snapshot 时序硬规则、4 个 Phase 节、checkbox 列 0 语法）✔；`plan-status.mjs --check` receipt integrity PASS ✔。结论：APPROVED。

## Verification

- pass feature-coverage-run f4-exec-20261220-1 exit=0 payload=423b85831a1eed3b347f80001e37ef6d6f18f6cf6bb5ae1fc0a95e99f1ad5d97
  - `node tools/check-feature-coverage.mjs`（= `npm run check:feature-coverage`）：产出 `docs/testing/feature-coverage.json` + stdout 人读报告；summary features=26 coverage full=15/impl-only=3/test-only=5/none=3 orphanImpl=0 orphanTest=0 fluxSpecs=45 unitTests=0；确定性证明：连续两次生成逐字节一致（cmp 零差异）
- pass feature-coverage-check f4-exec-20261220-1 exit=0 payload=423b85831a1eed3b347f80001e37ef6d6f18f6cf6bb5ae1fc0a95e99f1ad5d97
  - `node tools/check-feature-coverage.mjs --check`：与磁盘逐字节一致 exit 0；手编辑活体证明：临时改 `SAL-QUOTATION-001`→`SAL-QUOTATION-002` 后 exit 1（DRIFT 行 257 列差异），再生还原后 exit 0；输入面实测：`test-index.json` 缺失 / 坏 JSON 各 exit 1 报错（Phase 1 Decision 2/3 口径）
- pass feature-coverage-self-test f4-exec-20261220-1 exit=0 payload=423b85831a1eed3b347f80001e37ef6d6f18f6cf6bb5ae1fc0a95e99f1ad5d97
  - `node tools/check-feature-coverage.mjs --self-test`（= `npm run check:feature-coverage:self-test`）：绿色 fixture 零误报（deprecated 豁免在案）+ 9 类注入全抓出
- pass traceability-regression f4-exec-20261220-1 exit=0 payload=423b85831a1eed3b347f80001e37ef6d6f18f6cf6bb5ae1fc0a95e99f1ad5d97
  - `node tools/check-feature-registry.mjs`（19 表）+ `node tools/check-feat-annotations.mjs` + `npm run check:test-index` 均 exit 0——WI-F1/F2/F3 交付面零扰动；`git status` 零触碰登记表/xbiz/flux spec
- pass plan-status f4-exec-20261220-1 exit=0
- pass plan-status node-tools-plan-status-check exit=0 payload=423b85831a1eed3b347f80001e37ef6d6f18f6cf6bb5ae1fc0a95e99f1ad5d97
- payload 423b85831a1eed3b347f80001e37ef6d6f18f6cf6bb5ae1fc0a95e99f1ad5d97 base=1ae01cf8d34753f01c8cc40a3512815a59e403d9 paths=["docs/age-guides/README.md", "docs/architecture/feature-coverage.md", "docs/logs/2026/12-20.md", "docs/plans/2026-12-20-4-wi-f4-feature-coverage.md", "docs/roadmaps/feature-traceability-model-governance-roadmap.md", "docs/testing/feature-coverage.json", "docs/testing/index.md", "package.json", "tools/check-feature-coverage.mjs"]
  - `node tools/plan-status.mjs --check docs/plans/2026-12-20-4-wi-f4-feature-coverage.md`（receipt integrity PASS；commit-gated Follow-up 与 Closure 留待收口）

- closure-audit-rerun（2026-12-20 f4-auditor，独立收口审计，独立于 f4-executor，实时重跑全绿）：`node tools/check-feature-coverage.mjs` exit=0（summary full=15/impl-only=3/test-only=5/none=3 orphanImpl=0 orphanTest=0 fluxSpecs=45 unitTests=0，矩阵 fin 24/inv 12/sal 9，与预期集逐条命中）；`--check` exit=0；`--self-test` exit=0；`npm run check:feature-coverage{,:self-test}` exit=0；回归 `check-feature-registry.mjs`（19 表）/`check-feat-annotations.mjs`（73 标注）/`npm run check:test-index`（45 specs）均 exit=0；`plan-status.mjs --check` exit=0 receipt integrity PASS；确定性独立证明——连续两次生成 cmp 逐字节一致，删除生成物后再生 git diff 零差异；`docs/testing/feature-coverage.json` 独立解析与 Phase 1 预期集 1:1（impl-only/test-only/none 三个集合逐 id 核对命中，孤儿双侧 ∅，DO NOT EDIT 头在案）；工具退出码契约（结构=1/缺口=0/操作=2）逐行核实；git status 仅 F4 面。

## Closure

- dispatch audit #audit-f4-closure-1-9c41f0a3 to f4-auditor
- accepted #audit-f4-closure-1-9c41f0a3: payload=423b85831a1eed3b347f80001e37ef6d6f18f6cf6bb5ae1fc0a95e99f1ad5d97 PASS（全部 proof 重跑绿、产出物逐集合核验、退出码契约核实、范围零越界、WI4 零触碰；执行裁定与审查裁定在案；收口提交 paths = docs/plans/2026-12-20-4-wi-f4-feature-coverage.md docs/architecture/feature-coverage.md docs/age-guides/README.md docs/testing/index.md docs/testing/feature-coverage.json tools/check-feature-coverage.mjs package.json docs/roadmaps/feature-traceability-model-governance-roadmap.md docs/logs/2026/12-20.md）date=2026-12-20 auditor=f4-auditor ownership=whole-files

## Deferred But Adjudicated

### 反向缺口登记（expense-claim / employee-advance 等）

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 登记行创建是人工确认动作（WI-F1 defer 在案），本工具职责是让缺口**可见**并移交排期；盲区已随 Appendix A 移交，不虚构 id。
- Successor Required: `yes`——重开事件：业务排期确认登记这些实现面后，走登记表 append-only 录入 + `check:feature-coverage` 重跑，工具零改动即纳管。

### 单元测试侧覆盖对账空转

- Classification: `watch-only residual`
- Why Not Blocking Closure: `unitTests=0`（WI-F3 存量豁免裁定），三向对账的单元测试面今日为空集，工具逻辑已纳管该面（test-index.json unitTests 通道）。
- Successor Required: `no`——WI-F3 Deferred 的补标计划落地后自动生效，无独立收口。

## Appendix A — 预期缺口清单（移交业务排期）

**双缺（coverage: none，3 行）**：

| id | title（登记表） | owner-doc | 现状 |
| --- | --- | --- | --- |
| SAL-USECASE-007 | 销售用例（纯文档特性） | docs/design/sales/ 下登记 owner-doc | 纯文档特性，无实现面可锚（`feature-annotation.md` §6 类 3）；处置建议：确认接受为文档特性或置 deprecated |
| SAL-WIZARD-010 | 跨域向导 | 同上 | 同上（跨域向导，§6 明文无实现面） |
| INV-AUDIT-007 | 库存审计 | docs/design/inventory/ 下登记 owner-doc | 有潜在实现面（processor/web），真实覆盖缺口；处置建议：业务排期补实现锚点与测试标注 |

**仅缺实现（impl-only → 补测试标注，3 行）**：SAL-PRICE-009 / INV-TRANSFER-004 / FIN-COST-006。
**仅缺测试（test-only，合法无锚点类，5 行）**：SAL-DASHBOARD-008 / INV-DASHBOARD-008 / INV-TRACE-006 / FIN-POSTING-002 / FIN-DASHBOARD-008（dashboard Java-web 面、processor 编排，§6 类 1/2）。
**盲区（未登记实现/测试面，机制不可见）**：ErpFinExpenseClaim / ErpFinEmployeeAdvance 审批 action（无登记行无标注）；fin budget/credit-facility/intercompany/notes-payable/reports 群、inv-landed-cost、sal-date-range-validation 等 WI-F3 未标注 spec——登记后自动进入对账。
