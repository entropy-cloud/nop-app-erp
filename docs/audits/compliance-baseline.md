**2026-10-06 per-site 裁决（plan `2026-09-21-1200-1` F3.11 批，1572→1574，+2 合法 baseline-raise）**：
1. `MaintenanceExpensePostingDispatcher#sumSparePartAmount` 新增 `daoFor(ErpAstMaintenanceCost.class)`——ast2-013 分支 a 备件分腿金额的同域成本行聚合（该类头部既有 A/U20 豁免登记组件，同域只读批量聚合，逐条 I*Biz 管道不适用批量场景）；
2. `ErpAstDepreciationScheduleProcessor#countExecutedBefore` 新增 `daoFor(ErpAstDepreciationSchedule.class)`——ast2-007 目标期前口径计数（同类既有 countExecuted 站点的同实体伴随站点，countByQuery 只读）。
两站点均为审计 finding 修复必需的同域只读聚合/计数，非绕管道；checker 实测 1574。residual 承接：`## BASELINE (machine-readable)` 块 R2c: 1553 跨批滞后 residual（见下方 F3.9 注记）不变，独立追平裁决 successor 维持。

**2026-09-17 per-site 裁决（plan `2026-09-17-0600-1` F3.9 批，1559→1569，+10 合法 baseline-raise；注记为 2026-10-06 successor-followup-closure-roadmap WI-04 f39 结束审计阻塞整改补落——原批门控声称的本注记当时未落盘）**：
本批 21 个 main 文件（+464/−61）新增 daoFor 站点 11 处、原位替换 1 处（`ErpFinBudgetScenarioCarryForwardProcessor` 的 `daoFor(ErpFinVoucherLine.class)` 行内重构），净 +10，全部为 fin2/fin3/fin4 审计 finding 修复必需的域内查询/删除/锁点，非绕管道：
1. `BankLedgerQuery` ×2 `daoFor(ErpFinVoucherLine.class)`——fin4-011 窗口凭证预载/fin4-009 勾对行 id 集合查询；
2. `BankStatementImporter` ×2（`ErpFinBankStatement`/`ErpFinBankStatementLine`）——fin4-009 账户级去重的 statement id 列表与行分批查询；
3. `ErpFinBudgetControlBiz` `daoFor(ErpFinBudgetControlLog.class)`——fin3-009 WARN 无 match 变体 ControlLog 写入（SKIPPED 场景）；
4. `IntercompanyVoucherGenerator` `daoFor(ErpFinAccountingPeriod.class)`——fin4-007 期间状态守卫的期间解析；
5. `ErpFinBudgetScenarioCarryForwardProcessor` `daoFor(ErpFinVoucherLine.class)`——fin3-007 凭证行查询（替换原行，同实体）；
6. `ErpFinConsolidationEliminationGenerateEliminationCandidatesProcessor` `daoFor(ErpFinConsolidationElimination.class)`——fin4-006 抵销候选幂等去重查询；
7. `ErpFinConsolidationEliminationPostEliminationProcessor` `daoFor(ErpFinAccountingPeriod.class)`——fin4-006 过账期间守卫；
8. `ErpFinReconciliationRunAutoReconciliationProcessor` ×2（`ErpFinReconciliationLine`/`ErpFinReconciliation`）——fin2-008 自动核销 per-partner 容错的行查询与补偿性删除。
批末 checker 实测 R2c=1569（对齐同日 known-good-baselines 与日志）。**residual 登记**：`## BASELINE (machine-readable)` 块 `R2c: 1553` 自 2026-09-12（f2.15）起跨批滞后（F3.6-F3.10 各批注记均未同步机器块），当前实测 1571 > 1553 处于失真门控配置——前置系统性状态，非本批引入；上调机器块须独立基线追平裁决计划（覆盖 1553→实测的多批 catch-up），按「回归门控规则」路由 successor。

**2026-09-17 per-site 裁决（plan `2026-09-17-0330-1` F3.8 批，1558→1559，+1 合法 baseline-raise）**：
1. `ErpFinPostingExceptionRecorder#mergeIntoExistingPending` 新增 `daoFor(ErpFinPostingException.class)`——fin-014 PENDING 合并查询（新增独立方法；原 record 方法内 daoFor 站点保留）。保护区双批准后落地。

**2026-09-17 per-site 裁决（plan `2026-09-17-0030-1` F3.7 批，1555→1558，+3 合法 baseline-raise）**：
1. `ErpSalOrderBizModel#sumConvertedQuantityByQuotation` 新增 `daoFor(ErpSalOrderLine.class)`——sal-016 分批转订单累计口径的行聚合（@BizAction 域方法）；
2. `ReceiptSettler#reverseAllSettlements` 新增 `daoFor(ErpSalReceiptLine.class)`——sal-012 收款单全部核销行查询（intra-module 聚合器既有豁免组件）；
3. `ErpFinPostingExceptionBizModel#ignorePendingByBill` 新增 `daoFor(ErpFinPostingException.class)`——sal-019 sweep 竞态通道的 PENDING 批量查询（@BizMutation 域方法）。
三站点均为审计 finding 修复必需的域内聚合/查询，非绕管道；checker 实测 1558 ≤ 新基线。

**2026-09-16 per-site 裁决（plan `2026-09-16-1230-1` F3.6 批，1553→1555，+2 合法 baseline-raise）**：
1. `ErpPurReceiveProcessor#lockOrderForToleranceAggregation` 新增 `daoFor(ErpPurOrder.class)`——pur-006 超收容差聚合前订单头悲观锁点（SELECT FOR UPDATE），族 A/U20 豁免已登记组件内的同域只读+锁操作；
2. `ReturnQtyValidator#lockReceiveLinesForAggregation` 新增 `daoFor(ErpPurReceiveLine.class)`——pur-006 退货可退量聚合前入库行去重排序锁点，同上豁免登记（文件头注释在案）。
两站点均为审计 finding（P2-CK-pur-006）修复所必需的锁机制引入，非绕管道；checker 实测 1555 ≤ 新基线。

R2c=1108 较 `docs/plans/2026-07-16-2134-1-ddd-entity-methods-daofor-convergence.md` 历史快照（965）增长 **+143**，因后续 A2/A3/B1 等深化工作新增生产代码（含跨域写豁免登记的合法新增）。该 delta 已被本次基线吸收，后续以 1108 为回归门控起点。

## R3 同步注记（plan 2026-07-24-0930-2）

`2026-07-24-0930-2`（字典与状态枚举真相统一）为 cs/mnt/mfg/qa 4 域新增 dao 层 `Erp*DocStatus` 接口 + `Erp*Constants extends` 关系，消除 approve-status/doc-status 常量重复声明。该变更**不引入任何 `new Erp*()` 实体构造**（纯接口继承），故 R3 基线 **不变（=19）**。checker 实测全 16 规则均 ≤ 基线（R2c=1108 / R3=19 / R11=0 等），无回归。

## R3/R11 同步注记（plan 2026-07-24-0605-2，F2(d) successor）

`2026-07-24-0605-2`（硬编码状态字面量→`Erp*DocStatus` 常量收敛）将全 9 域服务层 doc/approve 轴裸字面量替换为常量引用，并消除 inv `ErpInvCostAdjustProcessor`/`ErpInvLandedCostProcessor` + mfg `MrpReleaseService` 的本地重复常量定义（统一引用 dao 层 `Erp*DocStatus`）。该变更**不引入任何 `new Erp*()` 实体构造**（纯字面量→常量引用 + import 替换），故 R3 基线 **不变（=19）**；不新增 Processor 重复状态判断方法，故 R11 基线 **不变（=0）**。checker 实测全 16 规则均 ≤ 基线（R3=19 / R11=0 / R2c=1108 等），无回归。替换框/排除集边界见 `docs/audits/hardcoded-status-literal-inventory.md`。

## R12 同步注记（plan 2026-07-24-1400-1）

`2026-07-24-1400-1`（隐性共享内核显式化，F4 闭包项 #5）裁决=分支 (b)：接受 finance/master-data 的 3 个跨域语义类型（`ErpFinBusinessType` enum / `PostingEvent` DTO / `AcctSchemaResolver` dao 耦合工具）为**显式共享内核**——类型不迁移，经 owner doc 登记（`module-boundaries.md §共享内核` + `data-dependency-matrix.md`）+ 本 R12 守卫追踪跨域 import 基线。裁决依据（enum 不可降级为 SPI 接口）见 `docs/analysis/shared-kernel-extraction-decision.md`。

R12 计数口径 = import 语句级，排除 `test/` + 类型所属域（finance / master-data）+ `_gen`/`target`，与裁决文档 §2 基线一致。基线落盘值（69/66/38）经 checker 实测复核。**门控方向**：跨域 import 增长（actual > baseline）→ CI 失败，须开独立计划裁决新增消费方合理性后调高基线；类型演进（如新增 enum 常量）不触发 R12 增长（仅新增消费方文件才增长），故合法的字典扩充不受阻塞。

## 回归门控规则

- **门控方向：单向收紧**。新增命中数（实际 > 基线）→ CI 失败（regression）。命中数下降（实际 < 基线）→ CI 通过，且**鼓励**（不强制）更新本基线以反映改善。
- **调高基线的唯一途径**：开独立计划，在该计划中逐项人工确认新增命中的合理性（合理偏离 / 已登记豁免 / 需重构），并显式更新本文件的基线表与下方机器可读块。**禁止在功能 PR 中直接调高基线**。
- **门控实现方式**：CI workflow（`.github/workflows/compliance.yml`）解析 checker 汇总表，比对下方 `## BASELINE (machine-readable)` 块。checker 脚本本身保持纯报告工具，不侵入其核心逻辑（Phase 1 Decision 裁决方案 b）。

## R2b/R2c/R2d 基线下降注记（plan 2026-07-24-0605-3，F1 successor）

`2026-07-24-0605-3`（daoFor Type 1 ORM 导航可替代重构第一批）将 18 处 `daoProvider().daoFor(X).getEntityById(entity.getYId())` 替换为 ORM `<to-one>` 关系 getter（`getAsset()`/`getCategory()`/`getSourceAsset()`/`getEmployee()`/`getClaimant()`/`getSubject()`/`getVoucher()`/`getBom()`），覆盖 assets（12 处）/ finance（5 处）/ manufacturing（1 处）域 Processor + BizModel。该变更为**合规改善**（非回归），checker 实测基线下降：

- R2b（BizModel 跨域 daoFor）：319 → **317**（-2，ErpFinEmployeeAdvanceBizModel 2 处）
- R2c（全生产代码 daoFor）：1108 → **1090**（-18，全部重构站点）
- R2d（Processor daoFor(ErpMd*)）：34 → **31**（-3，finance 3 处 Processor ErpMd* 站点）

R2a 不变（=37，BizModel ErpMd* 站点未触及）。全 154 模块 `mvn clean install -DskipTests` BUILD SUCCESS + 受影响域单模块测试全绿（ast 78/fin 264/mfg 136）。本批 ORM-gap=0，剩余 Type 1 域 safe 子集为 successor。

## R2b/R2c/R2d 基线下降注记（plan 2026-07-24-2000-1，F1 successor 第二批）

`2026-07-24-2000-1`（daoFor Type 1 ORM 导航可替代重构第二批 + 收尾评估）将剩余 15 处 `daoProvider().daoFor(X).getEntityById(entity.getYId())` 替换为 ORM `<to-one>` 关系 getter（`getBaseDrpPlan()`/`getComputedDrpPlan()`/`getCarrier()`/`getEquipment()`/`getMaterial()`/`getWorkOrder()`/`getMrpPlan()`/`getSourceSalary()`/`getReceipt()`），覆盖 drp（2）/ logistics（2）/ maintenance（2）/ manufacturing（7：含 MrpReleaseService 同域只读 3 处）/ hr（1）/ sales（1）域 Processor + BizModel。该变更为**合规改善**（非回归），checker 实测基线下降：

- R2b（BizModel 跨域 daoFor）：317 → **315**（-2，BizModel 站点 ErpLogShipmentBizModel + ErpHrSalarySimulationBizModel）
- R2c（全生产代码 daoFor）：1090 → **1075**（-15，全部重构站点）
- R2d（Processor daoFor(ErpMd*)）：31 → **27**（-4，mnt/mfg 4 处 Processor ErpMdMaterial 站点）

R2a 不变（=37，BizModel ErpMd* 站点未触及）。本批 ORM-gap=0（15/15 ORM `<to-one>` 关系均已预核存在）。MrpReleaseService 裁决=选 A（局部重构 3 处同域只读 `getMrpPlan()`，豁免仅约束跨域写路径 `ErpPurOrder`，`posting-exemptions.md` 无需改动）。`findAllByQuery` Type 1 评估：全域 113 处站点中可机械替换候选 <10 → watch-only residual，不开 successor。本批收尾后 `getEntityById(FK)` **chained** 模式生产站点全域清零（仅余 2 处 Type 5 dashboard 排除）。全 154 模块 BUILD SUCCESS + 6 受影响域单模块测试全绿（mfg 136/sal 119/mnt 54/hr 113/drp 34/log 23）。

**闭包审计修正（2026-07-24）**：独立结束审计发现初始单行 grep 漏看 4 处**多行 chained** `daoFor(X)\n.getEntityById(FK)` 站点（与已重构站点同型，仅换行）：`SimulationMrpEngine.java:107-108`（→`scenario.getBaseMrpPlan()`）/ `:183-184`（→`version.getComputedMrpPlan()`）/ `ErpHrSalarySimulationBizModel.java:651-652`（→`simulation.getSourceSalary()`，与已重构 :771 同文件）/ `ErpFinBudgetControlBiz.java:151-152`（→`line.getScenario()`）。4 处均已补重构，checker 实测二次下降：R2b 315→**314** / R2c 1075→**1071**（最终 R2c 1090→1071，-19 = 15 单行 + 4 多行）。本计划累计重构 **19 处**。残余 chained 模式仅余 `ErpCtRebateSettlementBizModel` 2 处（Non-Goal 显式排除文件）。**variable-split 子模式**（`dao = daoFor(X); dao.getEntityById(FK)`，~15 处跨 fin/inv/ast/prj）为 successor（需逐处语义分析 Type 1 vs Type 2 会话豁免 vs ORM-gap，非机械替换）。

## R2c 基线下降注记（plan 2026-07-24-0941-1，F1 successor variable-split 收尾）

`2026-07-24-0941-1`（daoFor Type 1 variable-split 子模式 ORM 导航重构）完成 `getEntityById(FK)` variable-split 形态全域分类 + safe 子集重构。variable-split 权威枚举（多行 regex `IEntityDao<...> dao = daoFor(X); ... dao.getEntityById`）实测 58 文件（远超 2000-1 候选清单 16 站点）。三态分类结果：**safe Type 1 = 8 处**（FK 来自作用域托管实体 getter，ORM `<to-one>` 已建模）/ **Type 2 会话存活豁免 = 7 处 voucher-by-link 循环**（plan 明确定义）/ **ORM-gap = 1 处**（`ErpPrjProjectSettlementProcessor:270` `assetCardId` 弱指针，projects.orm.xml:954 DAG 环约束无 ORM 关联）/ 其余 ~90 处为 not-Type-1（原始 ID 参数 load-by-id 工具方法）。

safe 子集 8 处重构为 ORM 关系 getter（`line.getMaterial()`/`facility.getFundAccount()`/`fundAccount.getSubject()`/`timesheet.getActivityType()`/`project.getProjectType()`/`line.getAsset()`/`debt.getSourceArApItem()`/`line.getSourceAsset()`）。checker 实测基线下降：

- R2b（BizModel 跨域 daoFor）：314 → **314**（不变，重构站点全在 Service/Processor/Builder 非 BizModel）
- R2c（全生产代码 daoFor）：1071 → **1065**（-6 = 6 处 variable-split 移除局部 dao 变量声明；2 处 helper-wrapped 站点 `assetDao()`/`arApItemDao()` 改 getter 但 helper 方法仍含 daoFor 供 newEntity/saveEntity，不计入下降）
- R2d（Processor daoFor(ErpMd*)）：27 → **27**（不变，ast/prj Processor 的 ErpMdSubject daoFor 未触及）

R2a 不变（=37）。本批收尾后 `getEntityById(FK)` **chained + variable-split 两形态**生产站点全域清零（仅余已登记 Type 2 voucher-by-link 豁免 7 处 + Type 5 dashboard + Non-Goal 豁免文件）。全 154 模块 `mvn clean install -DskipTests` BUILD SUCCESS + 4 受影响域单模块测试全绿（inv 114/ast 78/prj 67/fin BUILD SUCCESS）。

## R3/R7 收敛注记（plan 2026-07-24-0941-2，R3 构造 + R7 clock helper 收敛）

`2026-07-24-0941-2`（R3 `new Erp*()` 构造 + R7 `System.currentTimeMillis()` 合规收敛）完成两项：

**R7（2 → 0，确定性修复）**：两处 `System.currentTimeMillis()` 直调替换为平台 helper `CoreMetrics.currentTimeMillis()`——`ErpFinGlMappingResolver:259`（GL 映射缓存 TTL 降级时间戳）+ `ErpMdExchangeRateApiClientFactory:69`（汇率 API 客户端 TTL 缓存）。平台 helper 权威来源 `../nop-entropy/docs-for-ai/04-reference/common-java-helpers.md` + AGENTS.md 平台 helper 强制规则（R13 不可降级项）。语义等价（同 epoch millis），受影响域既有测试全绿（fin 264 / md 109 含 `TestErpMdExchangeRateApiClient`）。

**R3（19 → 5，测量口径校准 + 瞬态登记）**：

1. **三态分类**（iter-1/iter-2 独立审查 + Phase 1 全量复核定终值，A=14 / B=0 / C=5）：
   - **A false positive（14 处，非 ORM 实体）**：`ErpApsSchedulingEngine`（aps 调度引擎 service 类 ×3，NOT in orm.xml）/ `ErpCrmTerritoryPipeline` + 其 3 个内部 `@DataBean`（crm，DTO/value 类，NOT in orm.xml）/ `ErpCrmPipelineAccumulator`（crm support 累加器）/ `ErpFinPostingMetricsSnapshot` + 其 `.MetricValue` 内部类 ×5（fin 跨层契约 DTO，代码注释明示「非 ORM 实体」）/ `ErpQaActionImpl`（qa 私有内部投影类，实体是 `ErpQaAction` 非 Impl）。
   - **B 合法持久化创建（0 处）**：iter-1 审查逐处核实原草案 B 站点实为 C 或 A，B 类为空。
   - **C 瞬态聚合/虚拟实体（5 处，ORM 实体作内存计算容器）**：`ErpCrmFunnelStageMetrics`（crm 纯函数引擎快照，调用方 saveEntity）/ `ErpCrmQuota`（crm 虚拟聚合行只读返回）/ `ErpHrGapAnalysis`（hr daoProvider==null fallback，已优先 newEntity）/ `ErpMfgMrpDemand`（mfg 仿真内存构造）/ `ErpSalOrderLine`（sal 赠品行评估快照，调用方持久化）。5 处代码注释均已文档化瞬态用途，符合 `nop-backend-dev` skill「ORM 实体构造反转模式」例外（纯函数引擎由调用方 new 实例化、测试直接 new，改 newEntity() 破坏无状态纯净性 + 测试可构造性），**全部保留登记**，无一改 DTO（改 DTO 破坏公共返回类型，触 Non-Goal）。

2. **测量口径校准裁决=option (c) 交叉引用 `*.orm.xml` 实体声明**（精确校准，0 FP / 0 FN）：checker 脚本运行时从源 `model/*.orm.xml` `<entity className>` 动态提取已注册实体短名白名单，R3 仅对 `new <RegisteredEntity>()` 计数。option (a) 后缀排除法否决（iter-1 审查 Major-2 实证仅能排除 ~4/14，余 ~10 非实体类无匹配后缀仍被计数）。校准后 R3 从 19 下降至真实 domain entity 构造计数 **5**（=C 子集，健康合法基线 > 0，符合 Non-Goal「不强求 R3→0」）。未来新增实体自动纳入白名单（checker 运行时动态提取），无需手工维护。

**合法持久化 B 类 baseline rationale**：B 类=0，无对象登记。B 类若未来出现（`new Erp*()` + 同方法块 `saveEntity()`）是 Nop 标准模式，非违规——但应在出现时开独立计划登记为合法基线，不在此预设。

**校准实施位置**：`docs/audits/nop-compliance-checker.sh` R3 段（构建 ENTITY_WHITELIST + 逐行 cls 提取 + `grep -qxF` 白名单比对）。全仓 `mvn clean install -DskipTests` BUILD SUCCESS（154 模块）+ 受影响域 `mvn test` 全绿（fin 264 / md 109）+ checker 复跑 R3=5 / R7=0。

## R3 同步注记（plan 2026-07-26-0300-1，F2(#3) doc-status successor）

`2026-07-26-0300-1`（doc-status 共享字典统一）将 6 域 28 列 ORM `ext:dict="erp-<domain>/doc-status"` 统一为 `erp/doc-status` + 共享 dict 创建于 `module-common-service` + 6 处内联 `<dict>` 移除 + 6 份 per-domain YAML 删除 + logistics stale 清理 + `ErpMntDaoConstants extends ErpMntDocStatus` 兼容链修复。该变更**不引入任何 `new Erp*()` 实体构造**（纯 ORM ext:dict 属性值变更 + 内联 dict 定义删除 + YAML 删除 + 一处 extends 子句扩展），故 R3 基线 **不变（=5）**。checker 实测 R3=5 与基线一致，无回归。其余 15 规则均 ≤ 基线（本计划未触及 BizModel/Processor Java 代码，R1d=28 的 +5 漂移来自前序未同步基线的计划，与本计划无关）。

## R2b/R2c/R2d 基线裁决性上调注记 + R8 checker 校准（plan 2026-07-25-1057-1）

`2026-07-25-1057-1`（合规基线漂移裁决，CI red fix）处理基线门控上线后（`2026-07-24-0930-1` 之后）由已审计深化计划引入的 daoFor 漂移 + R8 抽象基类 false positive。**漂移源全部来自已经独立草案审查 + 结束审计的计划**，其生产代码变更已经审计验证为合法跨域编排。

**R8 checker 校准**（actual 49 → 42，baseline 不变=42）：`module-common-service/` 下 7 个 `Abstract*Processor`（`public abstract class ... extends AbstractProcessor<T>`）由 `2026-07-24-2200-1` Phase 1 创建，为跨域共享抽象基类（非领域 Processor，不经 xbiz 路由，由具体子类继承后经 BizModel `@Inject` 消费）。R8 原始语义「领域 Processor 缺少 xbiz 接线」不覆盖抽象基类 → checker R8 段校准=排除 `module-common-service/` 目录（对齐 0941-2 R3 交叉引用 orm.xml 先例的「排除集」思路，Decision 选方案 A）。**残留风险**：若未来在 `module-common-service/` 新增具体（非 abstract）领域 Processor，本排除会静默豁免——届时升级为动态 `abstract class` 提取（开独立 successor）。校准实施位置：`nop-compliance-checker.sh` R8 段（find 新增 `-type d -name module-common-service -prune`）。

**R2b/R2c/R2d 基线裁决性上调**（逐项合法性分类，源计划均已审计）：

| 规则 | 旧基线 | 新基线 | 漂移源（已审计计划） | 合法性分类 |
|------|--------|--------|---------------------|-----------|
| R2b | 314 | **315** | `2026-07-24-1351-3` `ErpFinBudgetCommitmentBizModel`（承付款 sales→finance 跨域编排） | ✅ 合法跨域编排（承付款过账需读取 master-data subject + sales delivery/order） |
| R2c | 1065 | **1079** | `2026-07-24-1351-2`（intercompany +17 毛）+ `2026-07-24-1351-3`（commitment +16 毛）+ `2026-07-24-1351-1`（GL Mapping +3 毛）− 同提交内重构/移除 | ✅ 合法跨域编排（intercompany 跨公司凭证 / commitment 承付款过账 / GL Mapping 全域接入均为设计既定跨域编排） |
| R2d | 27 | **28** | `2026-07-24-1351-3` `ErpSalOrderProcessor:377`（commitment subject resolution，config-gated `erp-fin.budget-commitment-enabled` 默认 false） | ✅ 合法跨域编排（销售订单审核后置 commitment 释放钩子） |

逐站点 file:line 清单 + 源计划 + 合法性分类 + git 提交时间线核实见 `docs/plans/2026-07-25-1057-1-compliance-baseline-drift-adjudication.md` §Phase 1 Evidence。checker 复跑全 16 规则 actual ≤ baseline（R2b=315≤315 / R2c=1079≤1079 / R2d=28≤28 / R8=42≤42），CI green 恢复。

**纪律强化**（见 `docs/analysis/governed-path-cost-evaluation.md` §基线漂移复发防护）：功能计划的生产代码新增 daoFor 后，closure audit 须核实 checker 基线是否漂移；若漂移则须在 closure 前开独立基线裁决计划（或在 closure gates 中显式记录「基线漂移已知，归 successor 基线裁决计划」）。本计划为先例。

## R8 二次校准（per-mutation 排除）+ R2c 上调注记（plan 2026-07-25-1057-2）

`2026-07-25-1057-2`（per-mutation Processor 文件拆分）将 27 个含至少 1 个标准审批 S-mutation 的 monolithic Processor 拆分为 149 个 per-mutation 文件，每个继承对应 `Abstract*Processor<T>`（`AbstractApproveProcessor` / `AbstractRejectProcessor` / `AbstractSubmitForApprovalProcessor` / `AbstractReverseApproveProcessor` / `AbstractWithdrawApprovalProcessor` / `AbstractCancelProcessor`）。拆分候选范围裁决见 `docs/analysis/per-mutation-processor-split-plan.md`（42 Processor 中 15 个无 S-mutation 故不拆分，27 个有 S-mutation 拆分；实际产出 149 per-mutation 文件，修正原估 ~250）。

**R8 checker 二次校准**（actual 191 → 42，baseline 不变=42）：per-mutation Processor 文件（如 `ErpPurOrderApproveProcessor`）经 BizModel `@BizMutation` → `@Inject` 路由消费（非 Processor xbiz 接线），R8 原始语义「领域 Processor 缺少 xbiz 接线」不覆盖 per-mutation 子类（其路由面是 BizModel `@BizMutation`，而 BizModel 已有自身方法声明经反射自动生成 GraphQL schema）。校准=checker R8 段循环内跳过类体含 `extends Abstract*Processor` 的文件（content-based 排除，对齐 1057-1 排除集思路）。**残留风险**：若未来 per-mutation Processor 不继承抽象基类（如手写 per-mutation 类未 `extends Abstract*`），本 grep 会漏排除——届时升级为 per-mutation 文件命名规则动态匹配（开独立 successor）。校准实施位置：`nop-compliance-checker.sh` R8 段 while 循环内新增 `grep -qE 'extends Abstract[A-Z][a-zA-Z]*Processor'` 早退。

**R2c 基线裁决性上调**（1065 旧基线 → 1057-1 已上调至 1079 → 本计划上调至 **1228**）：

| 规则 | 旧基线 | 新基线 | 漂移源（本计划） | 合法性分类 |
|------|--------|--------|------------------|-----------|
| R2c | 1079 | **1228** | 149 个 per-mutation Processor 每个文件实现抽象基类的 `protected IEntityDao<T> dao()` 抽象方法，方法体 `return daoProvider.daoFor(<EntityClass>.class);` 一行，是 AbstractProcessor<T> 编排骨架（`requireEntity` / `dao().updateEntity(entity)`）的强制契约。149 × 1 daoFor = +149 | ✅ 抽象基类契约强制（每个 per-mutation Processor 是独立 IoC bean，须独立实现 dao() 而非共享静态辅助；`daoProvider.daoFor(<EntityClass>)` 是 Nop 平台读取托管实体 DAO 的标准方式，非业务跨域编排） |

R2a/R2b/R2d 不变（per-mutation Processor 不是 BizModel 故不命中 R2a/R2b；不在跨域 ErpMd* 站点故不命中 R2d）。逐站点证据：每个 per-mutation Processor 文件均含 `protected IEntityDao<T> dao() { return daoProvider.daoFor(<EntityClass>.class); }` 方法体（plan 1057-2 Phase 1-4 拆分产出）。checker 复跑全 16 规则 actual ≤ baseline（R8=42≤42 / R2c=1228≤1228），CI green 保持。

**R2c 后续治理方向（successor）**：149 处 `dao()` 方法的 daoFor 调用是抽象基类契约的机械产物（每个 per-mutation Processor 重复一行），可用以下方式消除（非本计划范围）：
- (a) AbstractProcessor<T> 改用 `Class<T>` 构造参数 + `daoProvider.daoFor(entityClass)` 单次解析缓存（破坏当前无构造函数签名，影响所有子类）
- (b) AbstractProcessor<T> 改用 Nop 泛型反射 (`io.nop.core.type.GenericTypeResolver`) 推断 T 的具体类（运行时反射开销，且 Java 泛型擦除需保留 Class 字段）
- (c) 接受当前 +149 daoFor 为抽象基类代价（基线 1228 永久接受）

本计划裁决=选 (c)（接受基线上调），(a)/(b) 为 successor 候选。

## R1d/R10/R6 checker 注释排除校准 + 基线裁决注记（plan 2026-07-27-0823-1）

`2026-07-27-0823-1`（R1d/R10/R6 合规基线裁决 + checker 注释校准，CI red fix）处理 R1d baseline=23 / actual=28 的 +5 漂移（CI red）+ R10/R6 grandfathered 基线（51/7）的注释虚假命中主导问题。三规则 checker 原始 grep 均不区分代码行与 javadoc/注释行，与 R8 content-based 排除先例（1057-1/1057-2）同型缺陷。

**checker 注释排除校准**（per-rule option b，不动 `rgrep_bizmodel`/`rgrep_prodjava` helper，避免影响已稳定的 R1a/R1b/R1c/R2a/R2b）：R1d/R6/R10 三规则 grep 管道后追加 `grep -vE ':[0-9]+:[[:space:]]*(\*|//|/\*|\*/)' | grep -vE '\{@code|\{@link'`——排除 javadoc 续行（`*`）+ 行注释（`//`）+ 块注释开闭（`/*`/`*/`）+ `{@code`/`{@link` 安全网。校准对齐既有 checker 行级启发式风格（不引入 AST 解析，Non-Goal 显式排除）。校准实施位置：`nop-compliance-checker.sh` R1d/R6/R10 段。**残留风险**：块注释 `/* ... */` 跨行命中（无 `*` 续行前缀）漏排除——三规则 Phase 1 实测为 0；若未来出现升级为 AST 解析（开独立 successor）。

**基线裁决**（注释校准后 actual 反映真实代码站点，逐项合法性分类）：

| 规则 | 旧基线 | 新基线 | actual（校准后） | 合法性分类 |
|------|--------|--------|------------------|-----------|
| R1d | 23 | **17** | 17 | ✅ 17 处全部为同域只读内部辅助查询（crm 6 + master-data 8 + sales 3），绕过 CrudBizModel findList 管道的 objMeta 过滤/字段投影为有意设计（C3 日期范围互斥校验 + 价格清单维度查询 + 树形递归 + 唯一性前置友好校验），每处代码注释明示理由。owner doc 背书：`docs/design/date-ranged-validity-pattern.md`（C3）+ 各 BizModel inline 注释。 |
| R10 | 51 | **6** | 6 | ✅ 6 处全部为 `docs/architecture/processor-extension-pattern.md` 硬规则 1 文档化的合法跨域失败隔离事务边界——ErpFinVoucherBizModel post/reverse Facade `@Transactional(REQUIRES_NEW)`（2）+ ErpFinPostingExceptionRecorder/ErpFinDeferredPostingRetryHelper 的 `runInTransaction(...REQUIRES_NEW...)` 独立事务（4）。代码注释 `nop-check: allow @Transactional(REQUIRES_NEW)` 交叉引用 owner doc。 |
| R6 | 7 | **2** | 2 | ✅ 2 处 = R10 BizModel 子集（ErpFinVoucherBizModel post/reverse），同 R10 owner doc 背书。 |

**R1d +5 漂移源裁决**：经 `git diff bd8540037..HEAD -- '*BizModel.java' | grep findAllByQuery` 核实，+5 checker 漂移**全部来自单一已审计计划** `2026-07-26-0315-1`（C3 sales 定价推广）——3 处真实 `dao().findAllByQuery` 调用（ErpSalPricingRule/PriceListLine/PriceList）+ 2 处 javadoc 注释行，全部晚于基线锚点 `bd8540037`（2026-07-24 11:43:20）。master-data BizModels 的 findAllByQuery 调用由 `2026-07-21-2225-1`（C3，2026-07-21）+ `2026-07-21-1206-1`（C2，2026-07-21）落地，均早于基线锚点已计入 baseline 23，post-baseline diff 为 0 不构成漂移。漂移经注释校准（排除 2 javadoc 行）+ 裁决性下调基线（23→17，吸收 3 真实调用并反映真实代码计数）双重吸收。

逐站点 file:line 清单 + 三态分类（A 真实代码 / B javadoc / C 行注释）+ git 提交时间线核实 + Decision 理由见 `docs/plans/2026-07-27-0823-1-r1d-r10-r6-compliance-baseline-adjudication.md` §Phase 1 Evidence。checker 复跑全 16 规则 actual ≤ baseline（R1d=17≤17 / R6=2≤2 / R10=6≤6），R1d CI red 解除，CI green 恢复。

**纪律强化引用**：checker 注释排除校准是测量口径修正（非基线放水），对齐 `docs/analysis/governed-path-cost-evaluation.md §基线漂移复发防护 + checker 校准范式`（R3 orm.xml 白名单 + R8 排除集 + R8 per-mutation 排除 + 本计划 R1d/R6/R10 注释排除四先例构成的 checker 校准范式矩阵）。校准后基线语义清晰反映真实代码站点，未来注释增减不再触发虚假漂移。

## M0 锚点注记（审计-修复回归起点，plan 2026-07-27-1015-1）

> 本段是 `audit-remediation-roadmap.md` M0.3 工作项实测落锚：为 MA1–MA7 审计与 MR 修复提供可对比的回归起点。MV 验证里程碑（V.1/V.2）将对比此锚点。

| 字段 | 值 |
|------|----|
| 锚定日期 | 2026-07-27 |
| HEAD commit | `0e963531d4b07d44b593828a7aab048ea0c9d3db` |
| 工作树状态 | dirty（仅文档变更：scope matrix / arm-index / 本文件 M0 段 / roadmap / 计划；零 Java/ORM/契约变更） |
| compliance checker | `bash docs/audits/nop-compliance-checker.sh` → 全 19 规则 actual ≤ baseline（精确匹配，0 漂移） |
| mvn build | `mvn clean install -DskipTests` → BUILD SUCCESS（156 reactor 模块，0 errors） |
| mvn test | `mvn test` → BUILD SUCCESS（**0 failures / 0 errors / 1 skipped** = 已知 `ErpAllWebPagesCollectTest` `@Disabled`，见 `known-good-baselines.md §Known Failures (Accepted)`） |

**Compliance 规则汇总快照**（与上文 BASELINE machine-readable 块逐行精确一致，0 漂移）：

| 规则 | Baseline | Actual（HEAD=0e963531d） | 状态 |
|------|----------|--------------------------|------|
| R1a/R1b/R1c | 0/0/0 | 0/0/0 | ✅ |
| R1d | 17 | 17 | ✅ |
| R2a/R2b/R2c/R2d | 37/315/1228/28 | 37/315/1228/28 | ✅ |
| R3 | 5 | 5 | ✅ |
| R4/R5 | 0/0 | 0/0 | ✅ |
| R6 | 2 | 2 | ✅ |
| R7 | 0 | 0 | ✅ |
| R8 | 42 | 42 | ✅ |
| R10 | 6 | 6 | ✅ |
| R11 | 0 | 0 | ✅ |
| R12a/R12b/R12c | 69/66/38 | 69/66/38 | ✅ |

**测试计数说明**：本次实测 `mvn test` 单元测试方法计数 = **1756**（surefire per-module 汇总，per-module 0 failures / 0 errors / 1 skipped）。roadmap `§框架/平台复用` 与 `§当前基线` 中历史引用的「~2890 测试」与实测不符（1756）—— 该数字应理解为起草期粗估，已被本次实测修正。MV V.1 验证里程碑以本注记的 1756 为对比起点，不依赖 ~2890。该项为文档计数漂移（非 CI red），后续 roadmap / project-context 文案修正归 G.4（已知失败模式与基线文案更新工作项）处理，不阻塞 M0 闭包。

## F15 i18n 基线注记（plan 2026-07-29-0749-3，A4.9 全域 i18n 完整性审计）

> 本段是 F15 i18n regression gate 的回归门控基线，由 MA4 工作项 A4.9（全域 i18n 完整性审计）首次落锚。与本文件主体 F8 compliance checker（`nop-compliance-checker.sh`）不同，F15 由独立的 `docs/audits/i18n-coverage-checker.sh` 承载。MV 验证里程碑（V.1/V.2）对比此锚点。

| 字段 | 值 |
|------|----|
| 锚定日期 | 2026-07-29 |
| 审计工具 | `bash docs/audits/i18n-coverage-checker.sh`（quality + `--strict` 双模式） |
| 扫描范围 | 全域 19 业务域手写 `*.view.xml` + `erp-*.action-auth.xml`（排除 `/target/` `/​_dump/` `/​_gen/`）= **373 文件**（354 view.xml + 19 action-auth.xml） |
| quality 缺陷基线（DEFECTS） | **0** |
| strict 覆盖缺口基线（COVERAGE GAPS） | **0** |
| 域级覆盖率 | 19 域全域 ~100%（无系统性缺口域） |
| 双模式 EXIT | 0（PASS） |

**基线来源**：plan `2026-07-29-0749-3-audit-remediation-ma4-i18n-coverage.md` Phase 1 实测（独立复跑 `i18n-coverage-checker.sh` 双模式确认 frontend-ui-roadmap F15 英文化批次零基线稳定，与起草时实测一致无漂移）。报告详见 `docs/audits/2026-07-29-0749-arm-ma4-i18n-coverage.md`。

**门控方向**：与 F8 同向收紧。quality 缺陷 > 0 或 strict 缺口 > 0 = 回归。**门控状态**：F15 checker **已接入 CI workflow** `.github/workflows/compliance.yml` i18n job（R3.7，plan 2026-07-31-1439-3），live guard——defects>0 或 gaps>0 触发 CI red。接入对齐 F8 `nop-compliance-checker.sh` 的 CI 接入模式（option b「gate 逻辑在 CI / checker 保持纯 reporter」），由 A7.4（CI/guard 激活审计）裁决落地。本基线登记为 A7.4 持续激活验证的起点。

## V.2 compliance 漂移裁决注记（plan 2026-07-31-1705-2，MV V.2）

`2026-07-31-1705-2`（全量验证基线：构建/测试绿 + compliance 基线裁决）是审计-修复回归起点的**首次全量绿基线复确认**。V.1 落定：`mvn clean install -DskipTests` BUILD SUCCESS（**156 reactor 模块**——权威值，消除 154 vs 156 口径分歧，落定=156）+ `mvn test` 0 failures / 0 errors / **1 skipped**（`ErpAllWebPagesCollectTest @Disabled`）+ 单测方法计数 **1902**（M0 锚点 1756 +146，由 post-M0 R3.x/R3.4 等深化计划新增测试）。

V.2 对照 M0 锚点（HEAD=`0e963531d`，全 19 规则 0 漂移）复跑 `nop-compliance-checker.sh` 实测 5 项 post-M0 漂移（与 A7.4 §残留风险「5 项 post-audit compliance 回归」一致，A7.4 已将其 deferred 至 MV V.2）。本计划逐项裁决：每项 `Fix`（驱动回降）或 `adjudicated baseline-raise`（经独立计划裁决上调 BASELINE 块 + per-site 证据）。**操作性门控基线**=本文件 §BASELINE 机器可读块（已含历次裁决性上调）；「M0 基线」是概念锚点。

**裁决汇总表**：

| 规则 | M0 锚点 | 漂移后实测 | 裁决 | 新基线 | 来源 |
|------|---------|-----------|------|--------|------|
| R5（@Inject private） | 0 | 1 | **Fix**（移除 `private` → 包级可见） | **0**（不变） | `module-common-service/.../auth/ErpRoleDataAuthChecker.java:30-31` `@Inject private IDaoProvider` 违反 Nop IoC 硬规则「@Inject 字段不能 private」（AGENTS.md + nop-backend-dev skill 反模式表），Fix 候选正确。R3.4（plan `2026-07-31-1023-3`）新增的 config-gated checker 经 `@Inject` 字段注入 IDaoProvider，setter `setDaoProvider` 并存——移除 `private` 修正为包级可见（对齐全仓 9+ 处 `@Inject IDaoProvider daoProvider;` 范式），setter 保持不变。Fix 后 checker 复跑 R5=0。 |
| R2a（BizModel daoFor(ErpMd*)） | 37 | 38 | **baseline-raise** | **38** | +1 唯一新站点=`module-finance/.../entity/ErpFinReconciliationBizModel.java:460` `daoProvider().daoFor(ErpMdSubject.class)`（finance→master-data 跨域只读：AR/AP 核销读取 master-data 核算科目）。git diff 证伪另两候选文件（ErpB2bAsnBizModel:267 / ErpFinBudgetCommitmentBizModel:122,131）为 pre-existing（锚点已存在，仅行号偏移）。合法跨域只读聚合。 |
| R2b（BizModel daoFor(Erp*)） | 315 | 325 | **baseline-raise** | **325** | 净 +10（+11 新增 −1 移除）。per-site 分类（git diff `*BizModel.java` 锚点..HEAD）：新增站点绝大多数为**同域内部实体访问**（b2b/ErpB2bAsnBizModel×2−1 / cs/ErpCsTicketBizModel ErpCsTicketAction / fin/ErpFinDashboardBizModel+ErpFinReportBizModel ErpFinAccountingPeriod / fin/ErpFinIntercompanyMatchBizModel ErpFinIntercompanyMatch+ErpFinVoucher+ErpFinVoucherLine / hr/ErpHrShiftAssignmentBizModel / log/ErpLogShipmentBizModel）+ 1 跨域只读（fin→md ErpMdSubject，即 R2a +1）。R2b 计数口径含同域 daoFor（checker 不区分同/跨域），均为合法 IDaoProvider 范式，无 B 类「重构为 I*Biz」候选。 |
| R2c（全生产代码 daoFor() 总量） | 1228 | 1250 | **baseline-raise** | **1250** | 净 +22（=R2b BizModel 增量 + 非 BizModel 生产代码增量）。非 BizModel 新站点 per-site（git diff 锚点..HEAD，排除 test/）：aps/ErpApsSchedulingProcessor(ErpApsCapacityReservation 同域) / ast/ErpAstDepreciationScheduleProcessor(ErpAstAsset 同域) / common/ErpOrgIsolationQueryTransformer(generic daoFor(clazz)，R1.29 org 隔离查询转换器 config-gated) / fin/ErpFinBudgetScenarioProcessor(ErpFinAccountingPeriodStatus+ErpFinAccountingPeriod 同域×2) / fin/ErpFinDeferredPostingRetryHelper(ErpFinPostingException 同域) / fin/ErpFinAccountingPeriodProcessor(ErpFinPostingException 同域 + ErpInvLandedCost 跨域只读[期间结账清理] + ErpAstDepreciationSchedule 跨域只读[期间结账折旧清理]) / inv/StandardCostingStrategy(ErpInvStockMoveLine 同域) / inv/StockMoveBookkeeper(ErpInvStockBalance 同域×2) / mnt/ScheduleDueGenerator(ErpMntVisit 同域) / mfg/MrpReleaseService(ErpMfgMrpPlanLine 同域) / pur/PaymentSettler(ErpPurInvoiceLine 同域)。跨域站点（fin→inv/ast 期间结账清理只读）经 owner doc `processor-extension-pattern.md` + `data-dependency-matrix.md` 背书，无 B 类候选。 |
| R12c（共享内核 import AcctSchemaResolver） | 38 | 40 | **baseline-raise** | **40** | +2 新 import（git diff 锚点..HEAD）：`module-finance/.../dashboard/ErpFinDashboardBizModel.java` <!-- doc-ref: example reason="缩略显示路径，非字面路径" --> + `module-finance/.../report/ErpFinReportBizModel.java` <!-- doc-ref: example reason="缩略显示路径，非字面路径" -->（finance 看板/报表消费共享内核 `AcctSchemaResolver` 做账套感知聚合）。R12 已裁决基线 69/66/38 为共享内核代价（`shared-kernel-extraction-decision.md` 背书分支 (b) 显式共享内核），新增消费方为合法跨域引用。 |

**Fix 实施**：`ErpRoleDataAuthChecker.java:30-31` `private IDaoProvider daoProvider` → 包级可见（移除 `private`），`mvn compile -pl module-common-service -am` BUILD SUCCESS，checker 复跑 R5=0。

**BASELINE 块更新**：仅 R2a/R2b/R2c/R12c 裁决性上调（R5 因 Fix 不动=0）。checker 复跑全 19 规则 actual ≤ baseline（零裸漂移）。本裁决纪律对齐 `1057-1`/`1057-2`/`0823-1` 先例（基线漂移须经独立计划裁决 + per-site 证据 + 显式更新 BASELINE 块）。逐站点 file:line + git 提交时间线核实见 `docs/plans/2026-07-31-1705-2-v1-v2-full-build-test-and-compliance-baseline-adjudication.md` §Phase 2 Evidence。

## R6.8 MR6 后 compliance 基线集中裁决注记（plan 2026-08-01-0656-1）

`2026-08-01-0656-1`（R6.8 全量验证 + 完成判据核验 + compliance 基线集中裁决）处理 R6.1–R6.7（256 个 D-mutation per-mutation 拆分）累积的 compliance 漂移。漂移源全部来自已经独立草案审查 + 结束审计的 R6.x 计划，其生产代码变更已经审计验证为合法 per-mutation 架构。

**R8 checker 三次校准**（actual 248 → **0**，baseline 42 → **0**）：MR6 的 256 per-mutation D-mutation Processor 是 self-contained（`process()` + protected step，不 `extends Abstract*Processor`），经 BizModel `@Inject` 路由（非 xbiz），R8 原始语义「领域 Processor 缺少 xbiz 接线」不覆盖任何「被其他生产代码消费」的 Processor——本项目接线路径统一为 BizModel Java 直接调用（`processor-extension-pattern.md §"Processor → BizModel 接线"`），xbiz 非 Processor 契约层。校准=Decision 方案 (a)：R8 循环内排除 (1) `module-common-service`（一次校准 1057-1）+ `extends Abstract*Processor`（二次校准 1057-2）(2) 域级 `abstract` 基类（R6.7 `Abstract*Processor`，content-based `abstract class` 检测）(3) 被任何其他生产 `.java` 文件引用的 Processor（构建「被 ≥2 个不同生产文件引用」白名单 = 自身定义 + ≥1 消费方）。校准后 R8 = 真孤儿 Processor（无任何消费方），2026-08-01 实测全域 **0 孤儿**。**残留风险**：(a) 自引用孤儿（仅在自身文件出现，`uniq -c=1`）仍计——正确；(b) 仅被 test 引用的 Processor 计孤儿——正确（test-only=未真正接线）；(c) 未来若需精确 BizModel 可达性分析（含跨 Processor 传递消费），开独立 successor 升级。校准实施位置：`nop-compliance-checker.sh` R8 段（新增 `consumed_processors` 白名单构建 + abstract 检测 + 白名单 membership 跳过）。**R8 baseline 裁决性下调 42→0**：反映校准后真实语义（孤儿 Processor），非基线放水。

**R2c 基线裁决性上调**（1250 → **1380**，+130）：漂移源 = R6.1–R6.7 新增 256 个 per-mutation Processor 各实现抽象基类/编排骨架的 `dao()` 方法 `return daoProvider.daoFor(<EntityClass>.class)` 一行（对齐 1057-2 +149 先例——每 per-mutation Processor 是独立 IoC bean，须独立实现 dao() 而非共享静态辅助；`daoProvider.daoFor(<EntityClass>)` 是 Nop 平台读取托管实体 DAO 的标准方式，非业务跨域编排）。实仓 293 个生产文件含 `daoProvider.daoFor(`。逐站点证据：每个 MR6 per-mutation Processor 文件均含 `daoProvider.daoFor(<EntityClass>.class)` 调用（R6.1-R6.7 拆分产出）。R2c 后续治理方向（AbstractProcessor 泛型重构消除 dao() 契约产物）维持 1057-2 裁决选 (c) 接受基线上调，(a)/(b) 为 successor 候选（Non-Goal，本 plan 不动）。

**R2d 基线裁决性上调**（28 → **32**，+4）：漂移源 = MR6 per-mutation Processor 读取 master-data 实体（跨域只读聚合）。32 个 Processor/Dispatcher/Engine `daoFor(ErpMd*)` 站点全部为合法跨域只读：ErpMdSubject（GL 过账科目解析：assets 9 PostingDispatcher + finance 5 + purchase 2 + sales 1 + projects 1 + AbstractErpFinReconciliation 1）/ ErpMdMaterial（成本：mfg MrpEngine 2 + SimulationMrpEngine 3 + SubcontractOrder/WorkOrder Processor 2 + b2b AsnCreateReceive 1）/ ErpMdCurrency（汇率：fin NotesReceivable 1 + md RefreshRates 1）/ ErpMdEmployee（报销过账：fin EmployeeAdvance/ExpenseClaim Dispatcher 2）/ ErpMdAcctSchema（账套：mnt 2 PostingDispatcher）。无 B 类「应重构为 I*Biz」候选（跨域只读聚合，经 owner doc `processor-extension-pattern.md` + `data-dependency-matrix.md` 背书）。

**R1d/R2a/R2b 改善回写基线**（17→**14** / 38→**34** / 325→**240**）：R6.x 重构将 BizModel `findAllByQuery`/`daoFor(ErpMd*)`/跨域 `daoFor(Erp*)` 大量下移到 Processor（per-mutation Processor 持有原本在 BizModel 的跨域只读聚合），checker 实测下降。门控方向为单向收紧（下降自动 PASS），回写基线反映真实代码计数（鼓励）。

逐站点 file:line + 漂移分类 + Decision 理由见 `docs/plans/2026-08-01-0656-1-r6-8-mr6-full-verification-completion-criteria.md` §Phase 1 Evidence。checker 复跑全 19 规则 actual ≤ baseline（R8=0≤0 / R2c=1380≤1380 / R2d=32≤32 / R1d=14≤14 / R2a=34≤34 / R2b=240≤240），exit 0，CI green。

## post-R6.8 compliance 基线漂移裁决注记（plan 2026-08-02-0651-1）

`2026-08-02-0651-1`（post-R6.8 compliance 基线漂移裁决，CI red fix）处理 R6.9 per-mutation Processor 补拆（plan `2026-08-01-0803-1`，MR6 closure successor）引入的 compliance 漂移。漂移源全部来自已经独立草案审查 + 结束审计的 R6.9 计划（MR6 已 CLOSED），其生产代码变更已经审计验证为合法 per-mutation 架构。

**漂移源对账**（`git diff 252a6a387..HEAD -- '*.java' ':!*/src/test/*'`，锚定 R6.8 基线 commit `252a6a387`）：

| 文件 | 角色 | ADD | RM | 净 | 源 commit |
|------|------|-----|----|----|-----------|
| `ErpFinBudgetScenarioRollForwardProcessor`（fin，新） | per-mutation Processor | 5 | 0 | +5 | `fb5e7d5c3` |
| `ErpFinBudgetScenarioCarryForwardProcessor`（fin，新） | per-mutation Processor | 9 | 0 | +9 | `fb5e7d5c3` |
| `ErpFinBudgetScenarioProcessor`（fin，facade） | 旧 monolithic Processor | 0 | 14 | −14 | `fb5e7d5c3`（rollForward/carryForward 内联逻辑下移到 2 新 Processor） |
| `ErpInvCostingReclosePeriodCostsProcessor`（inv，新） | per-mutation Processor | 11 | 0 | +11 | `99c42f6da` |
| `ErpInvCostingBizModel`（inv） | BizModel | 0 | 11 | −11 | `99c42f6da`（reclosePeriodCosts D-mutation 下移到 Processor） |
| `ErpMdSupplierApprovalSuspendByPartnerProcessor`（md，新） | per-mutation Processor | 2 | 0 | +2 | `6aaaf6bcb` |
| **合计** | | **27** | **25** | **+2** | 与 checker R2c delta (+1382−1380=+2) 精确吻合 |

**基线裁决**（逐项合法性分类，源计划 `2026-08-01-0803-1` 已审计）：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2d | 32 | **34** | 34 | **baseline-raise**（+2） | +2 net-new 站点全部 = `ErpMdSupplierApprovalSuspendByPartnerProcessor:47,74`（2 处 `daoFor(ErpMdSupplierApproval.class)`），**同域** master-data Processor 读取本域实体（非跨域违规——R2d 原始语义关注的是跨域 Processor 读 master-data，本处为 master-data 域内）。类 javadoc 明示 daoProvider 选择理由：BizModel 已 `@Inject` 本 Processor，反向注入 `IErpMdSupplierApprovalBiz` 形成循环依赖；按 partnerId+status 的批量查询非 FK 导航，无 ORM `<to-one>` getter 可替代；Processor 非 CrudBizModel 子类故无 `dao()` 方法。比 R6.8 接受的 32 处跨域 ErpMd* 站点更轻（同域 vs 跨域）。 |
| R2c | 1380 | **1382** | 1382 | **baseline-raise**（+2 净） | R2c +2 净 **全部来自** 上表 R2d 的 2 处同域 daoFor（master-data SupplierApproval）。finance BudgetScenario（+14/−14=0 净）与 inventory InvCosting（+11/−11=0 净）为完美平衡的 per-mutation 拆分迁移，0 净贡献。对齐 R6.8 +130 / 1057-2 +149 先例：per-mutation Processor `daoProvider.daoFor(<EntityClass>)` 是 Nop 平台读取托管实体 DAO 的标准方式，非业务跨域编排。无 B 类「应重构为 I*Biz」候选。 |
| R2b | 240 | **229** | 229 | **改善回写**（−11） | 11 处 `daoFor(ErpInv*)` 从 `ErpInvCostingBizModel` 下移到 `ErpInvCostingReclosePeriodCostsProcessor`（全部 ErpInv* 同域库存实体：StockLedger×3/StockBalance×2/StockMove/StockMoveLine/CostLayer×4）。BizModel→Processor 下移是 per-mutation 架构的合法重构（对齐 R6.8 产生 R2b 325→240 的 −85 改善先例）。门控方向为单向收紧（下降自动 PASS），回写基线反映真实代码计数（鼓励）。 |

**为何 R6.9 closure 未捕获**：各 R6.9 closure 日志记录「compliance exit 0」指的是 checker 脚本退出码——checker 是**纯 reporter**（`compliance-baseline.md §回归门控规则` + `compliance.yml` 注释：option b「gate 逻辑在 CI / checker 保持纯 reporter」），脚本退出码恒为 0，不反映 actual vs baseline。真正的门控判定在 `compliance.yml` `Enforce baseline gate` step（python 解析 actual > baseline => `sys.exit(1)`）。R6.9 closure 误把脚本退出码当作门控通过，致 R2c/R2d +2 漂移累积——即 `project-context.md §已知失败模式（Compliance 基线漂移）` 描述的复发模式。本裁决是闭合回路复跑 checker 后的集中裁决，对齐 3 先例（`1057-1` / `1705-2` / `0656-1`）。

**0 处 Fix 候选**：R2d +2 同域站点无 ORM `<to-one>` getter 可替代（非 FK 导航）+ 无 I*Biz 可注入（循环依赖），全部裁定 baseline-raise。本裁决纯基线对账 + 文档更新，零生产代码变更（Non-Goals 守约）。

逐站点 file:line + 漂移分类 + Decision 理由（含替代方案否决理由 + 残留风险）见 `docs/plans/2026-08-02-0651-1-compliance-baseline-drift-adjudication.md` §Phase 1 Evidence。checker 复跑全 19 规则 actual ≤ updated baseline（R2b=229≤229 / R2c=1382≤1382 / R2d=34≤34，其余=基线），exit 0，CI green 恢复。

## R2c/R10 同步注记（plan 2026-08-07-1932-3，RC-R1.2 银行对账自动红冲调度接线）

`2026-08-07-1932-3`（RC-R1.2，P1-RC-005）新增 batch helper `ErpFinBankReconAutoReverseHelper`（`module-finance/erp-fin-service/.../bankrecon/`），引入 **R2c +1 / R10 +1**，全部为同一既有文档化 pattern 类：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2c | 1382 | **1383** | 1383 | **baseline-raise**（+1） | `ErpFinBankReconAutoReverseHelper.findCandidates:114` 1 处 `daoProvider.daoFor(ErpFinBankReconciliation.class)` ——batch helper 非 BizModel/Processor，无法经 I*Biz 注入扫描查询（IBiz 接口为 force-lazy-property 惰性注入，helper 于容器启动后懒创建时该属性不注入）；直接对齐既有同型 batch helper `ErpFinDeferredPostingRetryHelper`（R2c 基线已含其 4 处 daoFor）。无 ORM `<to-one>` getter 可替代（候选筛选按 docStatus+reconciliationDate 非 FK 导航）。 |
| R10 | 6 | **7** | 7 | **baseline-raise**（+1） | `ErpFinBankReconAutoReverseHelper.reverseOne:93` 1 处 REQUIRES_NEW——单条红冲独立事务 + try/catch WARN 失败隔离（CLOSED 期间候选逐条隔离不中断批次），对齐 R10 校准注记文档化的合法失败隔离事务边界（`ErpFinDeferredPostingRetryHelper` 同型站点已在基线 6 处内）。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=229 / R2c=1383 / R2d=34 / R3=5 / R10=7 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 恢复。独立结束审计按本注记 per-site 证据复核。

## R2c 基线上调注记（plan 2026-08-08-2219-3，RC-R1.18/19 sales 退货成本策略 + 守卫族）

`2026-08-08-2219-3`（RC-R1.18 退货成本策略 config 化 + RC-R1.19 已核销发票/期间 CLOSED pre-approve 守卫族）在 `module-sales/erp-sal-service` 新增 4 处生产代码 `daoFor()`，引入 **R2c +4**。逐站点均已核验「无法经 I*Biz 注入替代」的技术约束（含一次 I*Biz 改造实验证实 objMeta 限制），全部为既有文档化 pattern 的合法同型新增：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2c | 1388 | **1392** | 1392 | **baseline-raise**（+4） | 4 处逐站点见下（均经核验无法以 ICrudBiz.findList 替代）：(1) `ReturnCostStrategyResolver.findAvgCost:78` `daoFor(ErpInvStockBalance)` ——cross-domain（sal→inv）current 成本策略；dispatcher `computeTotalCost` 运行于 Facade `IErpFinVoucherBiz.post` 的 REQUIRES_NEW 隔离事务、`IServiceContext` 不可达（`ICrudBiz.findList` 需 context 入参不可用）；对齐既有跨模块 DAO 直读先例 `AcctSchemaResolver.resolvePrimarySchemaId(daoProvider,...)`（`SalInvoice/SalReceiptPostingDispatcher` 已在基线，resolver javadoc 显式登记该先例）。(2) `ErpSalReturnProcessor.findPeriodByDate:349` `daoFor(ErpFinAccountingPeriod)` ——cross-domain（sal→fin）期间 CLOSED 守卫；`ICrudBiz.findList` 经 BizModel 管道强制 objMeta filterable-field 校验，`startDate/endDate/orgId` 非 objMeta-filterable → `nop.err.biz.prop-not-support-filter-op`（I*Biz 改造实验致 `TestErpSalReturnCostAndGuards` 12/12 回归失败已实测验证），须 raw DAO `findAllByQuery` 绕过 objMeta；finance `resolveOpenPeriod:509` 同域 daoFor 先例。(3) `ErpSalReturnProcessor.findInvoiceIdsByDeliveryLines:361` `daoFor(ErpSalInvoiceLine)` ——same-domain（sal）发票行反查；对齐 `ReturnRefundOrchestrator:80`「`daoFor` 处理同模块实体」文档化先例。(4) `ErpSalReturnProcessor.findApprovedInvoices:374` `daoFor(ErpSalInvoice)` ——same-domain（sal）已审核发票查询；对齐 `ReturnRefundOrchestrator:70` 同模块 daoFor 先例。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R2c=1392≤1392，其余 = 基线），CI green 保持。该裁决对齐 `2026-08-07-1932-3`（RC-R1.2）batch helper R2c baseline-raise 先例（同样因技术约束无法经 I*Biz 注入）。

## R10 基线上调注记（plan 2026-08-14-1815-2，RC-R1.23 crm 线索评分 SCHEDULED 触发器接线）

`2026-08-14-1815-2`（RC-R1.23，P1-RC-035）新增 batch helper `ErpCrmLeadScoringRecalcHelper`（`module-crm/erp-crm-service/.../job/`），引入 **R10 +1**，为既有文档化 pattern 类的合法同型新增：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R10 | 7 | **8** | 8 | **baseline-raise**（+1） | `ErpCrmLeadScoringRecalcHelper.recalculateOne` 1 处 REQUIRES_NEW——单条评分独立事务 + try/catch WARN 失败隔离（单线索失败不阻断批次，对齐 L2「单线索失败隔离」声明），镜像 RC-R1.2 `ErpFinBankReconAutoReverseHelper`（R10 基线已含其 1 处 REQUIRES_NEW）同型站点——batch chunk 事务本身不提供 per-item 隔离（`BatchTaskBuilder.buildChunkProcessor` + `InvokerBatchConsumer` 整 chunk 单事务），per-item 隔离须由 REQUIRES_NEW helper 承载。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=229 / R2c=1392 / R2d=34 / R3=5 / R10=8 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 保持。独立结束审计按本注记 per-site 证据复核。

## R10 基线上调注记（plan 2026-08-14-2304-3，RC-R1.27 projects 损益汇总调度接线）

`2026-08-14-2304-3`（RC-R1.27，P1-RC-053）新增 batch helper `ErpPrjProjectPnlCalcHelper`（`module-projects/erp-prj-service/.../job/`），引入 **R10 +1**，为既有文档化 pattern 类的合法同型新增：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R10 | 8 | **9** | 9 | **baseline-raise**（+1） | `ErpPrjProjectPnlCalcHelper.recalculateOne` 1 处 REQUIRES_NEW——单条损益汇总独立事务 + try/catch WARN 失败隔离（单项目失败不阻断批次），镜像 RC-R1.23 `ErpCrmLeadScoringRecalcHelper`（R10 基线已含其 1 处 REQUIRES_NEW）同型站点——batch chunk 事务本身不提供 per-item 隔离（`BatchTaskBuilder.buildChunkProcessor` + `InvokerBatchConsumer` 整 chunk 单事务），per-item 隔离须由 REQUIRES_NEW helper 承载。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=230 / R2c=1393 / R2d=34 / R3=5 / R10=9 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 保持。独立结束审计按本注记 per-site 证据复核。

## R2b/R2c 基线上调注记（plan 2026-08-14-1815-3，RC-R1.24 crm UTM 归因族）

`2026-08-14-1815-3`（RC-R1.24，P1-RC-037 + P1-RC-038）新增 `ErpCrmReportBizModel.resolveCampaignNames`（`module-crm/erp-crm-service/.../report/`），引入 **R2b +1 / R2c +1**，为既有文档化 pattern 类的合法同型新增（plan Phase 2 显式规定镜像 `resolveStageNames:246-255` 范式）：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2b | 229 | **230** | 230 | **baseline-raise**（+1） | `ErpCrmReportBizModel.resolveCampaignNames` 1 处 `daoProvider.daoFor(ErpCrmCampaign.class)`——归因报表数据集 campaignId → campaignName 同域只读解析，镜像同文件既有 `resolveStageNames`（`daoFor(ErpCrmStage.class)`，基线已含）同型站点；报表聚合行非实体，无法经 ORM to-one 导航，合法 IDaoProvider 只读范式，无 B 类「重构为 I*Biz」候选。 |
| R2c | 1392 | **1393** | 1393 | **baseline-raise**（+1） | 同上 per-site 证据（R2b 增量的 R2c 子集）。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=230 / R2c=1393 / R2d=34 / R3=5 / R10=8 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 保持。独立结束审计按本注记 per-site 证据复核。

## R2c 基线上调注记（plan 2026-08-15-0320-2，RC-R1.29 master-data supplier 价格解析 SPI 实现）

`2026-08-15-0320-2`（RC-R1.29，P1-RC-063）新增 `ErpPurSupplierPriceResolver`（`module-purchase/erp-pur-service/.../support/`，实现 `IErpMdSupplierPriceResolver` SPI），引入 **R2c +1**，为既有文档化 pattern 类的合法同型新增（镜像 `ErpSalCustomerPriceResolver` 同型先例——基线已含其 daoFor）：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2c | 1393 | **1394** | 1394 | **baseline-raise**（+1） | `ErpPurSupplierPriceResolver.findCandidates:75` 1 处 `daoProvider.daoFor(ErpPurSupplierPriceList.class)`——SPI 解析器非 BizModel（由 master-data `ErpMdMaterialSkuBizModel` 经 `@Inject @Nullable` 反向类型注入，无 purchase I*Biz 可注入）；supplier+material 组合条件查询非 FK 导航，ORM to-one getter 不可替代；对齐 `ErpSalCustomerPriceResolver`（sales 域 customer 价格清单解析器，R2c 基线已含其 daoFor）同型站点。无 B 类「重构为 I*Biz」候选。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=230 / R2c=1394 / R2d=34 / R3=5 / R10=9 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 保持。独立结束审计按本注记 per-site 证据复核。

## R2c 基线上调注记（plan 2026-08-15-0456-3，RC-R1.33 contract 计费族）

`2026-08-15-0456-3`（RC-R1.33，P1-RC-074 + P1-RC-075）新增 2 个 per-mutation Processor（`ErpCtInvoicePlanGenerateByTermProcessor` + `ErpCtConsumptionPeriodSummarizeProcessor`，`module-contract/erp-ct-service/.../processor/`），引入 **R2c +5**，全部为既有文档化 pattern 类的合法同型新增（对齐 1057-2 +149 / R6.8 +130 / R6.9 +2 / R1.29 +1 先例——per-mutation Processor 的 `daoProvider.daoFor(<EntityClass>)` 是 Nop 平台读取托管实体 DAO 的标准方式，非业务跨域编排）：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2c | 1394 | **1399** | 1399 | **baseline-raise**（+5） | (1) `ErpCtInvoicePlanGenerateByTermProcessor:55` `dao().daoFor(ErpCtContract.class)`（合同 ACTIVE 守卫直查）+ `:112` `planDao()=daoFor(ErpCtInvoicePlan)` + `:116` `contractLineDao()=daoFor(ErpCtContractLine)`（行归属校验直查）——同域实体直查，对齐 triggerInvoice/triggerDuePlans Processor 既有 `daoProvider.daoFor` 范式（行归属判定非 FK 导航，ORM to-one getter 不可替代）；(2) `ErpCtConsumptionPeriodSummarizeProcessor:204` `daoFor(ErpCtConsumptionLine)` + `:208` `daoFor(ErpCtContractLine)`——期间汇总直查（对齐 triggerDuePlans 绕过 XMeta 查询算子白名单的既有注记范式）。无 B 类「重构为 I*Biz」候选（per-mutation Processor 编排骨架 + 内部批量查询语义）。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=230 / R2c=1399 / R2d=34 / R3=5 / R10=9 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 保持。独立结束审计按本注记 per-site 证据复核。

## R2b/R2c/R2d 基线上调注记（plan 2026-08-15-2119-3，RC-R1.48 mfg 物料预留写路径）

`2026-08-15-2119-3`（RC-R1.48，P1-RC-008 修复：mfg 工单审核触发/释放/领料扣减物料预留写路径）新增跨域预留写路径生产代码，引入 **R2b +3 / R2c +6 / R2d +1**，全部为既有文档化 pattern 类的合法同型新增（对齐 1057-2 / R6.8 / R1.29 / R1.33 先例——预留写路径跨域编排 + 库存余额写经 `StockMoveBookkeeper` 封装的既定范式）：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2b | 230 | **233** | 233 | **baseline-raise**（+3） | `ErpInvReservationBizModel` 3 处 `daoProvider().daoFor(...)`（`ErpInvReservation`/`ErpInvReservationLine`/`ErpInvStockBalance`，:422/:426/:430）——预留写接口（createReservation/releaseReservation/consumeReservation）编排头/行/余额三实体持久化，行级 min(需求,可用) 预留量 + 余额增量经 `StockMoveBookkeeper.updateBalanceWithRetry` 乐观锁（对齐 `StockMoveBookkeeper` 自身 daoProvider 直查范式 + `ErpInvStockMoveProcessor` 余额写路径）；CrudBizModel 管道（findList/saveEntity）不承载行级余额编排，ORM to-one getter 不可替代。无 B 类「重构为 I*Biz」候选（本接口即 I*Biz 契约实现）。 |
| R2c | 1399 | **1405** | 1405 | **baseline-raise**（+6） | R2b 增量 3 处（子集）+ `ErpMfgWorkOrderProcessor:604` 1 处 `daoFor(ErpMdMaterial)`（预留行 uom 回退查物料主数据——同文件 :358 既有同型站点先例，getEntityById 主键导航非 FK 弱引用可替代）+ `ErpMfgMaterialIssueConfirmProcessor` 2 处 `daoFor(ErpInvReservation)`/`daoFor(ErpInvReservationLine)`（:332/:342，领料消耗前预留剩余量只读聚合——对齐 `KitAvailabilityChecker` 跨域只读直查先例）。 |
| R2d | 34 | **35** | 35 | **baseline-raise**（+1） | `ErpMfgWorkOrderProcessor:604` `daoFor(ErpMdMaterial.class).getEntityById`（R2c 增量子集，同文件 :358 既有同型站点先例——工单 Processor 物料主数据 uom 回退读）。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=233 / R2c=1405 / R2d=35 / R3=5 / R10=9 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 保持。独立结束审计按本注记 per-site 证据复核。

## R2c 基线上调注记（plan 2026-08-16-0424-2，RC-R1.52/53/54 assets 折旧补提/处置凭证/闲置状态机族）

`2026-08-16-0424-2`（RC-R1.52 方式B 补提 + RC-R1.53 处置 1606 腿 + RC-R1.54 IDLE 状态机）新增 2 个 per-mutation Processor（`ErpAstDepreciationScheduleCatchUpDepreciationProcessor` + `ErpAstAssetSuspendResumeProcessor`，`module-assets/erp-ast-service/.../processor/`），引入 **R2c +3**，全部为既有文档化 pattern 类的合法同型新增（对齐 1057-2 +149 / R6.8 +130 / R1.33 +5 / R1.48 +6 先例——per-mutation Processor 的 `daoProvider.daoFor(<EntityClass>)` 是 Nop 平台读取托管实体 DAO 的标准方式，非业务跨域编排）：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2c | 1405 | **1408** | 1408 | **baseline-raise**（+3） | (1) `ErpAstDepreciationScheduleCatchUpDepreciationProcessor:81` `daoFor(ErpAstDepreciationSchedule.class)`——补提逐漏提期落行 + 幂等跳过查询的编排骨架（对齐 per-mutation Processor `dao()` 契约先例）；(2) `ErpAstDepreciationScheduleCatchUpDepreciationProcessor:135` `daoFor(ErpAstAsset.class).saveOrUpdateEntity(asset)`——补提累计折旧/净值回写资产卡片，镜像同文件族 `ExecuteDepreciationProcessor:105` 既有同型站点；(3) `ErpAstAssetSuspendResumeProcessor:71` `assetDao()=daoFor(ErpAstAsset.class)`——suspend/resume 状态机 mutation Processor 的实体存取 helper（1 站点承载 require/save 多调用），镜像 `ErpAstDisposalProcessor.disposalDao()` 既有范式。无 B 类「重构为 I*Biz」候选（per-mutation Processor 编排骨架 + 非 FK 导航直查）。R2a/R2b/R2d 不变（新站点全部为 assets 同域实体，无 BizModel 新增站点，无 ErpMd* 站点）。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=233 / R2c=1408 / R2d=35 / R3=5 / R10=9 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 保持。独立结束审计按本注记 per-site 证据复核。

## R2c 基线上调注记（plan 2026-08-16-0904-1，RC-R1.49 mfg BOM 快照）

`2026-08-16-0904-1`（RC-R1.49 mfg BOM 快照，P1-RC-009 UC-MFG-10 断言④⑤⑥）新增 BOM 快照写路径（`snapshotBomOnSubmit`）+ 快照源工艺行读取 + 快照工艺费率解析，引入 **R2c +5**，全部为既有文档化 pattern 类的合法同型新增（对齐 1057-2 +149 / R6.8 +130 / R1.33 +5 / R1.48 +6 先例）：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2c | 1408 | **1413** | 1413 | **baseline-raise**（+5） | (1) `ErpMfgWorkOrderProcessor.snapshotBomOnSubmit:522` `daoFor(ErpMfgWorkOrderBomSnapshot.class)`——快照头 newEntity/save（提交复制工序唯一写入口，@BizMutation 同事务）；(2) `ErpMfgWorkOrderProcessor.snapshotBomOnSubmit:530` `daoFor(ErpMfgWorkOrderBomLineSnapshot.class)`——快照子件行 newEntity/save（镜像 BOM 行逐行复制）；(3) `ErpMfgWorkOrderProcessor.snapshotBomOnSubmit:545` `daoFor(ErpMfgWorkOrderBomOperationSnapshot.class)`——快照工艺行 newEntity/save（镜像 BOM 工艺行逐行复制）；(4) `BomExpander.loadOperations:220` `daoFor(ErpMfgBomOperation.class)`——快照复制源工艺行读取（public 化对齐既有 `loadLines` 同型只读 helper 范式，`module-manufacturing/erp-mfg-service/.../bom/BomExpander.java` <!-- doc-ref: example reason="缩略显示路径，非字面路径" -->）；(5) `ProductionVarianceCalculator.deriveStandardLaborRate:424` `daoFor(ErpMfgWorkcenter.class).getEntityById(wcId)`——快照工艺行工作中心费率解析（工作中心费率为主数据实时读，与实时路径同口径同工具调用，`costing/ProductionVarianceCalculator.java` 快照分支）。无 B 类「重构为 I*Biz」候选（BOM 快照实体为 mfg 同域新实体无 I*Biz 面需求 + 服务助手直查既有范式 + 非 FK 导航直查）。读侧快照访问（KitAvailabilityChecker.loadBomSnapshot / ProductionVarianceCalculator.snapshotOperationsOrNull / BomExpander.explodeFromSnapshot）全部经 ORM to-many 关系 getter（`wo.getBomSnapshot()`/`snap.getOperations()`/`snap.getLines()`）零新增 daoFor 站点。R2a/R2b/R2d 不变（新站点全部为 mfg 同域实体，无 BizModel 新增站点，无 ErpMd* 站点）。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=233 / R2c=1413 / R2d=35 / R3=5 / R10=9 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 保持。独立结束审计按本注记 per-site 证据复核。

## R2c 基线上调注记（plan 2026-08-16-0904-2，RC-R1.51 sales 退货换货）

`2026-08-16-0904-2`（RC-R1.51 sales 退货换货，P1-RC-025 UC-SAL-06 四断言）新增 per-mutation Processor `ErpSalReturnGenerateExchangeDeliveryProcessor`（`module-sales/erp-sal-service/.../processor/`），引入 **R2c +2**，全部为既有文档化 pattern 类的合法同型新增（对齐 R1.18/R1.19 `ErpSalReturnProcessor` same-domain daoFor 先例）：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2c | 1413 | **1415** | 1415 | **baseline-raise**（+2） | (1) `ErpSalReturnGenerateExchangeDeliveryProcessor.returnDao():382` `daoFor(ErpSalReturn.class)`——per-mutation Processor 编排骨架的退货单加载/同事务回写（exchangeDeliveryId 双写），对齐 1057-2 per-mutation Processor `dao()` 契约先例 + `ReturnRefundOrchestrator` 同模块 daoFor 范式；(2) `ErpSalReturnGenerateExchangeDeliveryProcessor.loadReturnLines:377` `daoFor(ErpSalReturnLine.class)`——换货行缺省复制退货行的按 returnId 批量查询（非 FK 导航，无 ORM to-one getter 可替代），对齐 `ErpSalReturnProcessor.loadLines`/`ReturnRefundOrchestrator` 同模块先例。两站点均为同域（sal）实体，无 BizModel 新增站点（R2a/R2b 不变）、无 ErpMd* 站点（R2d 不变）。跨实体创建（ErpSalDelivery/ErpSalInvoice）全经 I*Biz 注入（deliveryBiz/invoiceBiz）零新增 daoFor 面。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=233 / R2c=1415 / R2d=35 / R3=5 / R10=9 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 保持。独立结束审计按本注记 per-site 证据复核。

## R2c 基线上调注记（plan 2026-08-16-0904-3，RC-R1.56 inventory 盘点完成自动差异移动单）

`2026-08-16-0904-3`（RC-R1.56 / P1-MA2-062，UC-INV-07：completeTake 自动生成盘盈/盘亏差异移动单）新增 per-mutation Processor `ErpInvStockTakeCompleteTakeProcessor`（`module-inventory/erp-inv-service/.../processor/`，经 BizModel `ErpInvStockTakeBizModel` @Inject 路由 + beans.xml 注册），引入 **R2c +5**，全部为既有文档化 pattern 类的合法同型新增（对齐 1057-2 per-mutation Processor `dao()` 契约先例 + R1.48 +6 / R1.51 +2 先例——per-mutation Processor 的 `daoProvider.daoFor(<EntityClass>)` 是 Nop 平台读取托管实体 DAO 的标准方式，非业务跨域编排）：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2c | 1415 | **1420** | 1420 | **baseline-raise**（+5） | (1) `ErpInvStockTakeCompleteTakeProcessor.loadLines:107` `daoFor(ErpInvStockTakeLine.class)`——盘点行子表按 takeId 批量查询（非 FK 导航，无 ORM to-one getter 可替代）；(2) `lineDao():129` `daoFor(ErpInvStockTakeLine.class)`——D1 差异回填 updateEntity helper（编排骨架）；(3) `moveDao():218` `daoFor(ErpInvStockMove.class)`——失败行孤立 DRAFT 移动单定位/补偿删除 helper；(4) `moveLineDao():233` `daoFor(ErpInvStockMoveLine.class)`——移动单行加载/删除 helper；(5) `takeDao():248` `daoFor(ErpInvStockTake.class)`——终态 DONE 回写 helper。五站点均为 inv **同域**实体直查（盘点聚合头/行 + 关联移动单头/行），无跨域站点（跨域生成经 `IErpInvStockMoveBiz` Facade 注入，零新增 daoFor 跨域面）。无 BizModel 新增站点（R2a/R2b 不变，`ErpInvStockTakeBizModel` 仅 @Inject 委托无 daoFor）、无 ErpMd* 站点（R2d 不变）、Processor 已被 BizModel 消费（R8 零孤儿）。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=233 / R2c=1420 / R2d=35 / R3=5 / R10=9 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 保持。独立结束审计按本注记 per-site 证据复核（plan 0904-3 Closure Audit Evidence ⑦）。

## R2b/R2c 基线上调注记（plan 2026-08-16-1634-1，RC-R1.57 crm 团队分配 ROUND_ROBIN/LOAD_BALANCED）

`2026-08-16-1634-1`（RC-R1.57 / P1-RC-036，UC-CRM-11：ErpCrmTeamMember 新实体 + TerritoryAssignmentEngine 挑人 + config 门控）在 `ErpCrmLeadBizModel` 新增 2 处 daoFor helper（`TeamMemberResolver` 实现，D4 选项 A——BizModel 提供 dao 实现、引擎保持纯函数式），引入 **R2b +2 / R2c +2**，全部为既有文档化 pattern 类的合法同型新增（对齐 `ReturnRefundOrchestrator`「`daoFor` 处理同模块实体」先例 + R2b 口径含同域 BizModel daoFor 的既有注记）：

| 规则 | 旧基线 | 新基线 | actual | 裁决 | 合法性分类 |
|------|--------|--------|--------|------|-----------|
| R2b | 233 | **235** | 235 | **baseline-raise**（+2） | 两站点均为 crm **同域** BizModel daoFor：(1) `ErpCrmLeadBizModel.teamMemberDao():377` `daoFor(ErpCrmTeamMember.class)`——resolver 成员列表查询（新实体无 I*Biz 业务面需求，territory.md Non-Goal「成员维护走标准 CRUD 生成」；teamId 批量查询非 FK 导航，无 ORM to-one getter 可替代；TerritoryAssignmentEngine 纯函数式无 dao 依赖，解析职责由 BizModel 承载）；(2) `ErpCrmLeadBizModel.leadDao():381` `daoFor(ErpCrmLead.class)`——resolver 上次分配（createTime desc limit 1）/活跃线索计数（teamId+ownerId+docStatus 组合条件）查询——本 BizModel 即 ErpCrmLead 自身 BizModel（自引用无法注入 `IErpCrmLeadBiz`），raw DAO 批量查询为实体自身 BizModel 的标准直查范式（对齐同文件既有 `assignmentRuleDao():385` 先例）。两处均含 E3 自检注释说明 daoFor 理由。 |
| R2c | 1420 | **1422** | 1422 | **baseline-raise**（+2） | 同上 2 站点（R2b 增量的 R2c 子集），无跨域站点（ErpCrmTeamMember/ErpCrmLead 均 crm 同域）、无 ErpMd* 站点（R2a/R2d 不变）、引擎 bean 无孤儿注册（R8=0）。 |

checker 复跑全 19 规则 actual ≤ updated baseline（R1d=14 / R2a=34 / R2b=235 / R2c=1422 / R2d=35 / R3=5 / R10=9 / R12a=69 / R12b=66 / R12c=40，其余 = 基线），CI green 保持。独立结束审计按本注记 per-site 证据复核。

## R2b/R2c 基线上调注记（plan 2026-08-20-0518-1，RC-R1.78 mnt OEE 按需计算）

`2026-08-20-0518-1`（RC-R1.78 / P1-RC-071 OEE 引擎）新增 8 处 daoFor 站点，R2b 236 → **237**（+1）、R2c 1497 → **1505**（+8；R1d=14 / R2a=34 / R2d=37 / R3=5 / R5=0 / R6=2 / R10=12 / R12a/b/c=70/66/40 均与基线持平零漂移）。**per-site 证据**（对齐 R1.48/R1.61/R1.76/77/86 baseline-raise 先例）：

- `OeeCalculator.java` 全 7 处（mnt-service support 层新增类，跨域只读聚合）：
  - `computeCalendarHours` `daoFor(ErpMfgWorkcenterCalendar.class)`（OEE 可用率分母——工作中心日历班次，D1 裁决；矩阵 §2.4 mnt→mfg 只读边登记）
  - `computeDowntimeHours` `daoFor(ErpMntDowntimeEntry.class)`（同域 mnt——停机交集扣减）
  - `collectOutput` `daoFor(ErpMfgJobCard.class)`（workcenterId 桥接 + CANCELLED 排除；mnt→mfg）
  - `collectOutput` `daoFor(ErpMfgJobCardTimeLog.class)`（实际产量 = Σ 窗口报工 completedQuantity；mnt→mfg）
  - `collectOutput` `daoFor(ErpMfgWorkOrder.class)`（弱指针 relatedBillCode 归因 + 产能产品匹配；mnt→mfg）
  - `resolveCapacityPerHour` `daoFor(ErpMfgWorkcenterCapacity.class)`（理论产量 = 标准产能 × 运行时间，D2；mnt→mfg）
  - `findLinkedInspections` `daoFor(ErpQaInspection.class)`（质量合格率 ACCEPTED 批量主路径，D3；mnt→qa）
- `ErpMntDashboardBizModel.java` +1 处（R2b 同域站点，mnt 自有实体）：
  - `loadEquipmentsNotDecommissioned` `daoFor(ErpMntEquipment.class)`（computeOeeList/getDashboardOeeKpi 按设备聚合装载）

EquipmentRuntimeCalculator 重构（daoFor 内联 → `loadEquipment` helper）净零变化（1→1）；BizModel computeOee 设备装载委托 calculator（零新增）。跨域只读目标域 mfg 为 §9.4 永久只读豁免目标域（governed-path eval §3.1 裁决分支 b——I*Biz 强注入破坏单模块测试启动）；qa 同型业务域只读豁免口径（矩阵 §2.4 mnt→qa 行注记）。本块以 237/1505 为回归门控起点。

### R2c baseline-raise（ai-check F1.2，2026-08-26）

`2026-08-26-0330-1`（ai-check F1.2 REQUIRES_NEW 孤儿凭证族）在 `ErpAstDepreciationScheduleCatchUpDepreciationProcessor#backfillCatchUpSchedules` 新增 1 处 `daoProvider.daoFor(ErpAstDepreciationSchedule.class)` 站点，R2c 1505 → **1506**（+1）。**per-site 证据**：该回写方法系 F1.2 Disposal 拆分产物（计划行 posted/voucherId 回填从原 catchUp 单体拆出为独立方法，原站点 daoFor 留在数据段、回填段需独立 dao 句柄）——同模块同实体写、与同文件既有内联 daoFor 范式一致（facade `ErpAstDepreciationScheduleProcessor` L57/L118 同型），非跨域非越权。其余 15 规则与基线零漂移（实测 R1d=14/R2a=34/R2b=237/R2d=38/R3=5/R5=0/R6=2/R10=12/R12a/b/c=70/66/41）。

## R2c 基线下调注记（plan 2026-08-23-0434-3，M4.1 mission 收尾 compliance 复跑裁决）

`2026-08-23-0434-3`（id-string-migration M4.1 批内序 3：compliance 复跑 + 漂移裁决）在 mission 全链
（19 域 Long→String + 批内序 1 残留资产清扫）完成后复跑 checker：**18/19 规则 actual == baseline 零漂移**
（R1a/b/c=0/0/0、R1d=14、R2a=34、R2b=237、R2d=38、R3=5、R4/R5/R7/R8/R11=0、R6=2、R10=12、R12a/b/c=70/66/41），
仅 **R2c actual=1505 < baseline=1507（−2，分支③命中数下降）**——CI 门控语义（actual ≤ baseline）通过。

**per-site 漂移证据**（`git diff 957888ffc..HEAD -- '*.java' ':!*/src/test/*'`，锚点 = 08-20 零漂移基线
commit `957888ffc`；daoFor 行级 diff 全量 = +1/−3，净 −2 与 checker delta 精确吻合）：

- `ErpAstMergeProcessor.java` 移除 `loadCategory(Long categoryId)` 私有 helper（含 1 处
  `daoProvider.daoFor(ErpAstAssetCategory.class).getEntityById(categoryId)`）——commit `301994a5e`
  （M2.4 assets 域迁移，plan `2026-08-22-0002`）：签名翻转后跨类别守卫简化为 categoryId 直比
  （`Objects.equals(firstCategory, src.getCategoryId())`），实体加载 helper 成为死代码被移除。
- `ErpAstSplitProcessor.java` 同型 `loadCategory(Long)` 死代码移除（−1 站点，同 commit/同 plan）。
- `ErpApsAutoDispatchProcessor.java` 1 处 daoFor 单行 → 三元续行重排版（+1/−1 净零，站点仍在，
  R2c 计数不变——仅排版差异，无语义变化）。

**裁决 = 改善回写（baseline 下调 R2c 1507 → 1505）**：−2 为 mission 迁移期死代码清扫的合规改善
（对齐 R6.8 改善回写先例——门控方向单向收紧，下降自动 PASS，回写基线反映真实代码计数，鼓励项）。
roadmap 横切 §6「域迁移不改 DAO 引用面形状，R2c 等计数预期不变」经此证实为近似成立——签名翻转本身
零引用面变化，唯一下降来自迁移顺带移除的死代码 helper（改善方向，非回归）。0 处 Fix 候选
（无 actual > baseline 规则；R2c 下降非违规）。本块以 R2c=1505 为回归门控起点；
逐站点证据存档 `_tmp/m41-compliance/`（checker 全量输出 + anchor..HEAD daoFor diff）。

## BASELINE (machine-readable)

> CI gate 解析本块。格式：`RULE=value`，每行一条。仅含可计数规则（R9 除外）。修改本块须经独立计划裁决（见上文"调高基线的唯一途径"）。

```yaml
R1a: 0
R1b: 0
R1c: 0
R1d: 15
R2a: 34
R2b: 242
R2c: 1553
> **R2c 上调注记（plan 2026-09-11-2350-1，2026-09-12）**：R2c 1544 → **1551**（+7）。新增站点（全部同域/合法只读聚合，文件头族 A/U20 豁免登记）：
> ① `ErpCrmConversionProcessor.java:133,140`（ConvLog 留痕 newEntity/saveEntity，P1-CK-crm-002）；② `QuotaRollupCalculator.java` forecastPeriodDao/convLogDao helper（:302,:306，管道期间过滤与实际段归因，P1-CK-crm-001）；③ `ErpCsTicketMatchAndAttachSlaProcessor.java:77` loadPolicy（生效策略单一化，P1-CK-cs-001）；④ `ErpCsServiceCatalogItemCreateFromCatalogProcessor.java:126` 策略加载（目录建单 deadline 计算，P1-CK-cs-003）；⑤ 同文件剩余 +1 为上述 helper 内多处调用展开计数。
> **R2c 上调注记（plan 2026-09-11-1530-1，2026-09-11）**：R2c 1543 → **1544**（+1）。新增站点 =
> `module-hr/erp-hr-service/src/main/java/app/erp/hr/service/processor/ErpHrSalaryGenerateBankFileProcessor.java`
> `loadEmployeesById`（P1-CK-hr2-002 银行文件五列格式修复：按 employeeId 集合批量读取员工 bankAccountId/fullName，
> 单查询防 N+1）。合法性：同域（hr）Processor 只读批量聚合，族 A/U20 豁免登记注释在文件头；镜像
> `AbstractErpHrSalaryProcessor.findActiveEmployees` 既有同型站点。
R2d: 38
R3: 5
R4: 0
R5: 0
R6: 2
R7: 0
R8: 0
R10: 14
R11: 0
R12a: 71
R12b: 66
R12c: 42
```

### R10 基线上调注记（plan 2026-08-27-2006-1，E3.5 AP 文档管道失败落账 + 逐项隔离）

`2026-08-27-2006-1`（E3.5 P1-1/P1-2/P1-3）在 `ErpFinApDocumentPipelineProcessor`（`module-finance/erp-fin-service/.../processor/`）引入 **R10 +2**，为既有文档化 pattern 类的合法同型新增（镜像 RC-R1.2 `ErpFinBankReconAutoReverseHelper` / RC-R1.23 `ErpCrmLeadScoringRecalcHelper` 登记法）：

| 规则 | 旧基线 | 新基线 | actual | 性质 | per-site 证据 |
|------|--------|--------|--------|------|---------------|
| R10 | 12 | **14** | 14 | **baseline-raise**（+2） | ①`ErpFinApDocumentPipelineProcessor#persistFailure:482`——P1-1 失败落账独立事务：FAILED 状态 + FAIL 轨迹行 REQUIRES_NEW + `runInNewSession` 按 id 重载更新提交，保证外层 `@BizMutation`/batch process 事务回滚后失败证据存活（`retry()` FAILED 守卫因此在同步路径可达）；②`#processOne:347`——P1-2 逐项失败隔离：`processPending` 每文档 REQUIRES_NEW 独立事务 + try/catch WARN 继续（batch.xml 保持 process scope，单文档失败不回滚先行成功文档、不阻断后续 RECEIVED 文档）。两处均为 batch 事务不提供 per-item 隔离/回滚存活语义的显式独立事务边界，先例范式逐行镜像。 |

checker 复跑全 19 规则 actual == updated baseline（R1d=14/R2a=34/R2b=240/R2c=1538/R2d=38/R3=5/R6=2/R10=14/R12a/b/c=70/66/42，其余=0），零其余漂移。独立结束审计按本注记 per-site 证据复核。

### R2c baseline 下降（ai-check F2.3，2026-08-27）

`2026-08-27`（ai-check F2.3）净 **-1**：carryForward 凭证段移除（-4 daoFor：voucher/voucherLine/billR/subject）+ aggregateCommitment 新增（+3 daoFor：voucher/line/subject）→ 1538 → **1537**。改善方向（合规非回归）。

### R2c baseline-raise（ai-check F2.2，2026-08-27）

`2026-08-27-2100-1`（ai-check F2.2 finance-AR/AP P1 簇）新增 2 处 daoFor 站点，R2c 1536 → **1538**（+2）。**per-site 证据**：①`ErpFinReconciliationPostProcessor#validateAggregatedNotOver`（fin2-003 聚合校验——同模块 ErpFinArApItem 只读，镜像同文件 validateLine 的 daoProvider 范式）；②`AdvanceOffsetOrchestrator#findItemByBill`（fin2-005 reverseOffset 扩展——同模块 ErpFinArApItem 写前定位，与同文件 findOpenItem 同型但不过滤状态）。均同模块非跨域。

## R2b/R2c/R12c 基线上调注记（plan 2026-08-26-0630-1，F2.1 finance-过账 P1 余项）

ai-check 修复 F2.1（P1-CK-fin-001 posted 回写通道 / fin-002 平衡校验 / fin-004 ACTIVE 过滤）新增站点
per-site 证据（全部为既有已裁决范式的镜像站点）：

1. **R2b +1 / R2c +1（ErpFinVoucherBizModel.assertBalancedFromLines `daoFor(ErpFinVoucherLine)`）**：
   fin-002 过账边借贷平衡断言——同模块聚合子表只读聚合（Σdebit/Σcredit + 头合计重算），逐行镜像本类
   既有 `countLines`/`loadBillLinks`（`daoProvider().daoFor(ErpFinVoucherLine/BillR)` 同型站点，D2 边界
   场景：显式查询避免依赖 to-many 懒加载的会话存活，对齐 ErpFinReconciliationBizModel.loadLines）。
2. **R2c +21（5 域 posted listener 的 findByCode/markPosted daoFor 站点）**：PurReversalListener（4 实体
   typed markPosted + findByCode）、SalReversalListener（4）、InvReversalListener（6，含 stock-move 分支
   与 -PPV strip）、MfgSubcontractReversalListener（3 + markVariancePosted）、FinPostedListener（1）——
   全部为**本域实体**经 IDaoProvider 直写（Listener 非 BizModel 编排 bean，与既有 ReversalListener 的
   rollbackXxx/findByCode 同型既有范式的对偶镜像，posting.md §反写契约 域自治裁决）。
3. **R12c +1（SchemaPropagator `import app.erp.md.dao.AcctSchemaResolver`）**：fin-004 ACTIVE 常量单一
   来源（`AcctSchemaResolver.STATUS_ACTIVE` + `naturePriority` 复用）——共享内核既有消费方的同文件
   新增引用（该文件既有 resolvePrimarySchemaId 调用站点已在 R12c=41 基线内）。

净漂移：R2b 237→238、R2c 1506→1529（+23）、R12c 41→42。checker 复跑 R7 显示 +1 系**检查范围污染**——
`nop-compliance-checker.sh` 的 REPO_ROOT 解析为 `/Users/abc/app`（仓库上级目录），2026-08-26 新建的兄弟
worktree `nop-entropy-wt/.../nop-benchmark-json`（fastjson2 benchmark `System.currentTimeMillis`）计入
R7；本仓库 repo 范围内 R7=0（grep 实证），基线维持 0，R2b/R2c/R12c 兄弟 worktree 贡献为 0（repo 范围
checker 同构复算 1529 == 全范围 1529）。

> **R7 supersede 注记（plan 2026-08-27-1540-1）**：上文「兄弟 worktree 污染 / repo 范围内 R7=0」为
> 2026-08-26 当时实态表述；当前（2026-08-27）本地复跑 R7 +1 根因 = `_tmp/` 本地草稿被扫描（REPO_ROOT
> 解析正常，banner 实测 `仓库: /Users/abc/app/nop-app-erp`；命中 `.gitignore:26 _tmp/`）——已按该计划
> R7 裁决（方案 A）校准 checker `PRUNE_DIRS` 排除 `_tmp`，R7 基线维持 0（校准后 actual=0）。

## R2c/R2d/R12c 基线上调注记（plan 2026-08-20-0518-3，RC-R1.89 hr 薪酬计提过账接线）

新增站点全部位于 `module-hr/erp-hr-service/.../posting/SalaryPostingDispatcher.java` <!-- doc-ref: example reason="缩略显示路径，非字面路径" -->（新编排 Bean
`ErpHrSalaryPostApprovalProcessor` 零 daoFor/零 import 命中），per-site 证据：

1. **R2c +1 / R2d +1（daoFor(ErpFinVoucherBillR) + daoFor(ErpFinVoucher)，alreadyPosted 去重守卫）**：
   D3 去重守卫的 (billCode, businessType) → POSTED 未冲销凭证反查——逐行镜像引擎
   `ErpFinPostingProcessor.alreadyPosted:488-500` + `findBillLinks:944-950` 既有范式（跨域只读反查，
   非业务实体 CRUD 管道；资产域 TestErpAst* 同型只读反查已登记先例）。
2. **R2c +1 / R2d +1 / R12c +1（daoFor(ErpMdAcctSchema) + import AcctSchemaResolver，applyOrgAndSchema）**：
   组织/账套/本位币解析补齐——逐行镜像 assets 域全部 8 个 PostingDispatcher 的
   `event.setAcctSchemaId(AcctSchemaResolver.resolvePrimarySchemaId(daoProvider, orgId))` 既有范式
   （`DepreciationPostingDispatcher:149,195` 等，属既有 R2d=37/R12c=40 站点同型）；无此前置引擎对
   null acctSchemaId 静默零凭证（280 既有路径同患潜伏缺口，G3 吞异常使不可观测）。
3. **R2c −1（daoFor(ErpHrEmployee) 两处收敛为一处 findEmployee）**：resolveDepartmentId/
   resolveCostCenterId 重复 daoFor 合并——净减站点。

净漂移：R2c +2（VoucherBillR +1 / Voucher +1 / ErpMdAcctSchema +1 / ErpHrEmployee 收敛 −1）、
R2d +1（ErpMdAcctSchema 解析站点——VoucherBillR/Voucher 为 ErpFin* 非 ErpMd*，计入 R2c 不计入 R2d）、
R12c +1（AcctSchemaResolver import）。
均为已裁决范式的镜像站点（引擎 alreadyPosted + assets AcctSchemaResolver），随本计划闭包裁决性上调
BASELINE 块（R2c 1505→1507 / R2d 37→38 / R12c 40→41），对齐 `2026-07-31-1705-2` 基线裁决纪律
（per-site 证据 + 显式更新 BASELINE 块）。checker 复跑 actual == baseline（零裸漂移）。

## R2c 基线上调注记（plan 2026-08-16-2043-1，RC-R1.61 项目物料归集）

`2026-08-16-2043-1`（RC-R1.61 / P1-RC-049 projects 物料/分包归集）新增 `MaterialCostAggregator`（projects 同域聚合器），R2c 1422 → **1431**（+9）。**per-site 证据**（`MaterialCostAggregator.java` 全 9 处 daoFor，projects 同域聚合器——LABOR `ProjectCostAggregator` / EXPENSE `ExpenseCostAggregator` 同型既有站点，非跨域 daoFor，R2b/R2d 零变化）：

- `:62` `daoFor(ErpPrjCostCollection.class).updateEntity(existingHead)`（head totalAmount 累加）
- `:64` `daoFor(ErpPrjCostCollection.class).newEntity()`（新 head）
- `:76` `daoFor(ErpPrjCostCollection.class).saveEntity(newHead)`（新 head）
- `:82` `daoFor(ErpPrjProject.class).updateEntity(project)`（actualCost 增量回写）
- `:88` `daoFor(ErpPrjCostCollectionLine.class)`（saveLine）
- `:101` `daoFor(ErpPrjCostCollectionLine.class)`（existsLine 幂等）
- `:109` `daoFor(ErpPrjCostCollection.class)`（findHead）
- `:119` `daoFor(ErpPrjCostCollectionLine.class)`（nextLineNo）
- `:136` `daoFor(ErpPrjProject.class)`（loadProject）

purchase 侧接线零新增 daoFor（`collectProjectMaterialCost` 走 `line.getOrderLine()` ORM 关系 getter + Facade 调用），Facade/Processor 零 daoFor（守卫链经 `IErpPrjProjectBiz`/`BudgetChecker` 注入）。本块以 1431 为回归门控起点（对齐 R1.48/R1.51/R1.57 baseline-raise 先例）。

## R2c 基线上调注记（plan 2026-08-16-2043-3，RC-R1.60 projects 工时成本率三级降级）

`2026-08-16-2043-3`（RC-R1.60 / P1-RC-048，UC-PRJ-02 AC-③：CostRateResolver 用户级/角色级 tier + ErpPrjProjectUser.costRate 列 + ErpPrjRole 实体）在 `CostRateResolver` 新增 2 处 daoFor 站点，R2c 1431 → **1433**（+2）。**per-site 证据**（`CostRateResolver.java`，projects 同域解析组件——既有 `daoFor(ErpPrjActivityType.class):62` 同型站点先例）：

- `findProjectMember:104` `daoFor(ErpPrjProjectUser.class)`——用户级费率 tier 按 (projectId, userId) 单行查询（`findFirstByQuery`，非 FK 导航——members 为 to-many 且 resolve() 无 IServiceContext，经 `ErpPrjProject.getMembers()` 集合过滤需加载整集合且破坏组件自含性；resolve() 非 BizModel 无权限管道需求，R1.57 D4 先例纯组件保留 dao 实现）
- `findRoleRate:114` `daoFor(ErpPrjRole.class)`——角色级费率 tier 按 role 文本 code 精确匹配单行查询（`findFirstByQuery`）

两站点均为 projects **同域**实体直查、均用 `findFirstByQuery`（R1d 零变化）、无 ErpMd* 站点（R2a/R2d 零变化）、非 BizModel 站点（R2b 零变化）、E3 自检注释说明理由。本块以 1433 为回归门控起点（对齐 R1.48/R1.51/R1.57/R1.61 baseline-raise 先例）。

## R2c 基线上调注记（plan 2026-08-17-0142-1，RC-R1.63 projects 质保金到期返还）

`2026-08-17-0142-1`（RC-R1.63 / P1-RC-052，UC-PRJ-07 ④⑤：质保金留存填充 + 到期返还 mutation + 质保金凭证）在 `ErpPrjProjectSettlementProcessor` 新增 1 处跨域 daoFor 站点，R2c 1433 → **1434**（+1）；同站点引入 1 处共享内核 import，R12a 69 → **70**（+1）。**per-site 证据**：

- `isRetentionReturned:311` `daoFor(ErpFinVoucherBillR.class)`——质保金返还幂等标记反查（billCode=结算单号#RETURN + businessType=PROJECT_SETTLEMENT 存在性，`findAllByQuery` 只读），镜像 assets RC-R1.52 `#CATCHUP` 范式（`ErpAstConstants.CATCHUP_BILL_SUFFIX` 同型跨域回链反查先例）。E3 自检：projects→fin 跨域回链无 I*Biz 查询入口（`ErpFinVoucherBillR` 为凭证-单据回链表，`IErpFinVoucherBiz` 未暴露按 billCode 反查的 Facade；引擎 `ErpFinPostingProcessor.findBillLinks` 为 protected 不可注入），daoFor 只读反查为最小合法载体；消费方 `ErpPrjProjectSettlementReturnRetentionProcessor`/`ReverseSettlementProcessor`/`CancelProcessor`（返还幂等 + 红冲/取消未返还守卫）三站点共用单一真相源 helper。非 BizModel 站点（R2b 零变化）、非 ErpMd* 站点（R2a/R2d 零变化）、非 findAllByQuery BizModel 直查（R1d 零变化）。
- R12a `ErpPrjProjectSettlementProcessor.java` `import app.erp.fin.dao.ErpFinBusinessType`（:5，消费点 :314 `ErpFinBusinessType.PROJECT_SETTLEMENT.name()` 作 businessType 查询过滤值）——与上述 daoFor 反查同站点共生（businessType 过滤需枚举 name() 而非魔法字符串，保跨域契约类型安全；同文件 `ProjectSettlementPostingDispatcher`/`ReverseSettlementProcessor` 邻近站点既有先例——前者 :3 import 属既有 69 基线内），对齐 R1.52 assets #CATCHUP 回链反查同款 import 形态。本块以 R2c=1434 / R12a=70 为回归门控起点（对齐 R1.52 跨域回链 + R1.48/R1.51/R1.57/R1.60/R1.61 baseline-raise 先例）。

## R10 基线上调注记（plan 2026-08-17-2125-1，RC-R1.65 cs 工单创建 TK 按月序列编号）

`2026-08-17-2125-1`（RC-R1.65 / P1-RC-054，UC-CS-01 ⑥：TK{YYYYMM}{SEQ4} 编号）在 `CsTicketMonthSeqCodeRuleVariable` 新增 1 处 REQUIRES_NEW 站点，R10 9 → **10**（+1）。**per-site 证据**：

- `ensureMonthlySequenceRow:59` `transactionTemplate.runInTransaction(null, TransactionPropagation.REQUIRES_NEW, ...)`——按月序列行（`cs_ticket_code_seq_{yyyyMM}`）懒建查插的独立事务边界，**镜像平台 `SysSequenceGenerator.runLocal:288-294` 序列行初始化边界**（runbook generate-business-code.md「按月 seqName 应用层实现」认可形态）：月行必须先于首次 `generateLong` 提交，否则 `findSeqItem:262-270` 对缺失行落入 uuid 随机项回退（连续号语义破坏）；REQUIRES_NEW 保证外层建单事务未提交时月行对取号新事务可见。非 daoFor 站点（R2b/R2c 零变化），代码内含镜像来源注释（nop-check 自检），并发插入冲突按已有行继续（`findBySeqName` 复查兜底）。本块以 R10=10 为回归门控起点（对齐既有 9 处文档化 REQUIRES_NEW 同类形态）。

## R2c/R10 基线上调注记（plan 2026-08-17-2125-2，RC-R1.66 cs 计时器 session）

`2026-08-17-2125-2`（RC-R1.66 / P1-RC-055，UC-CS-11 ①-⑨：`ErpCsTicketTimerSession` 新实体 + start/pause/resume/stop per-mutation Processor + 条目审批链 + 三聚合）新增 5 处同域 daoFor 站点 + 1 处文档化 REQUIRES_NEW，R2c 1434 → **1439**（+5）、R10 10 → **11**（+1）。**per-site 证据**（全部 cs 同域 `ErpCsTicketTimerSession` 自有实体 DAO 访问，per-mutation Processor 编排骨架强制契约——每 Processor 独立 IoC bean 须独立实现 `dao()`，对齐 2026-07-25-1057-2 AbstractProcessor 契约先例；非 BizModel 站点 R2b 零变化、非 ErpMd* 站点 R2a/R2d 零变化、BizModel 侧跨实体一律走 `IErpCsTimeEntryBiz`/`IErpCsTicketBiz` IBiz 注入）：

- `ErpCsTicketTimerSessionOps.java:161` `daoFor(ErpCsTicketTimerSession.class)`——共享步骤 bean（12h 惰性结算/停止生成条目/requireSession）的 `dao()` accessor
- `ErpCsTicketTimerSessionStartTimerProcessor.java:91` `daoFor(ErpCsTicketTimerSession.class)`——start 编排（单计时器守卫查 DB 状态 + 会话创建）
- `ErpCsTicketTimerSessionPauseTimerProcessor.java:83` `daoFor(ErpCsTicketTimerSession.class)`——pause 编排
- `ErpCsTicketTimerSessionResumeTimerProcessor.java:69` `daoFor(ErpCsTicketTimerSession.class)`——resume 编排
- `ErpCsTicketTimerSessionStopTimerProcessor.java:57` `daoFor(ErpCsTicketTimerSession.class)`——stop 编排（停止生成条目经 `IErpCsTimeEntryBiz.saveEntity` R2b 合规路径）
- R10 `ErpCsTicketTimerSessionOps.java:76` `runInTransaction(null, REQUIRES_NEW, ...)`（`settleIfOverdueInNewTx`）——12h 惰性结算独立事务物化边界（plan D3 裁决：pause/resume 拒绝路径外层异常回滚与 findActiveTimer 只读会话均不得吞掉封顶结算；镜像 R1.65 `CsTicketMonthSeqCodeRuleVariable` REQUIRES_NEW 先例，代码内含来源注释）

本块以 R2c=1439 / R10=11 为回归门控起点（对齐 R1.48/R1.51/R1.56/R1.57/R1.60/R1.61/R1.65 baseline-raise 先例；roadmap 头 A 类批量裁决已预告「新实体 dao 预期 R2c baseline-raise」）。

## R10 基线上调注记（plan 2026-08-18-1849-3，RC-R1.71 cs 目录履行引擎）

`2026-08-18-1849-3`（RC-R1.71 / P1-RC-061，UC-CS-12 ②③④+后置+异常：履行步骤执行行实体 + actionConfig 驱动五动作 + 失败暂停/重试 3 次/终态推进）新增 1 处文档化 REQUIRES_NEW 站点，R10 11 → **12**（+1；R2b=235 / R2c=1439 / R2d=35 / R12a=70 均与基线持平零漂移——履行链模板加载 daoFor 走 per-mutation Processor 自有链路避环先例注释，非新增裸站点）。**per-site 证据**：

- R10 `ErpCsCatalogFulfillmentExecuteFulfillmentStepsProcessor.notifyStepFailedRequireNew`（`module-cs/erp-cs-service/.../processor/` <!-- doc-ref: example reason="缩略显示路径，非字面路径" -->）1 处 `runInTransaction(null, REQUIRES_NEW, ...)`——重试超限拒绝路径的管理员通知独立事务提交边界：随后的 `ERR_CS_FULFILLMENT_RETRY_EXCEEDED` 拒绝异常会回滚当前 mutation 事务，同事务内插入的通知行会被连带回滚丢失（UC-CS-12 异常「超出后通知管理员人工介入」在拒绝语义下不可达）；镜像 R1.65 `CsTicketMonthSeqCodeRuleVariable.ensureMonthlySequenceRow` REQUIRES_NEW 先例（提交可见性边界），代码内含来源注释。

本块以 R10=12 为回归门控起点（对齐 R1.2/R1.23/R1.65/R1.66 baseline-raise 先例）。

## R2c 基线上调注记（plan 2026-08-19-0445-1，RC-R1.72 md SKU 独立停用 + 跨域引用检查）

`2026-08-19-0445-1`（RC-R1.72 / P1-RC-062，UC-MD-06 ③④：`ErpMdMaterialSku.status` 列 + `IErpMdSkuReferenceChecker` 四域生产实现 + md List 收集器聚合）新增 21 处同域 daoFor 站点，R2c 1439 → **1460**（+21）。计划 Phase 3 显式预告该路径（「四域 checker 同域 daoFor……若计为新站点则 baseline-raise per-site 证据」），本注记即该裁决的落地。**per-site 证据**（四域 checker 全部为**各自域同域实体**只读 exists 判定——SPI 检查器无 I*Biz 需求，fin `ErpMdEmployeeReferenceCheckerImpl` 同型先例；每站点含 E3 自检注释；exists 经 `setLimit(1)` 非全量加载；非 BizModel 站点 R2b 零变化、零 ErpMd* 站点 R2a/R2d 零变化、md 侧聚合走 Registry bean 零新增 daoFor）：

purchase（3，`ErpPurSkuReferenceChecker.java`，D3 口径 OrderLine/ReceiveLine/ReturnLine 经 header docStatus ≠ CANCELLED）：
- `:44` `daoFor(ErpPurOrderLine.class)`、`:53` `daoFor(ErpPurReceiveLine.class)`、`:62` `daoFor(ErpPurReturnLine.class)`

sales（4，`ErpSalSkuReferenceChecker.java`，Order/Delivery/ReturnLine 经 docStatus ≠ CANCELLED + PriceListLine 经 isActive+validTo）：
- `:49` `daoFor(ErpSalOrderLine.class)`、`:58` `daoFor(ErpSalDeliveryLine.class)`、`:67` `daoFor(ErpSalReturnLine.class)`、`:76` `daoFor(ErpSalPriceListLine.class)`

inventory（10，`ErpInvSkuReferenceChecker.java`，在手量 + 开放单据行 + 活跃批次/序列/预留/成本层，StockLedger 历史不阻断）：
- `:87` StockBalance / `:96` ReservationLine / `:106` CostLayer / `:115` Batch / `:125` SerialNumber / `:134` StockMoveLine / `:143` TransferOrderLine / `:152` StockTakeLine / `:161` OwnershipTransferLine / `:170` PickingOrderLine

manufacturing（4，`ErpMfgSkuReferenceChecker.java`，BomLine/BomByproduct 经 bom.isActive + WorkOrderLine 终态双 ne + MaterialIssueLine DRAFT/CONFIRMED）：
- `:55` BomLine / `:64` BomByproduct / `:73` WorkOrderLine / `:84` MaterialIssueLine

本块以 R2c=1460 为回归门控起点（对齐 R1.48/R1.51/R1.56/R1.57/R1.60/R1.61/R1.63/R1.66 baseline-raise 先例）。

## R2c 基线上调注记（plan 2026-08-19-0445-2，RC-R1.73/74/75 mnt 调度触发与访问生成链）

`2026-08-19-0445-2`（RC-R1.73 运行时长触发 + RC-R1.74 任务模板套用 + RC-R1.75 visit↔request 联动）在 maintenance 域新增 8 处同域 daoFor 站点，R2c 1460 → **1468**（+8；R2b=235 / R2d=35 / R10=12 / R12a=70 均与基线持平零漂移——模板解析/设备加载走 `IErpMntTaskTemplateBiz`/`IErpMntEquipmentBiz` IBiz 注入零新增 daoFor）。**per-site 证据**（全部 mnt 同域实体，对齐 R1.48/R1.51/R1.56/R1.57/R1.60/R1.61/R1.66/R1.72 baseline-raise 先例——per-mutation Processor / support 类的 `daoProvider.daoFor(<EntityClass>)` 是 Nop 平台读取托管实体 DAO 的标准方式，非业务跨域编排）：

- `ErpMntVisitCompleteProcessor.java:83` `daoFor(ErpMntRequest.class).getEntityById` + `:101` `daoFor(ErpMntRequest.class).updateEntity` + `:112` `daoFor(ErpMntRequest.class).updateEntity`（3 处，RC-R1.75 D6 完成侧写回）——visit complete 后置 protected step 读/写关联 request（getEntityById 主键导航 + 状态翻转落库），对齐同族 `AbstractErpMntRequestProcessor.requestDao()` daoFor 范式（Processor 非 CrudBizModel 子类无 `dao()`；自含 per-mutation Processor 不注入其他 Processor 避免处理器间耦合）
- `ScheduleDueGenerator.java:128` `daoFor(ErpMntSchedule.class).updateEntity`（RUNTIME 触发后 baseline 回写）+ `:154` `daoFor(ErpMntSchedule.class)`（findRuntimeDueSchedules 候选扫描）——2 处 RC-R1.73 运行时长评估分支，与同类既有 TIME 路径 `daoFor` 站点（基线已含）同文件同型
- `EquipmentStatusLogWriter.java:31` `daoFor(ErpMntEquipmentStatusLog.class)`（状态迁移同事务追加日志行）+ `EquipmentRuntimeCalculator.java:42` `daoFor(ErpMntEquipment.class).getEntityById`（遗留基线分支当前状态读取）+ `:88` `daoFor(ErpMntEquipmentStatusLog.class)`（Σ RUNNING 段查询时聚合）——3 处 RC-R1.73 support 类（写点单一真相源 + 查询时聚合器），新实体无 I*Biz 业务面需求（StatusLog 为系统追加日志非用户 CRUD 面；calculator 显式 asOf 参数确定性聚合非权限管道查询）

本块以 R2c=1468 为回归门控起点。

## R2b/R2c 基线上调注记（plan 2026-08-19-0445-3，RC-R1.76/77 mnt 跨域联动）

`2026-08-19-0445-3`（RC-R1.76 停机→排产消费 + RC-R1.77 处置→DECOMMISSIONED 联动）新增 1 处同域 BizModel daoFor 站点，R2b 235 → **236**、R2c 1468 → **1469**（+1；R2d=35 / R10=12 / R12a=70 均与基线持平零漂移——**跨域调用全部经 IBiz Facade 注入**：处置联动 `IErpMntEquipmentBiz.changeStatusForAssetDisposal/restoreFromAssetDisposal`（assets→mnt，矩阵 §2.4）+ 排产门控 `IErpMntDowntimeEntryBiz.findOpenDowntimeEquipmentWorkcenters`（mfg→mnt 拉取，`@Nullable` 容错）+ 设备反查走 `IErpMntEquipmentBiz.findFirst`，零新增跨域 daoFor）。**per-site 证据**（mnt 同域实体，对齐 R1.48/R1.51/R1.56/R1.57/R1.60/R1.61/R1.66/R1.72/R1.73-75 baseline-raise 先例）：

- `ErpMntDowntimeEntryBizModel.java` `findOpenDowntimeEquipmentWorkcenters`（1 处）`daoFor(ErpMntDowntimeEntry.class).findAllByQuery`——本 BizModel 即 ErpMntDowntimeEntry 自身 BizModel（自引用无法注入自身 I*Biz），开放停机窗口投影查询（`endTime isNull` 不在该实体 XMeta 可查询运算符集 eq/in/dateBetween，无法走 CRUD findList 管道），raw DAO 直查为实体自身 BizModel 的标准直查范式（对齐 crm `ErpCrmLeadBizModel.leadDao()` 先例）；含 E3 自检注释说明 daoFor 理由。恢复即时性 = 下次排产执行时点（拉取模型），开放集 = 当前未结束停机记录，规模天然受限。

本块以 R2b=236 / R2c=1469 为回归门控起点。

## 关联

- Checker: `docs/audits/nop-compliance-checker.sh`
- CI 门控: `.github/workflows/compliance.yml`
- 源 finding: `docs/audits/2026-07-23-0000-architecture-governance-review.md` F8 + 闭包前必须项 #4
- 计划: `docs/plans/2026-07-24-0930-1-compliance-guard-activation-ci-baseline.md`
- daoFor 分类（为何 R2c 基线合理）: `docs/plans/2026-07-16-2134-1-ddd-entity-methods-daofor-convergence.md`
- F15 i18n checker（**已接入 CI**——`.github/workflows/compliance.yml` i18n job，R3.7，基线见上文 §F15 i18n 基线注记）: `docs/audits/i18n-coverage-checker.sh` + 审计 `docs/audits/2026-07-29-0749-arm-ma4-i18n-coverage.md` + 计划 `docs/plans/2026-07-29-0749-3-audit-remediation-ma4-i18n-coverage.md`（CI 接入经 A7.4 裁决，已由 R3.7 plan 2026-07-31-1439-3 落地）

## R2c/R2d 基线上调注记（plan 2026-08-19-2040-2，RC-R1.81/RC-R1.82 drp 越库 + 提前期统计评分）

`2026-08-19-2040-2`（RC-R1.81 越库执行引擎 + RC-R1.82 提前期统计与供应商评分）新增 14 处生产 daoFor 站点，
R2c 1469 → **1483**（+14）；其中 2 处 ErpMd* 站点位于 Processor，R2d 35 → **37**（+2）。**per-site 证据**：

- `ErpInvDrpCrossDockProcessor`（drp 同域 Processor + 跨域只读聚合，对齐 SafetyStockEngine「非 BizModel 服务助手」先例）：
  `:401` `daoFor(ErpMdLocation.class)`（stagingLocationId→warehouseId 解析，load-by-id 工具查询非 FK 导航）/
  `:408` `daoFor(ErpInvStockMove.class)`（inboundMoveId→destWarehouseId 回退解析）/
  `:423` `daoFor(ErpMdMaterial.class)`（materialId→uoMId 出站行单位解析）/
  `:482` `daoFor(ErpInvDrpCrossDock.class)`（dockDao 本域自有实体 helper，E3 注释）
- `ErpDrpCrossDockStagingTimeoutJob`（drp Job bean，同上聚合语义）：`:169`/`:172` `daoFor(ErpInvDrpCrossDock.class)`
  （超时回退后独立 session 重载+更新，嵌套 biz 调用 session 重绑防御先例）/
  `:180` `daoFor(ErpMdLocation.class)` + `:186` `daoFor(ErpInvStockMove.class)`（暂存仓库解析）/
  `:198` `daoFor(ErpMdMaterial.class)`（单位解析）
- `ErpInvDrpLeadTimeProcessor`（drp 同域 Processor）：`:429` `daoFor(ErpInvDrpLeadTimeRecord.class)`（recordDao 自有实体 helper）/
  `:433` `daoFor(ErpInvDrpSupplierScore.class)`（scoreDao 自有实体 helper，均 E3 注释）
- `SafetyStockEngine`（drp 非 BizModel 引擎，D5 裁决选项 A 实时统计）：`:252` `daoFor(ErpInvDrpLeadTimeRecord.class)`
  （leadTimeSample 同域窗口聚合查询，DrpEngine/既有 monthlyDemands daoFor 同型先例）
- `ErpPurReceiveProcessor`（purchase 同域）：`:339` `daoFor(ErpPurOrder.class)`（markCrossDockReceived 弱指针键 orderCode 解析）/
  `:359` `daoFor(ErpPurOrder.class)`（recordLeadTimeFromReceive 订单日期/交货日期解析，均为 load-by-id）

全部站点为 load-by-id 工具查询或同域批量聚合（非 `getEntityById(FK)` chained 形态，无 Type 1 重构候选）；
无 BizModel 站点（R2a/R2b 零变化）；跨域消费（sal/qa/pur 读）均经 `@Inject I*Biz` 注入而非 daoFor。
checker 复跑全 19 规则 actual ≤ updated baseline（R2b=236=R2b 基线不变），CI green 保持。

## R2c 基线上调注记（plan 2026-08-19-2040-3，RC-R1.86/87/88 aps 工单自动创建+替代路由+自动派工）

`2026-08-19-2040-3`（RC-R1.86 WorkOrder 下达→OperationOrder 拉取创建 + RC-R1.87 替代路由选择 + RC-R1.88 自动派工引擎）在 aps 域新增 14 处 daoFor 站点，R2c 1483 → **1497**（+14；R1d=14 / R2a=34 / R2b=236 / R2d=37 / R3=5 / R6=2 / R10=12 / R12a=70 / R12b=66 / R12c=40 均与基线持平零漂移——**BizModel 层零新增 daoFor**，全部新增站点位于 Processor 层；跨域通知派发经 `IErpSysNotificationBiz` IBiz 注入零新增跨域 daoFor 于 BizModel）。**per-site 证据**（同域 6 处 = aps 自有实体 Processor 编排骨架；跨域 8 处 = mfg/inv 只读直访，均按 matrix §9.4 永久豁免目标域裁决 + 代码注释背书，对齐 `ErpApsAtpCtpServiceImpl`/`ApsLoadSourceProvider` 既有 aps 域只读先例）：

- `ErpApsWorkOrderToOperationProcessor`（aps 同域 + mfg 跨域只读）：`requireWorkOrder`/`findReleasedWorkOrders` `daoFor(ErpMfgWorkOrder.class)` ×2（D1 拉取模型工单加载/扫描，只读）、`loadRoutingOperations` `daoFor(ErpMfgRoutingOperation.class)`（工艺路线工序读取，只读）、`workcenterExists` `daoFor(ErpMfgWorkcenter.class)`（工作中心存在性校验，只读）、`opOrderDao` `daoFor(ErpApsOperationOrder.class)`（aps 同域批量创建）
- `ErpApsSchedulingProcessor`：`opRoutingDao` `daoFor(ErpApsOpRouting.class)`（aps 同域启用路由全集加载，引擎路由选择输入）
- `ErpApsAutoDispatchProcessor`（aps 同域 + mfg/inv 跨域只读）：`opOrderDao`/`dispatchRuleDao`/`dispatchLogDao` `daoFor(ErpApsOperationOrder/ErpApsDispatchRule/ErpApsDispatchLog.class)`（aps 同域派工/日志，零新列裁决载体）、`resolveMaxConcurrentOps` `daoFor(ErpMfgWorkcenter.class)`（capacity 缺省回落只读）、`checkMaterialAvailability` `daoFor(ErpMfgWorkOrder.class)` + `resolveBom` `daoFor(ErpMfgBom.class)` ×2 + `loadBomLines` `daoFor(ErpMfgBomLine.class)`（D5 裁决选项 A 工单 BOM 单层展开只读）、`sumAvailable` `daoFor(ErpInvStockBalance.class)`（D5 inventory 可用量聚合只读）

全部站点为 load-by-id 工具查询或批量聚合（无 `getEntityById(FK)` chained 形态，无 Type 1 重构候选）；无 BizModel 站点（R2a/R2b 零变化）；跨域通知（notify）经 IBiz 注入。本块以 R2c=1497 为回归门控起点（对齐 R1.48/R1.72/R1.73-75/R1.76/R1.81-82 baseline-raise 先例）。

## R2b/R2c 基线上调注记 + 站点 #2 Fix + R7 `_tmp` 扫描范围校准（plan 2026-08-27-1540-1，E3 closure successor）

`2026-08-27-1540-1`（E3 收尾 successor：compliance 基线漂移裁决）逐站点裁决 E3 整体计划（`2026-08-26-0735-2`）Closure Gates 显式登记的 R2b 238→241（+3）/ R2c 1529→1537（+8）漂移 + R7 本地 +1 误报（根因 = `_tmp/` 草稿扫描）。**8 漂移站点 per-site 裁决汇总**（源计划 E3 Phases 3–6，file:line 与代码上下文语义活仓实测核验）：

| # | 站点（file:line） | daoFor 实参 | 裁决 | 合法性分类 |
|---|------------------|------------|------|-----------|
| 1 | `ErpAstAssetBizModel.java:81` | `ErpAstAssetActionLog` | baseline-raise | assets 同域 BizModel 审计时间轴只读聚合——跨行 orderBy 聚合查询非 FK 导航，ORM to-one 不可替代；审计实体无 I*Biz 业务面（R1.73-75 `ErpMntEquipmentStatusLog` 先例） |
| 2 | `ErpAstAssetBizModel.java:179` | `ErpAstAssetModel` | **Fix**（已落地） | **Type-1**：`asset.getModelId()` 作用域托管实体 getter + ORM `<to-one name="model">` 已建模（`module-assets/model/app-erp-assets.orm.xml:226`）——重构为 `asset.getModel()`（生成 getter `_gen/_ErpAstAsset:1662`，与 `getEntityById` 收敛同一 session PK load，同族先例 0605-3/2000-1/0941-1）；scoped 测试 `TestErpAstExtFieldsAndAuditTrail` 6/6 绿 |
| 3 | `ErpInvStockLedgerBizModel.java:107` | `ErpInvStockBalance` | baseline-raise | inv 同域 BizModel 对账系统级读——比对面必须无行过滤全量加载（I*Biz findList 施加 objMeta filterable 校验 + 数据权限行过滤，破坏对账前提，RC-R1.19 同型实测先例） |
| 4 | `ErpAstAssetAuditRecorder.java:47` | `ErpAstAssetActionLog` | baseline-raise | assets 同域审计记录器业务事务内追加（`EquipmentStatusLogWriter:31`/`ErpFinPostingExceptionRecorder` 同族文档化豁免） |
| 5 | `ApsBottleneckDetector.java:131` | `ErpApsOperationOrder` | baseline-raise | aps 同域排产系统级读（PLANNED/IN_PROGRESS 负荷聚合须无行过滤，`ApsLoadSourceProvider` 范式先例） |
| 6 | `ErpFinApDocRuleClassifier.java:99` | `ErpMdPartner` | baseline-raise | fin→md 跨域只读名称模糊匹配（双向 contains 非 FK 导航）；SPI 批处理上下文 IBiz force-lazy 注入不可达（RC-R1.2 `ErpFinBankReconAutoReverseHelper` 先例）；`data-dependency-matrix.md` §2.4 fin→md 只读边背书 |
| 7 | `ErpFinApDocumentPipelineProcessor.java:515` | `ErpFinApDocument` | baseline-raise | fin 管道自聚合实体存取（per-mutation Processor `dao()` 契约族，1057-2 +149 / R6.8 +130 先例） |
| 8 | `ErpFinApDocumentPipelineProcessor.java:519` | `ErpFinApDocumentLog` | baseline-raise | 同 #7——`logDao()` 处理轨迹 accessor（AP-4 审计追溯） |

**基线裁决值**：站点 #2 Fix 消除后 checker 复跑实测 **R2b=240**（241−1；净 +2 = 站点 #1/#3）/ **R2c=1536**（1537−1；净 +7 = 除 #2 外全部），其余 17 规则 = 基线（实测 R1a/b/c=0、R1d=14、R2a=34、R2d=38、R3=5、R4/R5/R7/R8/R11=0、R6=2、R10=12、R12a/b/c=70/66/42）。替代方案逐一否决理由（I*Biz 注入 / ORM `<to-one>` getter / CrudBizModel `dao()`）+ 残留风险见 `docs/plans/2026-08-27-1540-1-e3-successor-compliance-baseline-adjudication.md` §Phase 1 Evidence。

**R7 `_tmp` 扫描范围校准（Decision 方案 A）**：checker `PRUNE_DIRS` 追加 `-o -name _tmp`（对齐 R8 排除集校准先例 `1057-1`/`0656-1`）——`_tmp/` 为 git-ignored 本地草稿区（`.gitignore:26`）永不入库，CI 干净检出不命中，故 CI 门控行为零变化（测量范围修正非基线放水）；仅消除本地复跑 R7 假 +1（实测 `_tmp/` 对 19 规则唯一贡献 = 1 处 R7）。**R7 基线维持 0**（校准后 actual=0，不上调）。残留风险：`_tmp` 内生产违规被静默豁免——可忽略（永不入库，CI 干净检出不受排除影响）。F2.1 注记（plan 2026-08-26-0630-1）R7 段落已补 supersede 交叉引用（见上文该节注记）。

本块以 R2b=240 / R2c=1536 / R7=0 为回归门控起点，CI green 语义恢复（全 19 规则 actual ≤ baseline，门控 python 模拟 PASS）。

## R2b/R2c/R12a 基线上调注记（plan 2026-09-09-2100-1，ai-check-r3 compliance 基线漂移独立裁决）

`2026-09-09-2100-1`（compliance 基线漂移独立裁决）闭合三处 deferred successor 登记（MI.3 plan `2026-09-06-2104-3` / MI.4 plan `2026-09-07-0043-1` / MI.8 批 2 plan `2026-09-07-1715-2`）：R2b +2（240→**242**）/ R2c +5（1537→**1542**）/ R12a +1（70→**71**），其余 16 规则零漂移不动。漂移为预存（M0.3 快照行 2026-09-06 已登记 actual 全表），源全部来自已审计 r1-F 系列/ai-check 修复批计划；裁决时点 HEAD=`060ddab0a`，冻结参照点 `b53b9234b`（本文件机器块末次收紧提交）worktree 复跑 R2b=239/R2c=1537/R12a=70。

**per-site 证据**（9 增量站点 + 2 改善站点，逐站点 file:line + commit + 源计划 + 分类，详表见 plan §Phase Evidence）：

| # | 站点（file:line） | 规则贡献 | commit → 源计划 | 分类 |
|---|------------------|---------|----------------|------|
| 1-3 | `ErpHrDepartmentBizModel.java:91/104/120`（同域删除守卫计数 `findAll()` ×3） | R2b+3/R2c+3 | `751749e17` → `2026-08-30-2238-1`（F2 flux 批 P1-CK-hr-001） | ✅ 合法新增（同域 BizModel 守卫，R2b 含同域口径 V.2 先例 + 自实体自引用 R1.57 先例） |
| 4-5 | `ErpHrPositionBizModel.java:64/80`（FQCN 形态 `daoFor(app.erp.hr.dao.entity.…)` ×2，仅计 R2c） | R2c+2 | `751749e17` → 同上 | ✅ 合法新增（同上） |
| 6-7 | `AbstractErpMfgMaterialIssueProcessor.java:142/150`（ErpInvReservation/Line 只读聚合，自 `ErpMfgMaterialIssueConfirmProcessor:332/342` 迁移） | R2c+2/−2 净零 | `a7058c18f` → `2026-08-28-2059-3`（F2.5 mfg-003）；原站点 RC-R1.48 `2026-08-15-2119-3` 已入基线 | ✅ 合法跨域编排（既有裁决站点迁移，净零） |
| 8 | `ErpPrjProjectSettlementProcessor.java:339`（`findActiveFinalOrCloseSettlement` FINAL/CLOSE 重复创建守卫） | R2c+1 | `88b098043` → `2026-08-29-0745-1`（F2.12 prj-004） | ✅ 合法新增（同域守卫，镜像同文件 :238 既有站点） |
| 9 | `ErpAstDepreciationReversalListener.java:8` `import ErpFinBusinessType`（消费点 :58 DEPRECIATION 红冲过滤） | R12a+1 | `0a825a42a` → `2026-08-28-2340-1`（F2.9 ast2-005） | ✅ 合法跨域编排（共享内核分支 (b) 既有裁决，ReversalListener 族同型） |
| −1 | `StockMoveBookkeeper.java` 死 dao 变量移除 | R2c−1 | `86cf0cdb4` → `2026-08-29-0000-1`（F2.11 inv-002） | 改善吸收（单向收紧，回写 actual） |
| −1 | `ErpFinBudgetCommitmentBizModel.java` `daoFor(ErpFinAccountingPeriod)` 移除 | R2b−1（冻结前） | `b53b9234b`（F2.3 carryForward 重构） | 改善吸收（机器块未回写，冻结真相 239——块差值 +2 = +3 新增 − 1 未回写改善） |

**裁决**：三规则全部 baseline-raise（9 站点全合法，**Fix 分支为空**——无 @Inject private / 字符串 == / System.currentTimeMillis / 越权写类站点），对齐 `2026-07-25-1057-1` 逐站点分类框架 + V.2/`2026-08-27-1540-1` raise 先例。已知失败模式闭环注记：`0a825a42a` closure 自称「compliance 零漂移」仅核 daoFor 规则漏 R12 import 面，即 `project-context.md §已知失败模式 #1` 复发实例——R12 面须与 daoFor 面同列 closure 必查项。

checker 复跑全 19 规则 actual ≤ 机器块（R2b=242≤242 / R2c=1542≤1542 / R12a=71≤71，其余=基线），机器块 ↔ 人类可读表逐行一致（本注记落盘时同步断言），exit 0，CI green 语义恢复。

## R2c 基线上调注记（plan 2026-09-11-0457-1，ai-check-r3 M2.9 R2c 1542→1543 收官裁决）

`2026-09-11-0457-1`（ai-check-r3 M2.9 修复阶段收官，R2c 单站点 baseline-raise 裁决）闭合 M2.5 批（plan `2026-09-10-0705-3`）Closure Gates 登记 deferred successor「R2c 1542→1543 +1」。**Fix 分支评估**：全树 `git diff 48b57cd06^..HEAD -- '*.java'` 实核无第二处新增 daoFor 站点（+27 行含 daoFor 字样的新增全部为 inv Processor 既有站点迁移/注释行，checker R2c 实测恒 1543 稳定）；同文件 `#settle` 侧 invoice 站点（`PaymentSettler.java:135` requireInvoiceForSettle）为基线内既有站点。**per-site 证据**（对齐 `2026-07-25-1057-1`/`2026-09-09-2100-1` 逐站点分类框架）：

| # | 站点（file:line） | 规则贡献 | commit → 源计划 | 分类 |
|---|------------------|---------|----------------|------|
| 1 | `module-purchase/erp-pur-service/src/main/java/app/erp/pur/service/entity/PaymentSettler.java:184`（`#reverseSettlement` 反核销路径 `requireInvoiceForReverseSettle` invoice docStatus 守卫加载 `daoProvider.daoFor(ErpPurInvoice.class).getEntityById(invoiceId)`） | R2c+1 | `48b57cd06` → `2026-09-10-0705-3`（M2.5 P2-CK-pur-015-r3） | ✅ 修复义务内在面（「已作废发票拒绝反核销」守卫必须加载 invoice 校验 docStatus——P2-CK-pur-015-r3 owner doc state-machine.md §异常路径 L99 修复义务的直接实现站点；intra-module pur 域只读 load-by-id，非可重构 FK 导航（invoiceId 为弱指针入参非托管实体 getter），非跨域编排；同文件既有聚合写范式第 3 处同型调用） |

checker 复跑（2026-09-11，M2.9 Phase 3）：exit 0，R2c=**1543**≤1543（机器块与本人类可读表双写同步上调），R2b=242/R2a=34/R2d=38/R3=5/R6=2/R10=14/R12a=71/R12b=66/R12c=42 逐值=机器块。

**同跑披露（归独立裁决 successor，非本注记处置面）**：checker 全表同跑实测 **R1b=1**（`ErpInvSerialNumberBizModel.java:56` `dao().updateEntity(sn)`）> 机器块 0、**R1d=15**（同文件 `dao().findAllByQuery(q)` 新站点）> 机器块 14——漂移源同为 M2.5 commit `48b57cd06`（机器块冻结点 `060ddab0a` 之后引入），M2.5~M2.8 各批收尾仅断言 R2b/R2c/R12a 三元未复核全表，属 `project-context.md §已知失败模式「Compliance 基线漂移」`复发实例。按 M2.9 plan Non-Goal 6（不开 R2c 以外新基线裁决面）移交独立基线裁决计划（Fix `updateEntity(sn, null, context)` 或 per-site baseline-raise，二选一由该计划裁决）并登记为 M2.9 收官阻塞；本注记仅登记 R2c 上调，不放宽 R1b/R1d。

## R1d 基线上调注记 + R1b Fix（plan 2026-09-11-0906-1，M2.5 漂移独立基线裁决）

`2026-09-11-0906-1`（m29-r1b-r1d-baseline-adjudication）闭合 M2.9 收官登记的 successor：R1b/R1d 两站点逐站点裁决。漂移源 = M2.5 commit `48b57cd06`（plan `2026-09-10-0705-3`，P2-CK-inv-012-r3 `markOutbound` 出库翻转 writer），`git log -S` 实证单一引入批次，`git diff 48b57cd06^..HEAD` 全树恰两站点、无第三站点。**per-site 裁决**（对齐 `2026-07-27-0823-1` R1d 范式 + `2026-09-11-0457-1` Phase 3 单站点框架）：

| # | 站点（file:line） | 规则 | 裁决 | 合法性分类 |
|---|------------------|------|------|-----------|
| 1 | `module-inventory/erp-inv-service/.../entity/ErpInvSerialNumberBizModel.java:56`（原 L56 `dao().updateEntity(sn)`） | R1b | **Fix**（已落地） | 机械收敛：`dao().updateEntity(sn)` → 基类 `updateEntity(sn, null, context)`（`markOutbound` 签名已携带 `IServiceContext context`）。平台源码实证（nop-biz `CrudBizModel.updateEntity`）：helper 链 = `checkMetaFilter` + `checkUniqueForUpdate`（仅脏 UK 属性——脏属性为 status/outBillType/outBillCode 非 serialNo）+ `checkDataAuth` + `daoUpdateEntity`（= `dao().updateEntity(entity)` 同一底层调用）+ `afterEntityChange`（基类空实现）——本实体无 posted/approveStatus 列（ORM `app-erp-inventory.orm.xml` ErpInvSerialNumber 实体），状态锁 prepare 钩子不在该路径且对本实体惰性，管道守卫全 no-op，行为严格保持。R1b 为 🔴 零基线规则，raise 0→1 默认否决；不写 `dao().updateEntity(sn, null, context)` 因 `IEntityDao` 无三参重载（checker Fix 锚 `updateEntity(entity, null, context)` 即基类 helper；全仓合规先例 `ErpCtDocumentBizModel:101` 等同型）。`TestErpInvSerialNumberOutboundGuard` 4 方法经真实 `IGraphQLEngine` RPC 断言原样保持绿 = 行为不变式运行时证明。 |
| 2 | `module-inventory/erp-inv-service/.../entity/ErpInvSerialNumberBizModel.java:65`（私有 `findSerial` 唯一键查询 helper，serialNo+materialId + id desc 取首行） | R1d | **baseline-raise**（14→**15**） | 同域（inv）只读内部辅助查询 + 站点裁决注释，对齐基线内 14 条已裁决条目形态（`2026-07-27-0823-1`：同域只读内部辅助查询、每处代码注释明示理由）。Fix (i) `findList(q, null, context)` 否决理由：平台源码实证 `prepareFindPageQuery` 链 = `checkAllowQuery`（objMeta 过滤字段校验/可排序校验）+ `AuthHelper.appendFilter`（数据权限行过滤追加）+ objMeta filter/orderBy 叠加 + **`maxPageSize` limit 截断** + `transformFilter`/`resolveBizExpr` 元数据变换——等价性仅在当前配置（无数据权限规则/元数据不标记非可查询）下成立，属配置敏感面而非机械收敛，将其引入出库翻转写路径（stock-move complete 同事务调用）存在配置漂移下的静默行为面；对齐 Non-Goal「不借机改 `markOutbound` 业务语义」。残留风险：R1d 基线永久多接受 1 条同域 helper 查询（站点注释已明示理由，形态与既有 14 条一致）。 |

checker 复跑（2026-09-11，本计划 Phase 3）：exit 0，R1b=**0**=0（Fix 回落）/ R1d=**15**≤15（机器块与本人类可读表双写同步上调）/ R2b=242 / R2c=1543 / R2a=34 / R2d=38 / R3=5 / R6=2 / R10=14 / R12a=71 / R12b=66 / R12c=42 逐值 ≤ 机器块，全 19 规则零裸漂移，CI red 消除。

## R2c 基线上调注记（plan 2026-09-17-0800-1，F3.10 mfg 批 R2c 1569→1571 +2 裁决）

`2026-09-17-0800-1`（ai-check r1 F3.10 mfg 批，保护区双独立子 agent 批准批次）新增两处同域 daoFor 只读站点。**per-site 证据**（对齐 `2026-07-25-1057-1`/`2026-09-11-0457-1` 逐站点分类框架）：

| # | 站点（file:line） | 规则贡献 | commit → 源计划 | 分类 |
|---|------------------|---------|----------------|------|
| 1 | `module-manufacturing/erp-mfg-service/src/main/java/app/erp/mfg/service/workorder/KitAvailabilityChecker.java:121`（`resolveUseMultiLevel` 按 bomId 加载 BOM 行读 `useMultiLevelBom` 列——P2-CK-mfg2-009 展开深度控制的修复义务内在面） | R2c+1 | `7dd8724dc` → `2026-09-17-0800-1`（F3.10 mfg2-009） | ✅ 修复义务内在面（mfg 同域 Processor 组件只读 load-by-id，非跨域编排；同文件既有 buildBalanceQuery/loadAvailableByMaterial 同型 daoFor 站点族第 N 处；对齐族 A/U20 豁免登记形态） |
| 2 | `module-manufacturing/erp-mfg-service/src/main/java/app/erp/mfg/service/processor/ErpMfgMaterialIssueConfirmProcessor.java:236`（`resolveBomConsumption` 按 wo.bomId 加载 BOM 行读 `consumption` 列——P2-CK-mfg-008 消耗控制分级的修复义务内在面） | R2c+1 | 本批（F3.10 收尾） → `2026-09-17-0800-1`（F3.10 mfg-008 真接线） | ✅ 修复义务内在面（mfg 同域 Processor 只读 load-by-id；AbstractErpMfgMaterialIssueProcessor 族既有「同域持久化用 IDaoProvider」范式；owner doc bom-and-routing.md §实现注记已登记语义） |

checker 复跑（2026-09-21，F3.10 批 Phase 验证）：exit 0，R2c=**1571**（机器块与本人类可读表双写同步上调），R2b/R12a 等其余规则逐值 ≤ 机器块零裸漂移。
