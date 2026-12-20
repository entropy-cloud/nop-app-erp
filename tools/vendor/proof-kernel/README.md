# tools/vendor/proof-kernel — 证明内核 vendor 副本

## 来源（vendor 头注）

- 来源仓：`nop-app-kms`（kms 仓 WI4 worktree，分支 `roadmap/nop-platform-proof-completion`，起始提交 `9783e37076c65c952a4483f269c32be837f32362`）
- 同步方式：**字节一致副本**（sha256 比对，`node tools/check-proof-kernel-sync.mjs` 机械校验，不一致即校验失败）。上游更新走对照（sync-check）而非手工覆盖。
- 权威与纪律：`docs/design/fsm-proof-toolchain.md` §9（vendor 纪律：AGE 移交文件头注记录来源；上游更新走对照而非覆盖）与 WI4 计划（kms 仓 `docs/plans/nop-platform-proof-completion/2026-12-20-wi4-four-state-report-plan.md`，跨仓治理声明：本目录改动随 erp 仓独立提交，注明 kms roadmap WI4 来源）。

## 文件映射（erp 路径 ← kms 路径）

| erp vendor 副本 | kms 权威文件 |
| --- | --- |
| `xlang-expr-parser.mjs` | `tools/xlang-expr-parser.mjs` |
| `xml-loose.mjs` | `tools/xml-loose.mjs` |
| `xdsl-loader.mjs` | `tools/xdsl-loader.mjs` |
| `graph-proofs.mjs` | `tools/graph-proofs.mjs` |
| `report.mjs` | `tools/fsm-lib/report.mjs` |

5 个文件本体不带附加头注——任何字节差异都会被 sync-check 拒绝；来源与同步方式以本 README 为准（目录级 vendor 头注）。
