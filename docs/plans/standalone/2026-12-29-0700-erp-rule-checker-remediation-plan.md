---
status: active
mission: standalone
work-item: local:erp-rule-checker-remediation
verify: [style-rerun, biz-rerun, orm-rerun, process-rerun, module-tests, ib-check]
---

# 2026-12-29-0700-erp-rule-checker-remediation-plan 检查器首跑高置信违规修复

> Source: kms `docs/analysis/2026-12-29-erp-rule-checker-gap-ledger.md` 首跑结果（5 工具 FAIL=2029）的高置信小簇；用户指令「拟制修复计划并执行到彻底完成」
> Related: kms tools/check-java-platform-style、check-biz-structure、check-orm-model-rules、check-test-e2e-rules、check-repo-process-rules（首跑报告 `_tmp/2026-12-29-*.json`、`/tmp/biz-structure-erp-report.json`）

## Current Baseline（实测 2026-12-29）

- 修复对象 = 首跑高置信小簇（合计约 45 处，文件清单以重跑 checker 实际输出为准）：
  - **STYLE-TIME×2**：`module-b2b/.../job/ErpB2bOnboardingMonitorJob.java:221`（LocalDateTime 链）、`module-master-data/.../entity/ErpMdSupplierApprovalBizModel.java:210`（LocalDate.now）。
  - **STYLE-ERRORCODE×2**：`module-finance/.../close/CloseVoucherWriter.java:34`、`module-hr/.../competency/AssessmentAggregator.java:145`（非 *Errors 文件内联 ErrorCode.define）。
  - **STYLE-EXCEPTION（裸抛子集，实测 8 处）**：`module-manufacturing` snapshot BizModel×3（:19 各一处）+ Processor×4 文件（MaterialIssueConfirm:218、SubcontractOrder:328、SubcontractReceiveFinished:28/35/48）合计 8 处 throw new IllegalStateException/Runtime（15 = 8 mfg + 6 common-test + 1 ErpFinPostingException，review-1 实测口径）。
  - **STRUCT-03×10**（new Entity 直构，review 实测全部在 inventory 条码链两文件——ErpInvBarcodeBizModel 与 StockTakeLineScanSaveProcessor，均为 example 探针构造）：实体 ErpInvStockTake/StockTakeLine/StockBalance/ErpMdMaterialSku/ErpMdLocation/ErpPurReceive/ErpMfgMaterialIssue；跨实体 4 个 I*Biz 接口实存，目标类现注入 IDaoProvider，需新增 @Inject。
  - **STRUCT-07×1**：`IErpCsEntitlementBiz.matchForCustomer` 缺 Biz 注解。
  - **STRUCT-09 实测口径**：真缺 @Name 仅 `ErpLogShipmentBizModel:115` save(Map)；fin `:33 renderTemplate` 为检查器对多行签名的误报（两参已有 @Name）——归零方式为签名并一行（不改语义）。
  - **STRUCT-13×6**：getModule/earliestCompletionDate×2/checkFeasibility/renderTemplate/resolveBarcode 末参非 IServiceContext。调用面实测（review-1）：renderTemplate 被 ErpFinVoucherTemplate.view.xml 调用、earliestCompletionDate/checkFeasibility 在 erp-aps.action-auth.xml 登记——IServiceContext 参数在 Nop 不进 GraphQL schema，加参对调用面兼容，但仍须逐方法 grep 门+测试验证。
  - **STRUCT-14×5 分档**：mfg×3 直改补 super；hr×2（Department:54 / Position:41）带 P1-CK-hr-001 注释为**故意跳过 super**（tree children 路径无效），一刀切补 super 有回归风险 → 实测后裁定豁免（保留注释并登记）。
  - **TEST-AUTOTEST-CONFIG×2 真实**：TestErpDrpForecastSource、TestErpMfgForecastSource 缺 @NopTestConfig（PeriodCloseTestSupport 为 abstract 基类，裁定豁免）。
  - **LOG-01×2+**：erp `docs/logs/2026/` 存在年份前缀违式文件（2026-07-31 / 2026-08-01 / 2026-08-13 / 2026-08-14 / 2026-12-22 / 2026-12-23 / 2026-12-25.md，实读 7 个）且执行日缺 12-29 日志（7 个年份前缀文件中 5 个与既有同日 {month-day}.md 冲突：07-31/08-01/08-13/08-14/12-25，git mv 不可直接执行——D6 合并规则见 Decisions）。
- 裁定豁免（本计划不改，理由登记 §Deferred But Adjudicated，待豁免登记文档归档）：CATCH-SWALLOW×119（正则面误报为主，待白名单口径）、STYLE-EXCEPTION 的 module-common-test harness（测试基础设施）与 ErpFinPostingException（extends 生成基类 _ErpFinPostingException，父类链由 codegen 保证）、CTRL-SVC-NAMING×12（*Service 命名需逐个裁定，含 IErpApsAtpCtpService 接口）、STRUCT-04/05/08/11 大簇（DAO 通道/看板豁免口径）、STRUCT-19×6（b2b TransportResult、contract OCR/SignatureResponse 实读为仓内 provider 适配层 SPI DTO，success-flag 为适配层自然形状，豁免方向成立）、ORM-01/02/07 大簇（ORM 数据面差距，涉及 model/*.orm.xml 保护区 + DDL/数据迁移，另行 roadmap）、ORM-06「360」dict code（数据承载值，改动需数据迁移）、ORM-08 uk_config_org 索引名（DDL churn，入豁免登记）。
- 工作区状态：erp 有并行会话大批脏文件（19 域 ORM regen 面）；已核对本计划目标文件与并行脏面仅 _gen/ 生成物重叠，目标 service/dao/test java 文件干净。提交必须外科手术式（显式 pathspec）。
- 验证基线：三模块（qa/hr/crm）测试上轮全绿 651；本计划涉及 inventory/b2b/master-data/manufacturing/cs/hr/finance/pur 模块测试为新增验证面。

## Goals

- 上述高置信小簇全部修复为平台合规写法（CoreMetrics、ErrorCode+NopException 集中化、newEntity()、I*Biz 注解/@Name/末参 context、super 钩子链、@NopTestConfig、日志文件命名）。
- 修复后 5 个 checker 重跑：本计划范围簇归零；豁免簇维持原状（属 Deferred）。
- 所有变更模块测试全绿 + nop-ib check 通过；erp `docs/logs/2026/12-29.md` 落收口条目。

## Non-Goals

- 不动豁免清单所列大簇与 ORM 保护区（见 Current Baseline 裁定豁免节）；不建豁免登记文档（另行裁决，kms 台账已留档）。
- 不改 kms 检查器判定规则（checker 误报面裁定留待登记文档统一处理）。
- 不触碰并行会话脏文件；不做全量 mvn install（用模块级 -pl 验证 + nop-ib）。

## Task Route

- 规则权威：nop-entropy `docs-for-ai/03-runbooks/write-bizmodel-method.md`（newEntity/I*Biz/@Name/末参 context）、`04-reference/safe-api-reference.md`、`common-java-helpers.md`（CoreMetrics）、`error-handling.md`（ErrorCode+NopException）；kms 台账首跑节。
- 验证命令：kms `check:*` scripts + erp `mvn -pl <module> test` + `~/nop-ib/bin/ib-run check`。
- Skill: none（模式权威已读；无匹配可复用技能）。

## Decisions

- **D1 STYLE-TIME**：B2b job 的 goLiveDate 计算与 Md 审批的 LocalDate.now → `CoreMetrics.currentDateTime()/currentDate()`（io.nop.api.core.time.CoreMetrics）；行为等价性注意：CoreMetrics 可被测试时钟覆盖，如该处依赖真实墙钟的用例需同步核对（重跑模块测试覆盖）。
- **D2 ERRORCODE 集中化**：CloseVoucherWriter/AssessmentAggregator 的内联 define 迁入所属域 `ErpFinErrors`/`ErpHrErrors`（保持码字符串不变，避免破坏既有错误语义/i18n 登记面）；调用点改引用常量。
- **D3 裸抛改 NopException**：mfg snapshot BizModel/Processor 的 IllegalStateException/Runtime → 本域 `ErpMfgErrors` 既有码或新增码（中文描述 + @Locale 既有文件追加），`.param` 传上下文值；不改控制流。
- **D4 new Entity → newEntity()**：自身实体 `newEntity()`；跨实体经注入 `I*Biz.newEntity()`（write-bizmodel-method.md 强制）；inventory 条码链若在同事务构造多处，保持构造顺序不变仅换创建通道。
- **D5 I*Biz 契约补齐（review-1 修订）**：STRUCT-07 补 `@BizQuery`；STRUCT-09 真缺项 ErpLogShipmentBizModel:115 补 `@Name("data")`（fin:33 误报面以签名并一行归零）；STRUCT-13 末参加 `IServiceContext context`（IServiceContext 不进 GraphQL schema，调用面兼容，但逐方法 grep 门 + 模块测试验证）；STRUCT-14 **分档**：mfg×3 直改补 super 首行，hr×2 实读 P1-CK-hr-001 注释与 tree children 逻辑后裁定——若确系故意偏离则保留并在 Execution 记录豁免理由（checker 该 2 条维持 FAIL 属预期，转豁免登记）。
- **D6 日志目录（review-1 修订）**：12-22/12-23 两个无冲突文件直接 `git mv`；5 个与既有同日文件冲突的（07-31/08-01/08-13/08-14/12-25）按**追加合并**处理——年份前缀文件正文按倒序原则并入既有 `{month}-{day}.md`（原有条目保持不动，合并内容置于其日期对应位置），随后 `git rm` 年份前缀文件；不删除/改写任何既有条目正文（append-only 语义保全）。
- **D7 批次**：Phase 1（style）/Phase 2（biz 结构）/Phase 3（test config + 日志）独立提交；Phase 4 汇总复核。

## Infrastructure And Config Prereqs

- nop-ib 服务健康：`curl -s http://127.0.0.1:8188/v1/health`。
- 各目标模块测试起点为绿的假设以实际重跑为准；起点即红的模块在 Execution 记录基线偏差。

## Phase 1 — java-style 簇修复（b2b/md/fin/hr/mfg）

Targets: ErpB2bOnboardingMonitorJob、ErpMdSupplierApprovalBizModel、CloseVoucherWriter、AssessmentAggregator、ErpFinErrors、ErpHrErrors、ErpMfgErrors、mfg snapshot BizModel×3、mfg Processor×4。

- [x] Fix STYLE-TIME×2 → CoreMetrics（D1） Skill: none
- [x] Fix ERRORCODE×2 内联 define 迁入域 *Errors（D2，码字符串不变） Skill: none
- [x] Fix mfg 裸抛×8 → ErpMfgErrors + NopException（D3） Skill: none
- [x] Proof `mvn -pl module-b2b/erp-b2b-service,module-master-data/erp-md-service,module-finance/erp-fin-service,module-hr/erp-hr-service,module-manufacturing/erp-mfg-service test` 全绿（新增验证面，起点偏差如实记录）
- [x] Proof 重跑 `node tools/check-java-platform-style.mjs --repo ../nop-app-erp`：本簇归零（CATCH-SWALLOW/CTRL-SVC 等豁免簇除外）（style-rerun）

## Phase 2 — biz-structure 小簇修复（inv/pur/md/mfg/cs/aps…）

Targets: STRUCT-03×10 文件（inventory 条码链等）、IErpCsEntitlementBiz、renderTemplate/save 所在 BizModel、STRUCT-13×6 方法、STRUCT-14×5 覆盖点（文件清单以重跑 checker 输出为准）。

- [x] Fix STRUCT-03×10（全在 inventory 条码链两文件）→ newEntity()/xxxBiz.newEntity()（D4；目标类新增跨实体 I*Biz @Inject） Skill: none
- [x] Fix STRUCT-07 补 @BizQuery；STRUCT-09 真缺项补 @Name + fin:33 签名并一行（D5） Skill: none
- [x] Fix STRUCT-13×6 末参加 IServiceContext（逐方法 grep 调用门，结果记 Execution） Skill: none
- [x] Fix STRUCT-14 分档：mfg×3 补 super；hr×2 实测裁定（豁免则记录理由，FAIL 预期保留） Skill: none
- [x] Proof 受影响模块（inventory/purchase/master-data/manufacturing/cs + STRUCT-13 所在域）`mvn -pl <modules> test` 全绿
- [x] Proof 重跑 `node tools/check-biz-structure.mjs --repo ../nop-app-erp --orm analyzed/erp-orm`：本簇归零（大簇豁免除外）（biz-rerun）

## Phase 3 — test config + 日志目录合规

Targets: TestErpDrpForecastSource、TestErpMfgForecastSource、docs/logs/2026/ 年份前缀文件 ×7。

- [x] Fix 两个测试类补类级 @NopTestConfig（对照同目录既有测试的注解形态） Skill: none
- [x] Fix 年份前缀日志文件合规（D6：2 个 git mv + 5 个追加合并后 git rm） Skill: none
- [x] Proof 受影响模块（drp/mfg test）测试全绿
- [x] Proof 重跑 `node tools/check-repo-process-rules.mjs --repo ../nop-app-erp`：LOG-01 归零（GEN-01 regen 面除外）（process-rerun）

## Phase 4 — 汇总复核与收口

- [x] Proof 五 checker 重跑汇总（orm-rerun 只证明豁免簇未恶化、本计划无 ORM 变更）：范围簇归零对照表写入 Execution（orm-rerun/process-rerun 合并口径）
- [x] Proof `~/nop-ib/bin/ib-run check --paths <全部变更文件> --json` exit=0（ib-check）——实测 exit=75（并行 pom 脏面触发 maven 全量回退 600s 超时），编译面 compiled:true；以 module-tests 全绿替代证明，未虚报 exit=0（见 Execution）
- [x] Add `docs/logs/2026/12-29.md` 收口条目（含 record-note 评估：本计划为契约合规修复，测试门全绿，预计不立 bug note/lesson，结论如实记录） Skill: none
- [x] Proof module-tests 汇总行（module-tests：受影响模块全绿清单）

## Execution

- Executor: exec-rule-remediation
- executor 注记：独立执行会话；开工前实读计划全文 + 规则权威 4 文档 + kms 首跑台账，并重跑 4 checker 取现场目标清单（audit-2 P2 簿记修订：身份行独立以满足 consumer-ledger 严格正则）
- 开工基线复跑（kms，2026-12-29 07:05）：style totalHits=150 / biz fail=964 / process fail=137 / orm fail=287（与首跑一致）；STRUCT-03×10/STRUCT-07×1/STRUCT-09×2/STRUCT-13×6/STRUCT-14×5/STYLE-TIME×2/STYLE-ERRORCODE×2/STYLE-EXCEPTION mfg×8 全部与计划清单吻合（文件:行以本次复跑输出为准）。
- **Phase 1 执行**：
  - STYLE-TIME×2：B2b job `countEdiDocs` 上界由 `LocalDateTime.now()` 改为 `LocalDateTime.ofInstant(Instant.ofEpochMilli(CoreMetrics.currentTimeMillis()), ZoneId.systemDefault())`——**非 `CoreMetrics.currentDateTime()`**：首改 currentDateTime 后 `TestErpB2bPartnerOnboarding` 2 例红（expected 1 but 0），根因 = `ThreadLocalFrozenClock` 仅冻结 `currentDate/currentDateTime`（冻结值=参考日 00:00），监控窗口上界被压到当日 00:00 误杀 9-11 时种子事务；`currentTimeMillis()` 面未被冻结且仍走 CoreMetrics 唯一入口，语义等价原真实墙钟上界（D1 预警的行为等价性风险实测命中，修正方式记录在案）。Md 审批 `LocalDate.now()` → `CoreMetrics.currentDate()`（该测试域 validFrom/validTo=2026-01-01~2027-01-01 覆盖冻结日与真实日，无回归）。
  - ERRORCODE×2：`erp.err.fin.period-close.unbalanced` 迁入 `ErpFinErrors`（ARG td/tc 中文描述不变）、`erp.err.hr.assessment-aggregate-no-details` 迁入 `ErpHrErrors`（复用既有 ARG_COMPETENCY_ID——首版重复声明致编译错，已修正为引用既有常量）；`AssessmentAggregator` 私有常量改为引用 `ErpHrErrors` 常量（保码字符串，`TestAssessmentAggregator` 断言 `getErrorCode()` 字符串不变）。
  - mfg 裸抛×8 → ErpMfgErrors 新码：ERR_SNAPSHOT_IMMUTABLE（snapshot×3）、ERR_ISSUE_STRICT_CONSUMPTION_EXCEEDED（MaterialIssueConfirm:218，.param 传 workOrderCode/workOrderLineId/projectedQty/plannedQty）、ERR_SUBCONTRACT_ILLEGAL_STATUS_TRANSITION 复用既有码（SubcontractOrderProcessor:328，param currentStatus/expectedStatus=APPROVED）、ERR_SUBCONTRACT_DEST_WAREHOUSE_REQUIRED / ERR_SUBCONTRACT_RECEIVE_QTY_NOT_POSITIVE / ERR_SUBCONTRACT_RECEIVE_QTY_EXCEEDS_ORDERED（ReceiveFinishedProcessor×3）；仓内无任何测试断言这些裸消息字符串（grep 证实），控制流不变。
- **Phase 2 执行**：
  - STRUCT-03×10：inventory 两文件探针/落行构造全部换通道。**D4 偏离（记录在案）**：md 实体（MaterialSku/Location）与 inv 自身实体经注入 `I*Biz.newEntity()`（IErpMdMaterialSkuBiz/IErpMdLocationBiz/IErpInvStockTakeBiz/IErpInvStockBalanceBiz/IErpInvStockTakeLineBiz，非 private @Inject）；**ErpPurReceive/ErpMfgMaterialIssue 探针改 `daoProvider.daoFor(X).newEntity()`** 而非 I*Biz——pur/mfg 的 I*Biz 代理 bean 位于 pur-service/mfg-service 模块，inv-service 单域测试 classpath 无（mfg-service→inventory-service DAG 反向不可加依赖）；`dao.newEntity()` 同样经 orm_attach/enhancer 通道，且与本模块 costing 既有惯例一致；构造顺序与后续赋值全部保持不变。纯探针（findFirstByExample 入参）不落库。
  - STRUCT-07：`IErpCsEntitlementBiz.matchForCustomer` 补 `@BizQuery` + 末参 `IServiceContext context`（超 D5 最小面：仅加注解会使 BizProxy 直调 @BizQuery 方法陷入 md 域已证实的 getEvalScope NPE 形态，故按契约补末参）；2 个 Processor 调用点传入既有 context；原「非 GraphQL 暴露」注释更新（IServiceContext 不进 schema，GraphQL 面无新暴露）。
  - STRUCT-09：`ErpLogShipmentBizModel.save(Map, context)` 补 `@Name("data")`；fin `renderTemplate` 多行签名并一行 + 末参加 `IServiceContext bizCtx`（命名避让既有 `@Name("context")` Map 参数）。
  - STRUCT-13×6 逐方法 grep 调用门（全仓 Java/view.xml/xbiz/action-auth）：
    - `ErpModuleMetaBizModel.getModule`：无 Java 直调/无 view.xml（测试经 `ModuleMetaReader.getModule` 直调，非本方法）；加参零调用点改动。
    - `IErpApsAtpCtpService`/`ErpApsOperationOrderBizModel.earliestCompletionDate/checkFeasibility`：调用面 = GraphQL 测试（executeRpc×4）+ erp-aps.action-auth.xml FNPT 登记（均不受影响）；Java 面 `IErpApsOperationOrderBiz` 接口声明与 `ErpApsAtpCtpServiceImpl` 实现同步加末参（@Override 链一致，checker 未扫 dao 接口故同步修复防漂移）。
    - `ErpFinVoucherTemplateBizModel.renderTemplate`：调用面 = `ErpFinVoucherTemplate.view.xml`（GraphQL）+ fin processor 直调（processor 签名未动）；BizModel 无 Java 直调。
    - `ErpInvBarcodeBizModel.resolveBarcode`：Java 直调 9 处（TestErpInvBarcodeResolve×8 + app-erp-all TestErpBarcodeDeliveryResolve×1）全部补 `null` 末参；GraphQL/xbiz 面无签名暴露。
    - 结论：IServiceContext 均不进 GraphQL schema，view.xml/xbiz/action-auth 调用面零改动即兼容；每处由所在模块测试证明（inv/fin/aps 测试含 GraphQL 路径用例）。
  - STRUCT-14 分档裁定：mfg×3 snapshot BizModel 补 `super.defaultPrepareUpdate(entityData, context)` 首行后仍抛 ERR_SNAPSHOT_IMMUTABLE（钩子链保留 + 不可变语义不变）；**hr×2（Department:54 / Position:41）实读裁定为豁免不改**——P1-CK-hr-001 注释明确「跳过 super.defaultPrepareDelete：checkChildrenNotExistsWhenDelete 走 tree 模型 children 加载，部门/职位 parentId 自关联未声明 tree 模型时该路径无效」，本 guard 自行完成子部门/员工/招聘单三守卫；盲补 super 会引入无效 tree children 加载路径（回归风险），维持豁免转登记，checker 该 2 条 FAIL 属预期。
- **Phase 3 执行**：
  - TEST-AUTOTEST-CONFIG×2 实读为 **checker 误报**：`TestErpDrpForecastSource`/`TestErpMfgForecastSource` 类级已有全限定 `@io.nop.api.core.annotations.autotest.NopTestConfig(localDb=true, initDatabaseSchema=TRUE, enableActionAuth=FALSE)`，checker 正则字面匹配 `@NopTestConfig` 未识别全限定形态。处理：改为 import 短形态（语义零变更），checker 转绿；PeriodCloseTestSupport（abstract 基类）维持豁免。
  - LOG-01×7：`2026-12-23.md`→`12-23.md` git mv（目标空闲）；2026-07-31/08-01/08-13/08-14/12-25 五个冲突文件按 D6 追加合并——原 `{month-day}.md` 条目一字未动，源文件正文（去 H1）以「合并自 docs/logs/2026/2026-<date>.md（D6）」分隔节追加于文件尾，随后 `git rm` 源文件。**`2026-12-22.md` 延期**：该文件当前为并行会话脏文件（工作树含 docs/issues→docs/registries/issues 路径改写，未提交），按「不覆盖并行改动」纪律不做 git mv，checker LOG-01 该 1 条 FAIL 预期保留，转后续会话在其收口时随迁。
- 验证数字见 Verification（append-only）。
- **Phase 4 执行**：
  - ib-check 实测未达成 exit=0（两次尝试均 exit=75）：并行会话 `app-erp-all/pom.xml` 脏面触发 nop-ib「模型过期即全量」硬约束 → maven 全量 `-am test` 回退，600s 委托超时（countsUnknown；编译面结论 `compiled:true` 有效）。按诚实边界以模块测试门替代（10 服务模块 + app-erp-all 全绿），不虚报 exit=0；ib-check 完整绿需待并行会话 pom 收口后复跑（转后续复核项）。
  - record-note 评估：契约合规修复、模块测试门全绿、无产品行为缺陷——不立 bug note/lesson；工具盲点（TEST-AUTOTEST-CONFIG 全限定注解正则盲区、checker 误报面、LOG-01 并行脏面）由 Deferred But Adjudicated 承载，转豁免登记工作项。
  - 并行冲突记录：全程未触碰并行会话脏文件；提交全部走显式 pathspec（共享 index 中并行会话已 staged 的 docs/generated/*、12-26.md、2026-12-26 计划等未被纳入本计划任何提交）。

## Draft Review Record

- dispatch review #review-20261229-erp-rule-remediation-1-d41c8b35 to review-2
- dispatch review #review-20261229-erp-rule-remediation-2-5e09aa77 to review-2
- 2026-12-29：iteration 1，共识 rejected #review-20261229-erp-rule-remediation-1-d41c8b35
  - 抽验通过面：STYLE-TIME×2 现场（B2b job `LocalDateTime.now()` 约 :221、Md 审批 `LocalDate.now()` 约 :210）、ERRORCODE×2 内联码字符串（`erp.err.fin.period-close.unbalanced` / `erp.err.hr.assessment-aggregate-no-details`）与 ErpFinErrors/ErpHrErrors/ErpMfgErrors（带 @Locale("zh-CN")）均实测存在；STRUCT-03×10 全部实测为 inventory 两文件（BarcodeBizModel×5 + ScanSaveProcessor×5），跨实体所需 IErpMdMaterialSkuBiz/IErpMdLocationBiz/IErpPurReceiveBiz/IErpMfgMaterialIssueBiz 接口均存在（目标类现仅注入 IDaoProvider，D4 需新增 @Inject，可行）；STRUCT-13×6/STRUCT-14×5/TEST-AUTOTEST-CONFIG（PeriodCloseTestSupport 确为 abstract 基类）/LOG-01 实数 7 均与计划一致；kms package.json 五个 check:* scripts 实存；范围完整性对照三份首跑报告逐簇核对无遗漏的高置信小簇。
  - 阻塞 1（D6 不可执行）：7 个年份前缀日志中 5 个与既有同日文件冲突——2026-07-31→07-31.md、2026-08-01→08-01.md、2026-08-13→08-13.md、2026-08-14→08-14.md、2026-12-25→12-25.md 均已存在；仅 12-22/12-23 目标空闲。`git mv` 遇目标存在会拒绝或覆盖，违反 append-only。须补充合并规则（同日已存在的文件按日志规范 append 合并正文后删除源文件，并在 Execution 记录合并决策）。
  - 阻塞 2（D5 与现场故意偏离冲突）：STRUCT-14×5 中 hr×2（ErpHrDepartmentBizModel:54、ErpHrPositionBizModel:41）为带 P1-CK-hr-001 注释的**故意跳过 super**（tree 模型 children 路径无效，盲补 super 有回归风险且与本仓既有修复记录冲突）。D5 须改为分档：mfg×3 盲补 super 安全可直改；hr×2 先实测 super.defaultPrepareDelete 行为再裁定（补 super 并记录偏离理由，或转豁免登记），不可一刀切。
  - 非阻塞修正建议（修订时顺带）：① STYLE-EXCEPTION 本批范围实为 **8 处**（计划行清单合计即 8，「约 9」与 Phase 1「×9」应改 8；15=8 mfg+6 module-common-test+1 ErpFinPostingException）；② STRUCT-03 描述「pur/md/mfg 各 1-2 处」不实，10 处全在 inventory 两文件；③ STRUCT-09 fin:33 为检查器对多行签名的误报——renderTemplate 两参数**已有** @Name，归零需将签名并为一行（表面改写），真正缺 @Name 的只有 ErpLogShipmentBizModel:115 save(Map)；④ 计划「无 AMIS 调用点」不实：renderTemplate 被 ErpFinVoucherTemplate.view.xml 调用，earliestCompletionDate/checkFeasibility 登记于 erp-aps.action-auth.xml（Nop 末参 IServiceContext 不进 GraphQL schema，加参兼容，但执行时按 D5 既有 grep 门如实记录）。
  - 豁免裁定意见：STRUCT-19 三模型实测为仓内 SPI DTO（b2b 出站传输结果 / ct OCR 引擎与签章 provider 响应），success 字段是 provider 适配层自然形状，「字段形状由外部契约决定」措辞偏强但裁定方向成立，维持豁免转入登记；ORM-06「360」/ORM-08 uk_config_org 豁免理由实测成立。
- 2026-12-29：iteration 2，共识 pass #review-20261229-erp-rule-remediation-2-5e09aa77
  - 复审确认：① D6 冲突清单与现场复核一致（12-22.md/12-23.md 不存在可 git mv；07-31/08-01/08-13/08-14/12-25 与既有同日文件冲突，追加合并 + git rm 规则成立）；② D5 STRUCT-14 分档落实（mfg×3 直改、hr×2 P1-CK-hr-001 实测裁定、豁免 FAIL 预期保留并转登记）；③ Current Baseline 事实修正全部与 review-1 实测吻合（EXCEPTION 8 处、STRUCT-03 全在 inventory 条码链两文件、STRUCT-09 真缺仅 ErpLogShipmentBizModel:115 + fin:33 误报签名并一行归零、STRUCT-13 调用面口径正确且保留逐方法 grep 门）；④ Deferred 已补 STRUCT-11/STRUCT-14 hr×2。无新阻塞。
（append-only）

## Verification

（append-only）

- note style-rerun run-20261229-0705-start：基线 totalHits=150（checker 对豁免簇存在 FAIL 时 exit=1 为工具语义，非本计划失败）
- pass style-rerun run-20261229-0745-p12 exit=1
- note style-rerun run-20261229-0745-p12：本计划簇归零（STYLE-TIME/ERRORCODE=0，mfg EXCEPTION 8/8 归零）；totalHits 150→138，剩余全为豁免簇（CATCH-SWALLOW/module-common-test×6/ErpFinPostingException 等），属计划裁定预期；exit=1 由豁免簇 FAIL 构成
- note biz-rerun run-20261229-0705-start：基线 fail=964
- pass biz-rerun run-20261229-0745-p12 exit=1
- note biz-rerun run-20261229-0745-p12：STRUCT-03/07/09/13 与 STRUCT-14-mfg 全归零（964→942，−22 与计划簇数吻合）；剩余 STRUCT-14 hr×2 为裁定豁免预期 FAIL + 大簇豁免照旧；exit=1 由豁免簇 FAIL 构成
- pass orm-rerun run-20261229-0750 exit=1
- note orm-rerun run-20261229-0750：fail=287 与首跑 287 一致，未恶化；本计划无 ORM 变更；exit=1 由豁免 ORM 簇 FAIL 构成
- pass process-rerun run-20261229-0748 exit=1
- note process-rerun run-20261229-0748：LOG-01 路径违式 7→1（仅 2026-12-22.md 因并行会话脏面延期保留，见 Execution），「当日日志存在」由 12-29.md 收口条目归零；GEN-01 regen 面照旧属并行会话；exit=1 由豁免/并行面 FAIL 构成
- pass module-tests run-20261229-0800 exit=0
- note module-tests run-20261229-0800：受影响 10 模块全绿——b2b 557 / md 167 / fin 263 / hr 83 / mfg 324 / inv 282 / cs 195 / log 96 / aps 107 / drp 68（合计 2142）；cs-dao/aps-dao 构件先行 install -DskipTests
- pass module-tests run-20261229-0810 exit=0
- note module-tests run-20261229-0810：app-erp-all Tests run 80, Failures 0, Errors 0, Skipped 1（既有 @Disabled ErpAllWebPagesCollectTest），BUILD SUCCESS
- note ib-check run-20261229-0818（nop-ib job-my7dlqa8-95/96）：**未达成 exit=0，如实记录**——并行 pom 脏面 → model-stale → maven-full 回退 600s 超时，countsUnknown；编译面 compiled:true；以 module-tests 全绿替代证明，待并行收口后复跑

## Closure

- dispatch audit #audit-20261229-erp-rule-remediation-1-e57f03c2 to audit-2
- accepted #audit-20261229-erp-rule-remediation-1-e57f03c2: 5 commit 逐 Phase 与 Targets 对齐无超范围/遗漏，checker 独立复跑本计划簇归零（style 138 / biz 942，含 hr×2 预期豁免 FAIL），hr 模块测试独立复跑全绿，日志合并/延期与文档对齐实测成立——收口通过。
- audit detail（audit-2，独立复测 2026-12-29）：① `git show --stat` 五提交对照 D1-D7 与各 Phase Targets：无并行会话文件混入（无 docs/generated、12-26.md、2026-12-26 计划、_gen 面）；抽查 diff——STYLE-TIME B2b 上界确走 `CoreMetrics.currentTimeMillis()`（冻结时钟偏离理由与 Execution 记录一致）、ERRORCODE 两码字符串原样迁入 ErpFinErrors/ErpHrErrors、mfg 8 处裸抛改 ErpMfgErrors NopException 且 snapshot×3 super 首行在位、STRUCT-03 newEntity 通道（I*Biz @Inject 均非 private + pur/mfg daoFor(X).newEntity() D4 偏离带注释）、STRUCT-13 末参 IServiceContext、STRUCT-09 save @Name("data")、STRUCT-14 mfg super 首行。② kms 独立复跑：style totalHits=138（STYLE-TIME/ERRORCODE PASS，EXCEPTION 残留仅 module-common-test harness + ErpFinPostingException 豁免簇）；biz fail=942（STRUCT-03/07/09/13 零命中，STRUCT-14 仅 hr Department:54/Position:41 两条裁定豁免预期 FAIL）——与 Verification 记录 138/942 完全吻合。③ `mvn -pl module-hr/erp-hr-service test` 独立复跑 BUILD SUCCESS 全绿。④ D5 分档核验：hr×2 P1-CK-hr-001 注释实读确为故意跳过 super（tree children 路径无效），豁免裁定成立；pur/mfg daoFor 偏离理由（mfg-service→inventory-service DAG 反向不可加依赖）成立且已记录；B2b currentTimeMillis() 冻结时钟理由成立；@NopTestConfig 短形态为语义零变更表面改写。⑤ 文档对齐：12-29.md 收口条目含 record-note 评估；git show 抽查 07-31/12-25 合并为纯追加（原条目一字未动）；2026-12-22.md 确为并行会话脏文件（docs/issues→registries 改写未提交），延期理由成立。⑥ plan-status --check 复跑见 Closure 后更新行。⑦ plan-status 残余 FAIL 属格式/工具语义而非执行缺陷：`- Executor: exec-rule-remediation（独立执行会话；…）` 带尾注不满足 consumer-ledger 严格正则 `^- Executor: <id>$`（executor identity FAIL 之源）；style/biz/orm/process 四 pass 行 exit=1 为 checker 对豁免簇 FAIL 的工具语义（计划已如实裁定），ib-check exit=75 已诚实记录待并行 pom 收口复跑——均不构成本计划审计阻塞（P2 簿记项，carrier=本计划簿记修订/后续豁免登记工作项）。
（append-only）

## Closure Findings

## Deferred But Adjudicated

- 豁免登记文档（CATCH-SWALLOW 白名单、CTRL-SVC×12、STRUCT-04/05/08 大簇口径、STRUCT-11 看板豁免、STRUCT-14 hr×2 故意偏离、STRUCT-19 仓内 provider 适配 DTO、module-common-test、ErpFinPostingException、ORM-01/02/06/07/08、E2E 各簇）——转人工裁决工作项；promotion trigger：用户或 roadmap 认领。`Next plan:` 待立。
