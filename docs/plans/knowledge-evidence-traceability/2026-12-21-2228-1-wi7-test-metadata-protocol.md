---
status: active
mission: knowledge-evidence-traceability
work-item: M3-WI7
verify: [test-metadata, test-metadata-self-test, test-index, traceability, plan-status]
---

# 2026-12-21-2228-1 WI7 简单测试注记协议与工具

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M3 WI7（Java 侧 `@Feature`/`@TestCase`/`@CoversIssue`（共享注解放 module-common-test），flux 侧文件头 `feat:`/`tc:`/`issue:`；扫描器校验登记存在性与前缀一致；存量回溯已拆出：flux 归 WI13，Java 归 WI23–WI25）
> Related: `docs/architecture/test-annotation.md`（owner）· `docs/context/id-namespaces.md`（TC/FEAT/ISSUE 族）· `docs/architecture/registry-schema.md` · `docs/testing/test-cases.yaml`（WI6）· `docs/architecture/feature-coverage.md` · `docs/age-guides/plan-authoring-and-execution.md`

## Current Baseline

以 2026-12-21 实仓为准（命令可复跑）：

- **测试存量**：`src/test` 下 Java 测试文件 **854** 个（`module-*` 797 + `app-erp-all` 57）；`tests/e2e/flux/**/*.flux-spec.ts` **295** 个（45 个有 `feat:`/`tc:` 头）。
- **TC 登记表（WI6，commit `6ce755a79`）**：`docs/testing/test-cases.yaml` 45 条，全为 E2E；`test-index.json` 的 `unitTests` 仍为 0（Java 侧没有可提取的 TC）。
- **无测试注解码**：`module-common-test/src/main/java/app/erp/common/test/` 只有 harness/clock/stub 类，**没有 `@Feature`/`@TestCase`/`@CoversIssue` 注解类型**。
- **flux 头只认 feat/tc**：`tools/gen-test-index.mjs` 的 `parseFluxHeader` 只解析 `feat:`/`tc:`（:66-90），不认 `issue:`；test-index 条目无 issue 字段。
- **Java TC 提取只认 `_TC_` 类名**：`gen-test-index.mjs:55-66` 用类名约定还原 canonical id；`@TestCase` 注解不存在，也没有解析器。
- **common-test 依赖面**：`app-erp-common-test`（test scope）出现在 19 个 `erp-*-service`、19 个 `erp-*-web` 与 `app-erp-all` 的 pom 中（不是只有 service）。
- **roadmap 已按草案审查拆分并提交（commit `4af084be3`）**：WI7 收窄为协议与工具；新增 WI23/WI24/WI25 承担 854 个 Java 测试的存量注解回溯；flux 回溯仍归 WI13。roadmap 现为 25 个 work item（6 done），WI23–WI25 已入 `id-ledger.json`。
- **门禁基线**：`npm run check:traceability` exit 0（拆分提交后已复跑 id-lifecycle；拆分前一度因 WI23–25 未入账本而红，已由 `4af084be3` 消除）。

## Goals

- 在 `module-common-test` 定义 `@Feature`（可重复）、`@TestCase`（单值）、`@CoversIssue`（可重复）及其容器注解，`@Retention(SOURCE)`。
- `tools/gen-test-index.mjs`：flux 头支持可选 `issue:`（多值），test-index 条目增加 `issue` 字段；Java `unitTests` 同时从 `@TestCase` 注解提取（`_TC_` 类名为 legacy，两者冲突即错误）。
- 新建 `tools/check-test-metadata.mjs`：扫描 Java 注解与 flux 头，校验形状/登记存在性/MOD 前缀一致/重复/豁免冲突，并按文件输出 `annotated | exempt | uncovered` 三态；缺省 report-only（C4/C5），`--strict` 用于最终零缺口证明，`--paths` 用于批次证明。
- 新建 `docs/testing/test-exemptions.yaml`（路径/glob 键，不引入新 ID 族）与 `docs/architecture/test-metadata.md`。
- 接入 `package.json`；roadmap 拆分产生的 WI23–25 由 `check-id-lifecycle --update` 写入账本；全量聚合 exit 0。

### Decision 1 — 注解只承载"引用"，TC 编号仍只由登记表分配

简单测试只写代码 + 注解；`@TestCase`/flux `tc:` 引用 `docs/testing/test-cases.yaml` 的既有条目，绝不现场造 id。新测试需要新 TC 时先 `tools/alloc-test-case.mjs` 分配再引用（WI6 Decision 3）。备选"注解即分配"被否：与 WI6 模型冲突且无法防重号。

### Decision 2 — Java 注解形状与放置

- 定义于 `module-common-test/src/main/java/app/erp/common/test/annotation/`：`@Feature`、`@Feature.List`、`@CoversIssue`、`@CoversIssue.List`、`@TestCase`（共 5 个类型），`@Retention(SOURCE)`、`@Target(TYPE)`。
- 每个含测试方法（`@Test`/`@ParameterizedTest`/`@Nested`）的顶层测试类必须恰有一个 `@TestCase`、至少一个 `@Feature`；`@CoversIssue` 可选；`@Feature` 的 MOD 必须 = `@TestCase` 的 MOD。
- 非测试类（抽象类、`*Extension`、`*Harness`、`*Stubs`、无测试方法的 helper）不需要注解，由扫描器按"无测试方法"自动排除并计入 `non-test`（不是 uncovered）。
- `@Nested` 内部类不单独要求注解（继承外层 TC）。
- 理由：类级单 TC 与 flux "一文件一 TC" 同构、可机械校验。备选"方法级 TC"被否：会制造数百个无独立证据的 id。

### Decision 3 — 扫描面与三态口径

扫描面 = `module-*/**/src/test/**/*.java` + `app-erp-all/src/test/**/*.java` + `tests/e2e/flux/**/*.flux-spec.ts`。逐文件分类：`annotated`（有合法注解/头）、`exempt`（命中豁免登记表）、`non-test`（Java 无测试方法）、`uncovered`（其余）。`uncovered` 在缺省模式只报告（exit 0），`--strict` 时 exit 1。结构违规（坏注解、未登记 id、前缀不一致、重复 TC、豁免与注解冲突、同一文件多 TC）任何模式都 exit 1。

### Decision 3b — 豁免登记表不是 ID 族

`docs/testing/test-exemptions.yaml`（`schema: test-exemption-registry/v1`）条目以文件路径/glob 为键：`pattern`、`reason`、`owner`、`closing-condition`、可选 `expires`；不引入 `EXEMPT-*` 编号。工具展开 glob 并报告计数；pattern 命中已注解文件 = 冲突 exit 1；`closing-condition` 不得为"历史遗留"式（C9）。

### Decision 4 — `issue:` 头可选、多值，登记存在性待 WI14

flux 头：出现任一键则 `feat:`+`tc:` 必填；`issue:` 可选，语法 `issue: [ISSUE-<MOD>-<NNNN>, ...]`（csv 方括号，与 feat 同形）；MOD 仍必须在前缀表内，只是不要求等于 tc 的 MOD（issue 可跨模块）。`@CoversIssue("ISSUE-...")` 同语法。ISSUE 登记表（WI14）落地前只校验语法，落地后升级为存在性校验（Deferred）。备选"issue 也要求前缀 = tc MOD"被否：issue 天然跨模块。

### Decision 5 — 退出码：缺省 report-only，`--strict` 才是零缺口证明

C4 规定覆盖缺口 report-only exit 0，C5 规定未登记测试合法；因此缺省 `check:test-metadata` 永远 exit 0（只报三态计数），`--strict`（`check:test-metadata:strict`）在 uncovered > 0 时 exit 1，供 WI13/WI23–WI25 的批次与最终零缺口证明使用，**不接入共享聚合**。结构违规两模式都 exit 1。`--paths <glob...>` 过滤扫描面以支撑批次证明；`--json`、`--self-test`（≥10 类故障注入 + 绿色 fixture）必备。

### Decision 6 — 存量回溯的归属：flux 归 WI13，Java 归 WI23–WI25

WI7 不再承担存量回溯（草案审查裁定：与 WI13 重复、且 854 个 Java 文件超出单次交付面）。WI7 只交付协议、注解、扫描器、豁免机制与文档；WI23–25 按模块批次回溯 Java，WI13 回溯 flux。本计划的验收不要求任何测试被注解。

## Non-Goals

- 不做存量回溯、不注解任何测试文件（WI13/WI23–WI25）。
- 不写复杂业务用例文档（WI8）。
- 不执行测试（`mvn test` 全量），不建 E2E 运行/录屏/报告（WI10–WI13），不建 ISSUE 登记表（WI14）。
- 不改业务代码、不改 ORM/契约、不改任何模块 pom（注解定义只在 module-common-test main 内，回溯时才需要 import）。
- 不解决 feature-coverage 缺口（report-only）。
- 不重编号既有 TC，不改 `test-cases.yaml` 内容。

## Task Route

- Type: `implementation-only change`（注解定义 + 测试元数据扫描工具 + 豁免登记表 + 文档；不改运行时行为）
- Owner Docs: `docs/architecture/test-annotation.md` · `docs/architecture/test-metadata.md`（新建）· `docs/context/id-namespaces.md` · `docs/testing/index.md` · `docs/architecture/registry-schema.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）无测试注记方法；Nop 后端开发 skill 不在本会话目录。实现阶段 `Skill: none`；交付提交阶段 `Skill: git`。

## Infrastructure And Config Prereqs

- Node.js + `tools/vendor/js-yaml.mjs`；Java 17 编译链（nop-ib 或 Maven）。
- 编译检查：`~/nop-ib/bin/ib-run check --paths module-common-test/src/main/java/app/erp/common/test/annotation --json`；服务不可达时回退 `mvn -q -pl module-common-test test-compile -DskipTests` 并记录理由。
- 回滚：`git checkout -- package.json docs/architecture/test-annotation.md docs/context/id-namespaces.md docs/architecture/registry-schema.md docs/testing/index.md docs/testing/test-index.json docs/context/doc-registry.yaml docs/logs/2026/12-21.md` 并删除注解定义、`check-test-metadata.mjs`、`test-exemptions.yaml`、`test-metadata.md`（该文档登记为 `DOC-0369` 并已入账本；账本 append-only，条目去留单独裁定，不随文档回滚）。

## Phase 1 — 注解类型与 test-index 扩展

Targets: `module-common-test/src/main/java/app/erp/common/test/annotation/`, `tools/gen-test-index.mjs`, `docs/testing/test-index.json`
Skill: none

- [x] Add: 5 个注解类型（Decision 2），javadoc 说明，`@Retention(SOURCE)`/`@Target(TYPE)`。
- [x] Add: `gen-test-index.mjs` 解析 flux `issue:` 键并输出 `issue: []`（复用其导出的 `parseFluxHeader`，不另写解析器）；Java `unitTests` 同时从 `@TestCase`/`@Feature` 提取为 `{file, className, tc, feat:[...]}`（`check-feature-coverage.mjs:130` 消费 `unitTests[].feat`）；`scanUnitTests` 的路径过滤从 `/module-/` 扩到 `app-erp-all`。
- [x] Decision: Java 提取协议写死：注解值只接受字符串字面量（常量/数组/表达式 = 结构错误）；`className` = 源文件 package + 顶层类名；`@Nested` 内部类归外层 TC；`_TC_`-only 为 legacy 合法（报告计数）、两者并存时必须一致（不一致 exit 1）、都没但有测试方法 = uncovered；同一 TC 出现在多文件 = exit 1；`@Feature` 集合必须等于登记表该 TC 的 `features`（与 flux 同规则）。决策记录于 `docs/architecture/test-metadata.md` §10。
- [x] Proof: `npm run check:test-index` exit 0（再生成幂等）；nop-ib/Maven 编译 module-common-test exit 0；`node tools/gen-test-index.mjs --self-test` exit 0。

Exit Criteria:

- [x] 注解可编译；`issue` 字段进入 test-index（45 条全空数组），`unitTests` 仍为 0（无注解测试）、每条含 `feat` 字段，生成器幂等。
- [x] 生成器自检覆盖新键/冲突类。

## Phase 2 — 扫描器、豁免登记表与文档

Targets: `tools/check-test-metadata.mjs`, `docs/testing/test-exemptions.yaml`, `docs/architecture/test-metadata.md`, `docs/architecture/test-annotation.md`, `docs/context/id-namespaces.md`, `docs/testing/index.md`, `docs/architecture/registry-schema.md`, `package.json`
Skill: none

- [x] Add: `check-test-metadata.mjs`（Decision 3/5）：Java 注解与 flux 头扫描、三态分类、登记存在性（复用 `check-id-lifecycle.mjs` 的 `parseSpecDoc`/`parsePrefixes` 与登记表读取，不复制第三份正则）、前缀一致、重复、豁免展开与冲突、`--report`（缺省）/`--strict`/`--paths`/`--json`/`--self-test`。
- [x] Add: `test-exemptions.yaml`（信封 schema + 空条目列表）并在 `registry-schema.md` kind 表登记 `test-exemption-registry/v1`（excluded：非 ID 登记表）；`test-metadata.md`（注解协议、三态、豁免政策、批次方法、退出码、与 WI13/WI23-25 的边界）；`test-annotation.md` 增 `issue:` 与 Java 注解章节，并把 §3「零存量改造」的旧立场改为显式反转说明（存量回溯归 WI13/WI23–25）；`id-namespaces.md` TC/FEAT/ISSUE 承载面与 `docs/testing/index.md` 指针同步。
- [x] Add: `package.json` 增 `check:test-metadata`（report）、`check:test-metadata:strict`、`check:test-metadata:self-test`；report 与 self-test 接入 `check:traceability`，strict 不接入。
- [x] Proof: `npm run check:test-metadata` exit 0 并给出实仓三态计数（实测：Java 854 = annotated 0 + exempt 0 + non-test 90 + uncovered 764；flux 295 = annotated 45 + uncovered 250。计划原预期 93/761 只按 `@Test`/`@ParameterizedTest` 计，未含 jqwik `@Property` 的 3 个文件，故以实测为准）、`npm run check:test-metadata:self-test` exit 0、`npm run check:test-metadata:strict` exit 1 且列出 uncovered（证明 strict 有效，不是接入门禁）。

Exit Criteria:

- [x] 自检逐类故障被精确抓出；绿色 fixture 零误报。
- [x] report 模式 exit 0，strict 模式在存在 uncovered 时 exit 1，`--paths` 可缩小证明面。
- [x] 豁免登记表空列表合法且被工具解析。

## Phase 3 — 接线、WI 账本、全量门禁与收口

Targets: `docs/logs/2026/12-21.md`
Skill: git

- [x] Proof: 账本已含 WI23–WI25（拆分提交 `4af084be3` 写入），`npm run check:id-lifecycle` exit 0；本计划不再改账本（`DOC-0369` 是 `test-metadata.md` 登记带来的唯一新增 DOC 条目，由 `--update` 写入，不涉及 WI 拆分）。
- [x] Add: 每日开发日志顶部收口条目：注解协议、test-index 扩展、扫描器/豁免机制、WI7 拆分裁定、验证状态。
- [x] Proof: `npm run check:traceability` 全量 exit 0；单跑 `npm run check:test-metadata`、`:self-test`、`npm run check:test-index`、`npm run check:id-lifecycle` 留证据。
- [x] Follow-up: `## Deferred But Adjudicated` 每条带 owner 与重开触发。

Exit Criteria:

- [x] `npm run check:traceability` exit 0（全量）；账本含 WI23–WI25 且无本计划新增的未入账 id。
- [x] `docs/logs/2026/12-21.md` 有条目；`node tools/plan-status.mjs --check <本计划>` 通过。

## Execution

- Executor: wi7-executor

## Draft Review Record

- dispatch review #review-20261221T2230-2026-12-21-2228-1-wi7-test-metadata-protocol-1-a6c9e34f to wi7-reviewer
- 2026-12-21：iteration 1，共识 reject #review-20261221T2230-2026-12-21-2228-1-wi7-test-metadata-protocol-1-a6c9e34f
  - blocking 计数：Phase 3–5 批次和 = 760 ≠ 797；md 37 个测试类不在任一 Targets（:17 vs :121/:136/:149）。
  - blocking 范围：全仓 src/test Java = 854（app-erp-all 另有 57 个，48 个含 @Test，且其 pom 已依赖 common-test）；计划只扫 module-*，却声称「每条测试」（:17/:30/:166）。
  - blocking 重复：Phase 2 的 295 flux 全量回溯正是 WI13 的交付（roadmap:37），且 WI13 依赖 WI10、WI10 依赖 WI7，形成回路（roadmap:124-127）。
  - blocking 投影：`gen-test-index.mjs` 只从 `_TC_` 类名取 unitTests（tools/gen-test-index.mjs:55-66）；计划未让它解析 `@TestCase`，713 个含 @Test 的 Java 类对 test-index / feature-coverage / check-test-registry 仍不可见。
  - blocking 退出码：Decision 5 缺省 uncovered exit 1 与 C4「覆盖缺口 = report-only exit 0」、C5「未登记不是违规」冲突（roadmap:194/:198）；Phase 1 即接入 check:traceability 会长期红灯，违反 C9（roadmap:219）。
  - blocking 可验证性：各批 Proof「本批 uncovered = 0」无 CLI 支持；Decision 5 只有 --report/--json/--self-test，无路径过滤（:65/:128/:142/:155）。
  - blocking 基线：common-test 的 test scope 依赖不止 19 个 service pom——19 service + 19 web + app-erp-all 均有（:21 不准确）。
  - blocking 尺寸判断：713 个含 @Test 的 Java 类各需一次 TC 分配 + 登记 + 改文件（797 中 84 个无 @Test），再加 295 flux；单 plan pass 不可执行，应拆分 roadmap 工作项（协议/工具、Java 回溯批次；flux 回溯归 WI13）。
  - non-blocking：`@Feature`/`@CoversIssue` 为 `@Repeatable`，必须另定义容器注解（实际 5 个类型，不是 3 个）；嵌套类/继承测试方法/每文件多顶层类/跨模块 feature/无匹配 FEAT 时的 pending 出口未定义。
  - non-blocking：`_TC_` 与 `@TestCase` 双写未裁定；test-annotation.md:59 明说存量零改造，本计划反转为全量回溯却未记录推翻理由。
  - non-blocking：ISSUE「MOD 不限」与 id-namespaces ISSUE 行「MOD ∈ 前缀表」歧义；`issue:` 头的多值语法未写。
  - non-blocking：Phase 1 Proof 残留 `?` 及「如期报告」「按需补依赖」等模糊词（:98/:127），违反 anti-slacking。
  - non-blocking：owner-doc 更新未落到 Targets：id-namespaces.md（TC 载体加 `@TestCase`）、docs/testing/index.md（test-exemptions 新品）。
- dispatch review #review-20261221T2245-2026-12-21-2228-1-wi7-test-metadata-protocol-2-e5b7c140 to wi7-reviewer
- 2026-12-21：iteration 2，共识 reject #review-20261221T2245-2026-12-21-2228-1-wi7-test-metadata-protocol-2-e5b7c140
  - blocking 基线：实测 `npm run check:traceability` 现在 exit 1（check-id-lifecycle：WI23/WI24/WI25 active id 未入账本），Current Baseline :24 仍写 exit 0。
  - blocking 冷启动：roadmap 拆分只在未提交工作区（HEAD 22 个 WI，工作区 25 个）；计划 :23 依赖该状态，却没有任何 Phase 负责这次 roadmap 编辑，Phase 3 的 `check-id-lifecycle --update` 在干净检出上是 no-op。
  - blocking 投影范围：`gen-test-index.mjs` 的 Java 扫描过滤 `/module-`（scanUnitTests），而 Decision 3 :48 的扫描面含 `app-erp-all` 57 个文件；`@TestCase` 提取必须同步扩到 app-erp-all，否则 WI25 的 TC 不进 unitTests，`check-test-registry` 会把它们报成「已登记未实现」。
  - blocking 投影字段：`check-feature-coverage.mjs:130` 读 `unitTests[].feat`，计划只从 `@TestCase` 取 tc，未裁定 `@Feature` → `unitTests.feat`；Java TC 将无特性归属。
  - blocking 期望计数：:109 写 uncovered = 854 Java + 250 flux；Decision 2/3 把 93 个无测试方法的 Java 文件记为 `non-test`，实际应为 761 Java + 250 flux = 1011（854 中 761 个含 @Test）。
  - blocking 协议精度：`@TestCase`/`@Feature` 的源码解析规则未定义（字符串字面量 vs 常量、className 来源、嵌套类、`_TC_`-only/both/neither、跨文件重复 TC、`@Feature` 集合是否必须 = 登记表 features）。WI23–25 冷启动无法执行。
  - non-blocking：Phase 2 Targets 未含 `id-namespaces.md` 与 `docs/testing/index.md`（Task Route :78 与回滚 :85 却列了）；`registry-schema.md` 也未记录 `test-exemption-registry/v1`。
  - non-blocking：`--strict` 口径（:60「只用于 WI25/WI13」）与 WI23/WI24「批末零 uncovered」+ `--paths` 批次证明冲突；建议写「strict 不进共享聚合，回溯批次可用」。
  - non-blocking：`check-test-metadata` 应复用 `gen-test-index.mjs` 已导出的 `parseFluxHeader`（扩展 issue 后），避免第二份头解析。
  - non-blocking：Decision 4「MOD 不限」仍与 id-namespaces ISSUE 行「MOD ∈ 前缀表」歧义；应写「须在前缀表，只不要求 = tc MOD」。
  - non-blocking：`_TC_` 与 `@TestCase` 双写关系未裁定（:41 要求每类有 @TestCase；test-annotation.md §3 又把 `_TC_` 当合法载体）。
  - non-blocking：test-annotation.md:59「零存量改造」的推翻说明未出现在 Phase 2 清单中。

- dispatch review #review-20261221T2250-2026-12-21-2228-1-wi7-test-metadata-protocol-3-1d6f8a05 to wi7-reviewer
- 2026-12-21：iteration 3，共识 pass #review-20261221T2250-2026-12-21-2228-1-wi7-test-metadata-protocol-3-1d6f8a05

## Verification

- payload d8f9ff894cab036c31831c3235a64a892e68dbbce675f0582aaafdc51c421b81 base=897bc85e59acb7eaca00023b683c33af86c4bc80 paths=["docs/context/doc-registry.yaml","docs/context/id-ledger.json","docs/context/id-namespaces.md","docs/architecture/registry-schema.md","docs/architecture/test-annotation.md","docs/architecture/test-metadata.md","docs/logs/2026/12-21.md","docs/plans/knowledge-evidence-traceability/2026-12-21-2228-1-wi7-test-metadata-protocol.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","docs/testing/index.md","docs/testing/test-exemptions.yaml","docs/testing/test-index.json","module-common-test/src/main/java/app/erp/common/test/annotation/CoversIssue.java","module-common-test/src/main/java/app/erp/common/test/annotation/Feature.java","module-common-test/src/main/java/app/erp/common/test/annotation/TestCase.java","package.json","tools/check-test-metadata.mjs","tools/gen-test-index.mjs"]
- pass test-metadata 20261221T2328 exit=0 payload=d8f9ff894cab036c31831c3235a64a892e68dbbce675f0582aaafdc51c421b81
- pass test-metadata-self-test 20261221T2328 exit=0 payload=d8f9ff894cab036c31831c3235a64a892e68dbbce675f0582aaafdc51c421b81
- pass test-index 20261221T2328 exit=0 payload=d8f9ff894cab036c31831c3235a64a892e68dbbce675f0582aaafdc51c421b81
- pass traceability 20261221T2329 exit=0 payload=d8f9ff894cab036c31831c3235a64a892e68dbbce675f0582aaafdc51c421b81
- pass plan-status 20261221T2330 exit=0 payload=d8f9ff894cab036c31831c3235a64a892e68dbbce675f0582aaafdc51c421b81

## Closure

- dispatch audit #audit-20261221T2340-2026-12-21-2228-1-wi7-test-metadata-protocol-1-7a1c5e90 to wi7-auditor
- accepted #audit-20261221T2340-2026-12-21-2228-1-wi7-test-metadata-protocol-1-7a1c5e90: WI7 protocol, annotations, scanner, exemption registry and docs verified against the live repo; every required gate green, counts 854/295 match, strict red by design, payload reproduces payload=d8f9ff894cab036c31831c3235a64a892e68dbbce675f0582aaafdc51c421b81 ownership=whole-files

## Deferred But Adjudicated

### ISSUE 登记表未交付，`issue:`/`@CoversIssue` 只校验语法

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: ISSUE 登记表由 WI14 交付；本计划不虚构 issue。
- Successor Required: `yes`（WI14）
- Reopen Trigger: WI14 登记表落地时，把存在性校验接进 `check-test-metadata`。

### 存量回溯（flux / Java）

- Classification: `watch-only residual`
- Why Not Blocking Closure: 已按草案审查拆分为 WI13（flux）与 WI23–WI25（Java）；本计划只交付协议与工具。
- Successor Required: `yes`（WI13、WI23、WI24、WI25）
- Reopen Trigger: 各回溯 WI 启动时。

### 豁免条目的关闭

- Classification: `watch-only residual`
- Why Not Blocking Closure: 每条豁免都有 owner + closing-condition，是待办而非基线（C7/C9）。
- Successor Required: `yes`（逐条 owner 列在 `test-exemptions.yaml`）
- Reopen Trigger: 各条 closing-condition 成立时。
