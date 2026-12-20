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

- 特性覆盖对账矩阵（生成物，勿手编辑）：`docs/testing/feature-coverage.json`（再生成：`node tools/check-feature-coverage.mjs`，spec 见 `docs/guides/feature-coverage.md`）
- 业务流程渲染投影（生成物，勿手编辑）：`docs/generated/flow-report/`（HTML/SVG + md 视图）+ `state-machines/README.md`（再生成：`npm run gen:flow-report`，spec 见 `docs/guides/flow-report.md`）
