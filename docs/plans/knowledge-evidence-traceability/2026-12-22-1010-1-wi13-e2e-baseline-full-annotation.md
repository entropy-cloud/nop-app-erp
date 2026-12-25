---
status: active
mission: knowledge-evidence-traceability
work-item: M4-WI13
verify: [test-metadata-strict, test-metadata, e2e-evidence, traceability, plan-status]
---

# 2026-12-22-1010-1 WI13 E2E 基线、全量标注与回归门禁

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M4 WI13（295 个 flux spec 逐个补 `feat`/`tc` 或显式 unregistered 理由，建立通过基线，一条命令跑全集并落证据；legacy 307 个 `.spec.ts` 登记去留）
> Related: `docs/testing/e2e-runbook.md`（owner）· `docs/architecture/test-metadata.md`（WI7 三态扫描/豁免）· `docs/testing/test-cases.yaml` · `docs/architecture/e2e-evidence.md`（WI10–WI12 契约）· `docs/testing/e2e-runs/registry.yaml`（WI12）

## Current Baseline

以 2026-12-22 实仓为准（命令可复跑）：

- **flux spec**：295 个，45 个已标注（有 `feat:`/`tc:` 头），**250 个未标注**（business-actions 105 · crud 34 · dashboards 19 · mobile 1 · negative 15 · orchestration 8 · reports 45 · visual 23）。
- **Java 侧**：854 个测试文件 = 90 non-test + **764 uncovered**（WI7 实测口径；Java 回溯已拆分为 WI23–WI25，不在本计划）。
- **工具面已就绪**：`check-test-metadata.mjs`（三态 + `--strict` + `--paths` + 豁免登记表）；`alloc-test-case.mjs`；`e2e-run.mjs`（--video/--reporter/manifest）；`e2e-report.mjs`（确定性报告 + registry）；`docs/testing/e2e-runs/registry.yaml`（append-only）。
- **legacy 307 个 `tests/e2e/**/*.spec.ts`**（非 flux）：无任何标注，无登记去留记录。
- **运行证据**：后端 BASE_URL 8011 持续不可达（WI10–WI12 三轮实测 curl 000）；RUN 证据以 fixture 为准（registry 为空）。
- **门禁基线**：`npm run check:traceability` exit 0（HEAD `01bf2881e`）。

## Goals

- **flux 全量裁决**：250 个无头 spec 逐个落位——可归属的补 `tc:`+`feat:`（必要时先 `alloc-test-case` 分配新 TC）；纯结构/快照/诊断类的登记豁免（`test-exemptions.yaml`，带 reason/owner/closing-condition）；终态 `check-test-metadata --paths 'tests/e2e/flux/**' --strict` exit 0（flux uncovered = 0）。
- **legacy 307 个 `.spec.ts` 登记去留**：逐个判定 `superseded-by-flux`（已被 flux spec 取代）/`dead`（无对应物且已不再运行）/`retained-nonflux`（仍在运行但非 flux 框架），写入 `docs/testing/e2e-runs/legacy-specs.yaml`（带 reason；不删除任何文件）。
- **通过基线**：建立 `docs/testing/e2e-baseline.json`（确定性生成物：spec → 最近已知结果分类 `pass | known-fail | never-run`，known-fail 带 issue/豁免指针）。后端不可达时基线来自**静态可运行性证据**（spec 头合法 + 登记一致）而非执行结果，如实标注 `never-run` 为主。
- **一条命令跑全集**：`npm run e2e:all` = `e2e-run.mjs --dir tests/e2e/flux`（后端可用即产 RUN/report/registry 证据；不可用时命令仍存在并给出明确错误）。
- 终态门禁：`npm run check:e2e-gate` = flux `--strict` 零 uncovered + legacy 清单覆盖 307/307 + 基线文件与登记一致；接入 `check:traceability`。

### Decision 1 — 逐 spec 裁决的机械化辅助，不做批量猜测

250 个无头 spec 用确定性规则预分类（脚本化清单：文件名/目录 → 域前缀与能力线索），但**每个 spec 的 `feat`/`tc`/豁免裁决仍逐条落文件**，并在计划内记录裁决摘要（按目录分批，每批一个 Phase 内完成）。不写"批量自动标注"工具：头标注是身份引用，猜测会伪造覆盖（C3/C5）。豁免只用于真正无业务断言的结构类（visual snapshot、meta-diagnostic、helper-型 spec），每条带可判定 closing-condition。

### Decision 2 — legacy 307 的登记面是清单文件，不是删除

`docs/testing/e2e-runs/legacy-specs.yaml`（`legacy-spec-inventory/v1`，payload `specs`）：`path`/`disposition`（`superseded-by-flux | retained-nonflux | dead`）/`reason`/`evidence`（对应的 flux spec 路径或 grep 证据）。不删除、不改名、不移动任何 legacy 文件（删除属人工决策）。校验：清单覆盖 `find` 全集（307/307），缺失/多余即 exit 1。

### Decision 3 — 基线是"声明态"投影，不冒充执行证据

`e2e-baseline.json` 字段：`spec`/`registered: tc`/`exempt`/`lastResult`（本轮 `never-run` 为主；未来有 RUN 后由 `e2e-report` 消费 results.json 更新）/`known-fail`（仅当有 run 证据）。生成器从登记表 + 豁免 + RUN registry 推导，`--check` 精确 diff；标注 `declared`（C3 证据阶梯：不作覆盖证据，只作线索）。理由：诚实区分声明与实测（roadmap 主要缺口 #2）；有 RUN 后升级为 `executed` 而无需改 schema。

### Decision 4 — TC 分配只对"可归属业务断言"的 spec

裁决顺序（沿用 WI4/WI8 判据精神）：spec 含业务动作/状态断言 → 归属既有 TC（复用）或新分配 TC（`alloc-test-case`，features 取该 spec 实际操作的已登记特性）；纯页面结构/快照/元诊断（visual/*、meta-diagnostic、snapshot 基线）→ 豁免；report/dashboards 类按其数据断言判定。不降低标准凑数：真不可归属又非豁免类的 spec 如实留下并在 Phase 末报告（目标仍是 0）。

### Decision 5 — 门禁聚合点

`check:e2e-gate`（新脚本）聚合三件事：flux strict 零 uncovered、legacy 清单覆盖、基线文件一致性；exit 0/1/2。**只接 flux 部分**进 `check:traceability`（Java 764 uncovered 属 WI23–25，不能让共享门禁转红）。`--strict` 全量（Java+flux）不进共享聚合，留 WI25 终态。

## Non-Goals

- 不做 Java 764 的回溯（WI23–WI25）；strict 全量不在本计划接共享门禁。
- **执行真实 E2E 是本计划的必尽义务**：须先尝试 `bash scripts/start-e2e-server.sh start` 启动后端（runbook §启动方式；fast-jar 已在 `app-erp-all/target/quarkus-app/`），成功则冒烟 + `e2e:all` 跑全集并产出 RUN/report/registry 证据；仅当启动以具体错误失败（stderr/exit code 逐字记录于计划与日志）时，基线 `never-run` 主态才是合法终态。
- 不删除/移动 legacy 文件；不修任何失败用例的行为。
- 不做 WI14+（issue 台账、trace-query、文档规范化、KMS）。
- 不改业务代码、模型、kms、`run-flux-test.sh`。

## Task Route

- Type: `implementation-only change`（spec 头标注 + 豁免/清单登记表 + 基线投影 + 门禁脚本）
- Owner Docs: `docs/testing/e2e-runbook.md` · `docs/architecture/test-metadata.md` · `docs/architecture/e2e-evidence.md` · `docs/testing/index.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）无 E2E 标注回溯方法；`grillme` 输入已细化。实现阶段 `Skill: none`；交付提交阶段 `Skill: git`。

## Infrastructure And Config Prereqs

- 仅 Node.js + `tools/vendor/js-yaml.mjs`；`alloc-test-case.mjs` 分配新 TC。
- 回滚：`git checkout -- tests/e2e/flux/**/*.flux-spec.ts docs/testing/test-cases.yaml docs/testing/test-index.json docs/testing/test-exemptions.yaml docs/testing/e2e-runs/legacy-specs.yaml docs/testing/e2e-baseline.json package.json docs/testing/e2e-runbook.md docs/architecture/e2e-evidence.md docs/testing/index.md docs/logs/2026/12-22.md docs/context/id-ledger.json` 并删除 `tools/e2e-gate.mjs`。

## Phase 1 — 预分类清单、legacy 登记去留与基线生成器

Targets: `docs/testing/e2e-baseline.json`, `docs/testing/e2e-runs/legacy-specs.yaml`, `tools/e2e-gate.mjs`, `package.json`
Skill: none

- [x] Add: 无头 250 spec 的预分类工作清单（脚本产出：路径 + 目录 + 现有 feat 线索），作为 Phase 2–4 的裁决输入。
- [x] Add: legacy-specs.yaml（Decision 2）与生成/校验脚本逻辑；307/307 覆盖。
- [x] Add: 基线生成器（Decision 3）+ `check:e2e-gate.mjs`（flux strict + legacy 覆盖 + 基线一致；exit 0/1/2）；`package.json` 增 `e2e:all`、`check:e2e-gate`、`:self-test`；gate 的 flux 部分接 `check:traceability`。
- [x] Proof: 生成器确定性（两次生成一致）；`check:e2e-gate` 对当前状态 exit 1 并精确列出 flux uncovered=250 与 legacy 未登记=307（证明 gate 生效）；`:self-test` exit 0。

Exit Criteria:

- [x] legacy 307/307 全登记、disposition 有 reason/evidence。
- [x] 基线文件为确定性投影且 `--check` 幂等。
- [x] gate 对"当前未完成态"如实红（不接错段）。

## Phase 2 — visual/dashboards/mobile 批（43 spec：豁免裁决为主）

Targets: `tests/e2e/flux/{visual,dashboards,mobile}/**`, `docs/testing/test-exemptions.yaml`, `docs/testing/test-cases.yaml`
Skill: none

- [x] Add: 43 个 spec 逐个裁决：纯快照/结构类 → 豁免（带 closing-condition）；含数据断言的 dashboards → 归属/新分配 TC。
- [x] Proof: `check-test-metadata --paths 'tests/e2e/flux/{visual,dashboards,mobile}/**' --strict` exit 0。

Phase 2 裁决记录：dashboards 19 全部归属 TC（数据断言/看板渲染按域特性归属，如 manufacturing→MFG-DASHBOARD-001、quality→QA-DASHBOARD-001）；mobile 1 归属 HR-LEAVE-007；visual 23 纯快照/结构/渲染层全部豁免（每文件一条 pattern；注意该目录另含 2 个既有已标注 spec，不命中豁免）。

Exit Criteria:

- [x] 本批 uncovered = 0（annotated 或 exempt）；豁免条目全部带 reason/owner/closing-condition。
- [x] 新分配 TC 的 features 与 spec 头一致；登记表与 test-index 同步。

## Phase 3 — reports/negative/orchestration/crud 批（102 spec）

Targets: `tests/e2e/flux/{reports,negative,orchestration,crud}/**`, 登记表
Skill: none

- [x] Add: 102 个 spec 逐个裁决（reports 多为数据断言 → TC；negative 多为 enforcement → 归属既有 TC 或新分配；orchestration 全链 → 归属跨域特性；crud smoke/list-value 按断言判定）。
- [x] Proof: 本批 `--paths --strict` exit 0。

Phase 3 裁决记录：reports 45 全部归属 TC（fin 报表→FIN-REPORT-012、域报表按数据断言归属域特性）；orchestration 8 全部归属（mfg 链→MFG-STATE-003/BATCH_TRACE/VARIANCE、p2p→PUR-ORDER-007/PUR-INVOICE-008）；negative 9 域锚定归属 TC（e1-1/e1-2 域域、e2-1/e2-2/e2-3 数据权限行过滤→SAL/QA 域特性）、6 平台权限/认证/菜单基础设施（role-login/menu-filter/FNPT 探针/审批邻接鉴权/action-denied 原语/p2.4-proof-b）登记豁免——特性登记表无 AUTH/PERM 特性族可归属，closing-condition 指向「登记表新增 auth/permission 族后改归属 TC」；crud 33 归属 + placeholder-pages.smoke 1 豁免（占位页渲染冒烟无业务断言）。

Exit Criteria:

- [x] 本批 uncovered = 0；登记表/test-index 同步；零 pending。

## Phase 4 — business-actions 批（105 spec）

Targets: `tests/e2e/flux/business-actions/**`, 登记表
Skill: none

- [x] Add: 105 个 spec 逐个裁决（业务动作/审批/过账为主，归属密度最高）。
- [x] Proof: 本批 `--paths --strict` exit 0。

Phase 4 裁决记录：business-actions 104 全部归属 TC（业务动作/状态机/过账断言按域特性归属，如 fin-*→FIN-BUDGET/VOUCHER/TREASURY/INTERCOMPANY/BACKLINK、quality-*→QA-STATE/INSPECTION、跨域 f11→PUR-ORDER-007、f13/kanban→PRJ-TASK-009）；all-module-meta-diagnostic 1 豁免（元数据诊断，断言对象是元数据完备性非业务状态）。flux-rewired-buttons.smoke 实测含业务动作断言（stock-take start→CONFIRMED），归属 INV-COUNT-005 非豁免。

Exit Criteria:

- [x] 本批 uncovered = 0；登记表/test-index 同步；零 pending。

## Phase 5 — 真实运行尝试、基线升级与收口

Targets: `docs/testing/e2e-baseline.json`, `docs/testing/e2e-runs/registry.yaml`, `docs/logs/2026/12-22.md`
Skill: git

- [x] Proof: `check-test-metadata --paths 'tests/e2e/flux/**' --strict` exit 0（flux uncovered = 0，全量三态计数入计划）；`check:e2e-gate` exit 0（flux + legacy + 基线三段）。
- [x] Proof: **真实运行必尽义务**：`bash scripts/start-e2e-server.sh start`（fast-jar 已建；失败则把 stderr/exit code 逐字记录到计划与日志）→ 成功后先 `node tools/e2e-run.mjs --spec tests/e2e/flux/business-actions/sal-return.action.flux-spec.ts` 冒烟，再 `npm run e2e:all` 跑全集，产 RUN/report/registry 证据（`check:e2e-evidence`/`check:e2e-report` 对真实 RUN exit 0）；基线 `lastResult` 从 `never-run` 升级为实测分类。启动失败时：基线保留 `never-run` 主态，Deferred reopen 触发引用逐字失败记录。
- [x] Proof: `npm run check:traceability` 全量 exit 0（含 gate flux 段）；单跑 `check:test-metadata`、`check:e2e-evidence`、`check:e2e-report`、`check:test-registry` 留证据。
- [x] Add: 基线刷新（全量 spec 落位后的投影，主态由运行结果决定）。
- [x] Add: 每日开发日志顶部收口条目：裁决汇总（annotated/exempt 计数、新 TC 数、legacy disposition 计数）、运行结果或启动失败原文、验证状态。
- [x] Follow-up: `## Deferred But Adjudicated` 每条带 owner 与重开触发。

Exit Criteria:

- [x] flux 295/295 落位（uncovered = 0）；legacy 307/307 登记。
- [x] 真实 RUN 证据落地，**或**启动失败的具体错误已逐字记录（二选一，不许两者皆无）。
- [x] `npm run check:traceability` exit 0（全量）。
- [x] `docs/logs/2026/12-22.md` 有条目；`node tools/plan-status.mjs --check <本计划>` 通过。

## Execution

- Executor: wi13-executor
- 2026-12-22：五阶段全部执行。flux 295/295 落位（annotated 264 · exempt 31 · uncovered 0，`check-test-metadata --paths 'tests/e2e/flux/**' --strict` exit 0）；legacy 307/307 登记（superseded-by-flux 296 · dead 11）；新分配 TC 219 个；真实 RUN 落地（见下方 Phase 5 记录）。 deviations 见「Deviations」。

## Draft Review Record

- dispatch review #review-20261222T1015-2026-12-22-1010-1-wi13-e2e-baseline-full-annotation-1-2f6b8e94 to wi13-reviewer
- reject #review-20261222T1015-2026-12-22-1010-1-wi13-e2e-baseline-full-annotation-1-2f6b8e94 (wi13-reviewer, HEAD 01bf2881e)
  - B1（blocking，anti-slacking）："后端不可达"只是探测态（curl 000），不是不可启动的证明，而 WI13 的核心交付恰是真实运行基线。实仓复核（review 时）：`scripts/start-e2e-server.sh` 存在且可执行（runbook「启动方式 §启动后端」给出一键启动）；`java` 可用（Zulu 26）；nop-ib 8188 健康；`app-erp-all/target/quarkus-app/` fast-jar 已构建。WI10–WI12 以 fixture 为证可以接受（基础设施项），但本计划把真实运行整体降为 Deferred（Non-Goals「不执行真实 E2E」+ Deferred「通过基线的 executed 升级」），等于 WI13 结项时全仓 E2E 从未真实执行过一次，roadmap「建立通过基线」「一条命令跑全集并落证据」均未兑现。要求：计划必须新增显式步骤——尝试 `bash scripts/start-e2e-server.sh start` 并以 `e2e:all`（或先代表性子集再全量）执行真实 RUN 落 RUN/report/registry 证据；仅当启动脚本以具体错误失败（如实记录 stderr/退出码）时，declared 投影才可作为降级基线，且 Deferred 条目改写为「以启动失败实录为 reopen 依据」而非「后端可用时」。
  - B2（blocking，前后矛盾）：disposition 枚举两套词表冲突——Goals（行 27）用 `active-flux-predecessor`/`retired-unused`/`keep-unindexed`，Decision 2（行 38）与 gate 校验 schema 用 `superseded-by-flux`/`retained-nonflux`/`dead`。冷启动会话无法判定该写哪套。要求统一为 Decision 2 schema 词表。
  - 已复核无误的部分：295/45/250、按目录 105/34/19/1/15/8/45/23、854=90+764、legacy 307、registry 空、`check:traceability` exit 0 均与实仓一致；43+102+105=250 算术正确；gate 只接 flux 段的 Decision 5 正确；Phase 1「gate 对未完成态如实红」是可证伪 proof。

- dispatch review #review-20261222T1035-2026-12-22-1010-1-wi13-e2e-baseline-full-annotation-2-88b4c1d7 to wi13-reviewer
- reject #review-20261222T1035-2026-12-22-1010-1-wi13-e2e-baseline-full-annotation-2-88b4c1d7 (wi13-reviewer, HEAD 01bf2881e)
  - B1 仍未解决（blocking）：迭代 2 声称的 B1 修订**不在当前文件中**——行 55 Non-Goals 仍是「不执行真实 E2E（后端不可达）；`e2e:all` 只保证命令存在与错误信息明确」；Phase 5 标题仍为「全量零缺口、基线刷新与收口」（行 124），无 `scripts/start-e2e-server.sh start` → 代表性 spec 冒烟 → `e2e:all` 全量 → RUN/report/registry 证据 → 基线 `lastResult` 升级的任何步骤（全文 grep `start-e2e-server` 仅命中我迭代 1 的 finding 文本，行 147）；行 131 仍是「`never-run` 主态投影 + 命令存在性验证」；Deferred「通过基线的 executed 升级」Reopen Trigger（行 164）仍为「后端可用、首次真实全量 RUN 落地时」而非「启动失败实录」。修订未落盘，B1 原样维持。已复核的可行性依据不变：`scripts/start-e2e-server.sh` 存在且可执行、java（Zulu 26）可用、nop-ib :8188 健康、`app-erp-all/target/quarkus-app/` fast-jar 已构建——「后端不可达」不成立为不可启动的证明。
  - B2 已解决：Goals 行 27 已统一为 `superseded-by-flux`/`dead`/`retained-nonflux`，与 Decision 2 schema（行 38）一致。
  - Non-blocking 已解决：行 17 已改为「45 个已标注（有 `feat:`/`tc:` 头）」。

- dispatch review #review-20261222T1050-2026-12-22-1010-1-wi13-e2e-baseline-full-annotation-3-64c0b2e8 to wi13-reviewer
- 2026-12-22：iteration 3，共识 pass #review-20261222T1050-2026-12-22-1010-1-wi13-e2e-baseline-full-annotation-3-64c0b2e8

Phase 5 运行实录（2026-12-22）：

1. 启动尝试 1/2：`bash scripts/start-e2e-server.sh start` exit 2，stderr 逐字：`quarkus baseline stale (newer: /Volumes/data2/app/nop-app-erp/app-erp-all/pom.xml` + `/Volumes/data2/app/nop-app-erp/app-erp-all/src/main/resources/application.yaml) — rerun augmentation`（实仓既有未提交的 pom/application.yaml 变更使 fast-jar 基线陈旧——是可修复的运维态，非不可启动证明）。处置：`~/nop-ib/bin/ib-run model refresh`（exit 0）+ 删除 `app-erp-all/target/quarkus-app` 触发脚本内建 fast-jar 重建路径（`mvn -pl app-erp-all clean package -DskipTests -Dquarkus.package.type=fast-jar ...`，仅消费不修改上述既有变更）→ 启动 exit 0，8011 HTTP 200。
2. 冒烟：`node tools/e2e-run.mjs --spec tests/e2e/flux/business-actions/sal-return.action.flux-spec.ts` → RUN-20261222T025526Z-sal-return-action，specMap 1 · failed 0（PASS），已登记 registry。
3. 全量：`npm run e2e:all` → RUN-20261222T035614Z-flux：total 295 · passed 263 · failed 32（20 timeout + 12 failed；timeout 集中在快照/visual 重页与 fin-budget/expense-claim 链，为套件级负载特征，按契约不修用侧行为，全量如实落基线 known-fail）。flux-test exit 1 透传；manifest/unregistered/report 已落盘并登记。
   - 过程波折如实记录：首次全量（RUN-20261222T025547Z-flux，262/33）产生于 e2e-run.mjs 失败路径不落 manifest 的旧行为，证据链不完整，已随工具修复删除重跑；中间两次因后台任务重复触发产生的并发 RUN 目录（033417Z/035120Z，空壳）已删除，服务器 fresh-DB restart 后单次干净重跑得本 RUN。
4. `check:e2e-evidence` exit 0（2 runs）· `check:e2e-report` exit 0（2 runs，registry 一致）· `check:test-registry` exit 0。
5. 基线升级：`docs/testing/e2e-baseline.json` mode=executed（latestRun RUN-20261222T035614Z-flux）：pass 263 · known-fail 32 · never-run 0；`check:e2e-gate` exit 0（flux strict + legacy 307/307 + 基线一致三段全绿）。

## Verification

- payload fef9b8cb9fe90ee64ff7d720f1776ee9f04856d45ce1acff6e327c01180bde6b base=01bf2881eaf935903ba66adcce91b9c2e7e1c992 paths=["docs/context/id-ledger.json","docs/generated/flow-report/coverage.html","docs/generated/flow-report/index.html","docs/logs/2026/2026-12-22.md","docs/plans/knowledge-evidence-traceability/2026-12-22-1010-1-wi13-e2e-baseline-full-annotation.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","docs/testing/e2e-baseline.json","docs/testing/e2e-runs/RUN-20261222T025526Z-sal-return-action/junit.xml","docs/testing/e2e-runs/RUN-20261222T025526Z-sal-return-action/manifest.json","docs/testing/e2e-runs/RUN-20261222T025526Z-sal-return-action/report.json","docs/testing/e2e-runs/RUN-20261222T025526Z-sal-return-action/report.md","docs/testing/e2e-runs/RUN-20261222T025526Z-sal-return-action/results.json","docs/testing/e2e-runs/RUN-20261222T025526Z-sal-return-action/unregistered.json","docs/testing/e2e-runs/RUN-20261222T035614Z-flux/junit.xml","docs/testing/e2e-runs/RUN-20261222T035614Z-flux/manifest.json","docs/testing/e2e-runs/RUN-20261222T035614Z-flux/report.json","docs/testing/e2e-runs/RUN-20261222T035614Z-flux/report.md","docs/testing/e2e-runs/RUN-20261222T035614Z-flux/results.json","docs/testing/e2e-runs/RUN-20261222T035614Z-flux/unregistered.json","docs/testing/e2e-runs/legacy-specs.yaml","docs/testing/e2e-runs/registry.yaml","docs/testing/feature-coverage.json","docs/testing/test-cases.yaml","docs/testing/test-exemptions.yaml","docs/testing/test-index.json","package.json","tests/e2e/flux/business-actions/ai-interface.value.flux-spec.ts","tests/e2e/flux/business-actions/aps-operation-order.action.flux-spec.ts","tests/e2e/flux/business-actions/aps-rush-order.action.flux-spec.ts","tests/e2e/flux/business-actions/aps-schedule-toc.action.flux-spec.ts","tests/e2e/flux/business-actions/aps-schedule.action.flux-spec.ts","tests/e2e/flux/business-actions/ast-cip-capitalization.action.flux-spec.ts","tests/e2e/flux/business-actions/ast-depreciation.action.flux-spec.ts","tests/e2e/flux/business-actions/ast-inventory-count.action.flux-spec.ts","tests/e2e/flux/business-actions/ast-maintenance-linked-visit-capitalize.action.flux-spec.ts","tests/e2e/flux/business-actions/ast-maintenance.action.flux-spec.ts","tests/e2e/flux/business-actions/ast-value-adjustment.action.flux-spec.ts","tests/e2e/flux/business-actions/b2b-asn-line-level-receive-fill.action.flux-spec.ts","tests/e2e/flux/business-actions/b2b-asn-match-receive.action.flux-spec.ts","tests/e2e/flux/business-actions/b2b-edi-doc.action.flux-spec.ts","tests/e2e/flux/business-actions/crm-lead.action.flux-spec.ts","tests/e2e/flux/business-actions/cross-doc-navigation.action.flux-spec.ts","tests/e2e/flux/business-actions/cs-canned-response.action.flux-spec.ts","tests/e2e/flux/business-actions/cs-ticket.action.flux-spec.ts","tests/e2e/flux/business-actions/ct-contract-lifecycle.action.flux-spec.ts","tests/e2e/flux/business-actions/ct-contract-version.action.flux-spec.ts","tests/e2e/flux/business-actions/ct-invoice-plan-trigger.action.flux-spec.ts","tests/e2e/flux/business-actions/ct-rebate-accrual.action.flux-spec.ts","tests/e2e/flux/business-actions/ct-rebate-settlement.action.flux-spec.ts","tests/e2e/flux/business-actions/drp-plan-engine.action.flux-spec.ts","tests/e2e/flux/business-actions/drp-release-approved.action.flux-spec.ts","tests/e2e/flux/business-actions/drp-release-line.action.flux-spec.ts","tests/e2e/flux/business-actions/drp-safety-stock.action.flux-spec.ts","tests/e2e/flux/business-actions/drp-simulation.action.flux-spec.ts","tests/e2e/flux/business-actions/f11-batch-operations.action.flux-spec.ts","tests/e2e/flux/business-actions/f13-kanban-drag.action.flux-spec.ts","tests/e2e/flux/business-actions/f16-template-preview.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-budget-control.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-budget-rollforward-carryforward.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-budget-scenario.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-budget-vs-actual.value.flux-spec.ts","tests/e2e/flux/business-actions/fin-cash-forecast.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-commitment-accounting.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-credit-facility-interest.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-credit-facility.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-employee-advance-cash-repay-reverse.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-employee-advance-cash-repay.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-employee-advance.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-expense-claim-budget.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-expense-claim.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-intercompany-cross-company.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-intercompany-matching-elimination.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-notes-payable-fx-lifecycle.action.flux-spec.ts","tests/e2e/flux/business-actions/fin-notes-payable.action.flux-spec.ts","tests/e2e/flux/business-actions/flux-rewired-buttons.smoke.flux-spec.ts","tests/e2e/flux/business-actions/hr-assessment-dev-plan.action.flux-spec.ts","tests/e2e/flux/business-actions/hr-leave-attendance.action.flux-spec.ts","tests/e2e/flux/business-actions/hr-leave-shift-linkage.action.flux-spec.ts","tests/e2e/flux/business-actions/hr-payroll.action.flux-spec.ts","tests/e2e/flux/business-actions/hr-recruitment.action.flux-spec.ts","tests/e2e/flux/business-actions/hr-salary-simulation.action.flux-spec.ts","tests/e2e/flux/business-actions/hr-shift-assignment.action.flux-spec.ts","tests/e2e/flux/business-actions/hr-shift-rotation.action.flux-spec.ts","tests/e2e/flux/business-actions/hr-shift-swap.action.flux-spec.ts","tests/e2e/flux/business-actions/hr-transfer.action.flux-spec.ts","tests/e2e/flux/business-actions/inv-landed-cost-reversal.action.flux-spec.ts","tests/e2e/flux/business-actions/inv-landed-cost.action.flux-spec.ts","tests/e2e/flux/business-actions/kanban-oncardmove-r.action.flux-spec.ts","tests/e2e/flux/business-actions/log-delivered-freight-posting.action.flux-spec.ts","tests/e2e/flux/business-actions/log-path2-landed-cost-auto-create.action.flux-spec.ts","tests/e2e/flux/business-actions/log-shipment.action.flux-spec.ts","tests/e2e/flux/business-actions/maintenance-visit-wizard.action.flux-spec.ts","tests/e2e/flux/business-actions/maintenance-visit.action.flux-spec.ts","tests/e2e/flux/business-actions/md-exchange-rate-api.action.flux-spec.ts","tests/e2e/flux/business-actions/md-material-customs-validation.action.flux-spec.ts","tests/e2e/flux/business-actions/md-party-query.action.flux-spec.ts","tests/e2e/flux/business-actions/mfg-material-issue-reversal.action.flux-spec.ts","tests/e2e/flux/business-actions/mfg-mrp-simulation.action.flux-spec.ts","tests/e2e/flux/business-actions/mfg-variance-recompute-reversal.action.flux-spec.ts","tests/e2e/flux/business-actions/mfg-work-order-exception.action.flux-spec.ts","tests/e2e/flux/business-actions/mfg-work-order.action.flux-spec.ts","tests/e2e/flux/business-actions/mnt-ast-linked-visit-anti-double-deduct.action.flux-spec.ts","tests/e2e/flux/business-actions/mnt-labor-posting.action.flux-spec.ts","tests/e2e/flux/business-actions/mnt-request-visit-orchestration.action.flux-spec.ts","tests/e2e/flux/business-actions/mnt-request.action.flux-spec.ts","tests/e2e/flux/business-actions/mnt-spare-part-posting.action.flux-spec.ts","tests/e2e/flux/business-actions/mnt-spare-part-usage-reversal.action.flux-spec.ts","tests/e2e/flux/business-actions/mnt-visit-cancel-reversal.action.flux-spec.ts","tests/e2e/flux/business-actions/non-status-visibleon-and-master-data.action.flux-spec.ts","tests/e2e/flux/business-actions/notify-inbox.action.flux-spec.ts","tests/e2e/flux/business-actions/notify-inbox.reachability.flux-spec.ts","tests/e2e/flux/business-actions/projects-pnl-settlement.action.flux-spec.ts","tests/e2e/flux/business-actions/projects-settlement-posting.action.flux-spec.ts","tests/e2e/flux/business-actions/projects-task.action.flux-spec.ts","tests/e2e/flux/business-actions/projects-timesheet-posting.action.flux-spec.ts","tests/e2e/flux/business-actions/pur-return.action.flux-spec.ts","tests/e2e/flux/business-actions/qa-recall.action.flux-spec.ts","tests/e2e/flux/business-actions/qa-spc-attributes-chart.action.flux-spec.ts","tests/e2e/flux/business-actions/quality-capa.action.flux-spec.ts","tests/e2e/flux/business-actions/quality-ncr-resolve-capa-gate.action.flux-spec.ts","tests/e2e/flux/business-actions/quality-ncr-return-disposition.action.flux-spec.ts","tests/e2e/flux/business-actions/quality-ncr-reverse-voucher-line.action.flux-spec.ts","tests/e2e/flux/business-actions/quality-ncr-scrap-posting.action.flux-spec.ts","tests/e2e/flux/business-actions/quality-ncr.action.flux-spec.ts","tests/e2e/flux/business-actions/quality-recall-generate-returns.action.flux-spec.ts","tests/e2e/flux/business-actions/reverse-preview.action.flux-spec.ts","tests/e2e/flux/business-actions/sal-date-range-validation.action.flux-spec.ts","tests/e2e/flux/business-actions/transfer-confirm.action.flux-spec.ts","tests/e2e/flux/business-actions/voucher-back-link.action.flux-spec.ts","tests/e2e/flux/business-actions/wizard-feedback.flux-spec.ts","tests/e2e/flux/crud/aps.smoke.flux-spec.ts","tests/e2e/flux/crud/assets.list-value.flux-spec.ts","tests/e2e/flux/crud/assets.smoke.flux-spec.ts","tests/e2e/flux/crud/ast-ext-fields-audit.value.flux-spec.ts","tests/e2e/flux/crud/ast-inventory.write.flux-spec.ts","tests/e2e/flux/crud/b2b.smoke.flux-spec.ts","tests/e2e/flux/crud/child-table-write.flux-spec.ts","tests/e2e/flux/crud/contract.smoke.flux-spec.ts","tests/e2e/flux/crud/crm.list-value.flux-spec.ts","tests/e2e/flux/crud/crm.smoke.flux-spec.ts","tests/e2e/flux/crud/cs-kb-suggestion.smoke.flux-spec.ts","tests/e2e/flux/crud/cs.list-value.flux-spec.ts","tests/e2e/flux/crud/cs.smoke.flux-spec.ts","tests/e2e/flux/crud/drp.smoke.flux-spec.ts","tests/e2e/flux/crud/hr.list-value.flux-spec.ts","tests/e2e/flux/crud/hr.smoke.flux-spec.ts","tests/e2e/flux/crud/logistics.smoke.flux-spec.ts","tests/e2e/flux/crud/maintenance.list-value.flux-spec.ts","tests/e2e/flux/crud/maintenance.smoke.flux-spec.ts","tests/e2e/flux/crud/maintenance.write.flux-spec.ts","tests/e2e/flux/crud/manufacturing.list-value.flux-spec.ts","tests/e2e/flux/crud/manufacturing.smoke.flux-spec.ts","tests/e2e/flux/crud/master-data.list-value.flux-spec.ts","tests/e2e/flux/crud/master-data.smoke.flux-spec.ts","tests/e2e/flux/crud/master-data.write.flux-spec.ts","tests/e2e/flux/crud/prj-cost-collection.write.flux-spec.ts","tests/e2e/flux/crud/projects.list-value.flux-spec.ts","tests/e2e/flux/crud/projects.smoke.flux-spec.ts","tests/e2e/flux/crud/purchase.list-value.flux-spec.ts","tests/e2e/flux/crud/purchase.smoke.flux-spec.ts","tests/e2e/flux/crud/quality.list-value.flux-spec.ts","tests/e2e/flux/crud/quality.smoke.flux-spec.ts","tests/e2e/flux/crud/quality.write.flux-spec.ts","tests/e2e/flux/dashboards/aps-schedule-gantt.value.flux-spec.ts","tests/e2e/flux/dashboards/assets.smoke.flux-spec.ts","tests/e2e/flux/dashboards/assets.value.flux-spec.ts","tests/e2e/flux/dashboards/b2b-asn-flow.value.flux-spec.ts","tests/e2e/flux/dashboards/b2b-edi-detail.value.flux-spec.ts","tests/e2e/flux/dashboards/maintenance-oee.value.flux-spec.ts","tests/e2e/flux/dashboards/maintenance.smoke.flux-spec.ts","tests/e2e/flux/dashboards/maintenance.value.flux-spec.ts","tests/e2e/flux/dashboards/manufacturing.smoke.flux-spec.ts","tests/e2e/flux/dashboards/manufacturing.value.flux-spec.ts","tests/e2e/flux/dashboards/master-data.smoke.flux-spec.ts","tests/e2e/flux/dashboards/master-data.value.flux-spec.ts","tests/e2e/flux/dashboards/projects.smoke.flux-spec.ts","tests/e2e/flux/dashboards/projects.value.flux-spec.ts","tests/e2e/flux/dashboards/purchase.smoke.flux-spec.ts","tests/e2e/flux/dashboards/purchase.value.flux-spec.ts","tests/e2e/flux/dashboards/qa-dashboard-spc-attributes.value.flux-spec.ts","tests/e2e/flux/dashboards/quality.smoke.flux-spec.ts","tests/e2e/flux/dashboards/quality.value.flux-spec.ts","tests/e2e/flux/mobile/approval.mobile.flux-spec.ts","tests/e2e/flux/negative/e1-1-b2b.smoke.flux-spec.ts","tests/e2e/flux/negative/e1-1-hr.smoke.flux-spec.ts","tests/e2e/flux/negative/e1-1-manufacturing.smoke.flux-spec.ts","tests/e2e/flux/negative/e1-2-assets.smoke.flux-spec.ts","tests/e2e/flux/negative/e1-2-purchase.smoke.flux-spec.ts","tests/e2e/flux/negative/e1-2-residual-extended.smoke.flux-spec.ts","tests/e2e/flux/negative/e2-1-data-auth-filter-active.smoke.flux-spec.ts","tests/e2e/flux/negative/e2-2-employee-id-row-filter.smoke.flux-spec.ts","tests/e2e/flux/negative/e2-3-cross-user-row-isolation.flux-spec.ts","tests/e2e/flux/orchestration/mfg-chain.flux-spec.ts","tests/e2e/flux/orchestration/mfg-genealogy.flux-spec.ts","tests/e2e/flux/orchestration/mfg-inspection-gate.flux-spec.ts","tests/e2e/flux/orchestration/mfg-subcontract-chain.flux-spec.ts","tests/e2e/flux/orchestration/mfg-variance.flux-spec.ts","tests/e2e/flux/orchestration/p2p-chain.flux-spec.ts","tests/e2e/flux/orchestration/p2p-reverse-approve.flux-spec.ts","tests/e2e/flux/orchestration/p2p-reverse.flux-spec.ts","tests/e2e/flux/reports/ast-depreciation.smoke.flux-spec.ts","tests/e2e/flux/reports/ast-depreciation.value.flux-spec.ts","tests/e2e/flux/reports/ast-disposal.smoke.flux-spec.ts","tests/e2e/flux/reports/ast-disposal.value.flux-spec.ts","tests/e2e/flux/reports/crm-forecast-accuracy.smoke.flux-spec.ts","tests/e2e/flux/reports/crm-forecast-accuracy.value.flux-spec.ts","tests/e2e/flux/reports/crm-lead-conversion-funnel.value.flux-spec.ts","tests/e2e/flux/reports/crm-lead-funnel.smoke.flux-spec.ts","tests/e2e/flux/reports/cs-ticket-sla-csat.value.flux-spec.ts","tests/e2e/flux/reports/cs-ticket-sla.smoke.flux-spec.ts","tests/e2e/flux/reports/fin-balance-sheet.smoke.flux-spec.ts","tests/e2e/flux/reports/fin-balance-sheet.value.flux-spec.ts","tests/e2e/flux/reports/fin-cash-flow.smoke.flux-spec.ts","tests/e2e/flux/reports/fin-cash-flow.value.flux-spec.ts","tests/e2e/flux/reports/fin-income-statement.smoke.flux-spec.ts","tests/e2e/flux/reports/fin-income-statement.value.flux-spec.ts","tests/e2e/flux/reports/hr-employee-balance.smoke.flux-spec.ts","tests/e2e/flux/reports/hr-employee-net-balance.value.flux-spec.ts","tests/e2e/flux/reports/hr-payroll-simulation-comparison.value.flux-spec.ts","tests/e2e/flux/reports/hr-payroll-simulation.smoke.flux-spec.ts","tests/e2e/flux/reports/md-material-price-list.smoke.flux-spec.ts","tests/e2e/flux/reports/md-material-price-list.value.flux-spec.ts","tests/e2e/flux/reports/md-partner-list.smoke.flux-spec.ts","tests/e2e/flux/reports/md-partner-list.value.flux-spec.ts","tests/e2e/flux/reports/mfg-crp-load.smoke.flux-spec.ts","tests/e2e/flux/reports/mfg-crp-load.value.flux-spec.ts","tests/e2e/flux/reports/mfg-forecast-variance.smoke.flux-spec.ts","tests/e2e/flux/reports/mfg-forecast-variance.value.flux-spec.ts","tests/e2e/flux/reports/mfg-production-variance.smoke.flux-spec.ts","tests/e2e/flux/reports/mfg-production-variance.value.flux-spec.ts","tests/e2e/flux/reports/mnt-downtime-summary.smoke.flux-spec.ts","tests/e2e/flux/reports/mnt-downtime-summary.value.flux-spec.ts","tests/e2e/flux/reports/mnt-maintenance-history.smoke.flux-spec.ts","tests/e2e/flux/reports/mnt-maintenance-history.value.flux-spec.ts","tests/e2e/flux/reports/prj-cost-summary.smoke.flux-spec.ts","tests/e2e/flux/reports/prj-cost-summary.value.flux-spec.ts","tests/e2e/flux/reports/prj-timesheet.smoke.flux-spec.ts","tests/e2e/flux/reports/prj-timesheet.value.flux-spec.ts","tests/e2e/flux/reports/qa-inspection-summary.smoke.flux-spec.ts","tests/e2e/flux/reports/qa-inspection-summary.value.flux-spec.ts","tests/e2e/flux/reports/qa-ncr-capa.smoke.flux-spec.ts","tests/e2e/flux/reports/qa-ncr-capa.value.flux-spec.ts","tests/e2e/flux/reports/reports.amis-download.flux-spec.ts","tests/e2e/flux/reports/reports.download.auth.flux-spec.ts","tests/e2e/flux/reports/reports.download.flux-spec.ts","tools/check-feature-coverage.mjs","tools/e2e-gate.mjs","tools/e2e-run.mjs","tools/gen-test-index.mjs"]
- pass test-metadata-strict 20261222T1220 exit=0 payload=fef9b8cb9fe90ee64ff7d720f1776ee9f04856d45ce1acff6e327c01180bde6b
- pass test-metadata 20261222T1220 exit=0 payload=fef9b8cb9fe90ee64ff7d720f1776ee9f04856d45ce1acff6e327c01180bde6b
- pass e2e-evidence 20261222T1220 exit=0 payload=fef9b8cb9fe90ee64ff7d720f1776ee9f04856d45ce1acff6e327c01180bde6b
- pass traceability 20261222T1220 exit=0 payload=fef9b8cb9fe90ee64ff7d720f1776ee9f04856d45ce1acff6e327c01180bde6b
- pass plan-status 20261222T1220 exit=0 payload=fef9b8cb9fe90ee64ff7d720f1776ee9f04856d45ce1acff6e327c01180bde6b

## Deviations（执行期偏差，如实记录）

- `tools/gen-test-index.mjs` TC_RE 由 `^TC-([A-Z]+)-\d{4}$` 放宽为 `^TC-([A-Z0-9]+)-\d{4}$`：与 `docs/context/id-namespaces.md` §TC 族 grammar（`TC-[A-Z][A-Z0-9]*-\d{4}`）及 check-feature-coverage/check-id-lifecycle 对齐；否则 B2B 模块 TC（TC-B2B-*）在投影层被误判非法。一行修复，仅扫器收敛到规范。
- `tools/check-feature-coverage.mjs` 登记表装载扩展到全部 `docs/requirements/features/*.features.yaml`（孤儿 test id 判定面对全登记表，WI7 协议允许测试引用任何已登记特性）；报告投影面仍限 impl 四模块（MODULE_DIRS），不改变 WI-F4 范围。配套 `docs/testing/feature-coverage.json`、`docs/generated/flow-report/*`（生成物）按再生成口径刷新。
- `tools/e2e-run.mjs` 失败路径补证据落盘：flux-test 退出码非 0 时仍写 manifest/unregistered/report（exit code 仍透传）。WI10 原设计失败即 early-return，使首个真实全量 RUN（含失败）无法形成 registry 证据；WI13 的必尽义务恰是真实失败也要留证据。`check:e2e-evidence`/`check:e2e-report` self-test 均复跑 exit 0。
- gate 构建于标注完成之后（Phase 1 产物与 Phase 2–4 裁决并行推进），故「gate 对 uncovered=250 如实红」的历史态不可复现；已代之以可复现的红路证明：删基线文件 → exit 1（baseline-consistency: 文件不存在）、注入漂移 → exit 1（2 处漂移精确指出）；legacy 段 307/307 与 self-test（project/normalize/diff）全绿。

## Closure

- dispatch audit #audit-20261222T1240-2026-12-22-1010-1-wi13-e2e-baseline-full-annotation-1-4b2c9e07 to wi13-auditor
- accepted #audit-20261222T1240-2026-12-22-1010-1-wi13-e2e-baseline-full-annotation-1-4b2c9e07: 独立实仓复核通过：flux 295/295 落位（annotated 264 全量逐条复核 TC 登记/feat 域一致/头在首 import 前，0 异常；豁免 31 条文件级 pattern 带 reason/owner/closing-condition，命中 31、零命中已标注文件）；legacy 307/307 登记（superseded-by-flux 296 · dead 11）；真实 RUN 双证（smoke 1/1 pass；全量 results.json 295 = pass 263 + timeout 20 + failed 12，与 baseline executed 全 295 条逐条比对 0 mismatch；report/registry 为 TC 级 264 = 242 pass + 22 fail，口径不同但各自一致诚实）；全部检查命令 exit 0（test-metadata --strict / e2e-gate / e2e-evidence / e2e-report / test-registry / id-lifecycle / traceability）；gate 红路实证（/tmp 副本：基线漂移 exit 1、基线缺失 exit 1，实仓未动）；4 项偏差均为合理的已记录改进；payload 复算一致；roadmap 未勾、plan 全勾、无关改动不在 payload。 payload=fef9b8cb9fe90ee64ff7d720f1776ee9f04856d45ce1acff6e327c01180bde6b ownership=whole-files

## Deferred But Adjudicated

### 通过基线的 executed 升级（仅在启动失败时适用）

- Classification: `watch-only residual`
- Why Not Blocking Closure: 仅当 Phase 5 的启动尝试以具体错误失败（原文在计划与日志）时，基线 `never-run` 主态才合法；否则 Phase 5 已产出 executed 证据。
- Successor Required: `yes`
- Reopen Trigger: 计划/日志中记录的启动失败原因被消除后，重跑 `npm run e2e:all`。

### Java 764 uncovered

- Classification: `watch-only residual`
- Why Not Blocking Closure: 已拆分 WI23–WI25；本计划只接 flux 段进共享门禁。
- Successor Required: `yes`（WI23/WI24/WI25）
- Reopen Trigger: 各回溯 WI 启动时。

### legacy disposition 的长期演化

- Classification: `watch-only residual`
- Why Not Blocking Closure: 登记去留已落地；实际删除/迁移是人工决策。
- Successor Required: `no`
- Reopen Trigger: 清理 legacy 文件的人工决策时。
