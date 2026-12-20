# State Machine 声明式证明校验（.fsm.xml 模型层）

> **定位**：对状态机**业务规则本身**（.fsm.xml 声明模型）做完备性证明校验，与既有 Java Bean 层审计互补。
> **关系**：`state-machine-matrix.md` 审计 Java Bean 实现；本文工具审计声明式模型（模型→实现一致性的实现侧锚点为各 Bean 的 `transitions()` 元数据）。
> **运行方式**：`node tools/check-state-machine-proofs.mjs`（模型目录 `state-machines/`，零依赖，离线运行）。

## 1 检查内容（全部为有限状态空间上的完备判定）

| 类别 | 检查项 | 说明 |
|---|---|---|
| 装载 | xdef 类型化装配 | 宽松 XML 解析（容忍常见语法偏差）→ 按 state-machine.xdef 子集装配：必填、var-name 域、`xdef:unique-attr` 唯一键、csv-set/xjson-map/xpl 域 |
| 表达式 | 真实 AST 解析 | 内置 XLang/JS 子集递归下降解析器（非正则提取），守卫/动作解析失败即 FAIL |
| S1 | 守卫类型 | `when` 顶层必须是布尔型表达式（比较/逻辑运算） |
| S2 | 标识符解析 | 引用的标识符 ∈ 声明 vars ∪ 内建作用域（ctx/entity/…） |
| S3 | 方法白名单 | 方法调用必须命中白名单（跨域副作用按白名单调用约定） |
| S4 | 赋值目标 | 赋值首段必须是声明 var |
| S5 | 状态字面量 | `var == 'X'` 的字符串字面量必须命中已声明状态 id（拦截拼写错误） |
| P0 | id 全局唯一 | `xdef:unique-attr` 复核 |
| P1 | 可达性 | 从 initial 出发所有声明状态可达 |
| P2 | 无死锁 | 每个非终态有出边 |
| P3 | 终态封闭 | final 状态无出边 |
| P4 | 无困局 | 每个状态可达某个终态（业务流程可终结） |
| P5 | 确定性 | 同状态同事件的多条迁移不得全部无守卫（遮蔽检查） |

**证明能力边界**：对有限状态空间，上述穷举检查与 TLC 对相同性质的 model checking **等价**（完备判定）——因此本工具**不需要 SMT 求解器或定理证明器**。TLC（全状态空间时序性质）与 Lean（语义元性质的归纳证明）是可选的进阶验证通道，见 `ai-dev` 相关分析（nop-entropy `ai-dev/analysis/2026-12/2026-12-20b`）。

## 2 已建模业务流（首批 4 个）

| 模型 | 业务流 | 状态/迁移 | 规则来源 |
|---|---|---|---|
| `sal-approval.fsm.xml` | 销售审批轴（全仓 48 列 approveStatus 同模式） | 4 状态 / 6 迁移 / SoD 守卫 | `docs/design/sales/state-machine.md` + `ErpSalOrderApprovalStateMachine` |
| `fin-voucher.fsm.xml` | 凭证过账轴（posted 单调，冲销=新反向单） | 2 状态 / 1 迁移 / 借贷平衡+期间守卫 | `docs/design/finance/state-machine.md` |
| `inv-move.fsm.xml` | 库存移动单轴 | 4 状态 / 3 迁移 / 可用量守卫 | `docs/design/inventory/state-machine.md` |
| `ct-contract.fsm.xml` | 合同生命周期（8 条显式边） | 6 状态 / 8 迁移 | `ErpCtContractStateMachine.java:172-180` |

## 3 使用

```bash
node tools/check-state-machine-proofs.mjs                  # 校验全部模型（CI 接线点）
node tools/check-state-machine-proofs.mjs --self-test      # 故障注入自检（死锁/不可达/守卫类型/未声明标识符）
node tools/check-state-machine-proofs.mjs <dir>            # 指定模型目录
```

CI 接线：`package.json` → `check:state-machine-proofs` / `check:state-machine-proofs:self-test`。

## 4 扩展约定

- 新业务流：在 `state-machines/` 新增 `<domain>-<flow>.fsm.xml`；id/target 使用 var-name（Java 标识符减 `$`，全局唯一）；守卫表达式仅用声明 vars + 白名单方法；业务理由写进 `<description>`。
- 守卫能力边界：仅 XLang 简单表达式子集（字段比较/集合判断/白名单纯函数）。跨域副作用一律声明为白名单对象调用（契约化），复杂编排保留在 Processor 层（见 `docs/analysis/2026-08-06-1000-erp-state-machine-extension-strategy.md` 分层裁决）。
- 时间迁移（`after`）与孤儿事件 lint 需要 fsm 运行时配套，未纳入本工具（登记为后续项）。
