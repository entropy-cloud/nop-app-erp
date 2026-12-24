# 配置面：权限与角色（permissions-config）

> 归属：[erp-impl-guide/README.md](README.md)。权威：`docs/design/roles-and-permissions.md`；平台模型 `/nop/main/auth/app.action-auth.xml`（经 application.yaml `static-config-path` 注册）。

## 机制

- **操作级权限**：`.action-auth.xml` 模型声明动作权限点（全仓 58 个文件；口径：19 web×2 + 19 app + 1 app-erp-all 平台）；xbiz 动作上另有 `<auth permissions>` 声明式授权（如审批五动作）。
- **数据权限**：data-auth 模型按数据范围隔离。
- **profile 开关**：`%dev/%test` profile 可切换 action-auth/data-auth 的启停（application.yaml）。
- **角色管理**：角色-动作授权、角色-菜单分配为运行时数据。

## 适用

- 谁能提交/审批/反审批/过账/取消（标准五动作 + 单据动作按角色收窄）。
- 按角色收窄菜单、页面按钮（配合页面 rowActions/listActions 的权限可见性）。
- 按公司/部门/数据范围隔离查询与操作。

## 步骤

1. 在角色管理中建立客户岗位角色。
2. 按权限点清单（action-auth 模型导出）给角色授权。
3. 配数据权限范围。
4. 用代表性账号逐单据验证。

## 验证

- 正向：授权角色能看到并执行对应动作。
- 反向：未授权动作按钮不可见/调用被拒。
- profile 差异：确认生产 profile 下 action-auth/data-auth 开启。

## 升级影响

角色数据独立于基线。升级新增动作时对账：新动作是否需要补授权（发布说明的权限点 diff 为对账输入）。
