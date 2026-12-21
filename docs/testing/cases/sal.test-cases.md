# 销售域(sal)复杂业务用例文档

> 外部视角、人读、可复测的复杂业务用例。每个条目引用一个已登记的 TC 身份,语法见 `docs/design/test-case-authoring-guide.md`。
> 选例:既有 SAL TC 中按五元判据 ≥3 分者。**实测缺口**:SAL 登记表 9 条中只有 4 条达标(0001/0002/0008/0009);其余为 2 条 CRUD、2 条 dashboard、1 条 enforcement 负向(2 分)。按 Decision 3 不降低标准凑数,缺口待 WI13 回溯更多 spec 后补足。全部条目录屏待 WI11、issue 待 WI14、评审状态 pending。

## TC-SAL-0001 销售退货审批与反向过账

| 字段 | 内容 |
|---|---|
| 角色 | 销售员（制单）、审核人（审批） |
| 前置数据 | O2C 链路已审批出库单与库存;客户 ACTIVE;期间 OPEN;退货原因必填 |
| 入口 | 销售退货单页 / ErpSalReturn 的 submitForApproval、approve、reject、cancel |
| 复测频率 | on-change（退货审批/过账链变更时） |
| 自动化指针 | tests/e2e/flux/business-actions/sal-return.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 跑 O2C 链产已审批出库单与库存。
2. 建退货单(引用 deliveryLine,数量不超过 10)并提交。
3. 审核通过。
4. 另建一单:提交后 reject;再建一单 cancel。

### 可观察期望

- `approveStatus`:UNSUBMITTED → SUBMITTED → APPROVED;`posted == true`。
- approve 触发反向入库 INCOMING 移动单、SALES_RETURN 凭证与负 AR 辅助账。
- reject → REJECTED;非终态 cancel → CANCELLED。
- submit 前置(行非空、客户 ACTIVE)与 approve 前置(出库已审批、数量、原因)不满足时被拒绝。

### 清理

- 逐域逻辑删除退货下游(凭证、AR-AP、库存移动/流水),再 `cleanupO2c`。

## TC-SAL-0002 退货换货出库单生成

| 字段 | 内容 |
|---|---|
| 角色 | 销售员、审核人、仓库管理员 |
| 前置数据 | O2C 链库存;退货单 returnType=EXCHANGE;换货行与退货行同价(5×10=50) |
| 入口 | 退货单页 / generateExchangeDelivery + 换货出库单审核 |
| 复测频率 | on-change（换货生成/关联逻辑变更时） |
| 自动化指针 | tests/e2e/flux/business-actions/sal-return-exchange.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. O2C 链后建 EXCHANGE 退货单并提交/审核。
2. 调 `generateExchangeDelivery`。
3. 换货出库单提交/审核。

### 可观察期望

- 退货审核恢复库存(INCOMING)并生成 SALES_RETURN 凭证。
- 换货出库单为 DRAFT,双向关联 `exchangeDeliveryId ↔ exchangeReturnId`。
- 换货出库审核扣库存(OUTGOING)并过账;同价时无补差价发票产物。

### 清理

- 删换货移动产物与凭证,再 `cleanupO2c`。

## TC-SAL-0008 O2C 核心链路(订单→出库→发票)

| 字段 | 内容 |
|---|---|
| 角色 | 销售员（制单）、审核人（审批） |
| 前置数据 | 客户授信充足;WH-RAW/MAT-1 备货 20;期间 OPEN |
| 入口 | 销售订单页 / GraphQL SO __save→submitForApproval→approve→Delivery→Invoice |
| 复测频率 | quarterly（核心链路回归） |
| 自动化指针 | tests/e2e/flux/orchestration/o2c-chain.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 以 INCOMING 移动单备货 20。
2. 建销售订单并提交/审核(信用控制)。
3. 建出库单(orderId)并提交/审核。
4. 建发票(deliveryLineId)并提交/审核。

### 可观察期望

- 三单据 approveStatus 均为 UNSUBMITTED → SUBMITTED → APPROVED。
- 出库审核生成 `ErpInvStockMove(relatedBillCode == delivery.code)` 且 DONE,出库 10。
- 发票审核后 `posted == true`、voucher_bill_r 回链、AR 辅助账(`openAmountSource == 113`)。
- 销售订单 deliveryStatus 回写。

### 清理

- 全部产物(含备货移动)逐域逻辑删除。

## TC-SAL-0009 O2C 财务侧红字冲销

| 字段 | 内容 |
|---|---|
| 角色 | 财务过账员 |
| 前置数据 | O2C 正向链产 posted AR_INVOICE 凭证 |
| 入口 | GraphQL `ErpFinVoucher__reverse(billHeadCode, businessType="AR_INVOICE")` |
| 复测频率 | on-change（红冲/回退监听者变更时） |
| 自动化指针 | tests/e2e/flux/orchestration/o2c-reverse.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 跑 `runO2cReverse` 产正向 AR_INVOICE 凭证。
2. 调 `ErpFinVoucher__reverse`。
3. 查原凭证、红字凭证与销售发票。

### 可观察期望

- 原凭证为 NORMAL 且 `isReversed == true`。
- 红字凭证为 REVERSAL、`isReversed == true`、`reversalOfVoucherId` 指向原凭证。
- `ErpSalInvoice.posted == false` 且 approveStatus 由 APPROVED 回退 REJECTED(监听者回滚)。

### 清理

- `cleanupO2cReverse`。

## 未入选 TC 理由摘要

| TC | 自动化指针 | 分数 | 理由 |
|---|---|---|---|
| TC-SAL-0003 | tests/e2e/flux/crud/sales.smoke.flux-spec.ts | 1 | CRUD smoke;按规则不入选 |
| TC-SAL-0004 | tests/e2e/flux/crud/sales.list-value.flux-spec.ts | 1 | list-value;按规则不入选 |
| TC-SAL-0005 | tests/e2e/flux/dashboards/sales.smoke.flux-spec.ts | 0 | dashboard smoke;按规则不入选 |
| TC-SAL-0006 | tests/e2e/flux/dashboards/sales.value.flux-spec.ts | 1 | dashboard 数值;只读聚合,按规则不入选 |
| TC-SAL-0007 | tests/e2e/flux/negative/e1-2-sales.smoke.flux-spec.ts | 2 | 审批/状态机 + 负路径 2 分;无资金或库存变动、无跨域产物、前置仅为角色与种子 |
