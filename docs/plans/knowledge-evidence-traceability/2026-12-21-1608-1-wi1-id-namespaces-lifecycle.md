---
status: active
mission: knowledge-evidence-traceability
work-item: M1-WI1
verify: [id-check, id-self-test, traceability, plan-status]
---

# 2026-12-21-1608-1 WI1 ID 命名空间、生命周期与墓碑规范

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M1 WI1（全文在案：登记 FEAT/TC/ISSUE/RUN/ANN/UC/US/WI/MC/GAP 各族的语法、分配者、权威登记表、消费方与废弃规则；条目不得物理删除，只能转 deprecated/retired 并保持可解析）
> Related: `docs/requirements/features/README.md`（FEAT schema）· `docs/architecture/ai-annotation-protocol.md`（ANN）· `docs/architecture/test-annotation.md`（TC）· `docs/design/use-case-authoring-guide.md`（UC/US）· `docs/age-guides/roadmap-authoring.md`（WI）· `docs/bugs/00-bug-fix-note-writing-guide.md`（ISSUE 前身）

## Current Baseline

以 2026-12-21 实仓扫描为准（命令与计数可复跑，不引用聊天结论）：

- **无统一 ID 治理面**：`docs/context/feature-module-prefixes.md` 只拥有 MOD 前缀表（20 token = 19 域 + `common`）与 FEAT id 的 `<MOD>-<FEATURE>-<NNN>` 形状；各族语法/登记表/生命周期分散在各自 owner doc（见 Task Route），没有任何文件登记"谁分配、谁消费、如何废弃"。
- **FEAT**：`docs/requirements/features/*.features.yaml` 19 份登记表、27 条（24 accepted / 2 deprecated / 1 proposed）；校验器 `tools/check-feature-registry.mjs`；消费方 `tools/check-feat-annotations.mjs`（xbiz/XML 实现锚点）、`tools/gen-test-index.mjs`（flux spec 头）、`tools/check-feature-coverage.mjs`、`tools/gen-flow-report.mjs`、kms `ingest-annotations.mjs`。已有 append-only 规则（deprecated 保留原行）但没有墓碑字段与别名区。
- **TC**：`TC-<MOD>-<NNNN>`（4 位）仅以标注存在——45 个 flux spec 文件头有 `tc:`，`src/test` Java 中 0 个 `_TC_`；`docs/testing/test-index.json` 是生成物；**尚无** `docs/testing/test-cases.yaml` 登记表（WI6 交付）。
- **ANN**：`ANN-<MOD>-<NNN>`，`docs/annotations/{ct,fin,inv,sal}.annotations.yaml` 共 5 条（全部 `review.status: pending`）；校验器 `tools/check-ai-annotations.mjs`；无生命周期状态。
- **UC/US**：19 份 `docs/design/<domain>/use-cases.md` 共 199 个 `## UC-*` 定义（无重复），菜单 `app:useCases` 引用遍布各域 `action-auth.xml`；但 scope token 与 MOD 前缀表不一致（`UC-MAIN-*`↔`mnt`、`UC-MD-*`↔`md`、`UC-SYS-*`↔`notify`），b2b 用三位编号（`UC-B2B-001`）而其余两位。US 的**定义表**在 `docs/requirements/2026-09-22-erp-user-stories.md`（53 行），id 另用一套临时域缩写（`US-B2`、`US-MD`、`US-IV`、`US-PO`、`US-PL`、`US-FN`、`US-SO`、`US-MF`、`US-LG`…）；同一 id 会在 design README/分析/计划等文档中被反复引用（如 `US-PL-01` 出现 12 次），故 US 唯一性只能对定义行判定。工具 `tools/use-case-map.cjs` 已做菜单↔用例对照。
- **WI**：roadmap 工作项 id 为文件内序（新 roadmap 用 `WI1`…；旧 roadmap 用 `WI-F1`/`WI-T3R` 等 legacy label）；`WI1` 在 2 份 roadmap 中共出现 17 次（16 行），故裸 id 不唯一、账本键必须 roadmap 全限定。plan frontmatter 以 `work-item:` 引用，存量形态异构（`M1-WI-F1`、`M1.3`、`MI.8`、`RN-E-stack-1`…，其中 `M<n>.<n>` 形态 28+ 份）；`tools/plan-status.mjs` 与 `tools/commit-plan.mjs` 消费（后者 tick 豁免正则只匹配 `M<n>-WI<digits>`）。
- **MC/GAP**：MC 族在 kms 仓 `check-model-consistency`（本仓文档引用 `MC-01..07`），GAP 族在 kms `docs/reports/model-knowledge-ingestion/gap-registry.json`（`GAP-<kebab>`，含 resolved 条目）。两者登记表都不在本仓。
- **ISSUE**：无 ISSUE 命名空间。现存 50 份日期命名 bug note（`docs/bugs/YYYY-MM-DD-*-*.md` + 手写 README 索引）、审计 finding id（`P0-MA1-001`、`P1-MA3-056` 形态）、kms `GAP-*` 三套并存，彼此无映射。
- **RUN**：无运行编号。`scripts/run-flux-test.sh` 只落 `_tmp/flux-runs/<runId>/results.json`，`runId` 无规范、无登记。
- **可机械复核的空白**：没有任何机制阻止一个已分配 id 被物理删除后无人察觉；没有 `docs/context/id-ledger.json` 类账本；没有共享的登记表解析库（WI2 才建）。

## Goals

- 新增规范 `docs/context/id-namespaces.md`，对 FEAT/TC/ISSUE/RUN/ANN/UC/US/WI/MC/GAP 十族各登记：canonical 语法（正则）、scope token（及其 legacy 别名）、分配者、权威登记表、消费方、生命周期状态与终态、墓碑承载、legacy 别名规则、enforcement 状态。
- 新增 `tools/check-id-lifecycle.mjs`，把规范变成可执行门禁：解析规范表的 grammar 并编译（规范表是语法的唯一书写处，工具不再内嵌第二份正则），校验现存登记表/标注/引用，校验墓碑与别名的结构不变量，并以 `docs/context/id-ledger.json` 机械证明"已分配 id 永不消失"。
- `docs/context/id-ledger.json`：append-only 的已分配 id 账本，`--update` 只增不减；`--check` 要求账本中每个 id 仍可解析（active 或 tombstone），且当前每个 active id 都在账本内。删除登记行而不留墓碑 → 红。账本键按族定义（WI 为 roadmap 全限定），MC/GAP 不入账本（见 Decision 3）。
- 工具带 `--self-test` 故障注入自检；接入 `package.json`（`check:id-lifecycle`、`check:id-lifecycle:self-test`）并加入既有聚合门禁 `npm run check:traceability`。
- 不改任何既有 id 的语义段、不重编号、不重排；legacy 形态（b2b 三位 UC、`UC-MAIN/MD/SYS` token、`WI-F1/WI-T3R` label、US 临时缩写）登记为 legacy alias，由 WI9 的 crosswalk 后续归一。

### Decision 1 — 一份规范拥有"族与生命周期"，前缀表继续拥有 MOD token

`docs/context/id-namespaces.md` 成为 ID 族/语法/生命周期/墓碑/别名的唯一规范面；`docs/context/feature-module-prefixes.md` 仍是 MOD token 的唯一真相源并被新规范引用（不复制其 20 token 表）。理由：单一职责、避免双维护；两文件互相链接，`check-feature-registry.mjs` 继续消费前缀表不变。

备选「十族全部并入 `feature-module-prefixes.md`」被否：该文件是 MOD token 的单一职责面，混入生命周期与账本协议会让前缀表变成大杂烩；备选「每族各写一份规范」被否：没有统一不变量，跨族规则（墓碑、别名、账本）无处安放。

### Decision 2 — 语法以规范表为 SSOT，工具解析并编译

规范正文放一张机器可读的族表（Family / Grammar / Scope / Allocator / Registry / Lifecycle / Tombstone / Enforcement / Consumers），Grammar 列是反引号包裹的锚定正则 `^…$`。`check-id-lifecycle.mjs` 解析该表、编译 Grammar、并要求恰好覆盖十族。理由：C2 投影纪律与"一事实一写入者"——若工具再写一份正则，两份必漂移；由工具反向校验文档可让漂移立刻变红。备选"语法写在工具里、文档只描述"被否：那样文档无法被机械校验，读者也无法判断哪份是权威。

表格内语法约定：Markdown 表格中的 `\|` 表示正则的 `|`，解析器先反转义再编译；MOD/DOMAIN 段 canonical 大写（`TC-FIN-0001`），`feature-module-prefixes.md` 的 token 小写，比较时不区分大小写但 canonical 输出大写；NN/NNN/NNNN 宽度按族固定，legacy 短宽只作为别名解析、不重新补零。

### Decision 3 — 用 issued-id 账本机械证明"不物理删除"

仅靠登记表内的墓碑无法发现"整行被删"（删除后什么都没有）。账本记录历史上出现过的每个 id，`--update` 只做并集（永不删除条目），`--check` 要求每个账本 id 在当前仓库仍可解析为 active 或 tombstone。于是删除一行必须补墓碑（或别名），否则红。备选"用 git diff 对 base 比较"被否：CI/本地无稳定 base 约定，且离线可复现性差；账本是纯文件、可回放、无外部依赖。

**账本键（逐族写死在规范表）**：FEAT/TC/ANN/ISSUE 用 id 本身（MOD 段已全局唯一）；UC/US 用 id 本身（scope 段在 id 内）；WI 用 `<roadmap 文件 stem>:<label>`（如 `knowledge-evidence-traceability-roadmap:WI1`）——`WI1` 在多份 roadmap 各有一份，裸 id 会互相掩盖删除；RUN 用 id 本身。MC/GAP enforcement=external，永不入账本。

**可解析（resolvable）判定**：FEAT=features.yaml 任一行（含 deprecated）；ANN=annotations yaml 任一条或顶层 retired 区；UC=use-cases.md 的 `## UC-…` 定义行；US=`docs/requirements/2026-09-22-erp-user-stories.md` 定义表中的一行；WI=指定 roadmap 文件中的工作项 label；TC=test-index fluxSpecs 条目或 Java `_TC_` 类名；ISSUE/RUN=登记表存在后其行——登记表尚不存在时该族不入账本，不制造不可解析项。

### Decision 4 — enforcement 三态：enforced / declared / external

- `enforced`：登记表已存在且本计划校验（FEAT、ANN、UC、US、WI；TC 的标注面）。
- `declared`：族已登记、登记表由后续 WI 交付（TC 登记表 WI6、ISSUE WI14、RUN WI12）——工具只校验已有引用语法，不假装有登记表。
- `external`：登记表在 kms 仓（MC、GAP）——本仓只登记引用语法与跨仓全限定形式，不改 kms（C6）。

理由：WI1 不得代勾后续 WI 的交付；未登记引用是合法状态但要如实报告（C5）。

### Decision 5 — 现存不规范的 id 只登记为 legacy alias，不重命名

身份一经分配即永久（C1）：`UC-B2B-001`、`UC-MAIN-01`、`M1-WI-F1`、`US-B2-01` 等均保留原 id；规范把 legacy scope token/label 映射到 canonical token，并要求解析器同时接受。b2b 三位编号不补零成两位、旧 WI label 不改成数字。归一化/交叉表归 WI9。

备选"趁 WI1 顺手重命名成统一前缀"被否：重命名会改变已分配身份（C1），并让菜单、计划、审计中的既有引用立刻失效；备选"只登记 canonical、legacy 一律报错"被否：那会把合法历史 id 变成红灯，违背 C9。

### Decision 6 — 墓碑与别名的承载面：账本为通用承载，登记表自有墓碑优先

现存登记表没有墓碑语法（features 只有 `status: deprecated`；annotations yaml 的额外顶层键被现有校验器忽略；UC/US 无登记表）。裁定：`docs/context/id-ledger.json` 同时承载 `tombstones`（family/key/state/reason/successor/date/owner）与 `aliases`（from→to）两个映射，作为所有族的通用承载面；当某族登记表日后自带墓碑区（WI2 的统一 envelope、WI9 的 crosswalk、WI14 的 issues yaml），登记表声明优先，账本条目作为历史记录保留且必须一致。结构不变量在"登记表 ∪ 账本"并集上执行。备选"等 WI2 envelope 再做墓碑"被否：那样 WI1 无法证明删除面，且等于代勾 WI2。

## Non-Goals

- 不新增 TC/ISSUE/RUN 登记表（分别归 WI6/WI14/WI12），不写登记表 envelope 与共享库（WI2），不建文档登记表（WI3）。
- 不修 UC/US 的未定义引用、错误命名空间与孤儿用例（WI9），不改菜单 `app:useCases`。
- 不改 kms 仓任何文件（MC/GAP 的登记表与枚举归 kms），不做 KMS 导出（WI18）。
- 不改 `model/*.orm.xml`、`*.api.xml`、任何生成物（`_gen/`、`test-index.json` 只读消费）、任何 Java 业务代码。
- 不重编号、不重排、不删除任何既有 id；不改既有登记行的语义字段（唯一例外：为了让校验器变绿而必须补的纯结构字段会在计划内逐条记录并由审计复核）。
- 不把 FLUX/E2E 运行或录屏接进本计划（WI10/WI11）。
- 不建 `check:traceability:v2` 聚合、统一查询与门禁聚合（WI16）——本计划只把新检查接入既有 v1 聚合。

## Task Route

- Type: `implementation-only change`（规范文档 + 独立校验工具 + 账本；不改运行时行为、契约、模型）
- Owner Docs: `docs/context/feature-module-prefixes.md`（MOD 前缀）· `docs/context/source-of-truth-and-precedence.md`（ID 真相源优先级）· `docs/requirements/features/README.md` · `docs/architecture/ai-annotation-protocol.md` · `docs/architecture/test-annotation.md` · `docs/design/use-case-authoring-guide.md` · `docs/age-guides/roadmap-authoring.md` · `docs/bugs/00-bug-fix-note-writing-guide.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）中没有任何 ID 治理、登记表或文档规范类方法；`grillme` 的输入是本 roadmap 已逐项细化的 WI 行，无需再澄清范围。实现阶段 `Skill: none`；交付提交阶段按 AGENTS.md 强制规则加载 `git`（`Skill: git`）。

## Infrastructure And Config Prereqs

- 仅需 Node.js（仓库既有 `tools/*.mjs` 运行面）与已 vendored 的 `tools/vendor/js-yaml.mjs`（YAML 解析，零新依赖）。
- 无端口、无数据库、无外部服务、无迁移；回滚 = 删除新增文件 + `git checkout -- package.json`（账本与规范均为新增文件）。

## Phase 1 — 十族盘点与命名空间规范

Targets: `docs/context/id-namespaces.md`, `docs/context/feature-module-prefixes.md`, `docs/context/source-of-truth-and-precedence.md`, `docs/index.md`
Skill: none

- [x] Add: 按 Current Baseline 的方法逐族复核（命令可复跑）并在规范正文记录证据指针：每族的真实 id 样本、定义点、引用点、现有校验器/消费方、现存 legacy 形态。不得从本计划复制计数而不复核。
- [x] Add: 写 `docs/context/id-namespaces.md` 的族表（恰好十行，Family ∈ {FEAT,TC,ISSUE,RUN,ANN,UC,US,WI,MC,GAP}，每行九个必填列，Grammar 为反引号包裹的锚定正则）。文档头部声明它是 ID 族/生命周期/墓碑/别名的唯一规范面，并指针 `feature-module-prefixes.md` 为 MOD token 唯一真相源。
- [x] Add: 规范正文的生命周期与墓碑章节：每族的 nonterminal 状态 → 终态映射、墓碑必填字段（id、state、reason、successor 可选、date、owner）、别名规则（单向、无环、源不得同时 active）、跨仓全限定形式、编号不复用/不连续合法、大小写与宽度规则。
- [x] Add: 规范正文的"执行与强制"章节：enforcement 三态、账本协议（append-only、`--update` 并集、`--check` 解析要求）、退出码语义（0 通过/1 结构违规/2 用法或 IO 错）、report-only 与阻塞边界（C4）。
- [x] Add: 交叉链接——`feature-module-prefixes.md` 增加指向新规范的"ID 族与生命周期"一行；`source-of-truth-and-precedence.md` 增加"ID 身份真相"小节；`docs/index.md` 路由表增加一行（需要 id/生命周期/墓碑事实时）。
- [x] Proof: 文档自检命令（族表恰好十行、每行 Grammar 可被 Node `RegExp` 编译、九个列名齐全、十个 family token 与工具内集合完全一致）；交叉链接指向的文件均存在。该自检由 Phase 2 的校验器机械执行，本阶段先以 grep/行数人工确认。

Exit Criteria:

- [x] `docs/context/id-namespaces.md` 存在且十族齐全、列名与 grammar 完整；无第二份 MOD token 表副本。
- [x] 既有登记表内容零改动：`git diff --stat -- docs/requirements/features docs/annotations docs/design` 为空（本阶段只写规范与交叉链接）。
- [x] Owner docs 同步完成（前缀表/真相源/index 三处交叉链接）。
- [x] `docs/logs/` 更新——本阶段为纯规范起草，无用户裁决或反复；若本计划最终日志条目覆盖全部阶段则不单独写（No log entry required for this phase）。

## Phase 2 — 生命周期校验器、issued-id 账本与自检

Targets: `tools/check-id-lifecycle.mjs`, `docs/context/id-ledger.json`
Skill: none

- [x] Add: `tools/check-id-lifecycle.mjs`（零新依赖；YAML 走 `tools/vendor/js-yaml.mjs`）实现以下检查：
  - 规范表解析：十族一一对应、Grammar 编译、enforcement ∈ {enforced,declared,external}、必填列非空。
  - FEAT：19 份 `<mod>.features.yaml`；module=文件名；id 语法；全仓唯一（含墓碑）；status 枚举；deprecated 行必须保留。
  - ANN：`docs/annotations/*.annotations.yaml`；module=文件名；id 语法；唯一。
  - UC/US：UC 取 `docs/design/*/use-cases.md` 的 `## UC-…` 定义行；US 取 `docs/requirements/2026-09-22-erp-user-stories.md` 定义表。唯一性只对定义行判定（跨文档重复引用合法）；scope token 允许 canonical 或已登记 legacy 别名。
  - WI：`docs/roadmaps/*.md` 工作项 label（canonical `WI<digits>` 与 legacy label 并存）；每 roadmap 唯一；账本键 `<roadmap-stem>:<label>`；`docs/plans/**` frontmatter `work-item:` 的解析为 report-only（存量另有 `M1.3`/`MI.8`/`RN-E-stack-1` 等异构形态，归 WI9/WI16 统一）。
  - TC：`docs/testing/test-index.json` fluxSpecs + `src/test` Java `_TC_` 类名；语法；唯一；MOD ∈ 前缀表。
  - ISSUE/RUN：登记表尚未存在（enforcement=declared）→ 只校验文档中出现的引用语法，不报"未登记"，且该族不入账本。
  - MC/GAP：enforcement=external → 只校验引用语法与跨仓全限定形式。
  - 墓碑/别名不变量（在"登记表 ∪ 账本"并集上）：墓碑 id 不得 active；reason 必填；successor 可解析且不得自指；别名单向无环；别名源不得 active；登记表墓碑与账本墓碑冲突即红。
  - 账本：`docs/context/id-ledger.json` 只增；每个账本 id 可解析；每个 active id 在账本内（否则提示 `--update`）。
  - 退出码 0/1/2 与 `--json` 摘要；未解析引用单独计数、report-only。
- [x] Add: `--update` 模式：先跑全部结构检查（红则不写），再对账本做并集写回（排序、确定性、无时间戳），并声明"永不删除条目"。
- [x] Add: `--self-test`：内嵌 fixture（不落盘）故障注入，至少覆盖 12 类：规范缺族、grammar 不可编译、FEAT 重复 id、FEAT module 不匹配、非法 status、ANN id 坏、UC scope token 未登记、WI 重复、TC MOD 越界、墓碑与 active 重叠、successor 悬空、别名成环、账本 id 被删、active id 未入账本；绿色 fixture 零误报。
- [x] Proof: 运行 `node tools/check-id-lifecycle.mjs`；若发现既有真实结构违规，逐条按 Decision 5 处理——纯结构 typo 且不改身份的可当场修，其余进 `## Deferred But Adjudicated` 并以 owner WI 登记，不得静默。
- [x] Proof: 运行 `node tools/check-id-lifecycle.mjs --self-test`，故障注入逐类被精确抓出。

Exit Criteria:

- [x] `node tools/check-id-lifecycle.mjs` exit 0（或仅有明确 report-only 的解析失败计数），对全仓现存登记面无误报。
- [x] `--self-test` 全类通过；对绿色 fixture 零误报。
- [x] `docs/context/id-ledger.json` 由工具生成（非手写），包含当前全部 active id；删除任一已被账本记录的 id 的 fixture/临时副本会触发红（自检覆盖）。
- [x] 未改任何登记表语义内容；`git status` 只显示新增文件（及记录在案的纯结构修复，如有）。

## Phase 3 — 接线、聚合门禁与收口证据

Targets: `package.json`, `npm run check:traceability`, `docs/logs/2026/12-21.md`
Skill: git

- [x] Add: `package.json` 增加 `check:id-lifecycle` 与 `check:id-lifecycle:self-test`，并把两段加入既有聚合 `check:traceability` 链（顺序在 registry 段之后）。
- [x] Proof: 逐条运行并记录：`npm run check:id-lifecycle`、`npm run check:id-lifecycle:self-test`、`npm run check:traceability`（全量聚合，含既有 registry/annotation/test-index/proof-flow 段；聚合对 annotations/proofs 跑的是 `:self-test` 变体，逐字见 `package.json`）。
- [x] Proof: 回归确认既有关卡仍绿：`npm run check:feature-registry`、`npm run check:ai-annotations`、`npm run check:test-index`（聚合覆盖的是 `:self-test` 变体，故同名命令单跑留证据）。
- [x] Add: 每日开发日志 `docs/logs/2026/12-21.md` 顶部（倒序）写本计划收口条目：交付的规范/工具/账本、十族 enforcement 划分、legacy 保留决策、验证状态；不复制计划内的验证细节。
- [x] Follow-up: `## Deferred But Adjudicated` 中每条都写明 owner WI 与重开触发条件（例如 WI2 的共享库重构、WI9 的 UC/US 归一、WI16 的门禁聚合）。

Exit Criteria:

- [x] `npm run check:traceability` exit 0（全量聚合，非局部）。
- [x] `package.json` 两个新脚本可独立运行且与聚合段一致。
- [x] `docs/logs/2026/12-21.md` 有条目；无乱码、倒序、日期正确。
- [x] `node tools/plan-status.mjs --check <本计划>` 通过（receipt 结构 + verify 键）。

## Execution

- Executor: wi1-executor

## Draft Review Record

- dispatch review #review-20261221T1612-2026-12-21-1608-1-wi1-id-namespaces-lifecycle-1-5f3a9c21 to wi1-reviewer
- 2026-12-21：iteration 1，共识 reject #review-20261221T1612-2026-12-21-1608-1-wi1-id-namespaces-lifecycle-1-5f3a9c21
  - 账本键与可解析面未定义：WI 是文件内序号（:22），裸 id `WI1` 在 2 份 roadmap 的 17 行出现；账本按裸 id 记录时，删除某一 roadmap 的 WI1 会被另一份同名项掩盖，`--check` 无法证明删除（Decision 3 :46；Phase 2 :109、:114）。ISSUE/RUN/MC/GAP（:51-52、:111-112）没有定义点，“每个账本 id 可解析”无对象。需写明账本键（WI 含 roadmap 全限定）与各族 resolvability 规则，或限定账本只收定义点 id。
  - US 校验口径不成立：:21 与 :108 把 US 当“引用”并要求“同 scope 唯一”，但 US 定义表在 `docs/requirements/2026-09-22-erp-user-stories.md`（52 行），同一 id 在别处重复引用（如 US-PL-01 出现 12 次）；按字面实现会误报。需点名定义源，并把唯一性限定在定义行。
  - 墓碑/别名的承载面未定：:46、:50、:87、:113 声称对 FEAT/ANN/UC/US/WI 校验墓碑与别名不变量，但未说墓碑记录存在哪里；`docs/requirements/features/README.md`:40 禁止额外顶层键且只有 status: deprecated。WI1 需要一个承载决定（规范表 / 账本字段 / 登记表行），否则这些不变量不可执行。
- dispatch review #review-20261221T1635-2026-12-21-1608-1-wi1-id-namespaces-lifecycle-2-7c4d1e90 to wi1-reviewer
- 2026-12-21：iteration 2，共识 pass #review-20261221T1635-2026-12-21-1608-1-wi1-id-namespaces-lifecycle-2-7c4d1e90

## Verification

- payload 5e37fd6de64772cc2f9334025e10489761771366b9024a55bc41381a11b7e0a6 base=b8c0d823a0c1aa86a027de284b845e29e2b3c230 paths=["docs/context/feature-module-prefixes.md","docs/context/id-ledger.json","docs/context/id-namespaces.md","docs/context/source-of-truth-and-precedence.md","docs/index.md","docs/logs/2026/12-21.md","docs/plans/knowledge-evidence-traceability/2026-12-21-1608-1-wi1-id-namespaces-lifecycle.md","docs/plans/knowledge-evidence-traceability/README.md","docs/roadmaps/README.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","package.json","tools/check-id-lifecycle.mjs"]
- pass id-check 20261221T1700 exit=0 payload=5e37fd6de64772cc2f9334025e10489761771366b9024a55bc41381a11b7e0a6
- pass id-self-test 20261221T1700 exit=0 payload=5e37fd6de64772cc2f9334025e10489761771366b9024a55bc41381a11b7e0a6
- pass traceability 20261221T1700 exit=0 payload=5e37fd6de64772cc2f9334025e10489761771366b9024a55bc41381a11b7e0a6
- pass plan-status 20261221T1700 exit=0 payload=5e37fd6de64772cc2f9334025e10489761771366b9024a55bc41381a11b7e0a6

## Closure

- dispatch audit #audit-20261221T1710-2026-12-21-1608-1-wi1-id-namespaces-lifecycle-1-9b2e4f61 to wi1-auditor
- accepted #audit-20261221T1710-2026-12-21-1608-1-wi1-id-namespaces-lifecycle-1-9b2e4f61: 十族规范齐全、grammar 单一来源且十行全部可编译；账本 377 条确定性排序、--update 纯并集；删除账本 id 与新增未登记 id 均转红；四项验证命令全绿；legacy id 未改名；pom/application.yaml 预存改动未触碰 payload=5e37fd6de64772cc2f9334025e10489761771366b9024a55bc41381a11b7e0a6 ownership=whole-files

## Deferred But Adjudicated

### UC/US 归一与引用修复

- Classification: `watch-only residual`
- Why Not Blocking Closure: WI1 只登记族与 legacy alias；199 个 UC 定义的命名空间归一、未定义引用、孤儿用例与 US crosswalk 是 WI9 的交付范围，在 WI1 修会越界并改变已分配 id 的引用面。
- Successor Required: `yes`（WI9）
- Reopen Trigger: WI9 启动时（或任一 UC/US 引用面变更前复核）。

### TC/ISSUE/RUN 登记表尚未存在

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 三族的登记表分别由 WI6/WI14/WI12 交付；WI1 以 enforcement=declared 登记并只校验已有引用语法，不代勾后续 WI 的交付。
- Successor Required: `yes`（WI6/WI14/WI12）
- Reopen Trigger: WI6/WI14/WI12 各自登记表落地时；届时更新 `docs/context/id-namespaces.md` 的 enforcement 与账本键表。

### 登记表统一 envelope 与共享解析库

- Classification: `optimization candidate`
- Why Not Blocking Closure: WI1 的校验器为单文件实现；WI2 将抽出 `tools/lib/registry.mjs` 统一 envelope（schema 版本、确定性排序、墓碑区、legacy alias）并让本工具改用它。先落地可运行门禁，再重构共享库，避免 WI1 依赖未交付的 WI2。
- Successor Required: `yes`（WI2）
- Reopen Trigger: WI2 启动时；本工具改为消费 `tools/lib/registry.mjs`。
