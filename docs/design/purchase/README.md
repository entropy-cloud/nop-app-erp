# 采购域（purchase）

## 目的

说明采购域的业务语义、单据生命周期、状态机与跨域协作。采购域管理从供应商采购物料的完整业务闭环，是"应付（AP）侧"业务单据的来源。

## 边界

- 本域负责：采购订单、采购入库、采购发票、付款、采购退货。
- 本域不负责：物料/供应商主数据（master-data 域）；入库写库存（inventory 域，本域调用）；应付凭证生成（finance 域，本域单据触发）。
- 持久化字段、字典、状态码以 `model/app-erp-purchase.orm.xml` 为准。
- 跨域协作规则见 `../domain-design-guidelines.md`，全局流程见 `../flow-overview.md`。
- API 命名约定（审批动作集/状态迁移动词/参数命名）见 `../domain-design-guidelines.md §16A`。

## 工程与模型

| 项 | 值 |
|----|----|
| Maven 工程 | `app-erp-purchase` |
| appName | `erp-pur` (两级) |
| 权威模型 | `model/app-erp-purchase.orm.xml` |
| 实体包 | `app.erp.pur.dao.entity` |
| 表前缀 | `erp_pur_` |
| 类名前缀 | `ErpPur*` |
| 字典命名空间 | `erp-pur/*` |

## 核心业务对象

| 对象 | 业务含义 | 头/行 |
|------|----------|-------|
| 采购订单（PurchaseOrder） | 与供应商签订的采购意向 | 头/行 |
| 采购入库单（PurchaseReceive） | 实际收货单据，触发库存入库 | 头/行 |
| 采购发票（PurchaseInvoice） | 供应商发票，应付凭证来源 | 头/行 |
| 付款单（Payment） | 向供应商付款 | 头/核销明细行 |
| 采购退货单（PurchaseReturn） | 向供应商退货，触发库存出库 | 头/行 |

### 单据关系

```
采购订单 → [部分/全部] → 采购入库 → 采购发票 → 付款 → 闭环
                                        ↑
                                   三单匹配（订单-入库-发票）
```

- 采购订单可多次入库（部分收货）。
- 入库后产生应付（暂估或实际），发票到达后确认应付。
- 发票与付款分离：可先收货后开票，也可先开票后付款。
- 采购退货可由入库单触发或独立创建。

## 状态机

采购单据采用三轴状态分离（业务/审核/付款），按 `docs/skills/state-machine-business-review-prompt.md` 的 10 个审查维度设计。详细规则见 [`state-machine.md`](state-machine.md)。

## 跨域协作

| 协作场景 | 对端域 | 协作方式 |
|----------|--------|----------|
| 采购入库写库存 | inventory | 入库单审核 → `IErpInvStockMoveBiz` 生成入库移动单 |
| 采购退货出库 | inventory | 退货单审核 → 生成出库移动单 |
| 采购发票触发应付凭证 | finance | 发票审核 → 财务域生成应付凭证（AP_INVOICE） |
| 付款触发付款凭证 | finance | 付款单审核 → 财务域生成付款凭证（PAYMENT） |
| 请购→询价→报价→订单 | 采购域内 | 见 `requisition.md`（请购 APPROVED 可选转询价或直转订单） |
| 合同开票计划生成发票 | contract | 合同 `InvoicePlan` 到期 → 触发创建 AP 发票草稿 |
| 订单行引用合同行量折扣 | contract | 订单行 `ctContractLineId` 引用合同行（RC-R1.79，2026-08-20 落地）→ 保存/approve 时经 `ErpPurCtDiscountApplier` 调 `IErpCtVolumeDiscountBiz.resolveDiscount` 按数量匹配折扣率计算折后价（基数 = 合同行单价，无命中回退原价；config `erp-pur.ct-discount-enabled` 默认 true；approve 时点重算 + 头合计 Σ 随动 + remark `[CT_VOLUME_DISCOUNT]节省X` 标记）。详见 `docs/design/contract/volume-discount.md` §折扣应用实现注记 |
| DRP 补货计划生成采购单 | drp | DRP APPROVED 且补货类型=PURCHASE → 创建采购订单 |
| B2B/ASN 入站通知收货 | b2b | ASN RECEIVED → 采购域基于 ASN 创建入库单（ASN 不直接写库存） |
| 物料/供应商/仓库引用 | master-data | 单据引用主数据编码 + `IErpMd*Biz` |
| 供应商价格表层取价 | master-data | 价格表层能力已就绪（2026-08-15，P1-RC-063）：本域 `ErpPurSupplierPriceResolver`（实现 `IErpMdSupplierPriceResolver` SPI 并经本域 beans.xml 注册）→ `ErpMdMaterialSkuBizModel.resolvePrice` 可解析供应商专属价格（supplier+material+单位+效期+priority 命中链）；**采购单据当前不经 resolvePrice 取价（P2 裁决选项 B 零消费）——采购取价接线为 successor**（触发条件 = 采购取价接线行启动时：单据行取价须调 `IErpMdMaterialSkuBiz.resolvePrice` 使价格表层对采购路径生效，与 A1.15-A1.17 协同行对接） |

## 关键业务规则

1. **三单匹配**：采购订单 → 入库 → 发票，发票行可回链入库行，确保数量与金额一致。详细规则见 [`three-way-match.md`](three-way-match.md)。
2. **部分收货**：一张采购订单可多次入库，订单未交量 = 订单数量 − 累计入库数量。
3. **付款核销**：付款与发票多对多，一张付款可核销多张发票，一张发票可被多次部分付款。头级付款进度状态聚合行级核销结果。
4. **价税分离**：行级金额、税额、税率独立列，便于增值税核算。
5. **多币种**：单据引用币种，金额按业务日期汇率转换本位币。
6. **取消影响**：已审核单据作废需冲销（生成反向单据或冲销凭证），不可直接删除。

## 本域文档

| 文档 | 职责 |
|------|------|
| `README.md`（本文件） | 域概览、单据关系、跨域协作 |
| `state-machine.md` | 三轴状态机详解（业务/审核/付款） |
| `three-way-match.md` | 三单匹配规则、差异处理 |
| `returns.md` | 采购退货详细流程、红字发票处理、库存出库与财务联动 |

## 实现落位提示

| 设计含义 | 默认实现落位 |
|----------|--------------|
| 未交量计算、价税合计、余额校验 | Entity（稳定领域事实、只读 helper） |
| 单据 CRUD、审核/驳回/作废、三单匹配校验 | BizModel（事务入口） |
| 入库写库存的多步骤编排 | Processor |
| 付款核销逻辑 | BizModel 或独立 Processor |
| 应付凭证触发 | 财务域监听（不在本域） |
