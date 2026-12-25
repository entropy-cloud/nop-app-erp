---
status: active
mission: knowledge-evidence-traceability
work-item: M3-WI6
verify: [test-registry, test-registry-self-test, allocator-self-test, traceability, plan-status]
---

# 2026-12-21-2135-1 WI6 TC 登记表与编号分配器

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M3 WI6（`TC-<MOD>-<NNNN>` 从标注即登记升级为登记后引用，登记 feature/type/automation/owner/issue/status/legacy alias；分配只增不改，现有 45 条迁入）
> Related: `docs/architecture/test-annotation.md`（owner）· `docs/context/id-namespaces.md`（TC 族）· `docs/architecture/registry-schema.md`（信封）· `docs/architecture/feature-coverage.md` · `docs/architecture/ai-annotation-protocol.md`（ANN 同构先例）

## Current Baseline

以 2026-12-21 实仓为准（命令可复跑）：

- **TC 只有"标注即登记"**：`docs/testing/test-index.json`（生成物）由 `tools/gen-test-index.mjs` 从 flux spec 文件头 `tc:` 与 Java `_TC_` 类名提取——45 条 fluxSpecs（FIN 24：`TC-FIN-0001`–`0024`；INV 12：`TC-INV-0001`–`0012`；SAL 9：`TC-SAL-0001`–`0009`）、unitTests 0；无重复。`docs/testing/test-cases.yaml` 不存在，无分配器、无登记校验器。
- **owner doc 明确禁止登记表**：`docs/architecture/test-annotation.md` §5「不建手工测试登记表（roadmap Decision 禁止双写）」「标注即登记」；§6 边界声明「不做登记表存在性校验、孤儿 ID 检测」。该裁定来自 `feature-traceability-model-governance-roadmap.md` WI-F3，本 roadmap WI6 明确取代它（真相源冲突按新 roadmap 需求解决，owner doc 必须改写而不是留旧断言）。
- **TC 族已登记（WI1/WI3）**：`id-namespaces.md` §2 TC 行当前 Registry 写「test-index（生成物）+ test-cases.yaml（WI6 交付）」、Lifecycle `annotated → registered（WI6）→ retired`；`id-ledger.json` 已含 45 个 TC id（append-only）。
- **共享信封可用（WI2）**：`tools/lib/registry.mjs` 提供 parse/validate/sort/serialize、墓碑与别名不变量、`--self-test`。ANN 注记登记表与 FEAT 登记表已采纳。`test-case-registry/v1` 已在 `docs/architecture/registry-schema.md:94` 与 `tools/lib/registry.mjs:35` 的 kind 表中以 `planned` 登记（本 WI 是把它翻成 adopted，不是新增行）；`id-namespaces.md:38` 已把 `test-cases.yaml` 与 `check-test-registry.mjs` 写进 TC 行。
- **消费方**：`tools/check-feature-coverage.mjs` 直接消费 `test-index.json`（tc→feat 集）；`tools/check-id-lifecycle.mjs` 也从 test-index 建 TC active 集（`validateTests`）；kms 不读 TC。
- **门禁基线**：`npm run check:traceability` 当前 exit 0（HEAD 含 WI5 交付 `45d95cc44`）。

## Goals

- 新建 `docs/testing/test-cases.yaml`（WI2 信封 `test-case-registry/v1`）：现有 45 条全部迁入，每条登记 `id`/`features`/`type`/`automation`/`owner`/`issue`/`status`（id 级别名归信封 `aliases` 区）；`features` 与 test-index 的 `feat` 一致，`owner` = TC 的 MOD。
- 新建 `tools/alloc-test-case.mjs`：只增不改的编号分配器（按模块取现存最大编号 +1，含已 retired），带 `--dry-run` 与 `--self-test`。
- 新建 `tools/check-test-registry.mjs`：信封/语法/唯一性/生命周期/特性引用/issue 语法/legacy alias/test-index 交叉一致性校验 + `--self-test`。
- 改写 `docs/architecture/test-annotation.md`：登记表是 TC 编号唯一分配面，spec 头只引用；无标注仍是合法未登记（报告，不红）；有标注必须已登记。更新 `id-namespaces.md` TC 行。
- 接入 `package.json`（`check:test-registry`、`:self-test`、`alloc-test-case:self-test`）与 `check:traceability`；全量门禁 exit 0。

### Decision 1 — 登记表取代"禁止登记表"裁定，owner doc 整体改写

`test-annotation.md` 的 §5/§6 旧口径（WI-F3）被本 roadmap WI6 明确取代：登记表是 TC 编号的**唯一分配面**，文件头 `tc:` 与 Java `_TC_` 只是**引用**。改写后保留的正确边界：无标注的测试仍是合法未登记状态（C5），由覆盖报告如实列出，不构成结构违规；违规的是"引用了不存在/已 retired 的 TC"。理由：两者并不矛盾——禁止的是"标注与登记双写"，新模型只有登记表一处写入。备选"保留旧口径、登记表仅作旁证"被否：那等于不交付 WI6。

### Decision 2 — 条目 schema 与字段权威

`testCases:` 条目（`registry-schema.md` kind 表中 `test-case-registry/v1` 由 planned 翻为 adopted）：

| 字段 | 必填 | 语义/权威 |
|---|---|---|
| `id` | 是 | `TC-<MOD>-<NNNN>`（`id-namespaces.md` §2 grammar），模块内只增不改 |
| `features` | 是 | 关联 FEAT id 列表（≥1；**有 spec 实现该条目时**必须等于 test-index 中该 TC 的 `feat` 集合，顺序不敏感；无 spec 条目只校验可解析，见 Decision 4） |
| `type` | 是 | `e2e \| unit \| integration` |
| `automation` | 是 | `automated \| manual`（manual 必须有 `rationale`） |
| `owner` | 是 | MOD token（= TC 的 MOD 段；前缀表 20 token） |
| `issue` | 是（可为空列表） | ISSUE id 列表；ISSUE 登记表未交付（WI14）前只校验语法 |
| `status` | 是 | `active \| deprecated \| retired`（三条都保留在 `testCases` 内、都可解析；见 Decision 5 的解析规则） |
| `rationale` | manual 时必填 | 为什么不能自动化 |

字段集合之外禁止额外键（信封保留键除外）。`legacy-alias` **不是条目字段**：id 级别名归信封 `aliases` 区（Decision 5）。理由：roadmap WI6 明列字段；`features` 与 test-index 相等使"两处写法"变成机器一致而不是双写漂移。

### Decision 3 — 分配只增不改，编号不连续合法

`NNN` = 该模块登记表中全部条目（含 deprecated/retired）与信封 `aliases` 中该模块 canonical/别名 id 的最大 4 位编号 + 1；4 位零填充，跨 9999 拒绝分配。不重用、不补空洞、不因删除条目回退。分配器是新编号的唯一写入口（`tools/alloc-test-case.mjs`）；45 条存量迁移是本计划的一次性例外（由执行者脚本完成，不经分配器）。写后按 id 排序（`registry-schema.md` 信封）。理由：C1 身份不变量。

### Decision 4 — test-index 保持生成投影，交叉一致性归校验器

`gen-test-index.mjs` 不改为分配器：它继续从标注生成 `test-index.json`（C2 投影）。`check-test-registry.mjs` 做交叉校验：

- 每条 spec `tc:` 必须解析到 `active` 条目（`retired` → exit 1；`deprecated` → report-only）；
- **有 spec 的条目**：`features` 集合必须等于 spec `feat` 集合（顺序不敏感）；**无 spec 的 `active` 条目**：只校验 features 可解析，并计入 report-only 覆盖缺口（已登记未实现）；**无 spec 的 `deprecated`/`retired` 条目**：不记为覆盖缺口，只计入生命周期计数（它们是有意停用，不是缺口）；
- `owner` = TC 的 MOD 且 ∈ 前缀表；**每个 feature 的 MOD 必须等于 owner**（同模块归属，与 `gen-test-index.mjs:104-105` 既有规则一致；违反 exit 1）；
- Java `_TC_` 类名可还原到登记 id。

理由：一处写入（登记表）、一处投影（test-index）、一处对账（校验器）。

### Decision 5 — 别名唯一承载面是信封 `aliases`；retired 条目保留且可解析

- **别名**：canonical 承载 = `test-cases.yaml` 的信封 `aliases` 区（`registry-schema.md:74`；由共享库校验单向/无环/源不得 active/目标可解析）。`id-ledger.json` 的别名映射是历史记录：账本别名 ⊆ 登记表别名（登记表是唯一分配面，账本只能落后不能超前），Phase 3 有集合比较证明。条目内不设 `legacy-alias`。现有 45 条无别名，首批为空。
- **retired 解析规则**：`active`/`deprecated`/`retired` 条目一律可解析（账本、历史引用、文档）；只有 **spec 标注**要求条目为 `active`（retired=exit 1，deprecated=report-only）。`testCases` 内保留 retired 条目，故本表的 `tombstones` 保持空（与 FEAT 登记表同模型：条目永不物理删除，墓碑区只在登记错误撤销时使用）。
- 理由：C1 身份永久；一个别名事实一个写入者。备选"条目级 legacy-alias 字段"被否：绕过共享库的别名不变量，形成第三承载面。

### Decision 6 — TC 登记表进入 id-lifecycle 解析面；分配入账、退役只改登记状态

`tools/check-id-lifecycle.mjs` 增加 TC 登记表装载（实现在 Phase 2）：TC 的可解析集合 = `test-index.json` 的 TC ∪ `test-cases.yaml` 的 canonical id（含 retired/deprecated）∪ 登记表/账本墓碑与别名；登记表墓碑并入 `registryTombstones`（与 ANN/DOC 同路径）。

- **分配**：新编号随后运行 `node tools/check-id-lifecycle.mjs --update` 入账（分配器只提示，不自行写账本）。
- **退役**：只把登记表条目 `status` 改为 `retired`（并移除/停用其 spec 标注），**不写账本墓碑、不跑 `--retire`**——id 仍是已分配身份且经登记表装载可解析；对仍在登记表内的 TC 使用 `--retire` 会造成「墓碑与 active 重叠」，规范明确禁止，`--retire` 因此对登记表内的 TC 直接拒绝（exit 2），不产生半写状态。

理由：否则「登记表墓碑区落地后登记表优先」（`id-namespaces.md:38`）只是文字，退役 TC 会变成不可解析账本 id。备选「分配器直接写账本」被否：违反 WI1 §5.2「唯一写路径是 check-id-lifecycle」。

## Non-Goals

- 不给 295 个 flux spec 补 `tc:` 头、不改任何测试文件（WI7/WI13）。
- 不建 ISSUE 登记表（WI14），不填 issue 引用（只校验语法）。
- 不建 E2E 运行/录屏/报告（WI10–WI13），不做复杂用例文档模板（WI8）、UC/US 归并（WI9）。
- 不改 `gen-test-index.mjs` 的生成语义，不改 `check-feature-coverage.mjs` 的输入面，不改 kms、模型、Java 业务代码。
- 不重编号现有 45 条 TC，不改任何 spec 头。

## Task Route

- Type: `implementation-only change`（测试登记表 + 分配/校验工具 + owner doc 改写）
- Owner Docs: `docs/architecture/test-annotation.md` · `docs/context/id-namespaces.md` · `docs/architecture/registry-schema.md` · `docs/architecture/feature-coverage.md` · `docs/testing/index.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）无测试登记表方法；`grillme` 输入已细化。实现阶段 `Skill: none`；交付提交阶段 `Skill: git`。

## Infrastructure And Config Prereqs

- 仅 Node.js + `tools/vendor/js-yaml.mjs`；零新依赖、无服务/端口/数据库。
- 回滚：`git checkout -- docs/architecture/test-annotation.md docs/context/id-namespaces.md docs/architecture/registry-schema.md docs/testing/index.md docs/testing/test-index.json docs/testing/feature-coverage.json docs/context/id-ledger.json tools/lib/registry.mjs tools/check-id-lifecycle.mjs package.json docs/logs/2026/12-21.md` 并删除 `docs/testing/test-cases.yaml`、`tools/alloc-test-case.mjs`、`tools/check-test-registry.mjs`。

## Phase 1 — 登记表契约与 45 条迁移

Targets: `docs/testing/test-cases.yaml`, `docs/architecture/test-annotation.md`, `docs/architecture/registry-schema.md`, `tools/lib/registry.mjs`, `docs/context/id-namespaces.md`, `docs/testing/index.md`
Skill: none

- [x] Add: `test-cases.yaml`（信封 `schema: test-case-registry/v1` + `tombstones: []` + `aliases: []` + `testCases`）：45 条从 `test-index.json` 迁移（id、features=`feat`、type=e2e、automation=automated、owner=MOD、issue=[]、status=active；条目无别名字段，别名归信封 `aliases` 区），按 id 排序。
- [x] Add: `test-annotation.md` 整体改写：登记表为唯一分配面、标注只引用、无标注仍合法未登记、分配只增不改、校验器与分配器入口、legacy alias 规则；删除/替换 §5「不建手工测试登记表」与 §6 相应边界声明，并注明取代来源。
- [x] Fix: 把 `registry-schema.md:94` 与 `tools/lib/registry.mjs:35` 中 `test-case-registry/v1` 的 `planned` 翻成 `adopted`（payload `testCases`，entry sort key `id`，family `TC`），不新增重复行。
- [x] Add: `id-namespaces.md` TC 行 Registry/Lifecycle/Tombstone/Consumers 全部更新为登记表 + 投影 + 校验器（Tombstone：`testCases` 内保留 retired 可解析，墓碑区仅登记错误撤销，账本为历史）；`docs/testing/index.md` 增登记表指针。
- [x] Fix: `registry-schema.md` §7.3 的写入口表述：`--normalize` 是通用规范化入口，登记表 owner 工具（如 `alloc-test-case`）经共享库 parse/serialize 写回是合法写路径（Phase 1 一并改）。
- [x] Decision: `docs/architecture/feature-coverage.md` 不改（其输入仍是 test-index 投影；登记表不改变三向对账语义）——在计划中记录 no-change 理由，不留悬空 owner doc。（已核 2026-12-21：feature-coverage 的 tc→feat 映射与登记表 `features` 差异 0，`npm run check:feature-coverage` exit 0。）
- [x] Proof: 迁移等价——旧 test-index 的 45 个 TC id 集合与新登记表 id 集合相等；每条 features 与 test-index feat 相等（脚本逐条比较并记录）。

Exit Criteria:

- [x] 45 条全部在案、无重复、排序正确；`owner` 全部 ∈ 前缀表。
- [x] owner doc 已整体改写（不是加 superseded 注记）：旧 §5/§6 断言不再存在；spec 头 `feat:` 仍作为实现侧标注被保留，并由校验器与登记表强制相等（双向一致，不是双写漂移）。
- [x] 未改任何测试文件与 spec 头。

## Phase 2 — 分配器、校验器与自检

Targets: `tools/alloc-test-case.mjs`, `tools/check-test-registry.mjs`, `tools/check-id-lifecycle.mjs`, `package.json`
Skill: none

- [x] Add: `tools/alloc-test-case.mjs`：参数 `--mod <mod> --features <csv> [--type e2e] [--automation automated] [--issue <csv>] [--rationale <text>] [--dry-run]`；校验 MOD/feature 存在性、字段枚举与同模块归属，按 Decision 3 分配（同时避开信封别名 id）并写回（排序、原子写），成功后提示运行 `check-id-lifecycle --update`；`--self-test` 覆盖：下一个编号取 max+1（含 retired 与别名）、跨模块独立、非法 MOD/feature/枚举/跨模块 feature 拒绝、dry-run 不写盘。
- [x] Add: `tools/check-id-lifecycle.mjs` 的 TC 登记表装载与 `registryTombstones` 合并（Decision 6），`--self-test` 增样例：账本含某 TC 而 test-index 无、但 `test-cases.yaml` 有（retired）→ 不报不可解析；登记表也移除 → 报不可解析。
- [x] Add: `tools/check-test-registry.mjs`（消费 `tools/lib/registry.mjs` 与 `check-id-lifecycle.mjs` 导出的 `parseSpecDoc`/`parsePrefixes`，不得复制第三份 TC 正则）：信封与字段 schema、id 与别名唯一、owner/MOD 一致、features 解析且 MOD=owner、issue 语法、status 枚举与解析规则、test-index 交叉一致性（Decision 4）、report-only 覆盖缺口；`--json`、`--self-test` 故障注入 ≥10 类。
- [x] Add: `package.json` 增 `check:test-registry`、`check:test-registry:self-test`、`alloc-test-case:self-test`，并把前两者接入 `check:traceability`。verify 键与命令映射写进计划：`test-registry`=`npm run check:test-registry`、`test-registry-self-test`=`npm run check:test-registry:self-test`、`allocator-self-test`=`npm run alloc-test-case:self-test`、`traceability`=`npm run check:traceability`、`plan-status`=`node tools/plan-status.mjs --check <本计划>`。
- [x] Proof: `npm run check:test-registry`、`npm run check:test-registry:self-test`、`npm run alloc-test-case:self-test` 全绿；对实仓 exit 0。

Exit Criteria:

- [x] 校验器对实仓 exit 0（45 条全部解析、test-index 全交叉通过）。
- [x] 自检逐类故障被精确抓出（含引用未登记 TC、features 漂移、owner/MOD 不一致、feature MOD≠owner、重复 id、alias 冲突、retired 被 spec 引用、无 spec 条目不误报）。
- [x] 分配器只在显式调用时写盘；`--self-test` 证明不重用编号。

## Phase 3 — 跨工具一致性、全量门禁与收口证据

Targets: `docs/logs/2026/12-21.md`
Skill: git

- [x] Proof: `npm run check:traceability` 全量 exit 0；单跑 `npm run check:test-index`、`npm run check:feature-coverage`、`npm run check:id-lifecycle`、`npm run check:test-registry` 留证据。
- [x] Proof: 三向一致：登记表 45 = test-index 45 = id-ledger TC 45；`check-feature-coverage` 的 tc→feat 映射与登记表 features 一致（差异 report-only 计数为 0）。
- [x] Proof: Decision 6 的解析面由 `check-id-lifecycle --self-test` 的 TC 登记表样例证明（retired 可解析、缺失不可解析）；分配路径由 `alloc-test-case --dry-run` 证明下一个编号且不写盘；`--update` 的并集语义由自检新增的 TC 分配路径样例覆盖（`updateLedger` 只并集新增 TC、不删除既有条目，序列化往返保序）。真实仓库不新增临时 TC。
- [x] Proof: 账本别名 ⊆ 登记表别名（当前均为空集，命令输出两集合与包含关系）。
- [x] Add: 每日开发日志顶部（倒序）收口条目：TC 登记表 45 条、分配器/校验器、owner doc 口径变更、验证状态。
- [x] Follow-up: `## Deferred But Adjudicated` 每条带 owner WI 与重开触发条件。

Exit Criteria:

- [x] `npm run check:traceability` exit 0（全量）。
- [x] 三向计数 45/45/45 在案；生成物无未提交漂移。
- [x] `docs/logs/2026/12-21.md` 有条目；`node tools/plan-status.mjs --check <本计划>` 通过。

## Execution

- Executor: wi6-executor

## Draft Review Record

- dispatch review #review-20261221T2140-2026-12-21-2135-1-wi6-test-case-registry-1-b8d4e207 to wi6-reviewer
- 2026-12-21：iteration 1，共识 reject #review-20261221T2140-2026-12-21-2135-1-wi6-test-case-registry-1-b8d4e207
  - 阻塞：retired 语义与 WI2 信封不变量冲突（Decision 2 :48 / Phase 1 :90 vs `docs/architecture/registry-schema.md:57`、`tools/lib/registry.mjs:110-216`）。条目保留在 `testCases` 又进 `tombstones` 会 active/墓碑重叠；不进墓碑则「墓碑终态」不成立。另 `deprecated` 不在 `docs/context/id-namespaces.md:38` 生命周期中，可解析性未定义。
  - 阻塞：alias 三处承载无优先级（条目 `legacy-alias` :49、信封 `aliases` :90、id-ledger 别名 :64）。`docs/architecture/registry-schema.md:74` 规定 id 级别名进登记表 `aliases`；共享库只校验信封别名（`tools/lib/registry.mjs:154-216`），条目字段会绕过环/目标/源 active 不变量。
  - 阻塞：retired / 新分配 TC 未接入 id-ledger 与 `check-id-lifecycle`。`tools/check-id-lifecycle.mjs:632,642,648` 只合并 ANN/DOC 登记表墓碑，TC active 集仍来自 test-index（:667，`validateTests` :401-435）；登记表墓碑优先（`docs/context/id-namespaces.md:38`）未交付，退役仍需双写账本。
  - 阻塞：无 spec 条目与跨模块 features 的交叉校验语义未定义（Decision 4 :60）。`features == spec feat` 对 retired/无实现条目不成立；`owner = MOD` 是恒真式且不约束 feature 前缀（`tools/gen-test-index.mjs:104-105` 只约束已标注 spec），仅登记条目可 `TC-SAL-*` 携 FIN 特性而通过。
  - 阻塞：Phase 1 的登记面增量描述与实仓不符。`docs/architecture/registry-schema.md:94` 行已存在（planned）、`tools/lib/registry.mjs:35` KINDS 仍 planned、`docs/context/id-namespaces.md:38` 已写 test-cases.yaml/check-test-registry；:92 说「增加行」但未说 planned→adopted 与 KINDS 同步，冷启动会重复加行或漏翻转。
  - 非阻塞：Decision 1 :34「只有登记表一处写入」与 :43/:52 的 features 双载体不一致；`docs/architecture/test-annotation.md:81` 的 WI-F3 理由需在改写中正面处理剩余 feat 双写。
  - 非阻塞：:83 回滚清单漏 `docs/testing/index.md` 与（若翻转）`tools/lib/registry.mjs`、`docs/context/id-ledger.json`。
  - 非阻塞：verify 键（test-registry / test-registry-self-test / allocator-self-test）未映射到具体命令；:99 允许「superseded 注记」而 :18 要求必须改写旧断言，两处口径不一致。

- dispatch review #review-20261221T2200-2026-12-21-2135-1-wi6-test-case-registry-2-d9a3f14b to wi6-reviewer
- 2026-12-21：iteration 2，共识 reject #review-20261221T2200-2026-12-21-2135-1-wi6-test-case-registry-2-d9a3f14b
  - 阻塞：Decision 6（:76）要求修改 `tools/check-id-lifecycle.mjs`，但 Phase 1/2/3 的 Targets（:99/:117/:133）与 checklist 都没有该文件或对应步骤；Phase 3 :138 的 `/tmp` 证明没有实现任务承接，回滚 :95 却已列该文件。
  - 阻塞：退役模型仍不自洽。Decision 5（:71）称 active/deprecated/retired 全可解析且 `tombstones` 恒空；Decision 6（:76）又称并入登记表墓碑、退役后跑 `--update`。若用 `--retire` 写账本墓碑，`tools/check-id-lifecycle.mjs:574-620` 的 `checkIdentity` 会因 registry canonical 在 active 集而报「墓碑与 active 重叠」；若只 `--update`，已入账 id 无变化，且 `id-namespaces.md:38` 的 Tombstone 列（「登记表优先」）未被 :105（只改 Registry/Lifecycle/Consumers）更新。
  - 阻塞：分配器写路径未与 `docs/architecture/registry-schema.md` §7.3「`--normalize` 是唯一文件写入口」调和；:120 只写「排序、原子写」，未说复用共享库序列化/归一化还是修订该规则。
  - 非阻塞：Decision 2 :38 仍说「kind 表新增」，与 :20/:104「翻转既有行」矛盾；Goals :26 仍要求条目登记 `legacy-alias`，与 :51/:70 删除该字段矛盾；Deferred :188 仍称其承载能力就绪。
  - 非阻塞：:70 的 id-ledger 别名「一致（子集关系）」未定义方向，也无校验步骤/证明；:62 把无 spec 的 retired/deprecated 条目计入「已登记未实现」覆盖缺口，与 :128「不误报」有张力。
  - 非阻塞：:138 的 `/tmp` 证明未给机制；`check-id-lifecycle` 的 rootDir 由工具位置决定，需要 git worktree 或整仓副本才能跑临时副本。

- dispatch review #review-20261221T2220-2026-12-21-2135-1-wi6-test-case-registry-3-0c5e8b29 to wi6-reviewer
- 2026-12-21：iteration 3，共识 pass #review-20261221T2220-2026-12-21-2135-1-wi6-test-case-registry-3-0c5e8b29

## Verification

- payload a5672746f56583fb42f387fb0aac9c3ef661b4a15cfe8c4aedd2ff6bc24eaa61 base=45d95cc44d1bf23594395d9eb6fed435a4232573 paths=["docs/context/id-namespaces.md","docs/architecture/registry-schema.md","docs/architecture/test-annotation.md","docs/logs/2026/12-21.md","docs/plans/knowledge-evidence-traceability/2026-12-21-2135-1-wi6-test-case-registry.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","docs/testing/index.md","docs/testing/test-cases.yaml","package.json","tools/alloc-test-case.mjs","tools/check-id-lifecycle.mjs","tools/check-test-registry.mjs","tools/lib/registry.mjs"]
- pass test-registry 20261221T2215 exit=0 payload=a5672746f56583fb42f387fb0aac9c3ef661b4a15cfe8c4aedd2ff6bc24eaa61
- pass test-registry-self-test 20261221T2215 exit=0 payload=a5672746f56583fb42f387fb0aac9c3ef661b4a15cfe8c4aedd2ff6bc24eaa61
- pass allocator-self-test 20261221T2215 exit=0 payload=a5672746f56583fb42f387fb0aac9c3ef661b4a15cfe8c4aedd2ff6bc24eaa61
- pass traceability 20261221T2215 exit=0 payload=a5672746f56583fb42f387fb0aac9c3ef661b4a15cfe8c4aedd2ff6bc24eaa61
- pass plan-status 20261221T2215 exit=0 payload=a5672746f56583fb42f387fb0aac9c3ef661b4a15cfe8c4aedd2ff6bc24eaa61

## Closure

- dispatch audit #audit-20261221T2225-2026-12-21-2135-1-wi6-test-case-registry-1-5f0a2d68 to wi6-auditor
- accepted #audit-20261221T2225-2026-12-21-2135-1-wi6-test-case-registry-1-5f0a2d68: 45 条登记表/投影/账本三向一致（0 差异），6 项门禁复跑全绿，owner-doc 旧断言已整体改写，交付路径无越界，快照重算一致；sample=20 disagreements=0 rate=0.0% payload=a5672746f56583fb42f387fb0aac9c3ef661b4a15cfe8c4aedd2ff6bc24eaa61 ownership=whole-files

## Deferred But Adjudicated

### 295 个 flux spec 未标注、Java 测试 0 条 TC

- Classification: `watch-only residual`
- Why Not Blocking Closure: 无标注是合法未登记状态（C5），由覆盖报告列出；存量回溯与注解协议是 WI7 的交付范围。
- Successor Required: `yes`（WI7）
- Reopen Trigger: WI7 启动时。

### issue 字段无登记表可解析

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: ISSUE 登记表由 WI14 交付；本 WI 只校验 ISSUE 引用语法，不虚构 issue。
- Successor Required: `yes`（WI14）
- Reopen Trigger: WI14 登记表落地时。

### legacy 短格式 TC（如三位示例）

- Classification: `watch-only residual`
- Why Not Blocking Closure: 实仓没有三位 TC；若历史文档再出现，登记表信封的 `aliases` 承载能力已就绪，迁移需身份裁决。
- Successor Required: `no`
- Reopen Trigger: 出现无法解析的 TC 引用时。
