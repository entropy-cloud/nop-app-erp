---
status: active
mission: standalone
work-item: local:biz-param-contract-refactor
verify: [qa-test, hr-test, crm-test, ib-check]
---

# 2026-12-28-2230-biz-param-contract-refactor-plan BizModel raw Map 入参契约重构（C/D 类 5 方法）

> Source: nop-app-kms `tools/check-biz-param-contract.mjs` 首跑裁定（2026-12-28 会话核查：33 FAIL 中 28 处属豁免形态，4 方法 + 1 处真坏味道须重构）
> Related: erp runbook `docs-for-ai/03-runbooks/write-bizmodel-method.md`（多参数场景 DTO 规则）；豁免登记（28 处 A/B 类）另行人工裁决，不在本计划

## Current Baseline（实测 2026-12-28）

- 判定权威：nop-app-kms `_tmp/biz-param-contract/report.json`（erp-codegraph 数据面，PARAM-01 33 FAIL）。分类核查结论（逐方法读源码裁定）：
  - **A 类豁免形态（26）**：11 域 `*ReportBizModel.renderHtml/download`（22，XPL 模板变量袋）、cs canned×2、fin renderTemplate×1、notify context×1 —— 不在本计划。
  - **B 类豁免形态（2）**：`ErpCsServiceCatalogItemBizModel.createFromCatalog(formData)`（数据驱动 requestFormConfig schema → `ticketBiz.save(Map)` 平台管道）、`ErpCrmLeadBizModel.convertToQuotation(quotationData)`（合并后走 `save(Map)` 管道）—— 不在本计划。
  - **本计划对象（4 方法，跨 3 模块）**：
    1. `module-quality/erp-qa-service`：`ErpQaRecallBizModel.register(@Name("data") Map<String,Object>)`（:58）→ Processor `ErpQaRecallRegisterProcessor.applyRecallFields` 手写 `switch(key)` binder，键集合固定（code/recallName/triggerType/sourceNcrId/materialId/batchId/serialNo/rootCause/severityLevel/businessDate 等），绕过平台管道（无类型转换/字段权限/钩子）—— **真坏味道**。
    2. `module-hr/erp-hr-service`：`ErpHrSalarySimulationBizModel.createSimulation(..., employeeScope Map<String,Object>)`（:90）→ `AbstractErpHrSalarySimulationProcessor.findSourceSalaries/filterByScope` 消费固定 3 键 `departmentId/positionId/employeeIds`（:236-248/:288-290），BizModel 内另有包私有副本 `findSourceSalaries`（:375）。
    3. `module-hr/erp-hr-service`：`ErpHrSalarySimulationBizModel.applyBatchAdjustment(..., scope Map<String,Object>, adjustType, value Object)`（:238）→ 同一 3 键 scope；`value Object` + `toStringKeyedMap/toBigDecimal` 运行时分支（LEVEL_MAP vs 数值）。
    4. `module-crm/erp-crm-service`：`ErpCrmProductConfiguratorBizModel.generateQuote(..., priceRuleContext Map<String,Object>)`（:41）→ Processor 消费固定键 `currencyId/productId/customerId/quantity/basePrice`（readString/readBigDecimal 手工取值）。
  - **裁定修订（复核后改判豁免，本计划不改）**：`generateQuote.selectedFeatures Map<String,String>`（featureId→optionId 语义，进 `configRuleEngine.evaluate`）、`ErpHrGapAnalysisBizModel.refreshGapAnalysisWithLevels(aggregatedLevels Map<String,Integer>)`（competencyId→level 真映射语义）—— id→值映射是 Map 的天然形态，DTO 化是反模式；转豁免登记裁决（见 Non-Goals）。
- 契约声明面（均需同步改签名）：
  - 接口：`module-crm/erp-crm-dao/.../biz/IErpCrmProductConfiguratorBiz.java`（:35 generateQuote）、`module-hr/erp-hr-dao/.../biz/IErpHrSalarySimulationBiz.java`（createSimulation/applyBatchAdjustment）、`module-quality/erp-qa-dao/.../biz/IErpQaRecallBiz.java`（:38 register，review-1 iteration 1 实测裁决：qa 有 dao 接口声明，签名变更须接口先行同步）。
  - 生产调用点（review-1 iteration 1 实测补充）：`module-quality/erp-qa-service/.../processor/ErpQaNonConformanceUpgradeToRecallProcessor.java`（:44 构建 LinkedHashMap、:58 调 `recallBiz.register(data, context)`）——register 改 DTO 后须同步改 DTO 构造。grep 全仓实测：除该处与已列测试外无其他调用点。
  - 无 xbiz 声明（实测 grep 无命中）；**无 AMIS view.xml 调用点**（`module-*/erp-*-web` grep 无命中）—— 调用面仅 GraphQL 引擎与 Java 测试。
- 受影响测试（实测）：`module-quality/erp-qa-service/src/test/.../TestErpQaRecallE2E.java`、`TestErpQaRecallLocateNotifyReturn.java`、`TestErpQaRecallStateMachine.java`；`module-hr/.../TestErpHrPayrollSimulation.java`（createSimulation ×3、applyBatchAdjustment ×1+）；`module-crm/.../TestErpCrmCpqGenerateQuote.java`（经 IGraphQLEngine 调用，Map 变量形状变化）。
- DTO 先例：`module-manufacturing/erp-mfg-dao/src/main/java/app/erp/mfg/biz/JobCardWorkRecord.java`（`@DataBean`，dao 模块 `biz` 包，BizModel `@RequestBean` 入参 :60）—— DTO 放置与注解照此。
- 工作区状态：ERP 工作区存在与本计划无关脏文件；提交必须外科手术式（只 add 显式路径）。

## Goals

- 4 个方法的 raw Map 入参改为 `@DataBean` DTO 契约（qa register 全量重构；hr 两个 scope 入参合并为一个共享 DTO；crm priceRuleContext DTO 化），删除对应的手工 binder / `readString(scope,key)` 取值代码。
- 行为等价：GraphQL 可观测行为（成功/失败路径、错误码、返回值）不变；DTO 字段名 = 原 Map 键名。
- 三模块测试全绿；`nop-ib check` 通过；kms checker 复跑后这 4 方法不再出现在 FAIL 名单（数据面重新导出后；若快照未刷新则以源码 grep 复核为准并诚实登记）。

## Non-Goals

- 不处理 A/B 类 28 处豁免（登记文档另行人工裁决，AI 不代写 registry——沿 PROC-01 WI 先例）。
- 不改 `selectedFeatures` / `aggregatedLevels`（本计划裁定修订为豁免形态，理由见 Current Baseline；登记条目随豁免登记一并人工裁决）。
- 不动 `applyBatchAdjustment` 的 `value Object` 双态语义（LEVEL_MAP vs 数值）——这是内部计算分支，非 Map 契约问题；仅 scope 入参 DTO 化。
- 不刷新 kms erp-codegraph 数据面（跨仓库导出链路，另行工作项）；本计划验证以模块测试 + 源码复核为准。
- 不改 AMIS 前端（无调用点，实测）。

## Task Route

- 规则权威：`docs-for-ai/03-runbooks/write-bizmodel-method.md`（多参数场景 DTO）。
- DTO 先例：`erp-mfg-dao .../biz/JobCardWorkRecord.java` + `ErpMfgJobCardBizModel.recordWork(@RequestBean ...)`。
- 验证命令：`docs/context/project-context.md`（mvn 模块测试 / nop-ib）。
- Skill: none（无匹配可复用技能；模式权威为 runbook + JobCardWorkRecord 先例，已读）。

## Infrastructure And Config Prereqs

- `~/nop-ib/bin/start.sh` 服务可用（`curl http://127.0.0.1:8188/v1/health`）。
- 各模块既有测试基线为绿（开工前各跑一次目标模块测试确认起点）。

## Decisions

- **D1 DTO 形态与放置**：新增 `@DataBean` 类放各域 **dao 模块 `biz` 包**（接口与 BizModel 均可见，JobCardWorkRecord 先例）：
  - `module-quality/erp-qa-dao .../app/erp/qa/biz/RecallRegisterInput.java`：字段 = applyRecallFields 现处理键的一一对应（code、recallName、triggerType、sourceNcrId、materialId、batchId、serialNo、rootCause、severityLevel、businessDate:LocalDate，及 switch 中其余键——以实读 switch 全集为准），类型化（String/LocalDate），**null = 不设置**（保持现行为：value==null continue）。
  - `module-hr/erp-hr-dao .../app/erp/hr/biz/SalarySimulationScopeInput.java`：`departmentId:String`、`positionId:String`、`employeeIds:List<String>`（三键 = Abstract processor :236-248/:288-290 实测全集）。
  - `module-crm/erp-crm-dao .../app/erp/crm/biz/PriceRuleContextInput.java`：`currencyId/productId/customerId:String`、`quantity/basePrice:BigDecimal`（Processor 实测键全集，若实读发现更多键一并纳入）。
- **D2 签名变更**：BizModel 方法 + dao 接口同步改：`@Optional @Name("data") RecallRegisterInput data`、`@Name("employeeScope") SalarySimulationScopeInput employeeScope`（@Name 值保持原名，GraphQL 变量名不变、类型变 input bean）、`@Optional @Name("priceRuleContext") PriceRuleContextInput priceRuleContext`。可空性对齐现状（原 @Optional 保持 @Optional）。
- **D3 行为等价边界**：register 的 status/approveStatus/notifyCustomer/businessDate 默认值逻辑留在 Processor；applyRecallFields 的 switch 删除，改为逐字段 null 判断 setter（显式、无反射）；hr scope 的 employeeIds 兼容逻辑（原对 String/List 的宽松解析，实读后按实为准）收敛为 DTO 类型化后的单一路径，行为差异若存在必须在 Proof 项逐条列举并确认无生产调用点受影响（无 AMIS 调用点，实测）。
- **D4 value Object 双态不动**：`applyBatchAdjustment` 的 `adjustType + value` 分支保持（Non-Goal）。
- **D5 批次**：Phase 1（quality）/ Phase 2（hr）/ Phase 3（crm）相互独立可并行；每批独立验证独立提交（外科手术式 add）。

## Phase 1 — module-quality：register 改 RecallRegisterInput DTO

Targets: `erp-qa-dao .../biz/RecallRegisterInput.java`（新增）、`erp-qa-dao .../biz/IErpQaRecallBiz.java`（:38 签名同步）、`erp-qa-service .../entity/ErpQaRecallBizModel.java`、`erp-qa-service .../processor/ErpQaRecallRegisterProcessor.java`、`erp-qa-service .../processor/ErpQaNonConformanceUpgradeToRecallProcessor.java`（生产调用点 :44/:58）、`erp-qa-service` 3 个测试类。

- [x] Add `RecallRegisterInput` @DataBean（D1；字段全集 = applyRecallFields switch 实读 11 键：code/recallName/triggerType/sourceNcrId/materialId/batchId/serialNo/rootCause/severityLevel/businessDate/remark，以终读为准不得遗漏） Skill: none
- [x] Fix `IErpQaRecallBiz.register` 接口签名先行改 DTO，BizModel `register` 签名同步（D2） Skill: none
- [x] Fix 生产调用点 `ErpQaNonConformanceUpgradeToRecallProcessor`（:44 LinkedHashMap 构造 → DTO 构造；:58 调用面随签名） Skill: none
- [x] Fix Processor：`applyRecallFields` switch binder 删除，改为逐字段 null-safe setter；businessDate 的 asLocalDate 转换逻辑移入 DTO 类型化后删除运行时字符串解析（等价性 Proof 覆盖原字符串入参用例） Skill: none
- [x] Fix 3 个测试类的 register 调用点改 DTO 构造（覆盖：全字段、部分字段 null、原字符串日期入参等价用例） Skill: none
- [x] Proof `mvn -pl module-quality/erp-qa-service test` 全绿（qa-test）
- [x] Proof 手工复核：`grep -rn "Map<String" module-quality/erp-qa-service/src/main/java/app/erp/qa/service/entity/ErpQaRecallBizModel.java` 无 register 入参 Map 残留

执行备注（Phase 1）：
- 测试类 3 处 register 调用均经 GraphQL 引擎（`rpcOk(mutation, "ErpQaRecall__register", Map.of("data", data))`），`@Name("data")` 保持原名后 variables 形状不变，平台 Bean 转换将 Map→RecallRegisterInput、字符串 businessDate→LocalDate；3 个测试类零改动即全绿，本身就是原字符串日期入参等价用例（TestErpQaRecallE2E/TestErpQaRecallLocateNotifyReturn/TestErpQaRecallStateMachine 189 tests pass）。
- 接口/BizModel 未加 `@Optional`（D2 可空性对齐现状：原签名无 @Optional，保持）。
- 增量验证前提：dao 模块新增类须先 `mvn -pl module-quality/erp-qa-dao install -DskipTests` 再跑 service 测试（service 从本地仓库解析 dao 构件），否则 gen-aop-proxy ClassNotFoundException。

## Phase 2 — module-hr：simulation scope 改 SalarySimulationScopeInput DTO

Targets: `erp-hr-dao .../biz/SalarySimulationScopeInput.java`（新增）、`erp-hr-dao .../biz/IErpHrSalarySimulationBiz.java`、`erp-hr-service .../entity/ErpHrSalarySimulationBizModel.java`（含包私有 `findSourceSalaries` :375）、`erp-hr-service .../processor/AbstractErpHrSalarySimulationProcessor.java`、`ErpHrSalarySimulationCreateSimulationProcessor.java`、`ErpHrSalarySimulationApplyBatchAdjustmentProcessor.java`、`TestErpHrPayrollSimulation.java`。

- [x] Add `SalarySimulationScopeInput` @DataBean（D1 三键） Skill: none
- [x] Fix `createSimulation` / `applyBatchAdjustment`：BizModel + `IErpHrSalarySimulationBiz` 接口同步改签名（D2），`employeeScope`/`scope` → DTO；`filterByScope` 与两处 `findSourceSalaries`（Abstract + BizModel 副本）改收 DTO，`scope.get(...)` 手工取值删除，employeeIds 宽松解析按 D3 收敛 Skill: none
- [x] Fix `TestErpHrPayrollSimulation` 调用点（createSimulation ×3、applyBatchAdjustment ×1+）改 DTO 构造 Skill: none
- [x] Proof `mvn -pl module-hr/erp-hr-service test` 全绿（hr-test）
- [x] Proof grep 复核：两个 BizModel 方法与接口无 Map 入参残留；`grep -rn "scope.get" module-hr/erp-hr-service/src/main/java/app/erp/hr/service/processor/AbstractErpHrSalarySimulationProcessor.java` 归零（命中均为 DTO getter 调用，非 Map 取值）

Phase 2 执行备注（D3 行为差异逐条，实测）：
1. employeeIds 宽松解析（单标量→单元素、数组、任意元素类型 toString）收敛为 `List<String>` 单一路径：经 GraphQL 传单个字符串或非字符串元素将改为类型校验失败（原为静默 toString 转换）；Java 直调传非 List 不再编译。生产调用点 grep 全仓无（仅测试），受影响面为零。
2. `filterByScope` 原 `scope == null || scope.isEmpty()` 早退收敛为 `scope == null`（DTO 无 isEmpty 语义）；DTO 全空字段与原空 Map 行为一致（两分支都落到 departmentId/positionId 双 null → 返回原列表），无可观测差异。
3. `toStringIdList` / `toStringId`（Abstract 与 BizModel 副本）随宽松解析一并删除；测试调用点全部传 null scope，零改动即编译通过（TestErpHrPayrollSimulation createSimulation ×11、applyBatchAdjustment ×1）。

## Phase 3 — module-crm：generateQuote priceRuleContext 改 PriceRuleContextInput DTO

Targets: `erp-crm-dao .../biz/PriceRuleContextInput.java`（新增）、`erp-crm-dao .../biz/IErpCrmProductConfiguratorBiz.java`、`erp-crm-service .../entity/ErpCrmProductConfiguratorBizModel.java`、`erp-crm-service .../processor/ErpCrmProductConfiguratorGenerateQuoteProcessor.java`、`TestErpCrmCpqGenerateQuote.java`。

- [x] Add `PriceRuleContextInput` @DataBean（D1；键全集以 Processor readString/readBigDecimal 实读为准） Skill: none
- [x] Fix BizModel + `IErpCrmProductConfiguratorBiz` 接口：`priceRuleContext` → `@Optional @Name("priceRuleContext") PriceRuleContextInput`；`selectedFeatures Map<String,String>` **保持不动**（裁定修订为豁免形态，见 Current Baseline） Skill: none
- [x] Fix Processor：`readString/readBigDecimal(priceRuleContext, key)` 取值改 DTO getter；`computePriceRule` 入参适配（内部仍可用 map 则由 DTO 转 map 一次，注明转换点） Skill: none
- [x] Fix `TestErpCrmCpqGenerateQuote`（GraphQL 引擎调用，variables 形状 Map→input bean） Skill: none
- [x] Proof `mvn -pl module-crm/erp-crm-service test` 全绿（crm-test）
- [x] Proof grep 复核：generateQuote 签名仅剩 selectedFeatures 一处 Map（豁免形态）

Phase 3 执行备注：
- computePriceRule 直接收 `PriceRuleContextInput`（无需 DTO→map 转换点，readString/readBigDecimal 删除后全部 getter 直读）；三处 ERR_CPQ_NO_PRICE_MATCHED 抛出点收敛为私有 helper `noPriceMatched(ctx)`，参数取值与原 readString/readBigDecimal 逐键一致。
- 测试经 GraphQL 调用（variables Map 形状不变，平台 Bean 转换 Map→DTO），TestErpCrmCpqGenerateQuote 零改动全绿。
- 微小内部分支差异（无可观测影响）：原空 Map `{}` 上下文走 `!isEmpty()` 早退抛错分支，DTO 化后空上下文进入 price-rule 计算分支，因五键全 null 同样命中 `ERR_CPQ_NO_PRICE_MATCHED`（错误码与 ARG 取值一致，测试 testNoPriceContextRejected/testNoPriceMatchedRejected 验证）。

## Phase 4 — 汇总复核与收口

Targets: 全局复核 + 日志。

- [x] Proof `~/nop-ib/bin/ib-run check --paths <全部变更文件> --json` exit=0（ib-check）
- [x] Proof 源码级复核（kms codegraph 快照不重导，诚实登记口径）：`grep -rn "Map<String" module-quality/erp-qa-service/src/main/java module-hr/erp-hr-service/src/main/java module-crm/erp-crm-service/src/main/java --include="*.java" | grep -v _gen` 输出中不含本计划 4 方法的入参位（返回值/豁免形态除外）
- [x] Add `docs/logs/2026/12-28.md` 或次日日志：一条聚合收口条目（计划进度/验证细节留本计划，不重复）；记 record-note 评估结论（bug note / lesson 是否立项） Skill: none
- [x] Follow-up 豁免登记文档（A/B 类 26+2 + 本计划改判的 selectedFeatures/aggregatedLevels 2 条）转人工裁决工作项——promotion trigger：用户或 roadmap 认领登记文档创建 Skill: none

Phase 4 执行备注：
- 源码级复核实测：三模块 main 源 Map 命中全部为返回值聚合/报表行构造/其他方法（qa report、NcrReturnOrchestrator save(Map) 管道、hr summary/toStringKeyedMap LEVEL_MAP 双态、crm selectedFeatures 豁免与 convertToQuotation B 类豁免等），4 目标方法入参位零 Map 残留。
- record-note 评估（已记入 12-28 日志收口条目）：不立 bug note（纯契约重构，三模块测试门全绿）；不立 lesson（checker 裁定规则由计划文档承载）。

## Execution

- Executor: exec-biz-contract

## Draft Review Record

- dispatch review #review-20261228-biz-param-contract-refactor-1-a3f81c02 to review-1
（append-only）
- 2026-12-28：iteration 1，共识 rejected #review-20261228-biz-param-contract-refactor-1-a3f81c02
- 阻塞问题 1：Phase 1 遗漏生产调用点 `module-quality/erp-qa-service/src/main/java/app/erp/qa/service/processor/ErpQaNonConformanceUpgradeToRecallProcessor.java`（:44 构建 LinkedHashMap、:58 调 `recallBiz.register(data, context)`）——register 签名改 DTO 后该处无法编译，必须同步改 DTO 构造；须加入 Current Baseline 调用点清单与 Phase 1 Targets/checklist（grep 实测，非测试调用点）。
- dispatch review #review-20261228-biz-param-contract-refactor-2-7b40e591 to review-1
- 阻塞问题 2：Current Baseline「契约声明面」漏列 qa 接口声明。实测 `module-quality/erp-qa-dao/src/main/java/app/erp/qa/biz/IErpQaRecallBiz.java:38` 有 `ErpQaRecall register(@Name("data") Map<String, Object> data, IServiceContext context)` 声明——Phase 1 未决项裁决：qa 有 dao 接口声明，签名变更必须同步改 IErpQaRecallBiz（runbook 强制顺序第 2 步亦要求接口先行），Baseline 接口清单与 Phase 1 Targets 须补入该文件。
- 2026-12-28：iteration 2，共识 pass #review-20261228-biz-param-contract-refactor-2-7b40e591
- 复审意见：5 处修订点逐一核实——dispatch 行语法对齐 consumer-ledger.mjs:54 与全仓先例；Baseline 接口清单补入 IErpQaRecallBiz.java:38（与首轮实测一致）；③Baseline 补 ErpQaNonConformanceUpgradeToRecallProcessor :44/:58 生产调用点；④Phase 1 Targets 补该两文件；⑤checklist 拆接口先行/生产调用点两项，Add 项预填 11 键（code/recallName/triggerType/sourceNcrId/materialId/batchId/serialNo/rootCause/severityLevel/businessDate/remark）与实读 switch 全集一致。diff 范围仅申报的 5 处 + 新 dispatch 行，无超范围改动。无剩余阻塞。

## Verification

（append-only；pass 行按 frontmatter verify 键）

- pass qa-test bpc-p1-qa exit=0
  - `mvn -pl module-quality/erp-qa-service test`：Tests run: 189, Failures: 0, Errors: 0, Skipped: 0，BUILD SUCCESS（前置 `mvn -pl module-quality/erp-qa-dao install -DskipTests` exit=0）。

- pass hr-test bpc-p2-hr exit=0
  - `mvn -pl module-hr/erp-hr-service test`：Tests run: 263, Failures: 0, Errors: 0, Skipped: 0，BUILD SUCCESS（前置 `mvn -pl module-hr/erp-hr-dao install -DskipTests` exit=0）。

- pass crm-test bpc-p3-crm exit=0
  - `mvn -pl module-crm/erp-crm-service test`：Tests run: 199, Failures: 0, Errors: 0, Skipped: 0，BUILD SUCCESS（前置 `mvn -pl module-crm/erp-crm-dao install -DskipTests` exit=0）。

- pass ib-check bpc-p4-ib exit=0
  - `~/nop-ib/bin/ib-run check --paths <15 个变更 Java 文件> --json`：exit=0（job-my7dlqa8-8；model-stale 触发 Maven 全量委托，surefire run=651 failed=0）。

## Closure

- dispatch audit #audit-20261228-biz-param-contract-refactor-1-9c22d47e to audit-1
- accepted #audit-20261228-biz-param-contract-refactor-1-9c22d47e: 5 commit 变更面与计划 Targets 一致，DTO 键全集/豁免形态/无残留均实测通过，hr 模块 263 测试独立复跑全绿复现
（append-only）
- 审计明细（audit-1，2026-12-28，独立 closure auditor 实测）：①5 commit（8f030479e/7c8eecd13/7cb6f6768/a573a48b7/520dbfd2e）git show --stat 逐一核对，变更文件与各 Phase Targets 一致，无超范围/遗漏，无并行会话无关文件混入；qa commit 含计划文件创建与生产调用点 ErpQaNonConformanceUpgradeToRecallProcessor。②DTO 字段全集实测：RecallRegisterInput 11 字段（含 remark、businessDate:LocalDate）、SalarySimulationScopeInput 3 字段、PriceRuleContextInput 5 字段，与原 Map 键一致；switch binder/readString/readBigDecimal/scope.get 无残留（grep 归零，applyRecallFields 保留为 DTO 版 null-safe setter，符合 D3）。③豁免形态未误改：selectedFeatures 仍 Map<String,String>（IErpCrmProductConfiguratorBiz:36/BizModel:40）、convertToQuotation quotationData Map、createFromCatalog、Report/notify 路径 commit 未触碰。④D3 三条行为差异备注核实成立：hr 测试 scope 全传 null（零改动即编译通过，TestErpHrPayrollSimulation L108/L220 实读）；qa/hr/crm 测试均经 IGraphQLEngine 或 null 入参调用，「测试零改动」成立（测试文件 git log 无本计划 commit）。⑤Verification 4 个 pass 行格式合规；hr-test 独立复跑 `mvn -pl module-hr/erp-hr-service test` exit=0，surefire 汇总 263 run 0 fail 0 err 0 skip，与计划记录一致。⑥docs/logs/2026/12-28.md 收口条目存在且含 record-note 评估结论（不立 bug note/lesson）；plan-status --check 唯一 FAIL 为本 audit dispatch pending 态，accepted 后复跑确认干净。

## Closure Findings

## Deferred But Adjudicated

- kms 侧 `analyzed/erp-codegraph` 数据面重新导出 + `check:biz-contract` 复跑确认 FAIL 下降 —— 跨仓库导出链路（nop-code index/export），属独立工作项；`Next plan:` 待用户认领后另立。本计划内以 Phase 4 源码级复核替代。
