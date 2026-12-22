<!-- timeliness: allow reason="规范性机制文档内嵌 gotcha/演进时间线，与机制正文强耦合；历史条目经 WI17 盘点豁免，时间线正文不可迁移（迁移会断开机制上下文）" -->
# 角色与权限

## 目的

记录当前支持的角色模型。角色名与各域状态机的迁移执行角色同源（状态机审查第 6 维度、设计文档审查第 8 维度要求一致）。

## 角色体系

角色按业务职能划分，每个角色对应一个或多个业务域的操作权限。角色名使用业务词汇（与 `domain-glossary.md` 一致），不使用技术术语。

### 核心业务角色

| 角色 | 职责域 | 主要操作 |
|------|--------|----------|
| 采购员 | purchase | 创建采购订单/入库/发票/付款/退货；提交单据审核 |
| 销售员 | sales | 创建销售订单/出库/发票/收款/退货；提交单据审核 |
| 库管员 | inventory | 库存移动单 CRUD、确认/取消、调拨、盘点、冲销 |
| 财务员 | finance | 凭证 CRUD、过账、红冲、收付款核销、期末结账发起、资产折旧执行 |

### 扩展业务角色

| 角色 | 职责域 | 主要操作 |
|------|--------|----------|
| 资产管理员 | assets | 资产卡片 CRUD、资本化入账、暂停/恢复、价值调整 |
| 项目经理 | projects | 项目立项、暂停/恢复、完成、任务管理、工时审核 |
| 生产计划员 | manufacturing | 创建工单、提交审核、取消 |
| 生产主管 | manufacturing | 工单审核、开工、停工/恢复、关闭 |
| 作业员 | manufacturing | 通过作业卡报工、记录工时 |
| 质检员 | quality | 质检单录入结果（合格/不合格）、提让步建议 |
| 质量主管 | quality | 让步接收审批、NCR 评审、CAPA 验证 |
| 维护主管 | maintenance | 维护计划管理、维护访问排程、报修受理/拒绝 |
| 维护人员 | maintenance | 维护访问执行、消耗备件、记录维护内容 |

### 审核与管理角色

| 角色 | 职责 | 说明 |
|------|------|------|
| 审核人 | 各业务域单据审核 | 按单据类型配置审批流（nop-wf），与单据创建人职责分离 |
| 管理员 | 高危操作与系统管理 | = 平台 superuser（`nop.auth.skip-check-for-admin`：app `%dev`/`%test` profile 显式 `true`（admin 兜底生效），平台 IConfigReference 默认 `false`（DR-1e），`%prod` 继承 `false`（见 §运行基线）；dev/test 跳过权限检查拥有全系统访问）。反审核已审核单据、作废已审核单据、反结账会计期间、负库存配置、强制部分齐套开工、资产报废/出售审批 |

> **「管理员」双命名空间语义分离注记（plan 2026-08-09-1314-2 / P1.3，2026-08-09）**：上表「管理员=平台 superuser」措辞中的"管理员"指**平台内置角色**（字面 `admin`/`nop-admin`）——这是 `skip-check-for-admin` 唯一识别、用作全放行兜底的命名空间。它与 action-auth `<resource roles="管理员">` 静态种子里的**业务角色「管理员」**是**两套各自绑定、不可互换**的命名空间：
> - **平台 admin 命名空间**（`admin`/`nop-admin`）：经 `skip-check-for-admin` 全放行（兜底）。
> - **业务角色「管理员」命名空间**：经 `<resource roles="管理员">` 静态种子显式授权特定 FNPT 点（如 finance `ErpFinAccountingPeriod:reverseClose`、`ErpFinBadDebt:reverseApprove` 的 roles 种子）。
>
> 二者**不可互换充当兜底**：业务角色「管理员」不会被 `skip-check-for-admin` 识别（不触发全放行）；平台 `admin` 也不依赖 roles 种子（它走兜底）。P1.5b 测试种子须显式绑定平台 admin 角色（消解 roadmap 横切关注点 2 的语义张力）；P1.5b/P2.2a 届时仅验证种子绑定一致。**归属说明**：roadmap 横切关注点 2 原将该注记归于 P1.5b/P2.2a 落地，因 P1.3 裁决兜底策略（plan Phase 1 D2）即产生该注记的动机，提前在此落地更自洽。

## 权限规则

### 职责分离（程序级强制）

- 单据创建人与审核人不可为同一人（采购员/销售员创建 → 审核人审核）。
- 质检员与让步接收审批人不可为同一人（质检员提建议 → 质量主管审批）。
- 财务员与期末结账审批（若需）分离。

> **程序级强制（plan 2026-07-31-1023-2 R3.3）**：purchase/sales/finance/manufacturing 4 域全部 approve 路径已落地 SoD 程序级守卫——比对单据 `createdBy` 与当前审核人 `userId`，相等抛 `erp.err.<domain>.approver-is-creator`。共享守卫 `app.erp.common.service.SoDGuard`；null-user（wf 回调）放行（保留回调既有行为）。扩展域 approve 路径为显式 successor（触发条件：扩展域 SoD 抽样审计或自审回归）。

### 高危操作权限

以下操作需管理员权限或额外审批：

| 操作 | 权限要求 | 原因 |
|------|----------|------|
| 反审核已审核单据 | 管理员 + 冲销前置校验 | 影响已入账库存与凭证 |
| 作废已审核单据 | 管理员 | 需冲销已生成结果 |
| 反结账会计期间 | 管理员 + 审批 | 影响已出具报表与税务申报 |
| 资产报废/出售处置 | 资产管理员 + 审批 | 结转资产价值影响报表 |
| 工单关闭（部分完工） | 生产主管/管理员 | 影响成本结转 |
| 强制部分齐套开工 | 生产主管 | 有缺料风险 |
| 让步接收（降级使用） | 质量主管审批 | 质量风险 |
| 负库存放行配置 | 管理员 | 允许余额为负的特殊场景 |
| 红冲已过账凭证 | 财务员 + 二次确认 | 影响总账与报表 |
| 期末批量折旧 | 财务员 + 确认 | 影响所有资产 |

### 数据权限

- 业务员只能看自己创建的单据（可配置为部门可见）。
- 财务员可见所有财务相关单据与凭证。
- 质检员只能看分配给自己的质检任务。
- 维护人员只能看分配给自己的维护访问。

> **敏感字段保密清单（交叉引用）**：保密五面（薪酬/合同/EDI/供应商价格/成本分解）+ F7 已落地 PII 基线 + `taxFileNo`（隐藏非脱敏）的逐字段七元组清单（实体×字段×propId×现脱敏方式×xmeta published/queryable×GraphQL schema 影响×拟落地层）以 `docs/design/field-formatting-patterns.md` §9.7 为单一真相源。**E4.1 字段级可见性已落地**（plan `2026-08-11-0915-3`，2026-08-11）：mfg `ErpMfgCostRollupLine` 4 要素成本（materialCost/laborCost/overheadCost/subcontractCost）翻 `published=false`/`queryable=false` schema 级隐藏 + `@BizLoader(autoCreateField=true)` 代理视图暴露 high/mid/low 档位（`CostBandClassifier` 全局固定阈值 low<100/mid 100-1000/high≥1000）；totalCost/unitCost 聚合 + md/pur 供应商价 + hr/ct 金额保持 E3.1 masking（Phase 1 Decision (a) 裁决：隐藏+passthrough 代理=masking 功能等价，无保密增益）。Q1 (d) 满足：要素精确值不可达 + 聚合 + 档位可见。E3.2 不变量复跑绿（守卫测试 `TestErpMfgCostRollupValueExemptionInvariant`/`TestErpInvStandardCostResolverValueExemptionInvariant`）。

> **行级过滤落地状态（plan 2026-07-31-1023-3 R3.4，P1-MA6-002；翻启 plan 2026-08-10-2059-1 / E2.1，2026-08-10；employee-id 域列扩展 plan 2026-08-11-0915-1 / E2.2，2026-08-11；分类审计 + 跨用户越权不可见负向 Proof plan 2026-08-11-0915-2 / E2.3，2026-08-11）**：角色侧行级过滤已落地为 `erp-*.data-auth.xml` 规则 + config-gated `ErpRoleDataAuthChecker`。**%test profile 双开关已翻启 ON**（`nop.auth.enable-data-auth=true` + `erp.data-auth.role-row-filter-enabled=true`），`%dev`/`%prod` 保持 OFF（安全姿态，prod 翻转 successor）。E2.1 翻启实证：(1) sal/qa 行级过滤真正生效（销售员仅见 `createdBy == userId` 单据）；(2) sal roleId 实时缺陷修正（6 处 `roleIds="业务员"` → `销售员`，对齐 P1.5a 冻结词表 + `nop_auth_role.csv` 种子）；(3) admin 经平台 `user` 兜底 role-auth 全见（不补 admin role-auth，避免双命名空间混淆）；(4) 单组织基线零回归；(5) 连带加翻 `use-user-id-for-audit-fields=true`（row-filter 运行时必要 enabler：`AuthHttpServerFilter.initUserContext` 仅当此 flag=true 时 `ctx.setUserRefNo(userId)`，否则 createdBy stamp 为 sys-user-name，filter `eq(createdBy,userId)` 永不命中）。E2.2 扩展实证：(6) employee-id 域列 4 列规则落地（qa `inspectorId` ×2 + mnt `assignedTo` ×2，默认等效方案 user.id==employee.id 种子对齐 + 整数直比）；(7) mnt 域规则首次聚合进 `app.data-auth.xml`；(8) 后端 Proof 双重绿（qa/mnt 行集收敛，机制同源 sal userId 域列）。E2.3 审计 + 跨用户负向实证：(9) **全 19 域行级规则覆盖矩阵产出**（3 激活域 / 11 实体 + finance 全见设计决定 + 15 inert stub 域），**data-auth 层零缺口**（roleId 词表全对齐 + EL 表达式全正确 + owner doc §数据权限 4 域要求全覆盖）；(10) **跨用户越权不可见深度负向 Proof 双重绿**——后端 3 域跨用户变体（`TestErpRoleRowFilterIsolation` saleA vs saleB / `TestErpQaEmployeeIdRowFilterIsolation` userId 21 vs 22 / `TestErpMntEmployeeIdRowFilterIsolation`）+ E2E `e2-3-cross-user-row-isolation.spec.ts`（专用原语 `expectRowsHidden`/`expectRowsVisible`，sal/qa/mnt 三域）。覆盖矩阵 + 缺口裁决权威落盘 `docs/testing/permissions-enforcement-dry-run-impact.md §E2.3`。
>
> **过滤列与列域分类**（实测各域 orm.xml，已纠正 `createdById`/`assigneeId` 误称）：
> - **userId 域列**（直接与 `${userContext.userId}` 比较，已落地规则 + %test ON 翻启）：sales `createdBy`（销售员×6 单据）；quality `ownerId`（质检员×ErpQaRiskRegister，VARCHAR stdDomain="userId"）。
> - **employee-id 域列**（BIGINT 职员 id，ref `ErpMdEmployee.id`，**已落地 E2.2 默认等效方案**）：quality `inspectorId`（质检员×ErpQaInspection/ErpQaSpcSample）；maintenance `assignedTo`（维护人员×ErpMntVisit/ErpMntRequest）。默认等效方案 = 专用测试账号 `user.id == employee.id` 种子对齐（`erp_md_employee.csv` 补 id=17/21 对齐 role-mnt-tech/role-inspector）+ 规则 `eq(<col>, ${userContext.userId})` 整数直比（不触 ORM）。`ErpMdEmployee` 仍无 userId 列，**通用 user→employee 解析须 ORM 扩展（ask-first successor）**（触发条件 = 多用户/多员工场景需通用解析而非测试种子对齐）。
> - **财务员"全见"**：finance 维持空 `<objs/>`（DefaultDataAuthChecker 对未声明 obj 返回 null = 无 filter = 全见，语义正确），为设计决定非巧合。
>
> **EL 表达式**：filter 用 `${userContext.userId}`（`DefaultDataAuthChecker.newEvalScope` 注入的 scope 变量 = `IUserContext`）。注意 `${$context.user.userId}` 无效——`$context` 解析为 `IContext`，`IContext` 无 `getUser()` 方法。

> **E3.2 成本卷算取值豁免固化（交叉引用，plan `2026-08-10-0739-2`）**：服务端成本卷算（`CostRollupService` / `StandardCostResolver`）为**非 BizModel 直 DAO 消费者**，经 `IDaoProvider`/`IOrmTemplate` 直读 `ErpMdMaterialSku.purchasePrice` / `ErpMfgCostRollupLine.unitCost`，**不遍历用户角色查询路径**——架构性豁免字段级可见性（meta `published`/`queryable`）+ 行级 data-auth（仅 BizModel/GraphQL 边界强制）。此为 **E4.1 字段级可见性 successor 的取值侧前提**：翻启字段级隐藏 + data-auth 不会阻断服务端跨域成本取值。架构不变量已双层固化：(1) 类级 Javadoc 显式声明「禁止引入 `IContext`/`IUserContext` 注入或 user-scoped DAO 查询」；(2) 防回归守卫测试（`TestErpMfgCostRollupValueExemptionInvariant` + `TestErpInvStandardCostResolverValueExemptionInvariant`）反射断言 @Inject 字段类型不含 user-context 类型。权威：`docs/design/finance/costing-methods.md §成本卷算取值豁免边界`（E3.2 已固化落点）。消费侧代理视图（Q4 Decision (c)）+ Q1 粒度裁决归 E4.x。

### 状态机绑定

每个状态机的迁移都绑定执行角色（详见各域 `state-machine.md` 的"角色与权限"节）。角色名与本文档一致。新增状态机迁移时必须同步更新本文档。

## 审批与审计要求

- 单据审核支持配置审批流（引入 nop-wf）：单审/会审/多级审。
- 高危操作（反审核/作废/反结账/处置）留审计日志：操作人、时间、原因。
- 让步接收记录让步理由与审批人。
- 红冲凭证摘要注明冲销原凭证号与原因。

### 保密字段读访问审计（E4.2，plan `2026-08-11-1030-1`，2026-08-11）

> **范围**：授权用户读取保密字段**明文**事件 = 敏感数据披露 → 留审计记录。与 §审批与审计要求既有「写操作审计」（反审核/作废等的 action-auth + 变更跟踪）**语义正交但互补**：本节补的是**读访问**审计（敏感数据披露追溯）。

**机制**（Phase 1 Decision 落地）：
- **挂钩点**（Decision (a)）：扩展 `MaskHelper`（`module-common-service/.../MaskHelper.java` <!-- doc-ref: example reason="缩略显示路径，非字面路径" -->）的 authorized-clear-text 分支为单一 chokepoint。授权用户经 masking loader 拿明文时，委托 `MaskAuditRecorder`（`module-common-service/.../MaskAuditRecorder.java` <!-- doc-ref: example reason="缩略显示路径，非字面路径" -->）写审计记录。覆盖全 5 域 15 BizModel 38 字段披露点（与 E3.1 masking 面 1:1 对齐）。**读取面覆盖补齐**（plan `2026-08-25-1956-1`，2026-08-25）：chokepoint 覆盖面扩展到实体 `@BizLoader` 面之外——3 个读取面站点（hr 薪酬模拟对比报表数据集 / md 物料价格清单数据集 / mfg `findLatestFirmedStandardCost` @BizQuery）经同一审计重载出值（授权明文 + 披露审计 / 非授权 null / 无上下文 fail-closed）；站点登记与「新读取面触及保密面必须登记并接 MaskHelper」立法见 `field-formatting-patterns.md §9.7.11`。
- **存储**（Decision (b)）：复用平台 `IAuditService.saveAudit(AuditRequest)` → 写 `NopAuthOpLog`（平台批处理异步，零阻塞主请求）。**无 ORM 新实体，无平台代码改动**（保护区域 ask-first 未触发）。审计记录字段：`operation="FIELD_READ_DISCLOSURE"`、`entityId={entityName}:{objId}`、`userId`、`sessionId`、`tenantId`、`actionTime`、`opRequest`=JSON（含 `entity`/`field`/`objId`/`authorizedRole`/`disclosedAt`）。
- **粒度**（Decision (c)，plan `2026-10-06-0355-5` 分桶换代）：按实体去重窗口——同一 `userId × entityName × objId × fieldName` 在同一请求内仅记一次。机制=ThreadLocal 载荷 `(当前 traceId, 4 分量去重集)` 桶：traceId（`ContextHttpServerFilter` 每请求设置/UUID 兜底，plan `2026-10-05-0400-4` 引入）变更即整桶换代，键生命周期=单请求——池化线程跨请求零残留、任意大小请求内「同一 cell 仅记一次」精确成立（无容量上限，桶驻留上界=单请求 distinct cell 数，随下次请求换代释放；历史 500 上限 clear-all 机制在 >500 cell 请求中段会整集清空致已记录 cell 重记，已由换代消解）。traceId 不可得（null 上下文）时跳过去重直接记录（保守多记，漏报最小化方向）。典型 list 请求（100 行 × 13 masked 字段）去重后 ≈ distinct cell 数条审计。
- **config-gate**（Decision (d)）：`erp.audit.field-read.enabled` 默认 false；`%test`=true / `%dev`/`%prod`=OFF。fail-safe：OFF 时 `recordDisclosure` 首行 return 零开销；无 `IUserContext`/无 IoC（单元测试）= 不审计。
- **%prod 翻转（USC-03，plan `2026-10-01-0723-1`，双独立子代理批准）**：`%prod`=true（2026-10-01）。去重语义订正（A 路 C-1）：去重键含 objId（`MaskAuditRecorder` ThreadLocal 窗口），list 页读取为逐行事件（非「100 行×13 字段=13 条」示例口径）；人工 UI 触发量级由异步批（20 条/1s maxWait/队列 500 BLOCK_WAIT）吸收；披露路径 saveAudit 失败重抛 = fail-closed 姿态（无审计不披露）。

**非审计对象**（明示）：
- E4.1 已 `published=false` schema 隐藏字段（mfg 4 要素成本）——不可读，无披露事件。
- 非授权路径（masking 后见 null/打码）——无明文披露。
- E3.2 服务端取值（`CostRollupService`/`StandardCostResolver` 经 DAO 直读）——非 BizModel 边界，不经 chokepoint；归 E3.2 不变量范畴（守卫测试反射断言 @Inject 不含 user-context 类型）。

**审计查询/展示 UI**：本节为审计**写入**侧；管理员审计台（查询/导出/告警）为 successor（触发条件 = 合规审计消费需求出现）。审计记录留存/归档策略（TTL/轮转）同为 successor（触发条件 = 审计数据量增长实证 / 合规留存期要求）。

## 设计能力基线（已沉淀，始终生效）

以下能力随模块定义落地，**始终生效**（其中数据权限不依赖操作级开关）：

- **角色矩阵**：见本文"角色体系"——按业务职能划分，角色名与各域状态机迁移执行角色同源。
- **操作权限资源点**：`*.action-auth.xml`（`TOPM`/`SUBM`/`FNPT`）由 codegen 自动产出，定义菜单与功能权限点。三层文件链与定制约定见 `app-overview.md §菜单权威源与定制约定`。
- **角色→权限点映射**（粗粒度）：见下方"角色→权限点映射"节。权限点 ID 引用 `_erp-*.action-auth.xml` 生成文件为真相源（AGENTS.md 规则 7 ——不在散文重复生成文件定义）。FNPT 权限点模式：每实体约 2 个（query/mutation），格式 `<permissions>{EntityName}:{action}</permissions>`，详见各域 `_erp-*.action-auth.xml`。
- **数据权限规则**：`data-auth.xml` 行级过滤——设计能力独立于操作级开关（平台机制见 `nop-entropy/docs-for-ai/02-core-guides/auth-and-permissions.md` 数据权限节）。**运行时灰度**：本 app 经 config-gated `ErpRoleDataAuthChecker`（bean `nopDataAuthChecker`）门控，双层默认 OFF（`nop.auth.enable-data-auth=false` + `erp.data-auth.role-row-filter-enabled=false`）→ checker `getFilter` 返回 null → 不附加任何条件（单组织基线零回归）。翻转须同时开启两者（successor，见上方"行级过滤落地状态"）。
- **nop-datav DataAuth 边界注记（E3.1b，2026-08-26）**：平台 nop-datav（master 已合入全模块链，2026-08-26 活仓核实）自带 DataAuth/RbacAuth 数据权限（经平台 `DefaultDataAuthChecker` → `CrudBizModel` 管道，与 app 同型机制；`TestNopDatavDataAuth`/`TestNopDatavRbacAuth` 测试在 master）——但其保护面是 nop-datav 自身实体（看板/面板/分享等资源），**不覆盖应用层看板/报表 BizQuery**；且应用层未挂载 nop-datav（app 各模块零依赖引用）。边界 = 平台能力存在（master）+ 应用层不依赖。应用层看板/报表聚合路径的行级覆盖缺口（直连 DAO 不经检查点）已核实并登记 enforcement 栈扩展（`permissions-enforcement-roadmap.md` §E3.1b；核实结论与缺口清单见 `dashboard-semantic-layer.md` §4）。

## 角色→权限点映射

映射粒度（已裁决，见下方「映射粒度裁决」）= **角色 × SUBM Menu（菜单组层）+ 敏感动作 per-action FNPT + 兜底策略**。下表为该收敛粒度的角色→SUBM/FNPT 蓝图（落地路径 = P1.4a-d 逐域补齐敏感动作 per-action 声明 + P1.5a 静态 role-resource 种子补全）。细粒度 15 × 674 FNPT 全矩阵为 Non-Goal（触发条件 = RBAC 精细化到单据字段级）。

> **映射粒度裁决（plan 2026-08-09-1314-2 / P1.3，2026-08-09）**：正式确认权限映射的**收敛粒度** = **角色 × SUBM Menu（菜单组层）+ 敏感动作 per-action FNPT + 兜底策略**。考虑的替代方案与裁定：
> - **(a) 全 15×674 FNPT 逐点矩阵** —— **拒绝**：规模过大、易与 `_erp-*.action-auth.xml` 生成文件漂移，且与本 roadmap 的 Non-Goal「细粒度 15×674 逐点全矩阵」冲突（触发条件 = RBAC 精细化到单据字段级）。
> - **(b) 仅 SUBM 粗粒度** —— **拒绝**：敏感动作坍缩进泛化 `mutation` 桶（每实体仅 `:query`/`:mutation` 两点），无法表达 `reverseClose`/`writeOff`/`handleInboundWebhook` 等最高危动作为独立控制点，丧失管控意义。
> - **(c) 收敛粒度（SUBM + 敏感动作 per-action FNPT + 兜底）** —— **采纳**。落地路径 = P1.4a-d 逐域补齐敏感动作 per-action 声明 + P1.5a 静态 role-resource 种子补全。
>
> **残留风险**：per-action 敏感动作子集的具体边界依赖 P1.1 五面清单输入与 P1.4a-d 逐域落地核对，本裁决**不冻结**具体动作清单（清单随 P1.4a-d 收敛）。

角色名与 `domain-design-guidelines.md §6.1` 职责分离矩阵一致。

> **FNPT 权限点模式说明**：生成文件 `_erp-*.action-auth.xml` 中每实体仅有两个 FNPT 权限点——`{EntityName}:query`（查询）与 `{EntityName}:mutation`（修改，覆盖所有写操作）。下表"FNPT 前缀 + 业务动作"列中，`{前缀}*` 为 FNPT 权限点前缀（实际点为 `{前缀}:{query,mutation}`），冒号后列出的动作（如 `save/update/submitForApproval`）是 BizModel 业务方法名，均归入 `mutation` 权限点，**不是**独立的 FNPT 权限点 ID。

> **报表 BizModel 的 FNPT 注册（P2-CK-WI-01/F-R19 修复，plan `2026-10-06-1900-1`，2026-10-06）**：报表对象（`ErpFinReport`/`ErpMdReport`/`ErpMfgReport`/`ErpCsReport`）为**非实体纯 BizModel**——codegen 不为其产出 FNPT 资源点，其全部读动作（renderHtml/download 等 @BizQuery）默认权限 `{obj}:query|{obj}:{action}` 在 permissionToRoles 中无角色绑定 → 非 admin 账号 fail-closed 403（**菜单可见 ≠ 动作可用**：fin 角色映射表「报表 sys-report 可见」行仅覆盖菜单面）。修复 = 四域手写 overlay 报表组各注册 `FNPT:ErpXxxReport:query`（`:query` 桶窄种子语义，一次注册覆盖同对象全部读动作 OR 组；roles 镜像各域报表菜单种子；cs 域最小=管理员）。**%prod 加重项**：`%prod` skip-check-for-admin=false → 修复前报表下载在 %prod 对含 admin 在内一切账号 fail-closed——%prod 报表角色补种归部署阶段 successor（USC-02a/02b 豁免面同族）。

| 角色 | 可访问 SUBM 域/菜单组 | FNPT 前缀（→ `{前缀}:{query,mutation}`）+ 覆盖的业务动作 |
|------|-----------------------|---------------|
| 采购员 | `erp-pur`（采购管理）全部 + `erp-md`（主数据）只读（物料/往来单位/地址）+ `erp-inv`（库存）只读（库存余额查看） | `ErpPur*:{query,save,update,delete,submitForApproval}`、`ErpInv*:query` |
| 销售员 | `erp-sal`（销售管理）全部 + `erp-md` 只读 + `erp-inv` 只读 | `ErpSal*:{query,save,update,delete,submitForApproval}`、`ErpMd*:query` |
| 库管员 | `erp-inv`（库存管理）全部 + `erp-md` 只读（物料/仓库/库存维度） | `ErpInv*:{query,save,update,delete,confirm,cancel,transfer}`、`ErpMdMaterial*:query`、`ErpMdWarehouse*:query` |
| 财务员 | `erp-fin`（财务管理）全部 + `erp-md` 只读（科目/结算方式）+ 报表 `sys-report` | `ErpFin*:{query,save,update,delete,post,reverse,close,batchDepreciation,reconcile}`、`ErpMdSubject*:query` |
| 资产管理员 | `erp-ast`（资产管理）全部 + `erp-md` 只读 | `ErpAst*:{query,save,update,delete,capitalize,suspend,resume}`、`ErpMd*:query` |
| 项目经理 | `erp-prj`（项目管理）全部 + `erp-md` 只读（员工/往来单位） | `ErpPrj*:{query,save,update,delete,start,suspend,resume,complete}`、`ErpMdEmployee*:query` |
| 生产计划员 | `erp-mfg`（制造管理）工单创建/提交子集 + `erp-md` 只读（物料 BOM） | `ErpMfgWorkOrder:{query,save,update,delete,submitForApproval,cancel}`、`ErpMfgBom*:query`、`ErpMdMaterial*:query` |
| 生产主管 | `erp-mfg`（制造管理）全部（含审核/开工/停工/关闭） | `ErpMfg*:{query,approve,reject,start,stop,resume,close,checkAvailability,reportCompletion}` |
| 作业员 | `erp-mfg` 工单报工子集 `mfg-jobcard`（作业卡管理） | `ErpMfgJobCard:{query,recordWork}` |
| 质检员 | `erp-qa`（质量管理）质检单录入/提让步子集 | `ErpQaInspection:{query,save,update,recordResult}`、`ErpQaNcr:query` |
| 质量主管 | `erp-qa`（质量管理）全部（含 NCR 评审/CAPA 验证/让步审批/召回） | `ErpQa*:{query,save,update,delete,approve,reject,verify,review,escalate,locateTargets,close}` |
| 维护主管 | `erp-mnt`（维护管理）全部（含排程/受理/拒绝） | `ErpMnt*:{query,save,update,delete,accept,reject,schedule,assign}` |
| 维护人员 | `erp-mnt` 维护执行子集（访问单执行/备件消耗） | `ErpMntVisit:{query,start,complete,recordSparePart}`、`ErpMntRequest:query` |
| 审核人 | 各域审核相关 SUBM（取决于审批流配置） | 按审批流分配 `*:{approve,reject}` 权限 |
| 管理员 | **全部域 TOPM + SUBM** + `sys-*`（系统管理全部含工作流/报表/监控）+ `erp-l10n-cn` | 所有 FNPT 前缀全权限（`*:*`）；`nop.auth.skip-check-for-admin`：app `%dev`/`%test` profile 显式 `true`（admin 兜底生效），平台默认 `false`（见 §运行基线） |

> **说明**：上表为收敛粒度的角色→SUBM/FNPT 蓝图（粒度已由「映射粒度裁决」正式确认）。实际权限配置在 `app.action-auth.xml` 按角色关联 SUBM 资源 + `_erp-*.action-auth.xml` 的 FNPT 权限点。当前运行基线 `nop.auth.enable-action-auth=false`（见"运行基线"节），启用操作级拦截后方生效。

> **SUBM 菜单组层 roles 种子已落地（plan 2026-08-09-1600-1 / P1.5a，2026-08-09）**：14 角色域（9 核心 + master-data + hr/ct/b2b + notify）的 delta `erp-*.action-auth.xml` TOPM/SUBM 菜单组资源已全部挂载 `roles=` 静态种子（等价 `nop_auth_role_resource` 静态映射，enforcement OFF 时不生效，翻转后并入 `resourceToRoles` 校验）。落位策略：域级 TOPM 挂该域主角色；菜单组 SUBM 继承域级角色或按蓝图细分（mfg 三角色按 SUBM 组细分、qa 两角色按检验/管理细分、mnt 两角色按排程/执行细分）；per-entity SUBM 不单独挂 `roles=`（菜单组层覆盖可见性，per-entity action 级归 E1.x）。聚合层 `app.action-auth.xml` 的 `erp-sys` TOPM 挂 `roles="admin"`（平台 admin 可见；erp-l10n-cn TOPM 段已于 perf-ux plan 2026-09-28-0906-3 整段移除，其 admin 种子引用随之失效——本句为 2026-10-01 订正）；`erp-notify.action-auth.xml` 的 `notify-inbox` TOPM/SUBM 挂 `roles="user"`（所有登录用户可见，`containsRole` 始终放行）。B 类 5 域（CRM/CS/APS/Logistics/DRP）admin-only 不加种子（P1.3 裁决）。菜单过滤机制：deny-by-default（`SiteMapProviderImpl.containsRole`），`authCascadeUp` 默认 true 仅 child→parent 上级联（父 `roles=` 不向下覆盖子 FNPT 授权），per-entity SUBM 可见性经 FNPT cascade-up + E1.x action 级收敛。

> **可见性判定方法注记（2026-10-05，plan 2026-10-05-0400-3 探针教训）**：判断某角色能否经菜单到达某页面，必须以 `SiteCacheDataBuilder.cascadeResourceToRoles` 级联后的 resourceToRoles 为准（子资源 roles 递归 UNION 进祖先，authCascadeUp 默认 true）——对 auth 文件做静态 roles 字面比对会产生假阳性（实例：mfg 子 FNPT roles=生产计划员 + 页面 roles=生产主管曾被误判「UI 路死授权」，auth-ON 剖面 E2E 断言证伪——e1-2-menu-filter test (f)；另注意 %dev 剖面 enable-action-auth=false 时 getSiteMap 返回未过滤全树，其响应不构成可见性证据）。
>
> **roleId 词表冻结（plan 2026-08-09-1600-1 Phase 1 D2）**：21 业务角色（采购员/销售员/库管员/财务员/资产管理员/项目经理/生产计划员/生产主管/作业员/质检员/质量主管/维护主管/维护人员/审核人/管理员 + HR 专员/薪酬审批人/合同专员/合同审批人/B2B 对账员/B2B 管理员）+ 3 平台角色（`admin`/`nop-admin`/`user`）为本 app `roles=` 值 / `nop_auth_role.roleId` / 平台 `containsRole` 判定的唯一字面基准。「业务角色名即 roleId」策略（与 P1.4a-d 既有 FNPT 种子字面一致），P1.5b 创建 `nop_auth_role` 记录时须逐字复用。
>
> **P1.5a 注记更正（plan 2026-08-25-1956-2 执行，2026-09-05，运行时实证）**：上段「14 角色域 TOPM/SUBM 已全部挂载 roles= 种子」在 enforcement ON 下**不等于目标业务角色菜单可见**，两层事实更正如下。(1) **斜杠失效机理（已修复）**：7 域（md×12/ct×6/b2b×4/mfg×4/qa×3/hr×3/mnt×3 共 35 行）TOPM/SUBM `roles=` 曾用斜杠分隔——平台 csv-set 解析器仅识别逗号，斜杠整串解析为单一无效 roleId → 种子永不匹配（语义性失效）；2026-08 逗号修正已落地（commit a1b09d627，7 文件 35 行仅分隔符、角色成员零增删，jar 内复核 + in-process `resourceToRoles` 注册证明）。(2) **菜单组层种子 Alone 仍不足以产生可见性（未修复，设计缺口登记）**：`SiteResourceBean.removeInactive().fixStatus()` 在一个菜单资源**全部子菜单资源均 inactive** 时自底向上将其置 DISABLED——per-entity SUBM 节点按 P1.5a 设计不挂 `roles=`、其可见性依赖 FNPT cascade-up，故**无任何 FNPT 种子的域（md 全域 0 FNPT）所有 per-entity 节点恒被 deny-by-default 置 disabled → 整域自底向上塌缩**，业务角色（含「管理员」业务角色）在 enforcement ON 下看不到 erp-md 任何菜单。同机理跨域既有拒绝面（与分隔符无关、逗号修正前后均存在）：采购员→erp-pur、销售员→erp-sal、作业员/生产计划员→erp-mfg、质检员→erp-qa、维护人员→erp-mnt（这些域 FNPT 种子仅覆盖审批类角色，无该业务角色的 per-action 种子可级联）。可见的对照面：财务员→erp-fin、库管员→erp-inv、资产管理员→erp-ast、项目经理→erp-prj、生产主管→erp-mfg、质量主管→erp-qa、维护主管→erp-mnt、HR 专员→erp-hr、合同双角色→erp-ct、B2B 双角色→erp-b2b、审核人→erp-pur+erp-sal（其域 FNPT 种子含该角色 → cascade-up 使 per-entity 层有角色 → 不塌缩）。**消除该缺口需要设计决策**（per-entity SUBM 挂种子 / 补 per-action FNPT 种子 / 平台 fixStatus 语义裁决——第三项涉外部仓库），超出 P1.5a「仅分隔符修正」范围，须修订本 owner doc 决策并按保护区流程（auto + dual-agent-approval）另行立项；e1-2-menu-filter 已就位的 md 正向断言（commit a1b09d627）在决策落地前持续红灯，作为该缺口的回归信号。

> **菜单塌缩设计决策落地 + %prod action-auth 灰度翻转（plan 2026-10-01-0313-1 / USC-02a，2026-10-01，双独立子代理批准 [A：GRANT 附 2 条件；B：条件 GRANT 附 4 必须+1 建议；零 DENY]）**：上段登记的设计缺口按选项 (a) 收口——**D1**：6 域（md/pur/sal/mfg/qa/mnt）delta 共 **102 个 per-entity/页面型 SUBM 节点**镜像父菜单组 `roles=` 静态种子（逐字复制不发明授权；机理前提 = `permissionToRoles` 仅聚合带 `permissions=` 资源自身角色集 [全仓 39 文件 0 个 TOPM/SUBM 带 permissions=]、级联仅 child→parent 上行——**SUBM 种子零动作授权面扩散**，新增不变量：SUBM 不得携带 `permissions=`）。**机理精化**（更正上段归因）：per-entity SUBM 由 `applyAuthFilter` 直接置 DISABLED（`SiteMapProviderImpl.java:248-264`），菜单组 SUBM 的塌缩由 `fixStatus()` 触发（`SiteResourceBean.java:350-356`，条件 = children 非空且全部 children inactive 且全部 isMenu）；FNPT 非 menu 不触发 fixStatus。**M2.8 时效性更正**（上段「md 全域 0 FNPT」「mnt 无该业务角色 per-action 种子」过时）：commit 818759a61 已为 md 补 8 FNPT（SupplierApproval 7→采购员 + Currency refresh→管理员，采购员经级联见 erp-md TOPM+md-partner 组、管理员见 md-uom 组）、为 ct 补 3 FNPT 财务员种子（runAccrual/postSettlement/triggerInvoice——**财务员经级联可见 erp-ct**，e1-2 (b)「财务员不见 erp-ct」断言自该时点起失真，本批经 C4 triage 显式扩界对齐）、mnt 实有 维护人员×7 种子（维护人员部分可见 5 节点非整域塌缩）。**塌缩面收敛清单（B 路实测精确口径）**：全塌缩修复 4 面 = 采购员→erp-pur / 销售员→erp-sal / 作业员→erp-mfg / 质检员→erp-qa；半塌缩改善 = 生产计划员→erp-mfg（6 节点残留为 base-only 面）+ mnt/qa 组级；**三类残量登记（fail-closed 方向，非安全面）**：[i] 6 域 base-only 49 个未声明 SUBM（pur 10/sal 9/mfg 17/qa 6/mnt 6/md 1，line/child 页面型，属性追加式修复结构性不可覆盖，维持不可见非回归）；[ii] FNPT 富集域域内半塌缩（财务员→erp-fin 8/15 组死、库管员→erp-inv 7/9、资产管理员→erp-ast 5/7、HR 专员→erp-hr 7/12 + 薪酬审批人 11/12、项目经理→erp-prj 5/8、合同双角色→erp-ct 5/7、B2B 双角色→erp-b2b 3/5，合计 146 个 per-entity/页面型 SUBM——successor 触发 = 对照面域菜单完整性验收需求或下一权限批次，镜像机制同 D1 可机械承接）；[iii] 管理员（业务）→erp-md seed-content 残留（TOPM 13 角色既定不含管理员，属授权面变更另裁）。**B 类 5 域三分法更正**（B 路复核：原「全员不可达」失准）：crm/cs/drp = 零种子真 fail-closed（%prod 全员不可达）；aps = 24 FNPT 生产计划员种子、log = 10 FNPT（库管员，销售员×8+管理员×2）级联部分可见——successor 触发 = crm/cs/drp 生产启用或敏感操作时补角色种子升格 / aps、log 补 TOPM/菜单组种子完成域角色化。**erp-sys 子树修复**：26 个 SUBM（6 菜单组 + 20 叶）补 `roles="admin"`（原顶层 admin 种子被塌缩机理架空），平台 admin 可见面 = erp-sys + notify（**可见 ≠ 可用**：平台实体零权限点，sys 页面动作 %prod 下对所有人 deny）。**%prod 灰度翻转 + 「菜单壳」部署语义**：`%prod` 块 `enable-action-auth: true`（skip-check-for-admin 保持省略继承平台默认 false，DR-1e 不放松）；全操作（含查询 findPage）经 GraphQLActionAuthChecker enforcement（`GraphQLExecutor.java:72/155` + `ReflectionBizModelBuilder.java:363-367` 无注解自动派生 auth）+ query/mutation FNPT 零种子 → 全业务角色页面数据加载 403，UX = 「菜单壳」——此为 %test 既有姿态（P2.4 起）的 %prod 延伸，经探针断言⑤（采购员 ErpPurOrder__findPage → no-permission）固化为**已验收部署语义非故障**；生产启用业务操作须按角色补 per-action FNPT 种子（E1.x 范式）。%prod 探针脚本 `tools/verify-prod-auth-gray.sh`（guard + ①-⑤ 六组断言）为本语义的运行时回归载体。

> **data-auth 行过滤 %prod 灰度翻转 + 实体级窄种子授权（plan 2026-10-01-0523-1 / USC-02b，2026-10-01，双独立子代理批准 [A：DENY→窄种子修订→GRANT 附 C-1/C-2；B：限域 DENY→B-1 实证→GRANT 附 M-1/M-2]）**：**D1 最小矩阵 6 节点 4 文件**（delta 增补 FNPT 节点，M2.8 机制；读=蓝图 `:query` 桶 + 写=动作级窄 `:save` 种子，**`:mutation` 权限串零 roles= 为边界不变量**）：sal `ErpSalOrder:query`→销售员 / qa `ErpQaInspection:query`+`:save`→质检员 + `ErpQaRiskRegister:query`→质量主管 / mnt `ErpMntVisit:query`→维护人员,维护主管 / md `ErpMdCurrency:query`→`财务员,user`（`user`=全体登录用户，`UserContextImpl` 硬编码恒具 user 角色——只读参照数据已接受语义；经级联 erp-md 菜单对全员可见）。**B-1 平台语义发现（实证）**：creator 过滤规则（eq(createdBy,userId)）下被过滤角色经 GraphQL `__save` 恒拒 `nop.err.auth.no-data-auth`——`CrudBizModel.doSave:572` 的 `checkDataAuth(SAVE)` 先于 ORM audit 戳执行，新实体 createdBy=null；载荷显式 createdBy 亦拒。**产品级后果**：sal 域「销售员自建行」在 data-auth ON 下不可达，e2-1/e2-3 sal 隔离证明改单向负向（D1c 显式扩界）；successor 处置方向 = 平台 filter 评估后置戳裁决或应用层规则重设计（非审计列）。**D2 %prod 三开关同批翻转**：`enable-data-auth` + `role-row-filter-enabled` + `use-user-id-for-audit-fields`（enabler）全 ON；正向副作用 = SoDGuard createdBy==userId 比较开始实际生效（此前 flag 关守卫空转）；%test/%prod 差异键全集 = skip-check-for-admin / audit.field-read / sod-enabled。**残量登记**：非最小集实体维持 deny；质量主管/维护主管经 user 兜底无过滤全读（平台主管全见设计）；蓝图偏离（sal update/delete/submitForApproval、qa update/recordResult 本批不授，successor 按需逐动作补种）；蓝图偏离的反向=pass/fail/cancelForBusinessBill/batchApprove/cancel 等 `:mutation` 桶动作零授权（含 A 路实证的 DAO 直读跨行暴露面，随 `:mutation` 零种子保持封闭）。探针 `tools/verify-prod-auth-gray.sh` 扩展 data-auth 断言组（⑥ qa 正向活体 / ⑥' sal 负向 / ⑥'' 菜单壳非豁免面维持）。**R4 审计字段迁移语义（已接受迁移语义登记）**：`use-user-id-for-audit-fields` 为全 app 审计戳语义变化——%prod 翻转后新建行 createdBy/updatedBy = userId 数字串（如 "12"），存量行保持 userName/空值，混合格式影响按 createdBy 分组/展示的报表与 sal 行过滤对翻转前自建行的可见性（翻转前销售员自建行翻后对其不可见）；正反馈 = SoDGuard 的 createdBy==userId 比较自翻转起真正生效（此前 flag 关守卫空转）。

> **审计日志生产化 + 操作级审计启用（plan `2026-10-01-0723-1` / USC-03，2026-10-01，双独立子代理批准 [A：GRANT 附 C-1/C-2/C-3；B：GRANT 附 C-1/C-2/C-3+S-1]）**：**D1** `erp.audit.field-read.enabled` %prod 翻转（唯一 %test ON/%prod OFF 审计键收口）。**D2 操作级审计增量启用**：`nop.auth.graphql.enable-audit: true` + mutation patterns 9 串 `*__approve,*__reverseApprove,*__reverse*,*__cancel*,*__writeOff,*__void*,*__closePeriod,*__reverseClose,*__post*`（matchSimplePatternSet 语义；**B 路 C-1：`*__post`→`*__post*` 补过账 UI 入口族** postVoucher/postSettlement/postElimination/postProcessingFee/postNcr；命中 ≈179 项[双源 663 动作枚举，A/B 两路独立复算 174/176 基准噪声内]——高危四轴 反审核/作废/反结账/处置+红冲族全部落网；audit≠deny 无误伤面[过匹 配代价仅日志量，低频人工动作+异步批吸收]；写 NopAuthOpLog 仅操作名+结果+身份+耗时，无业务载荷）+ `nop.auth.graphql.audit-mutation-patterns` **%prod 单边启用**（%test 曾同批启用、经执行期勘误回退：enable-audit ON 致 dry-run-impact E2E 系统性 15s 连接悬挂[零命中 patterns 仍复现，非写入量；平台 GraphQLWebService 层问题归 successor]；73/73 保持绿的归因是回退本身；测试态「查得到」覆盖由 `TestErpAuditProductionPath` @NopTestProperty 自供 config 承载）。**D3 读路径收口窄种子**：`FNPT:NopAuthOpLog:query`→admin + `FNPT:NopSysChangeLog:query`→admin（app.action-auth.xml sys-oplog-main 转 children 形态；平台 test-orm 整树移除故无 id 冲突；%prod admin 可查询操作留痕与字段级变更史——此前零种子含 admin 全员 403；`:mutation` 零种子不变量维持[业务角色查询归权限矩阵 successor]）。**D4 US-MD-04 关闭口径**：以软停用+引用约束+审计字段三要素关闭（Should·条件触发），不立项变更历史 UI；`erp-md.critical-attributes` 键未接线 + README「原值/新值留痕」承诺不实现两面分别点名（B 路 C-2：who/when 审计列 ≠ 值留痕）；「原因」复合满足 = D2 oplog 无参数，原因由业务结构化列承载（reverseCloseReason 必填守卫+E2E 在位）。**oplog 留存三重缺口登记（B 路 C-3）**：平台无清理机制 + %prod admin 无 UI 删除授权（`:mutation` 零种子）+ shutdown 不 drain 队列——留存策略 successor（触发=量增长实证或生产部署）。「查得到」集成证明 = `TestErpAuditProductionPath`（FIELD_READ_DISCLOSURE + 高危 mutation 留痕落 NopAuthOpLog 经 findPage 查回；双段同步纪律）。

> **roleId 词表已物化为 DB 记录（plan 2026-08-09-2107-1 / P1.5b，2026-08-09）**：上述 24 条 roleId 词表已物化为 `app-erp-all/src/main/resources/_vfs/_init-data/nop_auth_role.csv` 种子记录（21 业务角色中文字面 + 平台 `admin`/`nop-admin`/`user`，逐字复用 P1.5a 冻结词表，经 `DataInitInitializer` 在部署期加载）。同时落地 nop 测试账号：`nop_auth_user.csv`（`USER_ID=1` 显式小整数，密码 "123" 经平台 `CompositePasswordEncoder` 编码）+ `nop_auth_user_role.csv`（nop → 平台 `admin` 角色绑定——**B2 修复**：双命名空间分离，绑定平台 `admin` 角色非业务「管理员」，使 `skip-check-for-admin` 兜底经 `isUserInRole("admin")` 生效）。编码密码往返 Proof + 小整数 userId 存活 Proof + 种子加载 Proof 均通过（`TestAuthSeedEncodingProof` / `TestAuthSeedLoadingProof`）。**双命名空间语义分离注记核验**（§角色体系 L41-45 注记）：实际种子绑定（nop → ROLE_ID=`admin`）与该注记主张一致。enforcement 仍 OFF，翻转归 P2.4。

### 第二批扩展域角色基线（CRM/CS/HR/APS/Logistics/B2B/Contract/DRP）

> 第二批扩展域的角色基线按「是否承载敏感操作」分两类处理：敏感子集（HR 工资审批 / 合同审批电子签 / B2B EDI 对账）已定义角色；非敏感子集显式声明 deferred 范围边界（触发条件明确，非沉默「尚未定义」）。

**A. 承载敏感操作的域（角色已定义）**：

| 角色 | 职责域 | 主要操作 |
|------|--------|----------|
| HR 专员 | human-resource | 员工/合同/考勤/休假维护；提交薪酬核算 |
| 薪酬审批人 | human-resource | 薪酬（Salary）审批（xwf/DIRECT 三轴审批，含个税/社保等薪酬机密数据）|
| 合同专员 | contract | 合同起草/谈判/版本管理；提交合同审批 |
| 合同审批人 | contract | 合同审批与电子签触发（e-signature，含 NEGOTIATION→ACTIVE 迁移门控）|
| B2B 对账员 | b2b | EDI 事务处理、ASN 接收、代码映射维护、B2B 对账确认 |
| B2B 管理员 | b2b | EDI 出站自动化配置、错误升级处理、归档管理 |

> 敏感操作（薪酬审批 / 合同审批 / EDI 对账）的权限点在灰度启用 `enable-action-auth=true` 后按角色绑定 FNPT 资源。运行时权限注解落地归 R2.7（P1-MA3-046 代码侧）+ MA6，本表为角色基线语义锚点。

**B. 非敏感操作的域（测试环境 enforcement 行为已裁决：admin-only）**：

CRM / CS / APS / Logistics / DRP 域的业务操作（线索跟进 / 工单处理 / 排产 / 发运 / 补货）**测试环境裁决为 admin-only 可见**（非 admin 账号受限/不可见），不新建业务角色。

> **Enforcement 行为裁决（plan 2026-08-09-1314-2 / P1.3，2026-08-09）**：在「为每域新建业务角色 + 补 SUBM 种子」与「测试环境沿用 admin-only（非 admin 受限/不可见）」之间二选一，裁定**采纳 admin-only**。理由：
> - 这 5 域不承载敏感操作（无 per-action FNPT 声明、无高危状态迁移），admin-only 不会放行任何应受控的高危动作——admin 经 `skip-check-for-admin` 本就全见。
> - 这 5 域的独立 ERP 角色（客服人员 / 排产计划员 / 物流调度员 / 补货计划员 / CRM 销售员）权限边界尚未设计，此时为测试环境臆造角色种子属投机性工作，违背 owner doc「稳定设计」原则。
> - admin-only 使 E1.2 全量翻转的覆盖边界明确可陈述（见下），不阻塞 14 个核心/敏感域的全量 enforcement 验证。
>
> **对 E1.2 全量翻转的影响（覆盖边界）**：E1.2 翻转后，这 5 域的 SUBM 资源存在（codegen 产出）但未 seed 给任何业务角色 → 非 admin 账号的菜单过滤会隐藏这 5 个域；admin 账号（回归基线）仍全量跑通这 5 域的 E2E。**P2.4 dry-run 影响面清单须登记此覆盖边界**：14 域全量角色化验证 + 5 域（CRM/CS/APS/Logistics/DRP）admin-only。残留风险：若后续某 B 类域出现敏感操作（如 EDI/合同电子签类），须升格为 A 类并补角色（successor）。

- **Successor 触发条件**：该域深化部署、出现敏感操作、或多公司 / 多团队数据隔离需求时——届时新建业务角色并补 SUBM 种子（P1.5a 种子范围随之扩大）。
- **当前基线范围边界**：这些域的 SUBM / FNPT 资源已由 codegen 产出（`_erp-*.action-auth.xml`），翻转后即可按需为新建角色分配对应 SUBM 资源。
- **数据权限独立于操作级开关**：行级 orgId / 角色侧过滤独立于 `enable-action-auth` 开关（见"数据权限"节），经独立灰度门控（默认 OFF，翻转 successor），保证多公司 / 多团队数据隔离不依赖角色映射落地。

## 运行基线（当前拦截状态）

> "已定义 ≠ 默认全部开启"。当前运行基线对**操作级拦截**默认关闭，灰度启用按下方步骤。

| 项 | 当前值 | 说明 |
|----|---------|------|
| `nop.auth.enable-action-auth` | `%test`=true（E1.2 翻启）/ `%prod`=true（USC-02a 灰度翻转，plan 2026-10-01-0313-1，双独立子代理批准）/ `%dev`=false | 操作级拦截：菜单与 FNPT 按 roles 过滤。数据权限独立门控。`%prod` 部署语义见 P1.5a 注记更正后追加的 USC-02a 裁决段（「菜单壳」= 已验收语义）。 |
| `nop.auth.enable-data-auth` | `%test`=true（E2.1 翻启）/ `%prod`=true（USC-02b 三开关同批翻转，plan 2026-10-01-0523-1）/ `%dev`=false | data-auth 管道激活（与 `role-row-filter-enabled` 双层门控）。 |
| `erp.data-auth.role-row-filter-enabled` | `%test`=true（E2.1 翻启）/ `%prod`=true（USC-02b 同批）/ `%dev`=false | 角色侧行级过滤规则激活（双层门控之二，控制 `ErpRoleDataAuthChecker.getFilter`）。 |
| `nop.auth.use-user-id-for-audit-fields` | `%test`=true（E2.1 加翻）/ `%prod`=true（USC-02b 三开关同批翻转，plan 2026-10-01-0523-1）/ `%dev`=false | createdBy auto-stamp 用 userId（row-filter 运行时 enabler，E2.1 执行期发现；R4 审计字段迁移语义见 USC-02b 裁决段登记）。 |
| `nop.auth.skip-check-for-admin` | 平台 IConfigReference 默认 `false`（DR-1e，`NopAuthConfigs.java:77` 单一来源）；app `%dev`/`%test` profile 显式 `true`（admin 兜底可生效），`%prod` 继承平台默认 `false`（安全姿态，prod 翻转 successor 裁决） | 管理员跳过权限检查（dev/test 生效；action-auth OFF 时无运行时效果，翻转后才生效） |
| `erp.audit.field-read.enabled` | `%test`=true（E4.2 翻启）/ `%prod`=true（USC-03 翻转，plan 2026-10-01-0723-1）/ `%dev`=false | E4.2 保密字段读访问审计：授权用户读 masking 字段明文 → 写 `NopAuthOpLog`。翻转注记见 E4.2 段。 |
| `nop.auth.graphql.enable-audit`（+ audit-mutation-patterns） | 未设=OFF（平台默认）→ `%prod`=true（USC-03 单边启用，plan 2026-10-01-0723-1）；`%test` 曾同批启用、经执行期勘误回退 false（enable-audit ON 致 E2E HTTP 层连接悬挂，D2 勘误） | GraphQL 操作级审计：命中 patterns 的高危写操作（审批轴/红冲族/作废/核销/期间/过账，≈179 项）写 `NopAuthOpLog`（仅操作名+结果+身份，无业务载荷）。详见 USC-03 裁决段。 |

> **壳层客户端守卫 admin 旁路镜像（plan 2026-10-08-0600-1，2026-10-08，跨仓 dual-agent-approval 双批准 [A：GRANT 附 C-1..C-4；B：GRANT 附 M-1..M-5]）**：nop-chaos-next 壳层前端的两层字面角色判定（`usePermissionGuard` 路由守卫 + `filterMenusByRoles` 菜单过滤）曾对平台 admin 账号 403/裁剪全部业务角色 scoped 路由——P1.5a 菜单种子按设计不含平台 admin（§L42「平台 admin 不依赖 roles 种子（它走兜底）」），服务端 `%dev`/`%test` 经 `skip-check-for-admin` 全量下发站点地图，但客户端守卫无 admin 概念，浏览器层 admin 全系统访问承诺断裂（2026-10-08 实证：nop 登录后 `ErpMdPartner-main` 等 403 + crud master-data E2E 红）。修复 = 客户端镜像服务端 `isSkipForAdmin` 字面（`PLATFORM_ADMIN_ROLES=['admin','nop-admin']`，shared 单源；**旁路只在函数体内生效**，菜单过滤结构语义不变）。**门控不对称性登记（已知分歧，非缺陷）**：服务端旁路受 `nop.auth.skip-check-for-admin` profile 门控（`%prod`=false），客户端镜像无条件——`%prod` 下服务端已对 admin 预过滤站点地图（可见面 = erp-sys + notify + `user` 项），客户端不可能「变出」未下发的路由，数据/动作仍由服务端 FNPT/data-auth enforcement 把守（「菜单壳」「可见 ≠ 可用」姿态不破），客户端守卫是 UX 镜像而非安全边界。另一既有分歧随注记登记：服务端 `containsRole` 对含 `user` 角色的资源恒放行，客户端未镜像（每个登录态恒带 `user` 角色 + 种子显式 `roles="user"` 项经字面交集命中，实际无害）。非 admin 用户（含业务角色「管理员」中文字面）行为逐字不变（负向单测承载回归网；e1-2-menu-filter 仅覆盖服务端 REST，对客户端零断言——UI 层 ForbiddenPage 负向断言缺位归 successor 候选）。

> **profile 化预置（plan 2026-08-09-0751-3 / P2.1，2026-08-09）**：三开关（`nop.auth.enable-action-auth` / `nop.auth.enable-data-auth` / `erp.data-auth.role-row-filter-enabled`）已在 `app-erp-all/src/main/resources/application.yaml` 的 `%dev`/`%test`/`%prod` profile 块预置为 config 变量（默认全 OFF，与平台有效默认一致，不改运行时）；`skip-check-for-admin` dev/test 显式 `true`、`%prod` 省略（继承平台默认 false，DR-1e 安全姿态）。灰度粒度 = config 变量，后续翻转无需改代码。**翻启节奏**：`enable-action-auth` 随 P2.4（dry-run 门控）；`enable-data-auth` + `role-row-filter-enabled` 随 E2.1 同时翻启（双层门控须同时开启）；`%prod` 保持 OFF（successor，触发条件 = 测试环境全绿验收 + 生产灰度计划人工批准）。

> **admin 兜底 E2E 就绪基线（plan 2026-08-09-2210-1 / P2.2a，2026-08-09）**：P2.1 在 `%dev`/`%test` 预置的 `skip-check-for-admin: true` 此前在 E2E 运行时**不生效**——根因是 Playwright webServer（`playwright.config.ts` webServer.command + 镜像 `_tmp-server.sh`）以 `java -jar` 启动且**未激活任何 Quarkus profile**（Quarkus `java -jar` 打包件默认激活空 default profile，`%dev` 仅 `mvn quarkus:dev` 自动激活），故 `%dev`/`%test` 块均不读 → E2E 有效 skip-check = 平台默认 false。P2.2a 经在 webServer.command + `_tmp-server.sh` 两处单一真相源同步追加 `-Dquarkus.profile=test` 闭环（激活 `%test` profile 块），并运行时双 Proof 核验：(1) **config 侧**——`_tmp/e2e-server.log` 的 `nop.config.vars=` 块实测 `nop.auth.skip-check-for-admin=true`（effective，来自 `%test` 块）+ 三开关保持 `false`；(2) **角色侧**——`POST /graphql` `LoginApi__login(loginType:1, principalId:"nop", principalSecret:"123")` 响应 `userInfo.roleInfos=[{roleId:"admin",roleName:"平台管理员"}]`，即 `LoginServiceImpl.buildUserContext` 经 `nop_auth_user_role`→`nop_auth_role` join 解析得 `IUserContext.getRoles()={admin}` → `isUserInRole("admin")=true`（`DefaultActionAuthChecker.isPermitted` 兜底条件之二闭环）。**就绪 ≠ 通过**：skip-check 在 live enforcement（action-auth 翻启）下真正放行 admin 的充分性证明归 P2.4（dry-run 门控）；本基线只交付必要条件（config 生效 + 角色解析）+ 全 E2E 套件绿（enforcement OFF，零回归）。**E2E profile 激活连带效应**：`%test` 块仅 4 键（nop.auth.*/erp.data-auth.*，无 Quarkus 内建键），且 `quarkus.devservices.enabled=false` 顶层始终生效 → 无框架级 test-mode 副作用（启动日志含 `nop.profile.not-exists:test` WARN 为 Nop 自身 profile 命名注册表检查，独立于 Quarkus `%test` 块解析，effective value 已证来自 %test 块，不影响结论）。

> **playwright `allow-create-default-user` flag 裁决（plan 2026-08-09-2210-1 / P2.2a，2026-08-09）**：webServer.command + `_tmp-server.sh` 的 `-Dnop.auth.login.allow-create-default-user=true` **保留**（P1.5b Deferred 交接裁决）。理由：P1.5b auth CSV 种子（`nop_auth_user.csv` 单行 nop userId=1）使 `LoginServiceImpl.addDefaultUser()` 的 `if (dao.count() > 0) return` 守卫跳过 → flag 退化为**无害 fallback**（不创建重复 nop）；保留提供抗种子回退（CSV 损坏/移除）兜底，零运行时成本。清理（去冗余）被拒绝——若种子加载失败则无 fallback 致 E2E 登录失败无兜底。

> **P2.4 dry-run 门控通过（plan 2026-08-10-0741-1 / P2.4，2026-08-10）**：action-auth 正式翻启——`app-erp-all/src/main/resources/application.yaml` `%test` 块 `enable-action-auth: true`（L62，单行 config 变量翻启，data-auth 双开关 + role-row-filter 保持 false 归 E2.1）。三项交付闭环：(1) **admin 全 E2E 零回归（skip-check live 充分性，fold P2.2a Deferred）**——admin（nop）在 action-auth ON 下跑代表集（crud master-data + dashboards finance + reports balance-sheet + business-actions maintenance-visit + fin-bad-debt-reverse-approve），5 passed / 2 pre-existing failed（fin `erp.err.fin.posting.period-not-found` 业务逻辑回归，非权限拒绝），**零新增 `nop.err.auth.no-permission`** = skip-check 在 live action-auth 下两条消费路径（`DefaultActionAuthChecker.isPermitted` + `SiteMapProviderImpl.filterAllowedMenu`）真正放行 admin 的充分性证明。(2) **enforcement 拒绝形状运行时确认（fold P2.3 Deferred）**——`role-restricted` 调 FNPT 声明动作 `ErpFinBadDebt__writeOff` 经 `expectActionDenied({ errorCode: NO_PERMISSION, token: '没有访问权限' })` 实测形状 `{data:null, errors:[{message:"没有访问权限"}], extensions:{"nop-error-code":"nop.err.auth.no-permission","nop-status":-1}}` + HTTP 200，与 P2.3 静态表征完全一致（`ENFORCEMENT_ERROR_CODES` 常量值收敛无需调整，`_helper.ts` JSDoc 由静态→运行时已确认）。(3) **受限账号 403 影响面清单就绪**——`role-restricted` 遍历 61 项 FNPT 声明子集，三类分布：denied=5 / bypassed=28（approve/reverseApprove 模式覆盖缺口）/ inconclusive-arg-mismatch=28；清单落盘 `docs/testing/permissions-enforcement-dry-run-impact.md` 作为 E1.1 分批进入门。**测试基建 finding（已修）**：`GraphQLClient` auth 传输 gap（`page.request` 不携带 flux 前端 token + `__Host-nop-token` cookie 因 `__Host-` 前缀 Secure 约束不被发送）→ 修为显式注入 `Authorization: Bearer <token>` header；`callMutation` 补返 `json` envelope（支撑 errorCode 断言）。enforcement 状态：action-auth ON（dry-run 持续至 E1.x），data-auth 双层保持 OFF（归 E2.1）。

**灰度启用操作级拦截的步骤**：
1. 在 `app-erp-all/src/main/resources/application.yaml` 设 `nop.auth.enable-action-auth: true`。
2. 按角色配置 `FNPT` 资源授权（`*.action-auth.xml` 已就绪，无需新增资源点）。
3. 启用后菜单按角色过滤、未授权资源标记 DISABLED。
4. 灰度范围建议：先对高危操作（反审核/作废/反结账/处置）开启，再逐步铺开。

> **行业参照**：Axelor 等 ERP 的 portal/模块权限也是"权限定义随模块安装生效、默认非全开"（见 `docs/analysis/erp-survey/2026-06-30-0000-axelor-open-suite.md`），"已定义≠默认开启"是行业常态。

### action-level 权限声明层（R2.7 / P1-MA3-046，config-gated）

> 来源：plan `2026-07-31-0310-2-r2-7-api-contract-consistency.md` Phase 4。A3.6 审计 P1-MA3-046 发现全域敏感动作零运行时权限保护 + FNPT 粒度粗（每实体仅 `{Entity}:query`/`{Entity}:mutation`，敏感动作坍缩进 `mutation` 桶）。本节建立 **per-action FNPT 声明层**，保持 enforcement OFF。

**已落地（声明层，enforcement 仍 OFF）**：在高危域的 delta `erp-*.action-auth.xml`（`x:extends` 生成基，非生成文件）为最高危敏感动作声明**独立 per-action FNPT 权限点**（不坍缩进泛化 `mutation`），并用 `<resource ... roles="...">` 属性承载**静态 role-resource 种子**（Nop 原生静态映射，运行时并入 `permissionToRoles`，等价 `nop_auth_role_resource` 静态种子）：

> **菜单可见性层（TOPM/SUBM roles）与敏感动作层（per-action FNPT roles）双层已就绪（P1.5a，2026-08-09；per-entity 层种子 USC-02a 扩充，2026-10-01）**：收敛粒度的两个层面均已落地静态 `roles=` 种子——(1) 菜单组可见性层：14 角色域 TOPM/SUBM `roles=` 种子（P1.5a）+ sys `admin` + notify `user`（l10n-cn 已移除）；**per-entity/页面型 SUBM 种子：作用域限定为 6 域（md/pur/sal/mfg/qa/mnt）delta 声明节点 102 个 + `app.action-auth.xml` erp-sys 子树 26 个（USC-02a，双独立子代理批准）——不写全域性「在位」**，其余域 per-entity 可见性仍依赖 FNPT cascade-up 单通道（三类残量见 P1.5a 追加裁决段）；(2) 敏感动作层：9 域 per-action FNPT `roles=` 种子（P1.4a-d）+ M2.8 增补（md 8/ct 3）。enforcement 翻转（P2.4 %test / USC-02a %prod）后，菜单按角色过滤（deny-by-default）+ 敏感动作按角色拦截同时生效。per-entity query/mutation 的 action 级授权归 E1.x（P2.4 dry-run 影响面清单登记）。**不变量：TOPM/SUBM 不得携带 `permissions=`**（否则镜像种子将桥接进 permissionToRoles，破坏「菜单可见性 ≠ 动作授权」分离）。

> **auth 种子就绪（plan 2026-08-09-2107-1 / P1.5b，2026-08-09）**：auth 表 CSV 种子已落地（24 `nop_auth_role` 角色记录 + nop 测试账号 userId=1 绑平台 admin 角色），enforcement 仍 OFF（三开关 profile 预置默认 false），翻转归 P2.4。P2.2a（admin 兜底 E2E 基线）的账号/角色前置已满足。

> **角色账号池就绪（plan 2026-08-10-0119-1 / P2.2b，2026-08-10）**：E1.1 五高危域 8 授权角色各 1 角色账号 + 1 通用受限账号（共 9 账号，userId 2-10）种子已追加至 `nop_auth_user.csv` + `nop_auth_user_role.csv`（密码 "123" 复用 nop BCrypt hash），enforcement OFF 下惰性加载。`loginAsRole` 占位已填充真实 ROLE_ACCOUNTS 映射（`tests/e2e/flux/negative/_helper.ts`），使 E1.x 负向 spec + P2.4 dry-run 可插拔真实受限账号。双命名空间 Proof：`role-biz-admin`（userId=3）运行时解析为业务「管理员」非平台 `admin`（不触发 skip-check）。E1.2 全量域角色账号扩展按 `role-<slug>` 命名 + 小整数 userId 追加行机制（无机制性返工）。

> **E1.1 五域 enforcement 闭环（plan 2026-08-10-0739-1 / E1.1，2026-08-10）**：在 action-auth ON（P2.4 dry-run）基线上，对 finance/b2b/manufacturing/inventory/hr 五高危域逐域闭环 enforcement 覆盖（声明 FNPT → checker 执行 → 真拒绝）。**根因裁决（load-bearing）**：「per-action FNPT 已声明」≠「enforcement 已覆盖」——`GraphQLActionAuthChecker.isAllowAccess(auth, ctx)`（`GraphQLActionAuthChecker.java:118-145`）当 `auth == null` 即放行。auth 元数据来源分两路：(1) Java `@BizMutation` 方法经 `ReflectionBizModelBuilder.buildActionField:330-336` **恒定**附加非空 `ActionAuthMeta`（即便无 `@Auth` 注解也自动派生 permission `{bizObj}:{opType}|{bizObj}:{action}`）→ enforcement 路径必达 → restricted 被拒；(2) xbiz `<mutation>` **无 `<auth>` 子元素**经 `BizModelToGraphQLDefinition.toOperationDefinition:80`（`field.setAuth(actionModel.getAuth())`）→ `field.getAuth() == null` → `isAllowAccess(null) = true` → **bypass**（action-auth.xml 的 FNPT 声明仅建 permissionToRoles 映射，不触达 field.auth）。`approve`/`reverseApprove` 非 CrudBizModel Java 基类方法，而由平台 `nop-wf-core/_vfs/nop/wf/base/approval-support.xbiz` 经 xbiz delta 注入。
> - **重归类终态（E1.1 五域，权威 = 静态裁决从源码机制派生）**：denied = **18 项**（Java @BizMutation 重归类——fin `ErpFinVoucher.post/reverse` + `ErpFinAccountingPeriod.closePeriod/reverseClose`、b2b `ErpB2bEdiDoc.markSent/cancel/markAcknowledged/markError/retry/archive` + `ErpB2bAsn.handleInboundWebhook/matchPurchaseOrder/createReceiveFromAsn/retryMatch`、mfg `ErpMfgWorkOrder.start/close/cancel`、hr `ErpHrLeaveRequest.approve`、inv `ErpInvStockMove.confirm`）+ denied 锚点 5 项（fin writeOff/reverseApprove + hr markPaid/voidSalary + inv landedCost.approve，P2.4 已闭环）= **23 项 denied**；bypassed = **2 项**（xbiz `<mutation>` 无 `<auth>`——mfg `ErpMfgSubcontractOrder.approve` + hr `ErpHrSalary.approve`）。
> - **修复方案 = 方案 (a)：保留层 xbiz `<mutation>` 内补 `<auth permissions="..."/>`**（permission 与 action-auth.xml FNPT 声明字面一致，checker 经 permissionToRoles 映射判定）。2 bypassed 项的 xbiz 编辑**被系统权限规则阻塞**（`**/_*.xbiz` deny 规则 glob 实现将 `_vfs` 路径段纳入匹配，连带阻塞保留层无下划线 xbiz），已登记 ask-first 暂停点 + 具体 diff + `test.fixme` 标记于 mfg/hr spec，待人工批准 xbiz `<auth>` 补齐后去 fixme 激活。E1.2 范围 pur 12 + sal 14 + ast 1 = 27 项 bypassed 同模式，Phase 1 根因裁决已为 E1.2 冻结输入。
> - **五域正负向 Proof**：5 spec 文件 / 12 test（10 active + 2 fixme，flux 引擎 `playwright --list` 全解析通过）——每域授权角色正向（enforcement 通过 = 种子授权 CAN）+ restricted 负向（真拒绝 `nop.err.auth.no-permission`）双侧 Proof；灰度纪律 admin→auth-positive→restricted-negative 内联。runtime 绿归 Closure Gates（服务器启动）。闭环率 = 23/25 E1.1 动作（92%），2 项 pending 人工批准 xbiz 编辑（保护区域硬约束）。完整重归类表 + 根因裁决记录见 `docs/testing/permissions-enforcement-dry-run-impact.md`；负向测试范式见 `docs/testing/e2e-runbook.md` §E1.1 五域负向测试范式。

> **E1.2 全量 19 域 enforcement 闭环（plan 2026-08-10-1404-1 / E1.2，2026-08-10）**：在 E1.1 五域闭环基线上，对剩余 14 域（pur/sal/ast/inv-residual/fin-residual/mfg-residual/hr-residual/prj/qa/mnt + ct 静态归类）逐域闭环 action enforcement。**E1.1 冻结输入消费**：E1.1 根因裁决「xbiz `<mutation>` 无 `<auth>` → field.auth=null → bypass」+ 修复方案「保留层 xbiz 补 `<auth permissions="..."/>`」+ 五域闭环范式直接复用。**全域 bypassed 闭环**：pur 8 实体 + sal 7 + ast 6 + inv/fin/mfg/hr 残留 + prj/qa/mnt 新增的 xbiz approve/reverseApprove `<mutation>` 全部补 `<auth>`。**ct 8 项归类**：静态裁决全 denied（Java @BizMutation 天然闭环）。**执行期 4 类缺漏补救**（详见 `docs/testing/permissions-enforcement-dry-run-impact.md` §E1.2 闭环结果）：(1) 25 缺失 reverseApprove FNPT 跨 9 域补声明 roles=管理员；(2) ast FNPT roles slash→comma 修正 6 项（`csv-set` 解析器不识别 `/` 分隔，**平台契约：roles= 多角色必须逗号分隔**）；(3) ErpInvCostAdjust xbiz `<arg>`/`<return>` 补齐（mutation 缺 arg 致 GraphQL undefined-field-arg 先于 enforcement）；(4) 审核人跨域审批账号种子（userId 20）。**角色账号池扩展**：14 角色域全集（userId 11-19）+ 审核人（userId 20）+ ROLE_ACCOUNTS 映射。**菜单过滤覆盖边界 + 运行时 finding**：菜单可见性经 FNPT cascadeUp 驱动（`SiteCacheDataBuilder.cascadeResourceToRoles` L221-232）——有 FNPT `roles="<role>"` 的角色稳定见各自域；无 FNPT 本角色域的角色（采购员等）菜单可见性受限，深化菜单种子补齐归 successor。**全量正负向 Proof**：5 spec / 37 tests 全绿（flux 引擎，action-auth ON；E1.1 17 + E1.2 20 含 menu-filter 3），含 E1.1 域残留 bypassed re-Proof。全 reactor BUILD SUCCESS + 全 mvn test 0 回归 + compliance 零漂移。enforcement 状态：action-auth ON（%test profile），data-auth 双层保持 OFF（归 E2.1）。

> **E2.1 data-auth 双开关翻启 + 单组织基线零回归（plan 2026-08-10-2059-1 / E2.1，2026-08-10）**：在 action-auth ON（E1.2 闭环）基线上，**首次翻启 data-auth 双层门控**——`%test` profile `nop.auth.enable-data-auth: true`（L63）+ `erp.data-auth.role-row-filter-enabled: true`（L68），同时加翻 `nop.auth.use-user-id-for-audit-fields: true`（L65，row-filter 运行时必要 enabler：`AuthHttpServerFilter.initUserContext` 仅当此 flag=true 时 `ctx.setUserRefNo(userId)`，否则 createdBy stamp 为 "sys"，filter `eq(createdBy,userId)` 永不命中）。`%dev`/`%prod` 保持 OFF（安全姿态，prod 翻转 successor）。
> - **sal roleId 实时缺陷 Fix（load-bearing）**：`erp-sal.data-auth.xml` 6 处 `roleIds="业务员"` → `roleIds="销售员"`（与 P1.5a 冻结词表 + `nop_auth_role.csv` L3 种子逐字一致）。修正前「销售员」用户不匹配「业务员」role-auth → 落 user 兜底 → 销售员行级过滤被静默击败。修正后销售员 row-filter 真正生效。连带修正：`TestErpRoleRowFilterIsolation.ROLE_SALESPERSON` + `TestErpDataAuthStructure.ROLE_SALESPERSON`（后者 Phase 1 漏列，Phase 2 全 reactor mvn test 触发其失败时按同等原则补修）。
> - **admin data-auth 匹配行为裁决（实证 + 机制证据）**：裁决 = admin 经平台 `user` 兜底零回归——sal/qa 规则末位 `<role-auth roleIds="user">` 无 filter，`ObjDataAuthModel.isUserInRole` 对 `roleIds="user"` 总命中（平台对所有登录用户隐式赋 `user` 角色），故 nop 即便未绑业务「管理员」也命中 user 兜底 → 全见。未补 admin role-auth（非必要 + 避免双命名空间混淆）。后端 Proof `TestErpRoleRowFilterIsolation.testAdminSeesAllAndUserFallbackNoShadow` 双重印证。
> - **orgId 维解耦（refine roadmap E2.1 表注）**：orgId 维隔离经独立开关 `erp.multi-company.org-isolation-enabled`（默认 false）门控，与 data-auth 双开关解耦。sal/qa data-auth 规则均无 orgId 过滤列。故 E2.1 翻启**不激活 orgId 维**。多公司 orgId 隔离深化归 Non-Goal。
> - **filter-active smoke Proof**：`e2-1-data-auth-filter-active.smoke.spec.ts`（2 tests）——sal 销售员行集收敛（仅见自己创建的单据）+ admin 全见；qa admin 不 fail-closed（质检员 row-filter 被 action-auth 门控，归 successor）。后端 Proof 双重绿：`TestErpRoleRowFilterIsolation` 2/0/0 + `TestErpDataAuthStructure` 4/0/0。完整结果见 `docs/testing/permissions-enforcement-dry-run-impact.md` §E2.1。

> **审批邻接三动作 auth 补齐（plan `2026-08-25-1956-3` / R1-E1-2，2026-09-05）**：E1.x 闭环范围（approve/reverseApprove 对）之外的审批邻接 xbiz mutation——`submitForApproval`/`reject`/`withdrawApproval`——117 处 / 11 模块 / 39 文件保留层 xbiz `<mutation>` 首子元素补 `<auth permissions="..."/>`（E1.1 同款修复，消除 `field.auth=null` fail-open 旁路：restricted 曾可无权限校验执行审批轴状态变更）。**映射基线**（权限点复用，不新增 FNPT/种子）：`submitForApproval`→`<Entity>:mutation`（编制者轴，生成 FNPT）；`reject`→`<Entity>:approve`（审批者轴，delta FNPT）；`withdrawApproval`→`<Entity>:reverseApprove`（撤审轴，delta FNPT）；例外 `ErpCsTicket`（cs 无 `:approve`/`:reverseApprove` FNPT 声明且零 roles 种子）按预裁决映射到未声明权限点 = fail-closed admin-only（非 fail-open），successor = cs 域引入业务角色/FNPT 种子时一并声明并补角色映射。**种子边界注记**：`:mutation` 全 39 实体零角色种子 → `submitForApproval` 对业务角色 fail-closed admin-only（映射复用既有权限点属计划 Non-Goal「不新增种子」边界内既有姿态，非回归）；`reject`/`withdrawApproval` 正向主体 = 既有种子角色（pur/sal 审核人、prj 项目经理、reverseApprove=业务「管理员」）。**census 归零**：全仓保留层 xbiz mutation 195/195 全部携带 `<auth>`（或 Java 面等价 ActionAuthMeta），零无 auth mutation。**运行时 Proof**：`tests/e2e/negative/e1-3-approval-adjacent-auth.smoke.spec.ts` 11 tests 绿（负向 restricted 三动作族 × pur/sal/prj + cs 双主体 fail-closed 断言；正向 admin 三动作族 + 审核人/项目经理 reject + 管理员 withdrawApproval），既有 E1.1/E1.2 spec 15 tests 零回归；全 reactor `mvn clean install -DskipTests` + `mvn test` BUILD SUCCESS。逐实体映射表（Phase 1 冻结输入）见 `docs/testing/permissions-enforcement-approval-adjacent-xbiz-auth-mapping.md`。

| 域 | 实体 | 独立 FNPT 点 | roles 种子（角色） |
|----|------|-------------|------------------|
| finance | ErpFinVoucher | `:post` / `:reverse` | 财务员 |
| finance | ErpFinAccountingPeriod | `:closePeriod` / `:reverseClose`（反结账 kill-switch） | closePeriod=财务员 / reverseClose=管理员 |
| finance | ErpFinBadDebt | `:writeOff` / `:reverseApprove` | writeOff=财务员 / reverseApprove=管理员 |
| b2b | ErpB2bEdiDoc | `:markSent` / `:markAcknowledged` / `:markError` / `:retry` / `:archive` / `:cancel`（EDI 信封全生命周期） | markSent/markAcknowledged=B2B 对账员 / markError/retry/archive/cancel=B2B 管理员 |
| b2b | ErpB2bAsn | `:handleInboundWebhook`（入站 webhook 高危）/ `:matchPurchaseOrder` / `:createReceiveFromAsn` / `:retryMatch`（ASN 全生命周期） | handleInboundWebhook=B2B 管理员 / matchPurchaseOrder/createReceiveFromAsn/retryMatch=B2B 对账员 |
| b2b | ErpB2bPartnerProfile | `:activate` / `:suspend` / `:deactivate`（凭证/安全生命周期，管 `webhookSecret` 载体） | B2B 管理员 |
| manufacturing | ErpMfgWorkOrder | `:start` / `:close` / `:cancel` | 生产主管 |
| manufacturing | ErpMfgSubcontractOrder | `:approve`（委外审批） | 生产主管 |
| inventory | ErpInvStockMove | `:confirm` | 库管员 |
| inventory | ErpInvLandedCost | `:approve` | 库管员 |
| human-resource | ErpHrLeaveRequest | `:approve` | HR 专员 |
| human-resource | ErpHrSalary | `:approve`（薪酬机密）/ `:markPaid` / `:voidSalary`（作废已审核未发放薪酬） | 薪酬审批人 |
| assets | ErpAstDisposal | `:approve`（资产处置审批） | 资产管理员/管理员 |
| purchase | ErpPurRequisition / Order / Receive / Invoice / Payment / Return | `:approve` / `:reverseApprove`（审批集 6 实体） | approve=审核人 / reverseApprove=管理员 |
| sales | ErpSalQuotation / Contract / Order / Delivery / Invoice / Receipt / Return | `:approve` / `:reverseApprove`（审批集 7 实体，含 ErpSalContract INLINE xbiz 路径） | approve=审核人 / reverseApprove=管理员 |
| contract | ErpCtSignatureRequest | `:initSignatureRequest` / `:handleSignatureCallback`（webhook 高危）/ `:queryAndUpdateStatus` / `:cancelSignatureRequest` / `:rejectSignature`（电子签全生命周期） | init/handleCallback/cancel/reject=合同审批人 / queryAndUpdateStatus=合同专员 |
| contract | ErpCtContractVersion | `:finalizeVersion` / `:signVersion`（签章门控 FINALIZED→SIGNED） | signVersion=合同审批人 / finalizeVersion=合同专员 |
| contract | ErpCtContract | `:activate`（NEGOTIATION→ACTIVE 审批门控） | 合同审批人 |

**当前运行时行为不变**：`nop.auth.enable-action-auth=false` 保持——声明层仅"已就绪可授权"，不拦截任何调用。`roles` 属性在 enforcement OFF 时不生效，仅在翻转后并入 `permissionToRoles` 校验。

**高危动作升级路径（successor）**：`reverseClose`（反结账）/ `writeOff`（坏账核销）/ `handleInboundWebhook`（B2B 入站）为最高危——其 FNPT 点已声明并 seed 给管理员/B2B 管理员，但**真正 enforcement 翻转**为 config-gated successor（见下方"Deferred"），须人工批准 + 灰度 + 负向隔离测试后分域启用。

**灰度推进路线（staged rollout，successor）**：finance/b2b/mfg/inventory/hr/pur/sal/assets 为首批落地（含全部 A3.6 点名的最高危动作：reverseClose/writeOff/handleInboundWebhook + 各域敏感状态迁移；pur/sal 审批集 approve/reverseApprove per-action FNPT 由 plan `2026-08-09-1400-2` / P1.4a 补齐；mfg 委外审批 + assets 处置 approve per-action FNPT 由 plan `2026-08-09-1400-3` / P1.4b 补齐；**b2b EDI 全生命周期 per-action FNPT**——EdiDoc（markAcknowledged/markError/retry/archive）+ Asn（matchPurchaseOrder/createReceiveFromAsn/retryMatch）+ PartnerProfile（activate/suspend/deactivate）共 10 点 + roles 种子由 plan `2026-08-09-0751-1` / P1.4c 补齐，b2b 域全生命周期（信封+ASN+伙伴）现已完整；**扩展域敏感子集 per-action FNPT**——contract 电子签全生命周期（SignatureRequest init/handleCallback/queryUpdate/cancel/reject + ContractVersion sign/finalize + Contract activate 共 8 点）+ hr 薪酬 voidSalary 共 9 点 + roles 种子由 plan `2026-08-09-0751-2` / P1.4d 补齐，contract 电子签 + 审批门控 + hr 薪酬审核三轴现已完整）；其余（其它域全生命周期 等）的 per-action FNPT 声明随 enforcement 灰度分批补齐（触发条件 = 该域 `enable-action-auth=true` 灰度批准前）。新增高危实体应按本模式直接声明独立 FNPT 点（API 命名约定见 `domain-design-guidelines.md §16A`）。

#### 兜底策略裁决（plan 2026-08-09-1314-2 / P1.3，2026-08-09）

enforcement 开启后，授权判定由**两套互不互换的命名空间**共同覆盖：

- **平台兜底命名空间**：平台内置角色（字面 `admin`/`nop-admin`）经 `nop.auth.skip-check-for-admin=true` **全放行**（跳过 action-auth/resource 校验）。这是唯一的全局兜底机制。
- **业务授权命名空间**：业务角色（财务员/生产主管/薪酬审批人/管理员/…）经 `<resource ... roles="...">` 静态 role-resource 种子**显式授权**对应 FNPT 点（Nop 原生静态映射，运行时并入 `permissionToRoles`）。

> **裁决**：采纳**双命名空间分离**——`skip-check-for-admin` 只认平台内置角色名，业务角色名不可充当兜底；反之，业务角色「管理员」的显式种子也不等于平台 admin 兜底。考虑的替代方案：
> - **(a) 业务角色「管理员」兼任兜底** —— **拒绝**：`skip-check-for-admin` 不识别业务角色名，会导致兜底失效（B2 风险——见 roadmap 横切关注点 2）。
> - **(b) 双命名空间分离** —— **采纳**。
>
> **残留风险**：§角色体系「管理员=平台 superuser」的既有表述与本分离主张存在语义张力（业务角色「管理员」≠ 平台 `admin`），由 §角色体系「管理员」行的双命名空间语义分离注记消解（见下文）。
>
> **既有种子证据（Proof，doc-only 计划证据引用，非测试命令）**——收敛粒度（SUBM + 敏感动作 per-action FNPT + 静态 roles 种子）已部分落地并验证可行，9 域 delta `erp-*.action-auth.xml` 实测行号：
> - **finance** `erp-fin.action-auth.xml`：`ErpFinVoucher:post`/`:reverse`→财务员（L23-30）、`ErpFinAccountingPeriod:closePeriod`→财务员 / `:reverseClose`→管理员（L52-59）、`ErpFinBadDebt:writeOff`→财务员 / `:reverseApprove`→管理员（L86-93）。
> - **b2b** `erp-b2b.action-auth.xml`（plan `2026-08-09-0751-1` / P1.4c，b2b 全生命周期补齐）：`ErpB2bEdiDoc:markSent`→B2B 对账员（L21-24）/ `:cancel`→B2B 管理员（L25-28）/ `:markAcknowledged`→B2B 对账员（L29-32）/ `:markError`→B2B 管理员（L33-36）/ `:retry`→B2B 管理员（L37-40）/ `:archive`→B2B 管理员（L41-44）；`ErpB2bAsn:handleInboundWebhook`→B2B 管理员（L61-64）/ `:matchPurchaseOrder`→B2B 对账员（L65-68）/ `:createReceiveFromAsn`→B2B 对账员（L69-72）/ `:retryMatch`→B2B 对账员（L73-76）；`ErpB2bPartnerProfile:activate`/`:suspend`/`:deactivate`→B2B 管理员（L97-108，凭证/安全生命周期，原自闭合 resource 已转开闭合挂 children）。
> - **manufacturing** `erp-mfg.action-auth.xml`：`ErpMfgWorkOrder:start`/`:close`/`:cancel`→生产主管（L50-59）、`ErpMfgSubcontractOrder:approve`→生产主管（L118-121）。
> - **inventory** `erp-inv.action-auth.xml`：`ErpInvStockMove:confirm`→库管员（L24-25）、`ErpInvLandedCost:approve`→库管员（L115-116）。
> - **human-resource** `erp-hr.action-auth.xml`：`ErpHrLeaveRequest:approve`→HR 专员（L77-80）、`ErpHrSalary:approve`/`:markPaid`→薪酬审批人（L101-108）、`ErpHrSalary:voidSalary`→薪酬审批人（L109-111，plan `2026-08-09-0751-2` / P1.4d，作废已审核未发放薪酬，与 approve/markPaid 同角色对称，PAID 锁定 `ERR_SALARY_LOCKED_AFTER_PAID`）。
> - **assets** `erp-ast.action-auth.xml`：`ErpAstDisposal:approve`→资产管理员/管理员（L77-79）。
> - **purchase** `erp-pur.action-auth.xml`（plan `2026-08-09-1400-2` / P1.4a）：审批集 6 实体 `:approve`→审核人 / `:reverseApprove`→管理员——ErpPurRequisition（L46-53）、ErpPurOrder（L61-68）、ErpPurReceive（L83-90）、ErpPurInvoice（L105-112）、ErpPurPayment（L120-127）、ErpPurReturn（L142-149）。
> - **sales** `erp-sal.action-auth.xml`（plan `2026-08-09-1400-2` / P1.4a）：审批集 7 实体 `:approve`→审核人 / `:reverseApprove`→管理员——ErpSalQuotation（L23-30）、ErpSalContract（L44-51，INLINE xbiz 路径）、ErpSalOrder（L65-72）、ErpSalDelivery（L86-93）、ErpSalInvoice（L107-114）、ErpSalReceipt（L128-135）、ErpSalReturn（L149-156）。
> - **contract** `erp-ct.action-auth.xml`（plan `2026-08-09-0751-2` / P1.4d，contract 电子签 + 审批门控补齐）：`ErpCtSignatureRequest:initSignatureRequest`→合同审批人（L88-90）/ `:handleSignatureCallback`→合同审批人（L92-94，webhook 高危）/ `:queryAndUpdateStatus`→合同专员（L96-98）/ `:cancelSignatureRequest`→合同审批人（L100-102）/ `:rejectSignature`→合同审批人（L104-106）；`ErpCtContractVersion:finalizeVersion`→合同专员（L21-23）/ `:signVersion`→合同审批人（L25-27）；`ErpCtContract:activate`→合同审批人（L17-19，NEGOTIATION→ACTIVE 审批门控）。ContractVersion 两点挂 `ErpCtContract-main` children（无独立 -main，permission 仍 `ErpCtContractVersion:*` 正确 scope）。
>
> 证据佐证三点：(1) 敏感动作可作为独立 FNPT 点脱离泛化 `mutation` 桶；(2) `<resource roles="...">` 静态种子可承载业务角色授权；(3) 注 finance 的 `reverseClose`/`reverseApprove` 种子用的是**业务角色「管理员」**（非平台 `admin`），正凸显双命名空间分离的必要性。

### 浏览器层审批路径已知限制（xwf 4 实体）

> 来源：plan `2026-07-09-2330-1` 权威裁决（NOT FEASIBLE）；M-2（plan `2026-07-20-2200-1`）落地补充。

**4 个 `useWorkflow="true"` 实体的 xwf 审批轴（Payment / Receipt / Disposal / Salary）目前在浏览器层 E2E 不可达**——根因是 nop-wf 的 `WorkflowEngineImpl.newSteps` fallback 在浏览器层调用 `submitForApproval` 时为 submit step 委托 `sysUser(0)` 作 step owner，但 `NopAuthUser.userId` 因 `tagSet="seq"` 覆盖显式 "0" 为 UUID（实测 `3d0538b1...`），致 `allowCallByUser:1053` 拒绝 nop uuid。

**影响范围（4 实体经 xwf 的 approve/submit 路径）：**

| 域 | 实体 | xwf 文件 | 影响 |
|----|------|---------|------|
| purchase | ErpPurPayment | `payment-approval/v1.xwf` | 浏览器层 `submitForApproval`→`approve` 链不可达；后端 BizModel `approve_direct` / DIRECT 三轴审批仍可用（不依赖 xwf） |
| sales | ErpSalReceipt | `receipt-approval/v1.xwf` | 同上 |
| assets | ErpAstDisposal | `disposal-approval/v1.xwf` | 同上；资产处置审批走 DIRECT 三轴 |
| hr | ErpHrSalary | `salary-approval/v1.xwf`（三级链） | 同上；薪资审批走 DIRECT 三轴 |

> **域/实体名订正注记（plan 2026-08-09-1400-1 / P1.6，2026-08-09）**：上表早前将 Payment/Receipt 误标为 finance 域 `ErpFinPayment`/`ErpFinReceipt`——实测真值为 purchase 域 `ErpPurPayment`（`module-purchase/model/app-erp-purchase.orm.xml:923` `erp_pur_payment` `useWorkflow="true"`）与 sales 域 `ErpSalReceipt`（`module-sales/model/app-erp-sales.orm.xml:735` `erp_sal_receipt` `useWorkflow="true"`）。**finance 域 ORM 无任何 `useWorkflow="true"` 实体**（实测 `module-finance/model/app-erp-finance.orm.xml`）。4 实体完整集合 = ErpHrSalary（hr，`module-hr/.../app-erp-hr.orm.xml:722`）/ ErpAstDisposal（assets，`module-assets/.../app-erp-assets.orm.xml:578`）/ ErpPurPayment（purchase）/ ErpSalReceipt（sales），与 2330-1 裁决证据一致。

**替代路径**：4 实体的 DIRECT 三轴审批状态机（`approveStatus` DIRECT 路径，见 `docs/plans/2026-07-05-0540-3`）不依赖 xwf，浏览器层 E2E 可达且全绿。需要多级审批链的业务场景在浏览器层目前无法验证（仅后端单测覆盖）。

**解除条件（满足任一即可）：**

1. nop-wf 平台修复 `sysUser(0)` 在浏览器层的物化路径（nop uuid → 真实 userId=0）
2. nop-wf 提供 API 允许浏览器层显式指定 step owner（破坏审批隔离的设计原则，**不推荐**）
3. 4 实体改回 DIRECT 审批，移除 `useWorkflow="true"`（产品决策）

**详细裁决与探针证据**：见 `docs/plans/2026-07-09-2330-1-use-workflow-browser-e2e-feasibility.md` <!-- doc-ref: example reason="历史/示例路径，目标已不存在" -->（plan 内 §Closure Audit Evidence）。

#### xwf 4 实体 enforcement 语义裁决（plan 2026-08-09-1400-1 / P1.6，2026-08-09）

> 来源：plan `2026-08-09-1400-1`（P1.6）。裁决 4 个 `useWorkflow="true"` 实体（ErpHrSalary / ErpAstDisposal / ErpPurPayment / ErpSalReceipt）approve 动作的**权限点绑定规则**与 **DIRECT 三轴浏览器层负向测试策略**。交叉引用：2330-1（xwf 不可达权威裁决）、P1.3（收敛粒度 = 角色×SUBM + 敏感动作 per-action FNPT + 兜底策略，见 §角色→权限点映射「映射粒度裁决」）。

**A. 权限点绑定规则：approve → 独立 per-action `:approve` FNPT**

裁决：4 实体的 approve 动作**一律经独立 per-action `:approve` FNPT 点**脱离泛化 `:mutation` 桶——与 P1.3 收敛粒度裁决一致（approve 属敏感动作，必须作为独立控制点）。考虑的替代方案与裁定：
- **(a) approve 一律经独立 `:approve` per-action FNPT** —— **采纳**：敏感动作脱离 `mutation` 桶，与 P1.3 收敛粒度 + §action-level 声明层既有模式（finance/b2b/mfg/inventory/hr 已落地的 reverseClose/writeOff/handleInboundWebhook 等独立点）一致。
- **(b) 未声明者暂入 `:mutation` 桶** —— **拒绝**：违背 P1.3（approve 为敏感动作，坍缩进 `mutation` 丧失管控意义），且 enforcement 翻启后无法将 approve 与普通写动作区分。
- **(c) 混合（已声明者经 `:approve`，未声明者先声明再绑定）** —— **拒绝为终态、采纳为过渡**：实质收敛于 (a)——3 实体 approve 点落地后即与 (a) 等价；过渡期（声明未落地）由 admin 兜底 + enforcement 翻启门控兜住（见残留风险）。

**4 实体 `:approve` 声明归属**（声明落地**不在**本裁决——本裁决仅记录归属，确保 P1.5a 种子时 4 实体 approve 点均已存在）：

| 实体 | `:approve` 声明状态 | 归属 | 证据 |
|------|--------------------|------|------|
| ErpHrSalary | **已声明**（`:approve`/`:markPaid`→薪酬审批人） | 本身已落地 | delta `erp-hr.action-auth.xml` L101-108 |
| ErpPurPayment | 未声明（生成文件仅 `:query`/`:mutation`） | sibling P1.4a（`2026-08-09-1400-2`，active） | 生成 `_erp-pur.action-auth.xml` L73-79（无 `:approve`）；delta 未补 |
| ErpSalReceipt | 未声明（生成文件仅 `:query`/`:mutation`） | sibling P1.4a（`2026-08-09-1400-2`，active） | 生成 `_erp-sal.action-auth.xml` L185-191（无 `:approve`）；delta 未补 |
| ErpAstDisposal | **已声明**（`:approve`→资产管理员/管理员） | sibling P1.4b（`2026-08-09-1400-3`，done） | delta `erp-ast.action-auth.xml` L77-79 |

> **残留风险**：在 sibling P1.4a 声明落地前，ErpPurPayment/ErpSalReceipt 的 approve 无独立 per-action FNPT——enforcement 翻启后无法将这 2 实体的 approve 与泛化 `mutation` 区分（ErpAstDisposal 已由 P1.4b 声明、ErpHrSalary 本身已声明，均无此风险）。**缓解**：(1) enforcement 翻启（P2.4/E1.x）门控在 P1.4a 声明 + P1.5a 种子完成之后；(2) 过渡期由平台 admin 兜底（`skip-check-for-admin`）+ enforcement OFF 覆盖。

**B. DIRECT 三轴浏览器层负向测试策略**

裁决：4 实体 enforcement 负向测试路径 = **DIRECT 三轴 approve 为浏览器层 E2E 负向断言主体**；**xwf 审批轴保持后端单测覆盖**（浏览器层不可达，非负向 E2E 缺陷）。考虑的替代方案与裁定：
- **(a) DIRECT 三轴 approve = 浏览器层 E2E 负向断言主体；xwf 轴 = 后端单测覆盖** —— **采纳**：DIRECT 三轴不依赖 xwf（2330-1 已确认浏览器层可达且全绿），可断言"非 admin/未授权角色经 DIRECT 路径 approve 被拒"；xwf 多级链不可达属平台 successor（2330-1 NOT FEASIBLE），后端单测覆盖足够。
- **(b) 仅后端单测覆盖 approve enforcement，浏览器层不测** —— **拒绝**：削弱 enforcement 真拒绝证明（浏览器层是用户实际攻击面，须有端到端负向断言）。
- **(c) 强行修复 xwf 可达性以补浏览器层负向测试** —— **拒绝**：2330-1 权威裁决 NOT FEASIBLE，解除条件属平台 successor（nop-wf 修复 `sysUser(0)` 物化路径）。

**对下游影响（冻结输入）**：
- **P2.1（enforcement 配置 profile 化）**：dev/test profile 可预置 `enable-action-auth=true`，知悉这 4 实体的 DIRECT 三轴 approve 浏览器层 E2E 可覆盖；xwf 轴 enforcement 仅后端单测层验证（profile 化须登记此覆盖边界）。
- **E1.x（高危翻转）**：4 实体 approve 翻启可凭 DIRECT 轴 E2E 负向证据 + xwf 轴后端单测证据推进；DIRECT 轴无浏览器层覆盖缺口。

> **残留风险**：xwf 多级审批链（如薪酬三级链 `salary-approval/v1.xwf`）无浏览器层 E2E 负向证明——仅有后端单测覆盖。按 2330-1 裁决可接受（xwf 浏览器层可达性为平台 successor，非本裁决范围）。**解除条件**：nop-wf 平台修复 `sysUser(0)` 浏览器层物化路径，或 4 实体改回 DIRECT 移除 `useWorkflow="true"`（见上方"解除条件"）。

## 实现机制（平台组件）

- 角色与权限：nop-auth 的 RBAC 体系（用户→角色→资源）。
- 数据权限：nop-auth 的行级过滤（`nopDataAuthChecker`）。
- 审批流：nop-wf 引擎。
- 审计日志：nop-auth 的操作日志。

## 外部主体

本文仅覆盖**内部 ERP 角色**。外部 portal 主体（客户/供应商自助）见 `docs/design/portal/identity-and-access.md`（future extension，非当前基线）。

## 与其他文档的关系

- 角色名与各域 `state-machine.md` 的"角色与权限"节保持一致。
- 业务术语见 `domain-glossary.md`。
- 高危操作的具体状态迁移规则见各域状态机文档。
