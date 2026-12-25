# 配置面：字典（dictionaries）

> 归属：[erp-impl-guide/README.md](README.md)。机制权威：`ext:dict` ORM 声明 + nop-sys 字典（平台说明见 `../../docs/architecture/customization-capabilities.md` §能力一相关引用与 `../nop-entropy/docs-for-ai/03-modules/nop-sys.md`）。

## 机制

- 全部 19 个 ORM 模型文件声明 `ext:dict`，字段与字典绑定。
- 字典值来自 nop-sys 字典 yaml（全仓 300 个，口径 `git ls-files '*.dict.yaml'`）与数据库字典表。

## 适用 / 不适用

- **适用**：给状态/类型字段加选项值、改显示名、调排序、按租户差异化选项集。
- **不适用**：选项值参与 Java 分支硬编码判断（如成本方法枚举被 `CostMethodResolver` 消费）——那种情况转 `../dev-guide/model-first.md` 或 delta 手段。

## 步骤

1. 定位字段的 dict id：在该实体 `.orm.xml` 或 `.xmeta` 的列声明里找 `ext:dict`。
2. 在字典 yaml / 字典表中新增选项（code、显示名、排序、启用态）。
3. 重启或刷新字典缓存。
4. 页面下拉即生效。

## 验证

- 打开该实体的查询/表单页面确认下拉项。
- 用新选项保存一条数据并回读。
- 既有数据不受影响（字典是开放集合，除非字段声明了封闭枚举校验）。

## 升级影响

无。基线升级新增内置选项时，注意与客户自定义选项的 code 命名空间冲突（客户自定义建议使用隔离前缀）。
