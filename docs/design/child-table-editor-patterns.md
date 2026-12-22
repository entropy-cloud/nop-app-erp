<!-- timeliness: allow reason="规范性机制文档内嵌 gotcha/演进时间线，与机制正文强耦合；历史条目经 WI17 盘点豁免，时间线正文不可迁移（迁移会断开机制上下文）" -->
# 子表行内编辑范式（Child Table Editor Patterns）

> Owner docs: `docs/backlog/frontend-ui-roadmap.md` §F4 Phase 2、`docs/design/picker-patterns.md`（F4 Phase 1 picker 接线）、`docs/architecture/view-and-page-strategy.md`（view.xml 嵌套层次）

## 0. Flux 渲染权威模型（2026-08-03 全量迁移后最终形态）

> **权威翻转**：用户 2026-08-03 决策——界面全面转向 nop-chaos-flux。头行单据子表（60 对）经 view.xml `<grids>`/`<forms>` 模型 + flux-web.xlib `GenInputTable` 输出 flux `input-table`（零 view.xml 修改，`nop.web.render-mode=flux` 动态替换渲染标签）。下文 §3+ 的 AMIS `input-table`/`sub-grid-edit` 渲染细节（gen-control、onEvent.setValue、visibleOn 表达式）作为**view.xml 模型层语义**仍然权威（模型驱动，渲染器无关），但 AMIS 专属渲染输出（className 注入、AMIS action type）降级为**历史注记**。

**flux input-table 数据契约与事件**（权威来源 `docs/design/flux-complex-pages.md` §4.7）：

| 维度 | flux 实现 |
|------|----------|
| schema 骨架 | `{type:"input-table", name:"lines", columns, addable, removable, reorderable, item:[列模板]}` |
| 头行提交 | `submitScope:"surface"` + `includeScope:"*"` 整表单（聚合根 `__save`） |
| 行内公式 | 列模板 `item` 内 `${(qty ?? 0) * (price ?? 0)}`（flux 表达式）；`$Arr.sumField`/`$Arr.sumProducts`/`$Math` 需宿主注册（../nop-chaos-flux/flux-guide/11-host-integration.md） |
| 行内 picker | 表单字段级 `picker`（pickerPage 引用）；页面级 picker 渲染器缺口归 nop-chaos-flux successor |
| 头合计刷新 | 独立按钮 `onSubmitSuccess → refreshNearest`（沿 scope.parent 找 CRUD/data-source） |

**关键约束（flux 表达式运行时）**：flux 表达式仅支持箭头**表达式体**（无块体 `{}`、无 `while`/`forEach`/`if-return`），需块体的 reduce/栈算法移至后端聚合查询（见 `page-structure-patterns.md` §8.8 BOM/§8.9 薪酬/§8.11 净需求）。安全访问用 `?.`，空值兜底用 `??`。

## 1. 目的与范围

固化「ERP 头行单据子表行内编辑」的标准范式，供后续域（P1 inventory/finance、P2 mfg/assets/projects、ext 8 域）按图施工。

**适用范围**：1:N 头行实体，行级数据随头一起保存（聚合根 `__save`）。

**不适用**：
- 多子表 tab 容器（→ F12）
- 跨单据行导入（→ F9）
- 批次/序列号选择器嵌入行（→ F10 + 业务专用 picker）
- 树形子表（→ F10）

## 2. 后端前置条件（已就绪，本范式不改后端）

`__save` mutation 接受嵌套 `lines:[...]`，由 codegen 自动展开 one-to-many 关系为聚合根级 save。本范式仅在 view.xml 层定制，不动 ORM/BizModel。

权威证据（抽样）：
- `_ErpPurOrder.xmeta:222` — `<prop name="lines" ext:kind="to-many" insertable="true" updatable="true" tagSet="pub,cascade-delete,insertable,updatable"/>`
- `ErpPurOrderInputBean.java:366` — `List<ErpPurOrderLineInputBean> _lines`
- `_gen/_ErpPurOrder.java:2088` — `OrmEntitySet<ErpPurOrderLine> _lines`

## 3. view.xml 嵌套子表的代码生成管线（Explore 验证结论）

**机制（方案 A：view.xml `<view path=... grid=.../>`）**：

1. 头实体 `<form id="view">` 与 `<form id="edit">` 的 `<layout>` 末尾追加 `lines[明细行]（2）`（占整行 width=2）
2. 同 form 的 `<cells>` 内追加 `<cell id="lines"><view path="/erp/{short}/pages/{LineEntity}/{LineEntity}.view.xml" grid="sub-grid-edit"/></cell>`
3. 行实体的 `XxxLine.view.xml` 内**手写**新增 `<grid id="sub-grid-edit" x:prototype="list" editMode="list-edit">`，列集采用 `bounded-merge` 仅保留子表所需列
4. 同样手写 `<grid id="sub-grid-view" x:prototype="list" editMode="list-view">` 供头 form `view` 模式使用（只读）

**codegen 展开链**（nop-entropy）：
- `web.xlib:GenDispView` → 检测 `refView.grid` → `GenInputTable`（编辑态）或 `GenTable`（查看态）
- `GenInputTable` 输出 AMIS `input-table`（含 `addable/removable/editable/needConfirm=false/showIndex=true`）+ `columns[]`
- `columns[]` 由 `GenGridCols` → `GenGridCol` → 每个 `<col>` 经 `DefaultControl`（依据 propMeta.domain 与 ext:relation 自动生成 picker 等控件）

**裁决依据**：
- `_dump/nop-app/nop/web/xlib/web.xlib:535-555`（GenInputTable）+ `475-534`（GenDispView 分发）
- `nop-entropy/nop-wf/nop-wf-web/.../NopWfDefinitionAuth/_gen/_NopWfDefinitionAuth.view.xml:59-72` <!-- doc-ref: example reason="缩略显示路径，非字面路径" -->（codegen 自动生成 sub-grid-edit/sub-grid-view 模式，但仅当实体被反向引用为子表时生成；ERP Line 实体需手写新增）
- `nop-entropy/nop-rule/nop-rule-web/.../NopRuleDefinition.view.xml:148-150` <!-- doc-ref: example reason="缩略显示路径，非字面路径" -->（消费方 cell 嵌套 `<view path=... grid="sub-grid-view"/>`）

**方案 B（被否决）**：直接 delta `picker.page.yaml`/`*.page.yaml` 手写 AMIS `input-table` JSON — 绕过 view.xml 抽象，定制散落难维护。

## 4. 行内 picker 接线

**机制**：列定义中的 FK 字段（`materialId`、`warehouseId`、`taxRateId` 等）由 codegen 自动生成 AMIS `picker` 控件，picker URL 由 `XuiHelper.getRelationPickerUrl` 从 propMeta 的 `ext:relation` + 关系 bizObjName + moduleId 推导。

示例：`ErpPurOrderLine` 的 `materialId` 列 → 关系 `material` → bizObjName=`ErpMdMaterial` + moduleId=`erp/md` → picker URL `/erp/md/pages/ErpMdMaterial/picker.page.yaml`。

**F4 Phase 1 picker**：物料/币种/科目/合作伙伴/员工/资产/仓库（仓库 pick-list 由本 Phase 2 补齐）。所有 FK 字段直接复用，**无需在本范式再接线**。

**调用方局部 filter（机制 C）**：本 Phase 2 不实现，留到业务专用 picker 后续 plan。

## 5. 行内自动推算（amount / amountWithTax）

**机制（方案 A：cell onEvent + setValue）**：行级数量/单价/税率列的 `<col>` 内通过 `<gen-control>` 注入 AMIS `input-number` + `onEvent.change` → `setValue` action，在行数据作用域内更新 `amount` / `amountWithTax` / `taxAmount`。

公式：
```
amount = quantity * unitPrice                       // 不含税金额
taxAmount = amount * taxRate / 100                 // 税额
amountWithTax = amount + taxAmount                 // 含税金额
```

精度：scale=4 HALF_UP（对齐 xmeta `<schema domain="amount" precision="20" scale="4"/>`）。前端 AMIS 公式按 JS number 计算，提交时后端 BigDecimal 接管做最终定精度。

**示例 col 定义**（ErpPurOrderLine `sub-grid-edit` 内 `quantity` 列）：

```xml
<col id="quantity" mandatory="true">
    <gen-control>
        <input-number>
            <onEvent>
                <change>
                    <actions j:list="true">
                        <action actionType="setValue">
                            <args>
                                <value>
                                    <amount>${ROUND(quantity * unitPrice, 4)}</amount>
                                    <taxAmount>${ROUND(quantity * unitPrice * taxRate / 100, 4)}</taxAmount>
                                    <amountWithTax>${ROUND(quantity * unitPrice * (1 + taxRate / 100), 4)}</amountWithTax>
                                </value>
                            </args>
                        </action>
                    </actions>
                </change>
            </onEvent>
        </input-number>
    </gen-control>
</col>
```

`unitPrice`、`taxRate` 列同型 onEvent。`amount` / `amountWithTax` / `taxAmount` 列设 `static`（编辑态只读，由推算填充）。

**实现备注**：
- AMIS `setValue` 不指定 `componentName` 时默认作用于当前数据作用域（input-table 行级 scope）
- `${ROUND(x, 4)}` 为 AMIS 公式（companion 表达式），若 AMIS 版本不支持 `ROUND`，降级为不四舍五入（提交后端 BigDecimal 兜底）
- onEvent 触发后行内 `static` 控件即时刷新（AMIS reactive）

## 6. 头聚合（totalAmount / totalTaxAmount / totalAmountWithTax）

**机制（方案 A：cell onEvent 监听 lines 数组）**：头表单 `lines` cell 的 `<view path=...>` 同层添加 `<onEvent>` 监听 input-table 的 `change` 事件 → 计算 `lines` 数组的 sum → 写回头字段。

由于 view.xml 的 `<view path=...>` 子元素直接产出 input-table AMIS 节点，onEvent 直接挂到该 input-table 上即可：

```xml
<cell id="lines">
    <view path="/erp/pur/pages/ErpPurOrderLine/ErpPurOrderLine.view.xml" grid="sub-grid-edit"/>
</cell>
```

input-table 自身已含 `needConfirm=false`，每次行内编辑都触发 `change` 事件冒泡到父 form 作用域。父 form 上的 `totalAmount` / `totalTaxAmount` / `totalAmountWithTax` cell 改为编辑态只读（`@totalAmount`），并通过监听 input-table 的 change 事件刷新：

```xml
<!-- 头表单 amount 分组改为 -->
=========>amount[金额信息]======
@amountSource[合计金额(源币不含税)] @amountFunctional[合计金额(本位币不含税)]
@totalAmount[合计金额(本位币不含税)] @totalTaxAmount[合计税额]
@totalAmountWithTax[合计金额(含税)] @discountRate[整单折扣率(%)]
@discountAmount[折扣金额] @paidAmount[已付金额]
```

**头聚合的 setValue 由 input-table 的 onEvent.change 触发**（同样挂在 lines cell view 的 input-table 上，与行内 setValue 合并）：

```xml
<cell id="lines">
    <view path="..." grid="sub-grid-edit">
        <onEvent>
            <change>
                <actions j:list="true">
                    <action actionType="setValue">
                        <args>
                            <value>
                                <totalAmount>${SUM(lines, 'amount')}</totalAmount>
                                <totalTaxAmount>${SUM(lines, 'taxAmount')}</totalTaxAmount>
                                <totalAmountWithTax>${SUM(lines, 'amountWithTax')}</totalAmountWithTax>
                            </value>
                        </args>
                    </action>
                </actions>
            </change>
        </onEvent>
    </view>
</cell>
```

> **注**：AMIS 公式 `${SUM(arr, 'field')}` 是否原生支持须运行时核实；如不支持，改写为 `${lines|reduce:<lambda>}` 或在 AMIS adaptor 层补 helper。Phase 4 接入时验证。

**后端权威源不变**：服务端 `persistTotalAmounts` 仍在 `__save` 时按 BigDecimal scale=4 重算头聚合，前端实时聚合仅为 UX 反馈，不替代后端校验。

## 7. 行级校验（Phase 4）

**机制**：`<col>` 内 `<gen-control>` 的 AMIS input-number 加 `validations` + `validateApi`：

| 校验 | 触发 | 提示 |
|------|------|------|
| 数量 > 0 | `validations: { minimum: 0.0001 }` | 「数量必须大于 0」 |
| 单价 ≥ 0 | `validations: { minimum: 0 }` | 「单价不能为负」 |
| 金额 = 数量 × 单价 | `validateApi`（前端公式校验） | 「金额与数量×单价不一致」 |

行级校验仅显示警告，不阻塞其他合法行保存（AMIS input-table 默认行为：非法行使表单整体 invalid，但保存按钮可强制提交，由后端二次校验）。

## 8. P0 8 对头行子表列集表

每对头行的 `sub-grid-edit` grid 列集（9-11 列），按域字段名差异。**字段名以 `<domain>/model/_*.xmeta` 权威源为准**（已抽样核实）：

### 8.1 purchase 域

| 头实体 | 行实体 | 列集（顺序） |
|--------|--------|-------------|
| `ErpPurOrder` | `ErpPurOrderLine` | `lineNo` `materialId` `uoMId` `quantity` `unitPrice` `amount` `taxRate` `taxAmount` `amountWithTax` `warehouseId` `remark` |
| `ErpPurReceive` | `ErpPurReceiveLine` | `lineNo` `materialId` `uoMId` `quantity` `unitPrice` `amount` `taxRate` `taxAmount` `warehouseId` `batchNo` `remark` |
| `ErpPurInvoice` | `ErpPurInvoiceLine` | `lineNo` `materialId` `uoMId` `quantity` `unitPrice` `amount` `taxRate` `taxAmount` `remark` |
| `ErpPurReturn` | `ErpPurReturnLine` | `lineNo` `materialId` `uoMId` `quantity` `unitPrice` `amount` `taxRate` `taxAmount` `reason` `remark` |

### 8.2 sales 域

| 头实体 | 行实体 | 列集（顺序） |
|--------|--------|-------------|
| `ErpSalOrder` | `ErpSalOrderLine` | `lineNo` `materialId` `uoMId` `quantity` `unitPrice` `amount` `taxRate` `taxAmount` `amountWithTax` `warehouseId` `remark` |
| `ErpSalDelivery` | `ErpSalDeliveryLine` | `lineNo` `materialId` `uoMId` `quantity` `unitPrice` `amount` `taxRate` `taxAmount` `warehouseId` `batchNo` `remark` |
| `ErpSalInvoice` | `ErpSalInvoiceLine` | `lineNo` `materialId` `uoMId` `quantity` `unitPrice` `amount` `taxRate` `taxAmount` `remark` |
| `ErpSalReturn` | `ErpSalReturnLine` | `lineNo` `materialId` `uoMId` `quantity` `unitPrice` `amount` `taxRate` `taxAmount` `reason` `remark` |

**字段名核实证据**（抽样）：
- `ErpPurOrderLine._xmeta`: `amountWithTax` 存在（propId=13）
- `ErpPurReceiveLine._xmeta`: 无 `amountWithTax`；含 `batchNo`（propId=15）+ `warehouseId`（propId=14）
- `ErpPurInvoiceLine._xmeta`: 无 `amountWithTax` + 无 `warehouseId` + 无 `batchNo`
- `ErpPurReturnLine._xmeta`: 无 `amountWithTax` + 无 `warehouseId`；含 `reason`（propId=13，字段名非 returnReason）
- `ErpSalOrderLine._xmeta`: 同 ErpPurOrderLine 结构（`amountWithTax` 存在 propId=13）
- `ErpSalDeliveryLine._xmeta`: 含 `warehouseId`（propId=13）+ `batchNo`（propId=14）；无 `amountWithTax`
- `ErpSalInvoiceLine._xmeta`: 同 ErpPurInvoiceLine 结构（最小列集）
- `ErpSalReturnLine._xmeta`: 同 ErpPurReturnLine 结构（含 `reason`）

## 9. 反模式自检表

| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 头表单直接 inline 大段 AMIS input-table JSON | `<cell id="lines"><view path=".../Line.view.xml" grid="sub-grid-edit"/></cell>` |
| 在头 view.xml 复制整份 Line grid 定义 | Line 自己的 view.xml 定义 `sub-grid-edit`，头只引用 |
| 行级数量列不加 onEvent 直接静态 | `quantity`/`unitPrice`/`taxRate` 列必须挂 onEvent.setValue 推算 amount |
| 头聚合字段编辑态可编辑 | `@totalAmount` 等改为只读，由 input-table onEvent 刷新 |
| 自动推算后端用 `@BizLoader` | 前端 onEvent setValue，避免后端 round-trip（Non-Goal） |
| 行实体 view.xml 忘了加 `sub-grid-view` | 头表单 `<form id="view">` 需要只读子表 grid |
| 子表 grid 列集 > 12 列 | 最少列集原则：标识 + 数量 + 单价 + 金额 + 税务 + 仓库 + 备注 |
| 在 `_gen/_*.view.xml` 加 sub-grid-edit | 在保留层 `Line.view.xml` 加（手写） |
| 头表单 form `view` 与 `edit` 模式共用一个 sub-grid | 分别引用 `sub-grid-view` 与 `sub-grid-edit` |

## 10. 影响与 successor

**直接 successor**：
- F4 Phase 2 P1（inventory/finance 3 对）独立 plan
- F4 Phase 2 P2/P3（mfg/assets/projects + ext 8 域 ~36+ 对）独立 plan

**间接 successor**：
- F7（非状态 visibleOn）— 行级字段条件显示（如 Receive 行 batchNo 仅 batchTracked 物料显示）
- F9（跨单据导航）— 从订单导入行
- F12（多子表 tabs 容器）— 头表单同时含多个子表

## 11. 覆盖范围概览

- **P0（初版）**：8 对头行子表编辑范式 + 列集表 + onEvent 自动推算 + 头聚合机制 + 反模式自检表
- **P1 扩展**：inventory 3 头行对列集表 + 退化变体 + add 表单嵌入决策 + warehouse/location picker 补齐
- **P2 扩展**：mfg/assets/projects 3 头行对列集表 + 减法变体 + ErpAstCip 不适用裁决 + ErpPrjProject picker 补齐
- **finance 凭证子表变体**：ErpFinVoucher↔ErpFinVoucherLine + dcDirection 行内切换 visibleOn + 科目 picker 8 字段快照 + subject 驱动 6 维度 visibleOn + 多币种自动推算 + autoBalance 按钮触发头合计 + xview schema 适配裁决
- **P3 ext 8 域扩展**：logistics/b2b/cs/hr/contract/drp 18 对 Tier 1 + Tier 2 9 对降级 + §17 6 子节：配置对无 cascade 退化 / 三级嵌套弹窗管理 fallback / EstRows≥100 性能策略 / 半只读 action log / 敏感字段脱敏 / hr 域完整 7 对清单

## 12. P1 inventory 3 头行对列集表

inventory 域 3 对头行子表编辑（F4 Phase 2 P1）：

### 12.1 inventory 域列集

| 头实体 | 行实体 | 列集（顺序） | 自动推算 |
|--------|--------|-------------|---------|
| `ErpInvStockMove` | `ErpInvStockMoveLine` | `lineNo` `materialId` `uoMId` `quantity` `unitCost` `totalCost` `currencyId` `sourceLocationId` `destLocationId` `remark`（10 列） | `totalCost = ROUND(quantity × unitCost, 4)` |
| `ErpInvLandedCost` | `ErpInvLandedCostLine` | `lineNo` `costElement` `amount` `apPartnerId` `remark`（5 列退化变体） | 无（无可乘字段） |
| `ErpInvTransferOrder` | `ErpInvTransferOrderLine` | `lineNo` `materialId` `uoMId` `quantity` `batchNo` `remark`（6 列最小集） | 无（仅 quantity 单字段） |

**字段名核实证据**（抽样 `_ErpInvStockMoveLine.xmeta` / `_ErpInvLandedCostLine.xmeta` / `_ErpInvTransferOrderLine.xmeta`）：
- `ErpInvStockMoveLine`：含 `quantity`（propId=7）+ `unitCost`（propId=8）+ `totalCost`（propId=9）+ `currencyId`（propId=10）+ `sourceLocationId`（propId=13）+ `destLocationId`（propId=14）
- `ErpInvLandedCostLine`：含 `costElement`（propId=4，dict=`erp-inv/cost-element`）+ `amount`（propId=5）+ `apPartnerId`（propId=6）；**无 quantity / unitPrice / unitCost 字段**
- `ErpInvTransferOrderLine`：含 `quantity`（propId=7）+ `batchNo`（propId=8）；**无任何成本/金额字段**

### 12.2 退化变体（无可乘字段实体）

当行实体**无可乘字段**（即不存在 `quantity × unitPrice` 或类似乘积关系）时，sub-grid-edit **不引入 onEvent.setValue 自动推算**，仅保留 picker 接线 + 行级校验。

**裁决依据**：
- `ErpInvLandedCostLine`：`amount` 是直接录入的总金额（费用要素 + 应付往来），无乘法派生关系 → 不引入自动推算
- `ErpInvTransferOrderLine`：仅 `quantity` 一个数值字段，无对应单价/金额字段 → 不引入自动推算

**退化变体的写法差异**：
- sub-grid-edit 列集不变（lineNo + 业务字段 + remark）
- 行级校验保留（amount ≥ 0、quantity > 0 等）
- **不写 onEvent.change.actions.setValue 块**
- 头表单 lines cell 不挂头聚合 onEvent（无行级金额可累加）

### 12.3 add 表单嵌入决策（ErpInvLandedCost）

**方案 A（已采纳）**：`<form id="add">` 与 `<form id="edit">` 同构——layout 末尾追加 lines 组 + cells 内嵌 `<cell id="lines">` 子表控件。

**理由**：
- 与 P0 头实体行为一致（P0 头实体 add 表单虽为空 `<form id="add"/>`，但 ErpInvLandedCost 已含业务 add 表单）
- 用户体验流畅——新建时直接录入行，不必先建头再编辑行
- codegen `__save` 端点已支持聚合根 save 嵌套行（inventory 3 头实体沿用相同 ORM 关系模型）

**反例（不采纳方案 B）**：add 表单不嵌入 lines cell，仅 edit/view 嵌入——会导致「先建头再编辑行」的两步流程，与 P0 行为分化。

### 12.4 inventory 头表单 picker 补齐

F4 Phase 1 覆盖 `ErpMdMaterial / ErpMdPartner / ErpMdCurrency / ErpMdSubject` picker 列集；P1 补齐 `ErpMdWarehouse` + `ErpMdLocation` picker（picker.page.yaml 已存在 codegen wrapper，仅在 view.xml 层补 `pick-list` grid + `pick-query` filterForm）：

| Picker | pick-list 列集 | pick-query 筛选字段 |
|--------|---------------|---------------------|
| `ErpMdWarehouse` | `id` `code` `name` `warehouseType` `orgId` `status` | `code(like) | name(like) | warehouseType(eq) | status(eq)` |
| `ErpMdLocation` | `id` `warehouseId` `code` `name` `parentId` `isActive` | `code(like) | name(like) | warehouseId(eq) | isActive(eq)` |

**消费方**：
- StockMove 头表 `sourceWarehouseId` / `destWarehouseId`（→ ErpMdWarehouse）
- StockMove 头表 `sourceLocationId` / `destLocationId`（→ ErpMdLocation，头级字段）
- StockMoveLine 行表 `sourceLocationId` / `destLocationId`（→ ErpMdLocation，行级字段）
- TransferOrder 头表 `fromWarehouseId` / `toWarehouseId` / `inTransitWarehouseId`（→ ErpMdWarehouse）

### 12.5 P1 反模式补充自检

| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 对无可乘字段的 LandedCostLine 强行写 onEvent.setValue | 直接录入 `amount`，仅加 `validations.minimum: 0` |
| 在 ErpMdWarehouse/ErpMdLocation 新建 picker.page.yaml | picker.page.yaml 已存在 codegen wrapper，仅在 view.xml 补 pick-list + pick-query |
| 在 inventory Line view.xml 复用 P0 的 taxRate/amountWithTax 列 | inventory Line 字段异构，按 xmeta 实际字段裁剪列集 |
| add 表单不嵌入 lines cell 强迫两步流程 | add 表单与 edit 表单同构嵌入 lines cell |

### 12.6 P1 实施证据

**实施范围**：
- 3 inventory 头实体 view.xml 改造（`ErpInvStockMove` / `ErpInvLandedCost` / `ErpInvTransferOrder`），头表单 view + edit（+ LandedCost add）追加 lines 组 + `<cell id="lines">` 引用 sub-grid
- 3 inventory Line 实体 view.xml 新增 sub-grid-edit + sub-grid-view（共 6 个新 grid）
- `ErpMdWarehouse` + `ErpMdLocation` picker.page.yaml 补 pick-list + pick-query（picker.page.yaml wrapper 复用 codegen 既有产物）
- 1 个写路径 E2E spec 新建：`tests/e2e/crud/inventory.write.spec.ts`（4 测试）

**写路径 E2E 验证（不可降级）**：
- ErpInvStockMove：__save 含嵌套 `lines:[...]` 持久化 2 行 + 行 totalCost = qty × unitCost = 50 派生验证
- ErpInvLandedCost：__save 含嵌套 `lines:[...]` 持久化 2 行 + 退化变体直接录入 amount/costElement 验证
- ErpInvTransferOrder：__save 含嵌套 `lines:[...]` 持久化 2 行 + 最小列集 quantity/batchNo 验证
- AMIS input-table DOM 验证：ErpInvStockMove 编辑表单含 `.cxd-InputTable` 控件（codegen 展开非降级）

**回归**：`tests/e2e/crud/` 49 测试全绿（45 既有 + 4 新增）；`mvn test` BUILD SUCCESS（含 `ErpAllWebPagesCollectTest` PAGE_ERROR_COUNT=0）。

**P1 范式可推广性**：
- 退化变体规则（§12.2）可推广至 P2/P3 中所有无可乘字段的行实体（如 mfg JobCard 材料行、assets 维护成本行等）
- add 表单嵌入决策（§12.3）可推广至 P2/P3 中所有已有业务 add 表单的头实体
- warehouse/location picker 列集（§12.4）可作为 ext 域类似扁平主数据 picker 的模板

## 13. P2 mfg/assets/projects 3 头行对列集表

P2 mfg/assets/projects 各取 1 对头行子表编辑（F4 Phase 2 P2），延续 P0/P1 范式并扩展「减法变体」（§14）：

### 13.1 P2 域列集

| 头实体 | 行实体 | 列集（顺序） | 自动推算 |
|--------|--------|-------------|---------|
| `ErpMfgWorkOrder` | `ErpMfgWorkOrderLine` | `lineNo` `lineType` `materialId` `uoMId` `plannedQuantity` `actualQuantity` `scrappedQuantity` `sourceWarehouseId` `destWarehouseId` `remark`（10 列） | 无（退化变体；planned/actual/scrapped 三态独立录入，非乘法派生） |
| `ErpAstInventory` | `ErpAstInventoryLine` | `lineNo` `assetId` `categoryId` `bookQuantity` `actualQuantity` `varianceQuantity` `bookValue` `assessedValue` `varianceAmount` `varianceType` `disposition` `remark`（12 列） | `varianceQuantity = actualQuantity - bookQuantity` + `varianceAmount = assessedValue - bookValue`（减法变体，scale=4 HALF_UP） |
| `ErpPrjCostCollection` | `ErpPrjCostCollectionLine` | `lineNo` `costCategory` `sourceBillType` `sourceBillCode` `subjectId` `taskId` `amount` `remark`（8 列） | 无（退化变体；amount 直接录入） |

**字段名核实证据**（实时仓库 ORM 抽样）：
- `ErpMfgWorkOrderLine`（`module-manufacturing/model/app-erp-manufacturing.orm.xml:668-720`）：`lineType`（propId=4，dict=`erp-mfg/work-order-line-type`，OUTPUT/INPUT/BYPRODUCT）+ `materialId`（propId=5）+ `uoMId`（propId=7）+ `plannedQuantity`（propId=8，domain=quantity，scale=4）+ `actualQuantity`（propId=9，scale=4）+ `scrappedQuantity`（propId=10，scale=4）+ `sourceWarehouseId`（propId=11）+ `destWarehouseId`（propId=12）；**无 quantity × standardCost 可乘字段**
- `ErpAstInventoryLine`（`module-assets/model/app-erp-assets.orm.xml:1214-1288`）：`assetId`（propId=5，可空：盘盈行无对应账面卡片）+ `categoryId`（propId=8）+ `bookQuantity`（propId=9，INTEGER）+ `actualQuantity`（propId=10，INTEGER）+ `varianceQuantity`（propId=11，INTEGER）+ `varianceType`（propId=12，dict=`erp-ast/variance-type`）+ `bookValue`（propId=13，domain=amount，scale=4）+ `assessedValue`（propId=14，scale=4）+ `varianceAmount`（propId=15，scale=4）+ `disposition`（propId=16，dict=`erp-ast/inventory-line-disposition`）；**含减法可推算对** `varianceQuantity = actualQuantity - bookQuantity` + `varianceAmount = assessedValue - bookValue`
- `ErpPrjCostCollectionLine`（`module-projects/model/app-erp-projects.orm.xml:532-571`）：`costCategory`（propId=4）+ `sourceBillType`（propId=5）+ `sourceBillCode`（propId=6）+ `subjectId`（propId=7）+ `taskId`（propId=8）+ `amount`（propId=9，domain=amount，scale=4）；**无 quantity × unitPrice 可乘字段**

### 13.2 P2 picker 接线

| Line 列 | 接线 picker | 备注 |
|---------|-------------|------|
| `ErpMfgWorkOrderLine.materialId` | `/erp/md/pages/ErpMdMaterial/picker.page.yaml`（F4 Phase 1） | WorkOrderLine.materialId 可指向任何物料，无需 filter |
| `ErpMfgWorkOrderLine.sourceWarehouseId` / `destWarehouseId` | `/erp/md/pages/ErpMdWarehouse/picker.page.yaml`（F4 P1 inventory 补齐 pick-list + pick-query） | 复用 P1 既有 pick-list |
| `ErpAstInventoryLine.assetId` | `/erp/ast/pages/ErpAstAsset/picker.page.yaml`（F4 Phase 1，pick-list 含 6 业务列非空） | 资产 picker，**无需补齐** |
| `ErpAstInventoryLine.categoryId` | `/erp/ast/pages/ErpAstAssetCategory/picker.page.yaml`（codegen 默认） | 资产类别 picker |
| `ErpPrjCostCollectionLine.subjectId` | `/erp/md/pages/ErpMdSubject/picker.page.yaml`（F4 Phase 1） | 科目 picker |
| `ErpPrjCostCollectionLine.taskId` | `/erp/prj/pages/ErpPrjTask/picker.page.yaml`（codegen wrapper 存在） | 项目任务 picker |

**P2 新补齐 picker**：`ErpPrjProject`（view.xml 补非空 `<grid id="pick-list">` 7 列 + `<form id="pick-query">` 4 字段；picker.page.yaml wrapper 复用 codegen 既有产物），服务 ErpPrjCostCollection 头表 `projectId` 反向追溯。

### 13.3 P2 头表单 lines cell 兼容性裁决

3 头实体 view.xml 经实时仓库核实在嵌入 lines cell 前**均无既有嵌套结构或 tabs 容器**，可直接在 `<form id="view">` + `<form id="edit">` 末尾追加 lines 组：

| 头实体 | 既有 form 结构 | 裁决 |
|--------|---------------|------|
| `ErpMfgWorkOrder` | `_gen/_ErpMfgWorkOrder.view.xml:156,182` 仅 2 `<layout>` 块（view + edit forms），无 tabs 容器；mfg-chain E2E spec 经 GraphQL 驱动不依赖 view.xml 结构 | 方案 A：直接追加 lines cell |
| `ErpAstInventory` | `_gen/_ErpAstInventory.view.xml` 无既有嵌套结构 | 方案 A：直接追加 lines cell |
| `ErpPrjCostCollection` | `_gen/_ErpPrjCostCollection.view.xml` 无既有嵌套结构 | 方案 A：直接追加 lines cell |

## 14. 减法变体扩展范式（varianceQuantity = actualQuantity - bookQuantity）

P0 §5 固化的是**乘法变体**（`amount = quantity × unitPrice`）。P2 引入 **减法变体**：账面/实盘的差异由减法派生，与乘法变体并列：

```
varianceQuantity = actualQuantity - bookQuantity           // 差异数量
varianceAmount   = assessedValue - bookValue               // 差异金额
```

**机制（与 P0 §5 同型）**：行级 `bookQuantity` / `actualQuantity` / `bookValue` / `assessedValue` 列的 `<col>` 内通过 `<gen-control>` 注入 AMIS `input-number` + `onEvent.change` → `setValue` action，在行数据作用域内更新 `varianceQuantity` / `varianceAmount`。精度 scale=4 HALF_UP（对齐 xmeta `<schema domain="amount" precision="20" scale="4"/>`）。

**触发器列**：`actualQuantity` 触发 `varianceQuantity` 推算；`assessedValue` 触发 `varianceAmount` 推算。账面列（`bookQuantity` / `bookValue`）通常由 picker 选资产后从快照填充（编辑态只读），不挂 onEvent；若允许手工修订账面（盘盈调整场景），账面列也挂同型 onEvent 同步差异。

**示例 col 定义**（ErpAstInventoryLine `sub-grid-edit` 内 `actualQuantity` 列）：

```xml
<col id="actualQuantity" mandatory="true">
    <gen-control>
        <c:script><![CDATA[
            return {
                type: 'input-number',
                name: 'actualQuantity',
                required: true,
                step: 1,
                validations: { minimum: 0 },
                validationErrors: { minimum: '实盘数量不能为负' },
                onEvent: {
                    change: {
                        actions: [
                            {
                                actionType: 'setValue',
                                args: {
                                    value: {
                                        varianceQuantity: '${ROUND(actualQuantity - bookQuantity, 4)}'
                                    }
                                }
                            }
                        ]
                    }
                }
            };
        ]]></c:script>
    </gen-control>
</col>
```

`assessedValue` 列同型 onEvent 推算 `varianceAmount = ROUND(assessedValue - bookValue, 4)`。`varianceQuantity` / `varianceAmount` 列设编辑态只读（由推算填充）。

**裁决依据**：
- `ErpAstInventoryLine` ORM 字段 `bookQuantity`/`actualQuantity`/`varianceQuantity` + `bookValue`/`assessedValue`/`varianceAmount` 形成 2 对减法派生关系，业务语义即「实盘 − 账面 = 差异」（资产盘点核心规则）
- 前端实时推算与 P0 §5 乘法变体同型，后端 BizModel 仍可二次校验（不冲突，因 ErpAstInventoryBizModel 无公开行级重算方法）

## 15. ErpAstCip 不适用原因 + ErpAstInventory 替换裁决

### 15.1 ErpAstCip 不适用范式（实时仓库核实证据）

P2 初期草案曾列入 `ErpAstCip ↔ ErpAstCipCostItem` 作为 assets 域头行对。经实时仓库 ORM 核实**该对不适用子表编辑范式**：

- `ErpAstCip.orm.xml` `<relations>` 仅含 4 to-one 关系（`category` / `currency` / `org` / `completedAsset`），**无 `<to-many>` 到 CipCostItem**
- `ErpAstCipCostItem` 经 `cipId` 反向指针 + `ErpAstCipBizModel.addCostItem(cipId, ...)` 单行 RPC API 设计（`ErpAstCipBizModel.java:45,70`），**非聚合根嵌套**
- 设计意图见 `docs/design/assets/cip.md:33,67,87`：CipCostItem 经跨域 hook `cipAssetId` 触发添加，业务流程是「资本化 → 资产转固 → CIP 余额迁移到新资产卡片」，CipCostItem 是 CIP 头的**只读成本明细视图**而非可编辑子表

强行实施需 ORM 修改（增加 `<to-many>` 关系），属保护区域 Non-Goal。

### 15.2 ErpAstInventory 替换裁决

P2 改用 `ErpAstInventory ↔ ErpAstInventoryLine` 作为 assets 域代表头行对：

- `ErpAstInventory.orm.xml` 含标准 `<to-many name="lines" refEntityName="...ErpAstInventoryLine" tagSet="pub,cascade-delete,insertable,updatable">` 关系 ✓
- 业务语义对齐——「资产盘点单（头）+ 多资产盘点行（行）」是标准 1:N 头行结构（每行一个资产或一条盘盈新增项；账面/实盘/差异/处置）
- 含减法自动推算（§14），范式新颖性高于 ErpAstCip，可作为 P3 ext 域类似头行对（如 hr 域薪酬头行、contract 域合同头行）的减法变体模板

### 15.3 P2 范式可推广性

- 减法变体规则（§14）可推广至 P3 中所有含「实盘/账面」「实际/预算」「本币/原币」差异派生关系的头行对
- 「不适用范式裁决」（§15）流程可推广至 P3 中 ORM 缺 `<to-many>` 关系的初判头行对：先核实 ORM 关系，无关系则归 Non-Goal 并记录 successor condition（如「需 ORM 修改后启动」）

## 16. finance 凭证子表变体（ErpFinVoucher ↔ ErpFinVoucherLine）

finance 域 ErpFinVoucher 凭证子表行内编辑（F4 Phase 2 P1 finance successor），是 P0/P1/P2 范式的最高复杂度组合（4 个全新模式 + 1 个新推算变体 + 1 个客户端单边约束 gap + 列数纪录 17 列）：

### 16.1 列集（17 列，突破 P0 8-12 列基线）

| 头实体 | 行实体 | 列集（顺序） | 自动推算 |
|--------|--------|-------------|---------|
| `ErpFinVoucher` | `ErpFinVoucherLine` | `lineNo` `subjectId` `subjectCode` `dcDirection` `debitAmount` `creditAmount` `currencyId` `exchangeRate` `amountSource` `amountFunctional` `partnerId` `departmentId` `projectId` `warehouseId` `materialId` `costCenterId` `memo`（17 列） | `amountSource = debitAmount \| creditAmount`（按 dcDirection 单边派生）+ `amountFunctional = ROUND(amountSource × exchangeRate, 4)` |

**字段名核实证据**（实时仓库 ORM `module-finance/model/app-erp-finance.orm.xml:361-441`）：`ErpFinVoucherLine` 29 列（含 6 辅助核算 FK + 1 businessType dict + 多币种 4 字段 + 科目快照 3 字段）。

### 16.2 dcDirection 行内切换 visibleOn（F7 §8 预冻结表达式）

借方金额 cell `visibleOn="${dcDirection == 'DEBIT'}"`，贷方金额 cell `visibleOn="${dcDirection == 'CREDIT'}"`——切换 dcDirection 时对侧 cell 隐藏，`clearValueOnHidden=true` 自动清空防脏数据提交。

**xview schema 适配裁决**：`<col>` 元素不允许 `clearValueOnHidden` 作为属性（仅 form `<cell>` 允许），故 `clearValueOnHidden` 经 `<gen-control>` 内 AMIS column object 注入（`<col><visibleOn>...</visibleOn><gen-control><c:script>return {type:'input-number', clearValueOnHidden:true, ...}</c:script></gen-control></col>`）。

per §8.3 裁决：**禁止**额外 onEvent.change.setValue 清空对侧金额——`clearValueOnHidden` 已自动处理。

### 16.3 科目 picker onEvent.setValue 8 字段快照（P0 物料快照扩展）

> **Flux 更新注记（2026-08-24，plan `2026-08-24-1147-1`）**：下文示例中的 picker schema 已在实仓 `ErpFinVoucherLine.view.xml` 转换为 flux 格式（`pickerDialog` + `loadAction` + `columns` + `valueKey`/`labelKey`，移除 AMIS 的 `source`/`joinValues`/`extractValue`）；`onEvent.change.actions.setValue` 8 字段快照逻辑**原样保留**。下文代码块保留 AMIS 形态作为模型层语义历史注记，flux 实际形态以实仓 view.xml 为准。

`subjectId` col gen-control 返回 AMIS picker + onEvent.change.actions.setValue，将所选 `ErpMdSubject` 的 8 字段（`subjectCode` + `subjectName` + 6 个 `isAuxiliary*` flag）批量快照进 input-table row scope：

```xml
<col id="subjectId" mandatory="true">
    <gen-control>
        <c:script><![CDATA[
            return {
                type: 'picker',
                name: 'subjectId',
                source: '/erp/md/pages/ErpMdSubject/picker.page.yaml',
                valueField: 'id',
                labelField: 'name',
                joinValues: false,
                extractValue: true,
                onEvent: {
                    change: {
                        actions: [{
                            actionType: 'setValue',
                            args: {
                                value: {
                                    subjectCode: '${event.data.selectedItem ? event.data.selectedItem.code : ""}',
                                    subjectName: '${event.data.selectedItem ? event.data.selectedItem.name : ""}',
                                    isAuxiliaryPartner: '${event.data.selectedItem ? (event.data.selectedItem.isAuxiliaryPartner || 0) : 0}',
                                    // ... 5 more dim flags
                                }
                            }
                        }]
                    }
                }
            };
        ]]></c:script>
    </gen-control>
</col>
```

**机制裁决**：`${selectedOrderLines | map: {...}}` 行映射范式（picker multi-select + 行映射）；本变体是其「单选 + 行内 scope」扩展。AMIS picker change event `event.data.selectedItem` 暴露选中项（`extractValue:true` 保留 value id 提交；selectedItem 经 AMIS 内部 __picker 维护）。

### 16.4 subject 驱动 6 维度 visibleOn（跨实体表达式 + 宽松兜底）

6 辅助维度 col（`partnerId`/`departmentId`/`projectId`/`warehouseId`/`materialId`/`costCenterId`）的 `<visibleOn>` 引用 §16.3 快照的 `isAuxiliary*` flag——科目驱动行内显隐。`materialId` col 引用 `isAuxiliaryProduct`（subject.isAuxiliaryProduct 对应 materialId，非 productId）。

**宽松表达式 graceful degradation**：

```xml
<col id="partnerId">
    <visibleOn>${!subjectId || isAuxiliaryPartner == true}</visibleOn>
</col>
```

- 无科目（`subjectId == null`）：全显（允许先选维度再补科目）
- 有科目 + 快照成功：仅显该科目启用的维度
- 有科目 + 快照失败（picker event.data.selectedItem 不可达）：全显（兜底防「全部隐藏」）

### 16.5 多币种自动推算（P0 §5 乘法变体新应用场景）

`amountFunctional = ROUND(amountSource × exchangeRate, 4)`（scale=4 HALF_UP 对齐 xmeta）。触发器：`amountSource` + `exchangeRate` 双 cell onEvent.change.actions.setValue 推算。`amountSource` 自身由 `debitAmount`/`creditAmount` cell onEvent 派生（按 dcDirection 单边：DEBIT 行 `amountSource = debitAmount`，CREDIT 行 `amountSource = creditAmount`）。

### 16.6 autoBalance 按钮触发头合计刷新（xview schema 限制 + P0/P1 既有行为对齐）

xview.xdef schema 限制 `<cell><view>` 元素仅允许 `<data>` 子节点，**onEvent 不能直接挂到 `<view>` 上**。P0 closure audit 已发现「头聚合 onEvent 在 P0 实际未实施」（plan `2026-07-20-0629-1` Deferred §StockMove 头表单 totalCost 头级聚合）；本变体对齐 P0/P1 既有行为：**头合计 totalDebit/totalCredit 改由 autoBalance 按钮 onClick 触发刷新**（custom script compute + setValue head totals + 平衡末行），实时聚合 onEvent 留待统一对齐 plan successor。

**autoBalance 按钮 gen-control 范式**：

```xml
<cell id="autoBalance" custom="true" notSubmit="true">
    <gen-control>
        <c:script><![CDATA[
            return {
                type: 'button',
                label: '刷新合计 + 借贷自动平衡（差额填入末行）',
                level: 'warning',
                icon: 'fa fa-balance-scale',
                onEvent: {
                    click: {
                        actions: [{
                            actionType: 'custom',
                            script: 'const lines = Array.isArray(event.data.lines) ? event.data.lines.slice() : []; const totalD = lines.reduce((s, l) => s + (Number(l.debitAmount) || 0), 0); const totalC = lines.reduce((s, l) => s + (Number(l.creditAmount) || 0), 0); ... doAction({actionType:"setValue", args:{value:{lines: balancedLines, totalDebit: ..., totalCredit: ...}}});'
                        }]
                    }
                }
            };
        ]]></c:script>
    </gen-control>
</cell>
```

### 16.7 过账按钮 disabledOn + list 平衡状态列

`row-post-button` 含 `<disabledOn>${(Number(totalDebit) || 0) != (Number(totalCredit) || 0)}</disabledOn>` 子节点 + `tooltip` 提示；list grid 新增 `balanceStatus` virtual col（`custom="true"` + gen-control tpl `✓ 平衡 / ✗ 不平衡` label success/danger 着色）。

### 16.8 凭证子表变体反模式自检

| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 在 `<col>` 上加 `clearValueOnHidden="true"` 属性 | `<col>` 内 `<gen-control>` AMIS object 携带 `clearValueOnHidden: true` |
| 在 `<view>` 内嵌 `<onEvent>` 子节点（schema 禁止） | 头合计改由 autoBalance 按钮 onClick custom script 触发，或归统一头聚合对齐 successor |
| subject picker onEvent 清空对侧金额（违反 §8.3） | 仅依赖 clearValueOnHidden 自动处理 |
| materialId col visibleOn 引用 `isAuxiliaryMaterial` | 引用 `isAuxiliaryProduct`（subject 字段名核实，对应 materialId） |
| 行 cell visibleOn 用严格表达式 `${isAuxiliaryPartner == true}` | 宽松 `${!subjectId \|\| isAuxiliaryPartner == true}` 防快照失败时全隐 |
| `<action>` 的 `disabledOn` 写成属性 | `<disabledOn>` 写成子节点（xview schema） |
| grid virtual col（如 balanceStatus）漏写 `custom="true"` | 加 `custom="true"` 否则 codegen 报 `col-not-prop` |

### 16.9 凭证子表变体可推广性

- dcDirection 行内切换范式可推广至任何含「借贷/收付/进出」双向字段的行实体（如 ErpFinReconciliation 行核销方向、ErpFinBankStatement 行收入/支出方向）
- 科目 picker 多字段快照 + subject 驱动维度 visibleOn 范式可推广至任何需要「主数据驱动行内字段动态显隐」的场景（如物料 picker 快照驱动批次/序列号 cell 显隐）
- autoBalance 按钮 custom script 触发头合计刷新范式可推广至任何需要「按钮触发计算 + 多字段写回」的场景（避免 xview schema 限制 onEvent on `<view>`）

## 17. ext 8 域子表变体（P3 扩展）

ext 8 域（logistics/b2b/cs/hr/contract/drp/crm/aps）子表行内编辑收尾，引入 6 个新变体（嵌套子表降级 / 大数据量 / 半只读 action log / 配置型无 cascade 降级 / 敏感字段脱敏 / hr 多 cascade 子表）。

### 17.1 ext 域配置对（无 ORM cascade）的 sub-grid-edit 退化模式

**判定规则**：ext 域中存在「业务上头行结构但 ORM 模型未声明 `<to-many cascade-delete,insertable,updatable>`」的对（P3 经审计识别 9 对）。

**机制裁决**：平台 `__save` mutation 经 codegen 将 `<to-many cascade-delete,insertable,updatable>` 展开为 InputBean 的 `_lines/_items` 字段。**ORM 缺失该关系 → xmeta 无 `lines/items` prop → InputBean 不生成嵌套字段 → `__save` 拒绝嵌套子表**。强行实施需修改 ORM（保护区域 Non-Goal）。

**降级方案（已采纳）**：Tier 2 配置对**不在头表单嵌入 sub-grid-edit**；子表 CRUD 经现有 codegen 默认独立 CRUD 页面管理（每行实体均已有 `main.page.yaml` + list grid + view/edit/add form）。用户操作流程：头表单 CRUD → 单独打开子表 CRUD 页面 → 经 FK 字段（如 `configId`/`scoreId`/`bundleId`）筛选关联行。

**P3 范围内降级的 9 对**：

| 域 | 头实体 | 行实体 | 降级理由 |
|----|--------|--------|---------|
| crm | ErpCrmLeadScoreConfig | ErpCrmLeadScoreConfigLine | ORM 无 cascade + xmeta 无 `lines` prop |
| crm | ErpCrmLeadScore | ErpCrmLeadScoreLine | 同上 |
| crm | ErpCrmBundlePricing | ErpCrmBundlePricingLine | 同上 |
| crm | ErpCrmSequence | ErpCrmSequenceStep | 同上 |
| crm | ErpCrmForecast | ErpCrmForecastLine | 同上 + 业务裁决只读（来源汇总非手工录入） |
| hr | ErpHrSalarySimulation | ErpHrSalarySimulationItemAdjustment | 同上 + 独立 mutation 写入（Explore (d)） |
| b2b | ErpB2bPartnerProfile | ErpB2bPartnerCredential | 同上 + 敏感字段脱敏（网关写入为主） |
| contract | ErpCtRebateAgreement | ErpCtRebateTier | 同上 |
| aps | ErpApsSchedule | ErpApsOperationOrder | 同上 + 操作单为独立聚合根（Deferred） |

**Successor 触发条件**：业务方明确要求头表单内联编辑 + ORM 修改批准后启动。届时按 P0/P1/P2 标准范式（sub-grid-edit + sub-grid-view）接入。

### 17.2 AMIS input-table 二级嵌套可行性结论 + 弹窗管理 fallback

**判定场景**：头 → 行 → 子行三级结构（P3 识别 2 处）：
- `ErpCtContract` → `ErpCtContractLine` → `ErpCtInvoicePlan` + `ErpCtConsumptionLine`（合同 → 合同行 → 开票计划/消耗行）
- `ErpHrSurvey` → `ErpHrSurveyResponse` → `ErpHrSurveyAnswer`（问卷 → 答卷 → 回答明细）

**可行性裁决（基于 codegen 源码分析）**：AMIS input-table 理论上支持 `columns[].type="input-table"` 嵌套，但 Nop view.xml 经 `GenInputTable` codegen 展开嵌套层时依赖外层行 scope 提供外键（`contractLineId` / `responseId`），AMIS 行 scope 跨级传递未在前任一计划验证。三级嵌套额外风险：第二层行 scope 的 `id` 需暴露给第三层 source.data.filter，AMIS 行 scope 传递跨级未验证。

**降级方案（已采纳）**：二级嵌套**不在头表单直接嵌 input-table**。改为「头表单 → 第一层 sub-grid-edit（标准范式）→ 第一层行级独立 CRUD 页面（嵌套第二层 sub-grid-edit）」。

**ErpCtContractLine 的 invoicePlans/consumptionLines 处理**：
- `ErpCtContract` 头表单 → `<cell id="lines">` sub-grid-edit（合同行可内联编辑）+ 二级嵌套经 ErpCtInvoicePlan/ErpCtConsumptionLine view.xml 单独定义 sub-grid-edit/sub-grid-view
- 用户流程：合同表单 → 编辑合同行 → 进入 ErpCtInvoicePlan 独立 CRUD 页面（按 contractLineId 筛选）→ CRUD 开票计划
- 替代方案：未来 F12 page 级 tabs 容器接入时，可在合同行 drawer 内挂 `[管理发票计划]` `[管理消耗]` 弹窗按钮

**ErpHrSurveyResponse 的 answers 处理**：
- `ErpHrSurvey` 头表单 → `<cell id="questions">` + `<cell id="responses">` sub-grid-edit（题目与答卷可内联编辑）
- `ErpHrSurveyAnswer` 的 sub-grid-edit/sub-grid-view 在 ErpHrSurveyAnswer.view.xml 单独定义，供 ErpHrSurveyResponse 独立 CRUD 页面消费
- 用户流程：问卷表单 → 编辑答卷 → 进入 ErpHrSurveyAnswer 独立 CRUD 页面（按 responseId 筛选）→ CRUD 回答明细

**Successor 触发条件**：F12 page 级 tabs/wizard 包装接入时，可补 `[管理子项]` 弹窗按钮（参考 P0 `ErpPurOrder` 的 `[关联入库单]` drawer 范式：`<action id="row-view-receive-button" actionType="drawer"><drawer page="...ref-order.page.yaml"/></action>`）。

### 17.3 大数据量（EstRows ≥ 50）input-table 性能策略

**判定场景**：单头挂多行（estRows ≥ 50）的子表渲染。

**P3 经验样本**：`ErpDrpPlan ↔ ErpDrpLine`（estRows=100）。drp lines 为 DRP 计算结果（系统计算，用户仅可调整 `suggestedQty`），业务上为「read-mostly」。

**机制裁决**：
- **read-only / read-mostly 场景**：直接用 `sub-grid-view`。AMIS input-table view 模式渲染 100 行性能可接受（无内联控件渲染开销，列虚拟化由 AMIS 自动处理）
- **fully-editable 场景 + estRows ≥ 100**：建议引入 AMIS `lazy` 加载（按需拉取行）或前端分页（参考 `<pagination trait="pagination"/>` + 服务端 `__findPage` offset/limit）
- **read-mostly + 单字段可编辑**：采用 disabled-column 范式——sub-grid-view 整体只读，特定列（如 `suggestedQty`）用 `<gen-control>` 注入 `input-number` 允许编辑

**disabled-column 范式示例**（ErpDrpLine sub-grid-view 内 `suggestedQty` 列）：

```xml
<grid id="sub-grid-view" x:prototype="list" editMode="list-view">
    <cols x:override="bounded-merge">
        <col id="lineNo" mandatory="true" ui:number="true"/>
        <col id="materialId"/>
        <!-- 其他列默认 view 模式 -->
        <col id="suggestedQty" ui:number="true">
            <gen-control>
                <c:script><![CDATA[
                    return {
                        type: 'input-number',
                        name: 'suggestedQty',
                        step: 1,
                        validations: { minimum: 0 },
                        validationErrors: { minimum: '建议补货量不能为负' },
                        remark: '系统计算值，可手工覆盖调整'
                    };
                ]]></c:script>
            </gen-control>
        </col>
        <!-- ... -->
    </cols>
</grid>
```

注意：read-only grid 内的单字段编辑需后端有对应的行级 mutation（如 `ErpDrpLine__approveLine`）或经头 `__save` 聚合根更新（drp 走 `approvePlan` 批量 mutation，单字段编辑仅 UX 反馈）。

### 17.4 半只读 action log（cs TicketAction / logistics ShipmentLog）的 sub-grid-view 范式

**判定场景**：ORM 标 `cascade-delete,insertable,updatable` 但业务上由系统/网关/工作流自动生成的子表（action log / webhook log / state transition log）。

**P3 经验样本（2 处）**：
- `logistics ErpLogShipmentLog`：由 `GatewayDispatcher.writeLog()` 在 `IErpLogCarrierGatewayClient` 网关回调时写入（advise/track/cancel/complete_delivery 等），100% 系统生成
- `cs ErpCsTicketAction`：由 `ErpCsCannedResponseBizModel` + `ErpCsCatalogFulfillmentBizModel` + `ErpCsTicketBizModel` 状态迁移时经 `ticketActionBiz.newEntity()` 写入，100% 系统生成

**机制裁决**：ORM 的 `cascade-delete,insertable,updatable` 是为支持头删除时级联清理日志（数据完整性约束），**并非允许前端直接 CRUD**。手工录入会破坏审计完整性（日志应由系统单向追加，不可手工修改/删除）。

**降级方案（已采纳）**：action log 类实体**只用 `sub-grid-view`**（无 sub-grid-edit）。头表单 `<cell id="actions/logs">` 引用 `sub-grid-view`，用户只能查看历史记录，不能新增/编辑/删除。

**sub-grid-view 范式示例**（ErpCsTicketAction）：

```xml
<grid id="sub-grid-view" x:prototype="list" editMode="list-view">
    <cols x:override="bounded-merge">
        <col id="actionType"/>
        <col id="fromStatus"/>
        <col id="toStatus"/>
        <col id="operatorId"/>
        <col id="content"/>
        <col id="createTime" mandatory="true">
            <gen-control>
                <c:script><![CDATA[
                    return { type: 'datetime', format: 'YYYY-MM-DD HH:mm:ss' };
                ]]></c:script>
            </gen-control>
        </col>
    </cols>
</grid>
```

注意：不写 `<grid id="sub-grid-edit">`。头表单 view/edit 两模式均引用 `sub-grid-view`（无新增/删除按钮）。

### 17.5 敏感字段（logistics CarrierConfig.apiKey/apiSecret / b2b PartnerCredential）脱敏规则

**判定场景**：子表行含敏感字段（API 密钥/凭证/证书密码等），不应在 UI 明文显示。

**P3 经验样本**：`ErpLogCarrierConfig` 的 `apiKey` / `apiSecret` / `credentials` 字段。后端 `__findPage` 已对敏感字段做服务端脱敏（见 `TestErpLogCarrierConfigCredentialMasking` 测试用例，返回值替换为 `****`）。

**机制裁决**：sub-grid-edit 内的敏感字段用 `<gen-control>` 注入 AMIS `input-password` 控件（前端显示 `****`，用户输入新值时正常保存，后端 `__save` 接收明文覆盖）。**无需 onEvent 或额外的 mask 逻辑**——后端 `__findPage` 脱敏已保证列表/查看态不暴露明文。

**sub-grid-edit 敏感字段范式示例**（ErpLogCarrierConfig.apiKey）：

```xml
<col id="apiKey">
    <gen-control>
        <c:script><![CDATA[
            return {
                type: 'input-password',
                name: 'apiKey',
                remark: '敏感字段，保存后由后端脱敏返回'
            };
        ]]></c:script>
    </gen-control>
</col>
```

**反模式（不要这样写）**：
- ❌ 在 sub-grid-edit 显示明文（apiKey 用 `input-text`）→ 泄露风险
- ❌ 在前端做 mask 逻辑（onEvent.setValue 替换为 `****`）→ 与后端脱敏重复且会破坏保存路径
- ❌ 在 sub-grid-view 也用 `input-password`（查看态后端已脱敏返回 `****` 字符串，用普通 `text` 显示即可）

### 17.6 hr 域完整清单（7 对子表）+ 嵌套范式

**hr 域 Tier 1 共 7 对**（含原 P2 scope ErpHrTimesheet + ses_07ef7a0b1ffe 独立审计补充 6 对）：

| 头实体 | 行实体 | to-many name | estRows | 变体类型 |
|--------|--------|--------------|---------|---------|
| `ErpHrTimesheet` | `ErpHrTimesheetLine` | `lines` | 20 | 退化变体（无可乘字段，仅 picker + 校验） |
| `ErpHrSurvey` | `ErpHrSurveyQuestion` | `questions` | 20 | 退化变体（题目定义） |
| `ErpHrSurvey` | `ErpHrSurveyResponse` | `responses` | 50 | 退化变体（答卷列表 + 三级嵌套 answers 降级 per §17.2） |
| `ErpHrSurveyResponse` | `ErpHrSurveyAnswer` | `answers` | 20 | 退化变体（回答明细，经独立 CRUD 页面管理） |
| `ErpHrEmployeeAssessment` | `ErpHrAssessmentDetail` | `details` | 30 | 退化变体（评估明细，含 competencyId picker） |
| `ErpHrDevelopmentPlan` | `ErpHrDevelopmentPlanItem` | `items` | 10 | 退化变体（发展计划项，含 competencyId picker + 日期范围校验） |
| `ErpHrCompetency` | `ErpHrCompetencyLevel` | `levels` | 5 | 退化变体（胜任力等级字典） |

**关键裁决**：
- 7 对**均无乘法字段**（无可推算 amount = qty × unitPrice），全部走 P1 §12.2 退化变体规则——不写 onEvent.setValue 自动推算
- ErpHrSurveyResponse.answers 是 hr 域唯一三级嵌套结构，按 §17.2 降级为独立 CRUD 页面管理
- ErpHrAssessmentDetail.competencyId + ErpHrDevelopmentPlanItem.competencyId 共用 `ErpHrCompetency` picker（补齐 pick-list 6 列 + pick-query 4 字段）

**hr 域 picker 接线清单**：
- `materialId` → ErpMdMaterial（F4 P1）
- `employeeId` → ErpMdEmployee（F4 P1）
- `projectId` → ErpPrjProject（F4 P2）
- `taskId` → ErpPrjTask（codegen 默认 wrapper）
- `competencyId` → ErpHrCompetency（补齐 pick-list + pick-query）
- `mentorId` → ErpMdEmployee（F4 P1，复用）

**反模式自检（hr 域专用）**：
- ❌ 对 ErpHrSurveyQuestion 强行写乘法 onEvent（无可乘字段）
- ❌ 在 ErpHrSurvey 头表单直接嵌套 ErpHrSurveyAnswer 的 input-table（违反 §17.2 三级嵌套降级）
- ❌ 漏写 ErpHrCompetency 的 pick-list（行级 competencyId picker 接线失败）
- ✅ hr 域所有 picker 复用全局主数据 picker，无需新建独立 picker.page.yaml

## 18. maintenance 变体（ErpMntVisitTask 简单行 + ErpMntSparePartUsage 嵌套文档渲染裁决）

maintenance 域 F4 child-table-editor（plan `2026-07-23-1145-1`）含两种子表结构，引入**嵌套文档子表的渲染裁决**范式：

### 18.1 列集与变体类型

| 头实体 | 行实体 | to-many name | 变体类型 | 渲染裁决 |
|--------|--------|--------------|---------|---------|
| `ErpMntVisit` | `ErpMntVisitTask` | `tasks` | 退化变体（无可乘字段，picker + dict select） | **sub-grid-edit**（标准 F4 范式，对齐 §13 mfg WorkOrderLine） |
| `ErpMntVisit` | `ErpMntSparePartUsage` | `sparePartUsages` | **嵌套文档**（header code/docStatus/approveStatus/posted + 子集合 lines） | **sub-grid-view 只读**（Phase 0 Decision 候选 a） |
| `ErpMntSparePartUsage` | `ErpMntSparePartUsageLine` | `lines` | 退化变体（quantity × unitCost 可乘但无自动推算 onEvent） | **sub-grid-edit**（SparePartUsage 独立 CRUD 页面，覆盖 successor） |

**ErpMntVisitTask 列集**（sub-grid-edit）：`lineNo` `taskDescription`(500) `status`(dict `erp-mnt/visit-task-status`: PENDING/IN_PROGRESS/COMPLETED/SKIPPED/FAILED) `completedBy`(picker ErpMdEmployee) `completedAt`(datetime) `remark`（6 列）

**ErpMntSparePartUsageLine 列集**（sub-grid-edit，SparePartUsage 独立页面）：`lineNo` `materialId`(picker ErpMdMaterial) `uoMId`(picker ErpMdUoM) `quantity` `unitCost` `amount` `batchNo` `remark`（8 列）

### 18.2 嵌套文档子表渲染裁决（Phase 0 Decision 候选 a）

SparePartUsage 是嵌套文档（有独立审批/过账生命周期：code/docStatus/approveStatus/posted + 子集合 lines），不同于 F4 P0-P3 的简单行子实体。在 Visit 头表单的渲染裁决：

| 候选 | 结论 | 理由 |
|------|------|------|
| (a) **sub-grid-view 只读 + 独立 CRUD/drawer 编辑** | ✅ 采用 | 满足 F4 可见性目标 + 尊重嵌套文档生命周期 + 5 mandatory 头字段经独立 CRUD 编辑表单满足 |
| (b) sub-grid-edit 聚合保存 | ❌ 不可行 | 5 mandatory 头字段（含唯一 code UK 约束 + approveStatus 语义）无法在 Visit form 内隐式/合理填充 |
| (c) wizard-only Step 2 | ❌ 未达成 F4 | 标准 CRUD form 仍无备件可见性 |

**实现**：Visit edit/view form 用 `<cell name="sparePartUsages"><view grid="sub-grid-view"/></cell>`（只读展示 code/warehouseId/totalAmount/docStatus/approveStatus）。SparePartUsage 独立 CRUD 页面补 lines 的 sub-grid-edit/sub-grid-view（覆盖 SparePartUsage→Line successor）。备件消耗创建主路径：wizard Step 2 + 独立 CRUD 页面。

### 18.3 maintenance 域 picker 接线清单

| Line 列 | 接线 picker | 备注 |
|---------|-------------|------|
| `ErpMntVisitTask.completedBy` | `/erp/md/pages/ErpMdEmployee/picker.page.yaml` | 员工 picker（completedBy 无 ORM to-one 关系，需显式 picker gen-control） |
| `ErpMntSparePartUsageLine.materialId` | `/erp/md/pages/ErpMdMaterial/picker.page.yaml` | 物料 picker（F4 P1） |
| `ErpMntSparePartUsageLine.uoMId` | `/erp/md/pages/ErpMdUoM/picker.page.yaml` | 计量单位 picker |

### 18.4 反模式自检（maintenance 域专用）

- ❌ 对 ErpMntVisit 的 sparePartUsages 用 sub-grid-edit（5 mandatory 头字段无法填充，含唯一 code UK 约束）
- ❌ 在 Visit form 内 inline 编辑 SparePartUsage 的 approveStatus/posted（审批/过账轴语义不属于 Visit 头表单）
- ❌ 漏写 ErpMntVisitTask.status 的 dict 绑定（5 值 PENDING/IN_PROGRESS/COMPLETED/SKIPPED/FAILED，非 2 值）
- ✅ 嵌套文档子表用 sub-grid-view 只读 + 独立 CRUD 编辑器覆盖 lines 子表（候选 a）
