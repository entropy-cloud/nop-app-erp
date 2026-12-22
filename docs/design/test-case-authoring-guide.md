# 测试用例编写指南(Test Case Authoring Guide)

> 本指南是 `docs/testing/cases/*.test-cases.md` 的**唯一语法权威**:条目形态、字段顺序、受控词表与选例标准都在此定义,`tools/check-test-registry.mjs` 逐字实现这里的 grammar。
> 它是 `docs/design/use-case-authoring-guide.md`(UC 场景视角)的外部视角补充:UC 文档回答"这个域有哪些场景",本指南回答"一个复杂场景如何被一个可人工复测的机器身份承载"。
> 来源:`docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M3 WI8;计划 `docs/plans/knowledge-evidence-traceability/2026-12-21-2345-1-wi8-complex-use-case-docs.md`。

## 1. 目的与边界

复杂业务链(审批、过账、冲销、跨域副作用)只有 flux spec 代码时,人类读者无法脱离代码复测。本指南定义的用例文档是**外部视角**的人读文档:

- 它**引用**机器身份 TC,不新造第二套编号;
- 它描述角色、前置数据、入口、步骤、可观察期望与清理,让没有代码上下文的人能复测;
- 它不复制 UC 的业务语义(指向 `use-cases.md`),也不复制 spec 的实现细节(指向 spec 路径)。

一个条目 = 一个 TC;一个 TC 至多出现在一个条目中(全局)。文档不覆盖全部 TC,只覆盖按 §4 选出的高价值试点。

## 2. 文档位置、命名与性质

- 路径:`docs/testing/cases/<mod>.test-cases.md`(`<mod>` 为前缀表 token 小写,如 `fin` / `sal` / `pur`)。
- 一个模块一份文档;同模块的条目都在同一文件,不按日期拆。
- **稳定命名的耐读文档,不是日期笔记**:`docs/testing/` 属于 timeliness 目录,但 `cases/` 下的文件是长期维护的人读登记文档(类似 `test-cases.yaml` / `known-good-baselines.md` 的持久例外),文件名不带日期、内容不按时间倒序。一次性测试记录仍用 `docs/testing/2026/05-21.md` <!-- doc-ref: example reason="日期测试笔记示例，非现存文件" --> <!-- doc-ref: example reason="日期测试笔记示例，非现存文件" --> 这类日期名。
- 文档头部可有 `# <域> 复杂业务用例文档` 与一段导语;条目之后可追加非条目章节(如"未入选 TC 理由摘要"、pur 的"UC→spec 清单"),这些章节用不以 TC 开头的 `##` 标题,自然结束上一条目。
- 条目建议按 TC id 升序排列(便于人工检索;不是校验器的结构约束)。

## 3. 条目语法(grammar)

### 3.1 标题

```text
## <TC-ID> <标题>
```

- `TC-ID` 语法由 `docs/context/id-namespaces.md` §2 拥有(`^TC-[A-Z][A-Z0-9]*-\d{4}$`),本指南不复制第二份正则。
- `<标题>` 非空,一句中文业务短语,不复述 TC id。

### 3.2 元数据表

标题之后(允许空行)是**恰好 8 行**的元数据表,表头、分隔行与字段顺序逐字固定:

```md
| 字段 | 内容 |
|---|---|
| 角色 | ... |
| 前置数据 | ... |
| 入口 | ... |
| 复测频率 | ... |
| 自动化指针 | ... |
| 录屏指针 | ... |
| 关联 issue | ... |
| 评审状态 | ... |
```

- 表头必须逐字为 `| 字段 | 内容 |`,分隔行必须逐字为 `|---|---|`。
- 不允许增删字段、重复字段、调换顺序,也不允许在表前插入其他内容。
- 每个值非空、单行;**值内的 `|` 必须转义为 `\|`**,否则会被切成多列而判为坏行。受控词表值(复测频率/评审状态/自动化指针/录屏指针)写**纯文本**,不加反引号、加粗或链接。

### 3.3 字段语义

| 字段 | 语义与约束 |
|---|---|
| 角色 | 执行业务动作的角色(执行者/审批者/旁观者),写业务角色不写人名;多人用 `、` 分隔。 |
| 前置数据 | 必须存在的种子/单据/状态;可指向 `docs/design/<domain>/seed-data.md` 等 owner doc。 |
| 入口 | 菜单路径 / 页面路由 / GraphQL 动作 / 定时任务。 |
| 复测频率 | 受控词表 + 一句 rationale,见 §3.4。 |
| 自动化指针 | `manual`,或 test-index 中该 TC 的真实 flux spec 仓库相对路径,见 §3.5。 |
| 录屏指针 | WI11 前只能是 `pending:WI11`,不得虚构路径。 |
| 关联 issue | ISSUE id 列表 `[ISSUE-<MOD>-<NNNN>, ...]` 或 `[]`;WI14 前必须为 `[]`。 |
| 评审状态 | `pending` 或 `approved（reviewer: <id>, date: YYYY-MM-DD）`,见 §3.6。 |

### 3.4 受控词表:复测频率

取值必须形如:

```text
<token>（<一句 rationale>）
```

- `<token>` ∈ `on-change | per-release | quarterly | monthly | ad-hoc`。
- 括号为全角 `（）`,rationale 非空、不含 `|`、不换行。
- 语义:`on-change` 所依赖的实现/规则变更时;`per-release` 每次发布;`quarterly` 每季(结账/对账类);`monthly` 每月(出纳/票据类);`ad-hoc` 排查时。
- 示例:`quarterly（每季结账前复测）`。

### 3.5 受控词表:自动化指针

- 登记表 `automation: manual` 的 TC:指针必须是 `manual`。为什么不能自动化的说明由**登记表条目的 `rationale` 拥有**,文档不复制。
- 登记表 `automation: automated` 的 TC:指针必须是该 TC 在 `docs/testing/test-index.json` 中的真实 flux spec 路径(仓库相对、`/` 分隔、以 `.flux-spec.ts` 结尾),且与投影逐字相等。没有 flux spec 的 automated TC(仅单测承载)不在本文档试点范围。
- 指针不指向目录、不指向 `_helper.ts`、不写行号。

### 3.6 受控词表:评审状态

- `pending`——AI 撰写或未经人工复测的条目一律如此。
- `approved（reviewer: <id>, date: YYYY-MM-DD）`——只有人工 reviewer 按步骤在真实环境复测通过并签名后才可写。<id> 为 reviewer 标识(字母数字开头,允许 `._-`),日期为有效日历日期。
- **AI 不得自升状态**(本自治会话无人工 reviewer,试点条目全部 `pending`)。词表与 ANN 的 `review.status` 对齐(`pending` / `approved`)。

### 3.7 三个小节

元数据表之后依次是且仅是:

```md
### 步骤
### 可观察期望
### 清理
```

- 顺序固定,缺一不可,不可重复,不可插入其他 `###`。
- 每节至少一行非空内容。
- 条目内不得再出现 `##` 标题(任何 `##` 行都结束当前条目,开始下一节/下一章节);层级只用 `###`。
- `### 步骤`:有序、可执行,带关键输入值(数量、单据、角色)。
- `### 可观察期望`:可查证的实体/金额/状态/事件(如 `ErpFinVoucher.docStatus == POSTED`、`openAmount == 0`),不写"系统应正确处理"。
- `### 清理`:恢复初始状态的动作;确实无需清理时写 `无需清理` + 一句理由(如共享测试库期初重置)。

### 3.8 完整示例

```md
## TC-FIN-0012 期末结账向导

| 字段 | 内容 |
|---|---|
| 角色 | 财务主管（发起）、总账会计（复核） |
| 前置数据 | 测试专用期间 OPEN、无未过账凭证、acctSchema ACCT-FIN-01 |
| 入口 | 菜单「期末结账」→ 向导页 |
| 复测频率 | quarterly（每季结账前） |
| 自动化指针 | tests/e2e/flux/business-actions/fin-period-close-wizard.action.flux-spec.ts |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 以财务主管登录,打开期末结账向导。
2. 勾选未结期并执行前置检查。
3. 依次执行结账、终关、反结账。

### 可观察期望

- 期间状态 OPEN → CLOSED → CLOSED_FINAL → OPEN。
- 反结账生成 REVERSAL 结转凭证,原凭证 isReversed=true。

### 清理

- 删除本次结账/汇兑凭证与 per-module 状态行,再删测试期间。
```

## 4. 选例标准

### 4.1 TC 判据(五元二分,各 1 分,满分 5)

| 判据 | 命中条件 |
|---|---|
| 资金或库存变动 | 断言金额、余额、库存量或辅助账 openAmount 的变化 |
| 审批或状态机 | 驱动 approve/reverseApprove/状态迁移或受其门控 |
| 跨域副作用 | 一个动作在另一域留下可观察产物(库存移动、GL 凭证、AR/AP 项) |
| 负路径或回滚 | 断言拒绝、守卫、红冲、反向恢复 |
| 数据前置复杂 | 需要自包含 setup(多实体、配置门控、种子科目/期间) |

- **≥3 分入选**;CRUD smoke / list-value / dashboard / visual 一律不入选(无论分数)。
- fin/sal 每域目标 ≥6。若合格项不足 6,如实记录实测缺口与原因,**不得降低标准凑数**,并在文末"未入选 TC 理由摘要"表逐条给出理由。
- pur 没有既有 TC,按 UC 判据选:业务价值、跨域、审批/状态、负路径、前置复杂五项中 ≥3 分,且**该 UC 没有既有 spec**(有 spec 的 UC 留给 WI13 回溯,本 WI 不重复分配 TC)。pur 覆盖**全部**合格的无 spec UC(预期 4 个);若实测少于 4,如实记录实测数,不凑数。

### 4.2 未入选理由表

每份文档末尾附一表:`TC → 一句理由`。理由必须是判据层面的(如"2 分:仅审批+负路径"),不能写"时间不够"。

## 5. 与 UC / TC / flux spec 的关系

| 面 | 身份 | 回答的问题 |
|---|---|---|
| `docs/design/<domain>/use-cases.md` | `UC-<DOMAIN>-<NN>` | 业务上有哪些场景、断言什么 |
| `docs/testing/test-cases.yaml` | `TC-<MOD>-<NNNN>` | 机器身份、特性归属、自动化与否、生命周期 |
| `tests/e2e/flux/**/*.flux-spec.ts` | 文件路径 | 自动化如何执行 |
| `docs/testing/cases/<mod>.test-cases.md` | 引用 TC | 人如何以外部视角复测并观察结果 |

- TC 是唯一机器身份,用例文档不分配 id。
- UC 是场景来源;一个 TC 可对应一个 UC 的某条路径,但不强制一对一。
- spec 是自动化实现;文档的自动化指针必须指向真实 spec 或写 `manual`。
- pur 的 `UC→spec` 盘点表放在 `docs/testing/cases/pur.test-cases.md` 附录:逐条列 UC、覆盖状态(`covered` / `partial` / `none`)、spec 路径与证据。

## 6. 维护规则

- 新增 TC 且符合 §4 判据时:登记表先有条目 → spec 有 `tc:` 头 → 再写用例条目。
- 行为变化时同步步骤/期望;TC 不变则条目不改 id。
- TC 转 `deprecated` / `retired` 时从文档移除该条目(身份与历史仍在登记表);不得把条目改成另一个 TC。
- 不得重排、复用或手工补号 TC id;不修改 `use-cases.md`。
- 评审状态只能由人工 reviewer 晋升;AI 可以写 `pending`,不可以写 `approved`。

## 7. 校验

`tools/check-test-registry.mjs` 缺省运行扫描 `docs/testing/cases/*.test-cases.md`(目录不存在或 0 文档合法),并检查:

- `## TC-...` 条目的 TC 已登记且 `active`;同一 TC 不跨文档/同文档重复;
- 元数据表恰好 8 行、字段名与顺序固定、值非空;
- 复测频率 token 合法且带 rationale;评审状态合法,`approved` 必须有 reviewer/date;
- 自动化指针与登记表 `automation` 一致(manual↔manual、automated↔test-index 真实 spec 路径);
- 录屏指针为 `pending:WI11`;WI14 前关联 issue 为空列表。

```bash
npm run check:test-registry
npm run check:test-registry:self-test
```

退出码沿用 0(通过)/1(结构违规)/2(用法或操作失败)。自检含故障注入(重复 TC、未登记 TC、缺字段、字段乱序、非法状态、`approved` 缺 reviewer/date、指针漂移等)与"目录缺失合法"的正向证明。
