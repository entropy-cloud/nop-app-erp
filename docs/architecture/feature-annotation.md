# 特性实现标注规范（xbiz featId）

> Last Reviewed: 2026-12-20
> 用途：规定如何在 Nop xbiz 模型上用 `feat:featId` 扩展属性把实现面（biz 根 / action 节点）标注到特性登记表 ID，及其校验方式。特性编号的 SSOT 是 `docs/requirements/features/<mod>.features.yaml`；本规范只管"实现侧锚点"语法与语义。来源 roadmap：`docs/roadmaps/feature-traceability-model-governance-roadmap.md` §1 WI-F2。

## 1. 锚点层级（两级）

| 层级 | 节点 | 承载 |
| --- | --- | --- |
| biz 根 | `<biz feat:featId="...">` | 实体级特性：该实体的标准 CRUD 面与实体归属的业务特性。标准 CRUD action 由 `biz-gen.xlib` 在 `_Xxx.xbiz` 的 `x:post-extends` 生成，无独立 xbiz 节点，只能锚 biz 根。 |
| action 节点 | `<mutation feat:featId="...">` / `<query feat:featId="...">` | 动作级特性：审批生命周期（submitForApproval/approve/reject/reverseApprove/withdrawApproval）等手维护 action。 |

不在 ORM entity、xmeta 字段、Java BizModel/processor 上标注（见 §6 无锚点口径）。

## 2. 属性语法（必须带名字空间）

- 每份被标注文件在根元素声明 `xmlns:feat="feat"`。
- 标注属性一律写 `feat:featId="..."`。**禁止裸属性 `featId="..."`**——无名空间属性不在 `xbiz.xdef` 属性清单内，会校验失败；带名字空间的属性按 XDSL 规则 0 作为 ext-prop 不参与 xdef 校验（biz 根 `xdef:check-ns="graphql,task,bo"` 均不含 `feat:`），即"复用 Nop ext-prop 机制、不侵入 schema 主干"。

正例：

```xml
<biz x:schema="/nop/schema/biz/xbiz.xdef" xmlns:x="/nop/schema/xdsl.xdef"
    xmlns:feat="feat" feat:featId="SAL-ORDER-002" x:extends="_ErpSalOrder.xbiz">
    <actions>
        <mutation name="approve" feat:featId="SAL-ORDER-002,SAL-STATE-006">
            ...
        </mutation>
    </actions>
</biz>
```

反例（裸属性，xdef 校验不通过，校验器报错）：

```xml
<biz featId="SAL-ORDER-002" ...>
```

## 3. 手维护层唯一

标注**只允许**落在手维护的 `ErpXxx.xbiz`（`x:extends="_ErpXxx.xbiz"` 差量层）；**禁止**标注 `_ErpXxx.xbiz` 等生成文件——生成层每次构建被模板覆盖，手改会被静默吞掉，破坏 codegen 无损性。校验器扫描生成文件，命中即报错。

## 4. 多值 csv 语义

`feat:featId` 值为逗号分隔 csv（如 `"SAL-ORDER-002,SAL-STATE-006"`），承载跨实体特性在参与实体/动作上的多归属。每个 id 独立校验格式与前缀；csv 内不允许重复 id（同一节点重复标注报错）。跨实体状态机等 processor 编排特性优先用 csv 复锚到其参与的动作节点，而非硬造近似实体锚点。

## 5. referential 完整性

- 引用的每个 id **必须存在**于所在模块的登记表 `docs/requirements/features/<mod>.features.yaml`（孤儿 id 报错）。
- id 前缀必须等于所在模块（如 sal 模块内只允许 `SAL-*`）。
- 登记表 `status` 一律保持 `proposed` 不变；**标注不回写登记表**——人工确认是独立人审动作（WI-F1 已裁定 defer 在案）。

## 6. 无锚点特性的登记口径

三类特性没有合法 xbiz 锚点，**不标注、不虚构 id**，登记为 WI-F4 三向对账的合法缺口输出：

1. **纯 processor 编排特性**（如 FIN-POSTING-002、INV-TRACE-006）：实现于 Java processor，无自定义 xbiz 节点（通过 csv 复锚到参与 action 的除外）。
2. **看板 / Java-web 面特性**（`*-DASHBOARD-*`）：聚合 API 与页面在 Java/web 层，无 xbiz 面。
3. **纯文档特性**（`*-USECASE-*`、跨域向导如 SAL-WIZARD-010）：无实现面可锚。

反向缺口同样合法：实现存在但登记表无对应行（孤儿实现，如 fin 报销/备用金审批 action）——**不得**为它们虚构新 id，保持 action 无标注，交 WI-F4 对账登记。锚点语义失真会让覆盖率虚高，违背防静默漂移初衷。

## 7. 校验器用法

```bash
node tools/check-feat-annotations.mjs                      # 全部试点模块（sal/inv/fin/crm）
node tools/check-feat-annotations.mjs --module=sal         # 单模块过滤
node tools/check-feat-annotations.mjs --self-test          # 7 类故障注入自检
npm run check:feat-annotations                             # 同上双入口
npm run check:feat-annotations:self-test
```

校验 5 类违规，任一命中非零退出并列 `文件:行`：(1) XML 不可解析；(2) id 格式/前缀违规；(3) 登记表不存在的孤儿 id；(4) `_` 前缀生成文件被标注；(5) 同节点重复标注（含裸属性形式）。零标注 = 空集通过。扫描范围（模块→目录映射内置）：`module-{sales,inventory,finance,crm}/erp-{sal,inv,fin,crm}-service/src/main/resources/_vfs/erp/{sal,inv,fin,crm}/model/*/*.xbiz`。
