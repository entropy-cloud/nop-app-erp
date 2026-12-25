---
status: active
mission: knowledge-evidence-traceability
work-item: M3-WI9
verify: [use-case-refs, use-case-refs-self-test, id-check, traceability, plan-status]
---

# 2026-12-22-0700-1 WI9 UC/US 遗产归并与引用完整性

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M3 WI9（保留既有 UC/US 编号不重排，建立到 FEAT/TC 的 crosswalk，修正未定义引用、错误命名空间与孤儿用例；旧编号只 deprecated 不删除）
> Related: `docs/design/use-case-authoring-guide.md`（UC owner）· `docs/context/id-namespaces.md`（UC/US 族、legacy 别名表）· `docs/requirements/2026-09-22-erp-user-stories.md`（US 定义表）· `tools/use-case-map.cjs` · `docs/testing/test-cases.yaml`

## Current Baseline

以 2026-12-22 实仓扫描为准（命令可复跑）：

- **UC 定义面**：19 份 `docs/design/*/use-cases.md` 共 199 个 `## UC-…` 定义（无重复）。scope token 20 个：17 个直接是前缀表 token 大写（APS/AST/B2B/CT/CRM/CS/DRP/FIN/HR/INV/LOG/MFG/MD/PRJ/PUR/QA/SAL），3 个 legacy：`MAIN`（mnt）、`SYS`（notify）、`L10N`（0 定义，指南提到）；`MD` 与前缀表 `md` 是大小写别名（合法）。
- **US 定义面**：`docs/requirements/2026-09-22-erp-user-stories.md` 表 53 行；docs 全文 54 处 id（`US-PL-06` 另在正文）；无未定义 US 引用。
- **引用完整性（实测）**：UC 引用（docs + 菜单）并集 203 个 token，未定义 6 个：`UC-02-03`、`UC-05-07`、`UC-11-15`（审计历史文档中的旧编号，非活引用）；`UC-CS-0`（grep 截断伪影，见 Phase 1 复核）；`UC-PUR-09`（菜单 `pur-dashboard-main`/`pur-three-way-match` 引用，定义只到 08——真实缺陷）；`US-IV-05`（菜单 `pda-stock-take` 引用 US 族，US 无菜单语义——命名空间错误）。
- **孤儿用例**：`tools/use-case-map.cjs --coverage` 报 3 个无菜单引用用例：`UC-LOG-04/05/06`。
- **无 crosswalk**：`docs/testing/use-case-crosswalk.yaml` 与 `tools/check-use-case-refs.mjs` 不存在；UC↔FEAT 关系只隐含在 features 登记表 owner-doc 与 WI8 cases 的 TC 里；US↔UC/FEAT 无任何映射。
- **`id-namespaces.md` §3 legacy 表已登记** token 级别名（`MAIN→mnt`、`MD→md`、`SYS→notify`、US 缩写 12 个），标注 resolved/crosswalk-pending（WI9）。
- **门禁基线**：`npm run check:traceability` exit 0（HEAD 含 WI8 交付 `2a3ef3f31`）。

## Goals

- 新建 `docs/testing/use-case-crosswalk.yaml`（`use-case-crosswalk/v1`）：199 个 UC + 53 个 US 全量登记，每条 `id`/`domain`/`features`/`tcs`/`menu-refs`/`status`；US→FEAT 与 UC→FEAT 映射补齐；UC 与 TC 的互链（双向核对 TC 登记/用例文档）；US→UC/TC 桥（有对应关系才写，无则 `none` + 理由）。
- 新建 `tools/check-use-case-refs.mjs`：定义/引用完整性（未定义引用、错误命名空间、孤儿用例）、crosswalk 全覆盖与双向一致（菜单引用、features 反向）、`_candidates`/`registry` 等来源核对；report-only 与阻塞边界分明。
- 修正真实缺陷：菜单 `UC-PUR-09`×2（改为指向实际存在的用例或删除）、菜单 `US-IV-05`（US 不入菜单命名空间；删除该 token）、孤儿 `UC-LOG-04/05/06`（登记菜单引用或记 `orphan-accepted` + 理由）。
- legacy alias 表（`id-namespaces.md` §3）的 crosswalk-pending 行转 resolved。
- 全量 `npm run check:traceability` exit 0。

### Decision 1 — crosswalk 是引用与关系的登记表，不是第二定义面

UC 的定义仍在 `use-cases.md`，US 定义仍在 user-stories 表；crosswalk 只登记**关系**（domain、features、tcs、menu-refs）与**状态**（active/orphan-accepted 等）。理由：单一事实写入者；定义面已由 `id-namespaces` 指定。备选"crosswalk 承载定义"被否：双写必然漂移。

### Decision 2 — 缺陷修正只动活引用，历史文档不改

- `UC-PUR-09`：采购概览菜单实际服务的是"采购概览/三单匹配联查"页面。处理：`pur-dashboard-main` 改引 `UC-PUR-02`（三单匹配的联查入口）+ 新增孤儿处理；`pur-three-way-match` 改引 `UC-PUR-02`。执行时以页面真实语义为准逐个裁决并在计划记录（若语义确属新用例，则按 `use-case-authoring-guide.md` 分配 `UC-PUR-09` 定义并写入 use-cases.md——**优先采此路**：采购概览仪表盘确无既有 UC，新定义比错引更诚实）。
- `US-IV-05`：从菜单删除（US 是需求侧故事，不是菜单能力）；如该菜单需要用例引用，指向实际 UC（盘点扫码 → `UC-INV-05` 已在）。
- `UC-LOG-04/05/06`：若菜单确无对应页面，登记 `status: orphan-accepted` + reason + closing-condition；不得删除定义。
- `UC-02-03` 等：只在审计历史文档中出现，不属活引用面；check 的引用扫描范围限定活引用（`app:useCases`、`docs/testing/`、`docs/design/**` 正文、WI8 cases），`docs/audits/`、`docs/plans/`、`docs/analysis/` 等历史面豁免（report-only 计数）。
- 理由：修正活缺陷，不篡改已发生历史（C7）。

### Decision 3 — crosswalk 的 features 是"文档指向的特性"并集，与登记表 owner-doc 反向核对

每条 UC 的 `features` 取其定义正文与所属域 README/机制文档明确指向的已登记 FEAT（执行者裁决，记录依据）；校验器强制 `crosswalk.features ⊇ reverse(features.yaml owner-doc → 该 UC 所在域文档)` 的对应关系（与 WI3 doc-registry 同一机制：owner-doc 指向 use-cases.md 的特性必须出现在该文档至少一条 UC 的 features 里）。US 的 `features` 取差距分析/正文中明确指向的特性，可为空 + `note`。理由：反向不变量让"两次写入"机器一致；US 多为调研性故事，允许空。

### Decision 4 — TC 互链只写既有关系，不新增用例文档

`UC.tcs` 取自 `docs/testing/cases/*.test-cases.md` 的 TC（其登记表 `features` 已含该 UC 所属特性）与菜单引用面；`TC`→`UC` 不反向写进登记表（TC 登记 schema 无 UC 字段，避免 WI6 schema 变更）。校验器做单向核对：crosswalk 里出现的 TC 必须已登记。理由：不扩 WI6 schema；TC↔UC 桥通过 crosswalk 单点可见。

### Decision 5 — US→UC/TC 桥是显式映射，允许 `none`

US 条目可选 `ucs` / `tcs` 字段；仅有真实对应时填写（如 `US-IV-05` → `UC-INV-05`），无对应写 `none` + `note`（一句话，如"调研性故事，本实现不落地"）。理由：53 个 US 大多未在本实现落地，强行全桥会虚构关系。

## Non-Goals

- 不重排/重编号/删除任何 UC 或 US；不改 199 个 UC 定义内容（唯一例外：`UC-PUR-09` 若按 Decision 2 新定义，是**新增**定义）。
- 不改 features 登记表、TC 登记表 schema、WI8 用例文档内容。
- 不改 `use-case-map.cjs`（保留作人读工具；新校验器独立实现机器口径并在文档中说明分工）。
- 不做 E2E/录屏/ISSUE（WI10+）；不做文档规范化（WI17）。
- 不改 kms、模型、Java 业务代码。

## Task Route

- Type: `implementation-only change`（crosswalk 登记 + 校验工具 + 少量菜单/文档修正）
- Owner Docs: `docs/design/use-case-authoring-guide.md` · `docs/context/id-namespaces.md` · `docs/requirements/2026-09-22-erp-user-stories.md` · `docs/testing/index.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）无用例归并方法；`grillme` 输入已细化。实现阶段 `Skill: none`；交付提交阶段 `Skill: git`。

## Infrastructure And Config Prereqs

- 仅 Node.js + `tools/vendor/js-yaml.mjs`；零新依赖。
- 回滚：`git checkout -- module-*/erp-*-web/**/auth/*.action-auth.xml docs/context/id-namespaces.md docs/design/use-case-authoring-guide.md docs/testing/index.md docs/architecture/registry-schema.md docs/architecture/test-annotation.md docs/context/id-ledger.json docs/logs/2026/12-22.md docs/design/purchase/use-cases.md tools/lib/registry.mjs package.json` 并删除 `docs/testing/use-case-crosswalk.yaml`、`tools/check-use-case-refs.mjs`。

## Phase 1 — 活引用面实测与缺陷修正

Targets: `module-purchase/erp-pur-web/**/auth/erp-pur.action-auth.xml`, `module-inventory/erp-inv-web/**/auth/erp-inv.action-auth.xml`, `module-logistics/**`（按需）, `docs/design/purchase/use-cases.md`, `docs/context/id-namespaces.md`
Skill: none

- [x] Add: 实测活引用面（`app:useCases` 全量 + `docs/design/**` 正文 + `docs/testing/cases`），产出引用清单与缺陷裁决：`UC-PUR-09` 两处菜单按 Decision 2 处理；`US-IV-05` 从菜单移除；`UC-LOG-04/05/06` 孤儿裁决。全部改动逐条记录。
- [x] Add: `UC-PUR-09` 若新增定义，写入 `docs/design/purchase/use-cases.md`（`## UC-PUR-09 采购概览`，四段结构），并同步 `check-doc-registry --sync-features`（如涉及）。
- [x] Add: `id-namespaces.md` §3 的 crosswalk-pending 行（b2b 三位、WI legacy label、US OP/PL）转 resolved 或注明由本 crosswalk 承载。
- [x] Proof: `tools/use-case-map.cjs --coverage` 的未定义引用与孤儿计数按裁决归零或有据；菜单 XML `xmllint --noout` exit 0。

缺陷裁决逐条记录（活引用面实测，2026-12-22）：

- `pur-dashboard-main`（采购概览，`/erp/pur/pages/dashboard/main.page.yaml`）：页面实况 = KPI 卡 + 趋势图 + TOP10 供应商 + 三单匹配差异预警 + 应付超期预警（`ErpPurDashboard__*` 聚合查询），**无既有 UC 承载**。按 Decision 2 优先路径**新增 `UC-PUR-09 采购概览(看板)` 定义**（写入 `docs/design/purchase/use-cases.md`，四段结构），菜单保留 `UC-PUR-09`。
- `pur-three-way-match`（三单匹配联查，`three-way-match.page.yaml`）：页面实况 = 差异预警 + PO/Receive/Invoice 三表按供应商并列联查，语义 = **既有 `UC-PUR-02 三单匹配`**。菜单改引 `UC-PUR-02`（`UC-PUR-02` 菜单引用由 3 → 4 处）。
- `US-IV-05`：从菜单 `pda-stock-take` 移除（`app:useCases="UC-INV-05"`，盘点扫码本就承载 `UC-INV-05`）；US 不入菜单命名空间。
- 孤儿用例：`UC-LOG-04/05/06`（logistics 菜单均为 CRUD 维护页）登记 `orphan-accepted` + reason + closingCondition；**扩大扫描面（含 notify）后 `UC-SYS-01..07` 亦无 `app:useCases` 关联**（notify 菜单按权限组织，不属计划点名的 3 个，为诚实计数补登记 7 个 `orphan-accepted`），共 10 个，定义零删除、菜单零改动。
- `UC-CS-0` 复核：活引用面（design/testing 正文 + 菜单）无该 token，确系基线 grep 截断伪影。
- `UC-02-03`/`UC-05-07`/`UC-11-15`：仅存于历史面；本 check 的历史面扫描（audits/plans/analysis/retrospectives）实测 10630 处引用 / 200 个唯一 token / 未定义 0 个，全部 report-only。
- `check-doc-registry --sync-features` 不涉及：无 feature owner-doc 指向 `docs/design/purchase/use-cases.md`。
- 证据：`erp-pur.action-auth.xml`、`erp-inv.action-auth.xml` `xmllint --noout` exit 0；`tools/use-case-map.cjs --coverage` 悬空引用 3 处 → 0；`check-id-lifecycle --update` 后账本含 `UC-PUR-09`（UC 登记面 199 → 200），`check-id-lifecycle` exit 0。

Exit Criteria:

- [x] 活引用面零未定义引用；每个菜单 token 可解析到 UC 定义。
- [x] 孤儿用例全部有 menu-ref 或 orphan-accepted 记录。
- [x] 历史文档零改动；`xmllint` 全绿。

## Phase 2 — crosswalk 登记表与校验器

Targets: `docs/testing/use-case-crosswalk.yaml`, `tools/check-use-case-refs.mjs`, `docs/testing/index.md`, `docs/architecture/registry-schema.md`, `docs/architecture/test-annotation.md`
Skill: none

- [x] Add: crosswalk（`use-case-crosswalk/v1`）：`useCases`（199+新增，字段 `id`/`domain`/`features`/`tcs`/`menus`/`status`）与 `userStories`（53 条，`id`/`features`/`ucs`/`tcs`/`note`）；按 id 排序。
- [x] Add: `check-use-case-refs.mjs`：定义面解析（19 份 use-cases.md + US 表）、活引用扫描（Decision 2 范围）、未定义/错命名空间/孤儿检测、crosswalk 全覆盖与反向一致（features⊇owner-doc 反向、menus 与 action-auth 一致、tcs 已登记）、US 桥合法性；report-only（历史面豁免计数、US none 计数）与阻塞边界；`--json`、`--self-test`（≥10 类故障注入）。
- [x] Add: `registry-schema.md` kind 表登记（`use-case-crosswalk/v1`）；`docs/testing/index.md` 与 `test-annotation.md` §7 指针同步。
- [x] Proof: `npm run check:use-case-refs`、`:self-test` 全绿；对实仓 exit 0。

交付口径（与 WI2 预登记的偏离，per registry-schema §6 "由所属 WI 定稿"）：

- payload 键定稿为 `useCases` + `userStories` 两个列表（WI2 预登记为单键 `crosswalk`）：UC/US 两族关系登记分离更利于按族追加墓碑/别名；`tools/lib/registry.mjs` KINDS 与 `registry-schema.md` §6 同步改 adopted，`check:registry-lib:self-test` 绿。
- crosswalk 规模：useCases 200（199 存量 + `UC-PUR-09`）/ userStories 53；两列表均按 id code-unit 升序、无重复。
- `useCases.features`：正文 FEAT 提取（3 条命中）+ 执行者裁决补登 3 条反向不变量补登：`APS-ATP-004→UC-APS-05`（owner-doc 即本文档、标题/验收一致）、`MD-DASHBOARD-001→UC-MD-07`（acceptance 逐字引用 UC-MD-07）、`SAL-PRICE-009→UC-SAL-11`（owner-doc 即本文档、标题一致）；`SAL-USECASE-007`（deprecated，owner-doc 同文档）按裁决豁免通道不进不变量。
- `useCases.tcs`（Decision 4 单向）：同线共现规则（cases 文档映射行 + 登记表 rationale）+ 特性交集 → 4 条：`UC-PUR-03→TC-PUR-0001`、`UC-PUR-05→TC-PUR-0002`、`UC-PUR-06→TC-PUR-0003`、`UC-PUR-08→TC-PUR-0004`。
- `menus`：与活引用 `app:useCases` 精确一致（190 个 UC 有活菜单引用，含 `UC-PUR-09`）。
- `status`：active 190 / orphan-accepted 10（各带 reason + closingCondition）。
- `userStories`：`domain` 逐条归一（`US-OP-01→ast`、`US-OP-02→mnt`、`US-OP-03→prj`、`US-PL-*→common`，承载 §3 OP/PL resolved）；`US-IV-05` 桥 `UC-INV-05` + `TC-INV-0009`，其余 52 条 `ucs/tcs: none` + 统一 note（Decision 5）。
- 自测：16 类故障注入全部精确抓出 + 绿色 fixture 零误报（≥10 达标）。

Exit Criteria:

- [x] crosswalk 199(+1)/53 全覆盖，无重复 id，排序正确。
- [x] 校验器逐类故障被精确抓出；绿色 fixture 零误报。
- [x] report-only 与阻塞边界如实（历史面不计入）。

## Phase 3 — 门禁接线、账本与收口

Targets: `package.json`, `docs/logs/2026/12-21.md`
Skill: git

- [x] Add: `package.json` 增 `check:use-case-refs`、`check:use-case-refs:self-test`，接入 `check:traceability`。
- [x] Proof: `npm run check:traceability` 全量 exit 0；单跑 `check:use-case-refs`、`:self-test`、`check:id-lifecycle`、`check:test-registry`、`check:doc-registry` 留证据。
- [x] Add: 每日开发日志顶部收口条目：crosswalk 规模、缺陷修正清单（UC-PUR-09 新定义、US-IV-05 移除、孤儿裁决）、验证状态（日志文件按 reviewer 注 3 记入 `docs/logs/2026/12-22.md`，非计划的 12-21）。
- [x] Follow-up: `## Deferred But Adjudicated` 每条带 owner 与重开触发。

Exit Criteria:

- [x] `npm run check:traceability` exit 0（全量）。
- [x] `docs/logs/2026/12-22.md` 有条目（reviewer 注 3 修正日期）；`node tools/plan-status.mjs --check <本计划>` 通过。

## Execution

- Executor: wi9-executor

## Draft Review Record

- dispatch review #review-20261222T0710-2026-12-22-0700-1-wi9-use-case-crosswalk-1-9c4d2e8a to wi9-reviewer
- 2026-12-22：iteration 1，共识 pass #review-20261222T0710-2026-12-22-0700-1-wi9-use-case-crosswalk-1-9c4d2e8a

## Verification

- payload c4c89ec9b764c09448d8fe7da14ce95549bac437fab091c5bda0b49bf11ea2e1 base=2a3ef3f31bcf240362a9b5250497d3353bfdf922 paths=["docs/context/id-ledger.json","docs/context/id-namespaces.md","docs/design/purchase/use-cases.md","docs/architecture/registry-schema.md","docs/architecture/test-annotation.md","docs/logs/2026/12-22.md","docs/plans/knowledge-evidence-traceability/2026-12-22-0700-1-wi9-use-case-crosswalk.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","docs/testing/index.md","docs/testing/use-case-crosswalk.yaml","module-inventory/erp-inv-web/src/main/resources/_vfs/erp/inv/auth/erp-inv.action-auth.xml","module-purchase/erp-pur-web/src/main/resources/_vfs/erp/pur/auth/erp-pur.action-auth.xml","package.json","tools/check-use-case-refs.mjs","tools/lib/registry.mjs"]
- pass use-case-refs 20261222T0758 exit=0 payload=c4c89ec9b764c09448d8fe7da14ce95549bac437fab091c5bda0b49bf11ea2e1
- pass use-case-refs-self-test 20261222T0758 exit=0 payload=c4c89ec9b764c09448d8fe7da14ce95549bac437fab091c5bda0b49bf11ea2e1
- pass id-check 20261222T0758 exit=0 payload=c4c89ec9b764c09448d8fe7da14ce95549bac437fab091c5bda0b49bf11ea2e1
- pass traceability 20261222T0758 exit=0 payload=c4c89ec9b764c09448d8fe7da14ce95549bac437fab091c5bda0b49bf11ea2e1
- pass plan-status 20261222T0758 exit=0 payload=c4c89ec9b764c09448d8fe7da14ce95549bac437fab091c5bda0b49bf11ea2e1

## Closure

- dispatch audit #audit-20261222T0805-2026-12-22-0700-1-wi9-use-case-crosswalk-1-b6e1f240 to wi9-auditor
- accepted #audit-20261222T0805-2026-12-22-0700-1-wi9-use-case-crosswalk-1-b6e1f240: live-repo re-audit all green — crosswalk 200 UC (199+UC-PUR-09 four-section def in purchase use-cases.md) / 53 US sorted unique envelope valid; features superset holds (3 accepted owner-doc→use-cases feats APS-ATP-004/MD-DASHBOARD-001/SAL-PRICE-009 present, SAL-USECASE-007 deprecated exempt); tcs=TC-PUR-0001..0004 registered; menus bidirectional-consistent (190 tokens, scratch UC-PUR-99 probe exit 1 both ways); US-IV-05 removed from pda-stock-take, pur-three-way-match→UC-PUR-02, xmllint green; 10 orphan-accepted with reason+closingCondition; checker reuses registry lib (16 self-test classes, exit-1 on violation confirmed); deviations (useCases+userStories keys, orphan 10, US domain field) documented and consistent with registry-schema §6 — accepted; all 7 gates exit 0, snapshot recomputed = c4c89ec9…2e1, roadmap unticked, plan fully ticked payload=c4c89ec9b764c09448d8fe7da14ce95549bac437fab091c5bda0b49bf11ea2e1 ownership=whole-files

## Deferred But Adjudicated

### US→UC/TC 桥的长期维护

- Classification: `watch-only residual`
- Why Not Blocking Closure: 53 个 US 多为调研性故事，本 WI 只桥接真实对应（Decision 5）；新 US 落地时的桥接是增量登记动作。
- Successor Required: `no`
- Reopen Trigger: 新增 US 定义或某 US 落地为特性时。

### use-case-map.cjs 与新校验器分工

- Classification: `optimization candidate`
- Why Not Blocking Closure: 人读报告工具保留；机器门禁由 `check-use-case-refs` 承担。合并属重构优化，无行为收益。
- Successor Required: `no`
- Reopen Trigger: 两工具口径漂移被检出时。
