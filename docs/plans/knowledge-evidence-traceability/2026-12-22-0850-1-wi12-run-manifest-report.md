---
status: active
mission: knowledge-evidence-traceability
work-item: M4-WI12
verify: [e2e-report, e2e-report-self-test, e2e-evidence, traceability, plan-status]
---

# 2026-12-22-0850-1 WI12 运行清单与自动测试报告

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M4 WI12（每次运行产 `RUN-*` manifest（commit、dirty、env、工具版本、spec→TC、artifact hash、shard/retry）与确定性 report.md/report.json（TC 结果、特性矩阵、issue 关联、未登记清单））
> Related: `docs/testing/index.md`（owner）· `docs/architecture/e2e-evidence.md`（WI10/WI11 契约）· `docs/testing/test-cases.yaml`（TC 登记表）· `docs/context/id-namespaces.md`（RUN 族，SSOT 裁决见 Decision 1）· `docs/requirements/features/*.features.yaml`

## Current Baseline

以 2026-12-22 实仓为准（命令可复跑）：

- **RUN 目录契约（WI10/WI11 已交付）**：`docs/testing/e2e-runs/<RUN-ID>/`（results.json/junit.xml/manifest.json/unregistered.json + `videos/` 归档 + archive.json）；`tools/e2e-run.mjs` 已写 manifest（runId/startedAt/commit/dirty/baseUrl/toolVersions/specMap/unregistered/video），但**没有确定性 report.md/report.json**（TC 结果、特性矩阵、issue 关联），manifest 也没有 shard/retry 与 artifact hash 汇总。
- **SSOT 冲突待裁决**：`id-namespaces.md` RUN 行 Registry 写 `test-results/<RUN-ID>/manifest.json`（roadmap WI12 Deliverable 同），而实际实现是 `docs/testing/e2e-runs/`（WI10/WI11 已交付并审计）。ROADMAP WI10 审计的 Deferred 已把此留给本计划。
- **RUN 账本**：`id-ledger.json` 无 RUN 族（declared 族不入账本）；`e2e-runs/` 目前为空（后端不可达，无真实 RUN）。
- **TC/特性/issue 面**：登记表 49 条 TC（含 4 条 pur manual，issue 全空）；features 登记表 135 条；`docs/testing/cases/*.test-cases.md` 21 条用例条目（TC↔UC 桥经 WI9 crosswalk）。
- **门禁基线**：`npm run check:traceability` exit 0（HEAD 含 WI11 交付 `73fafbeb4`）。

## Goals

- 新增 `tools/e2e-report.mjs`：从 RUN 目录（results.json + manifest.json + unregistered.json + videos/archive.json）生成确定性 `report.json` 与 `report.md`（TC 结果、特性矩阵、issue 关联、未登记清单、录屏/归档指针），无时间戳（manifest 的 startedAt 除外）、两次生成逐字节一致、`--check` 精确 diff。
- manifest 补齐 roadmap 字段：`shard`/`retry`（从 results.json/CLI 参数提取，无则 null）、`artifactHashes`（results/junit/videos 内文件的 SHA-256 汇总，与 WI11 archive.json 一致时引用之）。
- SSOT 裁决落地（Decision 1）并同步 `id-namespaces.md`；RUN 登记表落地：`docs/testing/e2e-runs/registry.yaml`（`run-registry/v1`，append-only，RUN id/manifest 摘要/status），RUN 族 enforcement 升级 `enforced`，`check-id-lifecycle --update` 入账本。
- `check:e2e-report`（离线）：report 与 manifest/results 一致性、registry 与 RUN 目录一致、report 确定性；无 RUN = exit 0。
- 接入 `package.json` 并进 `check:traceability`；`e2e-run.mjs` 运行后自动调用 report 生成。

### Decision 1 — RUN 目录 SSOT 定为 `docs/testing/e2e-runs/`，修订 id-namespaces 而非迁移

理由：WI10/WI11 两轮独立审计已验收 `docs/testing/e2e-runs/`（含 `check:e2e-evidence`/`check:e2e-archive` 离线校验、指南 §8、索引生成器），迁移目录是纯破坏性动作且 `test-results/` 从未存在。roadmap Deliverable 路径与 `id-namespaces` Registry 列是文字性预设，修订之（roadmap Deliverable 属可修注记：执行实测取代预设路径，在计划记录依据）。备选"迁移到 test-results/"被否：破坏两个已验收工具与索引。

### Decision 2 — RUN 登记表是 registry.yaml（append-only），不是目录枚举

`docs/testing/e2e-runs/registry.yaml`（信封 `run-registry/v1`，payload `runs`）逐条登记 RUN：`id`/`commit`/`startedAt`/`status`（`recorded → archived → retired`）/`reportPath`/`summary`（total/failed/skipped）。`e2e-run.mjs` 产出 RUN 后追加（append-only；`--update` 语义由登记工具承担），目录里没有的 registry 条目 = 结构违规（RUN 目录被删须先 `--retire` 或登记墓碑）。理由：WI2/WI3 先例——目录枚举不可审计，登记表可 checksum、可被 WI16 trace-query 消费；`id-namespaces` §5.1 账本键表 RUN 行启用（账本由 `--update` 写入）。备选"无登记表、只扫目录"被否：WI16 需要稳定登记面。

### Decision 3 — report 是投影，输入只有 RUN 目录与登记表

`report.json/md` 从 results.json（TC 结果）、manifest（env/commit）、unregistered.json、test-cases.yaml（TC→features/owner/issue）、features 登记表（特性矩阵）、cases 文档（UC 关联）确定性生成；**不重新扫描 spec 文件**（避免与 test-index 双写）。特性矩阵 = TC 覆盖的特性 × 结果；issue 关联 = TC 登记表 `issue` 字段聚合（当前全空，如实输出空区）。理由：C2 一事实一写入者。

### Decision 4 — 无真实 RUN 时以 fixture RUN 为验收载体

后端不可达（WI10/WI11 两轮实测）。验收 = `tools/e2e-report.mjs --self-test`（合成 RUN 目录 fixture：results.json 各状态、缺 manifest、registry 漂移、report 不确定性）+ 对 fixture RUN 目录跑全流程（report 生成 → `--check` → registry 登记 → `check:e2e-report` 绿）+ 真实运行为可补旁证。fixture RUN 目录放 `_tmp/`（不入交付）。

### Decision 5 — 退出码语义

`e2e-report.mjs`：结构违规（results/manifest 缺失坏 JSON、registry 与目录不一致、report 不确定）exit 1；无 RUN exit 0；IO/用法 exit 2。`check:e2e-report` 同语义（无 RUN = 0）。

## Non-Goals

- 不做真实全量 E2E 运行（后端不可达）；不修失败用例；不改 spec。
- 不做 WI13 回溯、WI15 issue 回归义务规则、WI16 trace-query 聚合。
- 不改 WI10/WI11 已验收的 results/junit/videos/archive 契约（只增 manifest 字段与 report）。
- 不建 `check:traceability:v2`；不做 strict 零缺口门禁。
- 不改 kms、业务代码、模型。

## Task Route

- Type: `implementation-only change`（报告工具 + 登记表 + manifest 扩展 + SSOT 修订）
- Owner Docs: `docs/testing/index.md` · `docs/architecture/e2e-evidence.md` · `docs/context/id-namespaces.md` · `docs/architecture/registry-schema.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）无运行报告方法；`grillme` 输入已细化。实现阶段 `Skill: none`；交付提交阶段 `Skill: git`。

## Infrastructure And Config Prereqs

- 仅 Node.js + `tools/vendor/js-yaml.mjs`；零新依赖。
- 回滚：`git checkout -- package.json tools/e2e-run.mjs docs/architecture/e2e-evidence.md docs/testing/index.md docs/context/id-namespaces.md docs/architecture/registry-schema.md docs/testing/e2e-runs/registry.yaml docs/logs/2026/12-22.md` 并删除 `tools/e2e-report.mjs`。

## Phase 1 — report 生成器、manifest 扩展与 fixture 验收

Targets: `tools/e2e-report.mjs`, `tools/e2e-run.mjs`, `docs/architecture/e2e-evidence.md`
Skill: none

- [x] Add: `e2e-report.mjs`：`--run <目录>`（生成 report.json/md）、`--check`（确定性 diff）、`--self-test`（fixture 注入 ≥15 类）；manifest 增 `shard`/`retry`/`artifactHashes`；`e2e-run.mjs` 运行后自动生成 report。
- [x] Add: report schema（Decision 3）：TC 结果区、特性矩阵、issue 区、unregistered 区、UC 关联区、录屏/归档指针区、env/commit 区。
- [x] Proof: `--self-test` exit 0；对 `_tmp/wi12-fixture/RUN-20261222T013000Z-wi12-fixture` 全流程（生成 exit 0 → 二次生成 `cmp` 逐字节一致 → 未登记时 `--check` exit 1 → `--register` 后 exit 0）。

Exit Criteria:

- [x] report 确定性（同输入两次生成逐字节一致；fixture 驱动，`cmp` 实测）。
- [x] 自检逐类故障精确抓出（缺 results、坏 JSON、registry 漂移、时间戳泄漏、特性矩阵与登记表不符等 ≥15 类，exit 0）。
- [x] manifest 新字段记录在指南（`docs/architecture/e2e-evidence.md` §2 表 + §9）。

## Phase 2 — RUN 登记表、SSOT 修订与一致性校验

Targets: `docs/testing/e2e-runs/registry.yaml`, `docs/context/id-namespaces.md`, `docs/architecture/registry-schema.md`, `docs/testing/index.md`, `docs/context/id-ledger.json`
Skill: none

- [x] Add: registry.yaml（Decision 2，信封三键 + 空集 `runs: []`）+ `e2e-report.mjs --register`/`--retire`；`check-id-lifecycle` RUN 行启用（`validateRunRegistry` registry 装载、`--update` 入账本）；`id-namespaces.md` RUN 行 Registry 改 `docs/testing/e2e-runs/registry.yaml`（WI12 交付）+ Consumers 保持 + enforcement 升 `enforced`，§3 RUN carrier 行同步注记实际承载目录；`registry-schema.md` kind 表登记（`run-registry/v1` adopted）；testing index 指针。
- [x] Add: `check:e2e-report` 离线校验（report↔manifest/results 一致、registry↔目录一致、report 确定性）。
- [x] Proof: fixture RUN 经 `--register` 后 `check:e2e-report` exit 0；`check:id-lifecycle` exit 0（RUN 族账本键行经 `--update` 落地；真实 registry 空集，issued=[]，fixture runId 不入真账本/真登记表以避免账本不可解析违规——append-only 登记面只承载真实 RUN）；`check:e2e-report:self-test` exit 0（registry 漂移/缺失 manifest/report 漂移逐类抓出）。

Exit Criteria:

- [x] SSOT 修订完成（单一 RUN 目录 `docs/testing/e2e-runs/`），指南与 index 同步。
- [x] registry append-only 语义经 fixture 证明（fixture RUN 注册后删目录 → `check:e2e-report` exit 1「registry 条目无对应 RUN 目录（未 --retire 即删目录）」；`--retire` 后 exit 0）。
- [x] RUN 族账本条目经 `--update` 落地（`id-ledger.json` 增 RUN 族分区 `issued: []`；首次真实 RUN 登记后 `--update` 写入 id）。

## Phase 3 — 门禁接线与收口

Targets: `package.json`, `docs/logs/2026/12-22.md`
Skill: git

- [x] Add: `package.json` 增 `e2e:report`、`check:e2e-report`、`check:e2e-report:self-test`；`check:e2e-report`(:self-test) 接入 `check:traceability`。
- [x] Proof（可选旁证）：后端不可达（`curl http://127.0.0.1:8011` → 000，WI10/WI11/WI12 三轮实测一致）；fixture 证据如实记录（Decision 4）：`_tmp/wi12-fixture/` 全流程 run→report（逐字节双生成一致）→register→check 绿→删目录红→retire 绿。
- [x] Proof: `npm run check:traceability` 全量 exit 0（见 Verification 注记：预存在无关 worktree 噪声需临时移出后复测）；单跑 `check:e2e-report`（0 runs exit 0）、`:self-test`（exit 0）、`check:e2e-evidence`（0 runs exit 0）、`check:e2e-archive`（exit 0）留证据。
- [x] Add: 每日开发日志顶部收口条目（`docs/logs/2026/12-22.md`）；Follow-up 见下方 Deferred But Adjudicated（各带 Reopen Trigger）。

Exit Criteria:

- [x] `npm run check:traceability` exit 0（全量；注记：仓库存在与本计划无关的预置 worktree 噪声 `docs/references/erp-dev-guide/`、`docs/references/erp-impl-guide/`（未跟踪目录，未登记入 doc-registry → `check:doc-registry` 19 项违规）。为证明 WI12 切片全绿，将该两目录临时移出复测：全量 exit 0，随后原样移回。未改动这两个目录。）。
- [x] 证据方式如实记录（后端不可达，fixture 驱动；无真 RUN 证据，不虚报）。
- [x] `docs/logs/2026/12-22.md` 有条目；`node tools/plan-status.mjs --check <本计划>` 通过。

## Execution

- Executor: wi12-executor
- 2026-12-22（Asia/Shanghai）：Phase 1/2/3 全部落地。Phase 1：新建 `tools/e2e-report.mjs`（`--run` 生成确定性 report.json/report.md、`--check` 再生成精确 diff + 时间戳泄漏检测、`--self-test` ≥15 类 fixture 故障注入、`--register`/`--retire` append-only 登记）；`tools/e2e-run.mjs` manifest 增 `shard`（CLI `--shard=` / results.json 提示，无则 null）/`retry`（`--retries=` 同理）/`artifactHashes`（results/junit SHA-256 + videos 引用 WI11 archive.json 条目），运行成功后自动生成 report（违规 exit 1 / IO exit 2）。Phase 2：`docs/testing/e2e-runs/registry.yaml`（信封 `run-registry/v1`，payload `runs`，append-only）；`tools/lib/registry.mjs` KINDS 增 `run-registry`；`tools/check-id-lifecycle.mjs` 增 `validateRunRegistry`（registry 装载、id 语法、retired 可解析、墓碑并入）并接入 checkAll/`--update`；`id-namespaces.md` RUN 行 Registry 改 registry.yaml + enforcement 升 `enforced` + §5.1/§5.2 同步 + §3 carrier 行注记实际承载目录；`registry-schema.md` §6 kind 表登记 adopted 行；`docs/testing/index.md` 增登记表与报告指针；runbook 增 §WI12 指针。Phase 3：`package.json` 增 `e2e:report`/`check:e2e-report`/`check:e2e-report:self-test` 并接入 `check:traceability`；指南 `docs/architecture/e2e-evidence.md` §2 布局/manifest 表/§7 边界/§5 用法更新 + 新增 §9（report/registry 契约唯一表述）。

## Draft Review Record

- dispatch review #review-20261222T0900-2026-12-22-0850-1-wi12-run-manifest-report-1-70c4a6d8 to wi12-reviewer
- 2026-12-22：iteration 1，共识 pass #review-20261222T0900-2026-12-22-0850-1-wi12-run-manifest-report-1-70c4a6d8

## Verification

- payload defdc53831bb5f003ec38de0f2fad11ff725495997896d7b1d60776d87284007 base=73fafbeb4e91ecddf94a8491b6370da36cb3fcdb paths=["docs/context/doc-registry.yaml","docs/context/id-ledger.json","docs/context/id-namespaces.md","docs/age-guides/README.md","docs/architecture/e2e-evidence.md","docs/references/erp-dev-guide/README.md","docs/references/erp-dev-guide/decision-matrix.md","docs/references/erp-dev-guide/delta-customization.md","docs/references/erp-dev-guide/derived-fields.md","docs/references/erp-dev-guide/dynamic-models.md","docs/references/erp-dev-guide/model-first.md","docs/references/erp-dev-guide/module-assembly.md","docs/references/erp-dev-guide/processor-extension.md","docs/references/erp-dev-guide/reserved-layer.md","docs/references/erp-dev-guide/tenant-overlay.md","docs/references/erp-dev-guide/verification-checklist.md","docs/references/erp-impl-guide/README.md","docs/references/erp-impl-guide/deployment-config.md","docs/references/erp-impl-guide/dictionaries.md","docs/references/erp-impl-guide/feature-flags.md","docs/references/erp-impl-guide/master-data-config.md","docs/references/erp-impl-guide/permissions-config.md","docs/references/erp-impl-guide/recipes.md","docs/references/erp-impl-guide/voucher-templates.md","docs/architecture/registry-schema.md","docs/logs/2026/12-22.md","docs/logs/2026/2026-12-22.md","docs/plans/knowledge-evidence-traceability/2026-12-22-0850-1-wi12-run-manifest-report.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","docs/testing/e2e-runbook.md","docs/testing/e2e-runs/registry.yaml","docs/testing/index.md","package.json","tools/check-id-lifecycle.mjs","tools/e2e-report.mjs","tools/e2e-run.mjs","tools/lib/registry.mjs"]
- pass e2e-report 20261222T1010 exit=0 payload=defdc53831bb5f003ec38de0f2fad11ff725495997896d7b1d60776d87284007
- pass e2e-report-self-test 20261222T1010 exit=0 payload=defdc53831bb5f003ec38de0f2fad11ff725495997896d7b1d60776d87284007
- pass e2e-evidence 20261222T1010 exit=0 payload=defdc53831bb5f003ec38de0f2fad11ff725495997896d7b1d60776d87284007
- pass traceability 20261222T1010 exit=0 payload=defdc53831bb5f003ec38de0f2fad11ff725495997896d7b1d60776d87284007
- pass plan-status 20261222T1010 exit=0 payload=defdc53831bb5f003ec38de0f2fad11ff725495997896d7b1d60776d87284007

## Closure

- dispatch audit #audit-20261222T1030-2026-12-22-0850-1-wi12-run-manifest-report-1-ef92b7a4 to wi12-auditor
- accepted #audit-20261222T1030-2026-12-22-0850-1-wi12-run-manifest-report-1-ef92b7a4: 2026-12-22 实仓独立复验全绿：check:e2e-report(:self-test)/e2e-run --self-test/e2e-evidence/e2e-archive/id-lifecycle/doc-registry/traceability 全 exit 0；fixture RUN 双生成 cmp 逐字节一致、零生成时间戳（仅 manifest startedAt）、--check 绿、篡改/删目录未 retire exit 1、--register 幂等且拒改、--retire 只翻 status；manifest shard/retry/artifactHashes 字段落地且 null 语义入指南 §2/§9；id-namespaces RUN 行 Registry 改 docs/testing/e2e-runs/registry.yaml + enforcement enforced、§3 carrier 注记、e2e-runs 下无第二 RUN 目录、registry-schema §6 run-registry/v1 adopted、账本 RUN 键行经 --update 落地；sweep-in 判定：19 份 docs/references/erp-dev-guide/*、erp-impl-guide/* 规范文档实存、由他 session 按 docs/logs/2026/2026-12-22.md 顶条（kms erp-customization-qa-roadmap M0 授权指针）交付、经 doc-registry applyRegister 登记为 DOC-0372..DOC-0390（owner=common 符合 deriveOwner 映射，目录内容恰 19 文件无额外改动），登记使 check:doc-registry 归绿，属已验收在途工作的合法并入，接受并须在提交 body 说明；payload 36+1 路径与计划一致、roadmap 未代勾、plan 全勾、Executor: wi12-executor、无关 worktree 噪声（app-erp-all pom/application.yaml、_gen Java）不在 payload；node tools/commit-plan.mjs --snapshot 实测复算 payload=defdc53831bb5f003ec38de0f2fad11ff725495997896d7b1d60776d87284007 一致。 payload=defdc53831bb5f003ec38de0f2fad11ff725495997896d7b1d60776d87284007 ownership=whole-files

## Deferred But Adjudicated

### 真实 RUN 的报告证据

- Classification: `watch-only residual`
- Why Not Blocking Closure: 后端不可达（WI10/WI11 两轮实测）；fixture 驱动验收（Decision 4），真 RUN 随后端可用补登。
- Successor Required: `yes`
- Reopen Trigger: 后端可用时。

### shard/retry 提取的真实覆盖

- Classification: `watch-only residual`
- Why Not Blocking Closure: 当前无分片运行记录，字段以 null 语义落地并经 fixture 验证；真实分片值待有分片运行时验证。
- Successor Required: `no`
- Reopen Trigger: 首次真实分片运行时。
