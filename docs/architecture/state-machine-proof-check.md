# State Machine 声明式证明校验（.fsm.xml 模型层）

> **定位**：对状态机**业务规则本身**（.fsm.xml 声明模型）做完备性证明校验，与既有 Java Bean 层审计互补。
> **关系**：`state-machine-matrix.md` 审计 Java Bean 实现；本文工具审计声明式模型（模型→实现一致性的实现侧锚点为各 Bean 的 `transitions()` 元数据）。
> **运行方式**：`node tools/check-state-machine-proofs.mjs`（模型目录 `state-machines/`，零依赖，离线运行）。

## 1 检查内容（有限状态图结构性质，三层判定口径）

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

**证明能力边界**（公开声明口径，权威：nop-app-kms `docs/design/fsm-proof-toolchain.md` §6；来源：kms roadmap WI10 声明修订同步）：control 层五图性质，对图精确；extended 层在变量均为有限域时与显式状态判定一致；其余 unprovable——因此本工具**不需要 SMT 求解器或定理证明器**。TLC（全状态空间时序性质）与 Lean（语义元性质的归纳证明）是可选的进阶验证通道，见 `ai-dev` 相关分析（nop-entropy `ai-dev/analysis/2026-12/2026-12-20b`）。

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

**同族工具链**：task.xdef（业务编排）与 wf.xdef（人工审批执行）的同模式校验器落在 `~/app/nop-app-kms/tools/`（task-check.mjs / wf-check.mjs，含 --self-test，已用 nop-entropy 官方样例验证 ALL PASS）。通用原语（宽松 XML 解析/表达式 AST 解析器/穷举图证明核心 graph-proofs.mjs）沉淀在 `~/app/attractor-guided-engineering-template/tools/`。本仓的编排/审批 DSL 文件落地后，接入对应校验器即可。

## 4 扩展约定

- 新业务流：在 `state-machines/` 新增 `<domain>-<flow>.fsm.xml`；id/target 使用 var-name（Java 标识符减 `$`，全局唯一）；守卫表达式仅用声明 vars + 白名单方法；业务理由写进 `<description>`。
- 守卫能力边界：仅 XLang 简单表达式子集（字段比较/集合判断/白名单纯函数）。跨域副作用一律声明为白名单对象调用（契约化），复杂编排保留在 Processor 层（见 `docs/analysis/2026-08-06-1000-erp-state-machine-extension-strategy.md` 分层裁决）。
- 时间迁移（`after`）与孤儿事件 lint 需要 fsm 运行时配套，未纳入本工具（登记为后续项）。


## 5 全量覆盖结果（105 个实体级 Bean，机械抽取 + 证明校验）

抽取工具：`tools/extract-state-machines.mjs`（解析每个 Bean 的 `transitions()` 元数据 + 常量接口，
机械生成 `state-machines/generated/*.fsm.xml`；`--out` 可覆盖输出目录）。

### 5.1 覆盖总账

| 结果 | 数量 | 说明 |
|---|---|---|
| 抽取并生成模型 | **103** | 经 `check-state-machine-proofs.mjs` 全量校验：**921 项检查通过** |
| 退化 Bean（登记） | **2** | `transitions()` 有意返回空列表（迁移语义由逻辑删除/mutation 承载，Ast/Hr 先例）——空模型即正确表达 |
| 抽取失败 | **0** | 三种变体已支持：4 参数 metadata-only 尾参、`from=null` 初始进入语义、常量接口解析 |

### 5.2 已登记的业务语义发现（6 项，需业务确认而非工具缺陷）

以下发现是机械抽取暴露的**真实业务语义问题**，按"不能表达→记录+替代方案"约定登记：

| 模型 | 发现 | 业务含义 | 建议处置 |
|---|---|---|---|
| `ErpAstInventoryStateMachine` | P4：POSTED/RECONCILING 无终态出路 | 实质终态未被 `isTerminal` 声明（审计已知的"死状态"类别复现） | 业务确认后补 `terminalStatuses` 声明 |
| `ErpAstMaintenanceStateMachine` | P4：COMPLETED/IN_PROGRESS/POSTED 同上 | 同上 | 同上 |
| `ErpQaNonConformanceStateMachine` | P4：RESOLVED 同上 | 同上 | 同上 |
| `ErpB2bEdiDocStateMachine` | P5：ERROR::retry 多条边 | 同源同事件多目标 = 运行时参数化分支 | 见 §5.3 替代 DSL |
| `ErpMfgWorkOrderDocumentStateMachine` | P5：NOT_STARTED::checkAvailability 同上 | 同上 | 同上 |
| `ErpQaInspectionResultStateMachine` | P5：PENDING::recordResult 同上 | 同上 | 同上 |

### 5.3 不能用单一状态机表达的流程与替代 DSL

| 流程类别 | 实例（本仓） | 为什么状态机不够 | 替代 DSL（平台已有，见 §5.4 选型） |
|---|---|---|---|
| 运行时参数化分支 | EDI retry、工单 checkAvailability、质检 recordResult | 目标态由**运行时数据**（检查结果/外部响应）决定，非源状态决定 | ① 声明式：补 `when` 守卫细分（若分支条件可写成字段比较）② 规则引擎：`nop-rule` 决策表（条件→目标态映射）③ 保留 Java Bean（当前形态），登记为证明外 |
| 跨域编排链 | 发货→出库移动→SALES_OUTPUT 凭证；过账流水线；促销重算 | 多实体多状态机的**事务性编排**，单实体状态机无法表达跨域顺序与补偿 | **nop-task**（`/nop/schema/task/task.xdef`，步骤 DAG + retry/allowFailure/persistVars 中断恢复 + choose/if 分支）——见 §5.4 |
| 聚合类守卫 | 信用额度检查（多实体聚合+多策略） | 守卫依赖跨实体聚合计算，本质是**计算规则**而非流程 | `nop-rule` 决策表（条件→动作映射）或 XLang 计算表达式；聚合查询本身留在 dao 层 |
| 人工审批执行 | 审批轴的状态语义已由 fsm 表达；分配/会签/通知/代理是执行机制 | 状态机描述"状态语义"，不描述"人/组织/分配/超时升级" | **nop-wf**（`/nop/schema/wf/wf.xdef`：start/end/step/transition + splitType 并行 + joinStepNames 汇聚 + assignment 组织分配 + on-signal/listener） |
| 纯 mutation 语义 | Ast/Hr 退化 Bean、HR 入离职 | 无状态迁移语义（逻辑删除/mutation 承载） | 空模型登记 DEGENERATE，不需要替代 DSL |

### 5.4 四层 DSL 分工（本节为选型裁定）

| 层 | DSL | 承载内容 | 可证明性（现状与路径） |
|---|---|---|---|
| 业务状态语义 | `.fsm.xml`（state-machine.xdef） | 单据状态、迁移、守卫、动作名 | **已落地**：fsm-check 穷举完备检查（本工具） |
| 跨域业务编排 | **nop-task**（task.xdef） | 跨实体动作链的步骤 DAG：顺序/并行（graphMode）/条件分支（choose/if）/flags、retry（指数退避）、allowFailure（补偿点）、persistVars+saveState（中断恢复）、timeout/throttle | 可静态校验（与 fsm-check 同思路）：DAG 无环、步骤引用存在、retry/timeout 覆盖、allowFailure 与补偿对齐、persist 变量完整性——**可做 task-check 工具，模式照搬本工具** |
| 人工审批执行 | **nop-wf**（wf.xdef） | 审批步骤的人/组织分配（assignment/actorType/deptId）、会签（joinStepNames）、并行拆分（splitType）、信号与事件（on-signal/listener）、超时重试 | 可静态校验：步骤可达性、transition 完备性、孤立步骤——**可做 wf-check，模式照搬** |
| 计算规则 | **nop-rule** 决策表 / XLang 表达式 | 聚合类守卫的条件→动作映射（信用额度、价格策略） | 决策表可做完备性检查（条件覆盖/冲突检测），后续可纳入同框架 |

分工总结：**fsm 管"状态语义"，nop-task 管"自动编排"，nop-wf 管"人工协同"，nop-rule 管"计算规则"**——四者互补而非互相替代；状态机守卫中的跨域副作用一律以白名单对象调用穿透到编排层，保持各层可独立证明。

### 5.4 与 Java Bean 层审计的合并结论

- Java Bean 矩阵审计（`state-machine-coverage-check.py`）：105 Bean 结构合规，0 findings。
- 声明模型层（本工具）：103 模型 921 项检查通过；6 项业务语义发现已登记（§5.2），3 个流程类别已给出替代 DSL 方案（§5.3）。
- **合并结论**：核心业务逻辑的**状态迁移语义**已 100% 覆盖（103 建模 + 2 退化登记）；不可表达部分（编排/聚合/参数化分支）均有明确边界与替代方案。整体 ERP 状态机设计的合理性在该证据集上成立；§5.2 的 6 项需业务确认后闭环。
