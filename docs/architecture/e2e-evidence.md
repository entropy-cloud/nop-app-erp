# E2E 证据与结果契约（WI10）

> Owner: 本指南（flux-test 运行证据的唯一契约表述）· 工具: `tools/e2e-run.mjs`
> Related: `docs/testing/e2e-runbook.md`（E2E 运行 owner，含启动方式）· `docs/architecture/test-annotation.md`（spec 头规范）· `docs/testing/test-cases.yaml`（TC 登记表）· `docs/context/id-namespaces.md`（RUN 族 grammar 唯一书写处）
> Roadmap: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M4 WI10

## 1. 定位：薄包装

`tools/e2e-run.mjs` 是 `scripts/run-flux-test.sh` 的**薄包装**（唯一入口不变）：在用户参数后追加 `--reporter json=<runDir>/results.json,junit=<runDir>/junit.xml`（不改动脚本既有参数），调用后消费其退出码与产物。重试/分片/driver/解包语义仍在 flux-test 与脚本侧，本工具不重实现。

## 2. RUN 目录布局与 manifest

```text
docs/testing/e2e-runs/<RUN-ID>/
├── results.json      # flux-test CLI reporter 产物（契约以 flux-test 为准；TC 级消费归 e2e-report.mjs，见 §9）
├── junit.xml         # JUnit reporter 产物
├── manifest.json     # 本工具写入（见下）
├── unregistered.json # 本工具写入：[{ spec, reason: "no-header" }]
├── report.json       # WI12：确定性报告（e2e-report.mjs，运行后自动生成；见 §9）
├── report.md         # WI12：确定性报告的人读视图（同输入逐字节一致）
└── videos/           # WI11 录屏归档（见 §8）
```

RUN-ID = `RUN-<UTC yyyyMMddTHHmmssZ>[-slug]`，grammar 与 `docs/context/id-namespaces.md` §2 RUN 行一致（工具内经 `parseSpecDoc` 复用该正则，不内嵌第二份）。

`manifest.json` 字段（WI10 交付骨架；WI11 加 `videos/`、WI12 加 `report.md/json` 与登记表时扩展）：

| 字段 | 含义 |
| --- | --- |
| `runId` | 必须与目录名一致且符合 RUN grammar |
| `startedAt` | 运行起始 ISO 时间 |
| `commit` / `dirty` | 运行时 git HEAD 与工作区状态 |
| `baseUrl` | `BASE_URL`（默认 `http://127.0.0.1:8011`） |
| `toolVersions` | node / flux-test-support / wrapper 版本 |
| `specMap` | 有头 spec 的 `{spec, tc, feat[]}` 数组（TC 证据入口；无头 spec 不入此表） |
| `unregistered` | 无头 spec 清单（与 `unregistered.json` 同内容） |
| `artifacts` | 产物指针 `{name, path}` |
| `video` | WI11 扩展：`{enabled: boolean, keep: "failure"\|"all"\|null}`（`--video` 透传时 `enabled=true`；keep 策略语义见 §8） |
| `shard` / `retry` | WI12 扩展：CLI 透传参数提取（`--shard=<v>` / `--retries=<n>`，results.json 同名字段优先），无则 `null`（语义：未分片/未重试） |
| `artifactHashes` | WI12 扩展：`{ "results.json": {sha256}, "junit.xml": {sha256}, videos: { source: "videos/archive.json", archive: {sha256}, files: [{path, sha256}] } | null }`；videos 面与 WI11 `archive.json` 一致时**引用其条目**（不重复计算） |

## 3. spec 头 = TC 证据入口（Decision 3）

- `specMap` 只含有头 spec（`feat:`/`tc:` 解析复用 `tools/gen-test-index.mjs#parseFluxHeader`）。
- 校验规则（结构违规，exit 1）：`tc` 未登记（不在 `docs/testing/test-cases.yaml`）或 `feat` 集合与登记表 `features` 不相等（漂移）。
- 无头 spec 是**合法未登记状态**：全部显式列入 `unregistered.json`（原因枚举当前仅 `no-header`），不影响退出码；回溯归 WI13。

## 4. 退出码语义（Decision 5）

| 场景 | 退出码 |
| --- | --- |
| flux-test 失败 | 透传其退出码（非 0 原样返回） |
| 包装器自身错误（JAR 缺失、spec 文件缺失、spec 头坏、RUN 目录创建/manifest 写失败） | 2 |
| 成功 | 0（打印 RUN-ID 与 unregistered 计数） |
| `--check` 结构违规（results.json 缺失/坏 JSON、manifest 缺字段、tc 未登记、feat 漂移、RUN-ID 语法坏等） | 1 |
| `--check` 无 RUN 目录 | 0（报告 `0 runs`，不虚报证据） |
| `--check` 工具/IO 错误 | 2 |

## 5. 用法

```bash
node tools/e2e-run.mjs --spec tests/e2e/flux/business-actions/sal-return.action.flux-spec.ts
node tools/e2e-run.mjs --dir tests/e2e/flux/visual
node tools/e2e-run.mjs --spec <path> --dry-run   # 组装参数 + manifest 预览，不落盘
node tools/e2e-run.mjs --check                   # 离线校验 docs/testing/e2e-runs/（npm run check:e2e-evidence）
node tools/e2e-run.mjs --spec tests/e2e/flux/business-actions/sal-return.action.flux-spec.ts --video   # 录屏透传 + 自动归档（keep=failure 默认）
node tools/e2e-run.mjs --spec <path> --video=keep-all                                                  # 显式全量归档
node tools/e2e-run.mjs --self-test               # 故障注入自检（fixture 驱动，不跑真实测试）
```

npm 别名：`npm run e2e:run`（透传参数）· `npm run check:e2e-evidence`（已接入 `check:traceability`）· `npm run check:e2e-evidence:self-test`；WI11 归档别名 `npm run e2e:archive` / `npm run check:e2e-archive` / `npm run check:e2e-archive:self-test`（均已接入 `check:traceability`）。

WI12 报告与登记别名：`npm run e2e:report -- <runDir>`（补生成报告）· `npm run check:e2e-report` · `npm run check:e2e-report:self-test`（均已接入 `check:traceability`）。

## 6. results.json 消费边界

本工具对 `results.json` 只做**存在性 + 可解析**校验（TC 级结果的确定性消费——TC 结果矩阵、特性对账、issue 关联——归 WI12 `e2e-report.mjs`；录屏/trace 归档归 WI11）。不复制、不重解释 flux-test 的字段语义。

## 7. 与后续 WI 的边界

- **WI11**：已交付，见 §8（`videos/` 归档 + checksum + 回放索引）。
- **WI12**：已交付，见 §9（RUN 登记表 `registry.yaml` + 确定性 report + manifest `shard`/`retry`/`artifactHashes` 扩展）。SSOT 裁决：**本目录 `docs/testing/e2e-runs/`**；roadmap WI12 的 `test-results/<RUN-ID>/` 为未落地文字预设，`id-namespaces.md` RUN 行已修订（WI12 计划 Decision 1）。
- **WI13**：250 个无头 spec 回溯补头后，`unregistered.json` 计数自然收敛。

## 8. 录屏归档与回放（WI11）

> 工具：`tools/e2e-archive.mjs`（本节是归档契约的唯一表述）。录屏**不是视频文件**，是 flux-test `--video` 采集的 JPEG keyframe JSON（base64 帧）；采集/截断/解码语义在 flux-test 仓（`packages/flux-test-server/dist/artifacts.js` <!-- doc-ref: example reason="上游模板/引擎路径，非本仓文件" -->，只读参照），本工具只做**移动 + 校验 + 索引**。

### 8.1 归档布局与产物文件名（固定 pattern）

```text
docs/testing/e2e-runs/<RUN-ID>/
├── videos/
│   ├── archive.json                     # 归档清单（schema e2e-archive/v1）
│   └── <specBase>/<specBase>.<ext>      # 归档产物（自源目录移动而来）
docs/generated/e2e-recordings/index.html # 确定性回放索引（生成物，勿手编辑）
```

源目录产物 pattern（唯一事实源 artifacts.js `finalizeSpecCapture`；`specBase` = spec 文件名去 `.flux-spec.ts` 后按 `[A-Za-z0-9._-]` 规范化）：

| pattern | kind | 说明 |
| --- | --- | --- |
| `<specBase>.video.json` | `keyframes` | JPEG keyframe JSON（`--video` 开启时对所有 spec 落盘） |
| `<specBase>.session.json` | `trace` | 失败/超时 spec trace（checkpoint <5 时内容 `state:"missing"`，文件仍归档） |
| `<specBase>.frame-<n>.jpeg` | `frame` | 失败 spec 解码帧 |
| `<specBase>.console.json` | `console` | 失败 spec console 记录 |
| `<specBase>.network.json` | `network` | 失败 spec network 记录 |
| `<specBase>.failed.png` | `screenshot` | 失败边界截图 |

kind 枚举**显式覆盖全部 on-disk 类型**（含 console/network/screenshot）；契约外文件名不被移动、不报错。

### 8.2 keep 保留策略（Decision 3）

- `--video`（默认 `keep=failure`）：**失败/超时 spec** 的产物归档进 `videos/`；成功 spec 的产物**丢弃**（"不落帧文件"按"不归档"执行，丢弃清单记入 `archive.json.discarded`）。
- `--video=keep-all`：显式全量归档。
- pass/fail verdict **从 RUN 的 `results.json` 推导**（WI10 契约；宽容识别 spec 名字段 `spec|specName|file` 与结果字段 `status|outcome|result`/`ok|passed`）。推导不出时：存在失败专属产物（trace/frame/console/network/screenshot）判 `failure-inferred` 并**保守归档**（不丢证据）；仅剩 keyframes 且无 verdict 时判 `unknown` 并归档。只有显式推导为 passed 才丢弃。

### 8.3 archive.json（checksum，Decision 2）

```json
{ "schema": "e2e-archive/v1", "runId": "RUN-…", "keep": "failure",
  "specs":  [ { "specBase": "…", "verdict": "failed", "frames": 3, "videoTruncated": false,
                "files": [ { "path": "videos/<specBase>/<file>", "sha256": "…", "bytes": 123, "kind": "keyframes" } ] } ],
  "discarded": [ { "specBase": "…", "reason": "keep=failure: passed spec 产物已丢弃" } ] }
```

每个归档文件一条 SHA-256 + 字节数 + kind；spec 级 `frames`/`videoTruncated` 取自 keyframes JSON 本身（可复算）。多次归档合并既有条目（同 specBase 新条目胜出）。

### 8.4 回放索引

`docs/generated/e2e-recordings/index.html` 由归档器内置生成：按 RUN → spec 列出条目（kind、frames、截断标志、sha256 前 12 位），vanilla JS 逐帧步进/播放器按需 fetch keyframes JSON（base64 不内嵌 HTML），trace/console/network 链接原始文件。**确定性输出**（无时间戳；两次生成逐字节一致），`DO NOT EDIT` 头。

### 8.5 命令与退出码（Decision 5）

```bash
node tools/e2e-archive.mjs --run <RUN目录> [--from <artifacts目录>] [--keep failure|all]   # 归档（缺省 --from=RUN 目录；索引自动再生成）
node tools/e2e-archive.mjs --prune <RUN目录>        # keep=failure 策略清理（清除 passed spec 归档）+ checksum 复算 + 索引再生成
node tools/e2e-archive.mjs --check [<RUN目录|runsRoot>]   # 离线校验（npm run check:e2e-archive）
node tools/e2e-archive.mjs --self-test              # fixture 自检（npm run check:e2e-archive:self-test）
```

| 场景 | 退出码 |
| --- | --- |
| `--check`/`--prune` 结构违规（checksum 不符、归档文件缺失、归档目录存在未登记文件、frames/truncated 与 keyframes JSON 不符、存在归档但 manifest.video.enabled != true、keep 不一致、索引与再生成输出不一致） | 1 |
| 无产物/空目录/无归档目录 | 0（不虚报证据，与 WI10 口径一致） |
| IO/用法错 | 2 |

`--check` 同时在内存再生成索引并逐字节比对（确定性 + 过期检测）。`e2e-run.mjs --video` 运行成功后自动归档：归档结构违规透传 exit 1、IO 错 exit 2，不掩盖 flux-test 退出码（非 0 时 flux-test 码优先）。

### 8.6 验收口径（Decision 4）

真实运行需后端；不可达时验收 = fixture 驱动 `--self-test`（截断、checksum 不符、trace missing 状态、prune 归零、索引悬空、空目录等逐类故障注入 + 绿色 fixture 零误报）+ 离线 `--check`。真实录屏证据随后端可用随时可补（`node tools/e2e-run.mjs --spec <spec> --video`）。

## 9. 确定性报告与 RUN 登记表（WI12）

> 工具：`tools/e2e-report.mjs`（本节是 report/registry 契约的唯一表述）。计划：WI12（Decision 1–5）。

### 9.1 report 是投影（Decision 3）

`report.json`/`report.md` 由 RUN 目录（results.json + manifest.json + unregistered.json + videos/archive.json）与登记表面（`docs/testing/test-cases.yaml` TC 登记、`docs/testing/cases/*.test-cases.md` UC 引用、`docs/registries/issues/*.issues.yaml` ISSUE 登记）**确定性投影**生成；**不重新扫描 spec 文件**（避免与 test-index 双写）。report 分区：env/commit 区（含 `shard`/`retry` 透传）、TC 结果区（specMap × results.json 容忍式归一 status：passed/failed/skipped/unknown）、特性矩阵（TC 覆盖的特性 × 结果）、issue 区（TC 登记 `issue` 字段聚合，当前全空如实输出空区）、**ISSUE 定向关联区（WI15 `issueLinkage`：每 ISSUE `{id, status, targetedTcs[], lastEvidence{runId, verdict}, regressionTc?, regressionExempt?}` + `openWithoutTargetedTc` report-only 计数；字段语义与规则唯一表述见 `docs/architecture/issue-linkage.md`）**、unregistered 区、UC 关联区（cases 文档逐行提取）、录屏/归档指针区。**无生成时间戳**；唯一时间戳是 manifest 的 `startedAt`（透传）。同输入两次生成逐字节一致；`--check` 内存再生成精确 diff（含时间戳泄漏检测：report 中 ISO 时间戳只允许 `startedAt` 一个）。linkage 汇总对账：`node tools/e2e-report.mjs --issue-linkage`（`npm run check:issue-linkage`，links ⊆ TC.issue 反向投影）。

### 9.2 RUN 登记表 registry.yaml（Decision 2）

`docs/testing/e2e-runs/registry.yaml`，信封 `run-registry/v1`（schema/tombstones/aliases 三键，entry sort key `id`），payload `runs`：`{ id, commit, startedAt, status, reportPath, summary: {total, passed, failed, skipped} }`。**append-only**：`--register` 只增（同内容重复登记幂等 no-op，不同内容拒绝）；目录删除前置 `--retire <runId> --reason <text>`（只翻条目 `status: retired`）。`--check` 一致性：registry 条目（非 retired）必须有对应 RUN 目录；RUN 目录必须已登记；条目 `commit`/`startedAt`/`summary`/`reportPath` 与 manifest/report 对账。

### 9.3 命令与退出码（Decision 5）

```bash
node tools/e2e-report.mjs --run <runDir>                            # 生成 report.json/report.md（e2e-run.mjs 运行后自动调用）
node tools/e2e-report.mjs --check [runsRoot] [--registry <path>]    # 离线一致性校验（npm run check:e2e-report）
node tools/e2e-report.mjs --register <runDir> [--registry <path>]   # 登记（append-only）
node tools/e2e-report.mjs --retire <runId> --reason <text>          # 退役（翻 status，目录删除前置）
node tools/e2e-report.mjs --self-test                               # fixture 故障注入自检（≥15 类）
```

| 场景 | 退出码 |
| --- | --- |
| 结构违规（results/manifest 缺失或坏 JSON、runId 不一致、report 漂移/时间戳泄漏、registry 与目录不一致、feat 漂移、tc 未登记） | 1 |
| 无 RUN 且 registry 无 active 条目 / 成功 | 0 |
| IO / 用法错 | 2 |

RUN 族登记后 enforcement 升 `enforced`、`--update` 入账本（键 `<id>`），见 `docs/context/id-namespaces.md` §2/§5。验收口径同 Decision 4（fixture 驱动；fixture RUN 目录放 `_tmp/`，经 `--registry` 指向临时登记表，不入交付）。
