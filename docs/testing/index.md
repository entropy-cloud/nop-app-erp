# Testing Notes Index

Use this directory for exploratory, manual, and issue-focused testing notes that should be preserved outside chat.

## Suggested Uses

- record exploratory test passes/failures
- capture reproduction steps for flaky or environment-sensitive issues
- preserve manual verification evidence that should not live only in a PR comment
- record meaningful known-good verification states in `known-good-baselines.md`

Recommended filename:

- `docs/testing/2026/05-21.md`

生成物：

- 测试用例登记表（TC 身份唯一分配面，编号由分配器写入）：`docs/testing/test-cases.yaml`（信封 `test-case-registry/v1`；新编号：`node tools/alloc-test-case.mjs`；校验：`node tools/check-test-registry.mjs`；规范：`docs/guides/test-annotation.md`）
- 复杂业务用例文档（外部视角、人读、引用 TC 身份）：`docs/testing/cases/<mod>.test-cases.md`（规范：`docs/design/test-case-authoring-guide.md`；校验同上 `check-test-registry`）
- 测试注解豁免登记表（非 ID 登记表，路径/glob 为键）：`docs/testing/test-exemptions.yaml`（schema `test-exemption-registry/v1`；扫描器：`node tools/check-test-metadata.mjs`；协议：`docs/guides/test-metadata.md`）
- 测试索引投影（生成物，勿手编辑）：`docs/testing/test-index.json`（再生成：`node tools/gen-test-index.mjs`）
- 特性覆盖对账矩阵（生成物，勿手编辑）：`docs/testing/feature-coverage.json`（再生成：`node tools/check-feature-coverage.mjs`，spec 见 `docs/guides/feature-coverage.md`）
- 业务流程渲染投影（生成物，勿手编辑）：`docs/generated/flow-report/`（HTML/SVG + md 视图）+ `state-machines/README.md`（再生成：`npm run gen:flow-report`，spec 见 `docs/guides/flow-report.md`）
