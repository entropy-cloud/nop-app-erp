# 2026-11-29 GL 科目映射规则缓存在种子装载前初始化为空

## 现象

E2E `p2p-chain` 期望 PURCHASE_INPUT/INVENTORY 经种子规则 GLMR-001（org2 → 1405）过账，实际凭证仍为 provider 默认 1401。

## 证据

- 运行时 GraphQL 查询 `ErpFinGlMappingRule` 返回 2 条规则（GLMR-001 active、GLMR-002 inactive，均 org2 / acctSchemaId=1）。
- 每次启动日志均出现 `gl-mapping rule cache loaded: 0 rules, 0 index keys, orgDimension=true`。
- 过账日志 `gl-mapping rule miss fallback: businessType=PURCHASE_INPUT accountKey=INVENTORY → keep provider's ...`。
- `ErpFinGlMappingResolver.init()` 在 `@PostConstruct` 调用 `reloadCache()`，此时 init-data CSV 尚未装载，故缓存为空并置 `cacheLoaded=true`，之后不再重载。单元测试显式调用 `invalidateCache()`（seed 后）因此通过。

## 影响

运行时 `erp-fin.gl-mapping.org-dimension-enabled=true` 时种子映射规则不生效；GL 过账走 provider 默认科目。多个 E2E/单测依赖默认 1401，直接修复缓存初始化时机会改变这些断言，需单独产品决策。

## 当前处置

E2E `p2p-chain` 断言回归实际行为（1401），并记录本 bug。修复方向：`reloadCache()` 在 `all.isEmpty()` 时不置 `cacheLoaded=true`，或由 init-data 装载完成事件触发 `invalidateCache()`。
