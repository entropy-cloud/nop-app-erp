# 手段 E：BizLoader / GraphQL 扩展（derived-fields）

> 归属：[[erp-dev-guide/README.md](README.md)](README.md)。实证注记：`customization-capabilities.md` §能力六；平台 runbook：`../nop-entropy/docs-for-ai/03-runbooks/add-bizloader-field.md`、`extend-api-with-delta-bizloader.md`。

## 适用

**不入库**的派生展示字段——前端要展示、数据库不存的计算列。

## 机制与本项目当前路径

- `@BizLoader`：BizModel 上的注解方法，返回值自动暴露为实体虚拟属性（GraphQL/API 可查询）。适合**需服务端聚合多表**的派生值。
- 本项目当前用法（✅ 已业务启用，18 个非生成文件）：
  - **响应层脱敏**（主范式）：`@BizLoader("totalAmount")` 按角色返回明文/打码值，fail-closed——见 `module-common-service/.../MaskHelper.java` 与 contract/hr 各 BizModel。
  - 前端可算的派生列 → `view.xml` 的 `<col custom="true"><gen-control>` 内联脚本（实例：`ErpFinVoucher.view.xml` 的借贷平衡展示）。
  - 需查询/复用的值 → 持久化字段（`balanceStatus` 类），先改模型（model-first.md）。
  - 未交量等多表聚合 → SQL 查询或 Processor 计算。

## 端点扩展

- REST/GraphQL 端点形态 `/r/{BizObj}__{method}` 由 xbiz 自动生成。
- 加自有动作 → 保留层 xbiz 加方法（reserved-layer.md）；覆盖基线动作 → Delta xbiz（delta-customization.md）。

## 步骤（gen-control 路径）

1. 保留层 view 中目标列加 `custom="true"` 与 `gen-control`。
2. 内联计算脚本（引用行数据字段）。
3. 验证列表/表单渲染与空值边界。

## 升级影响

低。gen-control 脚本随保留层保留；BizLoader 随 BizModel 演进。
