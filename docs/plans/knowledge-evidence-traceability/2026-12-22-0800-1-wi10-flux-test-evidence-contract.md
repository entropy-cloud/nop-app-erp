---
status: active
mission: knowledge-evidence-traceability
work-item: M4-WI10
verify: [e2e-run-dry, e2e-evidence, traceability, plan-status]
---

# 2026-12-22-0800-1 WI10 flux-test 结果契约与 spec 元数据

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M4 WI10（包装 flux-test，强制 JSON/JUnit reporter 并消费 `results.json`；spec 头成为 TC 证据入口，无头 spec 显式列 unregistered）
> Related: `docs/testing/e2e-runbook.md`（owner）· `docs/architecture/test-annotation.md`（spec 头规范）· `docs/testing/test-cases.yaml`（TC 登记表）· `docs/context/id-namespaces.md`（TC/RUN 族）· `scripts/run-flux-test.sh`（既有唯一入口）

## Current Baseline

以 2026-12-22 实仓为准（命令可复跑）：

- **运行入口**：`scripts/run-flux-test.sh` 从 `nop-flux-test-support` JAR 解包 CLI 后调用，参数只透传 `--spec/--dir/--timeout/--retries/--driver-bundle/--base-url`；**未启用** `--report/--reporter`、`--video` 或 artifacts 归档。
- **flux-test CLI 能力（实读 `packages/flux-test-server/dist/cli.js`）**：`--report` 是 `--reporter json=<path>` 别名（:674-675）；`resolveReporters` 支持 json/junit/html/github/terminal 组合；`--video` 标志存在（:173-174）；运行目录含 `results.json`（`run-dir.js:9`）；`html=<dir>` 组合指定 HTML 输出目录（:295-298）。
- **TC 头面**：295 个 flux spec 中 45 个有 `feat:`/`tc:` 头（`tc:` 已进 `docs/testing/test-cases.yaml`）；`docs/testing/test-index.json` 45 条。**无 unregistered 清单**（无头 spec 250 个没有被点名）。
- **RUN 族**：`docs/testing/e2e-runs/` 不存在；RUN 编号只在 WI10 后产生。`id-namespaces.md` §2 RUN 行 Grammar `^RUN-\d{8}T\d{6}Z(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?$`，enforcement `declared`（登记表 WI12 交付）。
- **门禁基线**：`npm run check:traceability` exit 0（HEAD 含 WI9 交付 `b1543dbae`）。
- **E2E 运行前提**：需后端运行于 `BASE_URL`（默认 8011）；本计划不要求真实跑全量 E2E（见 Decision 4）。

## Goals

- 新增 `tools/e2e-run.mjs`：包装 `run-flux-test.sh`，强制 `--report`（JSON）与 JUnit reporter、生成 RUN manifest 骨架（RUN id、spec→TC 映射、unregistered 清单、commit、环境、工具版本、artifact 指针），落 `docs/testing/e2e-runs/<RUN-ID>/`。
- spec 头成为 TC 证据入口：运行后校验每个有头 spec 的 `tc:` 已登记且 `feat:` 与登记表一致（复用 `check-test-registry` 的解析），无头 spec 全部列入 `unregistered.json`。
- 新增 `docs/architecture/e2e-evidence.md`：结果契约（results.json 消费、RUN 目录布局、TC 证据入口规则、unregistered 口径、退出码语义、与 WI11/WI12 的边界）。
- 接入 `package.json`（`e2e:run`、`check:e2e-evidence`、`:self-test`）；`check:e2e-evidence` 可对既有 RUN 目录做离线校验。
- RUN 族 enforcement 升级：RUN id 语法在工具内强制（生成侧），账本仍由 WI12 的登记表接管。

### Decision 1 — e2e-run 是薄包装，不复制 flux-test 语义

`tools/e2e-run.mjs` 组装 CLI 参数（含 `--report <run-dir>/results.json`、`--reporter json=…,junit=…`）、调用 `scripts/run-flux-test.sh`、消费其退出码与产物；不重实现重试/分片/driver。理由：脚本已是唯一入口（roadmap Reuse 明列），薄包装避免双语义。备选"绕过脚本直调 CLI"被否：破坏既有解包/路径约定。

### Decision 2 — RUN 目录布局与 manifest（本 WI 只交付骨架字段，WI12 扩展）

`docs/testing/e2e-runs/<RUN-ID>/`：`results.json`（CLI 产物，不复制语义）、`junit.xml`、`manifest.json`（`runId`/`startedAt`/`commit`/`dirty`/`baseUrl`/`toolVersions`/`specMap`/`unregistered`/`artifacts[]`）、`unregistered.json`（无头 spec 列表 + 原因枚举 `no-header`）。RUN-ID = `RUN-<UTC yyyyMMddTHHmmssZ>[-slug]`（Grammar 与 `id-namespaces.md` 一致）。WI11 加 `videos/`、WI12 加 `report.md/json` 与登记表。

### Decision 3 — unregistered 是显式清单，不是违规

无头 spec 全部入 `unregistered.json`（C5：未登记合法但必须可见）；manifest 的 `specMap` 只含有头 spec（`tc` → 登记表校验）。校验规则：`tc` 未登记或 `feat` 不一致 → exit 1；无头 → 清单记录，exit 0。

### Decision 4 — 真实 E2E 运行不是本 WI 门禁；离线契约校验是

全量 E2E 需要后端与数分钟运行且依赖环境（known-good baselines 另行记录）；本 WI 的门禁是：(a) `--self-test` 故障注入（fixture 驱动，不跑真实测试）；(b) `--dry-run`（组装参数与 manifest 预览，不执行）；(c) `check:e2e-evidence` 对 RUN 目录的离线校验（results.json 存在/可解析、manifest 完整、specMap 与登记表一致）。真实运行作为 Phase 3 的**可选旁证**：若协调会话有可用后端则跑单 spec 产出真 RUN，否则以 dry-run + 自检为证，如实记录。理由：C4 结构违规 vs 覆盖缺口分离；不因环境缺失虚报运行。

### Decision 5 — 退出码语义

`e2e-run.mjs`：flux-test 失败 → 透传其退出码（非 0）；包装器自身错误（JAR 缺失、参数坏、manifest 写失败）→ exit 2；成功 → 0 并打印 RUN-ID 与 unregistered 计数。`check:e2e-evidence`：结构违规 exit 1（results.json 缺失/坏 JSON、manifest 缺字段、tc 未登记、feat 漂移、RUN-ID 语法坏）、无 RUN 目录 exit 0（报告 0 runs）、工具/IO 错 exit 2。

## Non-Goals

- 不做录屏归档/回放（WI11）、不做 RUN 登记表与确定性 report.md/json（WI12）、不做 295 spec 回溯（WI13）。
- 不修 E2E 失败用例、不改任何 spec 内容、不改 `run-flux-test.sh` 的既有参数（只在其后追加参数）。
- 不改 kms、业务代码、模型；不把 strict 零缺口接进共享聚合。
- 不建 `check:traceability:v2`（WI16）。

## Task Route

- Type: `implementation-only change`（运行包装工具 + 证据指南 + 少量 package.json 脚本）
- Owner Docs: `docs/testing/e2e-runbook.md` · `docs/architecture/test-annotation.md` · `docs/testing/test-cases.yaml` · `docs/context/id-namespaces.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）无 E2E 运行契约方法；`grillme` 输入已细化。实现阶段 `Skill: none`；交付提交阶段 `Skill: git`。

## Infrastructure And Config Prereqs

- Node.js + `tools/vendor/js-yaml.mjs`；flux-test CLI 面实读 ../nop-chaos-flux/packages/flux-test-server/dist/cli.js（只读参照，不改该仓）。
- 真实运行需后端 `BASE_URL`（默认 8011）；不可用时以 `--dry-run` + `--self-test` 为证并如实记录（Decision 4）。
- 回滚：`git checkout -- package.json docs/testing/e2e-runbook.md docs/testing/index.md docs/logs/2026/12-22.md` 并删除 `tools/e2e-run.mjs`、`docs/architecture/e2e-evidence.md`、`docs/testing/e2e-runs/`。

## Phase 1 — e2e-run 包装器、结果契约校验与指南

Targets: `tools/e2e-run.mjs`, `docs/architecture/e2e-evidence.md`, `docs/testing/e2e-runbook.md`, `docs/testing/index.md`, `docs/context/id-namespaces.md`
Skill: none

- [x] Add: `tools/e2e-run.mjs`（Decision 1/2/3/5）：`--spec <path>` / `--dir <dir>` / `--dry-run` / `--self-test`；RUN 目录创建、manifest 写入、results.json 消费、specMap/unregistered 生成、退出码语义。
- [x] Add: `e2e-evidence.md`：契约章节（目录布局、manifest 字段、results.json 消费边界、TC 证据入口规则、unregistered 枚举、退出码、WI11/WI12 边界）。
- [x] Add: `e2e-runbook.md` 增"结果契约与 RUN 目录"节（指向新指南，不复制）；`docs/testing/index.md` 指针；`id-namespaces.md` RUN 行 Consumers 列把 `e2e-run.mjs` 的归属从 WI12 改为 WI10（本计划交付）。
- [x] Proof: `node tools/e2e-run.mjs --self-test` exit 0（≥10 类故障注入：results.json 坏 JSON、manifest 缺字段、RUN-ID 语法坏、tc 未登记、feat 漂移、spec 文件缺失、unregistered 类型错、重复 RUN-ID、目录创建失败、退出码透传）；`--dry-run --spec <任一有头 spec>` 产出预览且不落盘。

Exit Criteria:

- [x] 自检逐类故障被精确抓出；绿色 fixture 零误报。
- [x] dry-run 的参数组装与 manifest 预览正确（记录输出）。
- [x] 指南与 runbook 同步；未改动 spec 文件与 `run-flux-test.sh`。

## Phase 2 — package.json 接线与离线校验器

Targets: `package.json`, `tools/e2e-run.mjs`
Skill: none

- [x] Add: `e2e:run`（透传参数）、`check:e2e-evidence`（离线校验 `docs/testing/e2e-runs/`）、`check:e2e-evidence:self-test`；`check:e2e-evidence` 接入 `check:traceability`。
- [x] Proof: `npm run check:e2e-evidence`（无 RUN 目录 → exit 0 报告 0 runs）、`npm run check:e2e-evidence:self-test`、fixture RUN 目录注入后抓违规（自检覆盖）；`npm run check:traceability` 全量 exit 0。

Exit Criteria:

- [x] 三脚本可用且语义与指南一致；聚合仍绿。
- [x] 离线校验对 results.json 缺失/坏 JSON/manifest 缺字段/tc 未登记/feat 漂移逐类抓出。

## Phase 3 — 真实运行旁证（可选）与收口

Targets: `docs/logs/2026/12-22.md`
Skill: git

- [x] Proof（可选旁证）：若后端可用，`node tools/e2e-run.mjs --spec tests/e2e/flux/business-actions/sal-return.action.flux-spec.ts` 产出真 RUN 目录并通过 `check:e2e-evidence`；否则记录"后端不可用，dry-run + 自检为证"（Decision 4）。RUN 目录若产出，纳入交付。**实况：BASE_URL `http://127.0.0.1:8011` 探测不通（curl 000），后端不可用，未产出真 RUN；dry-run + 自检为证。**
- [x] Proof: `npm run check:traceability` 全量 exit 0；单跑 `check:e2e-evidence`、`:self-test`、`check:test-registry` 留证据。
- [x] Add: 每日开发日志顶部（`docs/logs/2026/12-22.md`）收口条目：契约/包装器、验证方式（真实运行或 dry-run）、验证状态。
- [x] Follow-up: `## Deferred But Adjudicated` 每条带 owner 与重开触发。

Exit Criteria:

- [x] `npm run check:traceability` exit 0（全量）。
- [x] 运行证据方式如实记录（真实 RUN 或 dry-run）。
- [x] `docs/logs/2026/12-22.md` 有条目；`node tools/plan-status.mjs --check <本计划>` 通过。

## Execution

- Executor: wi10-executor
- 2026-12-22：Phase 1 `tools/e2e-run.mjs`（薄包装 run-flux-test.sh，强制 `--reporter json=…,junit=…`，RUN 目录 `docs/testing/e2e-runs/<RUN-ID>/`，manifest/unregistered/specMap，退出码 Decision 5）+ `docs/architecture/e2e-evidence.md` 契约；runbook/index/id-namespaces（RUN 行 Consumers `e2e-run.mjs` 归 WI10）同步。Phase 2 package.json 三脚本接线，`check:e2e-evidence`(:self-test) 接入 `check:traceability`；新指南登记 `doc-registry.yaml` DOC-0371 并 `check-id-lifecycle --update` 入账本。Phase 3 后端 8011 不可达（curl 000），未产出真 RUN，按 Decision 4 以 dry-run + 自检为证；未动 spec 文件、`scripts/run-flux-test.sh`、flux-test 仓与业务代码。

## Draft Review Record

- dispatch review #review-20261222T0810-2026-12-22-0800-1-wi10-flux-test-evidence-contract-1-4e7a8b12 to wi10-reviewer
- 2026-12-22：iteration 1，共识 pass #review-20261222T0810-2026-12-22-0800-1-wi10-flux-test-evidence-contract-1-4e7a8b12

## Verification

- payload 441a8a32058be399114eee8fa1d059bfe4aabf5452a94e9a5a83dc29516eb8f5 base=b1543dbaed6a6fc22a47ab5d2dad2cd397adcc30 paths=["docs/context/doc-registry.yaml","docs/context/id-ledger.json","docs/context/id-namespaces.md","docs/architecture/e2e-evidence.md","docs/logs/2026/12-22.md","docs/plans/knowledge-evidence-traceability/2026-12-22-0800-1-wi10-flux-test-evidence-contract.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","docs/testing/e2e-runbook.md","docs/testing/index.md","package.json","tools/e2e-run.mjs"]
- pass e2e-run-dry 20261222T0015 exit=0 payload=441a8a32058be399114eee8fa1d059bfe4aabf5452a94e9a5a83dc29516eb8f5
- pass e2e-evidence 20261222T0015 exit=0 payload=441a8a32058be399114eee8fa1d059bfe4aabf5452a94e9a5a83dc29516eb8f5
- pass traceability 20261222T0015 exit=0 payload=441a8a32058be399114eee8fa1d059bfe4aabf5452a94e9a5a83dc29516eb8f5
- pass plan-status 20261222T0015 exit=0 payload=441a8a32058be399114eee8fa1d059bfe4aabf5452a94e9a5a83dc29516eb8f5

## Closure

- dispatch audit #audit-20261222T0825-2026-12-22-0800-1-wi10-flux-test-evidence-contract-1-d0b8c3e7 to wi10-auditor
- accepted #audit-20261222T0825-2026-12-22-0800-1-wi10-flux-test-evidence-contract-1-d0b8c3e7: 实仓复跑全绿（check:e2e-evidence 0 runs exit 0、:self-test exit 0、dry-run exit 0 且 docs/testing 校验和零变化、check:test-registry/check:traceability exit 0、/tmp scratch 违规 exit 1 + IO 错 exit 2、快照重算一致）；包装器只追加 reporter 参数未改 run-flux-test.sh 与任何 spec；RUN grammar 经 parseSpecDoc 复用（自检 fixture 内嵌字面正则仅测试用，非实现路径）；后端 8011 实测不通（curl 000）与 Decision 4 dry-run+自检证据记录相符；DOC-0371 登记属规范性文档覆盖的必要后果（同 WI7 DOC-0369 先例），spec 头坏 exit 2 已写入指南 §4 判可接受；路线图未勾选、payload 441a8a32…b8f5 重算一致、无关 dirty 文件（app-erp-all pom/yaml、_gen Java）不在 payload。 payload=441a8a32058be399114eee8fa1d059bfe4aabf5452a94e9a5a83dc29516eb8f5 ownership=whole-files

## Deferred But Adjudicated

### 295 spec 的 unregistered 长尾

- Classification: `watch-only residual`
- Why Not Blocking Closure: unregistered 清单是显式交付物；回溯归 WI13。
- Successor Required: `yes`（WI13）
- Reopen Trigger: WI13 启动时。

### 真实全量 E2E 运行证据

- Classification: `watch-only residual`
- Why Not Blocking Closure: 门禁是契约与自检（Decision 4）；全量运行的 RUN 证据随环境可用随时可补，不阻塞协议落地。
- Successor Required: `yes`（WI12 运行清单/报告落地时）
- Reopen Trigger: 后端可用或 WI12 启动时。

### RUN 目录位置与 WI12 对齐

- Classification: `watch-only residual`
- Why Not Blocking Closure: 本计划 Decision 2 把 manifest 放 `docs/testing/e2e-runs/<RUN-ID>/`，而 roadmap WI12 与 `id-namespaces.md` RUN SSOT 写 `test-results/<RUN-ID>/manifest.json`；WI12 计划起草时必须二选一（迁移目录或修订 SSOT），避免两个 RUN 目录并存。
- Successor Required: `yes`（WI12）
- Reopen Trigger: WI12 计划起草时。

### 录屏与运行登记表

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 归 WI11/WI12。
- Successor Required: `yes`（WI11/WI12）
- Reopen Trigger: 各自 WI 启动时。
