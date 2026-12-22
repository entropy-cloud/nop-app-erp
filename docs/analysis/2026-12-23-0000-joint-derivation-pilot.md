# WI21 flux/表达式/模型联合推导试点（ErpPurOrder）

> 试点日期：2026-12-23
> 路线图：`docs/roadmaps/knowledge-evidence-traceability-roadmap.md` WI21
> 工具：`tools/derive-page-contract.mjs`（试点，Node.js，零新依赖）
> 证据对象：`app-erp-all/target/flux-pages/erp/pur/pages/ErpPurOrder/main.page.json`（`ErpAllFluxPagesTest` 经 `WebPageExporter.exportPages()` 导出，AMIS schema，控件 `name` 字段绑定）↔ `module-purchase/model/app-erp-purchase.orm.xml` ↔ `module-purchase/erp-pur-meta/src/main/resources/_vfs/erp/pur/model/ErpPurOrder/*.xmeta`（`_vfs` 源为准）
> 报告产物：`_tmp/derive-page-contract-report.json`（运行期产物，不入仓库）

---

## 1. 被证性质与结论

**性质 P（page↔ORM 字段一致性）**：导出 flux 页面中引用的每个 ORM 字段绑定（控件 `name`、`${…}` 模板绑定经规则归约后）在 ORM 模型中存在；且主实体字段全部存在于 xmeta prop 清单。

**结论：性质 P 成立（proved 级）**。工具 exit 0，71 个去重字段绑定全部落在 ORM；主实体 35 个绑定字段 xmeta 覆盖 35/35。0 违例、1 条 informational finding（`id` 隐藏控件的 input-text ↔ BIGINT 类型映射，属启发式映射表的保守误报）。

运行证据（runId `derive-pilot:ErpPurOrder`）：

```text
counts : pageRawNames=354 fieldBindings=299 distinctFieldsChecked=71
         judgedNotFieldBindings=65 ormEntitiesInModule=32
         mainEntityColumns=44 xmetaProps=49 violations=0 findings=1
PROPERTY HOLDS (proved): all 71 page field bindings exist in ORM;
main-entity xmeta coverage 35/35
```

## 2. 三方比对结果

| 方向 | 检查内容 | 结果 | 认识论标注 |
| --- | --- | --- | --- |
| page → ORM | 每个字段绑定在 ORM 实体上存在（列或声明关系） | 71/71 命中 | **proved**（结构化 AST 级比对） |
| page → ORM | 点路径 `a.b` 经声明关系穿越（`org.name`、`material.name` 等） | 7/7 命中（5 条经主实体 to-one，2 条经聚合行实体 to-one） | **heuristic**（命名约定归约） |
| page → ORM | 子表绑定归约到聚合行实体 `ErpPurOrderLine` | 12/12 命中 | **heuristic**（聚合链假设） |
| page → ORM | 弹窗绑定跨实体唯一名解析（`receiveType` → `ErpPurReceive`；`rejectedQuantity`/`batchNo` → `ErpPurReceiveLine`） | 3/3 唯一命中 | **heuristic**（唯一名假设） |
| page ↔ xmeta | 主实体绑定字段在 xmeta prop 清单存在（含 `supplier.name` 等展开 prop） | 35/35 命中 | **proved**（结构化比对） |
| ORM ↔ xmeta | filter 字段 `queryable` 属性 | 全部为 queryable，无发现 | **measured** |
| 控件类型 ↔ SQL 类型 | AMIS 控件类型 ↔ `stdSqlType` 保守映射 | 1 条 informational（`id`: input-text vs BIGINT） | **heuristic**（映射表为约定） |
| 计数 | 见 §1 counts | — | **measured** |
| 结构名排除 | `add/view/edit/crud-grid/lines(tab)` 等 65 个结构名/动作名判为非字段绑定；`ids`/`selectedOrderLines`/`voucherLinkData`/`billCode`/`voucherId`/`businessType`/`billType` 为人工裁决排除 | 见假设账本 A1 | **judged** |

主实体直接字段 32 个标注 proved（控件名即 ORM 列名，机械比对）；heuristic 39 个（全部经命名归约规则）。所有归约规则本身机械可执行，但其"规则适配本页面"这一前提是启发式的——见 §4。

## 3. 假设账本（Assumption Ledger）

| # | 假设 | 依据/证据 | 若失效的影响 |
| --- | --- | --- | --- |
| A1 | `add/view/edit/baseInfo/approval/audit/lines(tab)` 等无类型名与结构类型名不是字段绑定；`ids`/`selectedOrderLines` 为 UI 局部状态；`voucherLinkData`/`billCode`/`voucherId`/`businessType`/`billType` 是财务凭证联查 API 载荷字段（erp_fin 域），非采购 ORM 字段 | 控件 `type`（page/form/crud/button/data-source）+ 弹窗上下文人工裁决 | 若误排，会漏检字段；白名单需随页面演化复核 |
| A2 | `filter_<field>[__<op>]` 控件名绑定查询字段 `<field>` | 页面生成器命名约定，5+5 个 filter 控件全部解析成功 | filter 重命名会破坏解析，产生违例（fail-loud，可接受） |
| A3 | `<field>_label` 控件渲染 `<field>` 的字典标签 | 5 个 `_label` 控件全部解析成功 | 同上 |
| A4 | `${a.b}` 模板串绑定数据字段 | 模板语法约定 | 仅遗漏不误报 |
| A5 | 子表（`lines` to-many）字段绑定目标为 `<主实体>Line` 聚合行实体 | ORM `to-many lines -> ErpPurOrderLine` 声明 | 跨聚合复用子表时需显式解析 |
| A6 | 弹窗字段在模块 ORM 内唯一名匹配即可确定目标实体 | `receiveType`/`rejectedQuantity`/`batchNo` 在 32 个实体中唯一 | 多实体重名字段会转为不可判定项 |

## 4. 不可判定项

本轮机械检查未产生违例级不可判定项；以下类别超出试点能力，列为已知不可判定/未验证：

1. **filter 运行时语义**：控件存在且 xmeta `queryable=true` 只证明声明一致，不证明 BizModel 查询实现接受该 filter（需运行时实测，非静态可判定）。
2. **UI 局部变量语义**：被 A1 排除的模板变量（如 `selectedOrderLines` 提交目标是否正确消费）需 BizModel 契约验证。
3. **跨域载荷字段**（billCode 等）：其真实源在 finance 域 API 契约，需纳入后按 api.xml 契约再做一轮比对。
4. **控件类型 ↔ SQL 类型的语义正确性**：映射表是约定（heuristic），`id` 的 input-text 保守映射告警即来自此处；类型冲突是否为缺陷需人工裁决。
5. **xmeta displayName 与页面 label 的文本一致性**：本轮只做存在性比对，未做文本比对（可机械扩展，未纳入试点范围）。

## 5. 可扩展性评估

- **直接可扩展**：工具按 CLI 参数接收 page/orm/xmeta 路径与实体名，已验证的归约规则（A2–A5）在 AMIS 生成器输出格式稳定的前提下适用于全部 `Erp*` CRUD 主页；扩展到 295 页属批量运行 + 违例清单治理，不是方法学问题。
- **需扩展后再验证**：自定义手写页面（非 codegen 生成）可能违反命名归约假设 A2/A3，会以 fail-loud 违例出现，届时逐条裁决；跨域 API 载荷字段需引入 api.xml 契约作为第四方。
- **结构性结论**：codegen 生成的页面、ORM、xmeta 同源于 `<domain>/model/*.orm.xml`，三方一致性在生成器正确性下由构造保证；本试点的价值在于把这个"应当成立"的性质变成可机械复核的 exit 0/1 检查，从而能捕捉手工 delta 定制或生成器回归引入的漂移。
- **限制**：`WebPageExporter` 产物在 `target/`（不入仓库），工具运行前置依赖 `mvn -pl app-erp-all test -Dtest=ErpAllFluxPagesTest`；推广时应将其固化为 CI 步骤或工具内置导出触发。

## 6. 复现步骤

```bash
mvn -pl app-erp-all test -Dtest=ErpAllFluxPagesTest -Dsurefire.failIfNoSpecifiedTests=false
node tools/derive-page-contract.mjs   # exit 0，报告落 _tmp/derive-page-contract-report.json
```
