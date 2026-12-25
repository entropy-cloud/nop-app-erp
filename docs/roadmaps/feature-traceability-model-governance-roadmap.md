# Roadmap：特性追溯与模型治理体系（feature traceability & model governance）

> **Status**: done（2026-12-20 收口：30/30 checkbox 全勾，M1–M5 全交付；完成总结见 docs/logs/2026/12-20.md）
> **目标**：让"特性 → 实现 → 测试 → 文档"全程机器可追溯；让数据模型、状态机、API 元数据成为**机器可分析的唯一事实源**；让 AI 注解与工具校验通过 ID 锚定有机结合。
> **决策记录**：本 roadmap 的关键设计选择（ID 格式、SSOT 选择、渲染投影策略、AI 注解模式）在各 Work Item 的 "Decision" 标注，理由见对应条目。

## 0 背景

当前体系的缺口：功能特性无唯一编号（散落在 docs 各处）、测试与特性无映射、状态转移规则以 markdown 叙述（不可机器验证）、数据模型/元数据/前端视图之间无交叉一致性校验。本 roadmap 建立"**登记表 + DSL 模型为唯一事实源，文档与报告为生成投影**"的治理结构。

## 1 Work Items

### WI-F1 特性编号体系与登记表

- [x] 定义模块前缀表：sal/pur/inv/fin/ast/mfg/ct/crm/hr/qa/b2b/drp/log/cs/notify/md/common（与 18 域 DAG 对齐，写入 `docs/context/`）
  - **勘误（2026-12-20，WI-F1 执行收口）**：前缀全集裁定为 **20 个 = 19 域前缀 + `common`**——上列字面 18 token 缺 projects / maintenance / aps 三个 DAG 域，按"与 18 域 DAG 对齐"补 `prj` / `mnt`（§2.0 简称列权威，非 mtn）/ `aps`；notify 特性前缀取 `notify`，与 §2.0 二级简称 `sys` 为**有意分歧**（实体/表前缀 `ErpSys*`/`erp_sys_` 不受影响）。权威表：`docs/context/feature-module-prefixes.md`；裁定过程见 `docs/plans/2026-12-20-1-wi-f1-feature-registry.md` Phase 1。
- [x] 定义特性 ID 格式：`<MOD>-<FEATURE>-<NNN>`（如 `SAL-ORDER-001`），只加不改、废弃保留并标 `deprecated`
- [x] 建立每模块特性登记表 `docs/requirements/features/<mod>.features.yaml`（机器可读 SSOT：id/title/status/owner-doc/acceptance）
- [x] 存量特性盘点脚本 `tools/extract-features.mjs`：从 docs/requirements、docs/design 的章节标题抽取候选特性清单，人工确认后写入登记表
- [x] 登记表校验器 `tools/check-feature-registry.mjs`：ID 格式合法、无重复、owner-doc 链接存在、status 枚举合法；--self-test

**Decision**: SSOT 用 YAML 登记表而非 markdown 表格——工具可 diff、可校验、可生成一切投影；markdown 表格无法防静默漂移。ID 含模块前缀但不编码层级（层级会变），语义靠 title 与链接承载。

### WI-F2 实现标记

- [x] 选定实现标记位：xbiz action / xmeta 字段 / ORM entity 的扩展属性 `featId="SAL-ORDER-001"`（复用 Nop ext-prop 机制，不侵入 schema 主干）（执行裁定 2026-12-20：锚定 xbiz 节点，名字空间形式 `feat:featId`；ORM entity / xmeta 字段两备选被否，见 `docs/plans/2026-12-20-2-wi-f2-implementation-markers.md` Phase 1）
- [x] 在 3 个试点模块（sal/inv/fin）的 xbiz 标注 featId，验证 codegen 无损（sal/inv/fin 手维护 xbiz 73 个标注；`_` 生成文件零触碰、构建零漂移）
- [x] 制定标注规范写入 `docs/architecture/feature-annotation.md`

**Decision**: 用 Nop 现成的可扩展元数据机制（ext props）而非新建注解文件——标注与被标注物同文件同生命周期，避免平行登记漂移。

### WI-F3 测试用例编号与标注

- [x] 测试用例 ID 格式：`TC-<MOD>-<NNNN>`；单元测试以类名/方法名约定承载（`OrderSubmitTest_TC_SAL_ORDER_101`），E2E flux 用例在文件头 YAML 头标注 `feat: [SAL-ORDER-001]` + `tc: TC-SAL-0001`
- [x] **标注即登记**：不建手工测试登记表，工具从标注提取生成索引（`docs/testing/test-index.json` 为生成物，禁止手编辑）

**Decision**: 单一来源在代码标注里——任何"登记表与代码双写"的结构必然漂移；生成索引可随时重算，无漂移风险。

### WI-F4 覆盖统计工具（三向对账）

- [x] `tools/check-feature-coverage.mjs`：特性登记表 ↔ 实现 featId 标注 ↔ 测试标注 三向对账
  - 无实现、无测试的特性（缺口清单）
  - 引用了不存在特性的实现/测试（孤儿 ID）
  - 覆盖率统计输出（模块 × 特性 × 测试数矩阵），生成 `docs/testing/feature-coverage.json`（生成物）
- [x] 接线 `check:feature-coverage` + `--self-test`（故障注入：孤儿 ID / 缺测试 / ID 格式错）
- [x] 验收：试点 3 模块全量对账报告产出，缺口清单交给业务排期

### WI-F5 ORM 作为数据模型 SSOT 的 KMS 分析完备性

- [x] KMS 增加**结构化源摄取器**：`orm.xml` → 实体/字段/关系/字典绑定的规范化 JSON（复用现有 ingest-pipeline 框架，从"文档摄取"扩展到"模型摄取"）
- [x] ORM 分析完备性审计（对照 KMS 现有分析库存量）：实体清单全量、字段类型/默认值/字典绑定、主外键关系（含非 FK 的 I*Biz 关联）、多租户/审计字段
- [x] 缺口登记：ORM 中存在但 KMS 未覆盖的维度清单（如 acctSchemaId 多套账轴、posted 过账轴）
- [x] 产出 `analyzed/erp-orm/` 知识包 + 完备性报告
  - **代理 tick（2026-12-20 WI-F7 收口）**：KMS 侧已落地：kms 仓 commit 0529e1b（M-K1/M-K2：tools/ingest-orm.mjs，481 实体 / 7619 字段 / 293 字典 / 1208 关系，analyzed/erp-orm 知识包 + 完备性报告 + 84 dangling-dict 缺口登记）；回链原则见 kms docs/roadmaps/model-knowledge-ingestion-roadmap.md

**Decision**: ORM 是数据模型唯一事实源（项目既定架构：Model→Delta→Java），KMS 的职责是把 ORM **规范化为可查询/可校验的知识包**，而非重新抄录——任何 KMS 侧结论必须能回链到 ORM 具体位置。

### WI-F6 xmeta / view.xml / API 交叉一致性分析族

- [x] 统一摄取器：xmeta、view.xml、xbiz（API）、ORM 全部规范化为同构 JSON（字段清单 + 类型 + 约束）
- [x] 分析器家族（每个一个 check，共享框架 `tools/kms/check-model-consistency.mjs`）：
  - view 展示字段 ⊆ xmeta 字段（含 label/权限一致性）
  - xmeta 字段 ⊆ ORM 字段（含类型映射一致性）
  - API 输入/输出 ⊆ xmeta（未在 meta 声明的 API 字段 = 静默契约漂移）
  - dict 引用存在性（view/xmeta 引用的 dict 在字典登记中存在）
  - CRUD 页面字段与实体必填/只读约束矛盾检测
- [x] 不限于以上：框架按"两侧字段清单 + 映射规则"可插拔新分析器，每个分析器一个 check 编号（`MC-<NN>`）
- [x] --self-test 故障注入（c400edd，18 unit tests + self-test 在案）
- [x] 产出报告进 KMS knowledge-query 检索面（kms 7efb98d：model-package-v1 manifests 补齐 erp-orm/erp-model，walked=3 indexed=3 验收在案；原延后裁定 GAP-model-package-retrieval 及其 -orm 残余均已 resolved，见 kms gap-registry）
  - **代理 tick（2026-12-20 WI-F7 收口）**：KMS 侧已落地：kms 仓 commit c400edd（M-K3/M-K4：ingest-model.mjs xmeta/view/xbiz 同构摄取 368 triples + check-model-consistency.mjs MC-01..05 可插拔分析器 + union-across-redeclared-entities ORM 解析，2912 findings）；第四 checkbox 拆分为 ticked/unticked 两行保语义诚实（2026-12-20 WI-F7 收口拆分，原行文本见 git 历史）

**Decision**: 这是一族**交叉一致性判定**而非单一工具——共同骨架是"把异构工件规范化为同构字段清单"，新增检查 = 声明一对源与映射规则。覆盖范围刻意不设上限（框架开放）。

### WI-F7 业务流程模型化与渲染投影

- [x] 状态转移/业务流以 `.fsm.xml` / `task.xml` 模型文件承载（**已完成落地**：`state-machines/` + `check-state-machine-proofs.mjs`，107 模型）
- [x] 生成器 `tools/gen-flow-report.mjs`：从 .fsm.xml/.task.xml + 特性登记表 + 覆盖 JSON **静态生成**可浏览 HTML 报告（状态图 SVG + 特性覆盖矩阵 + 校验结果），输出 `docs/generated/flow-report/`
- [x] markdown 视图生成器（README/设计文档中的状态表由模型生成，禁止手编辑，文件头加"生成物"标注）（执行裁定：design 文档不改写，生成 md 独立成面，见 docs/architecture/flow-report.md）
- [x] CI 接线：模型变更 → 重跑校验 + 重生成报告

**Decision（渲染策略斟酌）**：选**模型文件为 SSOT + 静态生成 HTML/MD 投影**，不选"在线服务"也不选"手写 markdown"：
- 手写 markdown 是现状痛点（叙述不可机器验证、与实现漂移不可检测）；
- 在线服务需要部署与维护成本，且报告本质是投影，静态文件可进 git 可 diff 可评审；
- 静态生成让"人读视图"与"机器可查事实"从同一源派生——任何不一致都可由重生成消除，不存在双源。
- 生成物与源文件物理分目录（`docs/generated/`），生成物带机器头标注。

### WI-F8 AI 注解与工具分析的有机结合（跨项目设计原则）

- [x] 设计规范 `docs/architecture/ai-annotation-protocol.md`：AI 产出的一切业务注解（业务理由/风险/推导结论）必须以**带 ID 的结构化注记**挂载（锚定特性 ID / 实体名 / 状态 id），工具校验注记的引用完整性；AI 负责"语义内容正确性"（人审），工具负责"结构正确性"（机器审）
- [x] KMS 侧：注记摄取通道（AI 注解 → KMS knowledge-query 检索面），注解必须回链模型/代码具体位置（对齐 WI-F5 的回链原则）——KMS 侧已落地：kms 仓 commit 3dc9860（M-K5：注记摄取通道 tools/ingest-annotations.mjs + knowledge-query 检索面）
- [x] nop 平台内置模型知识（xdef 域语义、codegen 规则、框架约定）同样表达为"工具可分析 + AI 注解"：xdef 注释即 AI 可读文档（已实证：state-machine.xdef 注释完善后 AI 生成正确率显著提升），xdef 域的 AI 注解规范化登记
- [x] 运行中的既有实证：fsm-check 的白名单/守卫子集 = 工具侧；AI 生成 .fsm.xml 的过程 = AI 侧——两者通过 xdef 校验闭环（本 roadmap 前置工作的直接延续）

**Decision（核心思想表述）**：AI 与工具的分工边界 = **语义正确性归人审 AI，结构正确性归机器**。让 AI 的输出天然落进"工具可校验的形状"（DSL 模型 + 带 ID 注记），使 AI 的产出率提升不牺牲体系可验证性；工具的能力边界（新的全局检查器）按本 roadmap WI-F4/WI-F6 的框架持续扩展。

## 2 里程碑

| 里程碑 | Work Items | 验收 |
|---|---|---|
| M1 编号与登记体系 | WI-F1, WI-F2, WI-F3 | 试点 3 模块登记表 + 标注 + 测试标注全量 |
| M2 覆盖统计 | WI-F4 | 三向对账报告 + CI 接线 |
| M3 KMS 模型摄取与分析族 | WI-F5, WI-F6 | ORM 知识包 + 分析器家族 ≥4 个 + self-test |
| M4 渲染投影 | WI-F7 | flow-report HTML + MD 生成器 + CI |
| M5 AI 注解协议 | WI-F8 | 规范文档 + KMS 摄取通道 + xdef 注解登记 |

## 3 非目标（登记边界）

- 不重建需求管理平台（登记表 YAML 足够，不引入外部系统）
- 不做运行时特性开关系统（featId 是追溯标注，非功能开关）
- 不在本 roadmap 内完成全部 18 域的标注（M1 仅试点 3 模块，其余按模块排期）

## 4 关联

- KMS 侧承接：`nop-app-kms` docs/roadmaps（ORM/模型摄取扩展项）+ `state-machine-proof-check.md` §5.4 四层 DSL 裁定
- 前置完成：`.fsm.xml` 状态机校验框架（tools/check-state-machine-proofs.mjs，107 模型）、xdef 注释即文档（state-machine.xdef 完整化）
