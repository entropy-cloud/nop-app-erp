# Testing Notes Index

Use this directory for exploratory, manual, and issue-focused testing notes that should be preserved outside chat.

## Suggested Uses

- record exploratory test passes/failures
- capture reproduction steps for flaky or environment-sensitive issues
- preserve manual verification evidence that should not live only in a PR comment
- record meaningful known-good verification states in `known-good-baselines.md`

Recommended filename:

- `docs/testing/2026/05-21.md` <!-- doc-ref: example reason="日期测试笔记示例，非现存文件" -->

生成物：

- 测试用例登记表（TC 身份唯一分配面，编号由分配器写入）：`docs/testing/test-cases.yaml`（信封 `test-case-registry/v1`；新编号：`node tools/alloc-test-case.mjs`；校验：`node tools/check-test-registry.mjs`；规范：`docs/architecture/test-annotation.md`）
- UC/US 关系登记表（crosswalk，关系与状态登记、非第二定义面）：`docs/testing/use-case-crosswalk.yaml`（信封 `use-case-crosswalk/v1`；UC 定义仍在各域 `docs/design/*/use-cases.md`，US 定义仍在 `docs/requirements/2026-09-22-erp-user-stories.md`；校验：`node tools/check-use-case-refs.mjs`，自测 `--self-test`；规范：`docs/context/id-namespaces.md` §2/§3 + `docs/architecture/registry-schema.md` §6）
- 复杂业务用例文档（外部视角、人读、引用 TC 身份）：`docs/testing/cases/<mod>.test-cases.md`（规范：`docs/design/test-case-authoring-guide.md`；校验同上 `check-test-registry`）
- 测试注解豁免登记表（非 ID 登记表，路径/glob 为键）：`docs/testing/test-exemptions.yaml`（schema `test-exemption-registry/v1`；扫描器：`node tools/check-test-metadata.mjs`；协议：`docs/architecture/test-metadata.md`）
- 测试-ISSUE 关联规则（TC.issue 权威写入面 + ISSUE.links 人读指针；定向 TC 与回归义务语义）：`docs/architecture/issue-linkage.md`（WI15；校验：`node tools/check-issues.mjs` 双向一致 + `npm run check:issue-linkage` 报告汇总；报告投影：`e2e-report` issueLinkage 段）
- 测试索引投影（生成物，勿手编辑）：`docs/testing/test-index.json`（再生成：`node tools/gen-test-index.mjs`）
- E2E 运行证据（RUN 目录，运行工具自动写入，勿手编辑）：`docs/testing/e2e-runs/<RUN-ID>/`（`results.json`/`junit.xml`/`manifest.json`/`unregistered.json` + 确定性 `report.json`/`report.md`（WI12）；入口：`node tools/e2e-run.mjs` / `npm run e2e:run`（运行后自动出报告）；离线校验：`npm run check:e2e-evidence` 与 `npm run check:e2e-report`；契约：`docs/architecture/e2e-evidence.md`）
- RUN 登记表（append-only，WI12，勿手编辑）：`docs/testing/e2e-runs/registry.yaml`（信封 `run-registry/v1`；登记/退役：`node tools/e2e-report.mjs --register/--retire`；规范：`docs/architecture/registry-schema.md` §6 + `docs/architecture/e2e-evidence.md` §9；校验：`npm run check:e2e-report`）
- E2E 录屏归档与回放索引（生成物，勿手编辑）：`docs/generated/e2e-recordings/index.html`（由 `tools/e2e-archive.mjs` 归档/prune 时再生成；离线校验 `npm run check:e2e-archive`；契约：`docs/architecture/e2e-evidence.md` §8）
- 特性覆盖对账矩阵（生成物，勿手编辑）：`docs/testing/feature-coverage.json`（再生成：`node tools/check-feature-coverage.mjs`，spec 见 `docs/architecture/feature-coverage.md`）
- 统一查询与 v2 门禁（WI16，只读投影消费者）：`node tools/trace-query.mjs --id <ID>` 按 ID 查邻域（FEAT/TC/ISSUE/RUN/DOC/UC/US）+ 固定查询 `--gaps`（report-only）/`--orphans`/`--stale`/`--retired`/`--issue-without-regression`（结构违规 exit 1、覆盖缺口 exit 0、用法/IO 错 exit 2）；聚合门禁 `npm run check:traceability:v2`（= v1 全链 + trace-query 结构违规段；v1 `check:traceability` 不变为回滚面）；spec 见 `docs/architecture/feature-coverage.md` §7
- 业务流程渲染投影（生成物，勿手编辑）：`docs/generated/flow-report/`（HTML/SVG + md 视图）+ `state-machines/README.md`（再生成：`npm run gen:flow-report`，spec 见 `docs/architecture/flow-report.md`）
