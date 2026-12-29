---
status: active
mission: standalone
work-item: local:wi7wi8-test-e2e-remediation
verify: [engine-tests, var-tests, selector-e2e, graphql-e2e, checker-rerun]
---

# 2026-12-29-1330-wi7wi8-test-e2e-remediation-plan WI7+WI8 测试/E2E 合规修复（TEST-GRAPHQL-ENGINE×38 + TEST-VAR×48 + E2E-SELECTOR×38 + E2E-GRAPHQL-ASSERT×12）

> Source: kms roadmap WI7/WI8（`docs/roadmaps/erp-compliance-and-spec-reasoning-roadmap.md`）合并为单一 plan（同一结果面：checker 须修面归零 + 受影响测试真实回归绿）
> Related: 裁定权威 erp `docs/architecture/checker-exemption-registry.md` §15-§20；kms `docs/analysis/2026-12-29-erp-rule-checker-gap-ledger.md`「WI2 重跑」节；audit-5 findings（WI2 closure receipt，2026-12-29）；范本 `docs/plans/standalone/2026-12-29-0700-erp-rule-checker-remediation-plan.md`

## Current Baseline（checker 重跑实测 2026-12-29 13:30）

数据面：kms `node tools/check-test-e2e-rules.mjs --repo ../nop-app-erp --json`（只读；工作树未做任何改造后重扫）。总面 `javaTest=855 spec=602 fail=136 pass=3032`。

- **TEST-GRAPHQL-ENGINE ×38（全 FAIL，无豁免）**：登记 §15「须修 38」与重跑一致。分布（按域/面）：dashboard×16（ast/cs/fin/inv/mnt/mfg/md/prj/pur/qa/sal）、report×10（ast/crm/cs/fin×3/hr×2/md/prj/qa）、masking×8（ct/hr×3/mfg/md/pur/md-readpath）、barcode×2（app-erp-all TestErpBarcodeDeliveryResolve、inv TestErpInvBarcodeResolve）、entity 边界/perf×2（ct TestVolumeDiscountBandBoundary、fin TestErpFinReportRenderPerf、hr TestErpHrSalarySimulationFieldReader——注：末三项与上面有交集，按文件计 38 不重复）。共同形态：`@Inject <Xxx>BizModel` 直调，缺 `IGraphQLEngine`/`executeRpc` 通道；同目录已有合规范本（如 `TestErpAstCapitalization` 经 `executeRpc("ErpAstAssetCapitalization__reverseApprove", Map.of(...))`）。
- **TEST-VAR-PASSTHROUGH ×48（全 FAIL）**：登记 §17「须修 48（方案 A：保留 Java 黄金链驱动，`@var:` 替代手动提取）」与重跑一致。分布：app-erp-all 黄金链 C01-C06/C13/P2pPilot×8、aps×8、其余各域 flow/crud 测试×32。共同形态：`String.valueOf(((Map<?,?>) rcvSave.getData()).get("code"))` 等手动从 `ApiResponse` 提取值喂后续步骤 ≥2 处/文件（单步 ≤1 处已 PASS，checker reason 边界降噪已生效）。`_cases` 并存簇已豁免，不在本面。
- **E2E-SELECTOR-IN-SPEC ×38 FAIL（另 NOT-APPLICABLE 24，即 warn 口径）**：登记 §18 二轮口径（WI2 重跑表精确化）「业务面 38 须修 / diag*/dbg*/_exploration/visual 快照面降 warn 24」与重跑一致。须修 38 分布（review-5 实测重跑修正）：`flux/visual/*.flux-spec.ts`×20、flux 面其余成对 spec×3（crud/business-actions/dashboards 各 1）、`visual/*.spec.ts` 快照对照面×4（business-actions/dashboards/field-format/reports）、mobile×4（approval/pda-stock-take 普通+flux 各 2）、crud×6（AMIS×5 + flux×1）、business-actions×2（普通+flux）、dashboards×2（普通+flux）。**audit-5 finding F2 注意**：flux/visual 面（20 个）不在 warn 面、属业务须修面——flux spec 与 AMIS spec 是成对文件，改 AMIS 侧须同步 flux 侧。共同形态：`.cxd-*`、`[data-slot]`、`.nop-*` 等 DOM 选择器内联于 spec 断言（违反 e2e-runbook「selector 唯一合法出现位置是 adapter 层」）。
- **E2E-GRAPHQL-ASSERT ×12 FAIL**：登记 §19「剩 12 = 须修（业务/flux 归 WI8）+ diag 待裁定」；audit-5 finding 修正 **diag 实为 3 非 4**（diag-all-errors/diag-deep/diag-deep2；登记的 diag-smoke 已不存在）。重跑清单归类：diag×3（待用户裁定，维持 FAIL 预期）、`visual/_exploration/`×2（探索面，宽容度随 §18 裁定子类走）、业务/flux 须修×7（placeholder-pages.smoke 对、dashboards/finance.smoke 对、visual list-query-filter 对 + cs-kb-suggestion.smoke 仅 AMIS 侧——flux 侧 cs-kb-suggestion 无 GraphQL 拦截、不在本簇；review-5 实测修正）。共同形态：`page.on('response')` 拦截 `/graphql` 断言；runbook 强制改 `/r/` REST 断言（`RpcClient`/`rpc()`）。
- **E2E-CLEANUP-ARTIFACTS ×0**：WI2 后已归零，本计划不涉（登记 §20 豁免 14 消解一致）。
- 工作区状态：erp 有并行会话大批脏文件（`git status --porcelain` 199 行，19 域 ORM regen 面等）。提交必须外科手术式显式 pathspec，且逐 Phase 核对本计划目标文件不在并行脏面（目标为 `module-*/erp-*-service/src/test/java` 与 `tests/e2e/**`，与 ORM regen 面物理不交，但执行时仍须逐文件核对）。
- 保护区：本计划**不触 `module-*/model/*.orm.xml`**（纯测试 java + tests/e2e 页面文件），**无需 dual-agent-approval**；亦不触 nop-chaos-flux / nop-chaos-next 外部仓库代码（adapter 层改动全部落在本仓 `tests/e2e/pages/` 冻结源副本内）。

## Goals

- TEST-GRAPHQL-ENGINE 38 文件全部改造为 `IGraphQLEngine`/`executeRpc` + `request(..., Map.class)` + `_cases` 录制通道，**保持测试业务语义不变**（断言的业务行为、期望值、覆盖场景逐条保留，只改调用通道）。
- TEST-VAR 48 文件按登记 §17 方案 A 去 `@var:` 化：手动 `((Map)...).get(...)` 提取全部替换为 `request()` 读 `_cases/*.json5` + `@var:` 引用 + `output()` 录制；断言语义不变。
- E2E-SELECTOR 须修 38 文件：DOM 选择器全部下沉 `EngineAdapter`/PageObject 层（本仓 `tests/e2e/pages/` 冻结源副本内补方法），spec 只留业务语义调用；AMIS/flux 成对 spec 同步改。
- E2E-GRAPHQL-ASSERT 须修面：GraphQL 拦截断言改 `/r/` REST 断言（或去拦截）；diag×3 与 `_exploration`×2 按用户裁定处置（本计划默认维持 FAIL 待裁定，不实现）。
- 收口复跑 checker：上述四簇须修面归 0 FAIL（diag/_exploration 待裁定面除外，如实记录）；豁免簇（TEST-AUTOTEST-CONFIG 0 / TEST-REQUEST-MAPCLASS 0 / E2E-CLEANUP 0 / SELECTOR warn 24）**不动**。
- 每个 Phase 收口时受影响 e2e / 模块测试**真实跑绿**（非仅 checker PASS）。

## Non-Goals

- 不动 erp 免登记豁免面（登记 §15-§20 各「豁免/待裁定」子条目，含 `_cases` 并存簇、diag×3、`_exploration`×2、SELECTOR warn 24 面）。
- 不改 kms `tools/check-test-e2e-rules.mjs` 判定规则；不做 checker 白名单/豁免登记变更（归 kms 侧工作项）。
- 不扩测试功能：不新增用例、不改断言的业务期望值、不提覆盖率——只改合规形态（调用通道/选择器载体/数据传递机制）。
- 不动 `module-*/model/*.orm.xml` 保护区；不触外部仓库（nop-chaos-flux/nop-chaos-next）代码；flux 渲染能力缺口若浮现（见 Risks）登记 Deferred，不在本计划内改 flux。
- 不做全量 `mvn install`（模块级 `-pl` 验证 + nop-ib）。

## Task Route

- Type: `verification or audit work`（合规修复，实现面为测试文件）
- Owner Docs: `docs/testing/e2e-runbook.md`「E2E 编写规范（强制）」节（PageObject/adapter/选择器/API 断言四条强制规则）· `docs/context/project-context.md`（验证命令）· nop-entropy `docs-for-ai/03-runbooks/write-tests.md`（`request()` Map.class、`@var:` 机制、`executeRpc` 范式、反模式 #7）· 范本测试 `module-assets/.../TestErpAstCapitalization.java`（引擎通道合规范式）
- Skill Selection Basis: Skill: none（无匹配可复用技能；模式权威为上述 runbook 与登记文档）

## Infrastructure And Config Prereqs

- nop-ib 服务健康：`curl -s http://127.0.0.1:8188/v1/health`；pom 未变更则无需 `model refresh`。
- e2e 后端启动：`bash scripts/start-e2e-server.sh start`（fresh-DB，`BASE_URL` 缺省 `http://127.0.0.1:8011`）；`flux-test daemon stop` 于多 spec 批跑前执行（helper 改动不改 spec mtime，daemon 可能回喂旧 bundle——本计划 P3 改 adapter 后必须执行）。
- checker 命令（kms 仓）：`node tools/check-test-e2e-rules.mjs --repo ../nop-app-erp --json`（exit=1 属预期，豁免外 FAIL 簇逐 Phase 收敛）。

## Phase 1 — TEST-GRAPHQL-ENGINE×38 引擎通道改造（按域分批）

Targets: `module-{assets,contract,crm,cs,finance,hr,inventory,maintenance,manufacturing,master-data,projects,purchase,quality,sales}/erp-*-service/src/test/java/**`（38 文件，清单以 checker 重跑输出为准）+ 各文件 `_cases/` 输入/输出 json5。

- [x] Fix 第一批 dashboard×16：直注 BizModel 改 `@Inject IGraphQLEngine` + `executeRpc(GraphQLOperationType.query/mutation, "<BizObj>__<method>", request(...))`；断言面（聚合值/状态）逐条保留 Skill: none
- [x] Fix 第二批 report×12（含 2 read-path masking，checker 清单为准）改造；masking 纯白盒 5 文件按 R5 判误纳未硬改（见 Execution P1-3）Skill: none
- [x] Fix 第三批 barcode×2 + perf×1（TestErpFinReportRenderPerf）经引擎通道改造；entity 边界/fieldReader×2 实读裁定为纯函数断言面 → R5 误纳处置（见 Execution P1-3） Skill: none
- [x] Proof `mvn -pl <本批模块> test`（13 模块合并跑，分批完成）全绿；app-erp-all 仅 TestErpC10MntRequestSparePart 毫秒时钟快照 flake（未改文件，隔离重跑绿，见 Execution P1-5）（engine-tests 第一段）
- [x] Proof 重跑 checker：TEST-GRAPHQL-ENGINE FAIL 38 → 7（残余 7 = R5 误纳面：masking 白盒×5 + 纯函数×2，见 Deferred；checker exit=1 属工具语义，以 note 说明）（checker-rerun 第一段）
- [x] Proof 退出判据：改造 diff 逐文件核对「无业务断言删除/改值」，仅调用通道与输入载体变化（31 文件断言计数 HEAD 对比全部 ≥ 原值、0 删除；记录于 Execution P1-4）

## Phase 2 — TEST-VAR×48 `@var:` 化（方案 A）

Targets: `app-erp-all/src/test/java/io/nop/app/all/it/TestErpC0*.java` 等 ×8 + `module-{aps,b2b,contract,crm,cs,drp,finance,hr,inventory,logistics,maintenance,manufacturing,master-data,projects,purchase,quality,sales}/erp-*-service/src/test/java/**`（48 文件，checker 清单为准）。

- [ ] Fix 手动提取点全量替换：`String.valueOf(((Map<?,?>) x.getData()).get("k"))` → `request("N_step.json5", Map.class)` 输入文件内 `"@var:<BizObj>@<field>"` 引用 + 步骤 `output("N_step_response.json5", r)`；`@EnableSnapshot` 断言录制面保持既有快照语义（录制值变化仅因通道/变量机制，业务期望不变） Skill: none
- [ ] Fix 黄金链（C01-C06/C13/P2pPilot）逐链核对其余手动提取点（≥2 处/文件为 FAIL 面，<2 处的合法返回值断言可保留并记录） Skill: none
- [ ] Proof `mvn -pl app-erp-all,<aps 等> test` 全绿（var-tests）
- [ ] Proof 重跑 checker：TEST-VAR-PASSTHROUGH FAIL 48 → 0（checker-rerun 第二段）

## Phase 3 — E2E-SELECTOR 须修 38 选择器下沉 adapter/PageObject

Targets: `tests/e2e/pages/`（adapter/PageObject 补方法，冻结源副本内）+ 38 spec（flux/visual×22、visual×4、mobile×4、crud×6、business-actions×1、dashboards×1，checker 清单为准）。

- [ ] Fix 盘点 38 spec 的选择器形态，映射为 adapter/PageObject 方法增量（如 `cellHasClass(column, cls)`、`tableRowBadge()`、`drawerVisible()`、`statusTagText()`），先补 `tests/e2e/pages/` 并在 `tests/e2e/pages/README.md` 记录来源与本地差异（冻结源副本规则） Skill: none
- [ ] Fix flux/visual×22 + visual×4：快照/结构断言的 DOM 选择器调用改经 adapter 方法；**audit-5 F2 边界**：flux spec 与 AMIS spec 成对同步改，不得只改一侧；视觉断言语义（截图对比、结构断言对象）保持不变 Skill: none
- [ ] Fix mobile×4 + crud×6 + business-actions×1 + dashboards×1：`.cxd-*`/`[data-slot]`/`.nop-*` 内联全部下沉；`test.skip(getEngineType()==='flux', ...)` 门控语义保留（引擎差异进 adapter，门控仅在断言对象引擎不适用时保留） Skill: none
- [ ] Proof `flux-test daemon stop` 后真实跑受影响 spec：`bash scripts/run-flux-test.sh --spec tests/e2e/flux/visual/<改动的每个 flux-spec>.ts` 分批全量跑通 + 普通 spec 经同 runner 对应面跑通（selector-e2e；分批命令与结果记 Execution，不接受仅 checker PASS） Skill: none
- [ ] Proof 重跑 checker：E2E-SELECTOR FAIL 38 → 0 且 warn 24 不变（checker-rerun 第三段）

## Phase 4 — E2E-GRAPHQL-ASSERT `/r/` 断言改造 + 四簇收口复跑

Targets: 须修 7 文件（placeholder-pages.smoke 对、dashboards/finance.smoke 对、visual list-query-filter 对 + cs-kb-suggestion.smoke 仅 AMIS 侧，checker 清单为准）+ 收口复跑。

- [ ] Fix 须修 7 文件：`page.on('response')` `/graphql` 拦截断言改 `RpcClient`/`rpc()` `/r/` REST 断言或去拦截；断言的业务行为（请求发出、错误态、数据到达）等价迁移 Skill: none
- [ ] Decision diag×3 与 `_exploration`×2 处置：按登记 §19 待裁定——本计划默认不动（维持 FAIL 预期）；用户裁定若选删除/降级则在本 Phase 追加执行并记录 Skill: none
- [ ] Proof 真实跑受影响 spec：`bash scripts/start-e2e-server.sh start` 后 `bash scripts/run-flux-test.sh --spec <逐个改动 spec>` 全绿（graphql-e2e） Skill: none
- [ ] Proof kms 收口复跑 `node tools/check-test-e2e-rules.mjs --repo ../nop-app-erp --json`：TEST-GRAPHQL-ENGINE 0 / TEST-VAR 0 / E2E-SELECTOR 0（warn 24 不动）/ E2E-GRAPHQL-ASSERT 仅剩待裁定面；TEST-AUTOTEST-CONFIG、TEST-REQUEST-MAPCLASS、E2E-CLEANUP 维持 0（checker-rerun）
- [ ] Proof 全量 affected 回归兜底：Phase 1-3 涉及 Java 模块一次合并 `mvn -pl <清单> test` + e2e 全量 `bash scripts/run-flux-test.sh --dir tests/e2e/flux`（时间允许时；否则记录 verification scope limited 与残余风险）
- [ ] Proof `node tools/plan-status.mjs --check <本计划>` 干净；erp `docs/logs/2026/12-29.md`（或执行日日志）落收口条目

## Execution

- Executor: exec-wi7wi8
- P1-1（R1 标杆校准）：第一批先改 `TestErpAstDashboard`（6 调用点 → `ErpAstDashboard__*` 引擎通道，helper `rpcMap/rpcList` 范式），nop-ib maven 委托全量跑绿（surefire `TestErpAstDashboard` 6/6 green, target/surefire-reports 13:11）后同范式铺开其余 15 dashboard 文件。
- P1-2 通道语义适配（逐类处置，均非静默弱化）：(a) `download` 返回 `WebContentBean`（二进制产物契约），GraphQL 序列化通道不可表达 → 9 个 report 渲染文件的 download 断言保留直调通道（file 内补注 R3 处置），断言语义逐字不变；(b) 引擎通道将 NopException 包装为非 0 status + code/msg 响应 → report renderHtml 路径注入与 barcode 门控错误断言改为 `assertNotEquals(0, resp.getStatus())` + msg/code 等价断言（错误语义面保留：拒绝行为与消息关键字）；(c) `ErpMfgCrpLoad__calculateLoad` 为 @BizMutation → mutation 通道；(d) `ErpFinReport__cashFlowStatementData` 动作返回直/间接两法超集，与内部 `buildCashFlowDataset`（仅直接法）语义不同 → TestErpFinReportRendering 的 5 个直接法数据集断言点保留内部方法直调通道，防语义漂移。
- P1-3（R5 误纳处置，实读裁定 7 文件不硬改、维持 FAIL、登记归 kms 侧）：masking 白盒×5（TestErpCtResponseMasking / TestErpHrResponseMasking / TestErpMfgResponseMasking / TestErpMdResponseMasking / TestErpPurMdResponseMasking——`new XxxBizModel()` 直调 @BizLoader mask 纯函数、BaseTestCase 无容器，引擎通道需持久化+fieldSelection 全重构）；纯函数×2（TestVolumeDiscountBandBoundary 的 matchBand/overlaps、TestErpHrSalarySimulationFieldReader 的 readSalaryField——非 @BizQuery 动作，无 biz 通道）。checker reason 自述 over-approx「非调用性引用误纳须人工复核」，与实读一致。
- P1-4（Proof 退出判据实测）：31 个改动测试文件的断言计数（assertEquals/assertNotNull/assertTrue/assertFalse/assertThrows/assertNotEquals/assertNull）HEAD 对比工作树：10 文件 +1（错误路径补 status 断言），其余全等，0 文件删除或改值。
- P1-5 验证执行记录：13 模块 `mvn -pl ... test` 分批全绿——md(167)/fin(557) 各全量 0F0E；qa/ast/prj/pur/sal/mnt 全量绿（run8 [1..6]/10）；mfg/crm/cs 全量绿（run9 [1..3]/4）；app-erp-all 仅 TestErpC10MntRequestSparePart 1 处毫秒时钟 `@var` 快照不匹配（`data.endTime` vs `ErpMntEquipment@updateTime_1` 差 1ms，本计划未触碰该文件，隔离重跑 1/1 绿，判定既有 flake）。改造期间误纳/语义漂移经 4 轮迭代修复（helpers/imports 缺失、WebContentBean ClassCastException、cashFlow 超集、mutation 通道、List import）。
- P1-6 checker 重跑实测：TEST-GRAPHQL-ENGINE FAIL 38→7（P1-3 残余面），TEST-VAR 48 / E2E-SELECTOR 38（warn 24）/ E2E-GRAPHQL-ASSERT 12 / 豁免三簇全部不变。

## Draft Review Record
- dispatch review #review-20261229-wi7wi8-remediation-1-77c4d2e8 to review-5
- 2026-12-29：iteration 1，共识 pass #review-20261229-wi7wi8-remediation-1-77c4d2e8

## Verification

- pass engine-tests p1-mvn-20261229a exit=0
  - note: 13 模块分批 `mvn -pl module-{md,fin,inv,qa,ast,prj,pur,sal,mnt,mfg,crm,cs}-*/erp-*-service,app-erp-all test`；md 167 / fin 557 全量 0F0E，其余模块全量绿（分批日志 /tmp/p1-test4.log /tmp/p1-test6.log /tmp/p1-test8.log /tmp/p1-test9.log）。app-erp-all TestErpC10MntRequestSparePart 1 例毫秒时钟 flake（未触碰文件，隔离重跑 `mvn -pl app-erp-all test -Dtest=TestErpC10MntRequestSparePart` 1/1 绿；本批目标类 TestErpBarcodeDeliveryResolve 隔离跑 1/1 绿）。
- pass checker-rerun p1-checker-20261229a exit=1
  - note: kms `node tools/check-test-e2e-rules.mjs --repo ../nop-app-erp --json`；TEST-GRAPHQL-ENGINE FAIL 38→7（残余=R5 误纳 7 文件，见 Deferred）；TEST-VAR 48 / E2E-SELECTOR 38（warn 24 不变）/ E2E-GRAPHQL-ASSERT 12 / TEST-AUTOTEST-CONFIG 0 / TEST-REQUEST-MAPCLASS 0 / E2E-CLEANUP 0 不变。exit=1 属 checker 工具语义（存在豁免外 FAIL），按 remediation plan 先例以 note 说明。

## Closure

## Deferred But Adjudicated

- R5 误纳面（Phase 1 实读裁定，维持 FAIL，豁免登记条目追加归 kms 侧豁免登记工作项）：TEST-GRAPHQL-ENGINE 残余 7 文件 = masking 白盒×5（ct/hr/mfg/md/pur `new XxxBizModel()` 直调 @BizLoader mask 纯函数）+ 纯函数×2（ct TestVolumeDiscountBandBoundary、hr TestErpHrSalarySimulationFieldReader）。Reopening event：kms 豁免登记工作项落地后本计划收口复跑核对归零。
- diag×3（diag-all-errors/diag-deep/diag-deep2）与 `visual/_exploration/`×2 的容忍度待用户裁定（登记 §19；audit-5 修正 diag 计数 3 非 4）。Reopening event：用户对 §19 方案 A/B 拍板。
- E2E 改造中若发现 adapter 缺失能力须 flux 框架层新契约（如新 `data-renderer` 语义），按 runbook 分层先进 `nop-chaos-flux`（外部仓库，dual-agent-approval）——不在本计划内实现，届时 Deferred 并记录缺口。Next plan: 视执行实况另立。

## Risks

- **R1 Phase 1 工作量分布不均**：黄金 dashboard/report 类（如 `TestErpFinMultiSchemaReportIsolation`、`TestErpQaDashboardSpcChart`）单文件多步骤长链，直调改引擎通道需为每步补 `_cases` 输入文件，单文件改造量可能 ≫ 平均（估 3-5×）；批次内先做 1 个标杆文件校准范式再铺开。
- **R2 `@var:` 快照录制漂移（Phase 2）**：`@EnableSnapshot` 录制文件在通道/变量机制切换后可能整体重录，需逐文件 diff 核对录制值仅含机制性变化（key 顺序、@var 展开），防掩盖真实语义回归。
- **R3 flux/visual 22 spec 下沉（Phase 3）**：视觉断言对象本身是 DOM 形态（登记 §18 灰区注记），下沉 adapter 后断言表达力可能不足，需在 adapter 层新增结构断言方法；若某 spec 的断言本质是「检查 DOM 选择器存在」，其合规改法（经 adapter 语义方法等价表达）可能引入语义弱化——逐个登记处置而非静默弱化。
- **R4 并行脏面**：erp 工作区 199 脏文件并行会话；每次提交显式 pathspec 且逐文件核对；e2e server 端口 8011 与并行会话冲突时以 `start-e2e-server.sh status` 协调。
- **R5 perf/boundary 类可能误纳**：checker reason 自述「命中须复核是否误纳」；Phase 1 第三批实读裁定。误纳处置闭环（review-5 实测补全）：执行者实读确认为误纳的文件**不硬改引擎通道**，本计划内记入 Deferred（该文件维持 checker FAIL 并如实记录），豁免登记条目的追加由 kms 侧豁免登记工作项完成（本计划 Non-Goal 不做登记变更）；收口复跑时该残余 FAIL 随 diag/_exploration 一并如实记录，不阻塞其余须修面归零。
