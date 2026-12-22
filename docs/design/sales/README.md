# 销售域（sales）

## 目的

说明销售域的业务语义、单据生命周期、状态机与跨域协作。销售域管理向客户销售物料的完整业务闭环，是"应收（AR）侧"业务单据的来源。结构上与采购域镜像对称。

## 边界

- 本域负责：销售订单、销售出库、销售发票、收款、销售退货。
- 本域不负责：物料/客户主数据（master-data 域）；出库写库存（inventory 域，本域调用）；应收凭证生成（finance 域，本域单据触发）。
- 持久化字段、字典、状态码以 `module-sales/model/app-erp-sales.orm.xml` 为准。
- 跨域协作规则见 `../domain-design-guidelines.md`，全局流程见 `../flow-overview.md`。
- API 命名约定（审批动作集/状态迁移动词/参数命名）见 `../domain-design-guidelines.md §16A`。

## 工程与模型

| 项 | 值 |
|----|----|
| Maven 工程 | `app-erp-sales` |
| appName | `erp-sal` (两级) |
| 权威模型 | `module-sales/model/app-erp-sales.orm.xml` |
| 实体包 | `app.erp.sal.dao.entity` |
| 表前缀 | `erp_sal_` |
| 类名前缀 | `ErpSal*` |
| 字典命名空间 | `erp-sal/*` |

## 核心业务对象

| 对象 | 业务含义 | 头/行 |
|------|----------|-------|
| 销售订单（SalesOrder） | 与客户确认的销售意向 | 头/行 |
| 销售出库单（SalesDelivery） | 实际发货单据，触发库存出库 | 头/行 |
| 销售发票（SalesInvoice） | 向客户开出的发票，应收凭证来源 | 头/行 |
| 收款单（Receipt） | 从客户收款 | 头/核销明细行 |
| 销售退货单（SalesReturn） | 客户退货，触发库存入库 | 头/行 |

### 单据关系

```
销售订单 → [部分/全部] → 销售出库 → 销售发票 → 收款 → 闭环
```

- 销售订单可多次出库（部分发货）。
- 出库后产生应收，开票时确认收入。
- 发票与收款分离：可先发货后开票，也可先开票后收款。

## 状态机

销售单据采用三轴状态分离（业务/审核/收款），与采购域镜像对称，按 `docs/skills/state-machine-business-review-prompt.md` 的 10 个审查维度设计。详细规则见 [`state-machine.md`](state-machine.md)。

## 跨域协作

| 协作场景 | 对端域 | 协作方式 |
|----------|--------|----------|
| 销售出库扣减库存 | inventory | 出库单审核 → `IErpInvStockMoveBiz` 生成出库移动单，含可用量校验 |
| 销售退货入库 | inventory | 退货单审核 → 生成入库移动单 |
| 销售发票触发应收凭证 | finance | 发票审核 → 财务域生成应收凭证（AR_INVOICE） |
| 收款触发收款凭证 | finance | 收款单审核 → 财务域生成收款凭证（RECEIPT） |
| 报价单由 CRM 转化创建 | crm | CRM Lead CONVERTED → `IErpSalQuotationBiz` 创建报价单（弱指针反查，核心零污染） |
| 合同开票计划生成发票 | contract | 合同 `InvoicePlan` 到期 → 触发创建 AR 发票草稿 |
| 订单行引用合同行量折扣 | contract | 订单行 `ctContractLineId` 引用合同行（RC-R1.79，2026-08-20 落地）→ 保存/approve 时经 `ErpSalCtDiscountApplier` 调 `IErpCtVolumeDiscountBiz.resolveDiscount` 按数量匹配折扣率计算折后价（基数 = 合同行单价，无命中回退原价；config `erp-sal.ct-discount-enabled` 默认 true；显式合同行引用优先于促销改写[不叠加]——`persistPricingResult` 跳过 ctContractLineId 非空行；折后价载体 = unitPrice + discountRate/discountAmount/pricingSource=`CT_VOLUME_DISCOUNT`；approve 重算先于信用/可用量校验）。详见 `docs/design/contract/volume-discount.md` §折扣应用实现注记 |
| 物料/客户/仓库引用 | master-data | 单据引用主数据编码 + `IErpMd*Biz` |

## 关键业务规则

1. **出库与开票可分离**：可先发货后开票（按出库金额暂估应收），也可开票时指定出库。
2. **部分发货**：一张销售订单可多次出库，订单未交量 = 订单数量 − 累计出库数量。
3. **收款核销**：收款与发票多对多，头级收款进度状态聚合行级核销结果。
4. **价税分离**：行级金额、税额、税率独立列。
5. **多币种**：单据引用币种，金额按业务日期汇率转换本位币。
6. **可用量校验**：出库前校验库存可用量（由库存域提供），不足时拒绝。
7. **赠品与折扣**：赠品行金额为 0 但计入数量；折扣可按行或单头，影响应收金额。UC-SAL-11 定价引擎支持价格清单取价（`IErpMdCustomerPriceResolver` SPI → `ErpSalPriceList` 客户组/物料/阶梯匹配）和促销规则（`ErpSalPricingRuleEngine` 4 种 ruleType：PERCENT_DISCOUNT/AMOUNT_OFF/GIFT/PRICE_OVERRIDE，支持 stackable 叠加和优先级排他），经 `ErpSalOrderBizModel.applyPricingRules` 在订单保存时应用并回写行级 `discountRate`/`discountAmount`/`pricingSource`。
8. **退货退款**：退货生成的反向凭证（红字）由财务域处理，退款冲销原收款。

### 信用额度控制

销售订单审核（SUBMITTED→APPROVED）时由 `CreditLimitChecker` 检查客户信用额度，按可配策略处理：

| 级别 | 策略 | 行为 |
|------|------|------|
| SOFT_WARNING（默认） | 软警告 | 超额度时记录告警并放行审核 |
| HARD_BLOCK | 硬拦截 | 超额度时抛 `ERR_CREDIT_LIMIT_EXCEEDED` 拒绝审核 |
| SPECIAL_APPROVAL | 特别审批 | 超额度时校验当前用户是否持有专项权限 `erp-sal:creditOverLimitApprove`（命令式 `IActionAuthChecker.isPermitted`），持有则放行，否则抛 `ERR_CREDIT_SPECIAL_APPROVAL_REQUIRED`。多级 `.xwf` 审批链归 Deferred |

**额度计算口径**：`available = 客户信用额度 − outstanding`，其中
`outstanding = Σ(totalAmountWithTax × exchangeRate) of ErpSalOrder where customerId=该客户 AND approveStatus=APPROVED AND deliveryStatus≠DELIVERED AND docStatus≠CANCELLED`
**＋ Σ openAmountFunctional of ErpFinArApItem where partnerId=该客户 AND direction=RECEIVABLE AND status∈{OPEN,PARTIAL}**（AR 未核销余额本位币，经 `IErpFinArApItemBiz.findOpenItemsByPartner` 跨域只读查询）。
本单含税亦按其 `exchangeRate` 折算为本位币（functional currency）后比较——**支持多币种订单与外币 AR**（外币订单/AR 经汇率换算到本位币后纳入 outstanding，与 `creditLimit` 同口径比较）。

配置项：

- `erp-sal.credit-check-level`（默认 SOFT_WARNING）——信用控制级别。
- `erp-sal.credit-check-include-ar`（默认 true）——是否纳入 AR 未核销余额；关闭时回退纯订单口径。
- `erp-sal.credit-check-ar-fallback`（默认 true）——AR 项 `openAmountFunctional` 缺失时是否回退 `openAmountSource × exchangeRate` 近似折算。
- `erp-sal.credit-check-on-delivery`（默认 false）——出库审核是否启用信用冻结检查（向后兼容；启用后出库审核时检查客户当前是否已超额）。
- `erp-sal.credit-check-on-invoice`（默认 false）——发票审核是否启用信用冻结检查（向后兼容；启用后发票审核时检查客户当前是否已超额）。

**Non-Goals（已登记，触发后纳入）**：

- **多级 `.xwf` 信用审批工作流链**（信用分析师→财务经理多步链）：本期 SPECIAL_APPROVAL 经 DIRECT 模式 + 权限门控实现"超额度需更高权限"核心语义；多步工作流定义（`useWorkflow="true"` + `wf:wfName` + 结束 listener）归 Deferred。
  - 触发条件：多级审批链业务需求落地时（承接 `docs/plans/2026-07-04-2050-1-use-approval-migration.md` Deferred 范式）。
- **信用冻结（credit hold）实时拦截开票/出库**：出库审核（`ErpSalDeliveryProcessor`）与发票审核（`ErpSalInvoiceProcessor`）在 `validateBusinessRulesForApprove` 中按 `erp-sal.credit-check-on-delivery`/`erp-sal.credit-check-on-invoice`（均默认 false，向后兼容）门控调用 `CreditLimitChecker.checkCreditHold`，检查客户当前是否已超额（`available < 0`，point-in-time，本单不叠加 outstanding），复用三级策略（HARD_BLOCK 抛 `ERR_CREDIT_HOLD_DELIVERY`/`ERR_CREDIT_HOLD_INVOICE`）。正式信用占用预留/释放生命周期（订单审核冻结额度→出库释放→开票转 AR 占用）仍归 Deferred。
  - 触发条件（残留预留机制）：需精确额度预留会计的高信用管控场景落地时。
- **客户风险评分体系联动信用额度动态调整**：依赖 CRM 客户信用评分。
  - 触发条件：CRM 客户风险评分体系落地时。
- **跨账套（multi AcctSchema）AR 余额聚合**：本期单账套；多 `acctSchemaId` 维度 AR 聚合归多账套架构 successor。
  - 触发条件：多账套上线时。

## 与采购域的对称性

销售域的单据结构与状态机与采购域镜像对称，便于理解与维护：

| 采购域 | 销售域 | 对称关系 |
|--------|--------|----------|
| 供应商 | 客户 | 往来单位方向相反 |
| 采购订单 | 销售订单 | 意向单据 |
| 采购入库（写库存增加） | 销售出库（扣库存减少） | 库存方向相反 |
| 采购发票（应付） | 销售发票（应收） | 应收应付方向相反 |
| 付款单 | 收款单 | 资金方向相反 |
| 采购退货（出库） | 销售退货（入库） | 库存方向相反 |
| 付款状态（paidStatus） | 收款状态（receivedStatus） | 收付款进度 |

差异点：
- 销售域增加**可用量校验**（出库前校验库存是否充足），采购入库无此约束。
- 销售域支持**赠品与折扣**行，采购域通常无赠品（但可有采购折扣）。
- 销售域涉及**收入确认**（开票即确认收入），采购域涉及**费用确认**。

## 日期范围有效性校验（C3 交叉引用）

sales 定价 3 实体（`ErpSalPriceList` / `ErpSalPriceListLine` / `ErpSalPricingRule`）已接入 C3 日期范围有效性模式（详见 `../date-ranged-validity-pattern.md` §7 sales 接入记录 + §10 follow-up 清单）。**重要声明：本接入仅增加保存时日期范围校验（防歧义），不改变定价引擎运行时取价逻辑——`ErpSalCustomerPriceResolver` 取价链不变。**

| 实体 | 策略 | 维度键 | 校验时机 | 行为 |
|------|------|--------|----------|------|
| `ErpSalPriceList` | PRIORITY | `customerGroupCode + partnerId` | `defaultPrepareSave/Update` | 不拒绝重叠（PRIORITY 允许重叠）；多份同优先级清单时 LOG.warn 提示取价歧义（不阻断） |
| `ErpSalPriceListLine` | MUTEX | `priceListId + materialId` | 同上 | 同维度区间重叠抛 `ERR_SAL_PRICE_LIST_LINE_OVERLAP` 拒绝保存 |
| `ErpSalPricingRule` | STACKABLE（混合） | `ruleType + targetType + materialId + materialCategoryId + customerGroupCode + partnerId` | 同上 | 双非 stackable 重叠抛 `ERR_SAL_PRICING_RULE_OVERLAP` 拒绝；任一方 `stackable=true` 允许重叠 |

**TIMESTAMP 变体**：`ErpSalPricingRule.validFrom/validTo` 为 `java.sql.Timestamp`，BizModel 内构造 `PricingRuleDateRange implements IDateRange` 适配器（截断到 `LocalDate`）后调 `enforceStackableAware`，详见 `../date-ranged-validity-pattern.md` §7 「TIMESTAMP 变体适配」段。

## 本域文档

| 文档 | 职责 |
|------|------|
| `README.md`（本文件） | 域概览、单据关系、跨域协作、与采购域对称性 |
| `state-machine.md` | 三轴状态机详解（业务/审核/收款） |
| `returns.md` | 销售退货详细流程、红字发票处理、退款机制、质检联动 |

## 实现落位提示

| 设计含义 | 默认实现落位 |
|----------|--------------|
| 未交量计算、价税合计、赠品/折扣处理 | Entity（稳定领域事实、只读 helper） |
| 单据 CRUD、审核/驳回/作废、可用量校验 | BizModel（事务入口） |
| 出库写库存的多步骤编排 | Processor |
| 收款核销逻辑 | BizModel 或独立 Processor |
| 应收凭证触发 | 财务域监听（不在本域） |
