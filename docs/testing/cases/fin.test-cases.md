# 财务域(fin)复杂业务用例文档

> 外部视角、人读、可复测的复杂业务用例。每个条目引用一个已登记的 TC 身份,语法见 `docs/design/test-case-authoring-guide.md`。
> 选例:既有 FIN TC 中按五元判据(资金或库存变动、审批或状态机、跨域副作用、负路径或回滚、数据前置复杂)≥3 分者。全部条目录屏待 WI11、issue 待 WI14、评审状态为 pending(AI 撰写,未经人工复测签名)。

## TC-FIN-0001 手工凭证过账(到岸成本)

| 字段 | 内容 |
|---|---|
| 角色 | 财务过账员 |
| 前置数据 | 2026-07 期间 OPEN(id=1);科目 1401/2202 在种子科目表;物料/仓库/供应商主数据;LANDED_COST 的 ALLOCATIONS 与 COST_ELEMENTS 输入 |
| 入口 | GraphQL `ErpFinVoucher__post(event: PostingEventInput)`(浏览器层 /graphql) |
| 复测频率 | on-change（过账工厂、到岸成本 Provider 或科目解析变更时） |
| 自动化指针 | tests/e2e/flux/business-actions/finance-voucher-post.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 以有 post 权限的财务用户登录,确认 2026-07 期间 OPEN。
2. 构造 LANDED_COST PostingEvent:ALLOCATIONS 含物料/仓库/分摊金额,COST_ELEMENTS 含费用要素/金额/供应商。
3. 调用 `ErpFinVoucher__post`,记录返回的凭证 id 与凭证 code。
4. 以同一事件再次调用 post(幂等复测)。

### 可观察期望

- 凭证 `docStatus == POSTED`,且 `totalDebit == totalCredit`。
- 凭证行含 Dr 1401 存货、Cr 2202 应付账款,金额等于输入分摊合计。
- `ErpFinVoucherBillR` 回链 `billHeadCode == 来源单号`、`businessType == LANDED_COST`。
- 第二次调用返回同一凭证 id,凭证总数不增加。

### 清理

- 按 billCode 删除凭证行、凭证与回链(`cleanupVoucherByBillCode`)。post 不写 gl_balance,无需余额还原。

## TC-FIN-0002 AP 文档摄取(上传→解析→分类→草稿发票)

| 字段 | 内容 |
|---|---|
| 角色 | 应付会计 |
| 前置数据 | `erp-fin.ap-doc-pipeline-enabled=true`;数字文本抽取夹具;种子供应商(规则匹配置信度 1.0);2026-07 期间 OPEN |
| 入口 | 采购发票 AP 文档页 / GraphQL(`business-actions/fin-ap-document`) |
| 复测频率 | on-change（解析引擎、分类规则或人工确认门变更时） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-ap-document.value.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 上传数字文本 AP 文档并触发解析。
2. 查看分类结果(供应商匹配置信度 1.0)与生成的草稿采购发票。
3. 核对三单匹配预填字段,确认仍需人工确认。
4. 上传低置信度文档,重跑同一流程。

### 可观察期望

- 生成 `ErpPurInvoice` 草稿且 `approveStatus == UNSUBMITTED`(人工确认门 AP-1 未被绕过)。
- 解析结果只预填匹配字段,不自动提交/审核。
- 低置信度文档进入 `MANUAL_REVIEW`,不生成可直接过账的草稿。

### 清理

- 在 finally 中删除 AP 文档与草稿发票,保护共享 DB。

## TC-FIN-0003 自动核销三策略(FIFO / BY_AMOUNT / BY_RATIO)

| 字段 | 内容 |
|---|---|
| 角色 | 应收会计 |
| 前置数据 | 自建 partner(`E2E-AUTORECON-PN-` 前缀)+ 同伙伴同方向 OPEN 对(AR_INVOICE + RECEIPT,金额相等);`erp-fin.auto-reconcile=true`;期间 OPEN |
| 入口 | GraphQL `ErpFinReconciliation__runAutoReconciliation(direction, partnerId, strategy)` |
| 复测频率 | on-change（核销引擎或匹配策略变更时） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-auto-recon.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 建 partner 与两张 OPEN 辅助账(应收发票 + 收款)。
2. 分别以 FIFO、BY_AMOUNT、BY_RATIO 调用 `runAutoReconciliation`。
3. 按返回的 reconciliationIds 查核销单及双方辅助账。

### 可观察期望

- 三策略各生成核销单,`docStatus == POSTED`。
- 双方辅助账 `openAmount == 0`、`status == SETTLED`。
- FIFO 按到期日/业务日期升序逐笔核销;BY_AMOUNT 精确金额 1:1;BY_RATIO 按余额比例分摊。
- config 关闭时抛 `ERR_AUTO_RECON_DISABLED`。

### 清理

- 删核销单 + 行 + 辅助账 + partner,使看板/账龄基线不漂移。

## TC-FIN-0004 坏账核销 / 收回 / 期末计提

| 字段 | 内容 |
|---|---|
| 角色 | 财务员（发起）、审核人（审批） |
| 前置数据 | 自建 partner + OPEN RECEIVABLE 辅助账;科目 1231/1122/6701;期间 2026-07 OPEN;坏账审批门控默认开启 |
| 入口 | 坏账管理页 / GraphQL `ErpFinBadDebt` 的 writeOff/submit/approve/recover/runBadDebtProvision |
| 复测频率 | quarterly（每季末计提与核销复测） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-bad-debt.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 对 OPEN 应收项执行 `writeOff(reason)` → `submit` → `approve`。
2. 对已核销项执行 `recover(reason)` → `submit` → `approve`。
3. 以当前期间执行 `runBadDebtProvision(periodId)`。

### 可观察期望

- `ErpFinBadDebt.approvalStatus`:UNSUBMITTED → SUBMITTED → APPROVED。
- `ErpFinArApItem`:OPEN → WRITTEN_OFF(`openAmount == 0`)→ OPEN(`openAmount` 恢复)。
- 核销凭证 Dr 1231 坏账准备 / Cr 1122 应收账款;收回凭证反向;坏账损失不进 P&L。
- 计提结果 `action ∈ {RESERVE, RELEASE, NONE}`,准备不足时为 RESERVE。

### 清理

- 按 `debt.code` 删凭证,再删坏账单、AR-AP 项、partner。

## TC-FIN-0005 反向坏账计提(红冲)

| 字段 | 内容 |
|---|---|
| 角色 | 财务员 |
| 前置数据 | 自建 partner + OPEN 应收项(必要准备 > Allowance 账面);期间 2026-07 OPEN;科目 1231/6701 |
| 入口 | GraphQL `ErpFinBadDebt__reverseBadDebtProvision(periodId)` |
| 复测频率 | quarterly（每季结账前复核计提红冲） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-bad-debt-provision-reverse.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. `runBadDebtProvision` 生成 BDR 凭证并记录 billCode。
2. 调 `reverseBadDebtProvision(periodId)`。
3. 对无 BDR/BDL 凭证的期间再调一次(守卫)。

### 可观察期望

- 原 BDR 凭证 `isReversed == true`,红字凭证行同向取负(Dr 6701 = -X / Cr 1231 = -X)。
- 返回值含 `reversedReserveCount` 与 `reversedReserveAmount`。
- 无凭证期间返回 not-found 类 GraphQL 错误,不产生空凭证。

### 清理

- 按 billCode 完全匹配删 BDR/BDL 凭证,再删 AR item 与 partner。

## TC-FIN-0006 坏账 reverseApprove(核销/收回两路径回退)

| 字段 | 内容 |
|---|---|
| 角色 | 财务员、管理员 |
| 前置数据 | 自建 partner + OPEN RECEIVABLE 辅助账;科目 1231/1122;期间 OPEN;坏账单已 approve |
| 入口 | GraphQL `ErpFinBadDebt__reverseApprove(id)` |
| 复测频率 | on-change（reverseApprove 或红冲链变更时） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-bad-debt-reverse-approve.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 核销链:`writeOff` → `submit` → `approve` → `reverseApprove`。
2. 收回链:`writeOff` → `approve` → `recover` → `submit` → `approve` → `reverseApprove`。
3. 查坏账单、辅助账与凭证。

### 可观察期望

- `approvalStatus`:APPROVED → REJECTED。
- 原凭证 `isReversed == true`,红字凭证行同向取负。
- 辅助账对称回退:核销路径 WRITTEN_OFF → OPEN(`openAmount == 100`);收回路径 OPEN → WRITTEN_OFF(`openAmount == 0`)。

### 清理

- 删 partner、按 `debt.code` 删凭证、坏账单与 AR-AP 项。

## TC-FIN-0007 银行对账(生成→过账→红冲)

| 字段 | 内容 |
|---|---|
| 角色 | 出纳（编制）、财务主管（过账） |
| 前置数据 | 资金账户 BANK/1002、currentBalance=1000;对账单 statementBalance=1100、bookBalance=1000、1 条 UNMATCHED CREDIT 100;科目 2240OTHER;期间 OPEN |
| 入口 | 银行对账页 / GraphQL `ErpFinBankReconciliation__generate/post/reverse` |
| 复测频率 | monthly（月末对账） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-bank-recon.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 建资金账户与对账单(含 1 条未达 CREDIT 行)。
2. `generate(statementId)` 生成调节表。
3. `post(reconciliationId)`。
4. `reverse(reconciliationId)`。

### 可观察期望

- `docStatus`:DRAFT → POSTED → CANCELLED。
- 平衡恒等式:1100 − 1000 = 100 − 0;不平则抛 `ERR_BANK_RECON_NOT_BALANCED`。
- post 生成 BANK_RECON_ADJ 调整凭证:Dr 1002 = 100 / Cr 2240OTHER = 100。
- reverse 生成红字凭证并回退到 CANCELLED。

### 清理

- 删调整凭证行/凭证、调节表、对账单行/对账单、资金账户。

## TC-FIN-0008 GL Mapping 凭证科目路由

| 字段 | 内容 |
|---|---|
| 角色 | 财务主管 |
| 前置数据 | P2P 链路可执行(采购订单→入库→发票);科目 1401/1403/2221/2202;org 维度启用 |
| 入口 | GraphQL `ErpFinGlMappingRule__save/__delete` + P2P 链路 |
| 复测频率 | on-change（GL 映射规则或过账科目解析变更时） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-gl-mapping-routing.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 无规则运行 P2P 链路,记录 AP_INVOICE 凭证行科目(默认 1403/2221/2202)。
2. 保存 AP_INVOICE+PURCHASE→1401 规则,重跑链路。
3. 保存 orgId=1(与链路 org=2 不同)的规则,再跑。
4. 删除规则。

### 可观察期望

- 命中规则后 PURCHASE 行 `subjectCode == 1401`;INPUT_VAT/ACCOUNTS_PAYABLE 行仍为 2221/2202。
- 无规则与非匹配 org 时保持 1403(控制对照)。
- 规则增删后缓存自动失效,无需手工刷新。

### 清理

- 删除映射规则;用 `cleanupP2p` 清链路凭证/回链/库存/AR-AP。

## TC-FIN-0009 应收票据生命周期(7 动作 + 凭证)

| 字段 | 内容 |
|---|---|
| 角色 | 出纳 |
| 前置数据 | partner CUST-001、CNY、科目 1121/1122/1002/6603/2202;票据到期日与贴现率 0.12;银行账户 |
| 入口 | 应收票据页 / GraphQL 动作 receive/discount/endorse/collect/honor/dishonor/writeOff |
| 复测频率 | monthly（票据到期与贴现动作） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-notes-receivable.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 建票据并 `receive`。
2. `discount`(到期日与贴现日确定剩余天数 30)。
3. `endorse`。
4. `collect` → `honor`。
5. `dishonor`。
6. 对已过账票据 `writeOff`。
7. 非法迁移:非 RECEIVED 贴现、非 COLLECTION_PENDING honor。

### 可观察期望

- 状态机按动作迁移;collect/dishonor 为无过账态。
- 凭证:RECEIVED Dr 1121 / Cr 1122;DISCOUNTED Dr 1002=990 / Dr 6603=10 / Cr 1121=1000;ENDORSED Dr 2202 / Cr 1121;COLLECTION Dr 1002 / Cr 1121。
- writeOff 生成 REVERSAL 凭证且 `posted == false`。
- 非法迁移被拒绝。

### 清理

- 删票据、凭证与自建银行账户。

## TC-FIN-0010 多币种票据贴现(6051 汇兑分支)

| 字段 | 内容 |
|---|---|
| 角色 | 出纳 |
| 前置数据 | USD 票据(currencyId=2、exchangeRate=6.6667)与 CNY 对照票据;到期日;银行账户 |
| 入口 | `ErpFinNotesReceivable__discount` |
| 复测频率 | monthly（外币票据贴现） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-notes-receivable-fx-discount.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. USD 票据 `discount` 且省略 exchangeRate(ZERO 兜底)。
2. 另建 USD 票据 `discount(exchangeRate=6.7000)`(外币升值)。
3. CNY 票据 `discount` 对照。

### 可观察期望

- 省略汇率:DISCOUNTED + 3 行凭证(1002 net / 6603 interest / 1121 face),无 6051。
- 显式升值汇率:4 行凭证含 Cr 6051 = 3.3000,复式平衡 669.97 = 669.97。
- CNY:3 行,6051 被抑制。

### 清理

- 按 billCode 删票据与凭证,保护看板基线。

## TC-FIN-0011 多币种票据 honor / endorse / collect

| 字段 | 内容 |
|---|---|
| 角色 | 出纳 |
| 前置数据 | USD 票据(currencyId=2、exchangeRate=6.6667、amountSource=1000 USD、amountFunctional=6666.7)与 CNY 对照;到期日 |
| 入口 | 应收票据页 / endorse、collect、honor、dishonor 动作 |
| 复测频率 | monthly（外币票据到期处理） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-notes-receivable-fx-lifecycle.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. USD 票据 `endorse`。
2. USD 票据 `collect`(无凭证)→ `honor`。
3. USD 票据在 COLLECTION_PENDING 前 `dishonor` + 非法迁移。
4. CNY 票据做同样的 endorse 与 collect→honor 对照。

### 可观察期望

- ENDORSED:Dr 2202 / Cr 1121,金额为 functional CNY 且无 6051。
- COLLECTION_PENDING:`posted == false` 且无凭证;HONORED:Dr 1002 / Cr 1121。
- DISHONORED 无凭证;非 COLLECTION_PENDING dishonor 被拒绝。
- CNY 与 FX 的科目/方向一致,仅金额不同。

### 清理

- 删票据与凭证。

## TC-FIN-0012 期末结账向导(前置检查→结账→终关→反结账)

| 字段 | 内容 |
|---|---|
| 角色 | 财务主管（发起）、总账会计（复核） |
| 前置数据 | 测试专用期间 2026-08(避开 12 月年度结转);acctSchema ACCT-FIN-01;期间 OPEN 且无未过账凭证 |
| 入口 | 期末结账向导页 / GraphQL preCheck/closePeriod/finalizePeriod/reverseClose |
| 复测频率 | quarterly（每季结账前） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-period-close-wizard.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. `preCheck(periodId)` 读取前置检查报告。
2. `closePeriod(periodId)`。
3. `finalizePeriod(periodId)`。
4. `reverseClose(periodId)`。
5. 对 CLOSED_FINAL 期间再调 `closePeriod`(非法迁移)。

### 可观察期望

- 状态:OPEN → CLOSED → CLOSED_FINAL → OPEN。
- `ErpFinAccountingPeriodStatus` 生成 per-module 行(ar/ap/inv/gl/asset)。
- 反结账生成 REVERSAL 结转/汇兑凭证,原凭证被冲销。
- 非法迁移返回 GraphQL error;干净期间 `preCheck.hasIssues == false`。

### 清理

- 按 PERIOD-CLOSE-/FX-REVAL- 前缀删凭证、per-module 状态行、测试期间。

## TC-FIN-0013 核销单生命周期与五条负路径

| 字段 | 内容 |
|---|---|
| 角色 | 应收/应付会计 |
| 前置数据 | 自建 partner + 同伙伴同方向 OPEN 对(AP_INVOICE + PAYMENT,金额相等);期间 OPEN;科目 |
| 入口 | 核销单页 / GraphQL create/post/reverse/checkDualSideConsistency |
| 复测频率 | quarterly（每季核销与对账） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-reconciliation.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. `create(direction, partnerId, businessDate, lines)`。
2. `post`。
3. `reverse`。
4. `checkDualSideConsistency` 查询。
5. 五条负路径:方向不符、伙伴不符、已 SETTLED、超额、业务日期早于发票日期。

### 可观察期望

- `docStatus`:DRAFT → POSTED → REVERSED。
- post 后双方辅助账 `openAmount == 0`、`status == SETTLED`;reverse 后恢复 OPEN。
- 双面对账报告结构非空。
- 五条负路径分别返回 `ERR_RECONCILIATION_DIRECTION_MISMATCH` / `PARTNER_MISMATCH` / `ITEM_NOT_OPEN` / `OVER_AMOUNT` / `DATE_BEFORE_INVOICE`。

### 清理

- 删核销单 + 行 + 辅助账 + partner(按前缀隔离账龄/看板)。

## 未入选 TC 理由摘要

| TC | 自动化指针 | 分数 | 理由 |
|---|---|---|---|
| TC-FIN-0014 | tests/e2e/flux/crud/finance.smoke.flux-spec.ts | 1 | CRUD 页面 smoke;无资金/状态断言,按规则不入选 |
| TC-FIN-0015 | tests/e2e/flux/crud/finance.list-value.flux-spec.ts | 1 | list-value 只验证列表取值;按规则不入选 |
| TC-FIN-0016 | tests/e2e/flux/dashboards/finance.smoke.flux-spec.ts | 0 | dashboard smoke;按规则不入选 |
| TC-FIN-0017 | tests/e2e/flux/dashboards/finance.value.flux-spec.ts | 1 | dashboard 数值;只读聚合,按规则不入选 |
| TC-FIN-0018 | tests/e2e/flux/negative/e1-1-finance.smoke.flux-spec.ts | 2 | 审批/状态机 + 负路径 2 分;无资金或库存变动、无跨域产物、前置仅为角色与种子 |
| TC-FIN-0019 | tests/e2e/flux/reports/fin-period-close.smoke.flux-spec.ts | 0 | 只读报表 smoke;不驱动任何状态 |
| TC-FIN-0020 | tests/e2e/flux/reports/fin-period-close.value.flux-spec.ts | 1 | 只读报表数值;无状态变更 |
| TC-FIN-0021 | tests/e2e/flux/reports/fin-ar-ap-aging.smoke.flux-spec.ts | 0 | 只读账龄报表 smoke |
| TC-FIN-0022 | tests/e2e/flux/reports/fin-ar-ap-aging.value.flux-spec.ts | 1 | 只读账龄报表数值 |
| TC-FIN-0023 | tests/e2e/flux/visual/fin-period-close-wizard.visual.flux-spec.ts | 0 | visual 快照;按规则不入选 |
| TC-FIN-0024 | tests/e2e/flux/visual/gl-mapping-rule.visual.flux-spec.ts | 0 | visual 快照;按规则不入选 |
