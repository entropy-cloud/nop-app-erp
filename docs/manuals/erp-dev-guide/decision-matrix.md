# 定制需求 → 定制点决策矩阵（decision-matrix）

> 归属：[[erp-dev-guide/README.md](README.md)](README.md)。需求先经 `../erp-impl-guide/recipes.md` 排除纯配置答案，再查本表。手段编号对应 README 索引表。

| 定制需求 | 首选手段 | 备选 | 关键约束 |
|---|---|---|---|
| 加持久化字段（所有客户都要） | A 改 ORM/xmeta 源模型 | — | 客户专属字段勿走此路（污染产品基线），用 F/B |
| 加客户专属字段（个别客户） | F EAV | B Delta ORM 加列 | EAV 运行时灵活但查询性能弱；物理加列需 codegen |
| 改字段标签/必填/显隐 | A 改 xmeta 或 C 保留层 view | B Delta view | — |
| 改页面布局/按钮/列（自有页面） | C 保留层 view | — | 默认修改路径见 reserved-layer.md |
| 改平台/基线页面 | B Delta view | — | 参照 NopAuthOpLog delta 样例 |
| 改业务逻辑（单步实现按客户变化） | D Processor 派生覆盖 | B Delta xbiz/beans | 流程骨架不动，只换单步 |
| 替换某实体状态迁移矩阵 | B Delta 同名 `ErpXxxStateMachine` Bean | D per-mutation Processor 覆盖单步 | 契约：`../../architecture/entity-state-machine-bean.md` §5/§6 |
| 拓扑可变的多步编排 | task.xml Delta 覆写单步（平台可用，本项目未启用） | D | — |
| 新增业务表 | A 新建实体（codegen ORM） | F nop-dyn | 领域独有表优先 codegen（类型安全/性能） |
| 加派生展示字段（不入库） | E BizLoader / view gen-control | — | 服务端多表聚合用 BizLoader；前端可算的用 gen-control |
| 新增后端动作/端点 | C 非下划线 xbiz 加方法 | B Delta xbiz（覆盖基线动作） | 端点形态 `/r/{BizObj}__{method}` |
| 裁剪/引入业务域 | G 模块化组装 | — | DAG 依赖方向不可反向 |
| 行业差异化能力包 | G 垂直扩展工程 + B Delta | — | 独立 Maven 工程，不污染基线 |
| 多租户页面/配置差异 | H 租户层 | B 多 deltaDir | — |
| 字典选项值、参数开关、科目映射、编码规则 | **回退到配置** | `../erp-impl-guide/` | 最低成本手段优先 |

## 使用纪律

- 每次定制落点必须能在本表中找到行；找不到行的需求先补需求分析（不要发明第 9 种手段）。
- 使用了 Java 手段（C/D）时，在交付说明里写明"模型/Delta 为什么表达不了"。
