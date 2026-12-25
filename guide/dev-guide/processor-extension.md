# 手段 D：Processor / protected step 派生覆盖（processor-extension）

> 归属：[[erp-dev-guide/README.md](README.md)](README.md)。契约权威：`../../docs/architecture/processor-extension-pattern.md`；编排取舍：`../../docs/architecture/service-layer-orchestration.md`；per-mutation 豁免登记：`processor-per-mutation-exemption-registry.md`。

## 适用

复杂业务逻辑无法用模型表达、且需要**按客户/行业覆盖单步实现**的场景。流程骨架（Facade 编排）不动，只替换单个步骤的实现。

## 机制

- Facade + Processor 两层结构：xbiz 动作经 `inject('...Processor')` 委派到 Java Processor（如 `app/erp/sal/service/processor/ErpSalOrderApproveProcessor.java`）。
- 关键步骤标记为 **protected**；定制方通过**派生 bean 同名覆盖**替换该步骤实现（bean id 与基线一致，经 beans delta 或扩展工程装配覆盖）。
- per-mutation Processor 子类模式：每个 mutation 一个 Processor 子类，覆盖粒度细、冲突面小。

## 步骤

1. 读 `processor-extension-pattern.md`，确认目标步骤是 protected（非 protected 步骤不得覆盖）。
2. 在定制工程/delta 中写基线 Processor 的派生类，覆写 protected 步骤。
3. 用同名 bean id 注册派生实现。
4. 回归：定制场景 + 基线场景（其余步骤行为必须不变）。

## 典型业务挂接点（本仓实证）

- 信用检查：`CreditLimitChecker.java` 挂 `ErpSalOrderProcessor` / `ErpSalDeliveryProcessor` / `ErpSalInvoiceProcessor`（下单/发货/开票三处）。
- 三单匹配：`ThreeWayMatcher.java`（订单-接收-发票数量金额匹配）。
- 成本引擎策略：`costing/` 下 `CostMethodResolver` + 各 Strategy（物料→账套→全局三级解析，本身已可配）。
- 退货退款编排：`ReturnRefundOrchestrator.java`。

## 与状态机 Bean Delta 的分工

- 只换**固定迁移边/终态分类** → Delta 同名 `ErpXxxStateMachine` Bean（delta-customization.md）。
- 换**单步业务实现** → 本手段（per-mutation Processor 覆盖）。

## 升级影响

同名 bean 覆盖依赖基线 Processor 的签名与步骤结构；基线升级若重构了 Processor，需回归定制子类。交付档案记录被覆盖的 bean id 与基线版本。
