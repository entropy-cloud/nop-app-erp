# Lesson 27：跨模块实体重声明下，entity→module 索引不得 last-writer-wins

**日期**：2026-12-20
**来源**：feature-traceability roadmap WI-F6 闭包审计（kms `check-model-consistency.mjs` MC-02）

## 模式

Nop ORM 允许同一实体在多个 `module-*/model/*.orm.xml` 中**部分重声明**（partial re-declaration，本仓 23 个实体、如 ErpAstAsset 同见于 assets(30 字段)/finance(5)/maintenance(3)）。任何"每个实体只归一个模块"的单映射索引（`entityToModule`）在多文件扫描下是 **last-writer-wins**，会把实体解析到外语模块的**残缺记录**上，产生整类假阳性（MC-02 曾误报 176 个"缺字段"+24 个类型/精度 warn，真实缺列=0）。

## 规则

- 解析"实体有哪些字段/类型"时，必须**对声明该实体的全部模块记录做字段级 UNION**（fullest-record-first 消解冲突，保留 `_declaredIn` 溯源）；单映射只允许用于"主归属"展示，不允许作为字段集合来源。
- 全量型统计（如 481 records）与去重审计面（368 distinct）是两个口径，报告必须显式声明用的是哪个。
- 判据：工具报出的"缺失/不匹配"若在源头 XML 中 grep 得到，即为索引解析缺陷，不是数据缺陷。

## 实录

kms mk3/mk4 交付闭包审计中由独立审计者抓出（0 假阳性复核：ErpAstAsset.union=31 字段；ErpMdBankAccount.accountType 主记录 string 匹配 xmeta）。修复 = `unionOrmEntities()` + 多重声明 fixture 回归测试（tools/tests/check-model-consistency.test.mjs）。同构陷阱同样适用于未来任何消费 `indexes.json.entityToModule` 的分析器。
