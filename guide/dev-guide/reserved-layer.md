# 手段 C：非下划线保留层（reserved-layer）

> 归属：[[erp-dev-guide/README.md](README.md)](README.md)。页面权威：`../../docs/architecture/view-and-page-strategy.md`；实证注记：`customization-capabilities.md` §能力四。

## 机制

生成产物用 `_` 前缀（`_gen/`、`_*.xbiz`、`_gen/_*.view.xml`），非下划线文件 `x:extends` 继承生成基线，只写增量：

- BizModel：`ErpSalOrder.xbiz` extends `_ErpSalOrder.xbiz`，加自定义业务方法。
- 页面：`ErpSalOrder.view.xml` extends `_gen/_ErpSalOrder.view.xml`。
- beans：`_vfs/erp/fin/beans/app-service.beans.xml` extends 生成 beans（VFS 路径，moduleId=`erp/fin`）。

全产品 19 模块 368 套非下划线 BizModel/xbiz 均按此模式落地（口径注：view 371 / xmeta 369；✅ 实证：codegen 增量再生刷新生成层、保留非下划线文件）。

## 页面定制三层架构

```
xmeta (实体元数据, 源)
  ↓ [构建时 codegen]
_gen/_Xxx.view.xml  (自动生成 view 基线, 会被覆盖)
  ↓ x:extends
Xxx.view.xml        (保留层, 手写定制)
  ↓ 运行时被 web:GenPage 读取
main.page.yaml      (入口 wrapper)
  ↓ x:gen-extends 触发
AMIS JSON           (运行时输出)
```

## 页面修改默认路径

| 需求 | 默认修改位置 |
|---|---|
| 列表列顺序/显隐/标签 | `grid/cols`（含 `x:override="bounded-merge"` 有界合并） |
| 表单布局/只读/必填/子表 | `form/layout` 和 `form/cells` |
| 列表按钮/行按钮 | `pages/crud/listActions`、`rowActions` |
| 查询表单 | `form id="query"` |
| 派生展示列（前端可算） | `<col custom="true"><gen-control>` 内联脚本 |

## 步骤

1. 确认目标实体的生成基线存在（`_gen/_Xxx.view.xml`）。
2. 编辑（或新建）非下划线 `Xxx.view.xml`，`x:extends` 指向基线。
3. 只写差异节点；列集合用 `bounded-merge`。
4. codegen 或重启后验证页面。

## 与 Delta 的区别（重要）

- **保留层**：在自己的模块里扩展**自己的**生成保留层——定制自己产出的代码。
- **Delta**：在已有产品/平台模块上做差量覆盖——定制别人的代码。
- 默认判断：扩展自己的生成层用本手段；定制基线产品用 delta-customization.md。

## 升级影响

✅ 实证安全：基线升级时生成层刷新、保留层定制保留。
