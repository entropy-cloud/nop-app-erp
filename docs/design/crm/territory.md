<!-- timeliness: allow reason="规范性机制文档内嵌 gotcha/演进时间线，与机制正文强耦合；历史条目经 WI17 盘点豁免，时间线正文不可迁移（迁移会断开机制上下文）" -->
# CRM 域 - 销售区域管理（Territory Management）

## 目的

设计销售区域管理体系：定义区域层级结构（region → area → branch → team），支持按地理/行业/客户规模分配线索与商机，设置区域销售配额（quota），提供区域维度的管道报表与预测数据分层。

## 边界

- 本模块负责：区域层级树管理、区域分配规则、销售配额管理、区域维度的管道聚合。
- 区域引擎是 CRM `ErpCrmLead` 与 `ErpCrmForecast` 的维度支撑——线索分配时按区域规则自动填充 `lead.territoryId`，预测按 `territoryId` 聚合。
- 本模块不负责：销售团队管理（`ErpCrmTeam` 已有）；线索主数据（`ErpCrmLead`）；预测计算（`sales-forecast.md`）；实际收入回写（sales 域）。
- 本模块实体**建议命名**，待 ORM 计划落地（`model/app-erp-crm.orm.xml` 是 ask-first 保护区域）。

## 设计依据

> 参考 **Odoo sales teams**（`crm_team` / `crm_team_member`）：团队按区域分层，线索自动按规则分配，团队 leader 可查看团队管道。但 Odoo 无独立区域（territory）实体，区域通过 team 层级隐式表达。
>
> 参考 **Salesforce territories**（`Territory` / `Territory2` / `Territory2Model`）：三层树形结构（`Territory2Model → Territory2 → Territory2`），支持按地理/行业/客户规模自动分配，配额（quota）按 territory 管理，管道报表按 territory 分层展示。Salesforce 有完整 territory 管理架构，包含 assignment rules 和 territory hierarchy。

## 实体清单

> 表前缀 `erp_crm_`、类名 `ErpCrm*`、字典 `erp-crm/*`。

### ErpCrmTerritory（销售区域节点）

| 字段 | 含义 | 参考 |
|------|------|------|
| id/code/name/orgId | 标准 | — |
| parentId | 父区域（→ErpCrmTerritory，自引用树形结构） | 🟢 Salesforce `Territory2.parentId` |
| territoryType | dict `erp-crm/territory-type`：REGION（大区）/ AREA（地区）/ BRANCH（分公司）/ TEAM（团队） | 🟢 Salesforce `Territory2Model` |
| managerId | 区域负责人（→User） | 🟢 Odoo `crm_team.user_id` |
| description | 区域描述（覆盖范围说明） | — |
| fullPath | 路径冗余（如 "/华东/上海/浦东"，加速树形查询） | — |
| level | 层级深度（0=根，1=region, 2=area, 3=branch, 4=team） | — |
| isActive | 是否启用（停用的区域不再分配新线索） | 🟢 Salesforce `Territory2.isActive` |
| isLeaf | 是否叶子节点（分配规则通常落到叶子层级） | — |
| sortOrder | 同级排序 | — |
| 标准审计字段 | | |

**层级示例**：

```
华北（REGION）
  ├─ 北京（AREA）
  │   ├─ 北京分公司（BRANCH）
  │   ├─ 天津小组（TEAM）
  │   └─ ...
  ├─ 东北（AREA）
  │   └─ ...
  └─ ...

华东（REGION）
  ├─ 上海（AREA）
  │   ├─ 浦东小组（TEAM）
  │   └─ ...
  └─ ...
```

### ErpCrmTerritoryAssignmentRule（区域分配规则）

| 字段 | 含义 | 参考 |
|------|------|------|
| id/orgId | 标准 | — |
| ruleName | 规则名称 | 🟢 Salesforce `AssignmentRule` |
| priority | 规则优先级（数字越小越优先） | — |
| territoryId | 目标区域（→ErpCrmTerritory） | — |
| conditionType | dict `erp-crm/assignment-condition-type`：GEOGRAPHY（按地理）/ INDUSTRY（按行业）/ CUSTOMER_SIZE（按客户规模）/ CUSTOM_FIELD（按自定义字段） | 🟢 Salesforce territory assignment rules |
| conditionValue | JSON 条件值（如 `{"province": ["上海", "浙江", "江苏"]}` 或 `{"industry": ["制造业", "金融"]}`） | — |
| assignmentMethod | dict `erp-crm/assignment-method`：ROUND_ROBIN（轮流分配）/ LOAD_BALANCED（按负载）/ MANUAL（手动） | 🟢 Odoo 线索分配规则 |
| groupId | 目标团队（→ErpCrmTeam，与 territoryId 配合，分配线索到区域内的特定团队） | — |
| isDefault | 是否默认规则（无匹配时使用） | — |
| isActive | 是否启用 | — |
| 标准审计字段 | | |

**预置条件类型说明**：

| conditionType | conditionValue 示例 | 匹配逻辑 |
|---------------|---------------------|----------|
| GEOGRAPHY | `{"province": ["上海", "浙江"]}` | 线索 `companyName` 所属省/市匹配 |
| INDUSTRY | `{"industryCode": ["manufacturing", "finance"]}` | 线索 `industry` 匹配（字典编码） |
| CUSTOMER_SIZE | `{"minEmployees": 100, "maxEmployees": null}` | 线索 `companySize` 在范围内 |
| CUSTOM_FIELD | `{"sourceId": "WECHAT_ADS"}` | 线索任意字段值匹配 |

### ErpCrmQuota（销售配额）

按区域 + 期间 + 币种的配额行。一个区域一个期间可有多个配额行（按不同维度拆解）。

| 字段 | 含义 | 参考 |
|------|------|------|
| id/orgId | 标准 | — |
| territoryId | 区域（→ErpCrmTerritory，可空，空表示公司级配额） | 🟢 Salesforce `Quota.territoryId` |
| teamId | 团队（→ErpCrmTeam，可空） | — |
| ownerId | 销售员（→User，可空。空表示区域/团队配额汇总行） | 🟢 Salesforce `Quota.userId` |
| periodType | dict `erp-crm/quota-period-type`：ANNUAL（年度）/ QUARTERLY（季度）/ MONTHLY（月度） | — |
| fiscalYear | 财年（如 2026） | — |
| periodLabel | 期间标签（如 "2026-Q3"、"2026-07"） | — |
| quotaAmount | 配额金额（目标收入） | 🟢 Salesforce `Quota.amount` |
| currencyId | 币种 | — |
| isFinalized | 是否已定稿（定稿后不可修改配额值） | — |
| notes | 配额说明或调整理由 | — |
| 标准审计字段 | | |

### 配额层级汇总

```
公司配额（territoryId=null, teamId=null, ownerId=null）
     ↑  Σ
区域配额（territoryId=华东, teamId=null, ownerId=null）
     ↑  Σ
团队配额（territoryId=华东, teamId=销售1组, ownerId=null）
     ↑  Σ
个人配额（territoryId=华东, teamId=销售1组, ownerId=张三）
```

- 层级配额通过聚合自动得出，但管理员可直接为各层级写入显式配额值（覆盖聚合值）。
- 聚合规则：子节点配额求和（显式值优先，无显式值则向下聚合）。

## 业务规则

1. **区域树**：`ErpCrmTerritory` 自引用树形结构。最大深度 4 层（REGION → AREA → BRANCH → TEAM）。删除节点时禁止删除有子节点的父节点。
2. **线索自动分配**：线索创建时未指定 `ownerId`/`teamId`：

   ```
   线索创建（未指派 owner）
      │
      ├─ 按优先级遍历 ErpCrmTerritoryAssignmentRule（isActive=true）
      │     └─ conditionType 匹配线索 → 分配 territoryId/teamId
      │
      ├─ 无规则匹配 → 使用 isDefault=true 的规则
      │
      └─ 仍无匹配 → 线索 territoryId 留空，标记"未分配"
   ```

   - ROUND_ROBIN：轮流分给团队内成员
   - LOAD_BALANCED：分给当前线索最少的成员
   - 分配后记录 `lead.teamId` / `lead.ownerId` / `lead.territoryId`

3. **配额与预测的关系**：
   - 配额（quota）是目标，预测（forecast）是预计。两套独立数据，但在报表中同屏对比。
   - 区域管道报表：`ErpCrmForecast` 按 `territoryId` 聚合，与 `ErpCrmQuota` 同屏展示（实际 / 预测 / 目标）。
4. **配额期间**：年度配额可自动按季度或月度均分（或管理员手动调整各季度值）。
5. **定稿锁定**：`isFinalized=true` 后配额不可修改（冲销需先解冻）。
6. **层次隔离**：一个线索只有一个 `territoryId`（分配落到叶子节点）。上级区域的管道 = 子区域管道聚合（`sales-forecast.md` §规则 3 层级聚合）。
7. **区域停用**：`isActive=false` 的 `ErpCrmTerritory` 不再参与分配规则匹配，已有线索保持历史 territoryId 不变。

### 分配执行流程

```
线索创建 / 重新分配（管理员手动触发）
    │
    ├─ 从线索提取分配字段（province / industry / companySize / sourceId）
    │
    ├─ 按 priority 排序规则列表
    │
    ├─ 遍历规则，找到首个 conditionValue 匹配的规则
    │
    ├─ 按 assignmentMethod 分配：
    │     ROUND_ROBIN → 查 teamId 成员列表，取上次分配的下一位
    │     LOAD_BALANCED → 查 teamId 成员当前线索数，分给最少的
    │     MANUAL → 标记待分配，推送给管理员
    │
    └─ 回写 lead.territoryId / lead.teamId / lead.ownerId
```

## 配置点

| 配置项 | 默认值 | 说明 |
|--------|--------|------|
| `erp-crm.territory.auto-assign-on-create` | true | 线索创建时是否自动分配区域 |
| `erp-crm.territory.default-team-id` | — | 无匹配规则时的默认团队 |
| `erp-crm.territory.max-depth` | 4 | 区域树最大层级 |

## 状态机关联

区域管理不引入独立状态机。线索的 `territoryId` 分配发生在创建时刻（或管理员手动重新分配），不影响线索的 `docStatus` 迁移。

## 反模式警示

- ⛔ **将区域层级硬编码在团队名/部门结构中**——`ErpCrmTerritory` 是独立树结构，与 HR 组织架构分离（销售区域 ≠ 公司组织部门）。
- ⛔ **区域分配规则硬编码 Java**——conditionType + conditionValue 通过配置表管理，新增分配规则零改代码。
- ⛔ **配额与预测用同一张表**——配额（目标）与预测（预计）语义不同，独立实体避免混淆。
- ⛔ **线索分配时使用同步循环**——分配规则匹配可能涉及多条规则遍历，若数量大时改为异步批量分配。

## 跨域协作

| 对端 | 协作方式 |
|------|---------|
| CRM（ErpCrmLead） | 分配后写 lead.territoryId/teamId/ownerId |
| CRM（ErpCrmForecast） | 预测按 territoryId 层级聚合 |
| CRM（ErpCrmTeam） | 区域关联团队（分配规则落 team） |
| master-data（ErpMdPartner） | 客户地理/行业字段作为分配规则匹配源 |

## 证据强度标注

| 证据 | 强度 | 说明 |
|------|------|------|
| 区域层级树（territory hierarchy） | 🟢 | Salesforce `Territory2` 和 `Territory2Model`（4 层 ≤10k 节点）；Odoo `crm_team` 单层 |
| 区域分配规则（按地理/行业/客户规模） | 🟢 | Salesforce territory assignment rules（条件映射 + 优先级） |
| 轮询/负载分配（ROUND_ROBIN / LOAD_BALANCED） | 🟢 | Odoo `crm.lead` 分配规则（`assign_method` = round_robin / evenly） |
| 配额（quota）按区域管理 | 🟢 | Salesforce `Quota`（territoryId + userId + 期间 + 金额） |
| 配额层级汇总 | 🟢 | Salesforce 配额层级汇总模型 |
| 区域管道报表 | 🟢 | Salesforce territory forecast 管线 |
| 默认规则 + 优先级 | 🟡 | Odoo `crm_team.assignment_rules` JSON 字段 |
| 自定义字段分配 | ⚪ | 本项目设计意图，进阶配置项 |

## 参考

- `sales-forecast.md`（预测按 territory 聚合）
- `README.md` §ErpCrmTeam（销售团队实体）
- `README.md` §ErpCrmLead（区域分配回写字段）
- `state-machine.md` §Lead（分配不影响状态机）
- `use-cases.md` §UC-CRM-01（线索创建与分配衔接）
- `docs/analysis/erp-survey/` — Salesforce/Odoo territory 机制分析

## 实现注记

> 本节为实施后回写的实现注记。当实现与设计 §分配执行流程 / 业务规则 2 出现偏离时，本节为权威。

### 1. Lead 加性列 `territoryId`

- 经 Phase 1 Decision 落地：`ErpCrmLead` 新增可空 `territoryId`(propId 41, BIGINT, stdDataType=long) + to-one `territory` + 索引 `IDX_CRM_LEAD_TERRITORY_ID`。改动为加性可空列（无数据回填、无破坏性变更），经 codegen 重生成 `erp-crm-dao` + `erp-crm-meta`。替代方案「不新增列，分配仅回写 teamId/ownerId」被拒绝：区域维度在 Lead 上丢失，管道报表无法按 Lead 区域下钻。
  - **注（2026-08-23，plan 2026-08-22-2311-1 M3.4 主键/外键 string 化）**：本条所述 `stdDataType=long` 为落地时点形态；现 `territoryId` 已随 crm 域迁移翻转为 `stdDataType=string`（stdSqlType 保持 BIGINT，DDL 零变化），Java 侧类型为 `String`。id-string-migration-roadmap M3.4。
- 分配规则匹配出 territoryId 后回写 `lead.territoryId`；管理员可经 `reassignLead` 手动覆盖。

### 2. 团队成员模型 + 挑人算法（已实现，plan 2026-08-16-1634-1 RC-R1.57）

- **成员模型落地**：`ErpCrmTeamMember` 实体（tableName `erp_crm_team_member`，propId 1-10）承载团队-成员关系——列集 {id, teamId FK→ErpCrmTeam, userId stdDomain=userId, remark} + 审计列 + UK `UK_CRM_TEAM_MEMBER_TEAM_USER`(teamId,userId)。不设 orgId 冗余列（成员归属经 team 解析）；成员维护走标准 CRUD 生成（无 AMIS 定制页面）。
- **挑人算法实现（D2 定稿）**：`TerritoryAssignmentEngine` 新增 `TeamMemberResolver` 接口（D4 选项 A——BizModel 提供 dao 实现，引擎保持纯函数式可测）：
  - **ROUND_ROBIN**：查 teamId 成员列表（成员行 id 升序）→ 查该 team 上次分配记录（lead.teamId=teamId 且 ownerId 非空，createTime desc limit 1）→ 取上次 owner 在成员列表中的下一位（循环）；无历史记录或上次 owner 已不在列表 → 第一位成员；
  - **LOAD_BALANCED**：查 teamId 成员当前活跃线索数（count lead.teamId=teamId 且 ownerId=member 且 docStatus **非** CONVERTED/LOST/CANCELLED——终态不占负载）→ 取最少者（平手按成员 id 升序首个；无计数成员按 0 计）；
  - **降级保持**：成员列表为空 / resolver 不可用 / 规则无团队 / 查询失败 → MANUAL 降级（degraded=true，ownerId 留空标记"待分配"）——既有语义零变化。
- **config 门控（D3 定稿）**：`erp-crm.territory.assignment-method-enabled`（`ErpCrmConstants.CONFIG_TERRITORY_ASSIGNMENT_METHOD_ENABLED` + `ErpCrmConfigs.isAssignmentMethodEnabled()`）控制挑人激活，**默认 TRUE**（对齐 `erp-crm.territory.auto-assign-on-create` 默认 TRUE 先例）。**关闭时**（FALSE）：resolver 不构建，ROUND_ROBIN/LOAD_BALANCED 按 MANUAL 降级——L1 三方法字面仅在部署启用后成立（config-gate 语义）。默认 TRUE 时无成员数据的团队自然保持 MANUAL 降级。
- 分配执行流程 `:158-160` 字面语义现全部成立：ROUND_ROBIN → 查 teamId 成员列表取上次分配下一位 / LOAD_BALANCED → 查成员当前线索数分给最少的 / MANUAL → 标记待分配；回写 lead.territoryId / lead.teamId / lead.ownerId（ownerId 仅挑人成功时回写）。

### 3. 自动分配触发点

- `defaultPrepareSave` 钩子：新建 Lead 且 `ownerId`/`teamId` 均空时，若 config-gated `erp-crm.territory.auto-assign-on-create=true`（默认 true），调用 `TerritoryAssignmentEngine` 进行规则匹配并回写。
- `assignLead(leadId, ctx)` @BizMutation 提供手动触发入口；`reassignLead(leadId, territoryId, teamId, ownerId, ctx)` @BizMutation 提供覆盖入口（管理员手动指定）。

### 4. 配额层级聚合（显式值优先）

- `QuotaRollupCalculator.getQuotaRollup(territoryId, periodType, fiscalYear, periodLabel)`：
  - `territoryId=null` → 公司级（聚合所有 `territoryId/teamId/ownerId` 维度的配额行）；
  - `territoryId≠null` 且 `teamId/ownerId=null` → 区域级（聚合该区域子树所有团队/个人配额行）；
  - 三段（目标/预测/实际）同屏聚合通过 `getTerritoryPipeline` @BizQuery 入口暴露。
  > **实现注记（P1-CK-crm-001 修复，plan 2026-09-11-2350-1）**：三段口径统一——公司级（territoryId=null）预测/实际段聚合全部行（对齐配额段全行语义）；实际段仅计 leadType=OPPORTUNITY（convertToCustomer 链双记录消双计）并要求期间内有 ConvLog 事件（丢失/转化自该计划起写 ConvLog，近义期间归因，精确转化时间轴归 P2-CK-crm2-003 successor）；预测段经 periodLabel → ForecastPeriod.id 两步期间过滤。
- **显式值优先规则**：若该层级已直接配置配额行（非空 `quotaAmount`），优先返回该显式值；否则向下聚合子节点配额行求和。
