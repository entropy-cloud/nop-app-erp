# E2E 证据与结果契约（WI10）

> Owner: 本指南（flux-test 运行证据的唯一契约表述）· 工具: `tools/e2e-run.mjs`
> Related: `docs/testing/e2e-runbook.md`（E2E 运行 owner，含启动方式）· `docs/guides/test-annotation.md`（spec 头规范）· `docs/testing/test-cases.yaml`（TC 登记表）· `docs/context/id-namespaces.md`（RUN 族 grammar 唯一书写处）
> Roadmap: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M4 WI10

## 1. 定位：薄包装

`tools/e2e-run.mjs` 是 `scripts/run-flux-test.sh` 的**薄包装**（唯一入口不变）：在用户参数后追加 `--reporter json=<runDir>/results.json,junit=<runDir>/junit.xml`（不改动脚本既有参数），调用后消费其退出码与产物。重试/分片/driver/解包语义仍在 flux-test 与脚本侧，本工具不重实现。

## 2. RUN 目录布局与 manifest

```text
docs/testing/e2e-runs/<RUN-ID>/
├── results.json      # flux-test CLI reporter 产物（契约以 flux-test 为准，本工具只存在性/可解析校验，不复制语义）
├── junit.xml         # JUnit reporter 产物
├── manifest.json     # 本工具写入（见下）
└── unregistered.json # 本工具写入：[{ spec, reason: "no-header" }]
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
node tools/e2e-run.mjs --self-test               # 故障注入自检（fixture 驱动，不跑真实测试）
```

npm 别名：`npm run e2e:run`（透传参数）· `npm run check:e2e-evidence`（已接入 `check:traceability`）· `npm run check:e2e-evidence:self-test`。

## 6. results.json 消费边界

本工具对 `results.json` 只做**存在性 + 可解析**校验（TC 级结果的确定性消费——TC 结果矩阵、特性对账、issue 关联——归 WI12 `e2e-report.mjs`；录屏/trace 归档归 WI11）。不复制、不重解释 flux-test 的字段语义。

## 7. 与后续 WI 的边界

- **WI11**：`--video` keyframe 与失败 `session.json` 按 RUN/TC 归档，本目录加 `videos/`。
- **WI12**：RUN 登记表与确定性 `report.md/report.json`；RUN 目录 SSOT（本目录 vs `test-results/<RUN-ID>/`）须在 WI12 计划中二选一（见计划 Deferred）。
- **WI13**：250 个无头 spec 回溯补头后，`unregistered.json` 计数自然收敛。
