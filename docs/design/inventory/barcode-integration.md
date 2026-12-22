<!-- timeliness: allow reason="规范性机制文档内嵌 gotcha/演进时间线，与机制正文强耦合；历史条目经 WI17 盘点豁免，时间线正文不可迁移（迁移会断开机制上下文）" -->
# 条码/PDA 集成（Barcode Integration）

## 目的

设计条码扫描与 PDA 移动终端在 ERP 各环节的应用：收料、上架、拣货、发货、盘点、领料、质检。条码是连接实物与系统数据的桥梁，PDA 是现场作业的实时交互终端。

## 边界

- 本模块负责：条码规则配置、条码标签打印（SKU/批次/序列号/库位）、PDA 移动终端操作界面（收货/上架/拣货/发货/盘点/移库）、与 inventory/manufacturing/quality 各域的实时交互。
- 本模块不负责：RFID 硬件驱动（适配层由 PDA 厂商 SDK 提供）；条码打印硬件驱动（驱动由打印机厂商提供）。

## 设计依据

> 参考 AureusERP `barcode` 插件（12 PHP 文件）+ WMES PDA 扫码方案。

## 条码体系

### 支持的条码类型

| 条码类型 | 编码规则 | 用途 |
|---------|---------|------|
| SKU 条码 | EAN-13 / UPC-A / 内部编码 | 商品唯一标识，收/发/盘通用 |
| 批次条码 | 前缀(2) + 物料编码 + 批次号 + 日期 | 批次追溯，收货时打印 |
| 序列号条码 | 序列号规则（128码） | 单品追踪，出/入库扫码 |
| 库位条码 | 仓库编码 + 区域 + 排 + 列 + 层 | 上架/拣货定位 |
| 单据条码 | 单号（128码） | 快速调出业务单据 |
| 托盘/容器码 | 生成唯一码 | 批量移动/装车 |

### 条码生成规则

通过 nop-sys 序列号引擎配置（`ErpSysDocNumberRule`），按 `billType` + `orgId` 生成条码字符串：
- `{SKU_CODE}` — 物料编码
- `{BATCH_NO}` — 批次号
- `{SERIAL_NO}` — 序列号
- `{LOCATION_CODE}` — 库位号
- `{DOC_CODE}` — 单据号

## PDA 功能场景

### 1. 收货（Purchase Receive）

```
PDA 扫码收货流程：
  1. 采购员扫描采购单条码 → PDA 显示待收明细
  2. 扫描 SKU + 批次（逐件或批量输入数量）
  3. 扫描目标库位（自动推荐，可改）
  4. 提交 → 调用 IErpInvStockMoveBiz 生成入库移动单
```

### 2. 上架（Putaway）

```
PDA 上架流程：
  1. 扫描收货后的托盘/容器码
  2. PDA 推荐上架库位（按 ABC 分类/周转率）
  3. 扫描目标库位确认
  4. 提交 → 更新 StockBalance 库位
```

### 3. 拣货（Picking）

```
PDA 拣货流程：
  1. 扫描出库单/波次码 → PDA 显示拣货清单
  2. 逐件/逐箱扫描 SKU + 批次
  3. 扫描来源库位（校验 FIFO/FEFO）
  4. 提交 → 调用 IErpInvStockMoveBiz 生成出库移动单
```

### 4. 发货（Shipping）

```
PDA 发货流程：
  1. 扫描装车单/运单号
  2. 逐件扫描已拣货物确认装车
  3. 打印发货标签/运单
  4. 提交 → 出库单状态→DONE
```

### 5. 盘点（Stock Count）

```
PDA 盘点流程：
  1. 选择/扫描盘点单 → PDA 加载盘点列表
  2. 扫描 SKU + 库位 → 输入实盘数量
  3. 差异实时显示
  4. 提交 → 生成盘点差异移动单
```

### 6. 领料/退料（Manufacturing）

```
PDA 领料流程：
  1. 扫描工单条码 → PDA 显示 BOM 物料清单
  2. 扫描 SKU + 批次 → 扫描库位
  3. 提交 → 生成领料出库移动单

PDA 退料流程：
  1. 扫描工单条码 → 扫描退料 SKU
  2. 输入数量 → 扫描目标库位
  3. 提交 → 生成退料入库移动单
```

### 7. 质检采样（Quality）

```
PDA 质检流程：
  1. 扫描质检单条码 → 加载检验项目
  2. 录入实测值（直接输入或扫描）
  3. 判定 ACCEPTED/REJECTED
  4. 提交 → 回写质检结果
```

## 技术架构

```
┌─────────────────────────────────────────┐
│            PDA / 移动终端                 │
│  (Android/iOS/专用PDA)                   │
│  ┌────────────────────────────────┐      │
│  │  PDA App / H5 PWA / 微信小程序  │      │
│  │  扫描引擎（ZXing/原生SDK）     │      │
│  │  离线缓存（弱网可用）          │      │
│  └──────────────┬─────────────────┘      │
└─────────────────┼────────────────────────┘
                  │ REST API / WebSocket
┌─────────────────┼────────────────────────┐
│  nop-app-erp   ▼                         │
│  ┌────────────────────────────────────┐  │
│  │  BarcodeService（条码解析路由）    │  │
│  │  按条码规则识别类型 → 分发处理器   │  │
│  │  ┌──────────┬──────────┬────────┐ │  │
│  │  │ SKU解析  │ 批次解析 │ 位置解析│ │  │
│  │  └──────────┴──────────┴────────┘ │  │
│  └────────────────────────────────────┘  │
│  ┌────────────────────────────────────┐  │
│  │  各域 I*Biz 接口                   │  │
│  │  IErpInvStockMoveBiz               │  │
│  │  IErpSalDeliveryBiz                │  │
│  │  IErpMfgWorkOrderBiz               │  │
│  │  IErpQaInspectionBiz               │  │
│  └────────────────────────────────────┘  │
└──────────────────────────────────────────┘
```

## 跨域协作

| 对端 | 协作方式 |
|------|---------|
| inventory/StockMove | PDA 收货/发货/盘点调用 IErpInvStockMoveBiz |
| inventory/StockCount | PDA 盘点提交差异 |
| manufacturing/WorkOrder | PDA 领料/退料/完工扫描 |
| quality/Inspection | PDA 质检结果提交 |

## 配置点

| 配置项 | 默认值 | 说明 |
|--------|--------|------|
| `erp-inv.barcode-enabled` | true | 是否启用条码扫描功能 |
| `erp-inv.barcode-sku-format` | EAN13 | SKU 条码格式 |
| `erp-inv.barcode-auto-print-on-receive` | true | 收货时是否自动打印批次/序列号标签 |
| `erp-inv.pda-require-location-scan` | true | PDA 操作是否强制扫描库位 |

## 反模式警示

- ⛔ **条码规则硬编码**——不同行业条码格式不同（零售 EAN13 / 物流 128码 / 医药监管码），必须通过配置管理。
- ⛔ **PDA 同步阻塞**——PDA 操作应支持离线队列（先操作后同步），不依赖实时网络。
- ⛔ **条码替代业务单据号**——条码是实物标识符，业务单据号是系统标识符，两者共存。


## 实现状态（USC-05，plan `2026-10-01-0930-1`，2026-10-01）

**已实现（v1，商贸/制造档 Must）**：
- 条码解析路由入口 `ErpInvBarcodeBizModel.resolveBarcode(code, locationCode?)`（module-inventory/erp-inv-service，BizObj `ErpInvBarcode`）：SKU-first 解析（SKU 码委托 barcode 列 example 查询 → 单据号三类直查（pur receive/mfg material issue/inv stock take）+ 发货单 Class.forName 反射直查（inv→sal DAG 违规禁 pom 依赖）→ 库位 code 查询）。4 配置键接线进 `ErpInvConstants`（barcode-enabled 门控 / sku-format EAN13 校验 / auto-print-on-receive 显式 WARN no-op / pda-require-location-scan STOCK_TAKE 分支 locationCode 必填）。
- PDA 作业面代表页：`module-inventory/erp-inv-web/src/main/resources/_vfs/erp/inv/pages/pda-stock-take/main.page.yaml`（盘点场景——表单式，规避窄屏网格行定位 residual；场景 5「扫 SKU+库位→输实盘数量」）。**v2（plan 2026-10-05-0400-2）**：页面重构为真实作业闭环——扫/输盘点单编号（takeCode，服务端按 code 解析）→ 扫/输 SKU 条码与库位 → 实盘数量 → `ErpInvStockTakeLine__scanSave` 单往返落行（服务端派生 materialId/uoMId[SKU 行]、bookQuantity[StockBalance 落行时点快照，无余额行=0 全量盘点口径]、differenceQuantity=actual−book、lineNo[max+1 新行语义]）；守卫：barcode-enabled 总开关 / 盘点单 docStatus==CONFIRMED 作业窗口 / 库位按 pda-require-location-scan 必填 + 仓库归属校验。前端接线按 flux 原生 Action Algebra + `/r/` 直发（`docs/architecture/flux-integration-gotchas.md` G-002 URL 形态规则；初版 AMIS 风格接线在 flux 运行期惰性——同 G-002）。
- 索引：`IDX_MD_MATERIAL_SKU_BARCODE`（plan 2026-10-05-0400-5，orm 保护区双批准 GRANT）——扫码热路径第一跳（resolveSku/findSkuByBarcode/scanSave SKU 解析三条查询路径同受益）由全表扫变索引点查；DB 唯一键仍归 md 域 Deferred G1（应用层门控 sku-barcode-unique 默认 TRUE 承载唯一性）。
- 测试：`TestErpInvBarcodeResolve`（JUnit 7 场景：pur/mfg/take 单号解析+SKU 委托+LOCATION 主解析+双门控+unresolved 拒绝）；`TestErpInvStockTakeLineScanSave`（JUnit 8 场景：happy path 派生字段/新行递增/StockBalance 快照/DRAFT 拒绝/未知 SKU/仓库不匹配/缺库位门控/takeCode 解析路径）；E2E `pda-stock-take.mobile.spec.ts`（双视口表单冒烟 + **真实点击保存链**：选/输单号→扫字段→保存→confirm→`/r/` 请求→落行派生字段断言→cleanup）。
- 档位：商贸档/制造档 Must（随 inventory 模块组装）；纯财务轻部署不组装 inventory 模块则本面不装配。

**残量（设计在册本期不实现，统一触发条件=仓储客户 PDA 部署点名对应场景/码型）**：批次/序列号/托盘码解析（ORM 加列前置）；标签打印子系统（auto-print 键已接线 WARN no-op）；上架库位推荐（ABC/周转率）；FIFO/FEFO 扫码校验；PDA 离线队列（反模式缓做）；拣货场景落点（PickingOrderBiz 需补 mutation）；质检采样扫码（qa 域联动）；库位复合码（v1 以 code 约定解析，设计反模式条款支持）；条码生成（ErpSysDocNumberRule 纯设计）。场景/码型 × 交付面逐项对账表见 plan Deferred 节。
