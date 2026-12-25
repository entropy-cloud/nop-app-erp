# AI 注解协议（AI Annotation Protocol）

> Last Reviewed: 2026-12-20
> Owner: 本文档是 nop-app-erp 全仓 AI 业务注解的**稳定跨切面规则基线**：AI 产出的业务注解如何承载、如何锚定、如何被机器校验、如何进入检索通道。
> 来源：`docs/roadmaps/feature-traceability-model-governance-roadmap.md` §1 WI-F8（计划 `docs/plans/2026-12-20-6-wi-f8-ai-annotation-protocol.md`）。
> 工具承载：`tools/check-ai-annotations.mjs`（`npm run check:ai-annotations{,:self-test}`）。
> 相关：`docs/context/feature-module-prefixes.md`（前缀表权威）· `docs/requirements/features/README.md`（featureId 格式）· `docs/architecture/feature-annotation.md`（WI-F2 xbiz featId 先例）· `docs/references/xdef-annotations.yaml`（xdef 域登记表）· kms 仓 `nop-app-kms/docs/architecture/knowledge-query.md`（检索面）。

## 1. 分工边界（核心裁定）

**语义正确性归人审 AI，结构正确性归机器。**

- AI 产出的一切业务注解（业务理由 rationale / 风险 risk / 推导结论 derived）必须以**带 ID 的结构化注记**挂载，锚定到可对账的 ID 面（特性 ID / 实体名 / 状态 id），不允许散落在自由文本中承载唯一事实。
- AI 负责"这条注解说的业务内容是否正确"——由人审流程裁决（`review.status`）；工具负责"这条注解的形状、锚点引用、回链是否存在"——由校验器门禁（exit 1）。
- 设计意图：让 AI 的输出天然落进"工具可校验的形状"，使 AI 产出率提升不牺牲体系可验证性（roadmap §1 WI-F8 Decision 原文）。

## 2. 注记承载格式

**裁定：独立登记文件** `docs/annotations/<mod>.annotations.yaml`（每模块一份，`<mod>` ∈ 前缀表）。

备选案"docs 文件 YAML front-block `annotations:`"被否：`docs/design/` 是受保护稳定基线（AGENTS.md 规则 6），往 prose 文件塞机器块会污染 owner 文档且 markdown frontmatter 解析脆弱。独立登记面与 WI-F1 登记表先例同构（可 diff、可校验、可被 kms M-K5 跨仓摄取），代价是"注解与被标注物不同文件"——以**强制 `source` 回链字段**补偿漂移风险（WI-F2"注解与被标注物同生命周期"原则在跨工件场景的适配）。

### 2.1 注记 schema

登记表采用统一信封（`schema` / `tombstones` / `aliases` 三个保留顶层键 + `annotations` payload），规范见 `docs/architecture/registry-schema.md`；`ANN` 的墓碑承载面以登记表 `tombstones` 区为准，账本为历史记录。

```yaml
schema: annotation-registry/v1   # 信封 schema id（docs/architecture/registry-schema.md）
annotations:
  - id: ANN-<MOD>-<NNN>          # MOD ∈ 前缀表 20 token；NNN 三位数字，模块内顺序分配
    kind: rationale | risk | derived
    anchors:                      # 至少一项；三类可并存
      featureId: <MOD>-<FEATURE>-<NNN>   # 须命中 WI-F1 登记表
      entity: <EntityShortName>          # 须命中 19 份 orm.xml entity name 全集
      stateId: <STATE_ID>                # 须命中 state-machines/**/*.fsm.xml state id 全集
    content: <单段人读文本>
    source:                       # 强制回链
      file: <repo 相对路径>        # 文件必须存在
      anchor: <锚文本/锚 id>       # 可选，人读定位辅助
    provenance:                   # 强制（AI 产出必须可溯源）
      aiModel: <模型标识>
      session: <会话/agent 标识>
      date: YYYY-MM-DD
    review:                       # 强制；status 默认 pending
      status: pending | approved
      reviewer: <人工 reviewer 标识>   # approved 时必填
      date: YYYY-MM-DD
tombstones: []                   # 墓碑区：state ∈ {retired, superseded}
aliases: []                      # 别名区：from → to（单向、无环、源不得 active）
```

### 2.2 格式正反例

合法注记（sal）：

```yaml
  - id: ANN-SAL-001
    kind: rationale
    anchors:
      featureId: SAL-STATE-006
      stateId: APPROVED
    content: 审批通过 APPROVED 是可逆终态，仅 reverseApprove 可离开，保障审批后更正路径。
    source:
      file: state-machines/sal-approval.fsm.xml
      anchor: reverseApprove_REJECTED
    provenance:
      aiModel: glm-5.3-flash
      session: f8-exec-20261220-1
      date: 2026-12-20
    review:
      status: pending
```

反例（均被校验器拒绝，exit 1）：

- **孤儿锚点**：`anchors: { featureId: SAL-GHOST-999 }`（登记表无此 id）——孤儿语义与 WI-F4 孤儿 ID 一致，结构性违规。
- **缺 provenance**：AI 产出无法溯源到模型+会话，即失去"语义归人审"的追责面。
- **零锚点**：`anchors: {}`——注解脱离一切可对账 ID 面，退化为自由文本。
- **回链文件不存在**：`source.file: docs/design/gone.md`——漂移补偿机制失效。
- **pending 审不是违规**：`review.status: pending` 占比高 → report-only（exit 0，报数移交），人审是流程缺口不是结构违规（对齐 WI-F4"缺口 report-only"裁定）。

## 3. 三类 ID 锚点与对账权威

| 锚点 | 格式 | 对账权威 | 越界判定 |
|---|---|---|---|
| `featureId` | `<MOD>-<FEATURE>-<NNN>` | `docs/requirements/features/*.features.yaml`（19 表，WI-F1 登记） | 引用不存在 = 孤儿锚点，exit 1 |
| `entity` | 实体短名或全限定名 | 19 份 `<domain>/model/*.orm.xml` entity `name` 全集（工具内受限解析 entity name，不做全 schema 校验——全量 ORM 校验归既有 orm 检查器族） | 同上 |
| `stateId` | 状态 id 字面量 | `state-machines/**/*.fsm.xml` 全部 `<state id="…">`（107 模型，含 `generated/`） | 同上 |

三类锚点均必过格式校验；`MOD` 必须取自 `docs/context/feature-module-prefixes.md` 前缀表（20 token，含 `common`）。注记 ID 格式 `ANN-<MOD>-<NNN>` 与 `TC-<MOD>-<NNNN>`（WI-F3）/ `<MOD>-<FEATURE>-<NNN>`（WI-F1）既有惯例同构。

## 4. 回链规则（Back-link）

- **注记 → 被标注物**：强制 `source.file`（repo 相对路径，文件存在性机器审）+ 可选 `anchor`（锚文本/锚 id，人读定位；不机器审内容命中——避免脆弱的文本匹配门禁）。
- **与 WI-F2 的关系**：xbiz `feat:featId` 是"实现侧同文件标注"（同生命周期原则的直接承载）；本协议的 `docs/annotations/` 是"跨工件注解"（注解与被标注物不同文件），以 `source` 回链补同生命周期缺口。两类面互不替代：实现标记归 `check-feat-annotations.mjs`，业务注解归 `check-ai-annotations.mjs`。
- **与 WI-F5 的对齐**：kms 侧摄取要求"注解必须回链模型/代码具体位置"——`source.file` 即该回链的 erp 侧机器承载，kms `ingest-annotations.mjs` 消费同一字段。

## 5. 退出码语义（`tools/check-ai-annotations.mjs`）

| 退出码 | 语义 | 触发 |
|---|---|---|
| 1 | 结构性违规（机器审门禁） | schema 违规 / 注记 ID 或锚点格式坏 / 孤儿锚点 / `source.file` 不存在 / 登记表纪律违规 / 任一输入缺失或不可解析 |
| 0 | 通过（人审缺口 report-only） | 结构全绿；`review.status: pending` 占比如实报数，不阻塞 |
| 2 | 用法错 / 操作性失败 | 未知参数、IO 异常 |

`--self-test`：内嵌 fixture 故障注入（不落盘），绿色 fixture 零误报 + 11 类注入逐一精确抓出（孤儿 featureId / 孤儿 entity / 孤儿 stateId / 注记 ID 格式坏 / 缺 provenance / 零锚点 / source.file 不存在 / review.status 非法枚举 / 登记表 registered 指针文件缺失 / 注记文件坏 YAML / MOD 不在前缀表）。

## 6. xdef 域 AI 注解登记纪律

平台内置模型知识（xdef 域语义）同样适用"工具可分析 + AI 注解"原则。登记面：`docs/references/xdef-annotations.yaml`。

- 每域条目：`{ domain, xdefPath, aiReadability, toolConsumers, erpInstances, status }`；`xdefPath` 是 **nop-entropy 仓相对指针**（不复制 xdef 全文——双源漂移被否，指针 + `_meta.regenerate` 口径即可）。
- **登记纪律（append-only）**：新增域登记 = 人工确认"注释密度 + AI 生成实证 + 工具消费"三要素后录入；未确认域一律列 `unregistered`，**不虚构注释密度**。
- 当前诚实边界：`registered` 仅 `biz/state-machine.xdef`（128 行 / 16 注释块 / AI 生成正确率实证 / fsm 链工具消费三要素齐备）；其余 xdef 域见登记表 unregistered 清单（从 `nop-xdefs/_vfs/nop/schema/` 实测枚举）。
- 不改 xdef 注释本体：nop-entropy 是外部仓（只读），注释完善归平台侧排期。

## 7. 检索通道（KMS 侧）

注记的机器检索面不在本仓实现：kms 仓 M-K5 交付 `nop-app-kms/tools/ingest-annotations.mjs`（摄取：schema + 三类 ID 锚点引用完整性）+ `tools/knowledge-query/` `model-package-v1` walker（FTS5 注记 chunk，anchor/review 过滤）。kms 仓对 erp 只读，erp 仓对 kms 只读；erp 侧交付 `docs/annotations/` 结构化面即完成对接义务。

> 指针：kms 仓 `main` commit `3dc9860`（M-K5：注记摄取通道 + knowledge-query 检索面）。AI agent 需要按注检索历史业务结论时，走 kms knowledge-query 通道，不重扫本仓 prose。

## 8. fsm 闭环运行实证（AI 侧 × 工具侧）

roadmap WI-F8 checkbox 4 的验收载体——AI 生成与工具校验经 xdef 校验闭环的既有实证：

- **工具侧**：`tools/check-state-machine-proofs.mjs`（glue）+ `tools/vendor/proof-kernel/` 字节一致 vendor 副本 + `tools/state-machine-methods.whitelist` 方法白名单——xdef 装载（loadXdsl 对 `XDEF_TEXT`）+ 守卫表达式语义检查（白名单外的 ident/method 调用即 FAIL）+ check-report-v1 四态判定。
- **AI 侧**：`state-machines/` 107 个 `.fsm.xml` = 4 份手写轴模型（sal-approval / inv-move / fin-voucher / ct-contract，AI 依据 xdef 注释撰写）+ 103 份机械抽取（`tools/extract-state-machines.mjs`，AI/工具协作产物，推断 final/initial 带注释标）。xdef 注释完善后 AI 生成正确率显著提升是已实证事实（roadmap WI-F8 记录）。
- **闭环**：AI 产出天然落进 xdef 可校验形状——结构错误在 loadXdsl 即拒绝；语义越界在白名单/守卫检查即 FAIL；投影进 WI-F7 flow-report 可见（`docs/generated/flow-report/`）。
- **基线（如实记录，不粉饰）**：107 模型全量 proof 判定 **failed=6**（3×P4 + 3×P5，WI4 裁定基线不回归、WI-F7 裁定如实投影）。本协议不修这 6 个模型——failed=6 是体系对语义越界的**有效拦截证据**，而非协议缺陷；修复归模型侧排期。顶层 4 份手写模型 proof 判定 models=4 failed=0。

## 9. 存量迁移边界

不为既有 docs/design / docs/audits 自由文本回溯提取注记（那是内容工程，归 M-K5 通道打通后的增量排期）。本协议交付格式 + 校验器 + 首批种子注记（fsm 闭环涉及的 4 份手写模型，≤6 条，证明格式可用即止）。新产生的业务注解自本协议生效起必须落 `docs/annotations/`。
