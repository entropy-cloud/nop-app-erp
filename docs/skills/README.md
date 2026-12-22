# 技能索引

使用此目录存储可复用提示和工作流剧本。

这些不是一次性聊天消息。它们是可复用的仓库记忆。

技能应主要捕获可复用工作方法、审查方法或审计方法。不要将技能用作需求真相、设计真相或架构真相的替代品。

技能库不是吸引子。如果不通过 `AGENTS.md`、`docs/index.md`、活动需求和 owner docs 进行路由，大型技能库通常会退化为结构化氛围编码。

这些提示是复制项目的通用默认值。复制模板后，**必须**根据项目的真实 owner docs、保护区域、验证堆栈、命名约定、已知失败模式和误报容忍度进行定制。

## 技能路由规则

选择技能前：

1. 首先阅读相关需求和 owner docs。
2. 使用 `AGENTS.md` 对任务类型进行分类。
3. 通过匹配工作方法而非仅业务标签来选择技能。
4. 如果多个技能都可能适合，请在实施前请独立子代理或审查者选择。
5. 如果没有现有技能明显适合，记录 `Skill: none` 并继续正常的文档驱动工作流。
6. 对于非平凡计划，在计划中记录技能选择依据和审查结果。

不要添加广泛的业务场景技能来替代项目特定的 owner docs。如果场景经常重复，请首先检查是否缺少路由、owner docs 或计划指南。仅当可复用工作方法稳定时才提升技能。

## 技能注册表

| 技能 | 使用场景 | 不使用场景 | 必需输入 | 预期输出 |
| ----------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------- |
| `age-practice-gap-audit-prompt.md` | 仓库需要比较实时实践与预期 AGE 工作流 | 任务是本地功能实现 | AGE 基线文档、当前仓库结构、活动文档、采样实时证据 | `docs/analysis/` 下的分析笔记，含优先级差距 |
| `document-audit-prompt.md` | 需求、设计或架构文档可能不完整或不一致 | 任务琐碎且本地 | 目标文档路径、相关输入或 owner docs | 审计发现和修订目标 |
| `design-doc-audit-prompt.md` | `docs/design/` 需要重新验证为应用层行为基线 | 需要单一更窄的审计（状态机、计划） | 所有 `docs/design/` 文件、相关需求、存在时的 `domain-design-guidelines.md`、**必须含 `erp-survey/` 覆盖矩阵作为功能对标基准** | 按严重性排序的发现和处理结果 |
| `design-completeness-scan-prompt.md` | 主动扫描 `docs/design/` 以查找目标范围内缺失的域/文档/功能 | 验证现有文档（改用 `design-doc-audit-prompt.md`） | `docs/design/` 树、`product-scope.md`、路线图、`flow-overview.md`、**必须含 `erp-survey/` 全部报告（否则会遗漏未设计的功能）** | 优先级差距列表，驱动下一轮文档添加 |
| `state-machine-business-review-prompt.md` | 工作流状态机（订单/审批/争议/生命周期）需要正确性审查 | 更改琐碎或与转换无关 | 定义状态机的 owner doc、相关需求 | P0–P3 发现、裁决、可达性/角色/外部摘要 |
| `plan-audit-prompt.md` | 非平凡计划在实施前准备好接受挑战 | 尚无计划 | 计划文件、相关需求和 owner docs | 通过/失败审计，含具体问题 |
| `closure-audit-prompt.md` | 实施声称完成并需要独立结束审查 | 工作仍在进行中 | 计划、验证证据、相关更改文档 | 结束裁决和剩余差距 |
| `requirement-gap-retrospective-prompt.md` | 落地工作仍未达到预期，需求管道需要诊断 | 需求仍在起草中 | 原始输入、需求/讨论文档、交付结果 | 回顾发现和流程修正 |
| `multi-dimensional-audit-prompt.md` | 高风险工作需要同时跨多个维度挑战 | 单一对象审计已足够 | 相关需求/owner docs、计划或更改区域、验证证据 | 按维度分组的发现 |
| `open-ended-audit-prompt.md` | 正常检查清单之外可能存在隐藏问题 | 工作仅需要狭窄的结构化审计 | 相关需求/owner docs、计划（如有）、日志、实时更改代码 | 对抗性发现和未知风险笔记 |
| `index-routing-audit-prompt.md` | 文档索引或目录结构需要路由有效性审查 | 索引没有路由角色或琐碎 | 顶层索引、子索引、目标文件 | 覆盖表、角色测试结果、结构发现 |
| `bug-diagnosis-prompt.md` | Bug 真实存在但根本原因尚未证明 | 缺陷已经明显且本地 | Bug 报告、owner docs、复现路径、验证命令 | 确认原因和证明路径 |
| `code-quality-audit-prompt.md` | 审查代码的行为风险和实现质量 | 仅需要格式或琐碎细节 | 更改文件、owner docs、测试或验证证据 | 按严重性排序的发现 |
| `code-refactor-discovery-prompt.md` | 结构清理候选需要在重构前发现 | 结构目标已经达成一致 | 目标区域、owner docs、当前代码 | 排名重构候选 |
| `code-refactor-prompt.md` | 行为保留结构重构工作是任务 | 任务更改支持的行为 | 目标区域、不变量、验证命令 | 安全重构执行和证明 |
| `orm-model-audit-prompt.md` | `<domain>/model/*.orm.xml` 需要规范与完整性审计（类型/长度/字典/标准字段/业务字段/关系） | 单模块内部审计、需求综合 | `domain-design-guidelines.md` §10/§11、平台 `orm-model-design.md`、所有 orm.xml | 按维度的问题清单 + 裁决 + 字段补齐统计 |
| `cross-module-dependency-audit-prompt.md` | 多模块跨工程数据依赖合理性、DAG 合规性、外部实体引用一致性审计 | 单模块审计、需求综合 | `module-boundaries.md`、`data-dependency-matrix.md`、`cross-module-entity-reference.md`、所有 orm.xml | DAG 验证结果 + 外部实体声明完整性矩阵 + 裁决 |
| `nop-platform-conformance-audit-prompt.md` | 项目设计与实现对 Nop Platform 最佳实践的遵循度审计 | 业务设计审计（用 design-doc-audit）、ORM 字段审计（用 orm-model-audit） | `../nop-entropy/docs-for-ai/` 全部、项目 architecture 文档 | 12 维度合规率 + 反模式清单 + 裁决 |
| `development-wisdom-gate-prompt.md` | AI 开发过程中自检：假设面出、深度充电、跨层一致性、意图忠实度、生态约束、第一性原理验证，使用通用开发通识在声称完成前系统性挑战产出 | 审计特定对象需要针对性工具（plan-audit、multi-dimensional-audit 等） | 当前产出（设计/计划/代码）、项目 owner docs | 6 维度裁决 + 综合通过/不通过 |
| `remove-ai-flavor-prompt.md` | 技术文章/文档有 AI 生成痕迹——读起来太整洁、像教科书定义、流程太完美 | 只需要事实校对或格式修正 | 目标文档 | 逐段的去 AI 味修改 + 自检确认 |
| `audit-remediation-roadmap-authoring-prompt.md` | 为已多次审计但体量巨大的复杂项目设计**可由 Mission Driver 自主执行的全面审计-修复 roadmap**（流水线模式：P0 即时止血 + P1 维度内批量修复；ORM 变更已授权） | 单一对象窄审计、直接执行审计、体量小用平面待办即可 | 项目上下文、Mission Driver 文档、roadmap 规范、已有 skill 库、已有审计记录、项目愿景与设计基线 | `docs/backlog/audit-remediation-roadmap.md` + `missions/audit-remediation.json` <!-- doc-ref: example reason="上游模板/引擎路径，非本仓文件" --> + 审计维度矩阵文档（含报告归档规范） |
| `compliance-baseline-drift-adjudication-prompt.md` | compliance checker 报出 `actual > baseline` 漂移时，逐站点 git diff 分类裁决「合法新增 baseline-raise」vs「真违规 Fix」 | 单文件低风险编辑不触及 checker 站点、平台最佳实践定性审计（用 nop-platform-conformance）、业务/ORM 规范审计 | `compliance-baseline.md`（§基线表+§BASELINE 块+§M0 锚点）、checker 脚本、锚点 HEAD、owner docs 背书（processor-extension-pattern/data-dependency-matrix/shared-kernel-extraction-decision） | `compliance-baseline.md` §基线表+§BASELINE 块同步更新 + 每条漂移规则的 per-site 裁决记录（baseline-raise/Fix + 证据） |
| `closure-pending-detection-prompt.md` | 系统性检测「声称 completed 却缺独立 closure audit 证据」的计划，并批量编排独立子代理 fresh session 补 closure（检测+批量编排方法） | 审计**单个**已完成计划（用 closure-audit-prompt）、计划实施前拦截（用 plan-audit）、全新起草计划 | 计划集合、closure 证据判定标准（Independent Closure Audit + task 指针）、保护区域清单、closure-audit-prompt、可调度独立子代理能力 | closure-pending 候选清单 + 每份回填的 Independent Closure Audit 证据（auditor 指针+五点一致性+anti-hollow+deferred honesty）+ 统计 |
| `configuration-audit-prompt.md` | ERP 配置设计的归类合理性与落地完整性审计（技术运维/系统开关/业务规则/用户偏好四分类 + ORM 字段落地核对） | 需求审计、状态机审计（用对应专项提示） | `domain-design-guidelines.md`、`docs/analysis/*configuration*`、所有 `<domain>/model/*.orm.xml`、`ioc-and-config.md` | 配置归类汇总表 + 业务规则配置的 ORM 字段覆盖清单 + 系统开关/技术配置/用户级配置清单 + 命名一致性结论 |
| `behavioral-failure-mode-scan-prompt.md` | closure 前对单域/单切片做代码层行为失败模式扫描（B1 业财过账吞异常悬挂 / B2 dict 死状态 / B3 调度链断裂 / B4 守卫散点） | 设计层状态机图审查（用 state-machine-business-review）、单计划闭合（用 closure-audit）、平台规则合规（用 nop-platform-conformance）、多维整件挑战（用 multi-dimensional-audit） | 目标域范围、状态机 owner doc、ORM 模型、调度链描述（job-scheduling.md + batch.xml + cron 键） | 按 B1/B2/B3.1/B3.2/B4 分组的 finding 清单（含 4 信号核查 + 裁决 + 证据编号）+ 复用 or 新增裁决 |
| `requirement-compliance-audit-prompt.md` | 需求→实现符合性审计的五级追踪矩阵（L1 use-cases → L5 运行时）+ §4 三判据核验 + 方案 B 关闭项复查 + MR0/MR1 修复阶段方法路由（§5 保护区域双批准 / §11 批量裁决 + per-site 基线证据 + 生命周期回写）（mission `requirement-compliance` 入口） | doc↔code 文本一致性（已由 audit-remediation MA1-MA7 收口）、单一对象窄审计、单域行为扫描（用 behavioral-failure-mode-scan）、需求本身的修订（须人工批准） | L1 use-cases + L2 owner doc + L3 代码 + L4 测试 + L5 运行时 + `product-scope.md` + `arm-index.md` | methodology §6 的 9 段落报告骨架 + 五级追踪矩阵 + P1-RC-xxx finding + arm-index 衔接（薄壳指向 methodology 主体） |
| `code-history-deferred-triangulation-audit-prompt.md` | 对**已经过多次审计、体量大、容易产生疏漏**的复杂项目（或其下一个切片）做**三路交叉审计**（代码 × 历史审计 × 历史 plan 的 deferred 触发条件扫描），重点发现**历史已识别但遗漏传染**与**触发条件已满足的 deferred 项**；**每次执行必须新建 `docs/audits/check/<YYYY-MM-DD-HHmm>-<mission-name>/` 子目录**避免多轮冲突 | 项目刚起步无历史审计记录；单对象窄审计；设计文档 vs 实现 drift；状态机图审查 | 该切片 owner doc + ORM 模型 + 实际手写代码 + `docs/audits/` 历史 + `docs/lessons/` 经验 + 最近 50 份 `docs/plans/` 的 Deferred / Successor / Non-Goal 段 | `<执行目录>/ck-<slice>.md`（5 段结构）+ `<执行目录>/<mission-name>-index.md`（本轮）+ 同步 `docs/audits/check/ai-check-index.md`（跨轮聚合）；**不修改代码**（修复走专门 plan） |
| `audit-roadmap-authoring-workflow.md`（位于 `docs/skills/executions/`） | 拟制审计类 roadmap（"代码 × 历史 × Deferred"三路交叉审计 + 修复闭环）的**标准执行流**——5 阶段（需求识别 → roadmap 拟制 → 三路审计 → 修复闭环 → 验证收口）+ 与 Mission Driver 衔接；**§1.4 明确每次执行必须新子目录的隔离纪律** | 单对象窄审计；非审计类 roadmap（如业财功能 roadmap）；不熟悉 Mission Driver 运作 | 至少 `code-history-deferred-triangulation-audit-prompt` + `audit-remediation-roadmap-authoring-prompt` + `00-roadmap-authoring-guide.md` 已熟悉 | 按 5 阶段顺序执行 + 每阶段输入输出对齐示例 |
| `frontend-page-ux-audit-prompt.md` | 对典型复杂页面/页面批量做 **10 维业务配置审计**（信息架构与导航 / 字段布局与分组 / 弹框与页面容器 / 控件选择 / 控件联动与数据流 / 表单配置 / 表格配置 / 反馈与状态 / 按钮与操作组织 / 国际化文案），含 P1 硬编码参数决策树、形式选择决策表（单表单 vs tabs vs wizard）、正面范式清单与量化阈值 | flux 统一配置层（CSS/主题/组件渲染/平台运行时约定）用 `flux-rendering-conformance-audit-prompt`；页面资产盘点（用 `2026-08-03-1000-frontend-complex-page-deep-analysis.md` 既有结论）；Java 行为质量（用 code-quality-audit）；需求符合性（用 requirement-compliance） | 目标页面集合、`_gen` 基线、ref-*.page.yaml、被调 BizModel 签名、目标域 ORM/XMeta、`flux-complex-pages.md`、既有 UX 审计基线（`2026-09-14-complex-page-ux-review.md`） | P1/P2/P3 分级 finding 清单（file:line + 量化证据 + 复用范式来源 + 维度标注）+ 最终裁决 |
| `flux-rendering-conformance-audit-prompt.md` | flux 统一配置层合规审计（页面编写路径 / 静态门禁 `validate:flux` / 主题样式契约 / 组件与设计模式复用 / 渲染数据约定 / 表达式校验语法 / 运行时约束 / 跨仓修改纪律），flux-only 渲染下防绕过 flux 统一能力 | 业务配置（布局/分组/控件选择/列数/按钮分组）用 `frontend-page-ux-audit-prompt`；Java 行为质量（用 code-quality-audit）；flux 控件 bug 复现修复（到 nop-chaos-flux 按其测试流程 + 双批准） | 目标页面集合（view/page/flux.yaml）、静态门禁报告（`_tmp/flux-page-validation-report.json` <!-- doc-ref: example reason="运行期产物，不入仓库" -->）、flux-guide 相关篇目、渲染链路配置 | 按 F1-F8 分组的违规清单（file:line + 依据篇目 + 修复方向）+ 最终裁决 |
| `nop-fixture-bundle-prompt.md` | 测试夹具可移植包编排（base/payload 分层：bundle 配置推断 → 构造脚本编排[@BizMutation/GraphQL] → 录制会话导出 → manifest 独立校验 → 喂测试[导入 API/批量入口]）；≥2 测试类共享底数或跨 H2 实例回放 | 单类私有快照（用 `_cases` CHECKING 模式）；部署 seed 内容覆盖（归 comprehensive-test-data roadmap）；集成用例设计（归 integration-test-roadmap）；**喂应用/app init 装载（roadmap §Non-Goals 门控）** | 主文档 `../nop-entropy/docs-for-ai/03-runbooks/fixture-bundle.md`（定稿）+ roadmap `fixture-bundle-test-data-roadmap.md` 横切关注点 + `testing-strategy.md` + 消费参考测试类 | bundle 目录（manifest+base+snapshots，仅 `target/`）+ 导入后测试断言；repo 级敏感门控 successor = 首个真实 bundle 入库 plan |

## 入门技能

- `age-practice-gap-audit-prompt.md`
- `document-audit-prompt.md`
- `design-doc-audit-prompt.md`
- `design-completeness-scan-prompt.md`
- `state-machine-business-review-prompt.md`
- `plan-audit-prompt.md`
- `closure-audit-prompt.md`
- `requirement-gap-retrospective-prompt.md`
- `multi-dimensional-audit-prompt.md`
- `open-ended-audit-prompt.md`
- `index-routing-audit-prompt.md`
- `bug-diagnosis-prompt.md`
- `code-quality-audit-prompt.md`
- `code-refactor-discovery-prompt.md`
- `orm-model-audit-prompt.md`
- `cross-module-dependency-audit-prompt.md`
- `nop-platform-conformance-audit-prompt.md`
- `code-refactor-prompt.md`
- `development-wisdom-gate-prompt.md`
- `remove-ai-flavor-prompt.md`
- `audit-remediation-roadmap-authoring-prompt.md`
- `compliance-baseline-drift-adjudication-prompt.md`
- `closure-pending-detection-prompt.md`
- `configuration-audit-prompt.md`
- `behavioral-failure-mode-scan-prompt.md`
- `requirement-compliance-audit-prompt.md`
- `code-history-deferred-triangulation-audit-prompt.md`
- `audit-roadmap-authoring-workflow.md`（位于 `docs/skills/executions/`，执行流文档而非纯提示词）
- `frontend-page-ux-audit-prompt.md`
- `flux-rendering-conformance-audit-prompt.md`

## 关联文档

技能库不替代方法论与执行章程——下列文档是技能的方法论主体或执行规范，技能文件是它们的可路由入口或审查提示：

- `docs/audits/00-audit-execution-guide.md` — 审计执行章程（三个默认审计：文档审计 / 草案审查 / 结束审计；冷重播不是第二位审查者；持久审查证据规则）。`plan-audit-prompt` / `closure-audit-prompt` / `multi-dimensional-audit` / `open-ended-audit` 等技能均在此章程框架下运行。
- `docs/audits/requirement-compliance-methodology.md` — 需求→实现符合性审计方法论主体（§1 五级追踪矩阵 / §2 P0-P2 分级判据 / §3 完整枚举纪律 / §4 真相源层级与冲突裁决 / §5 修复义务与保护区域暂停协议 / §6 报告 9 段落骨架 / §7 arm-index 命名衔接 / §8 过程纪律自检 / §9 真相源冻结条款 / §10 MR0 即时通道 + MR1 展开器机制 / §11 MR1 修复阶段方法）。`requirement-compliance-audit-prompt.md` 是其薄壳入口，冲突时以 methodology 为准。
- `docs/lessons/07-11-*.md` + `docs/lessons/README.md` — 系统性行为失败模式来源（compliance 基线漂移 / closure-pending / 业财过账吞异常悬挂 / dict 死状态 / arm-index 状态不回填）。`behavioral-failure-mode-scan-prompt.md` 把 B1/B2 类固化为代码层 grep 程式；§已知失败模式 9-13 项是这些 lesson 的速查入口。

## 与工具原生技能的关系

`docs/skills/` 包含存储在仓库内并跨工具和编辑器保持可移植的方法和审计类型技能。一些 AI 工具也支持自己的原生技能加载（例如工具自动加载的项目本地技能目录）。两者互补而非竞争：

- 将可复用审查/审计方法和提示放在 `docs/skills/` 中，以便它们与文档一起版本化，并可供任何代理或人工读取
- 如果使用工具，请将工具加载的操作技能（特定于框架的操作指南、代码生成配方、调试配方）放在工具自己的约定中
- 无论技能物理位置如何，都通过 `AGENTS.md`、`docs/index.md` 和 owner docs 进行路由；技能选择工作方法，不替代 owner-doc 路由

模板本身保持工具中立，不假设任何特定的 AI 工具。

## 项目定制化层（nop-app-erp）

> 此节是本仓库对各技能模板的项目特定覆盖。任何技能在被使用前，必须将下面这些项目事实注入到提示上下文中——技能模板的通用默认值在本仓库不充分。

### 保护区域（auto + dual-agent-approval，两个独立子 agent 分别检查批准后 AI 可自动修改）

> **规则升级（2026-08-15 用户裁决）**：保护区域由原「ask-first 未经人工批准不得修改」升级为「AI 可自动修改，但必须通过两个独立子 agent 分别检查批准通过」（fresh session，互不共享执行者上下文）；任一未通过则不得实施，批准记录落盘计划文件。

- **ORM 模型**：`module-<domain>/model/app-erp-<domain>.orm.xml` 是代码生成的真相源，修改须经两个独立子 agent 分别批准。修改后必须用 `mvn clean install -DskipTests` 触发增量重新生成（不要重跑 `nop-cli gen`）。
- **API 契约**：`module-<domain>/model/app-erp-<domain>.api.xml` 同上。
- **会计/财务/数据删除**：财务凭证、过账、期末结账、坏账、成本核算等代码区域是 ERP 保护区域，须有 owner doc + tests + 两个独立子 agent 批准。
- **生成产物**：`_gen/` 目录、`_` 前缀文件、`_app.orm.xml`、`_service.beans.xml` 永不手写。
- **批量预授权枚举不可类推（MR1 裁决留痕）**：批量授权（如 Q3「纯加性」授权）严格限定在枚举清单（如「加列 / 加 UK / 新增实体」）内；枚举**不包含**的变更类型，即使语义「纯加性」（如 dict 追加 `<option>`），也走保守选项（不注册并记录残留风险 / 需双 agent 批准）——不得**类推**清单外变更。（源头：RC-R1.7 dict MANUAL 裁决，2026-08-08）
- 完整规则见 `docs/context/ai-autonomy-policy.md` 与 `docs/context/project-context.md §AI 阻塞条件`。

### 验证命令（按场景）

| 场景 | 命令 |
|------|------|
| 全项目构建（绿色基线） | `mvn clean install -DskipTests` |
| 类型/编译检查（快速反馈） | `mvn compile -DskipTests` |
| 单元测试 | `mvn test` |
| XML well-formed | `xmllint --noout module-<domain>/model/app-erp-<domain>.orm.xml` |
| 合规性检查 | `bash docs/audits/nop-compliance-checker.sh` |
| 本地运行 | `java -Dfile.encoding=UTF8 -Dquarkus.profile=dev -jar app-erp-all/target/app-erp-all-1.0-SNAPSHOT-runner.jar` |

### 命名约定（与本仓库已有产物对齐）

- 实体类前缀：`Erp<Domain>`（如 `ErpMdMaterial`、`ErpInvStockMove`、`ErpSysNotification`）
- 表前缀：`erp_<short>_*`（如 `erp_md_`、`erp_inv_`、`erp_sys_`）
- 字典命名空间：`erp-<short>/<dict-name>`（如 `erp-md/material-type`）
- BizModel 包：`io.github.nop.app.erp.<domain>.service`（如 `io.github.nop.app.erp.purchase.service`）
- ErrorCode 命名空间前缀：`erp.err.<short>`（如 `erp.err.pur`、`erp.err.sal`、`erp.err.mfg`；详见 `docs/design/domain-design-guidelines.md §7.1`）
- 字典 `valueType` 统一为 `string`（语义编码），option `value` 与 `code` 合一（详见 `system-baseline.md §字段与类型约定` D1）
- 服务层模型：双轨编排（task.xml 用于拓扑可变流程；Processor + 派生 bean 用于拓扑稳定但单步可覆盖）见 `service-layer-orchestration.md`、`processor-extension-pattern.md`

### 已知失败模式（必须在审计/审查中针对性检查）

1. **跨模块外部实体引用表前缀双重拼接**：`notGenCode="true"` 外部实体引用必须验证表名前缀不被双重拼接（参见 `docs/lessons/01-orm-cross-module-table-prefix-validation.md`）。
2. **章节重编号后的残留引用**：章节重编号后必须全文搜索所有域文档的残留引用（参见 `docs/lessons/02-cross-ref-renumber-scan.md`）。
3. **`dao().updateEntity()` 越权访问**：跨实体访问应通过 `I*Biz` 接口；直接 `IDaoProvider`/`IOrmTemplate` 调用须在注释中说明原因。
4. **`System.currentTimeMillis()` / `LocalDateTime.now()` 在生产代码**：必须替换为 `CoreMetrics.currentTimeMillis()` 以支持时间可控测试。
5. **业务异常未扩展 `NopException`**：禁止 `extends RuntimeException`；公共错误必须用 `ErrorCode` + 中文描述。
6. **`@Inject private`**：Nop IoC 中 `@Inject` 字段不能是 `private`。
7. **字符串比较用 `==`/`!=`**：字典 String 比较一律 `Objects.equals()` / `.equals()`。
8. **propId 编号断续**：orm.xml 列定义 `propId` 必须连续（gap 会触发平台校验失败）。

**系统性行为失败模式（lessons 07-11，跨多轮审计反复复发，必须在对应阶段针对性检查）**：

9. **Compliance 基线漂移（lesson 07）**：加深计划新增 `daoFor` / `import` / 状态字面量后，closure 未重跑 `nop-compliance-checker.sh` 核对基线，未把合法新增提升为 baseline-raise 也未把真违规 Fix。3 轮裁决（1057-1 / 0823-1 / V.2）才收敛。closure 前必跑 checker + per-site git diff 分类（合法 raise vs Fix）。
10. **closure-pending（lesson 08）**：声称 `completed` 却缺独立子代理 closure audit 证据（执行者 / mission-driver 只勾 `[x]` + 自填 `## Closure`）。R3.5 第三波发现 14 份。mission-driver 自动推进的计划无论介质都须独立子代理 fresh session 跑 closure-audit 留 task 指针。
11. **业财过账吞异常悬挂（lesson 09）**：宽 `catch(Exception)` 吞咽只 `log.warn` → 业务侧 `posted=false` 永久悬挂、无告警闭环。R1.16 跨 12 站点同族。详细 grep 程式与决策树见 `behavioral-failure-mode-scan-prompt.md §1`。
12. **dict 死状态（lesson 10）**：dict 声明无 `setStatus` writer 的状态值（永不出现），owner doc 迁移图却声明进/出迁移。MR1 跨 finance/mfg/hr/inv/qa/prj/contract/aps/logistics 多域同型。详细 grep 程式与决策树见 `behavioral-failure-mode-scan-prompt.md §2`。
13. **arm-index 状态不回填（lesson 11）**：修复在 roadmap 标 `done` + 计划 `completed`，但 arm-index finding 行 `修复状态` 仍 `todo (R*.x)`。V.5 发现 102 条陈旧标签批量回填。状态回填是闭合的一部分，不是事后清理。
14. **硬编码中文（ai-check-r3）**：运行时面（LOG/异常参数/运行时字符串/page·flux yaml）中文违规——LOG 统一英文、异常参数传状态码/枚举名/字典值本身、`ErrorCode.define` 中文描述合规（zh-CN 源语言）、白名单登记是唯一豁免通道、`_` 前缀生成 i18n yaml 禁手改、探针计数口径敏感须 M0.2 脚本 + M0.3 基线冻结。判定入口：`docs/architecture/i18n-compliance.md`（唯一权威）。

---

## 技能组合使用方式：用技能系统代替人工审查

### 设计意图

这个技能库被设计为一个**协同工作的 AI 审查系统**。不是让一个 AI 运行一个技能就完成所有检查——而是让**不同的 AI 子代理在不同时机使用不同技能**，交替覆盖，使技能库整体覆盖人工在项目中提供的通用开发通识。

### 核心原则

1. **技能分立，组合出效果**。没有单个技能能覆盖所有人工审查——需按阶段交替使用多个技能。
2. **时机决定技能选择**。同一项工作在不同阶段需不同技能（如：实施前用 `plan-audit`，实施中用 `development-wisdom-gate`，实施后用 `closure-audit`）。
3. **每项产出至少经过两个技能门控**。任何非平凡的产出在声称完成前至少经过一次 `development-wisdom-gate` 自检 + 一次面向对象审计（`closure-audit`/`plan-audit`/`multi-dimensional-audit` 等）。
4. **独立子代理做审计，实施代理做自检**。`development-wisdom-gate` 由实施 AI 自己运行（自检门控），对象级审计由独立子代理运行（外部审查）。

### 开发全生命周期中的技能分配

```
阶段               实施AI自检门控             独立子代理审查
────────────────────────────────────────────────────────────
需求综合          development-wisdom-gate    document-audit
                 (假设面出 + 意图忠实)       (需求文档完整性)

设计定稿          development-wisdom-gate    design-doc-audit
                 (跨层一致性 + 生态约束)      + orm-model-audit（如涉及ORM）
                                           + state-machine-review（如涉及状态机）

计划起草          自检-延后（计划本身        plan-audit
                 不触发自检门控）              (拦截P0缺陷的最佳时机)
                 plan draft 本身不触发自检    (拦截P0缺陷的最佳时机)

实施中进行        development-wisdom-gate    code-quality-audit（复杂实现）
                 (深度充电 + 第一性原理)      + nop-platform-conformance（平台合规）

实施完毕准备      development-wisdom-gate    closure-audit（必须独立子代理）
声称完成          (全6维度最终裁决)            + multi-dimensional-audit（高风险）
                                           + nop-platform-conformance（如涉及平台变更）

修复 Bug          bug-diagnosis（根因定位）   bug-diagnosis（由独立子代理复核根因）
                 + development-wisdom-gate   + 确认修复后 closure-audit
                 (检查是否修了症状而非根因)
```

### 技能触发规则

在 AGENTS.md 的"任务路由"阶段（实施前），按以下规则选择技能：

1. **扫描技能库**：读取本 README 的「技能注册表」+ 本「使用方式」节。
2. **按阶段匹配**：当前属于上表中哪个阶段？该阶段需要的自检门控和外部审查各是什么？
3. **加载匹配技能**：用 `skill` 工具加载**所有匹配的技能**（不要只加载一个）。
4. **按顺序执行**：先自检（`development-wisdom-gate`），后外部审查。自检未通过时先修改，再进入外部审查。
5. **记录技能使用**：在计划或日志中记录 `Skill: <name>` 供后续审计追踪。

### 反模式

| 反模式 | 后果 | 正确做法 |
|--------|------|---------|
| 只有一个 skills 加载运行全部检查 | 思维定势，漏检 | 按阶段交替使用不同 skills |
| 实施 AI 自己审计自己的产出 | 盲区保留 | closure-audit / plan-audit 必须由独立子代理运行 |
| 声称完成后才运行 development-wisdom-gate | 失去"开发过程中的自检"意义 | 在声称完成前作为门控运行 |
| 认为某个 skill 可以覆盖所有检查 | 该 skill 膨胀，其他 skill 闲置 | 每个 skill 专注一个视角，组合使用 |
| 只跑单模块 `mvn test -pl :xxx` 不跑聚合器就声称 full-green | 假阳性 | 验证必须包含聚合器或其所有传递依赖（`-pl app-erp-all -am`） |
| 跳过自检直接进入外部审查 | 低质量问题浪费审查者时间 | 每份产出先自检通过，再提交外部审查 |
| 一个阶段未使用任何技能 | 该阶段无人检查，盲区保留 | 每个阶段至少使用一个技能（自检或审查） |

### 已知覆盖盲区（设计上不试图通过技能本身解决）

- **平台源码/文档变更**：当 nop-entropy 平台本身更改了行为，所有技能需要同步更新——这不在技能设计范围内。
- **新领域知识**：技能不替代 owner docs。技能捕获"如何检查"的方法，不捕获"需要检查什么"的业务知识。
- **非常规架构决策**：当项目做出架构级选择（如换数据库、换部署模式），现有技能不够用时，人工干预是预期路径——技能无法替代人的判断。

---

### 与平台文档的关系

技能不替代平台文档阅读。涉及 Nop 平台 API/代码生成/BizModel 模式/页面定制/delta/测试时，先读 `../nop-entropy/docs-for-ai/INDEX.md` 路由表，再回到本目录选用合适的审查/审计方法。