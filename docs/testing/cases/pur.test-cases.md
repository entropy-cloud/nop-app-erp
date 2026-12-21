# 采购域(pur)复杂业务用例文档

> 外部视角、人读、可复测的复杂业务用例。每个条目引用一个已登记的 TC 身份,语法见 `docs/design/test-case-authoring-guide.md`。
> pur 没有既有 TC:按 UC 判据(业务价值、跨域、审批/状态、负路径、前置复杂 ≥3 分)且**该 UC 没有既有 spec** 选取,经 `tools/alloc-test-case.mjs` 分配 manual TC(自动化指针 `manual`,不能自动化的理由由登记表条目的 rationale 拥有)。预期 4 个,实测 4 个。全部条目录屏待 WI11、issue 待 WI14、评审状态 pending。

## TC-PUR-0001 分批收货与部分入库的数量派生

| 字段 | 内容 |
|---|---|
| 角色 | 仓库管理员（收货）、采购员（跟单） |
| 前置数据 | 采购订单(数量 100)已审核;物料/仓库主数据;期间 OPEN;入库单行引用订单行 |
| 入口 | 采购入库单页(ErpPurReceive-main)/ ErpPurReceive 的 __save、submitForApproval、approve |
| 复测频率 | on-change（入库/订单派生字段或库存移动变更时） |
| 自动化指针 | manual |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 建采购订单(数量 100)并审核。
2. 建第一次入库(数量 60,引用订单行)并提交/审核。
3. 查订单行的已入库数量与库存余额。
4. 建第二次入库(数量 40)并审核。
5. 再查订单行已入库数量与订单单据状态。

### 可观察期望

- 第一次后 `订单行.已入库数量 == 60`;第二次后 `== 100`(派生字段)。
- 两次入库各自生成库存移动单与过账凭证(`凭证数量 == 2`)。
- 两次之间 `订单.单据状态 != 已关闭`(未全部入库前不自动关闭)。
- 可用量按每次入库数量递增。

### 清理

- 冲销/删除两次入库单及其凭证、库存流水/移动单,再删订单。

## TC-PUR-0002 价格差异(发票价高于订单价)

| 字段 | 内容 |
|---|---|
| 角色 | 采购员（制单）、应付会计（发票）、审批人（差异处置） |
| 前置数据 | 订单单价 10、数量 10 已入库;发票单价 12;价格容差配置;价格差异科目;期间 OPEN |
| 入口 | 采购发票页(ErpPurInvoice-main)/ 发票保存、提交、审核 + 三单匹配观察 |
| 复测频率 | per-release（采购发票或三单匹配策略发布时） |
| 自动化指针 | manual |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 建订单(10×10)并审核,入库并审核。
2. 建发票(10×12)并提交。
3. 观察匹配状态与差异金额。
4. 以"审批后接收"策略审核发票,查过账行。
5. 另建发票并以"拒绝"策略提交/审核(负路径)。

### 可观察期望

- `差异 == (12 − 10) × 10 == 20`;超过容差时 `匹配状态 == 价格差异待处理`。
- 让步接收时存在价格差异科目过账行,金额 `== 20`。
- 拒绝策略下发票不能审核通过(过账被阻止)。

### 清理

- 删除发票、入库、订单及其凭证/库存产物。

## TC-PUR-0003 数量差异(短收)

| 字段 | 内容 |
|---|---|
| 角色 | 收货员、应付会计 |
| 前置数据 | 订单数量 100;数量容差配置;实际入库 90;期间 OPEN |
| 入口 | 采购入库单页 / 采购发票页 |
| 复测频率 | on-change（数量匹配/容差或入库逻辑变更时） |
| 自动化指针 | manual |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 建订单(数量 100)并审核。
2. 入库 90 并审核。
3. 查短收数量与凭证金额。
4. 在容差内继续入库或手动关闭订单;另测超容差场景。

### 可观察期望

- `短收数量 == 10`。
- 凭证金额基于实际入库 90,不是订单 100。
- 短收在容差内:订单可继续入库或手动关闭;超容差:触发差异处理。
- 关闭后 `单据状态 == 已作废` 且预留释放。

### 清理

- 删除入库单、订单与凭证。

## TC-PUR-0004 请购转订单(拆分与幂等)

| 字段 | 内容 |
|---|---|
| 角色 | 采购员、审批人 |
| 前置数据 | 请购单(多行;不同供应商/到货期)已审核;物料主数据 |
| 入口 | 请购单页(ErpPurRequisition-main)/ 转订单动作 |
| 复测频率 | on-change（请购转单/拆单逻辑变更时） |
| 自动化指针 | manual |
| 录屏指针 | pending:WI11 |
| 关联 issue | [] |
| 评审状态 | pending |

### 步骤

1. 建请购单(多行,不同供应商/到货期)。
2. 未审核时尝试转化(负路径)。
3. 审核请购单。
4. 转化生成订单(按供应商/到货期可拆多单)。
5. 再次转化(幂等复测)。

### 可观察期望

- 未审核请购不可转化(报错或无可转化行)。
- 订单行数量/物料继承请购行且可编辑;`生成订单数 >= 1`。
- `请购单.已转订单 == true`;再次转化报错或返回已转化,不产生重复订单。

### 清理

- 删除生成的订单与请购单。

## 附 A:UC→自动化 spec 清单(2026-12-22 实测)

| UC | 覆盖状态 | spec | 证据 |
|---|---|---|---|
| UC-PUR-01 标准采购全流程(主路径) | covered（主路径） | tests/e2e/flux/orchestration/p2p-chain.flux-spec.ts | 头注释:PO save→submit→approve→Receive→approve→Invoice→approve;断言库存移动、GL 过账与 AP 辅助账。请购段与付款段不在该 spec,属主路径子集。 |
| UC-PUR-02 三单匹配(订单/入库/发票) | partial | tests/e2e/flux/orchestration/p2p-chain.flux-spec.ts | 发票行由 receiveLineId、入库由 orderId 生成,回链三元组被驱动;数量/价格容差断言未覆盖,留给 WI13 回溯。 |
| UC-PUR-03 部分入库与分批收货 | none | — | 无 spec 驱动两次分批入库与已入库数量派生;入选 TC-PUR-0001。 |
| UC-PUR-04 采购退货 | covered | tests/e2e/flux/business-actions/pur-return.action.flux-spec.ts | 头注释:审批轴(approveStatus 翻转 + posted=true)+ reject 守卫 + cancel 迁移;退货红冲过账。 |
| UC-PUR-05 价格差异(发票价 ≠ 订单价) | none | — | 无价格容差/差异策略断言;入选 TC-PUR-0002。 |
| UC-PUR-06 数量差异(入库 ≠ 订单) | none | — | 无短收/容差断言(negative/e1-2-purchase 只测审批权限);入选 TC-PUR-0003。 |
| UC-PUR-07 业财一体过账(入库与发票) | covered | tests/e2e/flux/orchestration/p2p-chain.flux-spec.ts · p2p-reverse.flux-spec.ts · p2p-reverse-approve.flux-spec.ts | p2p-chain 断言入库移动 + 发票 GL 过账 + 回链;两条 reverse spec 覆盖财务侧与域侧红冲回退。 |
| UC-PUR-08 请购转订单 | none | — | 无转化幂等/行继承断言;入选 TC-PUR-0004。 |

> 另有 `crud/purchase.smoke|list-value`、`dashboards/purchase.smoke|value`、`negative/e1-2-purchase.smoke` 等 pur 相关 spec,但它们不对应任何 UC(通用 CRUD、看板、审批权限负向),故不改变上表结论;这也是不能笼统说"pur 无自动化"的原因。

## 附 B:未入选 UC 理由摘要

| UC | 理由 |
|---|---|
| UC-PUR-01 | 已有 p2p-chain 覆盖主路径;按 Decision 3 留给 WI13 回溯,本 WI 不重复分配 TC。 |
| UC-PUR-02 | 已有 p2p-chain 驱动回链三元组(partial);容差断言补强归 WI13。 |
| UC-PUR-04 | 已有 pur-return.action spec。 |
| UC-PUR-07 | 已有 p2p-chain 与两条 reverse spec。 |
