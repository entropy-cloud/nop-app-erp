# 配置面：业务开关参数（feature-flags）

> 归属：[erp-impl-guide/README.md](README.md)。机制权威：各域 `ErpXxxConstants.java`（参数名、默认值、出处注释）与消费它的 Processor。配套开发手段见 `../erp-dev-guide/README.md`。

## 机制

各域服务以 config key 声明业务开关（`erp-*-service/src/main/java/app/erp/*/service/` 下 `ErpXxxConstants.java`，常量注释携带默认值与决策出处），经 application.yaml 或 NopSysVariable 生效，部分支持运行时调参。

**常用于吸收的需求类别**：管控强度分级、合规门禁豁免、算法选择、流程编排开关、运行时调参。

## 配置步骤

1. 确认参数存在与语义：读 `ErpXxxConstants` 常量注释与消费方 Processor（本目录速查表给出权威出处示例）。
2. 在目标环境 application.yaml（或 NopSysVariable）设值。
3. 按各参数行的"验证"列确认生效。
4. 记录到客户交付档案（参数名、设值、决策理由）。

## 库存域（erp-inv）

出处：`module-inventory/erp-inv-service/.../service/ErpInvConstants.java` <!-- doc-ref: example reason="缩略显示路径，非字面路径" -->

| 参数 | 作用 | 默认 | 典型场景 | 验证 |
|---|---|---|---|---|
| `erp-inv.allow-negative-stock` | 负库存放行（**效期守卫明确优先于本开关**，注释 RC-R1.20） | 关 | 小商品流通客户放开负库存 | 超发一笔，观察拦截/放行 |
| `erp-inv.batch-expiry-check-enabled` | 批次效期拦截 | 开 | 食品/医药必开 | 用临期批次出库 |
| `erp-inv.costing-enabled` | 成本引擎总开关 | 开 | 贸易轻部署可关 | 出入库后查余额层 |
| `erp-inv.default-cost-method` | 默认成本方法 | MOVING_AVERAGE | 按行业选加权/FIFO/标准/批次等 7 种之一 | 出库单成本取值 |
| `erp-inv.standard-cost-ppv-enabled` / `erp-inv.standard-cost-fallback-to-material-master` | 标准成本差异与物料主数据回退口径 | — | 制造客户标准成本方案 | 差异凭证生成 |
| `erp-inv.concurrent-deduct-max-retry`（默认 5）+ 退避毫秒 | 并发扣减重试 | 5 | 高并发仓库 | 并发出库压测（可经 NopSysVariable 运行时上调） |
| `erp-inv.ownership-tracking-enabled` / `erp-inv.vmi-auto-generate-ap` | VMI/代管跟踪（关闭时行为逐字节不变）与自动应付 | 关 | VMI 业务客户 | 代管收发与应付联动 |
| `erp-inv.trace-chain-enabled` / `erp-inv.trace-chain-max-depth` | 追溯链开关与深度 | — | 召回追溯场景 | 正/反向追溯查询 |

## 销售域（erp-sal）

出处：`module-sales/erp-sal-service/...`（`CreditLimitChecker.java` 与挂接 Processor）

| 参数 | 作用 | 默认 | 典型场景 | 验证 |
|---|---|---|---|---|
| `erp-sal.credit-check-level` | 信用检查分级（不检查→软提醒→硬拦截） | — | 信用政策落地 | 超额订单保存（软：警告；硬：拦截） |
| `erp-sal.credit-check-on-delivery` / `on-invoice` | 信用检查挂接点：发货 / 开票 | — | 控制点前移或后移 | 对应单据保存时触发（现成测试参照 `TestErpSalCreditHoldOnDelivery` / `TestErpSalCreditHoldOnInvoice`） |
| `erp-sal.credit-check-include-ar` / `ar-fallback` | 应收并入信用占用与回退口径 | — | 信用占用口径调整 | 信用额度试算 |
| `erp-sal.credit-notify-enabled` | 信用提醒通知 | — | 软管控客户 | 通知触达（参照 `TestErpSalCreditNotify`） |
| `erp-sal.auto-pricing-on-save` / `erp-sal.pricing-rule-stack-default` | 自动定价与默认定价规则栈 | — | 价格政策落地 | 订单保存价自动带出 |
| `erp-sal.return-approval-required` / `return-cost-method` / `return-reason-required` | 退货流程强度与退货成本口径 | — | 退货管控政策 | 退货单流程走查 |
| `erp-sal.ct-discount-enabled` | 合同折扣 | — | 大客户合同价 | 合同价带出 |
| `erp-sal.order-availability-check-level` | 可用量检查分级 | — | 现货/期货策略 | 超可用量下单 |

## 财务域（erp-fin）

出处：`module-finance/erp-fin-service/...`

| 参数 | 作用 | 典型场景 | 验证 |
|---|---|---|---|
| `erp-fin.allow-over-reconcile` | 超额核销放行 | 收付与发票金额容差政策 | 超额核销一笔 |
| `erp-fin.ar-ap-auto-recon-cron` | 自动核销排程 | 夜间批量核销 | 触发后核销单生成 |
| `erp-fin.ar-aging-base` / `erp-fin.ap-aging-base` | 账龄基准 | 账龄口径按客户财务制度 | 账龄报表抽样 |
| `erp-fin.annual-close-enabled` | 年结开关 | 是否启用年度关账 | 期末结账流程 |
| `erp-fin.cost-adjust-approval` | 成本调整是否需审批 | 成本调整内控 | 成本调整单审批 |
| `erp-fin.ap-doc-pipeline-enabled`（含置信阈值/限流/PDF 页数一族） | 应付单据 OCR 管道 | 发票自动化识别 | 识别-入库-置信阈值拦截 |

## 升级影响

无（参数名与语义属产品契约面；基线升级后重跑验证即可）。若升级后某参数改名/移除，交付档案中的参数记录即是对账清单。
