# 委外加工（外协）

## 目的

说明制造域的委外加工业务逻辑，包括委外订单、发料、收货、成本核算的完整流程。参考 Odoo `mrp_subcontracting` 模块设计，结合 nop-app-erp 的业财一体化架构。

## 业务流程

### 标准委外流程

```
委外订单创建 → 审核 → 发料给供应商 → 供应商生产 → 收货入库 → 委外发票 → 付款
     │           │          │            │           │           │         │
     │           │          │            │           │           │         ▼
     │           │          │            │           │           │    核销应付
     │           │          │            │           │           ▼
     │           │          │            │           │    生成委外应付凭证
     │           │          │            │           ▼
     │           │          │            │    库存入库（产成品，含加工费）
     │           │          │            ▼
     │           │          │    供应商确认收货（portal）
     │           │          ▼
     │           │    库存出库（原材料，供应商领料）
     │           ▼
     │    BOM 展开（仅外协工序）
     ▼
审批流程
```

### 供应商协同流程（参考 Odoo Portal 模式）

```
本公司创建委外订单 → 供应商 Portal 接收 → 供应商确认生产 → 供应商提交完工报告
          │                 │                  │                  │
          ▼                 ▼                  ▼                  ▼
     生成发料需求      供应商查看BOM       记录生产进度      触发收货入库
```

## 与自制工单的区别

| 特性 | 自制工单 | 委外订单 |
|------|----------|----------|
| 生产方 | 本公司 | 供应商 |
| BOM | 完整 BOM | 仅外协工序 BOM |
| 领料 | 本公司仓库 | 发料到供应商 |
| 入库 | 产成品入库 | 委外成品入库 |
| 成本 | 材料+人工+制造费用 | 材料+加工费 |
| 发票 | 无 | 加工费发票 |
| 供应商协同 | 无 | Portal 接收/确认/报告 |
| 质量管控 | 内部质检 | 来料检验+过程监控 |

## 核心业务对象

| 对象 | 业务含义 | 头/行 |
|------|----------|-------|
| 委外订单（SubcontractOrder） | 与供应商签订的委外加工协议 | 头/行（物料需求） |
| 委外发料单（SubcontractIssue） | 发料给供应商的出库单据 | 头/行 |
| 委外收货单（SubcontractReceipt） | 供应商完工后的入库单据 | 头/行 |
| 委外发票（SubcontractInvoice） | 供应商开具的加工费发票 | 头/行 |

## 状态机设计

### 委外订单状态机

```
草稿 (DRAFT)
  ├─ 提交审核 → 已提交 (SUBMITTED)
  │                ├─ 审核通过 → 已审核 (APPROVED)
  │                │              ├─ 发料中 → 已发料 (ISSUED)
  │                │              │              ├─ 生产中 → 已生产 (PRODUCED)
  │                │              │              │              ├─ 收货中 → 已收货 (RECEIVED)
  │                │              │              │              │              ├─ 完成 → 已完成 (COMPLETED)
  │                │              │              │              └─ 退回 → 已退回 (RETURNED)
  │                │              │              └─ 取消 → 已取消 (CANCELLED)
  │                │              └─ 取消 → 已取消 (CANCELLED)
  │                └─ 驳回 → 已驳回 (REJECTED)
  └─ 取消 → 已取消 (CANCELLED)
```

### 状态定义

| 状态 | 业务含义 | 可修改 |
|------|----------|--------|
| 草稿 (DRAFT) | 订单创建，待提交 | 是 |
| 已提交 (SUBMITTED) | 待审核人决策 | 否 |
| 已审核 (APPROVED) | 审核通过，待发料 | 否 |
| 已发料 (ISSUED) | 材料已发给供应商 | 否 |
| 已生产 (PRODUCED) | 供应商已确认生产完成 | 否 |
| 已收货 (RECEIVED) | 成品已入库 | 否 |
| 已完成 (COMPLETED) | 委外订单完成 | 否 |
| 已退回 (RETURNED) | 成品退回供应商 | 否 |
| 已取消 (CANCELLED) | 订单取消 | 否 |
| 已驳回 (REJECTED) | 审核驳回 | 是 |

## 成本核算

### 成本构成

```
委外成品成本 = 发出材料成本 + 加工费 + 损耗成本
```

- **发出材料成本**：按发出材料的库存成本计算（FIFO/移动加权平均）
- **加工费**：按委外发票金额（不含税）
- **损耗成本**：超合同约定损耗部分由供应商承担

### 成本分配规则

| 成本类型 | 分配方式 | 科目映射 |
|----------|----------|----------|
| 材料成本 | 按BOM标准消耗分配 | 借：委外物资 / 贷：原材料 |
| 加工费 | 按发票金额分配 | 借：委外物资 / 贷：应付账款 |
| 损耗 | 超合同损耗挂账 | 借：其他应收款-供应商 / 贷：委外物资 |

### 业财集成（参考 Metasfresh EventBus 模式）

```
委外订单审核 → 发布事件 → 财务域监听 → 生成委外物资凭证
     │                         │
     ▼                         ▼
posted=false → 异步过账 → posted=true
```

## 发料方式

### 方式对比

| 方式 | 说明 | 适用场景 | 库存处理 |
|------|------|----------|----------|
| 供应商库存 | 发料到"供应商库存"虚拟仓库 | 长期合作供应商 | 库存减少，挂"委外物资"科目 |
| 在途库 | 发料到"在途库"虚拟仓库 | 一次性委外 | 库存减少，挂"在途物资"科目 |
| 直接消耗 | 发料直接消耗，不挂库存 | 小额/低值物料 | 库存减少，直接进成本 |

### 发料控制

| 控制点 | 规则 | 处理 |
|--------|------|------|
| 超发控制 | 发料数量 ≤ BOM标准数量×(1+损耗率) | 超发需审批 |
| 批次控制 | 启用批次管理的物料必须指定批次 | 强制批次 |
| 序列号控制 | 启用序列号管理的物料必须记录序列号 | 强制序列号 |

## 供应商协同（参考 Odoo Portal 模式）

### Portal 功能

| 功能 | 说明 | 权限 |
|------|------|------|
| 查看委外订单 | 供应商查看分配给自己的委外订单 | 只读 |
| 确认生产 | 供应商确认开始生产 | 状态推进 |
| 提交完工报告 | 供应商提交完工数量、质量数据 | 状态推进 |
| 查看发料清单 | 供应商查看需要领取的物料清单 | 只读 |
| 上传质检报告 | 供应商上传质量检验报告 | 文件上传 |

### 数据隔离

- 供应商只能查看分配给自己的委外订单
- 通过 `subcontractor_id` 字段实现数据隔离
- 参考 Odoo 的 Record Rules 机制

## 质量管控

### 来料检验

| 检验时机 | 检验内容 | 处理 |
|----------|----------|------|
| 收货入库时 | 外观、尺寸、功能 | 不合格退回供应商 |
| 批次抽检 | 按AQL标准抽检 | 不合格批次隔离 |

### 过程监控

| 监控点 | 监控内容 | 告警 |
|--------|----------|------|
| 发料超期 | 发料后超过N天未收货 | 预警通知 |
| 生产超期 | 供应商确认生产后超过N天未完工 | 预警通知 |
| 质量异常 | 同一供应商连续N次不合格 | 供应商评级下降 |

## 跨域协作

| 协作场景 | 对端域 | 协作方式 |
|----------|--------|----------|
| 发料出库 | inventory | 委外发料 → `IErpInvStockMoveBiz.generateOutgoingMove()` |
| 收货入库 | inventory | 委外收货 → `IErpInvStockMoveBiz.generateIncomingMove()` |
| 加工费凭证 | finance | 委外发票审核 → 财务域生成应付凭证 |
| 来料检验 | quality | 收货入库触发来料检验 |
| 供应商引用 | master-data | 委外订单引用供应商主数据 |

## 关键业务规则

1. **BOM 展开**：委外订单只展开外协工序的BOM子件。
2. **发料控制**：发料数量不能超过BOM标准数量×(1+损耗率)。
3. **收货校验**：收货数量不能超过发料数量（扣除损耗）。
4. **成本归集**：委外成品成本 = 材料成本 + 加工费。
5. **发票匹配**：委外发票必须与收货单匹配（数量、金额）。
6. **损耗处理**：超合同损耗由供应商承担，挂"其他应收款-供应商"。
7. **退货处理**：不合格品退回供应商，生成红字出库单。
8. **供应商评级**：根据交期、质量、成本自动计算供应商评级。

## 与其他文档的关系

- 业务流程见 `flow-overview.md` §2.5
- BOM 结构见 `bom-and-routing.md`
- 库存处理见 `docs/design/inventory/README.md`
- 财务集成见 `docs/design/finance/posting.md`
- 质量管控见 `docs/design/quality/README.md`

## 实现落位提示

| 设计含义 | 默认实现落位 |
|----------|--------------|
| BOM 展开、成本计算、损耗处理 | Entity（稳定领域逻辑） |
| 委外订单 CRUD、发料/收货动作 | BizModel（事务入口） |
| 发料/收货写库存的多步骤编排 | Processor（生成移动单 + 更新订单状态 + 触发财务） |
| 供应商 Portal 协同 | Web 层（Portal 接口 + 数据隔离） |
| 质量检验触发 | quality 域监听收货事件 |

## 参考资料

- Odoo `mrp_subcontracting` 模块设计
- Metasfresh 异步过账 EventBus 模式
- iDempiere 多公司/多币种架构

## 实现约定

> 本节记录与上方设计的实现偏离。

- **状态机裁剪为 8 态核心可执行子集**：设计 §状态机定义列 10 态，本期落地 8 态（DRAFT/SUBMITTED/APPROVED/ISSUED/RECEIVED/COMPLETED/CANCELLED/REJECTED），舍 PRODUCED（供应商确认属 Portal 协同 successor）与 RETURNED（退货 successor）。`erp-mfg/subcontract-status` 字典已由 3 态（DRAFT/ACTIVE/CANCELLED）扩展为 8 态。
- **以委外订单为编排根，非四业务对象**：设计 §核心业务对象列委外订单/发料单/收货单/发票四实体，本期不引入独立 Issue/Receipt/Invoice 实体。发料/收货经委外订单动作 + inventory StockMove 留痕（对齐 Odoo mrp_subcontracting 复用 stock.picking 范式）。独立单据实体归 successor。
- **三段业务动作经 Processor protected step 编排**：`issueMaterials`（APPROVED→ISSUED，OUTGOING 移动单）/ `receiveFinished`（ISSUED→RECEIVED，MANUFACTURING 入库移动单）/ `postProcessingFee`（RECEIVED→COMPLETED，SUBCONTRACT_FEE 凭证 + posted=true）。镜像 WorkOrderProcessor Facade→Processor 两层范式。
- **业财过账 config-gated**：`erp-mfg.subcontract-posting-enabled`（默认 false 向后兼容）。新增 SUBCONTRACT_ISSUE(502)/RECEIPT(503)/FEE(504) 三个 ErpFinBusinessType + erp-fin/business-type 字典项 + COA 1408 委外物资科目。凭证科目分解：ISSUE Dr 1408 / Cr 1401；RECEIPT Dr 1405 / Cr 1408；FEE Dr 1408 / Cr 2202。
- **MRP 委外释放 config-gated**：`erp-mfg.subcontract-release-enabled`（默认 false 向后兼容）。释放生成 APPROVED 委外单（跳过审批，对齐 MRP O-4 架构豁免）。
- **加工费为订单头级单一金额**：设计描述按委外发票行金额分配，本期以订单头 `processingFee` 单一金额过账（精确行级加工费归集归 successor）。
- **入参与状态守卫（P2-CK-mfg3-007/mfg3-012，plan 2026-09-17-0800-1）**：`receiveFinished` 的 `destWarehouseId` 非空、`receivedQty` 非正拒绝（修复前静默替换为行数量或 ONE / 仓库缺失静默放行），且收货数量受上限守卫——单次收货（ISSUED→RECEIVED 一次性迁移）不得超过订单行数量合计，损耗/超收容差口径未裁决前按 100% 严格上限（放宽需产品裁决）；`reverseApprove` 补 docStatus 守卫——仅 `APPROVED`（未发料）可反审核，ISSUED 及之后状态拒绝（发料出库已发生不得回退审批轴）。
- **红冲失败强一致（P2-CK-mfg3-006，F2.5 范式）**：`reverseOneVoucher`/`reverseOneMove` 红冲段真实失败 rethrow 中止 `@BizMutation`——委外单保持 DONE+posted=true 可重试（静默吞异常原语义废止：GL 段有 fin sweep 兜底而库存段无任何兜底，吞异常使终态假成功且无补偿面）。**段级重入幂等（C3 裁决）**：GL 段已红冲（fin 侧 isReversed 过滤后空集抛 `ERR_REVERSE_SOURCE_NOT_FOUND`）或本段从未生成凭证 → 良性跳过，保证部分红冲中止后的重试链可推进到未红冲段；库存段经「`REVERSAL` 冲销单已存在」判定跳过（库存域 reverse 不翻转原移动单状态，重入会二次冲销）；`canSafelyReverse` 仓库前置不满足的 warn 跳过（P1-CK-mfg3-002 既有裁决）保持不变。测试：TestErpMfgSubcontractReverse#testGlSegmentReversalReentryIdempotentAndRealFailureRethrows。
- **Successor 触发条件**：供应商 Portal 协同 / 来料质检触发 / 损耗核算 / 退货 / 批次序列号 / 独立单据实体 / 委外差异 / 浏览器层 E2E / 前端 AMIS 动作页面。

## 实现约定：委外红冲完工

> 本节记录委外红冲（reverse）能力。

- **红冲为全量撤销（COMPLETED→CANCELLED）**：`reverseCompletion` `@BizMutation` 动作一次性红冲三段 GL 凭证（SI/SR/SF 经 `IErpFinVoucherBiz.reverse`）+ 反向两段库存移动（issue/receipt 经 `IErpInvStockMoveBiz.reverse`）+ posted=false。复用既有 CANCELLED 状态（8 态之一），不新增 REVERSED 字典项。对齐 assets `reverseDepreciation` 全量范式。
- **红冲 GL 以 posted==true 为前置（非 config flag）**：`erp-mfg.subcontract-posting-enabled` 仅门控正向过账；红冲始终尝试撤销已过账的 GL 凭证（posted==true 即有凭证须红冲），避免正向过账开启→红冲前关闭 config→GL 红冲被跳过致孤儿凭证。
- **红冲库存移动幂等**：经 `findByRelatedBill(relatedBillType, relatedBillCode)` 反查原移动单，不存在则 no-op；`IErpInvStockMoveBiz.reverse` 生成反向冲销移动单（余额自动回滚）。
- **财务侧冲销反写监听者（M5.2 覆盖 manufacturing 委外段）**：`MfgSubcontractReversalListener implements IErpFinVoucherReversedListener`，财务员直接红冲 SUBCONTRACT_ISSUE/RECEIPT/FEE 凭证时回退委外单 posted=false + docStatus→CANCELLED。镜像 `PurReversalListener` 范式，但回退字段不同：采购单回退 approveStatus（审批轴驱动），委外单回退 docStatus（COMPLETED 时 approveStatus 已 APPROVED 且 CANCELLED 为终态，无 approveStatus 回退）。billHeadCode 经去后缀（-SI/-SR/-SF）反查委外单 code。幂等安全（posted==false 时 no-op，与域级 reverseCompletion 无双重处理）。


