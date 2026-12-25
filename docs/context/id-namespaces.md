<!-- timeliness: allow reason="规范性机制文档内嵌 gotcha/演进时间线，与机制正文强耦合；历史条目经 WI17 盘点豁免，时间线正文不可迁移（迁移会断开机制上下文）" -->
# ID 命名空间、生命周期与墓碑规范（唯一规范面）

> Last Reviewed: 2026-12-21
> 权威：本文件是 ID 族（family）、语法（grammar）、生命周期、墓碑（tombstone）与别名（alias）的**唯一规范面**。MOD 前缀 token 的唯一真相源仍是 `docs/context/feature-module-prefixes.md`（本文件不复制其 20 token 表）。
> 机器可读：§2 族表、§3 legacy 别名表、§5.2 账本键表由 `tools/check-id-lifecycle.mjs` 解析并编译；改表 = 改门禁。
> 账本：`docs/context/id-ledger.json`（工具生成，append-only）。
> 真相源优先级：`docs/context/source-of-truth-and-precedence.md` §ID 身份真相。
> 来源：`docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M1 WI1；计划 `docs/plans/knowledge-evidence-traceability/2026-12-21-1608-1-wi1-id-namespaces-lifecycle.md`。

## 1. 范围与身份不变量

本文件拥有各族（当前 11 族：FEAT / TC / ISSUE / RUN / ANN / UC / US / WI / MC / GAP / DOC）的：

- canonical 语法（锚定正则）与 scope 段；
- 分配者（谁可以分配新 id）与权威登记表（哪个文件是 SSOT）；
- 生命周期状态与终态、墓碑承载面、legacy 别名规则；
- enforcement 状态（enforced / declared / external）与消费方。

本文件**不**拥有：MOD 前缀 token（`feature-module-prefixes.md`）、各登记表的条目 schema（各自 owner doc；§6 列出各族登记面与校验器）、外部仓登记表（MC/GAP 归 nop-app-kms）。

身份不变量（全族适用）：

- **身份一经分配即永久**：id 只增不改；不重命名、不重编号、不重排、不删除。
- **废弃 = 转状态**：条目只能转 `deprecated` / `retired` 并保持可解析；物理删除登记行是违规。
- **编号不要求连续**：删除或废弃留下的空洞合法，**不得补位复用**。
- **大小写与宽度**：canonical 段大写；MOD 段比较不区分大小写、canonical 输出大写；NN/NNN/NNNN 宽度按族固定（§2），legacy 宽度只作别名解析，**不重新补零**。
- **登记表唯一分配，引用方只引用**：注解、菜单、测试头、计划 frontmatter 不得自造 id。

## 2. 族表（机器可读）

> 九列必填：`Family` / `Grammar` / `Scope` / `Allocator` / `Registry` / `Lifecycle` / `Tombstone` / `Enforcement` / `Consumers`。
> `Grammar` 是反引号包裹的锚定正则；Markdown 表格中的 `\|` 表示正则的 `|`，解析器先反转义再编译。
> 工具要求族表行与工具内集合完全一致（当前 11 行），`Enforcement ∈ {enforced, declared, external}`。

| Family | Grammar | Scope | Allocator | Registry | Lifecycle | Tombstone | Enforcement | Consumers |
|---|---|---|---|---|---|---|---|---|
| FEAT | `^[A-Z][A-Z0-9]*-(?:[A-Z][A-Z0-9]*)(?:_[A-Z][A-Z0-9]*)?-\d{3}$` | MOD ∈ 前缀表（canonical 大写，比较不区分大小写） | 模块 owner；在 `<mod>.features.yaml` 内顺序分配 | `docs/requirements/features/<mod>.features.yaml`（20 表） | `proposed → accepted → deprecated → retired`（`retired` 为墓碑终态） | `docs/requirements/features/<mod>.features.yaml` 的 `tombstones` 区（优先）；`docs/context/id-ledger.json` 为历史记录（`deprecated` ≠ 墓碑，原行保留） | `enforced` | `check-feature-registry.mjs` · `check-feat-annotations.mjs` · `gen-test-index.mjs` · `check-test-metadata.mjs` · `check-feature-coverage.mjs` · `gen-flow-report.mjs` · kms `ingest-annotations.mjs` |
| TC | `^TC-[A-Z][A-Z0-9]*-\d{4}$` | MOD ∈ 前缀表；NNNN 恰 4 位 | 测试作者；模块内只增不改，唯一写入口 `tools/alloc-test-case.mjs` | `docs/testing/test-cases.yaml`（SSOT 登记表，信封 `test-case-registry/v1`）；`docs/testing/test-index.json` 为生成投影（flux spec 头 `tc:` + Java `@TestCase` 注解 / `_TC_` 类名），不是身份来源 | `annotated → registered → deprecated → retired`（`retired` 为墓碑终态；`deprecated`/`retired` 条目保留在登记表内且可解析） | `docs/testing/test-cases.yaml` 的 `tombstones` 区（仅撤销错误登记时使用；retired 条目保留在 `testCases`）；`docs/context/id-ledger.json` 为历史记录 | `enforced` | `gen-test-index.mjs` · `check-test-registry.mjs` · `check-test-metadata.mjs` · `alloc-test-case.mjs` · `check-id-lifecycle.mjs` · `check-feature-coverage.mjs` · `e2e-run.mjs`（WI10） |
| ISSUE | `^ISSUE-[A-Z][A-Z0-9]*-\d{4}$` | MOD ∈ 前缀表 | issue 登记人（WI14 起） | `docs/registries/issues/<mod>.issues.yaml`（WI14 交付；契约 `docs/registries/issues/README.md`；当前引用载体：flux 头 `issue:`、Java `@CoversIssue`） | `open → in-progress → resolved → closed → retired`（`retired` 为墓碑终态） | `docs/registries/issues/<mod>.issues.yaml` 信封墓碑区（优先）；`docs/context/id-ledger.json`（历史记录） | `enforced`（WI14） | `gen-test-index.mjs` · `check-test-metadata.mjs` · `check-issues.mjs`（WI14）· `trace-query.mjs`（WI16） |
| RUN | `^RUN-\d{8}T\d{6}Z(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?$` | 无模块段（运行级 id）；跨仓引用 `<repo>:RUN-…` | 运行工具自动分配（`tools/e2e-run.mjs`，WI10 交付） | `docs/testing/e2e-runs/registry.yaml`（信封 `run-registry/v1`，WI12 交付；RUN 目录 SSOT 定为 `docs/testing/e2e-runs/`，roadmap WI12 的 `test-results/` 路径为未落地预设，已修订——见该计划 Decision 1） | `recorded → archived → retired`（`retired` 为墓碑终态；由 `e2e-report.mjs --retire` 翻转登记条目 status） | `docs/context/id-ledger.json`（WI12 起 `--update` 入账本，键 `<id>`） | `enforced`（WI12 起，登记表 registry.yaml） | `e2e-run.mjs`（WI10）· `e2e-report.mjs`（WI12）· `trace-query.mjs`（WI16） |
| ANN | `^ANN-[A-Z][A-Z0-9]*-\d{3}$` | MOD ∈ 前缀表 | 注解作者（AI/人）；模块内顺序分配 | `docs/annotations/<mod>.annotations.yaml`（4 表） | `pending → approved → retired`（`retired` 为墓碑终态） | `docs/annotations/<mod>.annotations.yaml` 的 `tombstones` 区（优先）；`docs/context/id-ledger.json` 为历史记录（旧顶层 `retired` 区已由信封取代） | `enforced` | `check-ai-annotations.mjs` · kms `ingest-annotations.mjs` |
| UC | `^UC-[A-Z][A-Z0-9]*-\d{2,3}$` | DOMAIN ∈ 前缀表 token（大写）或已登记 legacy scope token（§3）；canonical 两位，三位为 legacy | 域设计者；在 `docs/design/<domain>/use-cases.md` 顺序分配 | `docs/design/<domain>/use-cases.md` 的 `## UC-…` 定义行（19 份）；关系登记面 = `docs/testing/use-case-crosswalk.yaml`（WI9） | `defined → deprecated → retired`（`retired` 为墓碑终态） | `docs/context/id-ledger.json`（use-cases.md 无墓碑区） | `enforced` | `tools/use-case-map.cjs` · `tools/check-use-case-refs.mjs`（WI9 crosswalk 门禁） · `action-auth.xml` 的 `app:useCases` · 测试注释 |
| US | `^US-[A-Z][A-Z0-9]*-\d{2}$` | 域缩写（12 个已登记 legacy token，§3）；legacy token（OP/PL）的 MOD 归一由 `use-case-crosswalk.yaml` 的 `domain` 字段承载（WI9 交付，不改 id） | 需求作者；在定义表内顺序分配 | `docs/requirements/2026-09-22-erp-user-stories.md` 定义表；关系登记面 = `docs/testing/use-case-crosswalk.yaml`（WI9） | `defined → deprecated → retired`（`retired` 为墓碑终态） | `docs/context/id-ledger.json` | `enforced` | `tools/check-use-case-refs.mjs`（WI9 crosswalk 门禁） · `docs/analysis/2026-09-22-erp-user-story-gap-analysis.md` · 各域 design/plan 引用 |
| WI | `^(?:WI\d+\|WI-[A-Z][A-Z0-9]*)$` | roadmap 文件内序号；无模块段 | roadmap 作者；文件内递增（跨 milestone 不重置） | `docs/roadmaps/*.md` 的工作项行/标题（4 份） | `open → closed（[x]）→ retired`（`retired` 为墓碑终态） | `docs/context/id-ledger.json`（键 `<roadmap-stem>:<label>`） | `enforced` | `plan-status.mjs --roadmap` · `commit-plan.mjs` · `docs/plans/**` frontmatter `work-item:`（report-only） |
| MC | `^MC-\d{2}$` | external（kms 仓登记；本仓只引用） | kms 模型一致性工具/分析流程 | `nop-app-kms` consistency-report（external） | `open → resolved → retired`（由 kms 定义） | external（kms 登记表） | `external` | kms `check-model-consistency` · `docs/audits/` 引用 |
| GAP | `^GAP-[a-z0-9][a-z0-9-]*$` | external（kms `gap-registry.json`；本仓只引用） | kms gap 分析 | `nop-app-kms docs/reports/model-knowledge-ingestion/gap-registry.json`（external） | `open → resolved → retired`（由 kms 定义） | external（kms 登记表） | `external` | kms gap 查询 · `docs/analysis/` 引用 |
| DOC | `^DOC-\d{4}$` | 无模块段（全局） | 文档登记表维护者；`check-doc-registry.mjs --register` 顺序分配 | `docs/context/doc-registry.yaml` | `active → deprecated → superseded → archived`（DAG，见 §4.1 与 `check-doc-registry.mjs` 转移表；`archived` 为条目终态） | 登记表 `tombstones` 区（优先）；`docs/context/id-ledger.json` 为历史 | `enforced` | `check-doc-registry.mjs` · WI17 doc-index · WI18 KMS 导出 · WI16 trace-query |

## 3. Legacy 别名登记（机器可读）

规则：

- **单向**：legacy → canonical/successor；不得反向登记。
- `scope-token` 行让解析器**同时接受** legacy token；`Canonical / successor` 必须指向前缀表 token（小写），或显式写 `crosswalk`（归一化归 WI9，本计划不改 id）。
- `shape` / `carrier` 行只登记历史形态：不改 id、不补零、不重排、不删除。
- id 级别名（账本 `aliases`）另见 §4.3：源不得 active、单向、无环。
- 方向检查逐字比较：`MD → md` 是大小写归一（合法），不算反向别名；只有 `legacy` 与 `canonical` 完全相同时才算自指。

| Family | Kind | Legacy form | Canonical / successor | State |
|---|---|---|---|---|
| UC | scope-token | `MAIN` | `mnt` | resolved |
| UC | scope-token | `MD` | `md` | resolved |
| UC | scope-token | `SYS` | `notify` | resolved |
| UC | shape | `UC-<scope>-<NNN>`（b2b 三位） | 两位 canonical（不补零、不重编号） | resolved（编号不重排；三位 legacy 形态由 `use-case-crosswalk.yaml` 原样登记，id 不改） |
| US | scope-token | `MD` | `md` | resolved |
| US | scope-token | `PO` | `pur` | resolved |
| US | scope-token | `SO` | `sal` | resolved |
| US | scope-token | `IV` | `inv` | resolved |
| US | scope-token | `FN` | `fin` | resolved |
| US | scope-token | `MF` | `mfg` | resolved |
| US | scope-token | `OP` | `crosswalk` | resolved（`use-case-crosswalk.yaml` 逐条 `domain` 字段承载：US-OP-01→ast、US-OP-02→mnt、US-OP-03→prj；id 不改） |
| US | scope-token | `HR` | `hr` | resolved |
| US | scope-token | `CT` | `ct` | resolved |
| US | scope-token | `B2` | `b2b` | resolved |
| US | scope-token | `LG` | `log` | resolved |
| US | scope-token | `PL` | `crosswalk` | resolved（`use-case-crosswalk.yaml` 逐条 `domain: common` 承载，横切平台故事；id 不改） |
| WI | shape | `WI-F<n>` / `WI-T<n>` 等 legacy label | `WI<n>`（账本键 `<roadmap-stem>:<label>` roadmap 全限定承载，见 §5.2；非 UC/US crosswalk） | resolved |
| ISSUE | carrier | `docs/bugs/YYYY-MM-DD-*.md` | `ISSUE-<MOD>-<NNNN>` | absorbed（WI14） |
| ISSUE | carrier | `P<n>-MA<n>-<NNN>` 审计 finding id | `ISSUE-<MOD>-<NNNN>` | absorbed（WI14） |
| ISSUE | carrier | `GAP-<kebab>`（kms） | `ISSUE-<MOD>-<NNNN>` | absorbed（WI14） |
| RUN | carrier | `_tmp/flux-runs/<runId>/`（时间戳目录） | `RUN-…` manifest | absorbed（WI12；实际承载目录为 `docs/testing/e2e-runs/<RUN-ID>/`，登记面 `docs/testing/e2e-runs/registry.yaml`） |

DOC 族无 legacy 别名：文档的前身是路径身份而非旧 ID 形态；路径历史由登记表 `moved-from` 承担（`docs/age-guides/doc-organization.md`）。

## 4. 生命周期、墓碑与别名规则

### 4.1 状态与非终态

- 每族 nonterminal 状态见 §2 `Lifecycle` 列；`retired` 是全族统一的**墓碑终态**（external 族由 kms 定义）。
- `deprecated` 不是墓碑：条目保留、仍可解析、仍可被引用；它只表示"不再推荐使用"。
- 墓碑 = 条目从登记面移除后的**永久记录**。墓碑 id 不得同时 active。
- 终态不复活：`retired` 后重新启用 = 新 id（同 roadmap 的新工作项）。
- DOC 族的条目终态是 `archived`（条目**保留**在登记表，只转状态）；墓碑 `retired` 只用于撤销错误登记（`--retire`），二者不互换。

### 4.2 墓碑必填字段

登记表墓碑区（信封 `tombstones`，记录 schema 见 `docs/architecture/registry-schema.md` §3）**优先**；`docs/context/id-ledger.json` 是历史记录。

`key`、`state`、`reason`、`date`、`owner` 必填；`family` 由载体结构提供（账本按族分区、单族登记表由 kind 声明），显式写出时必须与载体族一致；`successor` 在 `state: superseded` 时必填，`state: retired` 时可省略。

- `state` 枚举仅 `retired | superseded`；`deprecated` 不是墓碑（§4.1），出现在墓碑区即违规。
- `successor` 必须可解析（active / 墓碑 / 经别名可达）且不得自指。
- 同一 id 在登记表墓碑与账本墓碑中同时存在时必须一致（`state` 与 `successor`）；冲突即红。
- 墓碑只由工具写入（§5.2），禁止手写。

### 4.3 别名（id 级与 token 级）

- **id 级别名**（账本 `aliases`）：`from → to`。源不得同时 active；单向；无环；链尾必须可解析（active 或墓碑）。
- **经已登记别名解析的 id 视为 resolvable**（别名是解析路径，不是删除）。
- **token 级别名**（§3）：只做词面归一，不改变已分配 id；解析器同时接受 canonical 与 legacy token。

### 4.4 跨仓全限定

- MC / GAP / ISSUE / RUN 跨仓引用写 `<repo>:<id>`，如 `nop-app-kms:GAP-model-package-retrieval`。
- 本仓不复制外部登记表；外部 id 的分配、生命周期与墓碑归外部仓（C6 只读边界）。
- 引用语法在本地校验；外部 id 的存在性由外部仓背书。

### 4.5 编号、大小写与宽度

- 编号在 scope 内顺序分配，**不复用**已废弃编号；空洞合法。
- MOD/DOMAIN 段 canonical 大写；比较不区分大小写。
- 宽度按族固定：FEAT/ANN `NNN` 三位、TC/ISSUE/DOC `NNNN` 四位、UC `NN` 两位（三位为 legacy）、US `NN` 两位、MC `NN` 两位；WI 数字段不限宽（文件内递增），RUN 为时间戳段。
- legacy 宽度只作别名解析，**不重新补零**。

## 5. 执行与强制

### 5.1 enforcement 三态

| 状态 | 含义 | 当前族 |
|---|---|---|
| `enforced` | 登记表已存在且本工具校验 | FEAT、TC、ANN、UC、US、WI、DOC、RUN（WI12）、ISSUE（WI14，`docs/registries/issues/`） |
| `declared` | 族已登记、登记表由后续 WI 交付；工具只校验已有引用语法，不假装有登记表，也不因"未登记"报红 | （暂无） |
| `external` | 登记表在 kms 仓；本仓只登记引用语法与跨仓全限定形式，不改 kms | MC、GAP |

判定理由：WI1 不得代勾后续 WI 的交付；未登记引用是合法状态但要如实报告（C5）。

### 5.2 账本协议（`docs/context/id-ledger.json`）

| Family | In Ledger | Key |
|---|---|---|
| FEAT | yes | `<id>` |
| TC | yes | `<id>` |
| ISSUE | no（WI14 登记表交付后） | `<id>` |
| RUN | yes（WI12 登记表交付，`--update` 入账本） | `<id>` |
| ANN | yes | `<id>` |
| UC | yes | `<id>` |
| US | yes | `<id>` |
| WI | yes | `<roadmap-stem>:<label>` |
| MC | never（external） | — |
| GAP | never（external） | — |
| DOC | yes | `<id>` |

协议：

- **工具写、非手写**：唯一写路径是 `node tools/check-id-lifecycle.mjs --update`（并集）、`--retire <family:key> --reason … [--successor …]`、`--alias <family:from> <to>`。
- **append-only**：`--update` 只做并集，**永不删除条目**；输出确定性排序、无时间戳。
- **`--check`**：账本中每个 key 必须仍可解析（active / 墓碑 / 经别名可达）；当前每个 active id 必须在账本内（否则提示 `--update`）。
- 删除登记行而不留墓碑/别名 → 红。这是"已分配 id 永不消失"的机械证明。
- 账本结构不变量：schema 版本、族键合法、数组排序去重、墓碑/别名条目字段完整。
- 诚实边界：append-only 是**写路径保证**，不是文件属性；本仓没有稳定 git base，`--check` 不能证明账本文件从未被手改。可机械证明的是"账本中的每个 id 仍可解析"与"每个 active id 仍在账本内"。

### 5.3 退出码与 report-only 边界

| 退出码 | 语义 | 触发 |
|---|---|---|
| 0 | 通过 | 结构全绿；report-only 计数如实打印 |
| 1 | 结构性违规 | 语法 / 重复 / scope 越界 / enforcement 非法 / 墓碑或别名不变量 / 账本不可解析或丢条目 |
| 2 | 用法错或操作性失败 | 未知参数、输入缺失、IO/解析异常 |

- **阻塞（C4 红线）**：族表缺族或 grammar 不可编译；enforced 族 id 语法坏、重复、MOD 不在前缀表；墓碑与 active 重叠；successor 悬空；别名成环；账本 id 不可解析。
- **report-only（不阻塞）**：declared 族的畸形引用与未登记引用计数；`review.status: pending` 人审缺口；`docs/plans/**` frontmatter `work-item:` 的异构形态；外部登记表不可达；legacy carrier 待 crosswalk。
- 报告先列人读摘要，违规逐条写 `文件:行`。

### 5.4 工具接入

```bash
node tools/check-id-lifecycle.mjs              # 检查（exit 0/1/2）
node tools/check-id-lifecycle.mjs --json       # 机器可读摘要
node tools/check-id-lifecycle.mjs --update    # 并集写回账本（红则不写）
node tools/check-id-lifecycle.mjs --self-test  # 14 类故障注入 + 绿色 fixture
npm run check:id-lifecycle
npm run check:id-lifecycle:self-test
```

两个 npm 脚本都接入既有聚合门禁 `npm run check:traceability`（v1，不建 v2）。

## 6. 族证据指针（2026-12-21 实仓复核）

以下计数均可用给出的命令复跑；不引用聊天结论。

> ID 登记表的统一信封（`schema` / `tombstones` / `aliases`、kind 表、确定性排序）见 `docs/architecture/registry-schema.md`；本节只描述各族登记面与计数。

- **FEAT**：20 份登记表 / 135 条（132 `accepted` / 2 `deprecated`：`SAL-USECASE-007`、`SAL-WIZARD-010` / 1 `proposed`：`CRM-CPQ-001`）。样本 `SAL-ORDER-002`。定义点 `docs/requirements/features/*.features.yaml`；引用点 flux spec 头 `feat:`（18 个 spec）；校验器 `tools/check-feature-registry.mjs`、`tools/check-ai-annotations.mjs`；消费方 `tools/gen-test-index.mjs`、`tools/check-feature-coverage.mjs`、`tools/gen-flow-report.mjs`。legacy 形态：无。
- **TC**：`docs/testing/test-cases.yaml` 49 条（FIN 24 / INV 12 / SAL 9 全部 `active`、`type: e2e`、`automation: automated`；PUR 4 条 `active`、`type: e2e`、`automation: manual`，rationale 说明无自动化 spec），信封 `tombstones`/`aliases` 均为空。`docs/testing/test-index.json` 投影：`fluxSpecs` 45 条、`unitTests` 0 条；Java `_TC_` 类名 0 个、`@TestCase` 注解 0 个。样本 `TC-FIN-0002`。定义点 = 登记表 `testCases`；写入口 `tools/alloc-test-case.mjs`；校验器 `tools/check-test-registry.mjs`、`tools/check-test-metadata.mjs`（注解三态与豁免）；投影生成器 `tools/gen-test-index.mjs`；消费方 `tools/check-feature-coverage.mjs`、`tools/check-id-lifecycle.mjs`（登记表装载并入可解析面）。legacy 形态：无（`aliases` 区为空）。
- **ANN**：4 份注解文件 / 5 条（`ANN-CT-001`、`ANN-FIN-001`、`ANN-INV-001`、`ANN-SAL-001`、`ANN-SAL-002`），全部 `review.status: pending`。定义点 `docs/annotations/*.annotations.yaml`；校验器 `tools/check-ai-annotations.mjs`；无生命周期状态（本规范补齐）。
- **UC**：19 份 `docs/design/*/use-cases.md` / 199 个 `## UC-…` 定义（无重复）：191 个两位编号 + 8 个三位编号（全为 `UC-B2B-00N`）。scope token 19 个：17 个直接命中前缀表，`MAIN` / `SYS` 为 legacy，`MD` 为大小写别名。样本 `UC-PUR-01`、`UC-MAIN-01`、`UC-B2B-001`。引用面：`docs/` 内跨文档重复引用远多于定义行（`grep -rhoE 'UC-[A-Z0-9]+-[0-9]+' docs --include=*.md | wc -l`），`action-auth.xml` 的 `app:useCases`；工具 `tools/use-case-map.cjs`。
- **US**：定义表 53 行；全文 54 处 id（`US-PL-06` 另在正文第 150 行出现）。12 个域缩写：`MD PO SO IV FN MF OP HR CT B2 LG PL`。样本 `US-PL-01`。同一 id 在 design/analysis/plan 中反复引用，故唯一性只对定义行判定。
- **WI**：4 份 roadmap / 48 个工作项定义（40 个 checkbox 行 + 8 个 `### WI-…` 标题）。label 形态：canonical `WI<n>` 与 legacy `WI-F<n>` / `WI-T<n>`。`WI1` 在 2 份 roadmap（knowledge-evidence、onboarding）出现 **17 次于 16 行**，故裸 id 不唯一，账本键必须 roadmap 全限定。`docs/plans/**` frontmatter `work-item:` 形态异构（`M1-WI-F1`、`M2.9`、`MI.8`、`RN-E-stack-1`…），report-only，归一归 WI9/WI16。
- **MC**：引用 token `MC-01` / `MC-02` / `MC-05`（登记表在 kms；计数随文档增长，以工具 `--json` 的 `references` 为准）。
- **GAP**：引用 token `GAP-model-package-retrieval`、`GAP-model-package-retrieval-orm`、`GAP-dangling-dict-refs`、`GAP-retrieval`（登记表在 kms `gap-registry.json`）。
- **ISSUE**：WI14 交付 `docs/registries/issues/`（10 份 `<mod>.issues.yaml` / 32 条种子 known-fail 缺陷，全部 `open`；`enforced`）。契约 `docs/registries/issues/README.md`；legacy bug note（50 份）经 `legacyAliases`/`legacy-map.yaml` 吸收（50/50）；审计 finding id 按映射规则处理；kms `GAP-*` 以 `kms:` 跨仓全限定形式在 README §3 记录。校验器 `tools/check-issues.mjs`。
- **RUN**：无 `RUN-*` 编号。`_tmp/flux-runs/` 下 222 个运行目录 + 日志，runId 形态如 `2026-12-16T10-50-14-017Z-child-table-write`（无规范、无登记；归 WI12）。
- **DOC**：`docs/context/doc-registry.yaml`（WI3 交付；368 条 `DOC-0001`…`DOC-0368`，计数以 `node tools/check-doc-registry.mjs --json` 为准）。样本 `DOC-0001`（`AGENTS.md`）。定义点 = 登记表 `documents`；校验器 `tools/check-doc-registry.mjs`；规范性文档的覆盖判据见 `docs/age-guides/doc-organization.md`。

## 7. 变更控制

- 改 §2 族表、§3 别名表或 §5.2 账本键表 = **规范变更**：同一变更内必须让 `node tools/check-id-lifecycle.mjs` 与 `--self-test` 都绿。
- 新增 ID 族：先改本文件，再改工具内 `EXPECTED_FAMILIES`（一次变更，不得只改一边）。
- 族表之外的新 id 面：先登记（族 + grammar + 登记表 + 墓碑面）再使用，不得以自由文本承载唯一事实。
