# Architecture Docs Index

## Purpose

`docs/architecture/` defines the stable cross-cutting technical baseline for `nop-app-erp`.

Use `docs/design/` for app-layer feature and business design. Use `docs/architecture/` for technical structure that spans multiple features.

## Suggested Reading Order

1. `project-vision.md` — 产品定位（产品化通用 ERP）
2. `customization-capabilities.md` — 定制开发能力总览
3. `system-baseline.md` — 技术基线与 18 域模块结构
4. `module-boundaries.md` — 模块依赖方向（DAG）
5. `data-dependency-matrix.md` — 数据依赖矩阵（模块间只读/同步写/弱指针）
6. `domain-module-split-analysis.md` — 18 域拆分决策与命名方案（含 §2.0 工程命名映射表）
7. `competitive-comparison.md` — 竞品架构对标（vs Odoo/ERPNext/iDempiere/Tryton 等，超越点论证）
8. `service-layer-orchestration.md` — 服务层编排架构（task.xml + Java Processor 双轨编排与 I*Biz 分工）
9. `processor-extension-pattern.md` — Java Processor 扩展模式（拓扑稳定流程的 Facade+Processor 两层结构与配置余地）
10. more specific owner docs as the project grows

## Owner-Doc Rules

- keep one document responsible for one stable topic
- explain current rationale and constraints, not step-by-step history
- when implementation changes supported architecture, update the owner doc in the same change
- move rejected options and exploration notes to `docs/analysis/`
- cite the relevant app-layer owner doc under `docs/design/` when the technical rule exists to support a concrete product behavior

## Precedence Boundary

- `docs/design/` owns app behavior and feature semantics
- `docs/architecture/` owns technical structure and cross-cutting implementation rules
- if a question is about persistence or schema truth, the model/schema files themselves are authoritative

## Initial Owner Docs

- `project-vision.md` - 产品定位（产品化通用 ERP）、主要用户、不变约束、非目标、里程碑
- `customization-capabilities.md` - 定制开发能力总览（Delta/扩展字段/nop-dyn/模块组装/扩展层/BizLoader + 决策矩阵 + 升级路径）
- `system-baseline.md` - 技术基线、18 域模块结构、多租户策略、Stable Rules
- `module-boundaries.md` - 模块依赖方向（DAG）、跨工程实体关系硬规则
- `data-dependency-matrix.md` - 数据依赖矩阵（模块间只读 R / 同步写 S / 弱指针 P 三类依赖、跨域字段目录、业财一体事务边界、billType 枚举）
- `domain-module-split-analysis.md` - 18 域拆分决策（方案B）、命名与前缀方案（§2.0 映射表）、codegen 边界
- `document-engine.md` - 单据三轴状态与流转基线（docStatus/approveStatus/postedStatus 正交分离、状态字段+task.xml/Processor 流转实现；过时的统一 DocumentEngine 服务设想已剔除，过账指向 `docs/design/finance/posting.md`，审批指向 `wf-integration-design.md`）
- `doc-model-design.md` - 单据模型设计（双维度类型、进销存三单链、单据编号规则）
- `l10n-strategy.md` - 本地化策略设计（中国本地化模块、金税接口、增值税发票）
- `api-response-conventions.md` - API 响应约定
- `service-layer-orchestration.md` - 服务层编排架构（task.xml + Java Processor 双轨编排、步骤实现方式选择、映射约定、Delta 定制模式）
- `processor-extension-pattern.md` - Java Processor 扩展模式（拓扑稳定流程的 Facade+Processor 两层职责、protected 步骤 + IServiceContext + 派生 bean 同名覆盖的配置余地、反模式）
- `finding-remediation-method.md` - Finding 修复方法基线（ai-check 修复批操作规程：五步强制流程、证伪路径、保护区路由、seed 联动、双 checker 门控、索引回填协议、族回填范式）
- `integration-and-transaction-patterns.md` - 集成与事务模式
- `integration-pattern.md` - 外部 API 集成模式（Webhook 出站/入站）
- `external-api-integration-pattern.md` - 通用外部 API 集成参考模式（D1，plan `2026-07-21-1206-3`：auth pattern + rate limiting + endpoint 配置范式 + API client lifecycle + logistics/b2b/master-data 三案例对比 + Wimoor ApiBuildService 对照 + 反模式自检表）
- `b2b-integration.md` - B2B **集成契约层**（EDI 格式 SPI 适用性派发 + 信封状态机 + ASN 入站、Webhook、技术边界）；**业务语义**（状态机业务含义、用例、页面）归 `docs/design/b2b/README.md`，两者相互引用
- `competitive-comparison.md` - 竞品架构对标（Odoo/ERPNext/metasfresh/iDempiere/Tryton/Openbravo/MixERP），8 个"超越点"杠杆与汇总表、诚实声明
- `wf-integration-design.md` - 审批流集成（ERP 应用层落位）：哪些 ERP 单据标 `use-approval`、ERP 业务联动如何在 xbiz 注入（`append`/`<observes>`）、首批 WORKFLOW 实体。**平台级设计权威在 nop-entropy**（`../nop-entropy/ai-dev/design/nop-wf/approvable-entity-design.md` + `../nop-entropy/docs-for-ai/03-runbooks/enable-approval-on-entity.md`）
- `cross-domain-flow-orchestration.md` - 跨域流程编排（审批之外，2026-08-12 批次）：必要性判定矩阵 N1-N6 + 补充 wf 关联形态（现有 BizMethod 关联 nop-wf 节点，BizMethod 不可变）+ 全局协调器（子域独立微服务形态）+ 反模式。**当前只保留分析+设计，实现暂缓**（用户 2026-08-12 指示）
- `business-module-metadata.md` - 业务模块元数据 BT5 风格（D2，plan `2026-07-21-2225-3`：`_module-meta.json` 扩展 schema version+businessDependencies+optionalFeatures + meta 模块手写 `module-meta.yaml` 源经 `gen-meta.xgen` overlay 叠加不触 ORM + 运行时读取器（`app-erp-all`）依赖完整性校验 + 与 Maven POM/ERP5 BT5 边界 + 反模式自检表）
