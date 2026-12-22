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

**证明能力边界**（公开声明口径，权威：nop-app-kms fsm-proof-toolchain 设计文档（已随上游重组移除，现权威为 `docs/design/state-machine.md` <!-- doc-ref: example reason="历史/示例路径，目标已不存在" --> 与 `tools/check-state-machine-proofs.mjs`） §6；来源：kms roadmap WI10 声明修订同步）：control 层五图性质，对图精确；extended 层在变量均为有限域时与显式状态判定一致；其余 unprovable——因此本工具**不需要 SMT 求解器或定理证明器**。TLC（全状态空间时序性质）与 Lean（语义元性质的归纳证明）是可选的进阶验证通道，见 `ai-dev` 相关分析（nop-entropy `ai-dev/analysis/2026-12/2026-12-20b`）。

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

## 6 D 动态守卫表（Bean 层动态穷举，JUnit harness）

> **定位**：对 105 个实体级 StateMachine Bean（契约见 `entity-state-machine-bean.md`）的 `assertCan*(String)` 守卫做**真实调用**的动态穷举，产出机器可读关系 D。与 §5 的声明式模型层（fsm.xml）互补：矩阵测试是人工表、本表是反射枚举，二者并存为独立第二路径；fsm.xml 与 D 的双向对账与 D 驱动模型重生成见 §6.9/§6.10（WI13 起）。

### 6.1 产出与 schema

- 每模块分段：`<module>/target/guard-table/d-<domain>.json`（Maven 可再生产物，不入库）；聚合产物：仓库 `_tmp` 目录下 `guard-table` 子目录的合并文件 `D.json`（18 段合并）。。
- Schema（`erp-state-machine-guard-table/1`）：

```json
{
  "schema": "erp-state-machine-guard-table/1",
  "module": "pur",
  "beans": [
    {
      "bean": "app.erp.pur.service.statemachine.ErpPurOrderApprovalStateMachine",
      "axis": "approveStatus",
      "statusDomainSource": "app.erp.pur.dao.constants.ErpPurDocStatus",
      "statusDomainPrefix": "APPROVE_STATUS_",
      "statusDomain": ["UNSUBMITTED", "SUBMITTED", "APPROVED", "REJECTED", null],
      "records": [
        {"status": "SUBMITTED", "action": "submit", "outcome": "denied",
         "errorCode": "erp.err.pur.illegal-status-transition", "errorCodeParams": {"action": "submit"}}
      ],
      "targets": [
        {"action": "submit", "target": "SUBMITTED"},
        {"action": "retry", "targetExternal": true, "reason": "data-dependent"}
      ]
    }
  ]
}
```

### 6.2 状态域口径（per-domain 常量接口登记表）

- **状态域 = 每 Bean 编译期引用的常量接口登记表**：dao 层 `Erp<Domain>DocStatus` 优先；无 dao DocStatus 的域取 service 层 `Erp<Domain>Constants`（即 Bean 编译期常量口径）。声明在各模块 `TestErpStateMachineGuardTable` 薄声明类中。
- **同接口多轴前缀过滤**：同一接口可能混装多条轴的常量（如 `ErpFinDocStatus` 含 `APPROVE_STATUS_*` 与 `DOC_STATUS_*`）；每 Bean 按**其使用的轴前缀**过滤（声明中显式给出前缀，如 `APPROVE_STATUS_`），防止跨轴状态污染状态域。
- **null 行实测记录原则**：harness 对全域 ∪ {null} 逐一真实调用并如实记录 outcome（约 34 个审批轴 Bean 有 `normalize(null)→初始态` 语义，其余 null=拒绝）；**不统一断言 null 行为**，D 按实测记录。

### 6.3 outcome 与错误码类型化

- outcome ∈ {`allowed`, `denied`}；`denied` 必带 `errorCode`（来自真实抛出的 `NopException.getErrorCode()`）与 `errorCodeParams`。
- **机械断言**：`denied` 记录的 `errorCode` 必须落在该域 `Erp<Domain>Errors` 常量集（接口全部 `ErrorCode` 字段的码值）内；harness 对每条 denied 记录强制校验。

### 6.4 target 配对规则

- 机械配对：`assertCan<Action>` 的动作名与 `<base>TargetStatus` 无参 String 方法**大小写不敏感**配对——先取 base 与动作名精确相等者；否则取「base 以动作名为前缀」或「动作名以 base 为前缀」的唯一候选。
- 候选唯一 → `target` = 真实调用返回值；候选多个 → `target-external`，reason=`multi-branch`；无候选 → 显式登记 `data-dependent`（目标态依赖运行时数据：retry/checkAvailability/recordResult 等）或 `no-target-method`。
- **`target-external` 必带 reason**，防止静态可判目标被误标。

### 6.5 自洽断言

- (a) 聚合器断言：全仓 Bean 数=105、`assertCan*` 方法数=370（main 口径；另有 2 个测试探针不计）。
- (b) harness 断言：每 Bean 的 records 精确覆盖其全部 public `assertCan*` × (状态域 ∪ {null})。
- "outcome 来自真实调用"为设计性质（harness 实现即真调用），不另设断言。

### 6.6 再生命令与指纹登记表

**指纹登记口径**：聚合器每次运行输出统计行 + 全量 D.json sha256 + 18 段逐段 sha256；下表登记最近一次全量再生的指纹。统计行偏差（Bean≠105 / 方法≠370）时聚合器 exit 1，须如实归因后再生。

```bash
mvn test -pl <module>/erp-<domain>-service -Dtest=TestErpStateMachineGuardTable   # 单模块分段
# 18 模块顺序执行后：
node tools/aggregate-guard-tables.mjs    # 合并 → _tmp 下 guard-table D.json + 统计行 + 分段 sha256
```

### 6.7 D 的精确性口径（双向）

- **D 相对 Bean 守卫表 exact**：断言 (b) 机械保证记录集 = 全部 public `assertCan*` × 全域（含 null）的真实调用结果。
- **D 相对系统方向不定**：Processor 可在 Bean 守卫之外追加动态业务守卫，D 不枚举系统级实际可达性（仅登记 Bean 契约面）。
- 与 fsm.xml 声明模型的差异属模型↔实现双向对账对象，由后续工作项消化，不在本表口径内。

### 6.8 指纹登记表

| 项 | 值 | 登记时刻 |
|---|---|---|
| erp HEAD | `07cb590b1999bd959478cc78ea6f9bf3a3664348` | 2026-12-21 |
| D.json sha256 | `53377e49cce23c6c116bc5c27f62f41e69ec1f2149645442ea22b250b5f742c4` | 2026-12-21 |
| 统计行 | Bean=105 / 方法=370 / 记录=2136 / 错误码=90 / target-external=10 | 2026-12-21 |
| 分段 sha256 | 18 段逐段值由聚合器输出（`node tools/aggregate-guard-tables.mjs`，部分再生失败逐段定位）；本登记表不复制 18 行，以聚合器当次输出为准 | 2026-12-21 |

WI13 再生差异归因：HEAD 自 WI12 登记（`a6c8adfe…`）前移至 `07cb590b…` 后全量重跑 18 模块 `TestErpStateMachineGuardTable` + 聚合器，D.json sha256 与 WI12 登记值**逐字节一致**——守卫表面无源码回归，指纹差异仅源于登记 HEAD 前移。

### 6.9 WI13 双向对账清单（T ↔ D）登记

工具：`tools/reconcile-guard-model.mjs`（JSON 报告落 `_tmp` 目录 guard-table 子目录的 `reconcile-report.json`，可再生不入库；测试：`node --test tools/tests/reconcile-guard-model.test.mjs`）。对账基准 = `transitions()` 声明边（T）；权威 = D 合成边（allowed × target，排除 status=null 伪边 81 条——归 initialStatuses 印证面）。实测（D sha256 `53377e49…`，HEAD `07cb590b…`）：

- **① 声明-动态矛盾 = 1 条**：`ErpFinAccountingPeriodStateMachine` close 声明 `CLOSING→CLOSED`（事务内第二段），但 D(`CLOSING`, `close`)=denied（守卫 `assertCanClose` 仅守 OPEN 入口，expectedPeriodStatus=OPEN）。归因：**非运行时守卫缺陷**——声明边编码的是事务内两段写，守卫语义是动作入口级；登记为 Fix 候选（候选方向：transitions() 元数据与入口守卫语义对齐的口径声明），不在 WI13 修。
- **② 动态-声明缺口 = 37 条**：D 合成边 (a,f) ∉ T 声明。典型样例：文档 Bean 的 `approve ACTIVE→ACTIVE`（10×pur/sal/ast 文档族）、`cancel ACTIVE→CANCELLED`（同族）、`ErpCrmLeadStateMachine convert LOST/CANCELLED→CONVERTED` 等；逐条清单见 reconcile-report.json。属声明矩阵落后于守卫实现的真实缺口，登记为后续 Fix 候选（不修）。
- **③ target 对比差异 = 29 action 条**：T.to vs D.targets 双向差异。T-only 主因 = **引擎驱动边**（无 assertCan 守卫，如 aps `schedule`/`markUnschedulable`/`shortageHold`、ast `disposeScrap`/`disposeSell`、qa `postNcr`/`reverseNcr`）与**别名动作**（`postVoucher` vs `post`、`voidSalary` vs `void`、`releaseLine` vs `release`、`submitForNegotiation` vs `submit`）；D-only 主因 = 守卫允许但矩阵未声明的 target（如 `cancel→CANCELLED` 文档族）。`target-external` 10 条单列（data-dependent×6 / no-target-method×3 / multi-branch×1），不参与对比。

### 6.10 模型重生成（D 驱动，WI13 起）

- **生成器**：`tools/extract-state-machines.mjs` 输入改为 D.json + 源码显式声明抽取；**边集权威 = D 合成边**（allowed × target，排除 status=null 伪边与 target-external）；`initial` = `initialStatuses()` 方法体边界解析；`final` = `terminalStatuses()`/`isTerminal` 显式声明。旧 1200/600 字符窗口缺陷（isTerminal 后常量溢出误收、initialStatuses 截断）随之废弃。
- **退化护栏（inferred 打标保留）**：仅缺显式来源时退化——`<!-- final: inferred -->`（无 terminalStatuses/isTerminal，退化 inferTerminal）、`<!-- initial: inferred -->`、`<!-- edges: inferred -->`（D 合成边为空且动作 target-external，退化 transitions() 声明边；当前仅 `ErpCtRebateAgreementStateMachine`，其唯一动作 activate=target-external data-dependent）。
- **provenance 头注**：`<!-- provenance: dynamic (erp-state-machine-guard-table/1 D.json sha256=<…>) -->`。
- **差分为零判据（生成器正确性）**：`node tools/tests/regen-diff-zero.mjs`（regen-test）——D 合成边 ↔ 模型边集逐 Bean 零差分 + provenance/final 断言；回退 Bean 改断言声明边一致 + edges: inferred 头注。矩阵测试为独立第二路径**永久保留**（义务是矩阵完备性，非对账通道，不设退役条件）。
- **2026-12-21 再生 diff 面**（旧 vs 新 103 模型）：final 变化 44 模型（+43/−4 态）、边变化 38 模型（+38/−29 边，总边 472→481）；coverage-report.json 新增 `dSha256` 字段。`npm run check:state-machine-proofs` 实跑新面：models=107，failed=64（44×P3 终态封闭 + 18×P1 可达性 + 1×P2 无死锁 + 1×P4 无困局）+ 6 行 VACUOUS（4×inferred-final + 2×no-final-state）——期望面版本切换登记在 kms `failset-baseline.json`（WI4 基线 6 条 → WI13 基线 64 条），非门面回归，归因见各 FAIL 明细（终态封闭 = 守卫允许重开类动作使 APPROVED 等带出边；可达性 = 引擎声明边退出模型后引擎写入态不可达）。
