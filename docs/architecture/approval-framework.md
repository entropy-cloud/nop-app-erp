<!-- timeliness: allow reason="规范性机制文档内嵌 gotcha/演进时间线，与机制正文强耦合；历史条目经 WI17 盘点豁免，时间线正文不可迁移（迁移会断开机制上下文）" -->
# 审批框架

## 目的

定义 nop-app-erp 的审批模式选择策略，支持按单据类型配置不同的审批方式。

## 审批模式

| 模式 | 说明 | 适用场景 |
|------|------|----------|
| NONE | 无需审批 | 低风险单据（如库存移动单） |
| DIRECT | 直接审核（单级审批） | 中低风险单据（如普通采购订单） |
| WORKFLOW | 工作流审批（多级） | 高风险单据（如大额付款、资产处置） |

> **强制性规则**：所有需要审批的实体**必须**通过 ORM `tagSet="use-approval"` 接入平台机制。禁止自建审批状态迁移、禁止手动在 Java `@BizMutation` 中实现 approve/reject 逻辑。现有未标 `use-approval` 的审批实体应规划迁移。

## 按单据类型配置

| 单据类型 | 默认审批模式 | 可配置 |
|----------|------------|--------|
| 采购订单 | DIRECT | 是（可升级为 WORKFLOW） |
| 采购入库单 | NONE | 是（可升级为 DIRECT） |
| 采购发票 | DIRECT | 是 |
| 付款单 | WORKFLOW | 是（大额需多级审批） |
| 销售订单 | DIRECT | 是 |
| 销售出库单 | NONE | 是 |
| 销售发票 | DIRECT | 是 |
| 收款单 | WORKFLOW | 是 |
| 资产卡片 | DIRECT | 是 |
| 资产处置 | WORKFLOW | 是 |
| 工单 | DIRECT | 是 |

## 委托规则

审批人可临时委托他人代审：

- 委托有时效（开始日期~结束日期）
- 委托期间被委托人拥有审批权限
- **责任不转移**：审批结果的最终责任人仍是原审批人
- 不可委托场景：反审核、反结账、管理员强操作

## 抄送（CC）与审批通知

4 实体 WORKFLOW 审批（付款单/收款单/资产处置/HR 薪酬）经 plan `2026-07-06-0642-2` 接入审批生命周期通知：

- **结果通知（提单人）**：wf `*end` listener 内 approve/reject 后调 `IErpSysNotificationBiz.notify('wf.<entity>.result', {resultText, docNo, submitterUserId, ...})`，接收人=提单人（`createdBy`，USER_LIST `${submitterUserId}` 从 context 插值）。通知失败不阻断业务（`notify` 内部 catch 所有异常）。
- **抄送（CC）步骤**：各 `.xwf` 审批通过后增 `specialType="cc"` step（付款单→cc-finance、收款单→cc-sales、资产处置→cc-assets、薪酬→cc-hr），cc step 到达时 `<on-enter>` 通知 CC 接收人（ROLE，config-gated 静默跳过）。cc step 需 `confirm` 后 wf 结束（标准 OA 抄送语义）。
- **任务到达通知（审批人）**：各审批步骤 `<on-enter>` 调 `notify('wf.<entity>.task-assigned', {docNo, stepName})`，接收人=审批人角色（ROLE，config-gated）。多级链（HR 薪酬三级）每级审批人各自收到通知。

> **关键约束**：xbiz `<observes>` 在当前 nop-entropy 版本**仅 schema 解析、运行时未触发**（dead 特性），故审批联动通知统一在 wf listener/on-enter 注入，不使用 `<observes>`。角色基础设施落地前，ROLE 接收人 config-gated 静默跳过（不阻断 wf）。

## 与 nop-wf 集成

所有审批实体**必须**通过 ORM `tagSet="use-approval"` 接入：

- WORKFLOW 模式使用 nop-wf 引擎（xmeta 配 `wf:wfName`）
  - 落地状态（2026-07-06）：§按单据类型配置表中 WORKFLOW 单据（付款单/收款单/资产处置/HR 薪酬）已全部落地 `.xwf` 流程定义（见 `docs/plans/2026-07-06-0315-1-workflow-approval-xwf.md`）。
- DIRECT 模式同样标 `use-approval`、不配 `wfName`，codegen 生成标准 approve/reject action，审批状态迁移由平台标准 source 处理
- nop-wf 完成回调更新业务单据 approveStatus
- `approveStatus` 只跟踪业务终态，严格限定为**四态**：`UNSUBMITTED`（未提交）/ `SUBMITTED`（已提交待审批）/ `APPROVED`（已批准）/ `REJECTED`（已驳回），不跟踪 wf 内部状态。`SUBMITTED` 表示单据已提交等待审批，审批过程中的场内进度（会签、转审、待阅等）完全由 nop-wf 引擎在 `NopWfStepInstance`/`NopWfWork` 表中管理，不污染业务表。**禁止**使用 `APPROVING`、`PENDING_APPROVAL` 等中间态值。

> 审批能力是 nop-wf-core 的**平台级通用能力**（非 ERP 专属）。**平台设计与使用指南在 nop-entropy**：
> - 平台设计：`../nop-entropy/ai-dev/design/nop-wf/approvable-entity-design.md`（`use-approval` tag、`IApprovableBiz` 接口、objMeta 流程配置、codegen 标准 action、两流正交分离、wf 回调）
> - 使用指南：`../nop-entropy/docs-for-ai/03-runbooks/enable-approval-on-entity.md`
>
> ERP 应用层落位见 `wf-integration-design.md`。核心：审批流（nop-wf）与业务处理正交分离；业务实体标 `use-approval`，由 codegen 生成标准审批 action；审批通过经 wf 结束事件回调 action；**业务联动在 xbiz 层注入（action source `x:override="append"` / `<observes>`），approveStatus 由标准 action source 迁移，不由 wf 引擎直写业务表**。


## 移动可达（US-PL-03，USC-04，plan 2026-10-01-0830-1，2026-10-01）

**语义定义**：「移动可达」= 响应式 Web 待办列表 + 窄屏审批动作可用（375×812 视口 E2E 证明）；不承诺原生 App、推送 SDK 或 PWA。

**实测结论（2026-10-01，`tests/e2e/mobile/approval.mobile.spec.ts`）**：
- 通知收件箱（现有唯一类待办面）在 375px 可达并渲染未读列表；
- flux 运行时窄屏标记（`data-responsive="narrow"`）在 375px 激活，但表格行结构保留（卡片化 DOM 未触发），行按钮收进「更多」dropdown 或容器裁切 → **行级定位失配，审批 UI 点击在窄屏降级为 GraphQL 驱动**（D5(b) 具名 residual：行级窄屏定位方法归 FluxAdapter e2e-shared 改造 successor）；
- DIRECT 域状态机审批轴（载体 ErpHrLeaveRequest）在移动视口下完成 submit→approve→status=APPROVED 全链状态翻转。

**登记（0→1 successor，产品设计前置）**：跨域审批待办聚合页与「我发起的」视图——31 实体异构审批字段聚合查询 + `ErpSysNotification` 通知结构化锚点（link/bizRef）缺失，须产品裁决立项；审批通知「去审批」跳转同族（inbox-patterns.md Successor 延续）。xwf 轴浏览器层不可行（2330-1）维持。
