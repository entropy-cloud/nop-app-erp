<!-- timeliness: allow reason="规范性机制文档内嵌 gotcha/演进时间线，与机制正文强耦合；历史条目经 WI17 盘点豁免，时间线正文不可迁移（迁移会断开机制上下文）" -->
# 多公司架构

## 目的

定义 nop-app-erp 的多公司（多法人）支持机制，包括组织隔离、内部交易与合并抵消。

> **EXPAND 说明（plan 2026-07-22-1000-1 A3）**：本文档从原 52 行概念描述扩展为含可执行语义的 owner doc。
> EXPAND subsumes roadmap 标注的 `intercompany-consolidation.md` deliverable（未单独建文件，语义全部并入本文件）。
> 原概念段（组织模型 / 数据隔离 / Transfer Pricing 概念表 / 合并抵消概念 / 配置继承）保留，其后追加可执行语义段。

## 组织模型

```
集团（ErpMdOrganization, orgType=GROUP，顶层 parentId=null）
    ├─► 公司A（ErpMdOrganization, orgType=COMPANY）  ← 法人根
    │      ├─► 部门1（orgType=DEPARTMENT）
    │      └─► 仓库归属公司A（ErpMdWarehouse.orgId = 公司A.id）
    └─► 公司B（ErpMdOrganization, orgType=COMPANY）  ← 法人根
           ├─► 部门3
           └─► 仓库归属公司B
```

> **事实修正（plan A3 Phase 0 核实）**：原文档图示「集团（ErpMdCorporation）」未实体化 —— 仓库 grep 零命中 `ErpMdCorporation`。
> 集团为顶层 `ErpMdOrganization`（orgType=GROUP）；法人根为 orgType=COMPANY 的 `ErpMdOrganization`。
> 法人根判定 = 沿 `parentId` 自引用链向上走，首个 orgType=COMPANY 的节点即该组织所属法人。

## 数据隔离

- 业务单据按 `orgId` 隔离查询——经 config-gated 全局 `IQueryTransformer`（`erp.multi-company.org-isolation-enabled`，默认 **false**）+ `IOrmInterceptor` 写路径 auto-stamp 实现（plan 2026-07-30-0841-3-r1-29 P1-MA2-093/094）。
  - **默认关闭态（单组织基线）**：无自动 orgId 隔离，既有种子（orgId=2）与测试零回归。
  - **多公司部署启用**：开启后 CrudBizModel 查询自动追加 `eq("orgId", currentOrgId)`，实体保存从上下文 stamp orgId（覆盖客户端传入）。`currentOrgId` 经 `IContext` attribute（`erp.currentOrgId`）解析；登录链路写入该 attribute（或扩展为 `IUserContext` → 组织映射）。
  - **dashboard/report 经 `IDaoProvider` 直访绕过 CrudBizModel 管道**，不被 transformer 覆盖；其读路径隔离由各查询方法显式补 `acctSchemaId`+`orgId` filter（P1-MA2-095）承担。
- 单据编号在 orgId 内唯一（见 `domain-design-guidelines.md` §14.1.1）
- 库存按仓库隔离，仓库归属组织
- 凭证按 `acctSchemaId`（账套）隔离

## Transfer Pricing（内部转移定价）— 概念

跨法人调拨触发内部交易凭证：

| 调拨类型 | 会计处理 |
|----------|----------|
| 同法人调拨 | 仅库存移动，无凭证 |
| 跨法人调拨 | 视同买卖，生成内部销售/采购凭证 |

## 合并抵消 — 概念

期末合并报表时需抵消内部交易：

- 内部应收 vs 内部应付抵消
- 内部收入 vs 内部成本抵消
- 内部存货利润抵消

## 配置继承

子公司的配置（科目表、成本核算方法、折旧方法）默认继承集团配置，可按公司覆盖：

| 配置项 | 继承规则 |
|--------|----------|
| 会计科目表 | 按账套独立 |
| 成本核算方法 | 按账套独立 |
| 折旧方法 | 按资产类别独立 |
| 税率 | 按公司独立 |

---

## 跨公司交易生命周期状态机（A3 EXPAND）

跨法人内部交易凭证的生命周期与抵消候选识别解耦：

```
[跨法人调拨 confirm]
        │
        ▼ (config-gated: erp-fin.intercompany-posting-enabled)
[转移定价解析] ──cost-plus/market/negotiated──► [配对凭证生成]
        │                                         │
        │   fromOrg 侧：内部销售凭证(AR)            │   toOrg 侧：内部采购凭证(AP)
        ▼                                         ▼
[ErpFinVoucher POSTED] ◄──bill_r 回链──► [ErpFinVoucher POSTED]
        │
        ▼ (期末，config-gated: erp-fin.consolidation-elimination-enabled)
[runMatching(periodId)] ──配对键扫描──► [ErpFinIntercompanyMatch MATCHED/DIFF]
        │
        ▼
[generateEliminationCandidates(periodId)] ──3 类抵消扫描──► [ErpFinConsolidationElimination CANDIDATE]
        │
        ▼ (人工审核后)
[postElimination(candidateId)] ──生成草稿抵消分录──► [ErpFinVoucher(DRAFT) + Elimination DRAFT_VOUCHER]
```

状态语义：
- **同法人调拨**：config-gated 不影响 —— 始终仅库存移动，无凭证（既有行为完全不变）
- **跨法人调拨**：config-gated 默认 false（保护既有基线）；启用后经转移定价规则生成配对凭证
- **配对/抵消**：均为期末批处理，config-gated 默认 false，不改变日常过账路径

> **调拨凭证金额口径（单价 × 数量，2026-08-28，plan `2026-08-28-2054-2` F2.4-3）**：跨法人调拨配对凭证金额 = 转移定价<b>单价 × Σ调拨行数量</b>（按物料聚合），非单价本身。SPI 新增带数量重载 `onTransferConfirmed(transferOrderId, fromWarehouseId, toWarehouseId, qtyByMaterial, businessDate, context)`（`qtyByMaterial: materialId → Σquantity`；无数量重载保持既有行为作兼容回退），inventory 调用点 `ErpInvTransferOrderConfirmProcessor.dispatchIntercompanyPosting` 传 `order` 行数量聚合；`materialId` 同时参与定价解析（取首行物料），使物料级转移定价规则可命中。修复前凭证金额按单价入账（N 倍失真）且 materialId 恒 null（物料级定价规则永不命中）。回归：`TestErpFinIntercompanyTransfer#testOnTransferConfirmedQuantityAmount`（100 件 × 单价 150 → 双法人各入账 15000）。

### 跨公司 PO/SO 触发路径（plan 2026-07-24-1351-2 EXPAND）

> 将 intercompany 凭证生成从单一 inventory transfer confirm 扩展至跨公司 **采购订单（ErpPurOrder）** + **销售订单（ErpSalOrder）** approve/reverseApprove 生命周期。订单级 approve 已完整表达跨法人交易语义（买卖双方 + 金额），故 receive/delivery 联级归 successor（避免订单级 + 货物移动级双重计量）。

```
[跨法人 PO/SO approve]
        │
        ▼ (config-gated: erp-fin.intercompany-posting-enabled，复用既有总开关)
[SPI onTradeDocumentApproved(docType, docId, docCode, executingOrgId, amount, businessDate)]
        │
        ├─► resolveLegalEntityRoot(executingOrgId)  → 执行方法人根
        ├─► resolveCounterpartyLegalEntity(executingLegal, docType)
        │       │  PO: 执行方=买方 → 查定价规则 toOrgId=执行方 → 对手=fromOrgId(卖方)
        │       └─ SO: 执行方=卖方 → 查定价规则 fromOrgId=执行方 → 对手=toOrgId(买方)
        ├─► 同法人 → skip（仅订单业务，无 intercompany 凭证）
        └─► generatePairedVouchers(docCode, sellerLegal, buyerLegal, amount)
                 │   seller(fromOrg) 侧：INTERCOMPANY_SALE 凭证(AR)
                 └─ buyer(toOrg)   侧：INTERCOMPANY_PURCHASE 凭证(AP)

[跨法人 PO/SO reverseApprove]
        │
        ▼ (config-gated)
[SPI onTradeDocumentReversed(docType, docId, docCode)]
        │
        └─► IntercompanyVoucherGenerator.reverseIntercompany(docCode)
                │  按 billCode + billType IN (INTERCOMPANY_SALE/PURCHASE) 反查配对凭证
                └─ 逐张红冲（isReversed=true + reversalOfVoucherId 回链 + 借贷互换取负）
```

**PO/SO 接入点表**：

| 单据 | Processor | approve 钩子 | reverseApprove 钩子 | config-gate |
|------|-----------|-------------|---------------------|-------------|
| ErpPurOrder | `ErpPurOrderProcessor` | `runIntercompanyApproveHook`（doApprove 后置） | `runIntercompanyReverseHook`（doReverseApprove 前置，镜像 commitment release 顺序） | `erp-fin.intercompany-posting-enabled`（复用，默认 false） |
| ErpSalOrder | `ErpSalOrderProcessor` | `runIntercompanyApproveHook`（doApprove 后置） | `runIntercompanyReverseHook`（doReverseApprove 前置） | 同上 |

**钩子范式**：非阻塞 try-catch（对齐 inventory confirm L45-58）；config-gated 关闭或同法人或无定价规则时 SPI 返回空列表，既有行为完全不变。

**浏览器层验证**（plan 2026-07-26-0500-1）：跨法人 PO/SO 配对凭证 + 红冲 + 同法人控制对照经 Playwright 浏览器层 E2E 全栈验证（`tests/e2e/business-actions/fin-intercompany-cross-company.action.spec.ts`，4 用例，config-gated `erp-fin.intercompany-posting-enabled=true` 经 `playwright.config.ts` webServer JVM arg 启用）。**自包含跨法人 setup 范式**：因种子仅 1 个 COMPANY 法人根（org 2 ERP-CO）且 `runP2pChain`/`runO2cChain` 固定 orgId=2（同法人 skip 无凭证），spec 经 `ErpMdOrganization__save` 建测试专用跨法人组织对（2 COMPANY 法人根 + 2 DEPARTMENT 子公司，使 `resolveLegalEntityRoot` walk-up 产出不同法人）+ `ErpFinIntercompanyTransferPrice`（fromOrgId/toOrgId/isActive 编码对手方关系）+ PO/SO 订单挂子公司 orgId。**配对凭证反查**：intercompany 凭证无独立 postingType（voucherType=TRANSFER，postingType 未设），且同 orderCode 可能含 COMMITMENT 凭证（config 启用时），故 helper `findIntercompanyVoucherIdByBillCode` 按 `ErpFinVoucherBillR.billType`（INTERCOMPANY_SALE/INTERCOMPANY_PURCHASE）+ `reversalOfVoucherId`（原=null/红冲=非空）反查（区别于 BUDGET/COMMITMENT 按 postingType）。**同法人控制对照**：种子 ERP-CO（无转移定价规则）PO/SO approve → `resolveCounterpartyLegalEntity` 返回 null → skip 零凭证，显式断言无 INTERCOMPANY 凭证。

### Phase 1 决策记录（plan 2026-07-24-1351-2）

**Decision A — SPI 泛化策略**：选择候选 (a) — 在既有 `IErpFinIntercompanyTransferBiz` 新增 2 个 trade-document 方法（`onTradeDocumentApproved` + `onTradeDocumentReversed`），保持 `onTransferConfirmed` 库存视角不变。理由：向后兼容（零触及既有 inventory 路径），最小接口面。替代方案 (b) 抽象统一入参 DTO 被否决（2 种调用形态不需要统一 DTO 抽象，徒增间接层）。残留风险：SPI 方法数从 1→3，但各方法语义正交（库存视角 vs 订单视角 vs 红冲），可读性可接受。

**Decision B — PO/SO 跨法人判定来源**：
- **执行方法人根** = `resolveLegalEntityRoot(order.orgId)`（复用既有 helper）。`ErpPurOrder.orgId` / `ErpSalOrder.orgId` 确认为「业务组织」持久化 BIGINT 列（propId 3），表达执行组织。
- **对手方法人根**：`ErpMdPartner` **无 orgId 列**（实测确认；ORM 变更属 Non-Goal）。对手方经**转移定价规则表反向查找**解析：定价规则 `(fromOrgId=seller, toOrgId=buyer)` 本身编码了 intercompany 交易关系。
  - PO：执行方=买方 → 查 `ErpFinIntercompanyTransferPrice.toOrgId = 执行方法人` → 对手 = `fromOrgId`（卖方）
  - SO：执行方=卖方 → 查 `ErpFinIntercompanyTransferPrice.fromOrgId = 执行方法人` → 对手 = `toOrgId`（买方）
- **残留风险 / successor**：当一个法人有对多个法人的定价规则时无法仅凭执行方消歧（需 partner→org 精确映射）。精确 partner→法人关联（如 `ErpMdPartner.orgId` 或独立映射实体）归 successor，触发条件：多对手 intercompany 业务需求。

**Decision C — AR/AP 方向语义**：配对凭证生成器既有语义固定：fromOrg=卖方（INTERCOMPANY_SALE/AR），toOrg=买方（INTERCOMPANY_PURCHASE/AP）。PO/SO 路径仅影响对手方查找方向（Decision B），不影响生成器的 AR/AP 分配（始终 seller→AR、buyer→AP）。订单金额（`totalAmountWithTax`，本位币）作为配对凭证金额（订单已含明确交易价，不需转移定价 resolver 计算金额；定价规则仅用于对手方发现）。

**Decision D — receive/delivery 联级**：转 Deferred successor。订单级 approve 已完整表达跨法人交易（买卖双方 + 金额 + 定价）；receive/delivery 联级生成独立 intercompany 凭证将与订单级重复计量。联级归「optimization candidate」（货物实际跨法人移动需独立凭证的业务需求时触发）。

**Decision E — config-gate**：复用既有单一总开关 `erp-fin.intercompany-posting-enabled`（默认 false），不新增子门控。PO/SO intercompany 与 inventory intercompany 是同一特性的不同触发面，独立门控徒增配置面而无价值。

## 转移定价规则模型（A3 EXPAND）

### Decision A — 转移定价模型范围

**裁决**：
1. **三策略全量落地**（cost-plus / market / negotiated），非仅 cost-plus 试点。理由：三策略实现复杂度差异小（均是一个解析方法 + 字段集），全量落地避免 successor 反复改 ORM。
2. **触发点 = 库存调拨 `ErpInvTransferOrder.confirm` 后置**（经 finance SPI `IErpFinIntercompanyTransferBiz`）。不新建独立内部交易单据 —— 复用既有调拨单作为唯一触发源，避免双源真相。
3. **替代方案（已否决）**：独立内部交易单据 `ErpFinIntercompanyTransaction`。否决理由：与调拨单双源易不一致；转移定价是调拨的会计派生，不是独立业务单据。

### 实体：`ErpFinIntercompanyTransferPrice`

转移定价规则表（权威源 `module-finance/model/app-erp-finance.orm.xml`）：

| 字段 | 类型 | 语义 |
|------|------|------|
| fromOrgId / toOrgId | BIGINT | 调出/调入组织（空=通配） |
| materialId / materialCategoryId | BIGINT | 物料/物料分类维度（空=通配） |
| pricingMethod | dict `erp-fin/transfer-pricing-method` | COST_PLUS / MARKET / NEGOTIATED |
| markupRate | DECIMAL | COST_PLUS 加成率（如 0.10 = 加成 10%） |
| fixedPrice | DECIMAL | NEGOTIATED 固定单价 |
| marketRefSource | VARCHAR | MARKET 取价来源说明（如「上月采购均价」） |
| validFrom / validTo | DATE | 有效期（复用 C3 `IDateRange` MUTEX 语义） |

**解析算法**（`IErpFinTransferPriceResolver`）：
1. 按 (fromOrgId, toOrgId, materialId) 精确查 → 命中返回
2. 回落到 (fromOrgId, toOrgId, materialCategoryId) → 命中返回
3. 回落到全通配 default 规则 → 命中返回
4. 全空 → 抛 `ERP_FIN_TRANSFER_PRICE_NOT_FOUND`（config-gated strict 时）或返回 null（默认，保留调拨不生成凭证）
5. 命中后按 pricingMethod 计算单价：COST_PLUS = 成本 × (1+markupRate)；MARKET = 取价（当前实现按 fixedPrice 兜底，真实市场价接入归 successor）；NEGOTIATED = fixedPrice

**缓存**：进程内 `ConcurrentHashMap` + eager load + CRUD 主动失效（对齐 A1 `ErpFinGlMappingResolver`）。

### Decision B — 跨公司凭证生成路径

**裁决**：经独立 `IntercompanyVoucherGenerator`（与 A2 `CommitmentVoucherGenerator` 同型）生成配对凭证，**不走 `ErpFinAcctDocRegistry` Provider 路由**。

理由：
1. 跨法人配对凭证是「一次调拨 → 两条凭证（双法人双账套）」，与单 Provider 单凭证模型不匹配。
2. `INTERCOMPANY_SALE` / `INTERCOMPANY_PURCHASE` 不进入 `ErpFinBusinessType` 枚举（与 BUDGET/COMMITMENT 同裁决：影子/派生凭证不走 Provider 路由）。
3. `IntercompanyAcctDocProvider` 类存在仅文档化科目解析约定（与 `CommitmentAcctDocProvider` 同型，`getSupportedBusinessTypes()` 返回空集）。

**与 GL Mapping intercompany 维度的协同**：配对凭证的 `VoucherFact.accountKey` 设置 `INTERCOMPANY_AR` / `INTERCOMPANY_AP` / `INTERCOMPANY_REVENUE` / `INTERCOMPANY_COST`，经 A1 `ErpFinGlMappingResolver` 解析目标科目（解除 A1 Deferred「intercompany 维度规则」）。

## 公司间自动配对算法（A3 EXPAND）

### Decision C — 配对识别键与一致性校验

**配对键** = `(pairKey, periodId)`，其中 `pairKey = billCode`（配对凭证共享同一业务单据 code，如跨法人调拨单/订单 code；plan 2026-07-30-0841-3-r1-29 P1-MA2-097 更正）。

> **算法更正记录（P1-MA2-097）**：原文档声明 `pairKey = min/max org-pair hash + materialId`，但实现经 `ErpFinVoucherBillR.billCode` 反查配对凭证，配对凭证共享同一业务单据 code，故 `pairKey = billCode`。审计列 `arOrgId`/`apOrgId`/`arSideVoucherId`/`apSideVoucherId`/`materialId` 从 SALE/PURCHASE 凭证 + 凭证行反查填充。`ErpFinIntercompanyMatch` 加 `(pairKey, periodId)` UK 保证 `runMatching` 幂等（P1-MA2-098）。

**`runMatching(periodId)` 算法**：
1. 扫描本期 `ErpFinVoucher`（billType=INTERCOMPANY_SALE/PURCHASE，未红冲）按 pairKey 分组
2. 每个 pairKey 下：AR 侧金额合计 vs AP 侧金额合计
3. 差额 ≤ precision → 写 `ErpFinIntercompanyMatch`（status=MATCHED，matchedAmount=较小侧）
4. 差额 > precision → 写 `ErpFinIntercompanyMatch`（status=DIFF，diffAmount=差额）

**`checkDualSideConsistency(pairKey, periodId)`**：返回 `DualSideDiffReport`（复用 `DualSideDiffReport.DualSideDiffRow` 结构范式，对齐 plan `2026-07-12-0204-2` `checkDualSideConsistency`）。

**浏览器层验证**（plan 2026-07-26-1407-1）：`runMatching` + `checkDualSideConsistency` + `generateEliminationCandidates` + `postElimination` 四入口经 Playwright 浏览器层 E2E 全栈验证（`tests/e2e/business-actions/fin-intercompany-matching-elimination.action.spec.ts`，5 用例，镜像 JUnit `TestErpFinIntercompanyMatchingAndElimination` 5 场景）。**自包含直置配对凭证 setup 范式**：经 `ErpFinAccountingPeriod__save` 建测试专用 OPEN 期间（unique code+ts 使 `runMatching(myPeriodId)` 仅扫描本 spec 凭证，零跨 spec 干扰）+ `ErpFinVoucher__save` 直置 SALE/PURCHASE 配对凭证（voucherType=TRANSFER/docStatus=POSTED）+ `ErpFinVoucherBillR__save` 挂 billType/billCode（配对键）。**MATCHED/DIFF 两态精确数值断言**：金额一致（sale=purchase=1000）→ status=MATCHED + matchedAmount=min(sale,purchase) + diffAmount=0；金额不一致（sale=1000/purchase=800）→ status=DIFF + matchedAmount=800 + diffAmount=200。**scalar-returning @BizMutation `gql.raw` 范式**：`runMatching`/`generateEliminationCandidates` 返回 int + `postElimination` 返回 Long，无 GraphQL 选择集，对齐 `finance-voucher-post`/`fin-credit-facility-interest` 既有范式；`checkDualSideConsistency` 返回 DualSideDiffReport 复杂对象须显式 selection set（对齐 `fin-reconciliation.checkDualSideConsistency`）。**config-gate**：`erp-fin.consolidation-elimination-enabled=true`（playwright.config.ts webServer JVM arg，默认 false）启用 `generateEliminationCandidates`/`postElimination` 入口；`runMatching`/`checkDualSideConsistency` 无 config gate 不受影响。

## 合并抵消范围（A3 EXPAND）

### Decision D — 合并抵消落地范围

**裁决**：本期仅落**抵消候选集识别 + 抵消分录草稿生成**，**不含实时合并报表渲染**（归 successor）。

**本期落地抵消 3 类**：
| 类型 | eliminationType | 抵消逻辑（候选识别） |
|------|----------------|---------------------|
| 内部 AR vs AP | AR_AP | 扫描 `ErpFinIntercompanyMatch` MATCHED 记录，抵消金额 = matchedAmount |
| 内部收入 vs 成本 | REVENUE_COST | 扫描配对凭证 INTERCOMPANY_REVENUE vs INTERCOMPANY_COST 行 |
| 内部存货利润 | INVENTORY_PROFIT | **试点**：仅当 config `erp-fin.elimination-inventory-profit-enabled=true` 时识别（默认 false，依赖未实现利润计算复杂度） |

**successor 触发条件**：实时合并报表渲染（合并资产负债表/利润表）→ 业务客户合并报表需求 + nop-report successor plan。

### `ErpFinConsolidationElimination` 状态机

```
CANDIDATE ──postElimination──► DRAFT_VOUCHER ──(人工过账)──► POSTED
```

- **CANDIDATE**：`generateEliminationCandidates` 识别的待抵消候选
- **DRAFT_VOUCHER**：`postElimination` 生成的草稿抵消分录凭证（`ErpFinVoucher` docStatus=DRAFT）
- **POSTED**：人工审核过账后（既有凭证过账路径，本计划不重复实现）

**浏览器层验证**（plan 2026-07-26-1407-1）：抵消候选识别 + 草稿凭证生成经 Playwright 浏览器层 E2E 全栈验证（同 §公司间自动配对算法 spec，第 (4)/(5) 用例）。**两类常态候选断言**：MATCHED 配对（sale=purchase=3000/2000）→ `generateEliminationCandidates` 产 AR_AP + REVENUE_COST 两类 CANDIDATE（INVENTORY_PROFIT config-gated 默认 off，Non-Goal），全部初始 status=CANDIDATE + eliminationAmount=matchedAmount。**DRAFT 凭证 + 状态翻转断言**：`postElimination(candidateId)` 生成 ErpFinVoucher（voucherType=TRANSFER + docStatus=DRAFT + totalDebit=totalCredit=amount）+ candidate.draftVoucherId 回写 + status 翻转 CANDIDATE→DRAFT_VOUCHER（经 `__get` 权威查库）。**业财回链 billCode**：`writeDraftEliminationVoucher` 写 ErpFinVoucherBillR.billType=CONSOLIDATION_ELIMINATION + billCode=candidate.code（cleanup 经此反查 DRAFT 凭证 + 凭证行）。

## 与 Posting + GL Mapping 关系（A3 EXPAND）

| 机制 | 职责 | 与 A3 关系 |
|------|------|-----------|
| `ErpFinPostingProcessor` | 单据过账编排 | A3 不改其核心；配对凭证经独立 Generator 写入 |
| `ErpFinAcctDocRegistry` | Provider 路由 | A3 不接入路由（INTERCOMPANY_* 不进枚举） |
| A1 `ErpFinGlMappingResolver` | 多维科目解析 | A3 新增 intercompany 维度（fromOrgId/toOrgId）+ 4 accountKey |

> **orgId 维度激活（plan 2026-07-25-1016-2 EXPAND）**：`ErpFinGlMappingRule.orgId`（核算组织，A1 已建模 `mandatory=true`）
> 自 A1 起 dormant——owner doc `gl-mapping-rules.md:118/192` 已规定其参与 cache key 但代码漂移。本次收口：orgId 经
> config-gate `erp-fin.gl-mapping.org-dimension-enabled`（默认 `false`）激活，plumbing 链路
> `PostingEvent.orgId → VoucherFact.orgId → GlMappingDimensions.orgId → resolver`。**注意**：此 orgId（核算组织）与
> A3 intercompany 的 `fromOrgId`/`toOrgId`（跨法人交易双方组织）语义不同——后者作为匹配维度仍 Deferred（需 ORM 新增列 +
> ask-first）。多组织部署启用 org-dimension 后，不同组织可为同一 `(businessType, accountKey)` 配置不同 `targetSubjectCode`，
> 自证多组织差异化科目映射需求。
>
> **⚠️ 多公司部署 checklist（plan 2026-07-30-0841-3-r1-29 P1-MA2-099）**：`erp-fin.gl-mapping.org-dimension-enabled` 默认 `false`
> 时，`ErpFinGlMappingResolver` cacheKey 塌缩为 `"_"` 桶 + `matches()` 跳过 orgId 校验 → **orgA 规则可匹配 orgB 过账请求（跨组织泄漏）**。
> 多公司/多组织部署 **必须** 显式设置：
> 1. `erp.multi-company.org-isolation-enabled=true`（启用 093/094 orgId 读写隔离）；
> 2. `erp-fin.gl-mapping.org-dimension-enabled=true`（启用 GL 映射 orgId 维度，避免跨组织科目映射泄漏）；
> 3. 为每个法人组织配置独立的 `ErpFinGlMappingRule`（按 orgId 区分 targetSubjectCode）。
>
> 默认翻转 `org-dimension-enabled` 为 `true` 归 successor（破坏单组织向后兼容，须独立评估——见 plan Deferred But Adjudicated）。
| A2 `CommitmentVoucherGenerator` | 影子凭证生成 | A3 `IntercompanyVoucherGenerator` 同型范式 |

## 反模式自检表

| # | 反模式 | 正确做法 |
|---|--------|---------|
| AP-1 | 将 INTERCOMPANY_SALE/PURCHASE 加入 `ErpFinBusinessType` 枚举并经 Provider 路由 | 保持影子凭证独立 Generator（与 BUDGET/COMMITMENT 同裁决） |
| AP-2 | 跨法人调拨不 config-gate 直接生成凭证 | 必须 config-gate（默认 false），保护既有基线零回归 |
| AP-3 | 合并抵消自动过账（不经人工审核） | 仅生成 DRAFT_VOUCHER，人工审核后过账 |
| AP-4 | 实时合并报表渲染混入抵消候选识别 | 候选识别与报表渲染解耦；渲染归 successor |
| AP-5 | 同法人调拨生成凭证 | 同法人始终仅库存移动（config-gate 不影响同法人路径） |
| AP-6 | 转移定价规则不设有效期（validFrom/validTo） | 复用 C3 `IDateRange` MUTEX 语义，规则按日期互斥 |
| AP-7 | 在 inventory 域硬编码跨法人判定逻辑 | 跨法人判定 + 定价解析 + 凭证生成全部在 finance 域（SPI 调用方仅传 fromWarehouseId/toWarehouseId） |

## 落地证据（plan 2026-07-22-1000-1）

见 `docs/backlog/deepening-roadmap.md §8.9 A3 落地证据`。
