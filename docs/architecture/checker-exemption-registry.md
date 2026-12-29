# ERP 检查器豁免登记（2026-12-29 首跑裁定）

> 真相源：kms `docs/roadmaps/erp-compliance-and-spec-reasoning-roadmap.md`（WI1）+ kms `docs/analysis/2026-12-29-erp-rule-checker-gap-ledger.md`「首跑结果」节。
> 首跑命中明细：kms `_tmp/2026-12-29-java-platform-style-erp-first-run.json` · `_tmp/2026-12-29-repo-process-rules-first-run.json` · `_tmp/orm-model-rules-first-run.json` · `/tmp/biz-structure-erp-report.json` · `/tmp/e2e-rules-report.json`。
> 先例格式：本仓 `docs/architecture/processor-per-mutation-exemption-registry.md` · `docs/architecture/posting-exemptions.md`。
> 用途：roadmap WI2（checker 误报收敛）与 M2（真实违规修复批次 WI5-WI8）的裁定基线；WI18 CI 棘轮的豁免外 FAIL 判据来源。

## 目的

本文件是路线图 **WI1 的交付载体**：对 5 个 kms checker 对本仓首跑 FAIL=2029（含 GEN-01 regen 面 135）逐簇抽样实读源码，给出「豁免 / 须修 / 待用户裁定」三档裁定，供 WI2 落地白名单/ignore 识别/降 warn/口径修正，供 M2 修复批次圈定非豁免面。

## 判定口径

**豁免 ≠ 不合规。** 豁免的含义是：**checker 的判罚在该代码形态下不适用，或该形态已有等价保障**（平台标准 API、显式注释登记的架构豁免、测试基建契约、外部契约形状、checker 自认的 over/under 近似伪报）。逐条豁免均须有实读源码证据；无豁免理由的真实违规标「须修」并归入修复批次；涉及业务/口径拍板的标「待用户裁定」并写明两方案权衡。

抽样诚实边界：抽样不足以下全量结论的簇，注明「抽样 n/m，全量归因待 WI2 工具改进后重跑」。

## 统计

> 登记口径以 roadmap「Current Baseline（2026-12-29）」残留数字为准（首跑小簇高置信项已由 remediation plan 修复并 closure-audit accepted：STYLE-TIME、ERRORCODE、STRUCT-03/07/09/13 残留 0，不登记）。

| 类别 | 命中数（簇） |
|---|---|
| 登记总命中（不含 GEN-01 口径面 135） | 1544 |
| GEN-01 regen 面（口径条目） | 135 |
| **豁免** | **507** |
| **须修（M2 修复批次）** | **461** |
| **待用户裁定** | **711** |

逐簇：

| 簇 | 来源 checker | 命中 | 裁定 | 豁免/须修/待裁定 |
|---|---|---|---|---|
| CATCH-SWALLOW | check-java-platform-style | 119 | 豁免（降 warn + 白名单三形态） | 119 / 0 / 0 |
| CTRL-SVC-NAMING | check-java-platform-style | 12 | 豁免 11 + 待裁定 1 | 11 / 0 / 1 |
| STYLE-EXCEPTION 残留 | check-java-platform-style | 7 | 豁免（测试基建 + 生成实体链） | 7 / 0 / 0 |
| STRUCT-04 | check-biz-structure | 678 | 待用户裁定（DAO 通道分层） | 0 / 0 / 678 |
| STRUCT-05 | check-biz-structure | 100 | 豁免（抽样 3/100） | 100 / 0 / 0 |
| STRUCT-08 | check-biz-structure | 129 | 豁免 75（over）+ 须修 54 | 75 / 54 / 0 |
| STRUCT-11 | check-biz-structure | 27 | 豁免（服务型 BizObject 有意设计） | 27 / 0 / 0 |
| STRUCT-14 hr | check-biz-structure | 2 | 豁免（有意跳过 super，注释在案） | 2 / 0 / 0 |
| STRUCT-19 | check-biz-structure | 6 | 豁免（外部 SPI 契约形状） | 6 / 0 / 0 |
| ORM-01 | check-orm-model-rules | 43 | 豁免 9（rate 词干非金额）+ 须修 34 | 9 / 34 / 0 |
| ORM-02 | check-orm-model-rules | 192 | 须修（WI5） | 0 / 192 / 0 |
| ORM-06 | check-orm-model-rules | 1 | 待用户裁定（「360」） | 0 / 0 / 1 |
| ORM-07 | check-orm-model-rules | 50 | 须修 35 + 待裁定 15（口径，抽样 3/50） | 0 / 35 / 15 |
| ORM-08 | check-orm-model-rules | 1 | 须修（随 WI5 顺带） | 0 / 1 / 0 |
| TEST-GRAPHQL-ENGINE | check-test-e2e-rules | 38 | 须修（WI7，台账已全量确认真直调） | 0 / 38 / 0 |
| TEST-AUTOTEST-CONFIG 残留 | check-test-e2e-rules | 1 | 豁免（抽象测试基类） | 1 / 0 / 0 |
| TEST-VAR | check-test-e2e-rules | 48 | 须修（WI7；并存语义另列待裁定） | 0 / 48 / 0 |
| E2E-SELECTOR | check-test-e2e-rules | 62 | 须修 50（WI8）+ 待裁定 12（diag/dbg/exploration 灰区） | 0 / 50 / 12 |
| E2E-GRAPHQL-ASSERT | check-test-e2e-rules | 13 | 豁免 1 + 待裁定 4 + 须修 8 | 1 / 8 / 4 |
| E2E-CLEANUP | check-test-e2e-rules | 14 | 豁免（checker under 伪报，抽样 3/14） | 14 / 0 / 0 |
| LOG-01 | check-repo-process-rules | 1 | 须修（日志改名，trivial） | 0 / 1 / 0 |
| GEN-01 | check-repo-process-rules | 135（口径面） | 豁免（regen 批次人工确认后归零） | 135 / 0 / 0 |
| 残留 0 簇（不登记） | — | 0 | STYLE-TIME、ERRORCODE、STRUCT-03/07/09/13、STRUCT 其他零簇均已修复 | — |

---

## 逐簇登记

### 1. CATCH-SWALLOW ×119（check-java-platform-style `catch-must-rethrow-or-log`）

**抽样证据（实读 3 处 + 全清单形态扫描）**：

- `module-aps/erp-aps-service/.../entity/ErpApsOperationOrderBizModel.java:133-138` — 批量 mutation 逐行 try/catch，`catch (NopException e)` 后 `result.recordFailure(id, e.getErrorCode(), e.getDescription())`、`catch (Exception e)` 后 `result.recordFailure(id, ...)`：异常被**显式消费进批量结果上报**，非吞。
- 同文件 `:144-151` `discardFailedRowState()` — `catch (Exception ex)` 后空体，但注释写明「会话清理失败不影响行级失败记录」：`orm().clearSession()` 失败时以上报面为准，属清理兜底。
- `module-assets/erp-ast-service/.../processor/ErpAstDepreciationScheduleExecuteDepreciationProcessor.java:59-61` — `catch (java.time.format.DateTimeParseException ignore)` + 注释「period 非 YYYY-MM 形态（防御），跳过守卫」：**ignore 命名形态**的防御性解析。
- `module-b2b/erp-b2b-service/.../spi/ErpB2bEdiRegistry.java:89-98` — provider 策略探测循环 `catch (Exception e) { continue; }`，循环外**最终抛** `ERR_B2B_EDI_FORMAT_UNIDENTIFIED`：不匹配即试下一个 provider，未识别有领域码兜底。

**裁定**：豁免（主体）。三类形态——①`recordFailure`/结果对象显式消费、②`ignore` 参数名防御解析、③探测循环 continue 且出口有领域码——均为有意设计，checker 正则面无法识别。

**裁定理由**：规则意图是「禁止静默丢失异常」，上述三形态异常信息流向调用方（批量结果/领域错误码/守卫降级），语义目标已达成。

**checker 处置建议（WI2）**：识别 `recordFailure(`、catch 参数名 `ignore`/`ignored`、以及 catch 块 `continue` 且方法出口 throw 领域码三形态 → 改判 PASS；残余未识别形态**降 warn**（119 处 FAIL→warn 面复核，不进 CI 棘轮 FAIL）。抽样 12/119，全量归因待 WI2 重跑。

### 2. CTRL-SVC-NAMING ×12（check-java-platform-style `no-controller-service-naming`）

**抽样证据（实读 4 处）**：

- `module-aps/erp-aps-dao/.../biz/IErpApsAtpCtpService.java:20` — `public interface IErpApsAtpCtpService`：ATP/CTP 交期承诺模拟接口，方法带 `@BizQuery` 注解，由 `ErpApsAtpCtpServiceImpl`（STRUCT-11 命中同源）实现。
- `module-drp/erp-drp-service/.../drp/DrpReleaseService.java:52` — 非 BizModel 服务组件，`:30` 已带显式注释「族 A/U20 豁免登记：本类为非 BizModel 服务组件（processor-extension-pattern 惯例）；daoFor 目标=跨域批量聚合……写路径经编排层 Facade 事务边界承接」，`:45-48` 记录偏离计划 Decision 的实现说明。
- `module-finance/erp-fin-service/.../annualclose/AnnualCloseService.java:60` — 同范式，`:43` 带「族 A/U20 豁免登记」注释（跨域批量聚合、只读批量场景）。
- `module-manufacturing/erp-mfg-service/.../costing/CostRollupService.java`（清单命中）— 与 MrpReleaseService/DrpReleaseService 同族 service-helper 范式。

**裁定**：豁免 11（11 个 `*Service` 类均为内部 service-helper 组件，非 Spring `@Service`、非平台禁命名意图面，且多数已带「族 A/U20 豁免登记」注释）；**待用户裁定 1**：`IErpApsAtpCtpService` 接口名。

**裁定理由**：规则正文（kms 台账工具 1）意图是禁 Spring `@Controller`/`@Service` 分层泄漏；ERP 侧这些类是领域内编排 helper，非 IoC 组件注解类，命名尾缀 Service 表达「服务于 BizModel 的领域服务」。

**checker 处置建议（WI2）**：白名单——类带「族 A/U20 豁免登记」注释或位于 `service/` 编排子包且无 Spring 注解 → 改判 PASS。`IErpApsAtpCtpService` 两方案：方案 A 豁免接口（它实现 `@BizModel("ErpApsAtpCtpService")` 的平台 BizObject 面，名字即平台对象名，改名牵动 GraphQL 面）；方案 B 改名 `IErpApsAtpCtpBiz`（对齐 I*Biz 惯例但破坏 `@BizModel` 命名对齐）。须业务方拍板。

### 3. STYLE-EXCEPTION 残留 ×7（check-java-platform-style `no-raw-runtime-exception` ×6 + `exception-extend-nopexception` ×1）

**抽样证据（实读 2 处，7 处全清单核对）**：

- `module-common-test/src/main/java/app/erp/common/test/StateMachineGuardTableHarness.java:111,137,158,177,222,299` — 6 处 `throw new IllegalStateException(...)` 全部位于**测试 harness 反射/契约断言路径**：`:111`「Bean 无法无参实例化（契约 §2 无状态纯 POJO）」、`:158`「Bean 守卫抛出非 NopException（契约 §7）」——harness 自身验证失败须以裸 RuntimeException 通道打断 JUnit，且捕获的正是 `ReflectiveOperationException`/`IllegalAccessException`（非业务异常）。module-common-test 其余文件（FaultInjectionStubs、ThreadLocalFrozenClock 等）无命中，6 处全部集中于该 harness。
- `module-finance/erp-fin-dao/.../entity/ErpFinPostingException.java:8` — `public class ErpFinPostingException extends _ErpFinPostingException`，带 `@BizObjName("ErpFinPostingException")`：这是**过账异常登记的 ORM 实体**（生成基类链 `_gen._ErpFinPostingException`），不是业务异常类，`exception-extend-nopexception` 规则按类名尾缀 `Exception` 误配。

**裁定**：豁免 7。

**裁定理由**：①测试 harness 的反射失败包装属测试基建契约（该文件本身是状态机守卫契约的验证器）；②`ErpFinPostingException` 是领域实体（过账异常记录），与异常处理纪律无关，命名撞车属规则面盲区。

**checker 处置建议（WI2）**：①`no-raw-runtime-exception` 将 `src/main/java` 数据面排除 `module-common-test`（或对 test-support 模块降 warn）；②`exception-extend-nopexception` 排除 `*-dao/.../entity/` 包及 `_gen` 基类链（`@BizObjName` 存在即实体）。

### 4. STRUCT-04 ×678（check-biz-structure `save-entity-action`）

**抽样证据（实读 2 处 + 命中分布分析 678 全量）**：

- `module-aps/erp-aps-service/.../processor/ErpApsAutoDispatchProcessor.java:355` — `opOrderDao().updateEntity(op)`：Processor step 内经**生成 DAO 通道**单参写自有实体，事务由 Processor 编排层/@BizMutation 入口承接；`:357` `dispatchLogDao().newEntity()` 同通道。
- 命中分布（全量 678 归类）：Processor（ErpMfgWorkOrderProcessor×11、ErpFinNotesReceivableProcessor×10、ErpInvLandedCostProcessor×9、各域单据 Processor…）、Listener（PurReversalListener×8、SalReversalListener×8、InvReversalListener×7）、Generator（IntercompanyVoucherGenerator×8、CommitmentVoucherGenerator×7）、Aggregator（ForecastAggregator×6、ProjectCostAggregator×6）、service-helper（MrpReleaseService×7、DrpReleaseService×6）——**BizModel 方法体内直调占少数**，主体是 processor-extension-pattern 惯例的非 BizModel 组件。
- checker 自身 reason 已声明「IDao.saveEntity 为平台标准 API 时属豁免候选，需人工复核」。

**裁定**：**待用户裁定**（678 全量，DAO 通道分层方案拍板）。

**裁定理由与两方案**：
- **方案 A（全量豁免）**：`xxDao().saveEntity/updateEntity(单参)` 是平台 `IDao` 标准 API，事务原子性由 @BizMutation/编排层保证；但**残差**是不传 `action` 会让平台丢失动作语义（审计/缓存动作标记），规则原文保护的正是这个面。
- **方案 B（通道分层豁免，建议默认）**：Processor/Listener/Generator/Aggregator/service-helper 内的单参写**豁免**（这些组件无 IServiceContext 参数位，且 `posting-exemptions.md`/「族 A/U20」已登记同型豁免）；**BizModel 方法体内**的单参写（跳过自有 `updateEntity(entity, action, context)`）**须修**。预判方案 B 下须修面为少数，具体清单待 WI2 按调用方类型拆分后给出。

**checker 处置建议（WI2）**：按「调用方组件类型（BizModel vs Processor/Listener/Generator/Service）」分层判罚；BizModel 面保留 FAIL、组件面降 warn 或 PASS。**在用户裁定分层方案前，本簇 678 处不进 CI 棘轮、不进修复批次。**

### 5. STRUCT-05 ×100（check-biz-structure `dao-bypass`）

**抽样证据（实读 3 处）**：

- `module-b2b/erp-b2b-service/.../entity/ErpB2bEdiDocBizModel.java:80,94,116,133` — BizModel mutation 内 `daoProvider().daoFor(ErpB2bEdiDoc.class).saveOrUpdateEntity(doc)` 写**自有实体**，@BizMutation 包裹事务，方法含状态机守卫 + 审计 `writeLog`。
- `module-assets/erp-ast-service/.../dashboard/ErpAstDashboardBizModel.java:50-56` — `@BizModel("ErpAstDashboard")` 服务型 BizObject（非实体聚合），`:41-43` javadoc 明示「服务型 BizObject（非实体聚合），注入 IDaoProvider/IOrmTemplate 经 QueryBean 过滤后内存聚合，镜像 ErpFinDashboardBizModel 范式」——`dashboards.md` 登记的有意设计。
- `module-drp/.../DrpReleaseService.java:54` / `module-finance/.../AnnualCloseService.java:65` — 跨域批量聚合组件，`:30`/`:43` 已带「族 A/U20 豁免登记」显式注释（与 `posting-exemptions.md` 登记的 MrpReleaseService 同型：I*Biz 仅有通用 `save(Map)`、无 purpose-built 方法）。

**裁定**：豁免 100（抽样 3/100，全量归因待 WI2 重跑确认无第四形态）。

**裁定理由**：三种主形态均有等价保障或显式登记——①自有实体持久化于 @BizMutation 内（事务等价，仅少 action 语义残差，同 STRUCT-04 残差一并裁定）；②看板/报表聚合为 dashboards.md 设计基线（无配对 IBiz 可注入）；③跨域批量聚合已带显式豁免注释并受 posting-exemptions.md 管辖。

**checker 处置建议（WI2）**：识别「族 A/U20 豁免登记」注释标记与 `daoFor(<自有实体>.class)`（BizModel 自有实体）→ PASS；Dashboard/Report BizModel 路径白名单。豁免面如后续引入 action 语义残差裁定（同 STRUCT-04 方案 B），须修清单从本簇剔除面重导。

### 6. STRUCT-08 ×129（check-biz-structure `ibiz-sync-public`）

**抽样证据（实读 3 处）**：

- `app-erp-all/src/main/java/app/erp/all/meta/ErpModuleMetaBizModel.java:22-50` — `@BizModel("ErpModuleMeta")` **运维诊断 BizModel**（javadoc：「供运维/升级前检查经 GraphQL 查询」），无且无需配对 `IErpModuleMetaBiz` 接口——**配对接口不存在 → checker 报「未在扫描集内找到」over 伪报**（listModules/checkDependencyIntegrity/listOptionalFeatures 共 3 处）。
- `module-assets/.../dashboard/ErpAstDashboardBizModel.java:163`、`.../report/ErpAstReportBizModel.java:84,97` — 同上：Dashboard/Report 服务型 BizObject 无配对接口（与 STRUCT-11 豁免同源）。
- **真实须修样本**：`module-contract/erp-ct-service/.../entity/ErpCtContractBizModel.java:652` `public BigDecimal totalAmountMask(@ContextSource ErpCtContract entity)` —— grep 证实 `IErpCtContractBiz` **无** `totalAmountMask`/`amountMask` 声明：有配对接口却未同步 public 面，规则命中为真。

**裁定**：豁免 75（台账 over 近似口径：无配对接口的 Dashboard/Report/Meta 诊断 BizModel）+ **须修 54**（有配对 IBiz 而 public 面未同步，含 contract 遮蔽/HR 薪资等真缺口）。

**裁定理由**：规则的意图是「BizModel public 面与 I*Biz 契约同步」；配对接口不存在时该意图不适用（服务型 BizObject 本就不对外承诺 Java 接口契约，GraphQL 面即契约）；配对接口存在时的缺失是真实契约漂移。

**checker 处置建议（WI2）**：先解析配对接口是否存在——不存在 → PASS（或提示登记服务型 BizModel）；存在 → 保留 FAIL。54 处须修清单随 WI2 精确化后归入修复批次（可与 WI7 测试改造无依赖并行排期）。

### 7. STRUCT-11 ×27（check-biz-structure `bizmodel-real-entity`）

**抽样证据（实读 3 处 + 27 全量清单归类）**：

- `ErpModuleMetaBizModel.java:22` — `@BizModel("ErpModuleMeta")` 诊断对象（见簇 6）。
- `ErpAstDashboardBizModel.java:50` — `@BizModel("ErpAstDashboard")` 看板聚合（dashboards.md §5 范式）。
- `module-aps/.../atpctp/ErpApsAtpCtpServiceImpl.java:46` — `@BizModel("ErpApsAtpCtpService")` ATP/CTP 模拟服务（模拟计算，不落库）。
- 27 全量归类：Dashboard×13（ast/cs/fin/inv/mnt/md/prj/pur/qa/sal/crm/mfg/hr 面）、Report×12（同域分布）、Meta×1（ErpModuleMeta）、AtpCtpService×1（aps）。另含 ErpInvBarcode/ErpInvCosting/ErpParty 功能型 BizObject（清单命中，未逐个实读）。

**裁定**：豁免 27。

**裁定理由**：规则意图是防「@BizModel 指向不存在的实体名」笔误；上述形态是**有意的服务型/看板型 BizObject**（biz 对象名即 GraphQL 对象名，非 ORM 实体），由 dashboards.md / business-module-metadata.md 登记为设计基线。

**checker 处置建议（WI2）**：实体清单比对保留为硬判据，但新增白名单——BizModel 类名/所在路径含 `Dashboard`/`Report`/`Meta`/`AtpCtp` 等登记后缀 → PASS；或引入 `docs/architecture/` 登记表驱动的显式豁免名单（更可审计，建议后者）。

### 8. STRUCT-14 hr ×2（check-biz-structure `hook-super-call`）

**抽样证据（实读 2 处，2/2 全读）**：

- `module-hr/.../entity/ErpHrDepartmentBizModel.java:53-56` — `defaultPrepareDelete` 覆盖，`:55-56` 显式注释：「P1-CK-hr-001：跳过 super.defaultPrepareDelete（checkChildrenNotExistsWhenDelete 走 tree 模型 children 加载，部门 parentId 自关联未声明 tree 模型时该路径无效；本 guard 自行校验）」，随后自实现子部门/在职员工两道领域守卫。
- `module-hr/.../entity/ErpHrPositionBizModel.java:41-42` — 同型：「P1-CK-hr-001：跳过 super.defaultPrepareDelete（同 Department 模型理由）」。

**裁定**：豁免 2。

**裁定理由**：调用 super 在该模型形态下会触发无效路径（tree 加载对非 tree 自关联无效），跳过是有意且有注释记录的缺陷修复（P1-CK-hr-001），守卫等价自实现。

**checker 处置建议（WI2）**：识别覆盖体内「跳过 super」显式注释标记 → PASS；或对 `defaultPrepareDelete` 的 tree 无效场景建立白名单。

### 9. STRUCT-19 ×6（check-biz-structure `dto-no-success-flag`）

**抽样证据（实读 2 文件覆盖 5/6 处）**：

- `module-b2b/erp-b2b-service/.../spi/transport/model/TransportResult.java:12-17` — `success/errorCode/errorMessage` 字段，`:28-34` `failure(errorCode, errorMessage)` 工厂：**EDI 传输 SPI 的结果 DTO**（出站 send 返回，实现 `Serializable`，由 provider 适配层消费）。
- `module-contract/erp-ct-service/.../spi/model/OcrRecognizeResponse.java:9-13` — `success/text/errorMsg`，javadoc 明示「`success=false` 携带失败原因（由 BizModel 落 FAILED 状态 + remark 记录，人工可重新提交）」：OCR 引擎 SPI 输出。
- `module-contract/.../spi/model/SignatureStatusQueryResponse.java:25`（清单命中，同包 `spi/model`）。

**裁定**：豁免 6。

**裁定理由**：规则意图是「平台 API/GraphQL 响应 DTO 不得内嵌 success/errorCode 表达失败（异常走 NopException/ErrorCode 通道）」；上述 DTO 是**外部契约形状**——EDI 传输协议、OCR 引擎、电子签平台的返回语义必须按外部协议原样建模，平台异常通道无法横穿外部 SPI 边界；失败最终仍由 BizModel 转换为 NopException/状态落库。

**checker 处置建议（WI2）**：路径白名单 `**/spi/**/model/**`（或「字段所在类实现 Serializable 且位于 spi 包」判据）；其余面保留 FAIL。

### 9b. PARAM-01 id→值映射豁免 ×2（check-biz-param-contract `biz-param-no-raw-map`，WI3 审计补登记）

- 命中：`ErpCrmProductConfiguratorBizModel.generateQuote(selectedFeatures Map<String,String>)`、`ErpHrGapAnalysisBizModel.refreshGapAnalysisWithLevels(aggregatedLevels Map<String,Integer>)`。
- 事实：二者为 id→值真映射语义（featureId→optionId 进规则引擎求值；competencyId→level），DTO 化是反模式（biz-param-contract-refactor-plan Current Baseline「裁定修订」节已裁定，深度分析报告 §4 采纳）。
- 裁定：豁免（map-semantics）。checker 对应 FAIL 维持，待 WI2 之外的能力（登记表驱动豁免或 checker 读取本登记）消解；本节即人工归因记录。

### 10. ORM-01 ×43（check-orm-model-rules `money-decimal`）

**抽样证据（实读 1 模型多列 + 全量词干分布 43）**：

- `module-assets/model/app-erp-assets.orm.xml:446,521` — `<column name="exchangeRate" ... stdSqlType="DECIMAL" precision="20" scale="8" .../>`：DECIMAL 正确但**缺 domain 标注**；同文件 `:621` 同名列**已带** `domain="exchangeRate"`——同名词干标注不一致，证实规则命中的是真实的 domain 标注缺口（非误报）。
- 全量词干分布：`exchangeRate`×11、`conversionRate`×3、`rate`×3、`originalCostAmount`×2、`accumulatedDepreciationAmount`×2、`quantity/bookQuantity/actualQuantity/varianceQuantity`×5、`unitPrice/purchasePrice/salePrice/wholesalePrice/retailPrice`×5、`vatAmount/dutyAmount`×2、`vatRate/drawbackRate/companyRate/employeeRate/onTimeRate/qualityPassRate/completionRate/dropOffRate/amountExpression`×9。

**裁定**：豁免 9（`onTimeRate/qualityPassRate/completionRate/dropOffRate/companyRate/employeeRate` + `rate`×3 中非财务语义者——率类词干非金额/数量，规则词干过宽的 over 面）+ **须修 34**（exchangeRate/conversionRate/金额列/单价列/数量列缺 DECIMAL domain 标注）。

**裁定理由**：台账已声明 ORM-01 为「rate 类启发式误报面，approx=over」；率类词干（准时率/合格率/完成率等 KPI 比率）不携带货币/数量语义，domain 金额标注对它们无意义。

**checker 处置建议（WI2）**：词干细化——`*Rate` 仅在列名含 `exchange|conversion|tax|vat|duty|discount` 时判罚；精确率类 KPI 词干移出。34 处须修清单以 WI2 细化后重跑为准，归 **WI6** 修复批次（orm.xml 保护区，dual-agent-approval）。

### 11. ORM-02 ×192（check-orm-model-rules `unique-key-constraint`）

**抽样证据（实读 2 处 + 全量核对仅 4 处带 constraint）**：

- `module-aps/model/app-erp-aps.orm.xml:113` — `<unique-key name="UK_APS_OPERATION_ORDER_CODE_ORG" columns="code,orgId"/>` 无显式 constraint 定义。
- `module-master-data/model/app-erp-master-data.orm.xml:249,312,361` — `UK_MD_MATERIAL_CODE` 等 unique-key 亦无 constraint 面（本簇 192 之一部）。

**裁定**：**须修 192**（无豁免）。

**裁定理由**：全仓普遍真实差距（台账：仅 4 处带 constraint），unique-key 无 constraint 意味 DDL 层唯一性未落地，属数据完整性实质缺口，无平台标准/有意设计豁免理由。

**checker 处置建议（WI2）**：维持 FAIL 不变；修复归 **WI5**（orm.xml 保护区，plan 走 dual-agent-approval，随 mvn 增量重生成 + DDL 复核）。

### 12. ORM-06 ×1（check-orm-model-rules `dict-option-code-style`）

**抽样证据（实读 1/1）**：

- `module-hr/model/app-erp-hr.orm.xml:219` — `<dict erp-hr/assessment-type><option code="360" label="360评估" value="360" i18n-en:label='360 Assessment'/>`：option code 为全数字「360」，违 UPPER_SNAKE_CASE。

**裁定**：**待用户裁定**（1 处）。

**两方案**：
- 方案 A：改 `code="SURROUND_360"`（`value` 可保留 `"360"` 或同步改），label 不动——合规但 code 失去直读性，且若已有数据/集成引用 value="360" 需迁移评估。
- 方案 B：checker 对全数字行业术语（360/1099 等）开显式白名单——保留现状，规则让步于领域术语。

**checker 处置建议（WI2）**：裁定前保持 FAIL 不进棘轮；白名单机制走显式登记（dict 级 `<!-- nop-check: allow -->` 式标记更可审计）。

### 13. ORM-07 ×50（check-orm-model-rules `singleton-four-fields`）

**抽样证据（实读 1 模型 + 50 全量清单归类）**：

- `module-aps/model/app-erp-aps.orm.xml:89,97`（ErpApsOperationOrder）— 已有 `orgId` + `businessDate`，**缺 `posted` 与多币种公共字段**：OperationOrder 是排程执行单但**非可过账财务单据**（无过账引擎消费它），四字段中两字段对其语义不成立。
- 50 全量归类：单据型（ErpInvStockMove/ErpInvTransferOrder/ErpB2bEdiDoc/ErpCtContract/ErpLogShipment/ErpSalQuotation…）约 35；计划/台账/非过账型（ErpApsSchedule/ErpMfgMrpPlan/ErpInvStockLedger/ErpHrAttendance/ErpHrTimesheet/ErpFinBudgetControlLog/ErpQaInspection…）约 15。

**裁定**：须修 35（真单据头缺公共字段）+ **待用户裁定 15**（「单据头」口径：aps 计划面、库存台账、HR 考勤/排班等非过账实体是否要求 `posted`/多币种字段）。抽样 3/50，归因分布待 WI2/WI6 重跑精确化。

**裁定理由**：台账与 roadmap 均明示「ORM-07 aps 扩展域『单据头』口径待人工裁定」；`posted` 语义只对进入过账管道的单据成立，对台账/计划类实体强行补字段是无语义的 schema 噪声。

**checker 处置建议（WI2）**：实体登记表驱动的「单据头名单」（或排除名单）作为判据输入；35 处须修归 **WI6**。

### 14. ORM-08 ×1（check-orm-model-rules `idempotency-key-index-naming`）

**抽样证据（实读 1/1）**：

- `module-master-data/model/app-erp-master-data.orm.xml:1258` — `<unique-key name="uk_config_org" columns="configKey,orgId"/>`：小写下划线命名，违 `UK_` 大写惯例（全仓其余 unique-key 均 `UK_*`，grep 证实仅此一处小写）。

**裁定**：**须修 1**（trivial：改 `UK_MD_CONFIG_KEY_ORG` 一类大写名，随 WI5 批次顺带）。

**checker 处置建议（WI2）**：不变。

### 15. TEST-GRAPHQL-ENGINE ×38（check-test-e2e-rules `test-graphql-engine`）

**抽样证据（实读 1 处 + 台账全量确认）**：

- `module-assets/erp-ast-service/src/test/java/.../TestErpAstDashboard.java:52-57` — `@Inject ErpAstDashboardBizModel dashboardBiz`：测试**直注 BizModel 实现类调用**，未经 `IGraphQLEngine`/`executeRpc` 穿透 GraphQL 通道（同文件 `@NopTestConfig(localDb=true, initDatabaseSchema=TRUE)` 装备齐全，改造无基建障碍）。
- 台账首跑节已对 38 文件全量确认为真直调（dashboard/report/masking/barcode 等面）。

**裁定**：**须修 38**（无豁免）。

**裁定理由**：规则意图是测试须走与生产一致的 GraphQL 通道（覆盖 meta/校验/action-auth 面）；直调绕过该面属真实违规，非测试基建形态。

**checker 处置建议（WI2）**：不变；修复归 **WI7**（按域分批：dashboard/report/masking/barcode）。

### 16. TEST-AUTOTEST-CONFIG 残留 ×1（check-test-e2e-rules `test-nop-test-config`）

**抽样证据（实读 1/1）**：

- `module-finance/erp-fin-service/src/test/java/.../entity/PeriodCloseTestSupport.java:29-31` — `public abstract class PeriodCloseTestSupport extends JunitAutoTestCase`，javadoc 明示「期末结账测试共享基类（注入 + seed/断言 helper）。**子类提供 `@NopTestConfig` 与测试方法**」：抽象基类自身不承载装备注解属测试基建分层，非缺配。

**裁定**：豁免 1。

**checker 处置建议（WI2）**：判据排除 `abstract` 修饰的 JunitAutoTestCase 子类（首跑另 2 处 TestErpDrpForecastSource/TestErpMfgForecastSource 已由 remediation 修复，残留仅此抽象基类）。

### 17. TEST-VAR ×48（check-test-e2e-rules `test-var-passthrough`）

**抽样证据（实读 1/48）**：

- `app-erp-all/src/test/java/io/nop/app/all/it/TestErpC01P2pGoldenPath.java:132,166,213` — 多步黄金链内 `String receiveCode = String.valueOf(((Map<?, ?>) rcvSave.getData()).get("code"))` 等手动提取 ≥2 处：前置步骤结果手动取值喂后续步骤，未走 `_cases` 录制 + `@var:` 传递。
- checker 头注释自认 approx=over（「合法的返回值断言也会命中形态」），但 48 个命中文件均为多步集成链（C01-C0x 黄金链、各域 flow 测试），形态与规则意图吻合。

**裁定**：**须修 48**（归 WI7 `@var:` 化）；另列**待用户裁定子条目**：`_cases` 录制与 Java 黄金链**并存语义**——方案 A：黄金链保留 Java 驱动、`@var:` 仅要求替代手动提取（改造小）；方案 B：多步链全部下沉 `_cases` 录制（口径统一但改造大、录制资产维护成本高）。方案拍板前 WI7 按 A 执行。

**checker 处置建议（WI2）**：维持判据，但把 `String.valueOf(((Map...).get(...))` 单步断言形态（≤1 处已 PASS）边界写进 reason，减少 over 复核噪声。

### 18. E2E-SELECTOR ×62（check-test-e2e-rules `e2e-selector-discipline`）

**抽样证据（实读 4 文件）**：

- `tests/e2e/business-actions/voucher-back-link.action.spec.ts:110-157` — `.cxd-Crud`、`.cxd-Drawer, .cxd-Modal`、`.cxd-Table tbody tr` 等框架选择器散布业务断言中（真实违规，选择器应下沉 adapter 层）。
- `tests/e2e/crud/inventory.write.spec.ts:188-202` — `.cxd-InputTable/.cxd-Tabs` 断言，`:188` 已有 `test.skip(getEngineType() === 'flux', 'AMIS-specific DOM assertion not applicable under flux engine')` 引擎门控——违规但有引擎意识。
- `tests/e2e/visual/status-tag.visual.spec.ts:61-134` — `table.nop-table/.nop-text` 应用层选择器密集视觉断言：视觉回归 spec 的断言对象本身就是 DOM 形态，规则适用性存疑（灰区）。
- `tests/e2e/dbg-picker-v3-sampling.spec.ts:29-44` — `[data-slot=...]`/`[data-testid=...]`：文件名 `dbg-*` 即调试取样 spec（灰区）。

**裁定**：须修 50（业务/CRUD/action spec 的框架选择器，归 **WI8** 下沉 adapter）+ **待用户裁定 12**（`diag-*`×4、`dbg-*`×1、`visual/_exploration/`×3、`visual/*.visual` 快照面×4——调试/探索/视觉回归 spec 的框架选择器容忍度）。抽样 4/62。

**checker 处置建议（WI2）**：业务面维持 FAIL；diag*/dbg*/_exploration/visual 快照面在用户裁定容忍度前降 warn。

### 19. E2E-GRAPHQL-ASSERT ×13（check-test-e2e-rules `e2e-no-graphql-assert`）

**抽样证据（实读 1 + 全量清单归类）**：

- `tests/e2e/diag-all-errors.spec.ts:27-39` — `page.on('response')` 拦截 `/graphql` 收集错误仅 `console.log` 输出：**诊断 spec**（捕获 CRUD 页错误供人工排查），非业务断言。
- checker 判据：同文件出现 graphql URL 字面量 + 拦截/等待 API → FAIL；`page.request.post('/graphql')` 纯数据取值（runbook 认可范式）不判 FAIL。13 文件中 diag×4、examples 模板×1、业务/flux 面×8。

**裁定**：豁免 1（`tests/e2e/examples/crud-smoke.example.spec.ts` 模板示范）+ **待用户裁定 4**（diag-all-errors/diag-deep/diag-deep2/diag-smoke 调试 spec 容忍度：方案 A 保留（移出 checker 判定集或豁免名单）；方案 B 删除或降级为本地脚本不入 test 集）+ **须修 8**（业务/flux spec 改 `/r/` 断言或去拦截，归 WI8）。

**checker 处置建议（WI2）**：`examples/` 与 `diag*` 路径白名单（后者待裁定）；业务面不变。

### 20. E2E-CLEANUP ×14（check-test-e2e-rules `e2e-cleanup-artifacts`）

**抽样证据（实读 3/14）**：

- `tests/e2e/business-actions/transfer-confirm.action.spec.ts:37-38,52` — 两个 test 均 `await cleanupTransfer(page, id)` 清理（注释「cleanup（CONFIRMED 同法人确认无下游产物，删行+删头）」）：**清理存在但经共享 helper**，checker 判据要求清理形态（`__delete` 等）出现在**同文件** → 伪报。
- `tests/e2e/flux/orchestration/o2c-chain.flux-spec.ts:9,99` — `import { cleanupO2c }` + `await cleanupO2c(page, r)`：同型 helper 清理伪报。
- checker 头注释自认 approx=under：「清理形态不在同文件（如共享 fixture teardown）会伪报 FAIL，命中须复核」。

**裁定**：豁免 14（抽样 3/14 全部证实为共享 helper teardown 伪报；其余 11 文件为同构 orchestration/mobile/visual 面）。另列**待用户裁定子条目**：共享 teardown 口径——方案 A：要求 helper 层强制 teardown（fixture 注册，不依赖 test 体内显式调用）；方案 B：维持显式调用但 checker 识别 helper 导入即 PASS。建议 B（改动小、A 更防漏）。

**checker 处置建议（WI2）**：识别文件 import 的 `cleanup*`/`runP2pChain`-类 helper 符号 → PASS；或改判据扫描 `_helper.ts` 导出符号。

### 21. LOG-01 ×1（check-repo-process-rules `log-file-placement`）

**抽样证据（实读 2/2 + 磁盘核对）**：

- 首跑另一 FAIL「docs/ 有 19 个进行中变更，但当日日志（12-29.md）不存在」——磁盘核对 `docs/logs/2026/12-29.md` **现已存在**（后续会话已补），该半边已自愈，不登记。
- 残留：`docs/logs/2026/2026-12-22.md` — 路径违 `docs/logs/{year}/{month}-{day}.md` 约定（年内重复了年份段，应为 `docs/logs/2026/12-22.md`；同目录 12-23.md…12-29.md 均合规，仅此一文件违式）。

**裁定**：**须修 1**（trivial：改名 `12-22.md` 并修正引用）。

**checker 处置建议（WI2）**：不变。

### 22. GEN-01 regen 面（check-repo-process-rules `gen-files-no-handedit`，口径条目）

**机制说明（口径条目，不逐条登记 135 处）**：

首跑 135 处集中于 19 域 `module-*/deploy/sql/{mysql,oracle,postgresql}/_create_*.sql`（及 ORM 重生成同批产物）。该 diff 面由 `mvn clean install -DskipTests` 增量重生成产出，**diff 本身无法区分手改与 regen**——checker 的 git-diff 面判据在此形态下不可判定（这正是「生成文件禁手改」规则无法从 diff 反推违规方向的结构性限制）。

**裁定**：豁免（口径）：**regen 批次人工确认后归零**——即 regen 触发的生成文件 diff 经人工确认「确由模型重生成、无手改混入」后整批登记归零；任何在确认批次之外出现的生成文件 diff 保持 FAIL。后续若再跑 regen，须在当日日志记录 regen 批次事实供归零对账。

**checker 处置建议（WI2/WI18）**：引入「regen 批次登记」输入（如当日日志中的 regen 标记行或 `_tmp` regen manifest），checker 对已登记批次的 diff 面改判 PASS；未登记面维持 FAIL 进棘轮。

---

## 与 kms 台账 / roadmap 的链接

- 台账（首跑数字与工具清单权威）：`../../nop-app-kms/docs/analysis/2026-12-29-erp-rule-checker-gap-ledger.md`
- 路线图（WI1-WI19 依赖与修复批次归属）：`../../nop-app-kms/docs/roadmaps/erp-compliance-and-spec-reasoning-roadmap.md`
- 修复批次映射：ORM-02/08→WI5 · ORM-07/01→WI6 · TEST-GRAPHQL/TEST-VAR→WI7 · E2E 三簇→WI8 · 全部 checker 处置→WI2 · CI 棘轮豁免外 FAIL→WI18
- 先例登记：`processor-per-mutation-exemption-registry.md` · `posting-exemptions.md`
