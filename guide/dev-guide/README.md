# ERP 开发定制指南（erp-dev-guide）

> **定位**：面向定制开发工程师，回答"在不修改基线源码的前提下，某类需求**在哪里定制、用什么手段、按什么步骤、怎么验证**"。
>
> **机制权威**：定制能力总览与实证状态注记见 `../../docs/architecture/customization-capabilities.md`（本文不重复其细节，只给操作路径）。纯配置可吸收的需求先走 `../impl-guide/README.md`。

## 决策链与硬规则

决策顺序（Model → Delta → Java，平台约定见 `../nop-entropy/docs-for-ai/00-start-here/ai-defaults.md`）：

1. **先判断能否改模型**——加字段、改字段属性、加实体 → [model-first.md](model-first.md)。
2. **不能只靠模型时，判断能否用 Delta**——差量覆盖基线 → [delta-customization.md](delta-customization.md)。
3. **都不足时才写保留层代码** → [reserved-layer.md](reserved-layer.md) / [processor-extension.md](processor-extension.md)。

**硬规则**：禁止手工修改任何生成物（`_gen/`、`_*.xbiz`、`_*.view.xml`、`_app.orm.xml`、`_service.beans.xml` 等下划线前缀文件）。改变生成结果只能改源模型、Delta、非下划线保留层或 codegen 模板，再重新生成。

**两层边界**：改**自己的**生成保留层用非下划线文件（扩展自己的产物）；定制**基线产品**（含平台模块）用 Delta（差量覆盖别人的产物）。

**动态字段边界**：运行时字段演进由 nop-dyn EAV 手段吸收；模型结构定型后的字段/实体重构由 codegen（model-first）吸收。两类手段的取舍与判定以 `../../docs/architecture/customization-capabilities.md` 为准。

快速选手段：先查 [decision-matrix.md](decision-matrix.md)；按手段展开：

| 手段 | 文件 | 一句话 |
|---|---|---|
| A 改源模型 + codegen | [model-first.md](model-first.md) | 字段/实体级变更的首选 |
| B Delta 差量覆盖 | [delta-customization.md](delta-customization.md) | 不改基线文件的定点覆盖（view/beans/xlib/ORM/状态机 Bean） |
| C 非下划线保留层 | [reserved-layer.md](reserved-layer.md) | 扩展自己的生成层（xbiz/view/beans 增量继承） |
| D Processor 派生覆盖 | [processor-extension.md](processor-extension.md) | 复杂业务逻辑按客户覆盖单步实现 |
| E BizLoader / GraphQL | [derived-fields.md](derived-fields.md) | 不入库的派生字段与端点扩展 |
| F EAV / nop-dyn | [dynamic-models.md](dynamic-models.md) | 运行时字段/实体（⚠️ 未启用，successor） |
| G 模块化组装 | [module-assembly.md](module-assembly.md) | 按客户裁剪/引入业务域、垂直行业包 |
| H 租户层覆盖 | [tenant-overlay.md](tenant-overlay.md) | SaaS 多租户各自的 VFS 差异（⚠️ 未启用） |

交付前逐项过 [verification-checklist.md](verification-checklist.md)。
