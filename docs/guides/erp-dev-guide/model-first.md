# 手段 A：改源模型 + codegen（model-first）

> 归属：[[erp-dev-guide/README.md](README.md)](README.md)。决策链第一优先。

## 适用

加持久化字段、加实体、改字段属性/关系——**所有客户都要**的产品级变更。

## 位置

- 实体元模型：各域 `erp-*-meta` 的 `.xmeta`（字段/关系/字典绑定）。
- ORM 映射：各 `erp-*-dao` 的 `model/*.orm.xml`（全仓 162 个 ORM 模型、481 实体）。

## 步骤

1. 改源模型（xmeta/orm）。
2. codegen 重新生成：`mvn clean install -DskipTests`（刷新 `_gen/`、`_*.java`、`_app.orm.xml` 等生成物）。
3. DB 迁移（加列/建表）。
4. 按需同步保留层 view 列/表单（见 reserved-layer.md）。
5. 验证：页面、GraphQL 端点、既有测试回归。

## 升级影响

源模型是产品基线的一部分，会随产品演进。**客户专属字段不要走这条路**——用 EAV（dynamic-models.md）或 Delta ORM 加列（delta-customization.md），否则每次升级都可能面对字段冲突。

## 与知识链的关系

模型面改动可用 nop-app-kms 工具链复核一致性（`check-model-consistency.mjs`：xmeta/orm/view 三方对照；`fsm-check.mjs`：状态机完备性）。
