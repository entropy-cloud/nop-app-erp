# ERP 实施定制指南（erp-impl-guide）

> **定位**：面向实施顾问/交付工程师，回答"客户的定制需求能否只靠**配置**吸收、在哪里配、怎么配、怎么验证、升级是否受影响"。不写代码、不改模型是本指南的适用边界。
>
> **机制权威**：定制能力总览与 Model→Delta→Java 决策链见 `../../architecture/customization-capabilities.md`；需要改模型/写 Delta/写代码的需求转入 `../erp-dev-guide/README.md`。本目录只描述**配置面**，不重复平台机制细节。

## 文档索引

| 文件 | 内容 |
|---|---|
| [feature-flags.md](feature-flags.md) | 业务开关参数：全域参数速查表、语义、典型场景、验证方法 |
| [dictionaries.md](dictionaries.md) | 字典（`ext:dict` + nop-sys 字典 yaml）：加选项值、改显示名 |
| [voucher-templates.md](voucher-templates.md) | 凭证模板：行业科目映射、借贷配平约束、验证 |
| [master-data-config.md](master-data-config.md) | 基础数据配置：组织/多公司/多账套/定价/编码规则 |
| [permissions-config.md](permissions-config.md) | 权限与角色：操作授权、数据权限、profile 开关 |
| [deployment-config.md](deployment-config.md) | 部署/运行配置：application.yaml、profile、环境级行为 |
| [recipes.md](recipes.md) | 常见实施需求 → 配置映射速查 + 通用验证与升级影响口径 |

## 决策入口：配置优先

拿到一条定制需求后，按下面的顺序判断（成本从低到高）：

1. **业务开关/参数**能表达吗？→ [feature-flags.md](feature-flags.md)
2. **字典/选项值**能表达吗？→ [dictionaries.md](dictionaries.md)
3. **基础数据/凭证模板**能表达吗（科目映射、定价、编码规则）？→ [voucher-templates.md](voucher-templates.md) / [master-data-config.md](master-data-config.md)
4. **权限/角色**能表达吗？→ [permissions-config.md](permissions-config.md)
5. 都不能 → 转 `../erp-dev-guide/README.md`（改模型、Delta 或代码），其索引处的决策矩阵给出首选手段。

> 判断口径：配置定制**不改任何文件**，只改数据库数据、系统参数或部署配置，升级基线零影响。一旦需要新增字段、改页面布局、改业务逻辑，即超出本指南范围。

## 六类配置面一览

| 配置面 | 载体 | 改动方式 | 升级影响 |
|---|---|---|---|
| 业务开关参数 | config key（application.yaml / NopSysVariable） | 设值 | 无 |
| 字典 | `ext:dict` 声明 + nop-sys 字典 yaml/表 | 加选项 | 无 |
| 凭证模板 | DB 实体 `ErpFinVoucherTemplate(Head/Line)` | 数据维护 | 模板数据独立；升级需对账模板覆盖完整性 |
| 基础数据 | 公司/账套/仓库/单位/定价/编码规则 | 数据维护 | 无 |
| 权限角色 | `.action-auth.xml` 模型 + 角色/授权数据 | 数据维护 + 模型只读消费 | 升级新增动作时对账授权矩阵 |
| 部署运行 | application.yaml / bootstrap.yaml | 部署配置 | 随环境走，与业务语义无关 |
