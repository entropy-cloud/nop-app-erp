---
status: active
mission: knowledge-evidence-traceability
work-item: M2-WI2
verify: [registry-self-test, feature-registry, ai-annotations, traceability, plan-status]
---

# 2026-12-21-1716-1 WI2 统一登记表信封与共享校验库

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M1 WI2（全部登记表采用同一信封：schema 版本、确定性排序、墓碑区、legacy alias；校验器共享一个库并带故障注入自检）
> Related: `docs/context/id-namespaces.md`（WI1 交付：ID 族/生命周期/墓碑/别名的唯一规范面，commit `ae7ad7b65`）· `docs/requirements/features/README.md`（FEAT 登记表 schema）· `docs/architecture/ai-annotation-protocol.md`（ANN 登记面）· `docs/age-guides/plan-authoring-and-execution.md`

## Current Baseline

以 2026-12-21 实仓为准（WI1 已交付，HEAD 含 `ae7ad7b65`）：

- **现有登记表（ID 承载）**：19 份 `docs/requirements/features/<mod>.features.yaml`（`{module, features:[{id,title,status,owner-doc,acceptance,...}]}`，27 条）与 4 份 `docs/annotations/<mod>.annotations.yaml`（`{annotations:[{id,kind,anchors,content,source,provenance,review}]}`，5 条）。其余 ID 承载面（完整裁决见 Decision 2）：`docs/testing/test-index.json`（生成投影，`_generated` 头）、`docs/context/id-ledger.json`（治理账本，`schema: id-ledger/v1` + 每族 `issued/tombstones/aliases`，377 条）、`docs/requirements/2026-09-22-erp-user-stories.md`（US 散文定义表，53 行）、`docs/design/*/use-cases.md`（UC 散文定义表）、`docs/roadmaps/*.md`（WI 状态面）、`docs/bugs/*.md`（legacy ISSUE 载体），以及 kms 仓的 MC/GAP 外部登记表。
- **校验器各自为政**：`tools/check-feature-registry.mjs`（279 行，自带 YAML 子集解析器 + 顶层键白名单仅 `module/features`，未知顶层键即 exit 1）；`tools/check-ai-annotations.mjs`（527 行，自带 `parseYamlSubset`）；`tools/check-id-lifecycle.mjs`（1071 行，用 vendored js-yaml）。三者重复实现 YAML 读取、id 唯一性、状态枚举等结构检查；**`tools/lib/` 目录尚不存在**。
- **排序不确定**：19 份 features 登记表中 15 份是 `features: []` 空表；4 份非空——`crm.features.yaml` 1 条（按 id 有序），`fin` 8 / `inv` 8 / `sal` 10 条按人工编排顺序。annotations 5 条未声明排序。`test-index.json` 已按文件路径有序，`id-ledger.json` 已按族+id 有序。
- **无墓碑区/别名区**：features 只有 `status: deprecated`（`deprecated ≠ 墓碑`，见 `id-namespaces.md` §4.1）；annotations 无生命周期字段；两族都没有 registry 内的墓碑/别名区。`id-ledger.json` 的 `aliases` 各区当前为空数组（0 条），legacy token/shape 映射目前只以文字记录在 `id-namespaces.md` §3。
- **跨仓消费方（只读，不可改）**：kms `tools/ingest-annotations.mjs` 用 js-yaml 读 features（`loadFeatureIds`，只检查 `module` 是字符串、`features` 是列表、条目未知字段必须是字符串或名为 `acceptance` 的字段；**不拒绝额外顶层键**，:58-91）与 annotations（只读 `doc.annotations`，:210-219）。故信封必须是**加性顶层键**，不能把 payload 包进新对象。
- **门禁基线**：`npm run check:traceability` 当前 exit 0（含 WI1 新增的 `check:id-lifecycle` 与 `:self-test`）。

## Goals

- 新增 `docs/architecture/registry-schema.md`：登记表信封 v1 的唯一规范面——保留键、schema id 语法、墓碑记录、别名记录、确定性排序与序列化、kind 表（含未来 WI3/WI6/WI9/WI14 登记表）、采纳规则、与 kms 只读消费方的兼容边界。
- 新增 `tools/lib/registry.mjs`：共享库，承载信封解析/校验/排序/序列化/墓碑与别名不变量/故障注入自检；三个校验器改为消费它，不再各写一份。
- 全部 23 份 ID 登记表（19 features + 4 annotations）采纳信封：写入 `schema`、`tombstones: []`、`aliases: []`，条目按 id 确定性排序。
- 既有门禁全部保持绿；kms 侧解析形状不被破坏（加性键 + payload 原样）。

### Decision 1 — 加性信封，不包裹 payload

信封是若干**保留顶层键**（`schema` / `tombstones` / `aliases`），payload 键（`module`+`features`、`annotations`）保持原名原位。理由：kms 是只读消费方且不可改（C6），其 features 解析只认 `doc.module`/`doc.features`（条目字段须为字符串或 `acceptance`，:58-91），annotations 只认 `doc.annotations`（:210-219）；包裹成 `{schema, payload:{...}}` 会立刻打断跨仓摄取。备选"包裹对象"被否；备选"改写 kms 解析器"被否（跨仓、且本 roadmap 不代做 kms 工作）。

### Decision 2 — 信封适用于 ID 登记表，不适用于生成投影与治理账本

采纳面 = ID 承载的**登记表**：19 份 features、4 份 annotations，以及未来 WI3 文档登记表、WI6 TC 登记表、WI9 UC/US crosswalk、WI14 ISSUE 登记表（kind 表预先登记）。排除面逐行裁决并写入 kind 表：`docs/testing/test-index.json`（生成投影，自有 `_generated` 头，C2 禁止双写）；`docs/context/id-ledger.json`（治理账本：已有 `schema: id-ledger/v1` 与每族墓碑/别名，用共享库的**记录级** schema 校验，但不套顶层 payload 信封）；`docs/references/xdef-annotations.yaml`（登记的是 xdef 域而非 ID，schema 归 `ai-annotation-protocol.md` §6）；`docs/design/*/use-cases.md` 与 `docs/requirements/2026-09-22-erp-user-stories.md`（UC/US 散文定义表；ID 登记表以 WI9 crosswalk yaml 为准）；`docs/roadmaps/*.md`（工作项状态面，生命周期=checkbox）；`docs/bugs/*.md`（legacy ISSUE 载体，WI14 吸收）；kms 仓的 MC/GAP 登记表（external：本仓只校验引用语法与全限定形式，C6 只读）。理由：信封的目标是 ID 生命周期，强塞给投影会制造第二个 schema 头。备选"全部文件一律套信封"被否（违反 C2 与单一事实写入者）。

### Decision 3 — `schema`/`tombstones`/`aliases` 三键恒在（空列表合法）

每份采纳的登记表都显式写三键：`schema: <kind>/v1`、`tombstones: []`、`aliases: []`。理由：统一契约无"可选键"歧义，校验器无需区分 absent 与 empty，未来补墓碑不产生 schema 漂移；kms 忽略额外顶层键（已举证）。备选"仅按需出现"被否：会产生两种合法形状，且 `tombstones` 缺省时无法区分"没有"与"没实现"。

### Decision 4 — 确定性排序是契约；迁移采用保注释的文本块排序

- 条目按 id 的 code-unit 升序；墓碑按 key；别名按 `from`。**严格模式**下未排序 = 结构违规（exit 1）。
- 迁移不做 js-yaml 全量重排：YAML 登记表按"顶层列表条目块"做文本排序（条目以 `  - id:` 起始，块内内容随块移动；前导注释头与 `features: []  # …` 内联注释原样保留），只插入信封三键。理由：登记表带注释（含 `features: []  # 待 WI-F4 排期盘点`），js-yaml round-trip 会丢注释（已实测）。
- 等价性证明必须脚本化且逐字段：对每份文件，`git show HEAD:<path>` 与工作区文件分别解析后 `assert.deepStrictEqual`（比较**全部字段值**，信封三键除外），并断言注释行多重集不变。
- 新生成/新建登记表由 `serializeRegistry` 输出：JSON 2 空格 + 末尾换行；YAML 用 vendored js-yaml `{lineWidth:-1, noRefs:true}`。
- canonical 键序：顶层 `schema` → payload 键（保持原序：`module`, `features` / `annotations`）→ `tombstones` → `aliases`；墓碑记录 `family`, `key`, `state`, `reason`, `successor`, `date`, `owner`；别名记录 `family`, `from`, `to`, `note`。
- 严格化时点：Phase 3 为兼容态（无 schema/未排序只警告），Phase 4 迁移完成后切严格。理由：现存 3 份未排序文件必须在同一交付内先迁移再收紧，否则中间态门禁红。

### Decision 5 — 共享库拥有结构，校验器拥有语义

`tools/lib/registry.mjs` 拥有：文件读取与 YAML/JSON 解析、信封键与 schema id、payload 键存在性、墓碑/别名记录 schema、记录级不变量（active∩tombstone=∅、别名无环单向、来源不得 active、successor 经回调可解析）、登记表内 id 唯一、确定性排序/序列化。各校验器保留：族语法（来自 `id-namespaces.md`）、status 枚举、owner-doc 存在性、锚点解析、跨登记表/账本核对。理由：避免 WI1 的校验器在 WI2 后仍保留平行信封逻辑（否则"共享一个库"名不副实）。备选"库只做 YAML 解析"被否：那只是解析器，不是信封。

### Decision 6 — legacy 形态保留原记录，registry 别名区只交付承载能力

信封提供 `aliases` 区并把记录 schema 定死；但 WI2 只写空区，不迁移任何 legacy 映射。当前 legacy token/shape 映射以文字记录在 `id-namespaces.md` §3（如 `UC-MAIN`→`mnt`、b2b 三位、`WI-F1`、US 缩写），`id-ledger.json` 的 `aliases` 为空；逐条迁移需要身份裁决，属 WI9 crosswalk。理由：WI2 交付承载面，WI9 交付归一。

## Non-Goals

- 不新增文档登记表 / TC 登记表 / ISSUE 登记表（WI3 / WI6 / WI14），不建 crosswalk（WI9）。
- 不改 `id-ledger.json` 的族结构，不迁移任何 legacy id 或别名，不重命名任何 id。
- 不改 kms 仓文件，不改 `model/*.orm.xml`、`*.api.xml`、生成物（`test-index.json` 保持现有格式）。
- 不改与信封无关的校验器（`check-feat-annotations` / `check-feature-coverage` / `gen-flow-report` 等继续只消费 id 文本）。
- 不做文档登记表与文档规范化（WI3/WI17），不接 E2E 证据（WI10+）。

## Task Route

- Type: `implementation-only change`（共享工具库 + 登记表格式迁移 + 校验器重构 + 规范文档；不改运行时行为、契约、模型）
- Owner Docs: `docs/requirements/features/README.md`（FEAT schema）· `docs/architecture/ai-annotation-protocol.md`（ANN 登记面）· `docs/context/id-namespaces.md`（ID 族/墓碑/别名权威）· `docs/context/feature-module-prefixes.md`（MOD token）
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）中没有登记表/工具库/文档规范类方法；`grillme` 的输入是已细化的 WI2 行，无需再澄清。实现阶段 `Skill: none`；提交交付阶段加载 `git`（`Skill: git`）。

## Infrastructure And Config Prereqs

- 仅 Node.js + 已 vendored `tools/vendor/js-yaml.mjs`；零新依赖、无服务/端口/数据库。
- 回滚：`git checkout -- <23 份登记表 + 3 个校验器 + package.json + 4 处交叉链接文档 + 当日日志>` 并删除 `tools/lib/registry.mjs`、`docs/architecture/registry-schema.md`（登记表迁移与校验器重构必须同一交付内原子完成，任何半态都保持旧门禁可运行）。

## Phase 1 — 信封规范

Targets: `docs/architecture/registry-schema.md`, `docs/requirements/features/README.md`, `docs/architecture/ai-annotation-protocol.md`, `docs/context/id-namespaces.md`, `docs/index.md`
Skill: none

- [x] Add: 写 `docs/architecture/registry-schema.md`：范围与不变量；保留键（`schema`/`tombstones`/`aliases`）与 schema id 语法 `^[a-z][a-z0-9-]*/v[1-9]\d*$`；墓碑记录 schema 与 `id-namespaces.md` §4.2 一致（`family`/`key`/`state∈{retired,superseded}`（`deprecated` 不是墓碑，禁止）/`reason`/`successor`（superseded 必填）/`date`/`owner`；`family` 可由载体结构提供——账本按族分区、单族登记表由 kind 声明）；别名记录 schema（`family` 同上/`from`/`to`/可选 `note`）；排序与序列化规则（含严格模式边界）；不变量清单；退出码语义（0/1/2）与 report-only 边界。
- [x] Add: kind 表（Registry / Kind / Payload keys / Entry sort key / Tombstone carrier / Format / Status）：features→`feature-registry/v1`、annotations→`annotation-registry/v1`、doc-registry（WI3）→`doc-registry/v1`、test-cases（WI6）→`test-case-registry/v1`、use-case-crosswalk（WI9）→`use-case-crosswalk/v1`、issues（WI14）→`issue-registry/v1`；并逐行裁决 excluded/external：`test-index.json`（生成投影）、`id-ledger.json`（治理账本，只参与记录级 schema）、`xdef-annotations.yaml`（登记域非 ID，schema 归协议 §6）、`docs/design/*/use-cases.md` 与 `docs/requirements/2026-09-22-erp-user-stories.md`（UC/US 散文定义表，WI9 crosswalk 才是 ID 登记表）、`docs/roadmaps/*.md`（工作项状态面，生命周期=checkbox）、`docs/bugs/*.md`（legacy ISSUE 载体，WI14 吸收）、kms MC/GAP 登记表（external，本仓只校验引用语法）。
- [x] Add: 采纳规则（新登记表必须带三键；既有登记表在 WI2 内迁移；`--normalize` 是唯一文件写入口（`appendTombstone`/`appendAlias` 是内存插入 API，其结果由 `--normalize` 持久化）；`--check` 拒绝未排序/未知键/重复键）。
- [x] Add: 兼容边界章节：kms `ingest-annotations.mjs` 的只读形状（引用其行号）、payload 键不得改名、不得包裹。
- [x] Fix: owner doc 一致性修订（不是只加链接）：`docs/requirements/features/README.md` 的"顶层仅允许两个键"/"禁止额外顶层键"改为"信封三键 + payload 键"并指向新指南，同时把 :23 的 append-only 规则写清（`status: deprecated` 保留原行且仍可解析；只有从登记面移除的条目才进 `tombstones` 区，二者不互换）；`docs/context/id-namespaces.md` 的族表 Tombstone 列与 §4.2 更新为"登记表墓碑区优先、账本为历史记录"（含 ANN/FEAT 及未来族）。
- [x] Add: 交叉链接——features README、`ai-annotation-protocol.md` §2.1、`id-namespaces.md` §6、`docs/index.md` 路由表各指向新指南。
- [x] Proof: 指南自检（kind 表的 kind 全部唯一、schema id 全部匹配语法、payload 键与现存文件顶层键一致、每个 excluded/external 条目有理由）；交叉链接目标文件存在。
- [x] Proof: 改动 `id-namespaces.md` §2 族表后，按其 :196 的 change-control 要求跑 `npm run check:id-lifecycle` 与 `npm run check:id-lifecycle:self-test`，两者 exit 0。

Exit Criteria:

- [x] `docs/architecture/registry-schema.md` 存在且覆盖 Goals 全部要素；kind 表含 4 个未来登记表条目，且每个现存登记面（含 US 定义表、外部 MC/GAP）都有 excluded/external 行与理由。
- [x] `docs/context/id-namespaces.md` 修订后 `check:id-lifecycle` 与其 `--self-test` 仍 exit 0。
- [x] 三处 owner doc + index 交叉链接完成。
- [x] 未触碰任何登记表与工具代码。
- [x] `docs/logs/` 更新——纯规范起草，无用户裁决或反复；由最终收口条目统一覆盖（本阶段 No log entry required；收口条目见 `docs/logs/2026/12-21.md` 顶部 WI2 条目）。

## Phase 2 — 共享库与故障注入自检

Targets: `tools/lib/registry.mjs`, `package.json`
Skill: none

- [x] Add: `tools/lib/registry.mjs`（ESM，零新依赖，YAML 用 `tools/vendor/js-yaml.mjs`）导出：`KINDS`（kind 表数据）、`SCHEMA_RE`、`RegistryError`、`parseRegistry(text,{kind,file,format})`、`validateRegistry(reg,{kind,file,strict,resolve,violations})`、`validateTombstones` / `validateAliases` / `validateLinks`、`sortRegistry`、`serializeRegistry`、`sortYamlBlocks`（保注释文本排序）、`appendTombstone` / `appendAlias`（记录插入 API，`--normalize` 持久化）、`selfTest`。
- [x] Add: CLI：`node tools/lib/registry.mjs --self-test`；`--normalize <kind> <file...>`（保注释、按块排序、插入信封三键、原子写）；`--check <kind> <file...> [--strict]`（只读校验；默认兼容态）。退出码 0/1/2。
- [x] Add: `--self-test` 故障注入 ≥12 类：缺 schema、schema 语法坏、未知 kind、未知顶层键、payload 键缺失、条目重复 id、未排序（严格模式）、墓碑与 active 重叠、墓碑缺 reason、墓碑 state 非法（含 `deprecated`）、superseded 缺 successor、successor 不可解析、别名悬空、别名成环、别名源 active、坏 YAML；并含绿色 fixture 零误报断言。
- [x] Add: `package.json` 增 `check:registry-lib:self-test`（不加入聚合，Phase 4 决定聚合接线）。
- [x] Proof: `node tools/lib/registry.mjs --self-test` 全类通过；对 23 份现存登记表的**只读**解析（不写）全部成功，证明解析器兼容现存形状。

Exit Criteria:

- [x] 库自检 exit 0；每类故障注入都被精确抓出，绿色 fixture 零误报。
- [x] 库不写任何文件（除 `--normalize` 显式调用）。
- [x] 无第二份信封正则/键表：kind 与 schema 语法只在库中出现一次。

## Phase 3 — 校验器改为消费共享库（兼容态）

Targets: `tools/check-feature-registry.mjs`, `tools/check-ai-annotations.mjs`, `tools/check-id-lifecycle.mjs`
Skill: none

- [x] Add: `check-feature-registry.mjs` 删除自带 YAML 子集解析与顶层键白名单，改用 `parseRegistry/validateRegistry`（kind `feature-registry`, `strict:false`）；保留特性语义检查（id 语法、MOD ∈ 前缀表、owner-doc 存在、status 枚举、重复 id）。兼容态：无 `schema` 或未排序的旧文件仍可读，打印迁移提示（不 exit 1）；严格模式在 Phase 4 开启。
- [x] Add: `check-ai-annotations.mjs` 的注记登记表读取改用共享库（kind `annotation-registry`）；`parseYamlSubset` 仅保留给非登记表输入（`docs/references/xdef-annotations.yaml`），并在文件头注明该边界。
- [x] Add: `check-id-lifecycle.mjs` 的登记表解析/排序/重复检查/墓碑与别名记录校验改为调用共享库；保留族语法、跨族引用、账本 append-only 与 report-only 逻辑。账本的每族墓碑/别名用共享库的记录级 schema 校验。
- [x] Proof: 三个校验器与既有门禁仍绿：`npm run check:feature-registry`、`npm run check:ai-annotations`、`npm run check:id-lifecycle`、`npm run check:test-index`；三条自检均运行：`node tools/check-feature-registry.mjs --self-test`、`node tools/check-ai-annotations.mjs --self-test`、`node tools/check-id-lifecycle.mjs --self-test`。

Exit Criteria:

- [x] 三个校验器全部通过共享库读写登记表；`grep` 证明登记表信封键/正则不在校验器内重复定义（唯一实现 = `tools/lib/registry.mjs`）。
- [x] 兼容态下所有门禁 exit 0，且对无 schema / 未排序旧文件给出迁移提示而非违规（严格化只在 Phase 4）。
- [x] 旧的自定义 YAML 解析器只用于已注明边界的非登记表输入。

## Phase 4 — 登记表迁移、严格模式与门禁证据

Targets: `docs/requirements/features/*.features.yaml`（19）, `docs/annotations/*.annotations.yaml`（4）, `package.json`, `docs/logs/2026/12-21.md`
Skill: git

- [x] Add: 用 `--normalize` 迁移 23 份登记表：写三键 + 按 id 排序（保注释文本块排序）；每份用脚本证明语义相等（`git show HEAD:<path>` 与工作区文件分别解析后 `assert.deepStrictEqual`，信封键除外；注释行多重集不变）。不得改任何字段值、不得删除条目。
- [x] Add: 校验器切严格模式（`strict:true`；缺三键/未排序 = exit 1），并把 `check:registry-lib:self-test` 接入 `npm run check:traceability`。
- [x] Proof: 全量门禁 `npm run check:traceability` exit 0；单跑 `npm run check:feature-registry`、`npm run check:ai-annotations`、`npm run check:id-lifecycle`、`npm run check:test-index` 留证据。
- [x] Proof: 跨仓兼容性只读核对——按 kms `loadFeatureIds` 的判定逐条复核迁移后的 features 文件（`module` 字符串、`features` 列表、条目未知字段为字符串或名为 `acceptance` 的字段）与 `doc.annotations` 形状；不运行 kms 工具、不改 kms。
- [x] Add: 每日开发日志 `docs/logs/2026/12-21.md` 顶部（倒序）收口条目：信封契约、共享库、迁移 23 份登记表、语义相等证明、验证状态；不复制计划验证细节。

Exit Criteria:

- [x] 23 份登记表全部带三键且按 id 有序；每份的语义相等证明在计划内记录：`assert.deepStrictEqual`（全字段值，信封键除外）通过 + 注释行多重集不变，逐文件记录命令输出。
- [x] 严格模式生效：故意破坏一份临时副本（删条目/改顺序/去 schema）会被抓出（记录命令与 exit 1）。
- [x] `npm run check:traceability` exit 0（全量聚合）。
- [x] `kms` 兼容性核对记录在案（只读，无 kms 改动）。
- [x] `docs/logs/2026/12-21.md` 有条目；`node tools/plan-status.mjs --check <本计划>` 通过。

### Phase 4 执行证据（2026-12-21，迁移前基线 HEAD=ae7ad7b65）

迁移命令：

```bash
node tools/lib/registry.mjs --normalize feature-registry docs/requirements/features/*.features.yaml
node tools/lib/registry.mjs --normalize annotation-registry docs/annotations/*.annotations.yaml
```

语义相等证明（一次性脚本 `/tmp/registry-migration-proof.mjs`；每文件：`git show HEAD:<path>` 与工作区分别 js-yaml 解析 → 断言 `schema` 为 canonical id、`tombstones`/`aliases` 为空 → id 集合与条数不变 → 删信封键、按 id 规范化条目顺序后 `assert.deepStrictEqual` 全字段值 → 注释（含行内）多重集不变）：

```text
docs/requirements/features/aps.features.yaml PASS entries=0 comments=2
docs/requirements/features/ast.features.yaml PASS entries=0 comments=2
docs/requirements/features/b2b.features.yaml PASS entries=0 comments=2
docs/requirements/features/crm.features.yaml PASS entries=1 comments=2
docs/requirements/features/cs.features.yaml PASS entries=0 comments=2
docs/requirements/features/ct.features.yaml PASS entries=0 comments=2
docs/requirements/features/drp.features.yaml PASS entries=0 comments=2
docs/requirements/features/fin.features.yaml PASS entries=8 comments=2
docs/requirements/features/hr.features.yaml PASS entries=0 comments=2
docs/requirements/features/inv.features.yaml PASS entries=8 comments=2
docs/requirements/features/log.features.yaml PASS entries=0 comments=2
docs/requirements/features/md.features.yaml PASS entries=0 comments=2
docs/requirements/features/mfg.features.yaml PASS entries=0 comments=2
docs/requirements/features/mnt.features.yaml PASS entries=0 comments=2
docs/requirements/features/notify.features.yaml PASS entries=0 comments=2
docs/requirements/features/prj.features.yaml PASS entries=0 comments=2
docs/requirements/features/pur.features.yaml PASS entries=0 comments=2
docs/requirements/features/qa.features.yaml PASS entries=0 comments=2
docs/requirements/features/sal.features.yaml PASS entries=10 comments=2
docs/annotations/ct.annotations.yaml PASS entries=1 comments=2
docs/annotations/fin.annotations.yaml PASS entries=1 comments=2
docs/annotations/inv.annotations.yaml PASS entries=1 comments=2
docs/annotations/sal.annotations.yaml PASS entries=2 comments=2
```

严格模式反证（临时副本在 `/tmp/reg-break/`，不触碰工作树）：

```text
node tools/lib/registry.mjs --check feature-registry no-schema.features.yaml --strict   # 去 schema → exit 1（缺 schema 键）
node tools/lib/registry.mjs --check feature-registry unsorted.features.yaml --strict    # 交换前两条 → exit 1（未按 id 升序）
node tools/lib/registry.mjs --check feature-registry deleted.features.yaml --strict     # 删唯一条目 → exit 1（payload 键 features 必须是列表）
身份层删条目反证（sal 删 SAL-DASHBOARD-008 → checkIdentity）                            # exit 1（账本 id 不可解析: SAL-DASHBOARD-008）
```

kms 兼容性只读核对（按 `../nop-app-kms/tools/ingest-annotations.mjs` :58-91 / :210-219 的判定复刻，不运行 kms 工具）：

```text
kms loadFeatureIds 判定: 19 表 27 条 · kms parseAnnotationFile 判定: 4 表 5 条
PASS: 加性信封不破坏 kms 只读形状（payload 键未改名、未包裹、条目字段全为标量）
```

## Execution

- Executor: wi2-executor

## Draft Review Record

- dispatch review #review-20261221T1720-2026-12-21-1716-1-wi2-registry-envelope-shared-lib-1-3d8b6a42 to wi2-reviewer
- 2026-12-21：iteration 1，共识 reject #review-20261221T1720-2026-12-21-1716-1-wi2-registry-envelope-shared-lib-1-3d8b6a42
  - 信封三键与 owner doc 冲突：`docs/requirements/features/README.md`:27/:40 明写“顶层仅允许两个键”“禁止额外顶层键”；`docs/context/id-namespaces.md`:37（FEAT“登记表无墓碑区”）、:41（ANN“注解 yaml 顶层 `retired` 区（未来）优先”）把墓碑承载面定在账本/`retired` 区。本计划 :86 只让 README 与 id-namespaces §6 各加一行交叉链接，执行后这些权威陈述仍与 `schema/tombstones/aliases` 相反。需在计划内明确改写这些行（或声明 `registry-schema.md` 取代它们）并给出改后措辞。
  - 墓碑记录 schema 未对齐 WI1 规范：:82 的 `state∈{retired,deprecated,superseded}` 含 `deprecated`，但 `docs/context/id-namespaces.md`:87 明说“`deprecated` 不是墓碑”（features README:23 也要求 deprecated 保留原行），且与 :20 自述的“`deprecated ≠ 墓碑`”矛盾；:82 的 `id` 字段与 `id-namespaces.md` §4.2:93 的必填 `family`/`key` 不同，而 Phase 3 :120 又要求同一记录级 schema 校验账本。需先裁决 state 枚举、registry/账本字段映射、active∩tombstone 与 deprecated 原行的关系。
  - 归一化会丢注释，语义相等证明不足：Decision 4（:46）只承诺保留“文件开头的注释块”，但 17 份登记表有行内注释（16 份空表 `features: []  # 待 WI-F4 排期盘点`，`crm.features.yaml`:8 acceptance 行同注释），js-yaml dump 会删除它们（实测 `pur.features.yaml` 往返后行内注释消失），diff 就不是“顺序 + 格式”。:48/:142 的证明只记“记录数/字段集合”，不能证明字段值不变。需：(a) 明确行内注释保留或记录删除裁决；(b) 用解析后规范化 JSON 深比较命令（而非计数）做逐文件等价证明；(c) 定义顶层键与记录内键的确定性顺序。
  - Phase 3 兼容态与严格排序自相矛盾：Decision 4（:47）说不排序即 exit 1，Phase 3（:118）要求旧文件只提示不 exit 1，而 :121 又要求 Phase 4 迁移前 `npm run check:feature-registry` 全绿（实测 fin/inv/sal 当前未排序）。Phase 2 :101 的库 API 也没有 mode/strict 参数，:135 的“切到严格模式”无接口可切。需写明兼容态跳过哪些检查、严格开关由谁持有，并让 :121 的证明可执行。
  - 别名承载面陈述不实：:20/:56 说 legacy 别名“只存在于/仍由 `id-ledger.json` 承载”，实测 `id-ledger.json` 六族 `aliases` 全为 `[]`（0 条）；`UC-MAIN/MD/SYS`、`WI-F<n>`、三位 UC 等登记在 `docs/context/id-namespaces.md` §3（:58-80）的 token/shape 表。WI9 归一的结论可以不变，但 Decision 6 的前提与 Non-Goals 必须按实仓改写，否则 executor 会去账本里找不存在的别名。
  - 采纳/排除面未覆盖 markdown 登记表：Decision 2 只裁决 test-index/id-ledger/xdef-annotations，但 `id-namespaces.md` §2 把 UC/US/WI 的 md 定义表也列为 Registry。kind 表应显式标注它们为 not-applicable（非映射文档）或说明后续 WI 如何承载，避免“全部登记表”被读成已全覆盖。
- dispatch review #review-20261221T1735-2026-12-21-1716-1-wi2-registry-envelope-shared-lib-2-e2a7c518 to wi2-reviewer
- 2026-12-21：iteration 2，共识 reject #review-20261221T1735-2026-12-21-1716-1-wi2-registry-envelope-shared-lib-2-e2a7c518
  - 排除面仍不完整：:37/:84 声称对排除面“逐行裁决”，已列 test-index/id-ledger/xdef/use-cases/roadmaps/bugs，但漏了 US 定义表 `docs/requirements/2026-09-22-erp-user-stories.md`（`id-namespaces.md`:43 列为 US Registry，实测 53 行定义）与 external MC/GAP 登记表（`id-namespaces.md`:45-46）。kind 表应逐行裁决它们（not-applicable / external），否则“全部登记表”仍未闭环。
  - Phase 1 改机器可读族表却缺工具证明：:87 要改 `docs/context/id-namespaces.md` 的族表 Tombstone 列与 §4.2，而该文件 §7:196 规定“改 §2 族表 = 规范变更：同一变更内必须让 `check-id-lifecycle` 与 `--self-test` 都绿”；Phase 1 的 Proof（:89）与 Exit Criteria（:91-96）都没有这两条命令，与 Goals :29“既有门禁全部保持绿”不符。请在 Phase 1 proof 内补跑并记录。
  - 收口判据仍与强化后的证明不一致：:144 仍写“逐文件前后记录数/字段集合一致”，而 :47/:136 已要求 `assert.deepStrictEqual` 全字段值 + 注释行多重集；:93 仍写“2 个 excluded 条目”，而 :84 已列 6 个；:139 仍写“条目未知字段为标量或 acceptance”，而 :21 已校正为“字符串或名为 acceptance 的字段”；:123 的“如该工具提供”是条件式验证，三个工具都提供 `--self-test`，应直接列出三条命令。请把这些判据改成与 Phase 项同一强度。
- dispatch review #review-20261221T1740-2026-12-21-1716-1-wi2-registry-envelope-shared-lib-3-a4f9b2c7 to wi2-reviewer
- 2026-12-21：iteration 3，共识 pass #review-20261221T1740-2026-12-21-1716-1-wi2-registry-envelope-shared-lib-3-a4f9b2c7

## Verification

- payload 043fddbebe22f5527b42cbd361f8db8fd7ce7e7d8a33bef44c00532562da4a1f base=ae7ad7b65d1ad2ea84bd028b95a5733b6778b00c paths=["docs/annotations/ct.annotations.yaml","docs/annotations/fin.annotations.yaml","docs/annotations/inv.annotations.yaml","docs/annotations/sal.annotations.yaml","docs/architecture/ai-annotation-protocol.md","docs/context/id-namespaces.md","docs/architecture/registry-schema.md","docs/index.md","docs/logs/2026/12-21.md","docs/plans/knowledge-evidence-traceability/2026-12-21-1716-1-wi2-registry-envelope-shared-lib.md","docs/requirements/features/README.md","docs/requirements/features/aps.features.yaml","docs/requirements/features/ast.features.yaml","docs/requirements/features/b2b.features.yaml","docs/requirements/features/crm.features.yaml","docs/requirements/features/cs.features.yaml","docs/requirements/features/ct.features.yaml","docs/requirements/features/drp.features.yaml","docs/requirements/features/fin.features.yaml","docs/requirements/features/hr.features.yaml","docs/requirements/features/inv.features.yaml","docs/requirements/features/log.features.yaml","docs/requirements/features/md.features.yaml","docs/requirements/features/mfg.features.yaml","docs/requirements/features/mnt.features.yaml","docs/requirements/features/notify.features.yaml","docs/requirements/features/prj.features.yaml","docs/requirements/features/pur.features.yaml","docs/requirements/features/qa.features.yaml","docs/requirements/features/sal.features.yaml","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","package.json","tools/check-ai-annotations.mjs","tools/check-feature-coverage.mjs","tools/check-feature-registry.mjs","tools/check-id-lifecycle.mjs","tools/lib/registry.mjs"]
- pass registry-self-test 20261221T1806 exit=0 payload=043fddbebe22f5527b42cbd361f8db8fd7ce7e7d8a33bef44c00532562da4a1f
- pass feature-registry 20261221T1806 exit=0 payload=043fddbebe22f5527b42cbd361f8db8fd7ce7e7d8a33bef44c00532562da4a1f
- pass ai-annotations 20261221T1806 exit=0 payload=043fddbebe22f5527b42cbd361f8db8fd7ce7e7d8a33bef44c00532562da4a1f
- pass traceability 20261221T1806 exit=0 payload=043fddbebe22f5527b42cbd361f8db8fd7ce7e7d8a33bef44c00532562da4a1f
- pass plan-status 20261221T1806 exit=0 payload=043fddbebe22f5527b42cbd361f8db8fd7ce7e7d8a33bef44c00532562da4a1f

## Closure

- dispatch audit #audit-20261221T1815-2026-12-21-1716-1-wi2-registry-envelope-shared-lib-1-c7d0e5a3 to wi2-auditor
- accepted #audit-20261221T1815-2026-12-21-1716-1-wi2-registry-envelope-shared-lib-1-c7d0e5a3: WI2 独立复核通过：信封 v1 规范与共享库一致、23 份登记表迁移等价（id 集与全字段深比较、注释多重集不变）、全部门禁 exit 0、kms 只读形状兼容、check-feature-coverage 偏差为单行保留键容忍、payload 快照重算一致 payload=043fddbebe22f5527b42cbd361f8db8fd7ce7e7d8a33bef44c00532562da4a1f ownership=whole-files

## Deferred But Adjudicated

### legacy 别名迁入 registry 别名区

- Classification: `watch-only residual`
- Why Not Blocking Closure: WI2 交付 `aliases` 承载能力与记录 schema，但逐条迁移需要身份裁决（`UC-B2B-001`/`UC-MAIN/MD/SYS`/`WI-F1`/US 缩写），属 WI9 crosswalk；现在迁移会改变已分配 id 的解析面。
- Successor Required: `yes`（WI9）
- Reopen Trigger: WI9 启动时。

### xdef-annotations.yaml 未套信封

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 它登记 xdef 域而非 ID 生命周期，schema 归 `ai-annotation-protocol.md` §6；WI2 的 kind 表明确标 excluded 并给理由。文档面统一盘点归 WI17。
- Successor Required: `yes`（WI17）
- Reopen Trigger: WI17 文档规范化盘点该文件时。
