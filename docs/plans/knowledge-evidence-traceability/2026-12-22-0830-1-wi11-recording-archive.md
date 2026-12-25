---
status: active
mission: knowledge-evidence-traceability
work-item: M4-WI11
verify: [e2e-archive, e2e-archive-self-test, traceability, plan-status]
---

# 2026-12-22-0830-1 WI11 录屏归档与回放

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M4 WI11（用 flux-test `--video`（JPEG keyframe JSON）与失败 trace `session.json`，按 RUN/TC/spec 归档，生成可回放索引并校验 checksum；默认保留策略与全量证据 run 分离）
> Related: `docs/testing/e2e-runbook.md`（owner）· `docs/architecture/e2e-evidence.md`（WI10 契约）· `docs/context/id-namespaces.md`（RUN/TC 族）· ../nop-chaos-flux/packages/flux-test-server/dist/artifacts.js（keyframe/trace 格式，只读参照）

## Current Baseline

以 2026-12-22 实仓为准（命令可复跑）：

- **flux-test 产物面**（实读 ../nop-chaos-flux/packages/flux-test-server/dist/，只读）：`--video` 开启后按 spec 采集 screencast JPEG keyframe（base64 入 `capture.frames[]`，每帧 `{bytesBase64, at}`；上限 `VIDEO_MAX_FRAMES`（600/32MB）截断置 `videoTruncated`；失败 spec 额外解码 screencast 帧进 trace）；失败/超时 spec 采集 `session.json` trace（`<specBase>.session.json`，仅失败/超时或内核附着时存在，checkpoint <5 时 state `missing`）；`artifacts.js` 的 `finalizeSpecCapture` 落盘。录屏**不是可播放视频文件**，是 JPEG keyframe JSON。
- **本仓现状**：`tools/e2e-run.mjs`（WI10）已产出 RUN 目录契约（`docs/testing/e2e-runs/<RUN-ID>/`：results.json/junit.xml/manifest.json/unregistered.json）但**不传 `--video`**；无 `videos/`、无 checksum、无回放索引、无保留策略。后端 BASE_URL 不可达（WI10 审计实测 curl 000），真实运行不可用。
- **门禁基线**：`npm run check:traceability` exit 0（HEAD 含 WI10 交付 `0bf6d80fd`）。

## Goals

- 新增 `tools/e2e-archive.mjs`：为 RUN 目录归档录屏/trace 产物——`e2e-run.mjs` 增加 `--video` 透传（写 manifest `video: true`）；归档器把 CLI 产出的 keyframe/trace 文件按 `videos/<specBase>/` 布局收进 RUN 目录，计算每文件 SHA-256 写 `archive.json`（checksum + 字节数 + 帧数 + truncated 标志），并生成 `docs/generated/e2e-recordings/index.html`（按 RUN → spec 列出回放条目，纯静态、无构建依赖）。
- 回放索引页内嵌 JPEG 帧序列播放器（逐帧步进/播放，纯 vanilla JS，双击打开即可用）；失败 trace（session.json）链接到文件。
- 默认保留策略：`e2e-run.mjs --video` 只保留**失败/超时 spec** 的录屏（`--keep all` 才全量保留）；`tools/e2e-archive.mjs --prune <RUN目录>` 按策略清理并复算 checksum。
- `check:e2e-archive`（离线）：归档目录结构、checksum 复算一致、manifest 一致性、索引页引用的文件存在；无归档目录 = exit 0（与 WI10 口径一致）。
- 接入 `package.json` 并进 `check:traceability`。

### Decision 1 — 归档器消费 CLI 已落盘产物，不重写采集逻辑

keyframe/trace 的采集、截断、解码全部由 flux-test CLI 完成（`artifacts.js`）；`e2e-archive.mjs` 只做**移动 + 校验 + 索引**（源目录 → RUN/videos/，SHA-256，manifest 增补）。理由：采集语义在 flux-test 仓（C6 边界），本仓复制必漂移。备选"在 wrapper 里解析 capture JSON 重写帧文件"被否。

### Decision 2 — checksum 以文件为单位，索引只引用不内嵌大对象

`archive.json` 记录每个归档文件的 `{path, sha256, bytes, kind: keyframes|trace|session}` 与 spec 级 `{frames, videoTruncated}`；索引页引用相对路径并按需 fetch JSON（不把 base64 帧内嵌 HTML）。理由：索引确定性（无时间戳）、单文件校验、`--check` 可精确 diff。

### Decision 3 — 默认保留失败录屏，全量归档显式 opt-in

`--video` 默认 `keep=failure`（失败/超时 spec 才归档录屏；成功 spec 只记 manifest 计数不落帧文件）；`e2e-run.mjs --video=keep-all` 显式全量。理由：磁盘可控（600 帧/32MB/spec × 295 spec 会爆），失败诊断是录屏的主用例（roadmap 原文"默认保留策略与全量证据 run 分离"）。

### Decision 4 — 真实运行仍不是门禁；fixture 驱动自检 + 离线校验是

后端不可达（WI10 实测）。验收 = fixture 驱动的 `--self-test`（合成 keyframe/trace JSON 驱动归档器全流程，含截断、checksum 不符、索引悬空、prune 语义）+ 离线 `check:e2e-archive` 对 fixture RUN 目录的校验 + 真实运行作为可补旁证（如后端恢复）。与 WI10 Decision 4 同口径。

### Decision 5 — 退出码语义

`e2e-archive.mjs`：结构违规（checksum 不符、manifest 缺字段、索引悬空引用）exit 1；无产物/空目录 exit 0；IO/用法错 exit 2。`check:e2e-archive` 同语义（无归档 = 0）。

## Non-Goals

- 不实现视频编码/合成 mp4（keyframe JSON 是 flux-test 的原生形态，roadmap 明载）。
- 不做 RUN 登记表与确定性 report.md/json（WI12）、不做 spec 回溯（WI13）。
- 不改 flux-test 仓任何文件；不改 `scripts/run-flux-test.sh`；不改 WI10 的 results.json/junit 契约。
- 不把归档校验做成 strict 零缺口门禁。
- 不改业务代码、模型、kms。

## Task Route

- Type: `implementation-only change`（归档工具 + wrapper 扩展 + 索引生成 + 文档）
- Owner Docs: `docs/testing/e2e-runbook.md` · `docs/architecture/e2e-evidence.md` · `docs/testing/index.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）无录屏归档方法；`grillme` 输入已细化。实现阶段 `Skill: none`；交付提交阶段 `Skill: git`。

## Infrastructure And Config Prereqs

- 仅 Node.js（零新依赖）；../nop-chaos-flux/packages/flux-test-server/dist/artifacts.js 只读参照。
- 真实运行需后端；不可用时 fixture 自检为证（Decision 4）。
- 回滚：`git checkout -- package.json tools/e2e-run.mjs docs/architecture/e2e-evidence.md docs/testing/e2e-runbook.md docs/testing/index.md docs/logs/2026/12-22.md docs/generated/e2e-recordings/` 并删除 `tools/e2e-archive.mjs`、`docs/testing/e2e-runs/`。

## Phase 1 — 归档器、wrapper `--video`、checksum 与保留策略

Targets: `tools/e2e-archive.mjs`, `tools/e2e-run.mjs`
Skill: none

- [x] Add: `tools/e2e-archive.mjs`（Decision 1/2/3/5）：`--run <RUN目录>` 归档（源目录发现 → `videos/<specBase>/` 移动 → archive.json → 索引生成）、`--prune <RUN目录>`（keep=failure 策略清理 + 复算）、`--check <RUN目录|全部>`、`--self-test`。
- [x] Add: `e2e-run.mjs` 增 `--video[=keep-failure|keep-all]` 透传与 manifest `video` 字段，运行后自动调用归档器。
- [x] Proof: `node tools/e2e-archive.mjs --self-test` exit 0（fixture：正常 keyframes、截断、checksum 不符、trace missing 状态、prune 后归零、索引悬空引用、空目录）；`--dry-run --video` 组装正确。

Exit Criteria:

- [x] 自检逐类故障被精确抓出；绿色 fixture 零误报。
- [x] wrapper 未改 `run-flux-test.sh` 与任何 spec；manifest schema 扩展记录在指南。

## Phase 2 — 回放索引页与文档

Targets: `docs/generated/e2e-recordings/index.html`, `docs/architecture/e2e-evidence.md`, `docs/testing/e2e-runbook.md`, `docs/testing/index.md`
Skill: none

- [x] Add: 索引生成器（归档器内置）：按 RUN → spec 分组、帧序列播放器（vanilla JS：步进/播放/帧号，fetch archive.json 列出的 JSON）、trace/session.json 链接、checksum 显示；确定性输出（无时间戳）、`DO NOT EDIT` 头。
- [x] Add: `e2e-evidence.md` 增"录屏归档与回放"节（布局、checksum、保留策略、索引用法）；runbook 与 testing index 指针。
- [x] Proof: 索引对 fixture RUN 可打开（手动/自检断言结构）；`--check` 对索引引用逐文件校验。

Exit Criteria:

- [x] 索引确定性（两次生成逐字节一致）且引用的文件全部存在。
- [x] 文档同步；无机器块塞入 prose。

## Phase 3 — 门禁接线与收口

Targets: `package.json`, `docs/logs/2026/12-22.md`
Skill: git

- [x] Add: `package.json` 增 `e2e:archive`、`check:e2e-archive`、`check:e2e-archive:self-test`；`check:e2e-archive` 接入 `check:traceability`。
- [x] Proof（可选旁证）：后端可用时 `node tools/e2e-run.mjs --spec <失败或成功 spec> --video` 产出真归档并过 `--check`；否则如实记录 fixture 证据（Decision 4）——已按后者执行：BASE_URL 8011 curl 000（收口时复核），fixture 证据在案（自检 22 类 + `check:e2e-archive` exit 0 + 日志记录）。
- [x] Proof: `npm run check:traceability` 全量 exit 0；单跑 `check:e2e-archive`、`:self-test`、`check:e2e-evidence` 留证据。
- [x] Add: 每日开发日志顶部收口条目；Follow-up 各带 owner 与重开触发。

Exit Criteria:

- [x] `npm run check:traceability` exit 0（全量）。
- [x] 运行证据方式如实记录。
- [x] `docs/logs/2026/12-22.md` 有条目；`node tools/plan-status.mjs --check <本计划>` 通过。

## Execution

- Executor: wi11-executor

## Draft Review Record

- dispatch review #review-20261222T0840-2026-12-22-0830-1-wi11-recording-archive-1-cc7e2f59 to wi11-reviewer
- 2026-12-22：iteration 1，共识 pass #review-20261222T0840-2026-12-22-0830-1-wi11-recording-archive-1-cc7e2f59

## Verification

- payload b3a34a6dfe2261e8734212fa52a9ef46fd3bfa79f937f2077887098d90eda55f base=0bf6d80fdbbebfc469265e4245965758decf9eda paths=["docs/generated/e2e-recordings/index.html","docs/architecture/e2e-evidence.md","docs/logs/2026/12-22.md","docs/plans/knowledge-evidence-traceability/2026-12-22-0830-1-wi11-recording-archive.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","docs/testing/e2e-runbook.md","docs/testing/index.md","package.json","tools/e2e-archive.mjs","tools/e2e-run.mjs"]
- pass e2e-archive 20261222T0029 exit=0 payload=b3a34a6dfe2261e8734212fa52a9ef46fd3bfa79f937f2077887098d90eda55f
- pass e2e-archive-self-test 20261222T0029 exit=0 payload=b3a34a6dfe2261e8734212fa52a9ef46fd3bfa79f937f2077887098d90eda55f
- pass traceability 20261222T0029 exit=0 payload=b3a34a6dfe2261e8734212fa52a9ef46fd3bfa79f937f2077887098d90eda55f
- pass plan-status 20261222T0029 exit=0 payload=b3a34a6dfe2261e8734212fa52a9ef46fd3bfa79f937f2077887098d90eda55f

## Closure

- dispatch audit #audit-20261222T0940-2026-12-22-0830-1-wi11-recording-archive-1-a3f8d1c2 to wi11-auditor
- accepted #audit-20261222T0940-2026-12-22-0830-1-wi11-recording-archive-1-a3f8d1c2: 独立复跑全绿（self-test/check:e2e-archive/e2e-run --self-test/--dry-run --video/check:e2e-evidence/check:traceability exit 0），归档器 6 类 on-disk pattern 与 flux-test artifacts.js 实况一致、SHA-256 复算通过、keep=failure 丢成功产物（/tmp 探针）、keep=all 全量、prune 清 passed 并复算、索引两次生成逐字节一致且零归档/无索引 exit 0；BASE_URL 8011 实测 curl 000，fixture 证据如实（Decision 4）；screenshot 第 6 kind 判定为已记录的合理扩展（guide §8.1 全覆盖枚举）；payload 10 路径快照复算 365d6f99…ef6c 相符，无关脏文件未入 payload，roadmap 未勾选。 payload=b3a34a6dfe2261e8734212fa52a9ef46fd3bfa79f937f2077887098d90eda55f ownership=whole-files

## Deferred But Adjudicated

### 真实 RUN 的录屏证据

- Classification: `watch-only residual`
- Why Not Blocking Closure: 门禁是 fixture 自检 + 离线校验（Decision 4）；真实录屏随后端可用随时可补。
- Successor Required: `yes`（WI12 全量证据 run）
- Reopen Trigger: 后端可用或 WI12 启动时。

### 视频合成（mp4）

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: keyframe JSON 是 flux-test 原生形态（roadmap 明载），合成编码无消费方。
- Successor Required: `no`
- Reopen Trigger: 出现明确的 mp4 消费方时。
