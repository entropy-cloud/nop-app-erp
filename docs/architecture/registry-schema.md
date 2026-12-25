# ID 登记表信封 v1（registry-schema）

> Last Reviewed: 2026-12-21
> 权威：本文件是 ID 登记表**信封**（envelope）的唯一规范面：保留键、schema id 语法、墓碑/别名记录 schema、确定性排序与序列化、kind 表、采纳规则、与只读消费方的兼容边界。
> 相关：`docs/context/id-namespaces.md`（ID 族/语法/生命周期/墓碑/别名的唯一规范面）· `docs/requirements/features/README.md`（FEAT 登记表 schema）· `docs/architecture/ai-annotation-protocol.md`（ANN 登记面）· `docs/context/feature-module-prefixes.md`（MOD token）
> 来源：`docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M1 WI2；计划 `docs/plans/knowledge-evidence-traceability/2026-12-21-1716-1-wi2-registry-envelope-shared-lib.md`
> 工具：`tools/lib/registry.mjs`（共享库：解析 / 校验 / 排序 / 序列化 / 墓碑与别名不变量 / 故障注入自检）

## 1. 范围与不变量

信封只适用于 **ID 承载的登记表**（kind 表 §6 中 `adopted` / `planned` 行）。它给登记表一个统一的顶层契约，使每个 ID 登记表都能回答同一组问题：schema 版本是什么、条目如何确定性排序、退出的 ID 在哪里留墓碑、legacy ID 如何解析到 canonical ID。

不变量（全 kind 适用）：

- **身份永久**：已分配 ID 只增不改；不重命名、不重编号、不重排、不删除（`docs/context/id-namespaces.md` §1）。
- **payload 不动**：信封是**加性顶层键**；payload 键名、位置与条目字段值不因套信封而改变。
- **归一化不改值**：`--normalize` 只插入保留键、按块重排条目顺序；任何字段值变化都是违规。
- **单一写入者**：登记表由所属 WI 的分配器/工具写入；信封键由 `tools/lib/registry.mjs --normalize` 写入。
- **排除面不套信封**：生成投影、治理账本、非 ID 登记面保持自己的 schema（§6 逐行裁决）。

## 2. 保留键与 schema id

信封 = 三个**保留顶层键**，每份采纳的登记表都必须显式写全（空列表合法）：

| 保留键 | 类型 | 语义 |
|---|---|---|
| `schema` | string | 登记表 kind 的 schema id，如 `feature-registry/v1` |
| `tombstones` | list | 墓碑记录（§3）；无墓碑时写 `[]` |
| `aliases` | list | 别名记录（§4）；无别名时写 `[]` |

schema id 语法（唯一实现 `SCHEMA_RE` 在 `tools/lib/registry.mjs`）：

```text
^[a-z][a-z0-9-]*/v[1-9]\d*$
```

- 版本段从 `v1` 起，不允许 `v0` / `v01` / 前导零。
- 一个 kind 只有一个当前 schema id（§6）；升级 = 新版本 id + 迁移说明，不得原地改语义。
- **payload 键不得改名为 `payload` 或包进新对象**：`module` / `features` / `annotations` 保持原名原位。

canonical 顶层键序：`schema` → payload 键（保持既有顺序：`module`, `features` / `annotations`）→ `tombstones` → `aliases`。

## 3. 墓碑记录 schema

墓碑 = ID 从登记面移除后的**永久记录**（`docs/context/id-namespaces.md` §4.1-4.2）。字段（canonical 顺序）：

| 字段 | 必填 | 规则 |
|---|---|---|
| `family` | 载体可提供时省略 | ID 族（FEAT/TC/ISSUE/RUN/ANN/UC/US/WI/MC/GAP/DOC）；单族登记表由 kind 声明、账本按族分区；显式写出时必须与载体族一致 |
| `key` | 是 | 被墓碑化的 ID，非空字符串 |
| `state` | 是 | `retired \| superseded`，**仅此两值** |
| `reason` | 是 | 非空字符串 |
| `successor` | `superseded` 必填 | 后继 ID；必须可解析（active / 墓碑 / 经别名可达）且不得自指；`retired` 时可为 `null` |
| `date` | 是 | `YYYY-MM-DD` 字符串 |
| `owner` | 是 | 非空字符串 |

- **`deprecated` 不是墓碑**：`state: deprecated` 是非法墓碑。废弃条目保留原行并仍可解析（`docs/requirements/features/README.md` §append-only）；只有从登记面移除的条目才进 `tombstones`。二者不互换。
- 墓碑 id 不得同时 active；同一 id 在登记表墓碑与账本墓碑同时存在时 `state` 与 `successor` 必须一致。
- 墓碑只由工具写入，禁止手写（`docs/context/id-namespaces.md` §4.2）。

## 4. 别名记录 schema

别名 = legacy ID → canonical/successor ID 的**单向**解析路径。字段（canonical 顺序）：

| 字段 | 必填 | 规则 |
|---|---|---|
| `family` | 载体可提供时省略 | 同墓碑；账本按族分区 |
| `from` | 是 | legacy ID，非空字符串；不得同时 active |
| `to` | 是 | canonical/successor ID；必须可解析；不得自指 |
| `note` | 否 | 非空字符串说明 |

- 单向：不得登记反向别名；链尾必须可解析；**禁止成环**。
- 别名是解析路径，不是删除：经已登记别名可达的 id 视为 resolvable。
- token 级别名（`docs/context/id-namespaces.md` §3）是词面归一，不写进登记表别名区；id 级别名才进 `aliases`。

## 5. 排序、序列化与严格模式

- **条目排序**：kind 的 entry sort key（§6）按 **code-unit 升序**（JS `<` 比较，不用 `localeCompare`）。墓碑按 `key`，别名按 `from`。
- **YAML 迁移不重排全文**：既有登记表用保注释的文本块排序（`sortYamlBlocks`）——条目以 `  - id:` 起始，块内内容随块移动；文件头注释与 `features: []  # …` 行内注释原样保留。**不得**用 js-yaml 全量 re-dump 既有文件（会丢注释）。
- **新生成/新建登记表**由 `serializeRegistry` 输出：JSON 为 2 空格缩进 + 末尾换行；YAML 用 vendored `tools/vendor/js-yaml.mjs` 的 `dump`，选项 `{lineWidth: -1, noRefs: true}`。
- **严格模式边界**：`--check` 默认兼容态——缺 `schema` 三键或条目未排序只**警告**（打印迁移提示，exit 0）；`--strict` 下它们是**结构违规**（exit 1）。未知顶层键、重复 id、坏记录 schema、墓碑/别名不变量违规在两种模式下都是违规。
- WI2 Phase 4 起三个登记表校验器以严格模式运行（`docs/plans/knowledge-evidence-traceability/2026-12-21-1716-1-wi2-registry-envelope-shared-lib.md`）。

## 6. Kind 表

> `Status`：`adopted` = 已套信封；`planned` = 后续 WI 交付；`excluded` = 明确不套信封（理由必填）；`external` = 登记表在外部仓。

| Registry | Kind | Payload keys | Entry sort key | Tombstone carrier | Format | Status |
|---|---|---|---|---|---|---|
| `docs/requirements/features/<mod>.features.yaml`（19 表） | `feature-registry/v1` | `module`, `features` | `id` | 登记表 `tombstones`；账本为历史记录 | YAML | adopted |
| `docs/requirements/features/_adjudication.yaml` | `feature-adjudication/v1` | `modules` | `candidate` | — | YAML | excluded：决策记录非 ID 登记表；schema 归 `docs/requirements/features/README.md` §5 |
| `docs/annotations/<mod>.annotations.yaml`（4 表） | `annotation-registry/v1` | `annotations` | `id` | 登记表 `tombstones`；账本为历史记录 | YAML | adopted |
| `docs/context/doc-registry.yaml` | `doc-registry/v1` | `documents` | `id` | 登记表 `tombstones`；账本为历史记录 | YAML | adopted |
| TC 登记表（WI6，`docs/testing/test-cases.yaml`） | `test-case-registry/v1` | `testCases` | `id` | 登记表 `tombstones` | YAML | adopted |
| `docs/testing/test-exemptions.yaml`（WI7） | `test-exemption-registry/v1` | `exemptions` | `pattern` | — | YAML | excluded：非 ID 登记表（以文件路径/glob 为键，不引入 `EXEMPT-*` ID 族；schema 归 `docs/architecture/test-metadata.md` §5） |
| UC/US crosswalk（WI9，`docs/testing/use-case-crosswalk.yaml`） | `use-case-crosswalk/v1` | `useCases`, `userStories` | `id` | 登记表 `tombstones` | YAML | adopted |
| ISSUE 登记表（WI14，`docs/registries/issues/<mod>.issues.yaml`） | `issue-registry/v1` | `issues` | `id` | 登记表 `tombstones` | YAML | adopted |
| RUN 登记表（WI12，`docs/testing/e2e-runs/registry.yaml`） | `run-registry/v1` | `runs` | `id` | 登记表 `tombstones`（retire 走条目 `status: retired`，目录删除前置） | YAML | adopted |
| `docs/testing/test-index.json` | — | — | — | — | JSON | excluded：生成投影（自有 `_generated` 头，C2 禁止双写） |
| `docs/context/id-ledger.json` | `id-ledger/v1` | `families` | 每族 `issued` | 每族 `tombstones` / `aliases` | JSON | excluded：治理账本；只参与共享库的**记录级** schema，不套顶层 payload 信封 |
| `docs/references/xdef-annotations.yaml` | — | `registered`, `unregistered` | `domain` | — | YAML | excluded：登记 xdef 域而非 ID；schema 归 `ai-annotation-protocol.md` §6 |
| `docs/design/*/use-cases.md`、`docs/requirements/2026-09-22-erp-user-stories.md` | — | — | — | 账本 | Markdown | excluded：UC/US 散文定义表；ID 登记表以 WI9 crosswalk yaml 为准 |
| `docs/roadmaps/*.md` | — | — | — | 账本 | Markdown | excluded：工作项状态面，生命周期 = checkbox |
| `docs/bugs/*.md` | — | — | — | — | Markdown | excluded：legacy ISSUE 载体，由 WI14 吸收 |
| kms MC/GAP 登记表（`nop-app-kms`） | external | — | — | kms 登记表 | external | external：登记表在 kms；本仓只校验引用语法与跨仓全限定形式 |

planned 行的 payload 键与路径是 WI2 的预先登记，最终由所属 WI 定稿；任何偏离必须在对应计划中说明理由。

## 7. 采纳规则

1. **新 ID 登记表必须带三键**：`schema: <kind>/v1`、`tombstones: []`、`aliases: []`（无墓碑/别名也显式写空列表，不省略）。
2. **既有登记表在 WI2 内迁移**：23 份（19 features + 4 annotations）由 `--normalize` 一次性写入三键并按 id 排序；迁移前后用脚本证明语义相等（解析后 `assert.deepStrictEqual`，信封键除外；注释行多重集不变）。
3. **`--normalize` 是通用规范化入口**：`appendTombstone` / `appendAlias` 只是内存插入 API，其结果必须由 `--normalize` 持久化。登记表 owner 工具（如 `test-cases.yaml` 的 `alloc-test-case.mjs`、`doc-registry.yaml` 的 `check-doc-registry.mjs` 写命令）经共享库 `parseRegistry` → `sortRegistry` → `serializeRegistry` 写回是合法写路径；它们不得手写 YAML 或绕过共享库的校验。
4. **`--check` 拒绝**：未知顶层键、重复顶层键、重复条目 id、坏记录 schema、墓碑/别名不变量违规；严格模式下再加未排序与缺三键。
5. **禁止在归一化中改值**：不重命名、不重编号、不重排 ID、不删除条目、不改任何字段值。
6. **排除面保持原 schema**：kind 表 `excluded` / `external` 行不得套信封；它们需要 ID 生命周期时走自己的 owner doc。

## 8. 兼容边界（kms 只读消费方）

`nop-app-kms` 是只读消费方（C6），本仓不得改它。其 `nop-app-kms/tools/ingest-annotations.mjs` 的形状约束：

- **features**（`loadFeatureIds`，:58-91）：顶层必须是 mapping；`module` 必须是字符串；`features` 必须是列表；每个条目是 mapping；条目除 `id` 外的未知字段必须是字符串（或字段名为 `acceptance`）；`id` 是非空字符串。**不拒绝额外顶层键**。
- **annotations**（`parseAnnotationFile`，:210-219）：只读 `doc.annotations` 列表（或顶层列表本身）。

因此：

- 信封键必须是**加性顶层键**（`schema` / `tombstones` / `aliases`），不得把 payload 包进 `payload:` 或改名。
- features 条目字段保持标量字符串（`acceptance` 可为受限块）；新增结构化字段前必须先与 kms 摄取规则对齐。
- annotations 文件必须保持 `annotations:` 列表形状。

## 9. 退出码与 report-only 边界

| 退出码 | 语义 | 触发 |
|---|---|---|
| 0 | 通过 | 结构全绿；兼容态迁移警告如实打印 |
| 1 | 结构性违规 | 未知/重复顶层键、缺 payload 键、重复 id、坏记录 schema、墓碑/别名不变量违规、登记表内容不可解析（YAML/JSON 语法坏）、严格模式下的缺三键或未排序 |
| 2 | 用法错或操作性失败 | 未知参数、kind 不存在、文件不可读 |

- **report-only（不阻塞）**：兼容态的迁移提示（缺三键、未排序）；人审缺口、覆盖缺口等语义报告归各校验器，不归信封。
- 违规逐条写 `文件: 消息`；`--self-test` 输出每类故障的抓出结果。
