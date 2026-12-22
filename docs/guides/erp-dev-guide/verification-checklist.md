# 验证与升级保护清单（verification-checklist）

> 归属：[[erp-dev-guide/README.md](README.md)](README.md)。每次定制交付前逐项确认；证据留档进交付档案。

## 交付前清单

1. **未触碰生成物**：改动集不含 `_gen/`、`_*.xml`、`_*.java`、`_app.orm.xml`、`_service.beans.xml`（`git status` 核对下划线前缀文件）。
2. **决策链回看**：本次定制落在 decision-matrix 的最低成本手段上；用了 Java（C/D）则附"模型/Delta 表达不了"的说明。
3. **delta 有 `x:extends="super"`**：逐 delta 文件检查（静默丢失陷阱：`docs/bugs/2026-08-22-ioc-delta-missing-extends-super.md`）。
4. **delta 生效证据**：`nop.debug=true` + `_dump/{appName}/...` 合并结果的 `<!--LOC:...-->` 来源标注指向 delta 文件。
5. **行为回归**：定制场景 + 基线场景各跑一遍；优先复用现成集成测试场景（信用拦截、负库存/效期守卫、三单匹配、过账守卫均有测试可参照）。
6. **升级推演**：模拟基线升级后 delta/保留层再合并，`_dump` diff 核对定制保留、无静默丢失；覆盖的 bean id / 文件路径与基线版本登记进交付档案。
7. **模型一致性**：模型面改动跑知识链检查（nop-app-kms：`check-model-consistency.mjs` xmeta/orm/view 三方对照、`fsm-check.mjs` 状态机 P1–P4+S 完备性）。
8. **证据闭环**：以上各项的证据（diff、截图、测试输出、`_dump` 标注）随交付档案归档；"验证通过"只对实际运行过的命令/场景声明。

## 反模式（出现即打回）

- 直接改基线源码（应改 Delta 或源模型）。
- 直接改生成物（应改源模型或 Delta，再 codegen）。
- 在基线工程内硬编码客户逻辑（应建独立扩展工程）。
- 用配置承载业务语义之外的东西（部署配置里塞业务开关）。
- 无 `x:extends="super"` 的"覆盖"。
