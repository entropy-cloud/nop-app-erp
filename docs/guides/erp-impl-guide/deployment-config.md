# 配置面：部署与运行配置（deployment-config）

> 归属：[erp-impl-guide/README.md](README.md)。**边界声明**：本文件只管环境级行为，不承载业务语义——业务语义开关一律走 `feature-flags.md`，不要塞进部署配置。

## 机制与位置

- `app-erp-all/src/main/resources/application.yaml`：聚合应用主配置（JWT、`nop.orm.init-database-schema`、graphql introspection、actuator、`%dev/%test` profile 的 action-auth/data-auth 开关）。
- 各 `module-*/erp-*-app/src/main/resources/application.yaml`（19 份；另 `app-erp-all` 主配置为全集第 20 份）+ `bootstrap.yaml`：模块应用级配置。
- `nop-ib.config.json`：测试隔离总线（resetter、fork 超时、worker budget）——仅测试基础设施，不进生产交付。

## 适用

- 连接串、数据源、ORM schema 初始化策略。
- 认证（nop.auth.jwt）与会话策略。
- 观测面：actuator 开关、日志级别。
- profile 差异（dev/test/prod 各自的框架行为）。

## 验证

- 环境启动后 `/health` 与关键端点冒烟。
- 敏感项（introspection、actuator）在生产 profile 确认为关闭态。

## 升级影响

部署配置随环境维护；基线升级引入新配置项时按发布说明补齐，旧项不动。
