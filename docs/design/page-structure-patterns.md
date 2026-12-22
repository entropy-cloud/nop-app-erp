<!-- timeliness: allow reason="规范性机制文档内嵌 gotcha/演进时间线，与机制正文强耦合；历史条目经 WI17 盘点豁免，时间线正文不可迁移（迁移会断开机制上下文）" -->
# 页面结构增强范式（Page Structure Patterns）

> Owner docs: `docs/backlog/frontend-ui-roadmap.md` §F12（页面结构增强）、`docs/architecture/view-and-page-strategy.md`（页面策略）、`docs/design/child-table-editor-patterns.md`（F4 子表编辑范式，与本范式正交）

## 0. Flux 渲染权威模型（2026-08-03 全量迁移后最终形态）

> **权威翻转**：用户 2026-08-03 决策——界面全面转向 nop-chaos-flux，后续不再考虑 AMIS。本范式以「**view.xml 模型驱动 + flux-web.xlib 输出 flux schema**」为权威；下文 §1-§8 的 AMIS 渲染输出（`type: tabs` AMIS JSON、`layoutControl` AMIS 机制等）降级为**历史注记**，仅供迁移审计追溯，不再作为实现权威。实现证据见 `docs/plans/2026-08-03-1232-1`（CRUD 迁移）+ `2026-08-03-1232-3`（F16 重写）。

**渲染管线**（`nop.web.render-mode=flux`，nop-entropy `web.xlib` 顶部 `x:post-extends` 引入 `impl_flux_mode.xpl`，五个 Gen* 标签被 `x:override=replace` 动态替换为 flux-web.xlib 版本）：

| view.xml 模型 | flux 输出 | 数据契约 | 事件持久化 |
|--------------|----------|---------|-----------|
| `<pages><complex>` 四槽位（header/footer/aside/body） | flux `PageSchema`（type=page，空槽位不输出） | 各槽位容器独立 | 各槽位 `loadAction`/`submitAction` |
| `<pages><tabs>` / `<form layoutControl="tabs">` | flux `tabs`（items + valueOwnership=scope） | 每 tab 独立 | per-tab mutation |
| `<pages><wizard>` + `<step>` | flux `wizard`（steps + valuesPath 分区 + formId 校验闸） | step 分区数据 | per-step commit mutation（非单一 onComplete 聚合） |
| `<pages><group>` | flux `grid`（columns/gap/autoFlow/alignItems/justifyItems） | — | — |
| `<pages><crud>` | flux `crud`（columns + loadAction） | `{items, total}` | `loadAction`（query）/ `submitAction`（mutation） |

**页面编写三路径**（决策矩阵，权威来源 `docs/design/flux-complex-pages.md` §2.4）：
1. **view.xml + flux-web:GenPage**——标准 CRUD / tabs / wizard / group / complex 结构页（复用 view.xml，仅切换 xlib，零修改）
2. **page.yaml/flux.yaml 直写 flux schema**——flux 专有控件（gantt/kanban/calendar/timeline/diff-view/tree）
3. **flux.yaml 双文件共存**——需 flux 专属定义的页面新增同名 `*.flux.yaml`（flux 模式 `PageModelLoaderFactory` 优先加载，AMIS 版本保留直至退役）

**complex 槽位内嵌 flux 专有控件组合模式**：页面外壳（布局/筛选区/状态区）经 view.xml `<complex>` 四槽位定义；flux 专有控件（gantt/kanban/calendar）经槽位内 `<simple>` 包裹或 flux.yaml 直写内嵌。

## 1. 目的与范围

固化「ERP 复杂页面结构」的标准范式，覆盖 **tabs 容器** 与 **仪表板/多 tab 详情** 两类，供后续域（projects/quality/crm/cs/contract 等长尾页面 successor plan）按图施工。

**适用范围**：
- 头+行单据需要按 section 分 tab 展示（基本信息 / 行明细 / 关联单据 / 审计信息）
- 单实体多 group 仪表板（HR 员工档案 / AST 资产卡片 / MNT 设备详情）
- 跨实体子表多 tab 详情（如 HR 员工 + 合同 + 考勤 + 休假）—— 范围外，归 successor

**不适用**：
- 子表行内编辑本身 → `child-table-editor-patterns.md`（F4）
- 跨单据行导入 → `cross-doc-navigation-patterns.md`（F9）
- 多步骤业务向导（wizard） → Tier C successor（ErpFinAccountingPeriod 期末结账向导等）
- 拖拽式看板视图、甘特图、日历 → F13 / F16

## 2. tabs 容器：两种实现机制

Nop view.xml 提供两条 tabs 实现路径，按场景选择。

### 机制 A：`<form layoutControl="tabs">`（form 内 group→tab）

**适用场景**：单实体 form 内多 group 已存在，希望「分段折叠显示」改为「分段 tab 显示」。

**机制原理**：在 `<form id="view|edit">` 上加 `layoutControl="tabs"` 属性。Nop codegen `web.xlib:GenFormBody` 检测此属性后调用 `GenLayoutTabs` 而非 `GenLayoutGroups`，把 `<layout>` 中以 `=========>sectionId[Section Title]======`（10 个等号 + `>` 标记）或 `==========^sectionId[Section Title]=========`（10 个等号 + `^` 标记，原 collapsable fieldSet）分隔的 group 自动展开为 AMIS `tabs` + 每 group 一个 `tab`。

**关键证据**：
- `nop-entropy/.../nop-web/src/main/resources/_vfs/nop/web/xlib/web.xlib:130-153`（GenFormBody 内 `c:choose` 分发）
- `nop-entropy/.../nop-web/src/main/resources/_vfs/nop/web/xlib/web.xlib:210-241`（GenLayoutTabs 实现）
- `nop-entropy/.../nop-kernel/nop-xdefs/src/main/resources/_vfs/nop/schema/xui/form.xdef:5`（属性 schema 说明）

**最小写法**：

```xml
<form id="view" size="lg" layoutControl="tabs">
    <layout x:override="replace">
=========>baseInfo[基本信息]======
 code[单号] orgId[业务组织]
=========>amount[金额信息]======
 @totalAmount[合计金额] @totalTaxAmount[合计税额]
=========>lines[明细行]======
 `lines[明细行]（2）`
=========>audit[审计信息]======
 createdBy[创建人] createTime[创建时间]
    </layout>
    <cells>
        <cell id="lines">
            <view path="/erp/{short}/pages/{LineEntity}/{LineEntity}.view.xml" grid="sub-grid-view"/>
        </cell>
    </cells>
</form>
```

**渲染输出**（_dump 验证）：
```yaml
body:
- type: tabs
  id: view-tabs
  tabs:
  - title: 基本信息
    name: baseInfo
    tab: [...]
  - title: 金额信息
    name: amount
    tab: [...]
  - title: 明细行
    name: lines
    tab:
    - type: group
      body:
        name: lines
        type: input-table  # F4 sub-grid-edit 仍渲染在 lines tab 内
        columns: [...]
  - title: 审计信息
    name: audit
    tab: [...]
```

**子表（F4 child-table-editor）兼容性**：form tabs 默认不 unmount 非活动 tab（不同于 `<pages><tabs unmountOnExit>`），切换 tab 不丢失子表行数据。`<cell id="lines"><view path="..." grid="sub-grid-edit|sub-grid-view"/></cell>` 配置完全不动，继续在 lines tab 内渲染 AMIS `input-table`。

**F9 关联单据兼容性**：既有 row-action drawer（如 ErpPurOrder `row-view-receive-button` 打开关联入库单 drawer）保持不变；关联单据作为独立 row-action 触发，不嵌入 form tabs。这与 F9 范式正交，可叠加。

### 机制 B：`<pages><tabs>` + 多 `<simple>/<crud>` 子页（page 级 tabs）

**适用场景**：跨实体多 tab 详情（如员工档案 = 员工表单 + 合同子表 + 考勤子表 + 休假子表）；需要一个 row-action 打开复杂结构 drawer。

**机制原理**：在 `<pages>` 内新增 `<tabs name="...">` 元素，其 `<tab page="..."/>` 引用同 `<pages>` 内其他已定义的 `<simple>` 或 `<crud>` 子页。row-action 通过 `dialog page="<tabs name>"` 打开包含 tabs 的 drawer。

**真实样例**：`nop-entropy/nop-job/nop-job-web/.../NopJobSchedule/NopJobSchedule.view.xml:123-126` —— `<tabs name="runtimeTabs">` + `<tab page="runtimeSummary"/>` + `<tab page="runtimeFires"/>`，由 row-action `runtime-summary-button` 打开。

**最小写法**：

```xml
<pages>
    <crud name="main" x:inherit="true">
        <rowActions>
            <action id="row-view-tabs-button" label="查看详情" actionType="drawer">
                <dialog page="detailTabs" size="xl">
                    <data>
                        <id>${id}</id>
                    </data>
                </dialog>
            </action>
        </rowActions>
    </crud>

    <simple name="headerForm" form="view">
        <initApi url="@query:Entity__get?id=${id}" gql:selection="{@formSelection}"/>
    </simple>

    <crud name="relatedLines" x:prototype="view-list">
        <table>
            <api url="@query:RelatedEntity__findPage/{@pageSelection}?filter_entityId=${id}"/>
        </table>
    </crud>

    <tabs name="detailTabs" tabsMode="vertical" mountOnEnter="true" unmountOnExit="true">
        <tab name="headerForm" page="headerForm" title="基本信息"/>
        <tab name="relatedLines" page="relatedLines" title="关联明细"/>
    </tabs>
</pages>
```

**何时用 B 而非 A**：
- 需嵌入跨实体子 crud（如员工档案的合同/考勤子表） → B
- 需独立数据加载策略（懒加载、缓存、reload） → B（`mountOnEnter=true` 仅在切到 tab 时拉数据）
- 需不同 tab 用不同 form/page 模板 → B
- 仅希望把单 form 的多 group 分 tab 显示 → A（最小代价）

## 3. 仪表板范式：三段式 page.yaml + 双列布局 + 时间线 + 数据加载策略

### 3.0 三段式看板 page.yaml 范式（flux 权威，复用度 11 页）

> **范式沉淀**（`2026-08-03-1232-5` Phase 1）：10 域经营看板 + cs 绩效看板（共 11 页）统一采用「**data-source + card + chart + crud**」三段式 flux page.yaml 结构。指标定义见 `docs/design/dashboards.md`（权威指标），本节沉淀其页面结构范式。

**结构骨架**（flux schema，整页 page.yaml 直写）：

```yaml
type: page
title: "销售看板"
body:
  # 段 1：data-source 区（每指标独立发布到 scope，dependsOn/sendOn 实现筛选联动）
  - type: data-source
    name: kpi
    action: ajax
    args: { url: "/r/ErpSalDashboard__getDashboardKpi" }
  - type: data-source
    name: trend
    action: ajax
    args: { url: "/r/ErpSalDashboard__getDashboardTrend" }
  - type: data-source
    name: alerts
    action: ajax
    args: { url: "/r/ErpSalDashboard__getDashboardAlerts" }
  # 段 2：展示区（KPI 卡 + 趋势图）
  - type: grid
    columns:
      - type: grid-col
        span: 4
        body:
          - type: card
            title: "销售额"
            body:
              - type: text
                text: "${kpi.salesAmount ?? '-'}"
  - type: chart
    chartType: line
    source: "${trend}"
    xAxis: { dataKey: "date" }
    yAxis: { label: "金额" }
  # 段 3：预警列表（crud + status/mapping 字典色块）
  - type: crud
    source: "${alerts}"
    columns:
      - { name: "status", label: "状态", type: "status", labelMap: { OVERDUE: "超期" }, levelMap: { OVERDUE: "error" } }
```

**四要点**：
1. **取数**：`data-source`（name 发布到 scope，兄弟节点 `${name.xxx}` 消费）；多指标并行不阻塞；`dependsOn`/`sendOn` 实现筛选联动
2. **分页契约**：`{items, total}`；后端按 `page`/`perPage` 返回
3. **预警列表**：`crud` + `status`（labelMap/levelMap/iconMap）/ `mapping`（两级回退）替代 gen-control 字典色块
4. **轮询**：`data-source.interval` + `stopWhen`（替代 AMIS 手动 refresh）

后端配套（仅新增只读聚合查询，无模型变更）：看板 BizModel 方法命名 `getDashboardKpi`/`getDashboardTrend`/`getDashboardAlerts`；趋势/占比类用 EQL 聚合（group by + sum/count），KPI 卡用单值查询，预警列表用带条件的 crud。权限过滤带 orgId/部门/成本中心（行级权限自动注入）。

### 3.1 双列布局（历史注记）

AMIS `form` 的 `mode="inline"` + `<layout>` 中每行 2 cell（默认 `defaultColumnRatio=2`）天然形成双列。无需特殊配置，layout 写两字段一行即可。flux 等价：`grid` + `grid-col span:6`。

### 时间线/凭证列表

**前置后端条件**：仪表板若需展示时间序列（折旧计划、维护历史、凭证流水等），按以下优先级选择数据源：

1. **既有 `@BizQuery` 专用聚合**（最佳）—— 例：`ErpMntReport__maintenanceHistoryData(equipmentId, startDate, endDate)` 已就绪，返回 visit×equipment 聚合。
2. **既有实体 `findPage` + filter_** （降级）—— 例：`ErpAstDepreciationSchedule__findPage?filter_assetId=$id` 直接拉按 assetId 过滤的折旧计划行；接受可能 N+1。
3. **新增后端 `@BizQuery` 聚合**（性能优化）—— 仅当数据量 > 1000 行或加载 > 2s 时触发，归 successor。

**`@BizQuery` 返回 `List<Map>` vs `findPage` 的选择**：
- `findPage` 天然适配 AMIS `<crud>` 的分页 API（`/findPage/{@pageSelection}`），**优先用于 crud tab**
- `List<Map>` 非分页，适合报表渲染（如 `maintenance-history.page.yaml` 的 service+html 模式），**不适合 crud tab**
- 例：`maintenanceHistoryData` 返回 `List<Map>`，故 ErpMntEquipment drawer 的维护时间线 tab 用 `ErpMntVisit__findPage?filter_equipmentId=${id}` 而非直接调 `maintenanceHistoryData`

### 完整仪表板 drawer（机制 B）真实样例

本仓库 3 个生产样例：

| 头实体 | drawer tabs | ref-*.page.yaml |
|--------|------------|-----------------|
| ErpHrEmployee | 基本信息 / 合同（ErpHrEmploymentContract filter_employeeId）/ 考勤（ErpHrAttendance）/ 休假（ErpHrLeaveRequest）/ 工时（ErpHrTimesheet） | `module-hr/erp-hr-web/.../ErpHrEmployee/ref-employee.page.yaml` <!-- doc-ref: example reason="缩略显示路径，非字面路径" --> |
| ErpAstAsset | 基本信息 / 折旧时间线（ErpAstDepreciationSchedule filter_assetId） | `module-assets/erp-ast-web/.../ErpAstAsset/ref-asset.page.yaml` <!-- doc-ref: example reason="缩略显示路径，非字面路径" --> |
| ErpMntEquipment | 基本信息（含 status 色块 gen-control）/ 维护时间线（ErpMntVisit filter_equipmentId）/ 备件消耗（ErpMntSparePartUsage filter_equipmentId） | `module-maintenance/erp-mnt-web/.../ErpMntEquipment/ref-equipment.page.yaml` <!-- doc-ref: example reason="缩略显示路径，非字面路径" --> |

**最小写法**（以 ErpAstAsset 为例）：

```xml
<view x:extends="_gen/_ErpAstAsset.view.xml" ...>
    <grids>
        <!-- 既有 list / pick-list -->
        <!-- NEW: drawer crud grid。custom="true" 因为字段属于关联实体 ErpAstDepreciationSchedule，不在 ErpAstAsset 的 objMeta 中 -->
        <grid id="archive-depreciation-list">
            <cols>
                <col id="id" custom="true" mandatory="true" ui:number="true" sortable="true" domain="long"/>
                <col id="period" custom="true" sortable="true" domain="string"/>
                <col id="plannedAmount" custom="true" sortable="true" align="right" domain="amount">
                    <gen-control><c:script><![CDATA[ return { type: 'number', kilometer: true, precision: 2 }; ]]></c:script></gen-control>
                </col>
                <col id="status" custom="true" mandatory="true" sortable="true" domain="string"/>
            </cols>
        </grid>
    </grids>

    <pages>
        <crud name="main">
            <rowActions x:override="bounded-merge">
                <!-- 既有 row-actions -->
                <!-- NEW: drawer 触发按钮 -->
                <action id="row-view-asset-dashboard-button" label="完整仪表板" level="info" icon="fa fa-tachometer"
                        actionType="drawer">
                    <dialog page="assetDashboard" size="xl">
                        <data><id>${id}</id></data>
                    </dialog>
                </action>
            </rowActions>
        </crud>

        <!-- NEW: headerForm simple（复用既有 view form，initApi 拉头数据） -->
        <simple name="assetHeader" form="view">
            <initApi url="@query:ErpAstAsset__get?id=${id}" gql:selection="{@formSelection}"/>
        </simple>

        <!-- NEW: 关联实体 crud（filter_assetId=${id}，{@pageSelection} 解析为关联实体的页面选择集） -->
        <crud name="assetDepreciation" grid="archive-depreciation-list">
            <table noOperations="true">
                <api url="@query:ErpAstDepreciationSchedule__findPage/{@pageSelection}?filter_assetId=${id}"/>
            </table>
        </crud>

        <!-- NEW: tabs 组装。mountOnEnter=true 懒加载；unmountOnExit=false 保留 DOM 状态 -->
        <tabs name="assetDashboard" mountOnEnter="true" unmountOnExit="false">
            <tab name="header" page="assetHeader" title="基本信息"/>
            <tab name="depreciation" page="assetDepreciation" title="折旧时间线"/>
        </tabs>

        <picker name="picker" filterForm="pick-query"/>
    </pages>
</view>
```

**配套 `ref-asset.page.yaml`**（薄 wrapper，便于 URL 直访或跨页面 dialog 引用）：

```yaml
x:gen-extends: |
  <web:GenPage view="ErpAstAsset.view.xml" page="assetDashboard" xpl:lib="/nop/web/xlib/web.xlib" />
```

**关键决策点**：
- `<simple name="...Header" form="view">` 复用既有 view form（已含 layoutControl="tabs" + 敏感字段 visibleOn="${false}"）。若需独立 headerForm，新建 `<form id="dashboardHeader" editMode="view">` + `<simple form="dashboardHeader">`
- 跨实体 crud 的 grid 列**必须**加 `custom="true"` + `domain="..."`（绕过 `ERR_GRID_COL_NOT_PROP`，见 §6 反模式表）
- `{@pageSelection}` 由 codegen 按 `@query:Entity__findPage` 的实体名解析为该实体的页面字段集，**不**从头实体推导
- `mountOnEnter=true` + `unmountOnExit=false`：初始只拉 headerForm，切 tab 时才拉对应 crud，且切回时保留 DOM 状态（不重复拉）
- `noOperations="true"`：drawer 内 crud 默认只读（不显示 row-action 操作列）；如需操作，移除该属性并显式定义 rowActions

### 跨域 GraphQL selection 注意事项

跨工程 GraphQL selection（如 assets → finance ErpFinVoucherBillR）需满足：
1. 目标实体在 GraphQL schema 中注册（codegen 自动处理）
2. 头实体 view.xml 能引用跨工程实体的 `findPage`（API URL 用 `@query:ErpFinVoucherBillR__findPage`）
3. **filter_ 字段必须在目标实体上存在**——若字段不存在（如 plan 描述的 `filter_sourceEntityType=ASSET` 在 ErpFinVoucherBillR 上不存在），降级为同域单 tab 或归跨域集成 successor

ErpAstAsset → ErpFinVoucherBillR 因 ErpFinVoucherBillR 无 `assetId`/`sourceEntityType` 字段（实际字段为 `voucherId`/`billType`/`billCode`/`businessType`），按 assetId 反查凭证需 join depreciation/disposal/capitalization 等多张单据，降级为同域单 tab（仅折旧时间线）。

### 数据加载策略：一次 GraphQL 拉全部 vs 每 tab 独立拉取

| 策略 | 适用 | 优缺点 |
|------|------|--------|
| **一次拉全部**（form initApi gql:selection 含子表字段） | 单实体 form + 嵌套 lines 子表 | 优：1 RTT，初始化快；劣：子表数据量大时初始加载慢，无懒加载 |
| **每 tab 独立拉**（mechanism B + `mountOnEnter=true`） | 跨实体多 tab 详情 | 优：初始只拉头，切 tab 时才拉子表；劣：N RTT，tab 切换有延迟 |

**默认推荐**：
- 机制 A `layoutControl="tabs"` 走「一次拉全部」（form initApi 已含 gql:selection）
- 机制 B `<pages><tabs>` 走「每 tab 独立拉」+ `mountOnEnter=true` + `unmountOnExit=false`（避免重复拉，但保留 DOM 状态）

## 4. F12 页面清单

### 覆盖范围（本仓库共 16 页面：Tier A/B 8 + Tier D 5 + Tier B 完整 drawer 3）

#### F12 Tier A/B（8 页面）

| 实体 | 域 | 机制 | tab 列表 |
|------|----|------|---------|
| ErpPurOrder | purchase | A | 基本信息 / 金额信息 / 明细行 / 审批与过账 / 审计信息 |
| ErpSalOrder | sales | A | 基本信息 / 金额信息 / 明细行 / 审批与过账 / 审计信息 |
| ErpInvStockMove | inventory | A | 基本信息 / 仓库信息 / 关联信息 / 明细行 / 审计信息 |
| ErpMfgWorkOrder | manufacturing | A | 基本信息 / BOM 信息 / 计划信息 / 明细行 / 成本信息 / 审计信息 |
| ErpFinVoucher | finance | A | 基本信息 / 过账信息 / 分录行 / 审计信息 |
| ErpHrEmployee | human-resource | A | 基本信息 / 联系方式 / 证件信息（idCardNo 隐藏）/ 雇佣信息 / 薪酬信息（敏感字段隐藏）/ 审计信息 |
| ErpAstAsset | assets | A | 基本信息 / 价值信息 / 折旧信息 / 使用信息 / 审计信息 |
| ErpMntEquipment | maintenance | A | 基本信息 / 审计信息 |

#### F12 Tier D（5 长尾头实体）

| 实体 | 域 | 机制 | tab 列表 | 子表 tab 状态 |
|------|----|------|---------|--------------|
| ErpCrmLead | crm | A | 基本信息 / 联系方式 / 收入预测 / 来源跟踪 / 丢单信息 / 审计信息（6 tab） | activities/quotations Deferred（crm 域 F4 successor） |
| ErpCsTicket | cs | A | 基本信息 / SLA与处理 / 操作历史 / 审计信息（4 tab） | actions cell 就绪（ErpCsTicketAction sub-grid-view） |
| ErpCtContract | contract | A | 基本信息 / 合同方信息 / 财务信息 / 日期信息 / 合同明细行 / 合同版本 / 审计信息（7 tab） | lines + versions cell 就绪（sub-grid-view + sub-grid-edit） |
| ErpPrjProject | projects | A | 基本信息 / 进度信息 / 财务信息 / 审计信息（4 tab） | tasks/budget Deferred（projects 域 F4 successor） |
| ErpQaInspection | quality | A | 基本信息 / 检验信息 / 抽样信息 / 审计信息（4 tab） | lines/results Deferred（quality 域 F4 successor） |

#### F12 Tier B 完整仪表板 drawer（机制 B，3 drawer）

| 头实体 | 域 | drawer tabs | row-action | ref-*.page.yaml |
|--------|----|------------|-----------|-----------------|
| ErpHrEmployee | human-resource | 基本信息 / 合同 / 考勤 / 休假 / 工时（5 tab） | `row-view-employee-archive-button` | `ref-employee.page.yaml` |
| ErpAstAsset | assets | 基本信息 / 折旧时间线（2 tab；跨域凭证 Deferred） | `row-view-asset-dashboard-button` | `ref-asset.page.yaml` |
| ErpMntEquipment | maintenance | 基本信息 / 维护时间线 / 备件消耗（3 tab） | `row-view-equipment-dashboard-button` | `ref-equipment.page.yaml` |

### Deferred（Tier C / 敏感字段脱敏 / 跨域凭证 / 仪表板性能优化 / F16 territory）

| 实体/能力 | 类别 | 触发条件 |
|-----------|------|---------|
| ErpFinAccountingPeriod 期末结账向导 | Tier C wizard | 见 §5 wizard 范式 |
| ErpMntVisit 任务+备件+停机 tabs / 4 步向导 | Tier C | maintenance F4 P2 successor 完成（child-table-editor 基线就绪）；本仓库 §5 wizard 范式已为先例 |
| Tier D 域 F4 successor（crm Lead activities/quotations / projects tasks/budget / quality lines/results 子表基线补齐） | Tier D 子表 | 对应域 F4 successor plan 启动 |
| ErpHrEmployee 完整档案 drawer 跨域凭证 tab（assets → finance ErpFinVoucherBillR） | 跨域集成 successor | ErpFinVoucherBillR 无 assetId/sourceEntityType 字段；跨域查询方案明确后（需 join depreciation/disposal/capitalization 等多张单据） |
| 敏感字段脱敏（hr bankAccount / salaryBase / logistics API Key/Secret） | cross-cutting | 敏感字段脱敏独立 plan 启动 |
| 仪表板后端专用 `@BizQuery` | 性能优化 | 仪表板数据量 > 1000 行或加载 > 2s 时 |
| F16 低风险复杂页面（凭证录入完成 + 凭证模板配置 + 三单匹配联查 + 工单进度仪表板 + NCR 详情页） | F16 低风险批 | 见 §8 F16 复杂页面范式 |
| F16 高风险复杂页面（aps 甘特图 + mfg BOM 树） | F16 高风险批 | 见 §8.7-§8.8 |
| F16 高风险余项（inventory PDA 扫码 + maintenance 4 步向导） | F16 territory | inventory PDA 硬件 Non-Goal（归 Barcode/PDA cross-cutting successor）；maintenance 向导 BLOCKED（F4 child-table-editor 基线缺失） |
| F16 P2（hr 薪酬/组织 + logistics 时间线 + b2b EDI/ASN + contract diff + drp 报表） | F16 territory | 见 §8.9-§8.12 |

## 5. wizard 范式

> **Flux 最终形态（`2026-08-03-1232-3` P3 Phase 1 落地）**：wizard 已以 flux 原生 `wizard` 控件重写——view.xml `<wizard>` + `<step>` 定义外壳，`steps`（key/title/body/visible/disabled/beforeEnter/beforeLeave/formId）、`linear`/`allowStepJump`/`mountOnEnter`/`statusPath`、`valuesPath` 分区 + `formId` 校验闸 + per-step commit mutation（`onChange`/`onStepCommit`/`onComplete`/`onStepError`）。期末结账响应式 gating：step `visible` 表达式按 data-source 发布的 `isDecember`/`periodStatus` 控制显隐，`linear:true` 下不可见步骤自动跳过。下文 AMIS 手写 page.yaml + 步骤指示器范式降级为**历史注记**（组件选型裁决表中 AMIS 候选的「未实现/不稳」结论在 flux 下已失效）。

Nop view.xdef 内置 `<wizard>` 元素（`xview.xdef:177-192`），但 **AMIS 渲染器仅实现了 `tabs`，未实现 `wizard`**（`layout-syntax-reference.md:288`）。故 view.xml `layoutControl="wizard"` 不可用，wizard 必须手写 `page.yaml`。本节以 finance 期末结账向导为首个 wizard 回填，供 maintenance 4 步向导 successor 等后续参考。

### 组件选型裁决

| 候选 | 结论 |
|------|------|
| view.xml `layoutControl="wizard"` | ❌ AMIS 渲染器未实现（仅 `tabs`） |
| AMIS `type:steps` | ❌ prop 契约不稳（§8.12 b2b ASN 先例降级为 each+tpl） |
| AMIS `type:wizard` | ❌ 表单连续提交模型不契合 mutation 编排（结账各步为独立 GraphQL 调用） |
| **手写 page.yaml + 步骤指示器 + 分步 button-driven mutation** | ✅ 采用 |

### 落地范式（finance 期末结账向导）

**场景**：引导式驱动既有 Facade mutation 链（preCheck→closePeriod→finalizePeriod + reverseClose），各步为独立 GraphQL 调用（非表单连续提交）。

**结构**：
```yaml
type: page
body:
  # 1. 选择实体（select source=findPage，直接置于 page body 共享 scope，使 id 可被同级 service 读取）
  - type: wrapper
    body:
      - type: select        # name: periodId，select 的值落入 page scope
        source: { ... findPage ... }
      - type: button        # actionType: reload, target: wizardService, disabledOn: !periodId
  # 2. 向导主体 service：加载实体 + 计算步骤状态
  - type: service
    name: wizardService
    api: { ... entity__get + 关联状态 findPage ... }  # variables.pid: ${periodId}
    adaptor: |
      // 计算 flowSteps 状态 + 预渲染步骤指示器 HTML 字符串（避免 each+对象 scope 怪癖）
      return { data: { period, stepIndicatorHtml, canClose, canFinalize, canReverse, ... } };
    body:
      - type: tpl           # 当前实体 alert
      - type: tpl           # 步骤指示器：tpl '${stepIndicatorHtml}'（预渲染 HTML，非 each）
      # 各步骤 section（button actionType:ajax + visibleOn + reload wizardService）
      - type: wrapper       # Step 1：preCheck button → dialog（service 调 @BizQuery + 结构化展示）
      - type: wrapper       # Step 2：closePeriod button（actionType:ajax, visibleOn canClose, reload wizardService）+ per-module 结果卡（visibleOn CLOSED+）
      - type: wrapper       # Step 3（visibleOn 条件分支，如 month==12）
      - type: wrapper       # Step 4：finalize button + 反结账 dialog（红冲影响预览 + 二次确认）
```

**关键决策点**：
- **select 置于 page body 共享 scope**（非 form）——form 会隔离 select 的值，导致同级 service 读不到 periodId（form scope isolation）。dashboard 范式（form+service）依赖 reload 传参，但 wizard 的 select+service 共享 scope 更直接可靠
- **步骤指示器用预渲染 HTML 单 tpl**（`${stepIndicatorHtml}`），不用 `each+tpl`——each 的对象 item 在某些 AMIS scope 下渲染 `[object Object]`（实测怪癖）。adaptor 把 flowSteps map 成 HTML 字符串返回
- **各步骤 button `actionType:ajax` + `reload: wizardService`**——mutation 执行后 reload service 刷新步骤状态 + 结果卡。`@BizMutation` 经 `/graphql` raw query 调用，adaptor 探测 `payload.data.errors` 转 `{status:1,msg}` 或 `{status:0,msg}`
- **反结账 dialog 内含二次确认**（红冲影响预览 alert + reverseImpactService 显示当前→目标状态 + 确认 button）

**GraphQL field selection 注意**：
- 返回复杂类型（DTO 如 `PeriodPreCheckReport`）的 @BizQuery **必须显式指定 field selection**（`{ field1 field2 ... }`），否则报「不是简单类型，必须指定字段集合」
- `has*()`/非 `getXxx()` 方法**不被 Nop bean 暴露为 GraphQL 字段**——如 `PeriodPreCheckReport.hasIssues()`/`issueCount()` 不可查，须客户端按同语义计算（`!list.isEmpty() || ...`）

### wizard 与 `<pages><tabs>` 的关系

wizard = step + 顺序约束 + 状态守卫的 tabs。区别：
- tabs：并行切换，无顺序约束
- wizard：步骤按状态机推进，前置步骤完成才解锁后续（visibleOn 消费 service 计算的 can* 标志）
- 本范式用 service 计算 can* 标志 + visibleOn 实现「顺序约束」，无需 AMIS wizard 组件

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 用 view.xml `layoutControl="wizard"`（AMIS 未实现） | 手写 page.yaml |
| 用 AMIS `type:steps`（prop 契约不稳） | 预渲染 HTML 单 tpl 步骤指示器 |
| select 放 form 内导致 service 读不到值 | select 置于 page body 共享 scope |
| each+tpl 渲染对象数组（[object Object] 怪癖） | adaptor 预渲染 HTML 字符串，单 tpl 消费 |
| @BizQuery 复杂返回不指定 field selection | 显式 `{ field1 field2 }` |
| 假设 `hasIssues()`/`issueCount()` 是 GraphQL 字段 | 客户端按同语义计算（Nop 不暴露 has*/非 get 方法） |

### 5.1 变体：执行型向导（maintenance 4 步维护访问执行，plan `2026-07-23-1145-1`）

§5 首个 wizard（finance 期末结账）是**结账流向导**（驱动 Facade mutation 链推进期间状态机）。maintenance 维护访问执行向导是**执行型向导**变体——引导操作员按 4 步完成一次维护访问执行，区别：

| 维度 | 结账流（§5 finance） | 执行型（§5.1 maintenance） |
|------|---------------------|---------------------------|
| 编排对象 | 单实体的 Facade mutation 链（preCheck→close→finalize） | 单实体的状态机 mutation（start→save→complete）+ 中间结果录入 |
| 步骤推进 | 每步一个 mutation，前置完成才解锁 | Step 1 start 翻转状态后，Step 2-4 并行可见（同 IN_PROGRESS 态），Step 4 complete 终结 |
| 中间数据录入 | 无（各步只调 mutation） | Step 3 经 `__save` 录入 result/remark（非状态机 mutation，纯字段保存） |
| 嵌套子表展示 | 无 | Step 2 只读展示 SparePartUsage（嵌套文档，Phase 0 Decision 候选 a 经 service findPage 渲染） |
| cancel 语义 | reverseClose 回退（CLOSED→OPEN） | validateNotTerminal 允许 IN_PROGRESS→CANCELLED（向导内中途放弃，扩展标准列表页 cancel 的 visibleOn） |

**落地范式**（`module-maintenance/.../visit-wizard/main.page.yaml` <!-- doc-ref: example reason="缩略显示路径，非字面路径" -->）：
- 复用 §5 全部结构决策：select 置于 page body 共享 scope、预渲染 HTML 单 tpl 步骤指示器、各步 button `actionType:ajax` + `reload: wizardService`、adaptor 探测 `payload.data.errors`
- step 状态机由 `visit.status` 推导：DRAFT/SCHEDULED→Step1 current；IN_PROGRESS→Step1 done + Step2-4 current；COMPLETED→全 done；CANCELLED→skip
- Step 3 结果录入用 `type:form` + `api`（`__save` mutation，保存 result/remark，非状态翻转）
- Step 2 备件消耗经 `wizardService` 单次 GraphQL 查询 `ErpMntSparePartUsage__findPage` 渲染只读 table（嵌套文档不在向导内 inline 编辑）

**反模式（执行型向导专用）**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 在执行型向导内 inline 编辑 SparePartUsage 嵌套文档（5 mandatory 头字段无法填充） | service findPage 只读展示 + 独立 CRUD/wizard 创建（Phase 0 Decision 候选 a） |
| 把 Step 3 结果录入当作状态机 mutation（result 字段保存不翻转 status） | `__save` 保存 result/remark，status 保持 IN_PROGRESS（complete 才终结） |
| 限制 wizard cancel 仅 DRAFT/SCHEDULED（与列表页一致） | wizard 内 cancel 从 IN_PROGRESS 可达（validateNotTerminal 允许，中途放弃语义） |

## 6. 反模式自检表

| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 用 `<pages><tabs>` 包装单实体 form（多此一举） | 单实体多 group 用 `<form layoutControl="tabs">` |
| 用 page.yaml 独立 AMIS tabs 绕过 view.xml 抽象 | 优先 view.xml `layoutControl="tabs"`；仅跨实体多 crud 才用 page.yaml |
| 在 form tabs 内移除 `<cell id="lines">` 的 sub-grid-edit | 保持 `<cell id="lines"><view path=... grid="sub-grid-edit|sub-grid-view"/></cell>` 不变，tabs 自动包装 |
| 把 F9 关联单据 drawer 改为嵌入 tab | 保持 F9 row-action drawer 独立；本范式与 F9 正交可叠加 |
| 在 wizard 范式确立前直接在财务保护区域手写 AMIS wizard JSON | wizard 范式见 §5；新 wizard 按图施工 |
| 把敏感字段脱敏放在 view.xml layout 隐藏（layout 移除 = 隐藏） | layout 移除仅前端不可见，sql 直查仍可见；完整脱敏需后端 `@Sensitive` 或 BizModel `@BizLoader` mask transformer |
| 仪表板时间线直接 N+1 查询（每行 visit 单独拉 sparePartUsage） | 用后端 `@BizQuery` 聚合或 GraphQL `findPage` + `gql:selection` 批量预取 |
| select 放 form 内导致同级 service 读不到值（form scope isolation） | select 置于 page body 共享 scope（见 §5 wizard 范式） |
| wizard 用 view.xml `layoutControl="wizard"`（AMIS 未实现）或 AMIS `type:steps`（prop 不稳） | 手写 page.yaml + 预渲染 HTML 步骤指示器单 tpl（见 §5） |
| 跨实体 crud grid 列引用关联实体字段但不加 `custom="true"` | 加 `custom="true"` + 显式 `domain="..."` 绕过 `ERR_GRID_COL_NOT_PROP`（头实体 objMeta 不含关联实体字段） |
| ref-*.page.yaml drawer 未配 `mountOnEnter=true` 导致初始 N+1（所有 tab 同时拉数据） | `<tabs mountOnEnter="true" unmountOnExit="false">` 仅在切到 tab 时拉数据，且保留 DOM 状态 |
| 跨域 GraphQL selection 用不存在的 filter_ 字段（如 `filter_sourceEntityType=ASSET` 在 ErpFinVoucherBillR 上不存在） | 先核实目标实体实际字段；不可用则降级同域单 tab 或归跨域集成 successor |
| `@BizQuery` 返回 `List<Map>` 直接用于 `<crud>` table api（非分页） | crud table api 必须用 `findPage`（分页）；`List<Map>` 适合报表 service+html 模式 |
| 在 ref-*.page.yaml 用 `x: gen-extends:`（冒号后有空格）导致 YAML 解析失败 | 用 `x:gen-extends:`（`x:` 是命名空间前缀，与 `gen-extends` 之间无空格） |

## 7. 参考

- `nop-entropy/docs-for-ai/02-core-guides/view-and-page-customization.md` — view.xml 三层模型与 `<pages>` 结构
- `nop-entropy/docs-for-ai/02-core-guides/page-dsl-pattern-catalog.md` — AMIS tabs / wizard / dashboard DSL 模式目录
- `nop-entropy/docs-for-ai/03-runbooks/build-tabs-workspace-page.md` — `<pages><tabs>` 工作台页面构建 runbook
- `nop-entropy/nop-job/.../NopJobSchedule.view.xml` <!-- doc-ref: example reason="缩略显示路径，非字面路径" --> — 真实样例（机制 B `<tabs>` + `<simple>` + `<crud>`）
- `docs/design/child-table-editor-patterns.md` — F4 子表编辑范式（与本范式正交）
- `docs/design/cross-doc-navigation-patterns.md` — F9 关联单据 drawer 范式（与本范式正交）
- `docs/design/notify/inbox-patterns.md` — page.yaml + AMIS tabs 真实样例（跨实体 drawer）

## 8. F16 复杂页面范式（低风险批，plan `2026-07-22-0845-2`）

固化 5 类「非标准 CRUD、但后端就绪且不需 custom AMIS 组件」的复杂页面范式。每类含 Phase 0 Explore PoC 结论 + 反模式条目。

### 8.1 实时聚合 / 实时校验（finance 凭证录入）

**场景**：头-行单据需要行录入时实时重算头合计（如凭证 totalDebit/totalCredit）。

**PoC 结论（Phase 0 Explore (a)）**：Nop input-table 内**行级 `onEvent.change → setValue` 可触发**（ErpFinVoucherLine sub-grid-edit 已大量使用，写 row-scope 字段）。但**跨行→头合计聚合**受 xview schema 约束：`<view>` 仅允许 `<data>` 子节点，行 onEvent 运行于 row scope，无法干净地写头级字段。

**落地范式（graceful fallback）**：
- 头合计刷新由独立 cell 按钮（`autoBalance`）的 `onEvent.click → doAction(setValue, {totalDebit, totalCredit})` 承担（计算 `event.data.lines` SUM）
- 实时**可见性**由头合计旁的 `balanceBadge` gen-control tpl 提供（`${Number(totalDebit)==Number(totalCredit) ? "平衡" : "不平衡"}`，label-success/label-danger）
- per-keystroke 头聚合（行 onEvent 直接写头）归 successor

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 期望 input-table 行 onEvent 直接写头字段（scope 隔离） | 用独立 cell 按钮计算 + doAction(setValue) 写头；行 onEvent 仅写 row-scope 派生字段 |
| 在 balanceBadge 用 `${totalDebit == totalCredit}`（string 比较，NaN 风险） | 用 `${Number(totalDebit) == Number(totalCredit)}` 数值比较 |

### 8.2 表达式引擎预览（finance 凭证模板）

**场景**：凭证模板行 `amountExpression` 支持 `${placeholder}` + 算术（`DOC_TOTAL * 0.13`），前端预览生成凭证。

**PoC 结论（Phase 0 Explore (b)）**：既有 `ErpFinTemplateAcctDocProvider.resolveAmount` 仅支持 amountKey 查找 + 字面 BigDecimal，算术抛 `ERR_AMOUNT_KEY_NOT_RESOLVED`。扩展过账 provider 触及财务保护区域（高风险）。

**落地范式（候选 (c)，隔离 mutation）**：
- 新增 `@BizMutation renderTemplate(businessType, context)` 到 `ErpFinVoucherTemplateBizModel`（**不动过账引擎**）
- 内部最小安全算术求值器：BigDecimal 四则 + 括号 + 一元负号 + 变量引用，白名单字符集，无反射/无代码执行，除零/未定义变量/非法字符抛 NopException
- 前端 dialog 收集 context（DOC_TOTAL）→ 调 mutation → 预览 input-table → 「应用」按钮 doAction(setValue,{lines}) + closeDialog 写回头表单
- 算术进真实过账引擎归 successor（高级特性）

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 在过账 provider 直接 eval 用户表达式（财务保护区域 + 注入风险） | 新增隔离 `@BizMutation` 预览方法，最小安全求值器白名单字符 |
| 用 `new BigDecimal(expr)` 处理算术（抛 NumberFormatException） | 先尝试字面量，失败走递归下降求值器 |

### 8.3 多 doc 联查（purchase 三单匹配）

> **Flux 最终形态（`2026-08-03-1232-3` P3 Phase 2 落地）**：三单匹配已以 flux 重写——`crud` ×4（差异预警 + 三表并列，与实况一致，源设计 §3.2「crud×3+card」的偏离已注记）+ `mapping`（差异色）+ `data-source` `dependsOn`/`sendOn` 筛选联动。下文 AMIS 3-crud 并列 + adaptor 范式降级为**历史注记**。

**场景**：采购订单↔入库单↔发票三表联查，差异高亮，容差可视化。

**PoC 结论（Phase 0 Explore (c)）**：`findThreeWayMatchDiffAlert` 返回扁平非分页 `List<Map>`（无 3-doc join 后端）。3-crud 并列候选最可行（各用标准 findPage + filter_supplierId）。

**落地范式（候选 (a)，独立 page.yaml）**：
- 顶部差异预警 crud（消费 `findThreeWayMatchDiffAlert`，adaptor 转 `{items, count}`；varianceType 红色 tpl 标签 = 差异高亮；容差阈值进度条 tpl = 容差可视化）
- 共享 supplierId 过滤 form（reload 全部 crud）
- 下方 3 个并列 crud（grid 容器内，ErpPurOrder/ErpPurReceive/ErpPurInvoice 各 findPage + filter_supplierId）= 三表并列对比
- 菜单接入 `erp-pur.action-auth.xml`（归看板分组）

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 对 `List<Map>` 非分页返回直接用作 crud table api | adaptor 转 `{items, count}` 模拟分页结构 |
| 跨 crud 行级自动匹配（需后端 join） | 顶部预警 crud 已标记差异行 + 三表并列供人工比对 |

### 8.4 进度仪表板（manufacturing 工单进度）

**场景**：工单详情页展示阶段进度条 + 颜色阈值高亮。

**落地范式（前端组装既有头字段，view form 新增 progress tab）**：
- `workOrderProgress` cell gen-control tpl：完工进度条（`completedQuantity/plannedQuantity*100`，inline style width；颜色阈值 绿≥90%/黄70-90%/红<70%）+ 报废率进度条（红色）+ 状态阶段标签
- pick/report 阶段明细经既有 F9 row-action drawer 查看，不在详情页聚合（避免后端查询）
- 不动后端，纯前端组装

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 进度计算放后端 `@BizQuery`（若头字段已够） | 头字段（plannedQuantity/completedQuantity）可直接前端 tpl 计算 |
| tpl 百分比用 `${completedQuantity/plannedQuantity}` 不判空 | `${plannedQuantity ? (completedQuantity/plannedQuantity*100) : 0}` 防 NaN |

### 8.5 嵌入子表 + 效果验证（quality NCR 详情）

**场景**：NCR 详情页内嵌 CAPA（ErpQaAction）子表 + 效果验证 section。

**落地范式（to-many 关系 + sub-grid-view，view form 转 tabs）**：
- ErpQaNonConformance view form 加 `layoutControl="tabs"`，新增 `capa` tab 含 `actions` cell（`<view path=... grid="sub-grid-view"/>`）
- CAPA 经 `ErpQaNonConformance.actions` to-many 关系（orm）随头 gql:selection 嵌套加载（FK 字段名为 `ncrId`）
- ErpQaAction.view.xml 新增 `sub-grid-view` grid（含 verificationPerson/verificationDate 列）
- `verification[效果验证]` tab：复用 NCR 既有 resolvedBy/resolvedAt/resolution + CAPA 子表 verification 列。**实体无独立 verification 字段时不修改 ORM**（经 `_ErpQaNonConformance.java` 核实）

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 为 verification section 新增 ORM 字段（保护区域） | 复用既有 resolvedBy/resolvedAt/resolution + CAPA 子表 verification 列 |
| 草稿用 `filter_nonConformanceId`（字段名臆测） | 经实时仓库核实实际 FK 字段名（此处为 `ncrId`） |

### 8.6 快捷模板 toolbar（凭证录入）

**场景**：凭证录入 toolbar 一键按模板生成分录行。

**落地范式**：edit form 新增 `quickTemplate` cell button（`actionType:dialog`）：dialog 内 form 收集 businessType + DOC_TOTAL context → 调 §8.2 `renderTemplate` mutation → adaptor 转 `{previewLines}` → 预览 input-table → 「应用到凭证」按钮 `doAction(setValue,{lines:${previewLines}})` + `closeDialog` 写回头表单。AMIS setValue 于 dialog action 内写 dialog data scope，closeDialog 合并回父表单。

### 8.7 甘特图（aps 排产）

> **Flux 最终形态（`2026-08-03-1232-3` P3 Phase 0 落地）**：甘特已以 flux 原生 `gantt` 重写——`{type:"gantt", tasks, links, defaultZoom:"week", draggable:true, editable:true, linkable:true, onTaskDragEnd}`。links 按「同 workOrder 按 sequence 相邻连边」（FS type=0）派生；拖拽持久化经 `ErpApsOperationOrder__updateSchedule(opOrderId,start,end)`；只读场景 `draggable:false`。下文 AMIS echarts custom series 只读范式降级为**历史注记**（拖拽 Non-Goal 结论在 flux 下已失效；右键菜单因 flux gantt 无 onContextMenu 仍为 successor）。

**场景**：排产甘特图——Y=工作中心 category 轴，X=时间轴（dataZoom 缩放），每道工序工单=一根甘特条（plannedStart→plannedEnd），颜色编码 status。

**Phase 0 Explore (a) PoC 结论**：(1) Nop AMIS `type:chart` adaptor **可承载 echarts custom series**——qa dashboard 已证明 adaptor 返回 config 中的 JS 函数（`tooltip.formatter`/`renderItem`）被 AMIS 原样合并进 echarts option，不经 JSON 序列化。custom series 是 echarts 标准 series 类型，无需新平台机制。(2) **关键 schema 核实**：`_ErpApsOperationOrder` **无 scheduleId 字段**——经 `workOrderId`/`machineId`/`plannedStartDateT`/`plannedEndDateT`/`status` 表达，设计文档 `scheduling.md §8.3` 的 `IEtpApsGanttService`（含拖拽 `dragUpdateOperation` + 冲突报告）是**未来全实现 spec**，本范式仅做只读甘特。(3) 数据量：按 date-between + machineId 过滤后典型 ≤ 200 行，客户端 reduce 分组性能充裕。

**落地范式（候选 (b)，前端 adaptor + 不新增后端 delta）**：
- 独立 page.yaml 顶部 form（machineId + status + dateRange）+ `type:chart`
- API：`ErpApsOperationOrder__findPage`（`filter_machineId` + `filter_status` + `limit` 500 + orderBy plannedStartDateT ASC），adaptor 客户端按 dateRange 过滤 + 按 machineId 分组建 Y category
- adaptor 构建 custom series data：`{value:[startMs, endMs, categoryIndex], itemStyle:{color: statusColor}, _op:{...meta}}`；`renderItem(params, api)` 返回 `{type:'rect', shape:{x: api.coord([v0,cat])[0], y: start[1]-h/2, width: max(end-start, 2), height: h}}`
- xAxis `type:'time'`，dataZoom slider+inside；tooltip.formatter 读 `params.data._op` 展示 workOrderId/qty/duration/priority
- 颜色编码对齐 `scheduling.md §8.2`：DRAFT=灰/PLANNED=蓝/IN_PROGRESS=黄/FINISHED=绿/CANCELLED=红
- 拖拽 = Non-Goal（设计文档明确 + F13 先例裁决 AMIS service scope 拖拽不可行）

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 按草稿 `filter scheduleId` 过滤（entity 无 scheduleId） | 经 `_ErpApsOperationOrder.java` 核实实际字段，用 machineId + plannedStartDateT dateRange |
| 在 adaptor 用 `new Date(plannedStartDateT)` 直接解析（空格分隔报错） | `.replace(' ','T')` 转 ISO 后 `new Date().getTime()` |
| custom series renderItem 不设 `encode:{x:[0,1],y:2}` | encode 声明 value 数组到 x(0,1)/y(2) 的映射，否则坐标错乱 |
| 期望 AMIS chart adaptor 返回值经 JSON 序列化（函数丢失） | adaptor 返回 config 中的 JS 函数被原样保留（qa dashboard 已验证） |

### 8.8 BOM 树（manufacturing）

> **Flux 最终形态（`2026-08-03-1232-3` P3 Phase 2 落地）**：BOM 树已以 flux `tree` 重写——嵌套重建机制为**方案 A 后端聚合**（新增 `IErpMfgBom.findBomTree` @BizQuery 包装 `explode` 并在 Java 侧以栈算法 Deque+level 重建嵌套）。实施期发现 flux 表达式仅支持箭头表达式体（无块体 `{}`/`while`/`forEach`），原方案 B（formula 客户端栈算法 IIFE 块体）运行时无法解析，故移至后端。flux tree 直接 `data` 绑定返回的嵌套。下文 AMIS adaptor level 栈算法范式降级为**历史注记**。

**场景**：BOM 多级展开树浏览——选 BOM → 调 `explode` 多级展开 → AMIS tree 多级展开/折叠。

**Phase 0 Explore (b) PoC 结论**：(1) `IErpMfgBomBiz.explode` 返回**扁平** `List<BomExplosionNode>`（字段 materialId/quantity/operationId/sourceBomId/level/manufactured），`BomExpander` 返回 **pre-order DFS**（父节点先于子节点 add），phantom（bomType=20）已在展开时合并、本身不出现在结果中（前端无需特殊处理）。(2) AMIS `type:tree` 经 F10 tree-list 范式验证可行；本页面用独立 page.yaml 的 `type:tree` + adaptor 栈算法重建嵌套。

**落地范式（候选 (a)，adaptor level 栈算法 + 不新增后端 delta）**：
- 独立 page.yaml 顶部 form（bomId required + qty 可选 + useMultiLevel switch 默认 true）+ `type:service`（fetch explode）内嵌 `type:tree`
- API：`ErpMfgBom__explode`（`$bid:Long,$q:BigDecimal,$ml:Boolean`），adaptor 按 **level 栈算法**重建嵌套：对每个 node（pre-order），弹栈直到 `top.level < node.level`（top 即父），attach 到 `top.children`，push `{node, level}`；空 children 数组删除以让 AMIS tree 识别叶子
- 未填 bomId 时 explode 报错（requireBom）→ adaptor 探测 `payload.data.errors` 优雅返回 `{hasData:false}`，tpl 占位提示（**adaptor 必须吞 GraphQL error**，否则页面 console 报错）
- 节点 label 含物料ID + 制造件/采购件 tag + quantity；制造件可继续展开（有 children），采购件为叶子
- 工艺路线水平流向图 = Non-Goal（BomExplosionNode 含 operationId 但无前后序关系数据，归 routing successor）

**栈算法核心**（pre-order DFS 重建）：
```
roots=[]; stack=[]  // [{node, level}]
for n in flat:
  node = {label, value, children:[], ...meta}
  while stack and stack.top.level >= n.level: stack.pop()   // top 即父
  (stack.empty ? roots : stack.top.node.children).push(node)
  stack.push({node, level: n.level})
```

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 假设 explode 返回嵌套结构（实为扁平 + level） | 按 level 栈算法重建；BomExpander javadoc 明确「扁平化」 |
| 为 phantom 节点做前端特殊处理 | BomExpander 已合并 phantom（本身不出现），前端无需处理 |
| service auto-fetch 空 bomId 导致 GraphQL error 冒泡到页面 | adaptor 探测 `payload.data.errors` 优雅返回空 + 占位提示 |
| 用臆测字段名（如 `nonConformanceId`） | 经实时仓库核实实际字段名（此处 FK 为 sourceBomId/level/materialId） |

### 8.9 汇总审批页（hr 薪酬核算审批）

> **Flux 最终形态（`2026-08-03-1232-3` P3 Phase 2 落地）**：薪酬审批已以 flux 重写——`crud` + `input-table`（可编辑批改）+ `data-source` 聚合；分组聚合（findPayrollSummary）移至后端（flux 表达式无块体 reduce）。批量批准复用既有 mutation。下文 AMIS service 聚合 + 客户端 reduce 范式降级为**历史注记**（实现期 filter 语法裁决——erp 域实体不支持 `filter_<field>` 简写——在 flux data-source 下以 `query:{limit:N}` 内联 QueryBean 同口径适用）。

**场景**：薪酬记录（ErpHrSalary）按期间过滤，前端聚合汇总卡片（人数/应发/社保/个税/实发）+ 明细 crud + 审批/发放 row-action。

**Phase 0 Explore 结论**：ErpHrSalary 实体经实时仓库核实：字段为 `grossSalary`/`netSalary`/`taxAmount`（非 grossAmount/netAmount/individualTax），期间为 `year`+`month` 双字段（非 payPeriod），双状态 `paymentStatus`（erp-hr/salary-payment-status）+ `approveStatus`（wf/approve-status）。**实体无 `departmentId` 字段**（有 `orgId` + `employeeId`），分组维度改用 orgId（业务组织）。

**实现期裁决（filter 语法）**：erp 域实体的 `findPage` **不支持 `filter_<field>` 简写参数**（`nop.err.graphql.undefined-field-arg`），也不支持 `limit`/`orderBy` 作为直接参数。统一改用 `query:{limit:N}` 内联 QueryBean + adaptor 客户端过滤（`rows.filter(function(r){return r.field==val;})`）。这对 demo 级数据量充裕，大表需后端 `@BizQuery` 聚合（successor）。

**落地范式（独立 page.yaml，service 聚合 + crud 明细）**：
- 顶部 form 年月选择（year input-number + month select）
- `type:service`（payrollSummary）：`ErpHrSalary__findPage(query:{limit:2000})` → adaptor 客户端 filter year/month + reduce 聚合（人数/grossSalary Σ/socialInsurance Σ/taxAmount Σ/netSalary Σ + 按 orgId 分组 table）
- 汇总卡片 = 5 个 `type:tpl` panel（grid 布局），数值从 service data scope 取
- 明细 `type:crud`：`ErpHrSalary__findPage(query:{limit:2000})`，adaptor 客户端 filter，行级 markPaid/voidSalary row-action（visibleOn paymentStatus，调 `__markPaid`/`__voidSalary` mutation）
- Excel 导出 = Non-Goal（平台导出归 successor）

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 用臆测字段名（grossAmount/netAmount/individualTax/payPeriod） | 经实时仓库核实：grossSalary/netSalary/taxAmount/year+month |
| 假设 salary 有 departmentId 做「group-by 部门」 | 实体无 departmentId（有 orgId），分组改用 orgId 或经 employee 关联 |
| 用 `filter_<field>:val` 简写（erp 域实体不支持） | 用 `query:{limit:N}` 内联 + adaptor 客户端 filter |
| visibleOn 双引号嵌套（`"${x == "Y"}"` → YAML 解析冲突） | 用单引号包裹 YAML 值（`'${x == "Y"}'`） |

### 8.10 版本 diff 对比（contract 合同版本对比）

> **Flux 最终形态（`2026-08-03-1232-3` P3 Phase 2 落地）**：版本对比已以 flux `diff-view` 重写——`{type:"diff-view", oldContent, newContent, viewType:"split"|"unified", language, showInlineDiff}`。元数据对比表保留，content 双栏经 diff-view。**字段级 diff 仍受数据模型限制**（`ErpCtContractVersion` 仅 content blob + 元数据，无结构化业务字段），维持降级并注明（归 watch-only residual）。下文 AMIS 元数据对比表 + `<pre>` 并排范式降级为**历史注记**。

**场景**：合同版本（ErpCtContractVersion）两版本对比，差异高亮。

**Phase 0 Explore (a) PoC 结论（关键数据模型发现）**：`ErpCtContractVersion` 实体**仅存储 `content`（free-text 4000 字符 blob）+ 版本元数据**（versionNo/versionDate/status/approvedBy/approvedAt/isCurrent/remark/attachmentFileId）。**无结构化业务字段**（totalAmount/startDate/endDate/terms 在父实体 ErpCtContract 上，不在版本实体）。因此候选 (a) 的「逐字段数值 diff」**数据模型不支持**——是数据缺失，非 tpl 复杂度问题。

**落地范式（降级候选 (b)，元数据对比表 + content 并排）**：
- 顶部 form 选合同ID → `ErpCtContractVersion__findList(filter_contractId)` 加载版本列表 → select 下拉选两版本（`findSiblings` 是 protected helper 非 @BizQuery，用标准 findList）
- `type:service`（compareService）：`__get` 两版本 → adaptor 逐字段对比元数据（versionNo/versionDate/status/approvedBy/approvedAt/isCurrent/remark）生成 `{field, valueA, valueB, changed}` rows
- 元数据对比 `type:table`：变更行 `<span style="background:#fef9c3">` 黄色高亮 + changed 标签（label-warning/label-default）
- content 并排对比：两个 `type:grid` 列各含 `<pre>` 纯文本展示（非 diff 库，非 code-level 高亮）
- 结构化字段级 diff 需 ORM 变更（Non-Goal，归 successor）

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 假设版本实体有结构化业务字段（amount/dates/terms）做数值 diff | 经实时仓库核实：ErpCtContractVersion 仅 content blob + 元数据；结构化字段在父实体 |
| 用 `findSiblings`（protected helper，非 @BizQuery） | 用标准 `ErpCtContractVersion__findList(filter_contractId)` |
| content diff 引入 code-level 高亮库（highlight.js） | 纯 `<pre>` 文本展示满足可读性（语法高亮库 = Non-Goal） |

### 8.11 分组折叠报表（drp 净需求计算报表）

> **Flux 最终形态（`2026-08-03-1232-3` P3 Phase 2 落地）**：净需求报表已以 flux 重写——`data-source`（分组聚合 `findNetReqGroups`）+ `loop` + `table`（嵌套分组）。group-by 聚合移至后端（flux 表达式无块体 reduce）。下文 AMIS service + adaptor 分组 + each section 范式降级为**历史注记**。

**场景**：净需求明细（ErpDrpLine）按物料分组，每组含 Σ 公式可视化 + 明细行。

**Phase 0 Explore (c) PoC 结论**：AMIS crud **无原生行分组**组件（F13 矩阵表先例已证明 custom table 组装更可靠）。

**落地范式（候选 (b)，service 分组 + each section + 嵌套 table）**：
- 顶部 form 选 planId → `ErpDrpLine__findList(filter_planId)` + `ErpDrpPlan__get(id)`
- `type:service`（netReqService）：adaptor 按 materialId 分组 reduce（Σ safetyStock/forecastDemand/currentStock/allocatedQty/onOrderQty/netRequirement/suggestedQty per group）
- `type:each`（groups）：每物料一个 section —— tpl panel header（物料ID + 行数 + 净需求合计 + 建议补货）+ tpl Σ 公式可视化（`安全库存(X) + 预测需求(X) − 当前库存(X) + 已分配(X) − 在途(X) = 净需求(X)`，label-danger if >0）+ 嵌套 `type:table`（source: detailRows）
- 字段经核实全部正确（safetyStock/forecastDemand/currentStock/allocatedQty/onOrderQty/netRequirement/suggestedQty/replenishmentType）

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 用 AMIS crud groupBy column（无原生支持） | service + adaptor 分组 + each section + 嵌套 table |
| Σ 公式硬编码数值（静态） | tpl 插值 `${totSafety} + ${totForecast} − ...` 动态展示分组聚合 |

### 8.12 流程步骤条（b2b ASN 流程跟踪）

> **Flux 最终形态（`2026-08-03-1232-3` P3 Phase 2 落地）**：ASN 流程条已以 flux `steps` 重写——`{type:"steps", items:[{key,title,status}]}`，4 值字典（RECEIVED/MATCHED/RECEIVED_TO_STOCK/CANCELLED）status 驱动当前步骤高亮。下文 AMIS each+tpl 色块范式降级为**历史注记**。ASN 4 值字典的文档回填见 `docs/design/b2b/ui-patterns.md`。

**场景**：ASN（ErpB2bAsn）状态流程条——三活跃阶段 RECEIVED→MATCHED→RECEIVED_TO_STOCK + CANCELLED 终态，当前阶段高亮。

**Phase 0 / Draft Review 裁决**：字典 `erp-b2b/asn-status` 经实时仓库核实实际 **4 值**（RECEIVED/MATCHED/RECEIVED_TO_STOCK/CANCELLED）。roadmap 描述「五阶段」（含 VALIDATED/PENDING_RECEIPT）为**笔误传播**——VALIDATED/PENDING_RECEIPT 不存在于字典。本范式以实时仓库字典为准。

**落地范式（each+tpl 色块 + row-action dialog）**：
- ASN 列表 crud（`ErpB2bAsn__findPage(filter_status)`）+ row-action「查看流程」dialog
- dialog 内 `type:service`：`ErpB2bAsn__get` + `ErpB2bAsnLine__findList(filter_asnId)` → adaptor 计算阶段状态（done/current/todo per stage by order.indexOf(status)）
- 流程条 = `type:each`（flowSteps）每步 tpl 色块：current=蓝(`#3b82f6`,border 加粗)+done=绿(`#22c55e`)+todo=灰(`#f1f5f9`)
- 明细行匹配状态：ErpB2bAsnLine **无 poLineId/receiveLineId/matched-status 字段**（经核实），改用 `quantity`（订单）vs `shippedQty`（发货）对比 → full/partial/unshipped 标签

**反模式**：
| 不要这样写 | 应该这样写 |
|-----------|-----------|
| 按 roadmap「五阶段」建模（VALIDATED/PENDING_RECEIPT 不存在） | 以实时仓库字典 `asn-status.dict.yaml` 为准（4 值） |
| 假设 ErpB2bAsnLine 有 matched-status 字段 | 经核实仅有 quantity/shippedQty，匹配状态经两者对比推断 |
| 用 AMIS `type:steps`（prop 契约可能不稳） | each+tpl 色块（与 F13 拖拽降级先例一致的 custom JSON 组装） |
