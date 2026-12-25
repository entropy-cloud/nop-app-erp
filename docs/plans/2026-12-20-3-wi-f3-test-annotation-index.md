---
status: active
mission: feature-traceability-model-governance
work-item: M1-WI-F3
verify: [test-index-gen, test-index-check, test-index-self-test, feat-annotations-regression, plan-status]
---

# 2026-12-20-3 WI-F3 测试用例编号与标注（TC 格式 / 标注即登记 / test-index.json 生成器）

> Last Reviewed: 2026-12-20
> Source: `docs/roadmaps/feature-traceability-model-governance-roadmap.md` §1 WI-F3（2 个 checkbox）
> Related: `docs/plans/2026-12-20-1-wi-f1-feature-registry.md`（WI-F1 已交付 commit 6018d382：20 前缀表 + ID 格式 + 19 登记表）；`docs/plans/2026-12-20-2-wi-f2-implementation-markers.md`（WI-F2 已交付 commit ac1c78439：xbiz featId 标注 73 条 + `tools/check-feat-annotations.mjs` + `docs/architecture/feature-annotation.md`）；同 roadmap WI-F4（三向对账——本计划产出的 test-index.json 是其"测试侧"输入）

## Current Baseline

- WI-F1 / WI-F2 已交付（commit 6018d382 / ac1c78439）：特性 ID 格式 `<MOD>-<FEATURE>-<NNN>`（20 前缀权威表 `docs/context/feature-module-prefixes.md`）、19 份登记表（`docs/requirements/features/<mod>.features.yaml`，试点 26 条全 `proposed`）、xbiz 手维护层 featId 标注 73 条、校验器 `tools/check-feat-annotations.mjs`（5 类校验 + 7 类 `--self-test` 注入）与规范 `docs/architecture/feature-annotation.md`。root `package.json` 已有 `check:feat-annotations{,:self-test}` 双入口惯例。
- **单元测试现状（实测全仓，2026-12-20 f3-reviewer 复核）**：`src/test` 下共 836 个 Java 文件（其中命名符合 `Test*` / `*Test*` / `*_test` 的测试类 754 个），分布在各 `module-*/erp-*-*-service/web/codegen` 与 `app-erp-all`；试点 3 模块实测试例如 `module-sales/erp-sal-service/src/test/java/app/erp/sal/service/TestErpSalQuotationToOrder.java` 等（Nop 惯例 `TestXxx` 前缀命名）；另有页面冒烟（`ErpSalWebPagesTest` 等 19 域）、codegen 测试、`app-erp-all` flux 页面导出测试。**全仓零 `_TC_` 标记**；`TC-` 字样仅出现在少量测试 seed 数据字符串（如 b2b/hr/crm/inv 测试中的外部用例码 `"TC-001"`），均为 `TC-<NNN>` 短格式、非本计划的 `TC-<MOD>-<NNNN>` 格式，且不在文件名/flux 头扫描面上——生成器不受影响。TC 命名约定无既有冲突，但也无先例可仿。
- **E2E flux 用例现状（实测，2026-12-20 f3-reviewer 复核）**：spec **在本仓库** `tests/e2e/flux/**`（非兄弟仓 nop-chaos-next——兄弟仓只提供壳层/adapter/`packages/e2e-shared` 运行设施，见 `docs/testing/e2e-runbook.md`「跨项目调试」节；运行入口 `npm run e2e` = `bash scripts/run-flux-test.sh --dir tests/e2e/flux`）。共 295 个 `*.flux-spec.ts`（另含 8 个根级 helper `.ts`：compat / navigation / pages / pages-crud / pw-page / rest-client / runtime / crud-helper，非 spec、不入索引），目录面 `business-actions / crud / dashboards / mobile / negative / orchestration / reports / visual`。**实测全部 295 个文件零 `feat:` / `tc:` 头**（无既有 YAML 头约定，键完全自由裁定）。`tests/e2e/` 根下另有少量历史 `*.spec.ts`（AMIS 时代遗留，runbook 明示 flux 为唯一运行入口）——生成器扫描面裁定排除之；共享设施冻结副本位于 `tests/e2e/pages/`，同样不在扫描面。
- **跨仓库裁定**：E2E spec 在本仓库内，WI-F3 全部工作面（格式定义、头标注、生成器）均在 `nop-app-erp` 自身，不触发 `docs/context/ai-autonomy-policy.md` 保护区域「外部仓库代码」（nop-chaos-flux / nop-chaos-next / nop-entropy 的 auto + dual-agent-approval 门控）——无外部仓库修改，无越权。
- **"标注即登记"现状**：`docs/testing/` 目前为手工文档（runbook、基线等），**无 test-index.json、无手工测试登记表**——与 roadmap Decision（不建双写登记表、工具提取生成索引）一致，从零建立。
- **WI-F4 边界（roadmap §1）**：`tools/check-feature-coverage.mjs` 负责"特性登记表 ↔ 实现 featId ↔ 测试标注"三向对账，显式含"引用了不存在特性的实现/测试（孤儿 ID）"与覆盖率矩阵（`docs/testing/feature-coverage.json`）。**本计划不实现 referential 完整性对登记表的校验、不做覆盖率统计**——避免与 WI-F4 重复；WI-F3 只做格式校验 + 索引生成。
- 交付机制限制（WI-F2 实证）：`tools/commit-plan.mjs` roadmap-tick 豁免正则 `/^M\d+-(WI\d+)$/` 不匹配 `M1-WI-F3`——roadmap 中 WI-F3 的 tick **无摘要豁免**，必须先于第一次 `--snapshot` 落盘且其后零改动。
- root `package.json` 为共享表面：并行 WI4 工作已加 `check:proof-kernel-sync` 行（WI-F2 交付时已实证需按行分离）；本计划只追加自己的一行 hunk。

## Goals

- **TC 用例 ID 格式成文**：`TC-<MOD>-<NNNN>`（MOD 取 `docs/context/feature-module-prefixes.md` 前缀表；NNNN 四位数字，模块内顺序分配）。承载方式两种：
  - 单元测试：类名/方法名约定（新测试才采用，如 `OrderSubmitTest_TC_SAL_ORDER_0001`；`_TC_<MOD>_` 与数字段之间的描述段为自由段，见 Phase 1 Decision 2）；
  - E2E flux 用例：文件头 YAML 头（TS 文件用头部注释块承载，见 Phase 1 Decision 3）`feat: [<MOD>-<FEATURE>-<NNN>, ...]` + `tc: TC-<MOD>-<NNNN>`。
- **标注即登记（annotation-as-registry）**：不建任何手工测试登记表；`tools/gen-test-index.mjs` 从 (a) `src/test` Java 文件名中的 `_TC_` 标记、(b) `tests/e2e/flux/**` 文件头标注，提取生成 `docs/testing/test-index.json`（生成物，文件头 `DO NOT EDIT` 声明，禁止手编辑）。`--check` 模式重算 + diff 验证无手编辑。
- **格式校验**（WI-F3 范围）：TC id 格式、MOD ∈ 前缀表、feat 引用格式（`<MOD>-<FEATURE>-<NNN>` + 前缀 = 所在模块）。**不做**：登记表存在性校验、覆盖率统计（WI-F4 范围）。
- 试点 3 模块（sal/inv/fin）flux spec 头标注全量落地（roadmap M1 口径"试点 3 模块……测试标注全量"）；单元测试侧**只定义格式 + 注册校验**，不存量改造（见 Non-Goals）。
- 覆盖 roadmap WI-F3 全部 2 个 checkbox。

## Non-Goals

- **不做单元测试存量改造**：836 个既有 Java 测试不重命名、不加 TC 标记（roadmap 只要求"格式定义"，无 retrofit 要求；全量改名是纯机械噪音且污染 git blame）。校验器只校验**带有** `_TC_` 标记的名称；无标记 = 合法未登记。后续新测试按约定承载（规范成文即触发器）。
- **不做登记表 referential 完整性校验、覆盖率统计、缺口清单**（WI-F4 `check-feature-coverage.mjs` 范围，roadmap 明文）。
- 不改 `docs/requirements/features/*.features.yaml`、不改任何 xbiz 标注（WI-F1/F2 交付面原样）。
- 非 pilot 模块（其余 16 域）flux spec 不标注（roadmap §3：M1 仅试点 3 模块；`tests/e2e/` 根下 AMIS 遗留 spec 亦不标注且不入索引）。
- 不建手工测试登记表（roadmap Decision 明文禁止"登记表与代码双写"）。
- 不改 E2E 运行设施（runbook、`scripts/run-flux-test.sh`、fixtures）；头标注对测试运行时零语义影响（纯注释）。

## Task Route

- Type: `implementation-only change`（一个 Node 生成器脚本 + 一篇规范指南 + pilot flux spec 注释头 + 生成物 JSON；不改 Java、不改页面/契约行为、零运行时语义变化）
- Owner Docs: `docs/roadmaps/feature-traceability-model-governance-roadmap.md`（范围与 Decision）；`docs/context/feature-module-prefixes.md` + `docs/requirements/features/README.md`（ID 格式权威）；`docs/architecture/feature-annotation.md`（feat id 语法上游规范）；`docs/testing/e2e-runbook.md`（E2E spec 位置权威）；`docs/context/project-context.md`（验证命令基线）；`docs/age-guides/doc-organization.md`（guides 放置规则）
- Skill Selection Basis: 本仓 `.agents/skills/` 仅 nop-git / nop-grillme；本计划起草无匹配技能，Skill: none（执行/收口涉及提交时由对应会话加载 Skill: git）

## Infrastructure And Config Prereqs

- Node.js（既有 tools/*.mjs 运行时；新脚本仅用 node 内置模块，零新增依赖）。
- 无构建依赖：本计划全部交付物（.mjs/.md/.json/注释头）不参与 Maven 构建，无需 nop-ib；Proof 以 node 命令 + `git status` 为准。
- 回滚策略：新增文件三（`docs/architecture/test-annotation.md`、`tools/gen-test-index.mjs`、`docs/testing/test-index.json`）+ package.json 一处 hunk + pilot flux spec 头注释回删；全部可用 `git checkout --` / 删除文件还原，无数据迁移。

## Phase 1 — TC 格式与标注规范成文（docs/architecture/test-annotation.md）

Targets: `docs/architecture/test-annotation.md`、`docs/age-guides/README.md`（索引行）、`docs/testing/index.md`（如需引用行）
Skill: none

- [x] Decision: TC ID 语法裁定为 `TC-<MOD>-<NNNN>`（四段定长数字，模块内顺序分配，不做特性段编码）。与 roadmap 正文示例 `OrderSubmitTest_TC_SAL_ORDER_101` 的关系裁定：**下划线承载名中允许一个自由描述段**（如 `ORDER`），但 canonical id 只由 `<MOD>` + 末段数字构成（`TC_SAL_ORDER_0001` → `TC-SAL-0001`）；描述段不进索引、不参与唯一性。备选案（把特性段编进 TC id）被否：特性归属已在 `feat:` 引用承载，双编码必然漂移（roadmap §0 防双写漂移初衷）。NNNN 选择 4 位（对齐 roadmap `TC-SAL-0001` 示例；单元测试示例的 3 位 `101` 视为宽松示例，规范统一为 4 位）。
- [x] Decision: 单元测试承载裁定为**类名约定、仅新测试**：`<Description>Test_TC_<MOD>[_<FreeDesc>]_<NNNN>`（如 `OrderSubmitTest_TC_SAL_ORDER_0001`）；方法名可复用同约定（可选）。校验器只校验**含 `_TC_` 标记**的类/文件名；无标记文件不校验、不入索引（= 未登记，合法状态；WI-F4 缺口清单会如实列出）。扫描面裁定：全仓 `src/test/java/**/*.java` 文件名 + 类声明行。存量 836 文件零改造（Non-Goals），不触发 836 文件 diff 噪音。
- [x] Decision: E2E flux 承载裁定为**文件头注释块 YAML 语义**（TS 无 frontmatter 机制，注释块是唯一无损载体）：文件第 1 行起、首个 `import` 之前的块注释或行注释，逐行 `feat: [<ID>, <ID>]`（csv 多值，方括号承载）与 `tc: TC-<MOD>-<NNNN>`（单值；一个文件 = 一个用例编号）。示例（正例 + 缺 tc / 坏格式 / tc 与 feat 模块不一致等反例）入规范。feat 前缀必须 = tc 的 MOD（同一模块用例引用他模块特性用 csv 多值承载，feat 内各 id 格式合法即可，**存在性校验属 WI-F4**，规范中显式声明该边界）。扫描面裁定：`tests/e2e/flux/**/*.flux-spec.ts`（295 文件；根级 helper `.ts` 非 spec，天然排除）；`tests/e2e/` 根下 AMIS 遗留 spec 与共享设施冻结副本 `tests/e2e/pages/` 不入扫描面。无头文件 = 未登记，合法；带头文件逐键校验。
- [x] Decision: 索引生成物形状裁定：`docs/testing/test-index.json` 顶层 `{ "_generated": "<DO NOT EDIT 声明 + 再生成命令>", "unitTests": [{file, className, tc, feat?}], "fluxSpecs": [{file, tc, feat}] }`，**确定性输出**（排序、无时间戳）使 `--check` 重算 diff 精确为零——时间戳会破坏可重算性（roadmap Decision"生成索引可随时重算、无漂移风险"的字面实现）。
- [x] Add: `docs/architecture/test-annotation.md` 按 4 个 Decision 成文：TC ID 格式 + 单元测试命名约定（含自由描述段规则）+ flux 文件头语法（正反例 TS 片段）+ 扫描面定义 + "未标注 = 未登记（合法）"口径 + 生成器/`--check` 用法 + "存在性校验与覆盖率属 WI-F4"边界声明。文件头按 doc-organization 规则标注用途；`docs/age-guides/README.md` 加索引行。
- [x] Proof: 规范内正反例齐备且与 Phase 2 校验器规则逐条对应（执行会话自查清单落本 Phase 附录注记）。
  - 执行注记（2026-12-20 f3-executor）：guide §1 ↔ `validateTc`；§2 正反例 ↔ `parseUnitName`（注入 1/8）；§3 正反例 ↔ `parseFluxHeader`+`validateFeatId`（注入 3/4/5/6）；§4 扫描面 ↔ 脚本头注释；§5 ↔ `renderIndex`+`checkAgainst`（注入 7）；§6 WI-F4 边界显式声明。逐条对应 ✔。

Exit Criteria:

- [x] TC 格式两种承载方式 + 自由段 + 未登记口径 + WI-F4 边界全部落文，正反例齐备。
- [x] No owner-doc update beyond the new guide（roadmap 即来源 owner doc，Phase 4 tick）；`docs/logs/` 随 Phase 4 合并记录。

## Phase 2 — 生成器 + 无手编辑门禁（tools/gen-test-index.mjs）

Targets: `tools/gen-test-index.mjs`、root `package.json`（scripts 三行）、`docs/testing/test-index.json`（生成物）
Skill: none

- [x] Add: `tools/gen-test-index.mjs`——双源扫描生成器（实现口径对齐 `tools/check-feat-annotations.mjs` 风格：脚本头注释成文扫描面与提取规则、零新增依赖、受限手写扫描）：
  - 源 A：递归扫全仓 `src/test/java/**/*.java`，提取文件名/类声明中含 `_TC_<MOD>_..._<NNNN>` 的标记，还原 canonical `TC-<MOD>-<NNNN>`；
  - 源 B：扫 `tests/e2e/flux/**/*.flux-spec.ts` 文件头注释块，提取 `feat:`（csv 多值，方括号）与 `tc:`（单值）；
  - 校验（格式层，WI-F3 边界内）：TC id 格式（`TC-<MOD>-<NNNN>`、MOD ∈ 前缀表 20 项（含 `common`——合法语法前缀但无物理目录，本生成器只做语法校验、不做目录映射，pilot 实际使用 sal/inv/fin）、NNNN 4 位数字）；单元测试名含 `_TC_` 标记时须能还原合法 canonical id；flux 头 `tc` 格式、`feat` 各 id 格式 = `<MOD>-<FEATURE>-<NNN>` 且前缀 = 该用例 tc 的 MOD；同文件重复 `tc:`/`feat:` 键违规；**不做登记表存在性校验**（WI-F4）；
  - 模式：缺省 = 生成/覆写 `docs/testing/test-index.json`（确定性输出）；`--check` = 重算 + 与磁盘 diff，不一致非零退出并列差异（手编辑检测：文件头 `DO NOT EDIT` + 内容 diff 双重）；`--self-test` 见下项。违规非零退出并列 `文件:行`。
- [x] Add: `--self-test` 故障注入（内嵌 fixture，不落盘污染仓库，范式对齐 `tools/check-feature-registry.mjs` / `check-feat-annotations.mjs`）：绿色用例零误报 + 逐类注入必须被精确抓出——(1) TC MOD 不在前缀表、(2) NNNN 非 4 位数字、(3) flux 头 `tc` 缺失（有 feat 无 tc）、(4) flux 头 feat id 前缀 ≠ tc 模块、(5) feat id 格式坏（如小写/段数错）、(6) 同文件重复 `tc:` 键、(7) `--check` 检出手编辑 diff、(8) 单元测试名含 `_TC_` 但无法还原 canonical id。任一断言失败打印 `[self-test] FAIL` 并非零退出。
- [x] Add: root `package.json` scripts 注册 `gen:test-index`、`check:test-index`、`check:test-index:self-test`（对齐既有双入口惯例，生成器单脚本三入口）。
- [x] Proof: `node tools/gen-test-index.mjs` exit 0 并产出 `docs/testing/test-index.json`（Phase 2 时尚无头标注 = fluxSpecs 空集，语义同 check-feature-registry 空集规则）；`node tools/gen-test-index.mjs --check` exit 0（确定性证明：连续两次生成 diff 为零）；`node tools/gen-test-index.mjs --self-test` exit 0（8 类注入全抓出）；`npm run check:test-index:self-test` exit 0。
- [x] Proof: 手编辑检测活体证明——执行会话对生成的 `test-index.json` 做一次临时手改，`--check` 非零退出，还原后 exit 0（证据记录进本 Phase 注记）。
  - 执行注记（2026-12-20 f3-executor）：`sed` 将 `TC-SAL-0001`→`TC-SAL-0009` 后 `--check` exit 1（`[check:test-index] DRIFT`，列 L119 差异）；`node tools/gen-test-index.mjs` 再生还原后 `--check` exit 0；连续两次生成逐字节一致（确定性证明在案）。

Exit Criteria:

- [x] 生成器三模式 + 8 类注入全抓出 + 绿色 fixture 零误报；确定性输出证明在案。
- [x] 手编辑检测活体证明在案（`--check` 抓出 + 还原复绿）。
- [x] No owner-doc update required（规范 Phase 1 已成文，索引形状由生成物自描述）；`docs/logs/` 随 Phase 4 合并记录。

## Phase 3 — 试点 3 模块 flux spec 头标注落地（sal/inv/fin 全量）

Targets: `tests/e2e/flux/**`（sal/inv/fin 域 spec 文件，逐文件清单执行时落本 Phase 附录）
Skill: none

- [x] Add: 按 Phase 1 Decision 3 语法，给 `tests/e2e/flux/` 下 sal/inv/fin 域 spec（business-actions / crud / negative / orchestration 等子目录中文件名/内容归属 sal/inv/fin 者）落文件头注释块：`tc: TC-<MOD>-<NNNN>`（模块内顺序分配，分配表落本 Phase 附录）+ `feat: [<已登记特性 id, ...>]`（从 `docs/requirements/features/{sal,inv,fin}.features.yaml` 已登记行选取，逐 spec 按其验证的审批轴/业务动作/过账语义映射；**不虚构 id**——验证面无对应登记行的 spec（如纯 dashboard/报表渲染）不标注，留作未登记合法状态并登记裁定）。标注为纯注释，零运行时语义变化；**非 pilot 域 spec 零触碰**（`git status` 证明）。
- [x] Proof: `node tools/gen-test-index.mjs` exit 0 且 `docs/testing/test-index.json` fluxSpecs 条目数 = 本 Phase 标注文件数（附录清单对账）；`--check` exit 0；`feat-annotations-regression`：`node tools/check-feat-annotations.mjs` 与 `node tools/check-feature-registry.mjs` 均 exit 0（WI-F1/F2 交付面零扰动）。
- [x] Proof: 头标注不破坏 E2E 可编译性——对抽样的 ≥3 个标注 spec 跑 TS 语法检查（`npx tsc --noEmit` 或既有 esbuild 解析路径；runbook 无独立 lint 入口时以 node/esbuild 可解析为准并在 Verification 备注口径）；全量 295 spec 运行不在本计划范围（E2E 全量回归属 e2e-runbook 既有流程，不因注释头引入风险面）。
  - 执行注记（2026-12-20 f3-executor）：4 个抽样标注 spec（sal-return.action / crud/finance.list-value / orchestration/o2c-chain / reports/fin-period-close.value）经 `npx esbuild <file> --loader:.ts=ts` 解析全部 OK——runbook 无独立 lint 入口，以 esbuild 可解析为口径。

Exit Criteria:

- [x] sal/inv/fin pilot spec 头标注全量落地（锚不住 spec 逐个裁定记录在附录），分配表在案，无虚构 feat id、无格式违规。
- [x] 生成索引与标注面 1:1 对账；WI-F1/F2 交付面零扰动证明在案。
- [x] No owner-doc update required（标注落点裁定保留在本计划附录，规范已覆盖语法层）；`docs/logs/` 随 Phase 4 合并记录。

## Phase 4 — 收口（roadmap tick / 日志 / 交付）

Targets: `docs/roadmaps/feature-traceability-model-governance-roadmap.md`（WI-F3 tick）、`docs/logs/2026/12-20.md`、`docs/plans/2026-12-20-3-wi-f3-test-annotation-index.md`
Skill: none（收口提交会话加载 Skill: git）

- [x] Add: `docs/logs/2026/12-20.md` 追加聚合条目（决策：TC id 语法 + 单元测试仅新测试口径 + flux 注释头语法 + 确定性索引；验证状态：三命令绿）。
- [x] Add: 全部 Phase/Exit 勾选后，tick roadmap WI-F3 的 2 个 checkbox（roadmap 唯一写入点）。**时序硬规则**：tick 必须先于第一次 `--snapshot` 落盘且其后零改动——`work-item: M1-WI-F3` 不匹配 `tools/commit-plan.mjs` 豁免正则 `/^M\d+-(WI\d+)$/`（`WI\d+` 不含连字符段，WI-F2 已实证），roadmap tick 无摘要豁免。
- [x] Follow-up: 收口会话经 `tools/commit-plan.mjs` 一次性提交交付面（本计划 + 指南 + 生成器 + package.json hunk + pilot flux spec 头 + test-index.json + roadmap tick + daily log），paths 由各 Phase Targets 枚举；共享表面 package.json 仅含本计划三行 hunk（与并行 WI4 的 `check:proof-kernel-sync` 行按行分离，WI-F2 已实证该纪律）。

Exit Criteria:

- [x] `node tools/plan-status.mjs --check docs/plans/2026-12-20-3-wi-f3-test-annotation-index.md` 除 closure-gated 项外全绿（收口审计 receipt 落 Closure 后转 0）。
- [x] roadmap WI-F3 全部 2 个 checkbox 勾选；`docs/logs/2026/12-20.md` 含决策与验证状态条目。

## Execution

- Executor: f3-executor

## Draft Review Record

- dispatch review #review-f3-draft-1-3c81a7e2 to f3-reviewer
- 2026-12-20：iteration 1，共识 passes draft review #review-f3-draft-1-3c81a7e2
- （receipt 附注：对照实时仓库复核，勘误已并入计划文本，结论 APPROVED）
- Reviewed: 2026-12-20 by f3-reviewer（独立计划审计，对照实时仓库复核：flux spec 计数 295 ✔；`src/test` 836 文件 / 754 测试类；全仓零 `_TC_` 标记 ✔；pilot 登记表 id 全部真实存在（sal 10 / inv 8 / fin 8 = 26 条）✔；前缀表 20 项 ✔；package.json 无脚本名冲突（`gen:test-index` / `check:test-index{,:self-test}` 均为新增名）✔；WI-F4 边界——本计划无孤儿检测、无覆盖率统计 ✔；确定性输出（排序、无时间戳）支撑精确 diff `--check` ✔；roadmap tick 时序规则在案且 `M1-WI-F3` 确不匹配 `commit-plan.mjs` 豁免正则 `/^M\d+-(WI\d+)$/`（无摘要豁免，须 snapshot 前落盘）✔；verify keys 均可执行为 plain node 命令 ✔。勘误（机械/substantive）：单元测试计数口径（836=全文件数、754=测试类数）、`TC-` 零值声明限定为格式与扫描面（seed 数据存在 `TC-001` 短格式字符串，不触扫描面）、flux 扫描面 glob 由 `*.ts` 收窄为 `*.flux-spec.ts`（295 spec + 8 根级 helper）、`tests/e2e-shared` 更正为实际路径 `tests/e2e/pages/`、TC MOD 集合显式含 `common` 的语法层裁定。结论：APPROVED，status draft→active。

## Verification

- pass test-index-gen f3-exec-20261220-1 exit=0 payload=b4d55be20dc4fcfd83bc249bcd4feaa57126833e4c21322478be965bab5cc781
  - `node tools/gen-test-index.mjs`：unitTests=0 fluxSpecs=45（= 本计划标注文件数 45，1:1 对账），确定性输出
- pass test-index-check f3-exec-20261220-1 exit=0 payload=b4d55be20dc4fcfd83bc249bcd4feaa57126833e4c21322478be965bab5cc781
  - `node tools/gen-test-index.mjs --check`（= `npm run check:test-index`）：与磁盘逐字节一致；手编辑活体证明：临时改 `TC-SAL-0001`→`TC-SAL-0009` 后 exit=1（DRIFT 列差异），再生还原后 exit=0
- pass test-index-self-test f3-exec-20261220-1 exit=0 payload=b4d55be20dc4fcfd83bc249bcd4feaa57126833e4c21322478be965bab5cc781
  - `node tools/gen-test-index.mjs --self-test`（= `npm run check:test-index:self-test`）：绿色 fixture 零误报 + 8 类注入全抓出
- pass feat-annotations-regression f3-exec-20261220-1 exit=0 payload=b4d55be20dc4fcfd83bc249bcd4feaa57126833e4c21322478be965bab5cc781
  - `node tools/check-feat-annotations.mjs`（73 标注）+ `node tools/check-feature-registry.mjs`（19 表）均 exit=0，WI-F1/F2 交付面零扰动
- pass plan-status f3-exec-20261220-1 exit=0
- pass plan-status node-tools-plan-status-check exit=0 payload=b4d55be20dc4fcfd83bc249bcd4feaa57126833e4c21322478be965bab5cc781
- payload b4d55be20dc4fcfd83bc249bcd4feaa57126833e4c21322478be965bab5cc781 base=ac1c78439414a67b953a57f2015d4f3994c5dff6 paths=["docs/age-guides/README.md", "docs/architecture/test-annotation.md", "docs/logs/2026/12-20.md", "docs/plans/2026-12-20-3-wi-f3-test-annotation-index.md", "docs/roadmaps/feature-traceability-model-governance-roadmap.md", "docs/testing/test-index.json", "package.json", "tests/e2e/flux/business-actions/fin-ap-document.value.flux-spec.ts", "tests/e2e/flux/business-actions/fin-auto-recon.action.flux-spec.ts", "tests/e2e/flux/business-actions/fin-bad-debt-provision-reverse.action.flux-spec.ts", "tests/e2e/flux/business-actions/fin-bad-debt-reverse-approve.action.flux-spec.ts", "tests/e2e/flux/business-actions/fin-bad-debt.action.flux-spec.ts", "tests/e2e/flux/business-actions/fin-bank-recon.action.flux-spec.ts", "tests/e2e/flux/business-actions/fin-gl-mapping-routing.action.flux-spec.ts", "tests/e2e/flux/business-actions/fin-notes-receivable-fx-discount.action.flux-spec.ts", "tests/e2e/flux/business-actions/fin-notes-receivable-fx-lifecycle.action.flux-spec.ts", "tests/e2e/flux/business-actions/fin-notes-receivable.action.flux-spec.ts", "tests/e2e/flux/business-actions/fin-period-close-wizard.action.flux-spec.ts", "tests/e2e/flux/business-actions/fin-reconciliation.action.flux-spec.ts", "tests/e2e/flux/business-actions/finance-voucher-post.action.flux-spec.ts", "tests/e2e/flux/business-actions/inventory-stock-move-reverse.action.flux-spec.ts", "tests/e2e/flux/business-actions/inventory-stock-move.action.flux-spec.ts", "tests/e2e/flux/business-actions/sal-return-exchange.action.flux-spec.ts", "tests/e2e/flux/business-actions/sal-return.action.flux-spec.ts", "tests/e2e/flux/crud/finance.list-value.flux-spec.ts", "tests/e2e/flux/crud/finance.smoke.flux-spec.ts", "tests/e2e/flux/crud/inventory.list-value.flux-spec.ts", "tests/e2e/flux/crud/inventory.smoke.flux-spec.ts", "tests/e2e/flux/crud/inventory.write.flux-spec.ts", "tests/e2e/flux/crud/sales.list-value.flux-spec.ts", "tests/e2e/flux/crud/sales.smoke.flux-spec.ts", "tests/e2e/flux/dashboards/finance.smoke.flux-spec.ts", "tests/e2e/flux/dashboards/finance.value.flux-spec.ts", "tests/e2e/flux/dashboards/inv-snapshot.value.flux-spec.ts", "tests/e2e/flux/dashboards/inventory.smoke.flux-spec.ts", "tests/e2e/flux/dashboards/inventory.value.flux-spec.ts", "tests/e2e/flux/dashboards/sales.smoke.flux-spec.ts", "tests/e2e/flux/dashboards/sales.value.flux-spec.ts", "tests/e2e/flux/mobile/pda-stock-take.mobile.flux-spec.ts", "tests/e2e/flux/negative/e1-1-finance.smoke.flux-spec.ts", "tests/e2e/flux/negative/e1-1-inventory.smoke.flux-spec.ts", "tests/e2e/flux/negative/e1-2-sales.smoke.flux-spec.ts", "tests/e2e/flux/orchestration/o2c-chain.flux-spec.ts", "tests/e2e/flux/orchestration/o2c-reverse.flux-spec.ts", "tests/e2e/flux/reports/fin-ar-ap-aging.smoke.flux-spec.ts", "tests/e2e/flux/reports/fin-ar-ap-aging.value.flux-spec.ts", "tests/e2e/flux/reports/fin-period-close.smoke.flux-spec.ts", "tests/e2e/flux/reports/fin-period-close.value.flux-spec.ts", "tests/e2e/flux/reports/inv-inventory-trace.smoke.flux-spec.ts", "tests/e2e/flux/reports/inv-inventory-trace.value.flux-spec.ts", "tests/e2e/flux/visual/fin-period-close-wizard.visual.flux-spec.ts", "tests/e2e/flux/visual/gl-mapping-rule.visual.flux-spec.ts", "tools/gen-test-index.mjs"]
  - `node tools/plan-status.mjs --check docs/plans/2026-12-20-3-wi-f3-test-annotation-index.md` exit=0（receipt integrity PASS；delivery-gated 项留待收口）
- rerun test-index-closure-audit f3-audit-20261220-1 exit=0（2026-12-20 f3-auditor 独立重跑：`gen-test-index.mjs --check` / `--self-test`、`npm run check:test-index{,:self-test}`、`check-feat-annotations.mjs`、`check-feature-registry.mjs`、`plan-status.mjs --check` 全部 exit=0；fluxSpecs=45 与独立 grep 标注面 45 1:1；删除生成物后再生逐字节一致；抽样 6 spec 头格式/注册表引用零违规）

## Closure

### Closure Audit（2026-12-20）

- dispatch audit #audit-f3-closure-1-69df0554 to f3-auditor
- accepted #audit-f3-closure-1-69df0554: payload=b4d55be20dc4fcfd83bc249bcd4feaa57126833e4c21322478be965bab5cc781 PASS（2026-12-20 auditor=f3-auditor ownership=whole-files 全部 7 项核查通过： proofs 全绿；抽样 6 sal/inv/fin spec 头在第 1 行、tc 格式 `TC-<MOD>-<NNNN>`、57 个 feat id 全部存在于 `docs/requirements/features/{sal,inv,fin}.features.yaml` 且模块前缀一致；test-index.json 含 DO-NOT-EDIT 机器头且删除再生后 `git diff` 逐字节一致；gen-test-index.mjs 无任何登记表存在性/孤儿/覆盖率逻辑（WI-F4 边界保持）；`git diff tests/e2e/flux` 恰 45 文件全部 pilot 归属（含 mobile/pda-stock-take=INV、visual/gl-mapping-rule=FIN）；未标注裁定抽检 inv-landed-cost / sal-date-range-validation / fin-cash-flow 确无登记行；roadmap WI-F3 2 checkbox 已勾、daily log 条目在案、guides README 索引行在案、package.json hunk 恰 3 行且 WI4 行零触碰；draft review pair + executor receipts 在案）
- 推荐提交路径清单（`tools/commit-plan.mjs --commit` 使用）：
  - `docs/plans/2026-12-20-3-wi-f3-test-annotation-index.md`
  - `docs/architecture/test-annotation.md`
  - `docs/age-guides/README.md`
  - `docs/logs/2026/12-20.md`
  - `docs/roadmaps/feature-traceability-model-governance-roadmap.md`
  - `package.json`
  - `tools/gen-test-index.mjs`
  - `docs/testing/test-index.json`
  - `tests/e2e/flux/` 下 45 个 pilot spec（清单见本 Closure Phase 3 附录分配表，逐文件与 `git diff --name-only -- tests/e2e/flux` 输出一致）

### Phase 3 附录：pilot flux spec 头标注分配表（45 个）

分配规则：feat id 仅取 `docs/requirements/features/{sal,inv,fin}.features.yaml` 已登记行；验证面无对应登记行的 spec 不标注（见"未标注裁定"）。

**sal（9）**：business-actions/sal-return.action→TC-SAL-0001[SAL-RETURN-005]；sal-return-exchange→TC-SAL-0002[SAL-RETURN-005]；crud/sales.smoke→TC-SAL-0003[SAL-QUOTATION-001,SAL-ORDER-002]；crud/sales.list-value→TC-SAL-0004[同上]；dashboards/sales.smoke→TC-SAL-0005[SAL-DASHBOARD-008]；dashboards/sales.value→TC-SAL-0006[SAL-DASHBOARD-008]；negative/e1-2-sales→TC-SAL-0007[SAL-STATE-006]；orchestration/o2c-chain→TC-SAL-0008[SAL-ORDER-002,SAL-SHIPMENT-003,SAL-INVOICE-004]；orchestration/o2c-reverse→TC-SAL-0009[SAL-INVOICE-004]。

**inv（12）**：business-actions/inventory-stock-move.action→TC-INV-0001[INV-MOVE-001]；inventory-stock-move-reverse→TC-INV-0002[INV-MOVE-001]；crud/inventory.smoke→TC-INV-0003[INV-MOVE-001,INV-LEDGER-002,INV-BALANCE-003]；crud/inventory.list-value→TC-INV-0004[同上]；crud/inventory.write→TC-INV-0005[同上]；dashboards/inventory.smoke→TC-INV-0006[INV-DASHBOARD-008]；dashboards/inventory.value→TC-INV-0007[同]；dashboards/inv-snapshot.value→TC-INV-0008[同]；mobile/pda-stock-take→TC-INV-0009[INV-COUNT-005]；negative/e1-1-inventory→TC-INV-0010[INV-MOVE-001]；reports/inv-inventory-trace.smoke/.value→TC-INV-0011/0012[INV-TRACE-006]。

**fin（24）**：business-actions/finance-voucher-post→TC-FIN-0001[FIN-VOUCHER-001]；fin-ap-document.value→TC-FIN-0002[FIN-RECON-003]；fin-auto-recon→TC-FIN-0003[FIN-RECON-003]；fin-bad-debt.action/.provision-reverse/.reverse-approve→TC-FIN-0004/0005/0006[FIN-BADDEBT-004]；fin-bank-recon→TC-FIN-0007[FIN-RECON-003]；fin-gl-mapping-routing→TC-FIN-0008[FIN-POSTING-002]；fin-notes-receivable.action/.fx-discount/.fx-lifecycle→TC-FIN-0009/0010/0011[FIN-TREASURY-007]；fin-period-close-wizard.action→TC-FIN-0012[FIN-CLOSE-005]；fin-reconciliation→TC-FIN-0013[FIN-RECON-003]；crud/finance.smoke/.list-value→TC-FIN-0014/0015[FIN-VOUCHER-001,FIN-RECON-003]；dashboards/finance.smoke/.value→TC-FIN-0016/0017[FIN-DASHBOARD-008]；negative/e1-1-finance→TC-FIN-0018[FIN-VOUCHER-001]；reports/fin-period-close.smoke/.value→TC-FIN-0019/0020[FIN-CLOSE-005]；reports/fin-ar-ap-aging.smoke/.value→TC-FIN-0021/0022[FIN-RECON-003]；visual/fin-period-close-wizard.visual→TC-FIN-0023[FIN-CLOSE-005]；visual/gl-mapping-rule.visual→TC-FIN-0024[FIN-POSTING-002]。

**未标注裁定（合法未登记，WI-F4 反向缺口）**：fin budget-control / budget-rollforward-carryforward / budget-scenario / budget-vs-actual / cash-forecast / commitment-accounting / credit-facility(.interest) / expense-claim(.budget) / employee-advance(.cash-repay / .reverse) / intercompany(×2) / notes-payable(.fx-lifecycle) / reports fin-cash-flow / fin-income-statement / fin-balance-sheet（登记表无对应行，不虚构 id）；inv-landed-cost(.reversal)（无登记行）；sal-date-range-validation（通用查询校验，无对应行）。

## Deferred But Adjudicated

### 单元测试 TC 标记存量覆盖

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 836 个既有 Java 测试无 TC 标记 = 未登记合法状态，WI-F4 三向对账会将其如实列为测试缺口而非漏报；roadmap WI-F3 文本只要求"格式定义"，无 retrofit 要求。
- Successor Required: `yes`——重开事件：WI-F4 缺口清单产出后，若业务排期要求试点 3 模块单元测试侧追溯粒度，开后续计划按 `<Description>Test_TC_<MOD>_<NNNN>` 约定为 sal/inv/fin service 测试补 TC 标记（当时只需改名/加注释 + 重跑生成器，格式与校验器已就绪）。

### 非 pilot 域 flux spec 头标注

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: roadmap §3 明文 M1 仅试点 3 模块，其余 16 域"按模块排期"；格式与工具全量就绪，扩面是机械执行。
- Successor Required: `yes`——重开事件：roadmap 后续 milestone（M2 之后）排期其余模块标注时，按本计划 Phase 3 同式执行。
