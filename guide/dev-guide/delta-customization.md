# 手段 B：Delta 差量覆盖（delta-customization）

> 归属：[[erp-dev-guide/README.md](README.md)](README.md)。平台权威：`../nop-entropy/docs-for-ai/02-core-guides/delta-customization.md`；本项目能力口径：`../../docs/architecture/customization-capabilities.md` §能力一。

## 机制

- `_vfs/_delta/{deltaDir}/` 下放与原文件**同路径**的文件，`x:extends="super"` 声明差量合并。
- 运行时 `DeltaResourceStore`（nop-entropy `nop-kernel/nop-core/src/main/java/io/nop/core/resource/store/`）按 layerIds 依次查找 `/_delta/app/ → /_delta/product/ → /_delta/platform/ → 基线路径`，先命中即用；租户层 `/_tenant/{tenantId}/` 最优先（见 tenant-overlay.md）。
- deltaDir 默认 `default`；按行业/客户可建 `pharma`、`retail` 等多 deltaDir，经配置激活。

## 本仓实证样例（写法直接参照）

| 定制目标 | 样例路径 |
|---|---|
| 平台页面按钮差量合并 | `app-erp-all/src/main/resources/_vfs/_delta/default/nop/auth/pages/NopAuthOpLog/NopAuthOpLog.view.xml`（`listActions/rowActions x:override="bounded-merge"`） |
| 第二个平台页面 delta | `_delta/default/nop/auth/pages/NopAuthSession/NopAuthSession.view.xml` |
| xlib 覆盖/新增 | `_delta/default/nop/web/xlib/flux-control.xlib`、`_delta/default/erp/xlib/erp-page-lib.xlib` |
| IoC beans 覆盖（测试级） | `module-hr/erp-hr-service/src/test/resources/_vfs/_delta/test-hr-delta/erp/hr/beans/app-service.beans.xml`、`_delta/default/nop/sys/beans/app-dao.beans.xml` |
| 状态机 Bean 同名覆盖 | `TestErpHrLeaveRequestStateMachineDeltaOverride.java`、`TestErpDrpPlanStateMachineDeltaOverride.java`、`TestErpMfgForecastStateMachineDeltaOverride.java`；契约 `../../docs/architecture/entity-state-machine-bean.md` §5/§6 |

## 步骤

1. 确认目标文件的 VFS 路径（如 `nop/auth/pages/X/X.view.xml`）。
2. 在 `_delta/{deltaDir}/` 建同路径文件，首行 `x:extends="super"`。
3. 只写差异节点；列表类节点（cols/actions）配 `x:override="bounded-merge"` 做有界合并。
4. 调试确认生效（见下）。
5. 回归定制场景 + 基线场景。

## 调试方法

- `nop.debug=true`。
- 查看 `_dump/{appName}/...` 合并结果：`<!--LOC:...-->` 来源标注标明每个节点来自基线还是 delta。

## 已知陷阱

- **漏写 `x:extends="super"` = 整文件替换**，平台 beans 静默丢失且不报错。真实缺陷记录：`docs/bugs/2026-08-22-ioc-delta-missing-extends-super.md`。逐文件检查是交付清单第 3 项。
- 注意 `x:gen-extends` / `x:post-extends` 的合并顺序（平台文档 delta-customization.md）。
- 基线升级若删除/改名目标文件，delta 落空——升级前跑对账（verification-checklist.md 第 6 项）。

## 实证状态与升级影响

- 平台层实证可用（上表样例）；**业务级 Delta 首次上线**时按 `customization-capabilities.md` 的 successor 约定补运行时实证（ORM/beans/xbiz/view 四类各一例 + 升级再合并验证）。
- 升级影响：基线升级后 delta 自动重新合并，定制保留；这是 Delta 相对改源码的核心价值。
