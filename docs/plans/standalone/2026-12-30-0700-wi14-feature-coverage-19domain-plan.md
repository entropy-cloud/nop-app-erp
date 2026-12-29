---
status: active
mission: standalone
work-item: local:wi14-feature-coverage-19domain
verify: [coverage-rerun, coverage-check, annotations-rerun, annotations-selftest, coverage-selftest, registry-check]
---

# 2026-12-30-0700-wi14-feature-coverage-19domain-plan feature-coverage 扩全 19 域

> Source: kms roadmap `docs/roadmaps/erp-compliance-and-spec-reasoning-roadmap.md` WI14（M4，deps 无）；Owner doc：erp `docs/architecture/feature-coverage.md`
> Related: erp `tools/check-feat-annotations.mjs`（MODULE_DIRS 扫描面）、`tools/check-feature-coverage.mjs`、`docs/generated/feature-coverage.json`、`docs/requirements/features/*.features.yaml`（20 表）

## Current Baseline（实测 2026-12-30）

- 登记表 20 域全解析（ast5/aps6/b2b3/common5/crm11/cs10/ct5/drp4/fin14/hr10/inv13/log2/md8/mfg6/mnt2/notify1/prj9/pur8/qa3/sal10），合计 **135 特性行**；但对账矩阵仅 4 模块 46 特性（crm11/fin14/inv13/sal8），coverage 分布 full=20/impl-only=0/test-only=25/none=1（INV-NEGATIVE_STOCK-009）。
- 根因：`check-feat-annotations.mjs` `MODULE_DIRS` 仅登记 sal/inv/fin/crm 四条路径；coverage 工具经 import 复用该扫描面，其余 15 域已登记特性**静默不对账**（未进矩阵、未进 gaps）。
- 15 个待扩域 service 布局实存（2026-12-30 实测）：`module-{master-data,purchase,manufacturing,quality,assets,projects,maintenance,hr,aps,contract,drp,logistics,b2b,cs,notify}/erp-{md,pur,mfg,qa,ast,prj,mnt,hr,aps,ct,drp,log,b2b,cs,notify}-service`；mfg `_vfs/erp/mfg/model` 实存且 feat: 标注为 0（对照 sal 实存标注形态 `feat:featId="SAL-PRICE-009"`）。
- `common` 域（5 特性）为跨域子系统，无 `module-common-service/_vfs` 特性承载模型面——不进 MODULE_DIRS（登记表仍解析，其特性行维持不进矩阵的现状口径，见 D3）。
- 工作区脏面（外科手术约束）：`tools/check-feature-coverage.mjs` 与 `docs/architecture/feature-coverage.md` 存在**先存未提交**的机械路径改名编辑（`docs/testing/` → `docs/generated/`，与磁盘实况一致——生成物实存 `docs/generated/` 且未跟踪）；`docs/generated/feature-coverage.json`、`docs/generated/test-index.json` 为未跟踪生成物。提交见 D4。

## Goals

- `MODULE_DIRS` 扩至 19 域（4 既有 + 15 新增），每个新增路径先实测存在再登记；`check-feature-coverage` 对 20 表 135 特性全量对账，`coverage: none` 面按规范 §3 report-only（exit 0）进入 gaps 持续面。
- owner doc `feature-coverage.md` 扫描面/矩阵口径从 4 模块试点实况化为 19 域现状（含 none/full 持续面定位与 `common` 不进扫描面的边界声明）；`feature-annotation.md` 若存在 4 模块试点表述同步实况化。
- 全部验证命令绿：coverage 重跑 exit 0 + `--check` 一致 + 两工具 self-test 通过 + feat-annotations 19 模块扫描 exit 0 + feature-registry 校验通过。
- 外科手术提交落 erp 主检出（显式 pathspec），WI14 roadmap tick 与日志条目随收口落账。

## Non-Goals

- 不为 15 个新域补写 feat: xbiz 标注或测试标注（none/test-only 缺口是 WI14 的预期交付物=持续面，非本计划修复面；补标注属后续业务排期）。
- 不改 coverage 四级分类语义、退出码语义、schema（owner doc §1-§5 规范不变）。
- 不动 `docs/generated/*.json` 的生成器逻辑与 `test-index.json` 生成链。
- 不触碰并行会话脏文件（除 D4 声明的两文件先存编辑）；不动 model/*.orm.xml 保护区。

## Task Route

- 规范权威：erp `docs/architecture/feature-coverage.md`（§1 输入面/§5 盲区声明）、`docs/architecture/feature-annotation.md`、`docs/context/feature-module-prefixes.md`（前缀 SSOT）。
- 验证命令：`node tools/check-feature-coverage.mjs`（+/`--check`/`--self-test`）、`node tools/check-feat-annotations.mjs`（+/`--self-test`）、`node tools/check-feature-registry.mjs`。
- Skill: none（工具与规范已定位，无匹配可复用技能）。

## Decisions

- **D1 扫描面登记**：15 条新路径逐条 `ls` 实测 `_vfs/erp/<mod>/model` 存在后加入 `MODULE_DIRS`；任一路径不存在（或模块键与前缀表不一致）→ 停下报告，不猜路径。`MODULE_DIRS` 是 `check-feat-annotations` 与 coverage 两工具的共享面，一次扩面两工具同步生效（现状即如此耦合）。
- **D2 none 面口径**：15 新域标注存量≈0，预计大量 `coverage: none`/`test-only`——这是规范 §3 明文的 report-only 交付物（「缺口清单是移交业务排期的交付物而非 CI 门禁」），不阻塞提交；矩阵与 gaps 全量进 `docs/generated/feature-coverage.json`（summary.modules 期望 19；summary.features 期望 **128** = 135 登记行 − common 5 行不进扫描面[D3] − sal 2 行 deprecated 豁免[owner doc §2]，以实际运行为准回填；gaps 仅收录 coverage=none，test-only 只进 features 矩阵）。
- **D3 common 边界**：`common` 特性行留在登记表但不进矩阵（无扫描路径可登记），在 owner doc 边界警示节显式声明为**新增一类盲区**——「已登记但扫描面外」（与 §5 既有「已实现/已测试但未登记——先登记才可见」方向相反）；不虚构模块路径。
- **D4 先存编辑处置**：两文件的 `docs/testing/` → `docs/generated/` 改名编辑与磁盘实况一致（生成物在 `docs/generated/`、旧路径已不存在），属迁移计划（2026-12-26-0945-generated-dir-migration-plan.md）遗留未提交面。本计划提交**显式包含**这两文件（含先存编辑）并在提交体登记来源；生成物 JSON 不入库（维持未跟踪，除非实测 .gitignore 语义相反——执行时以 `git check-ignore` 实测为准并记录）。
- **D5 提交拆分**：单 commit（工具 + owner doc + 生成物若入库 + 计划文档），提交体含 Verification 行；若 self-test fixture 因扫描面扩大需适配（如内嵌 fixture 断言模块集），作为本计划写集一并改并逐一说明。

## Phases

- [x] **P1 扫描面扩展**：MODULE_DIRS +15 域（逐条实存校验）；`--self-test` 两工具跑通；`check:feat-annotations` 19 模块扫描 exit 0（无标注模块计数 0 属合法输出）。
- [x] **P2 全量对账与文档实况化**：`check-feature-coverage.mjs` 重跑生成全量矩阵与 gaps；owner doc 扫描面/矩阵节实况化 + common 边界声明；feature-annotation.md 同步核查。
- [x] **P3 验证与外科手术提交**：全部 verify 命令绿；显式 pathspec 提交；`--check` 复验一致。
- [ ] **P4 收口簿记**：计划 Execution/Verification/Closure 簿记（由 coordinator 汇总）；kms roadmap WI14 tick + `docs/logs/2026/` 条目。

## Acceptance Criteria

1. `MODULE_DIRS` 含 19 键，每键路径实测存在；`common` 显式豁免登记于 owner doc。
2. coverage 重跑 exit 0，`--check` exit 0；summary.features=128（20 表 135 行 − common 5 行扫描面外 − sal 2 行 deprecated），summary.modules=19；gaps 含新域 coverage=none 条目、features 矩阵含 test-only 条目，且排序确定性（重跑两次 diff 为空）。
3. `check-feat-annotations.mjs` 与 `check-feature-coverage.mjs` 的 `--self-test` 均 exit 0。
4. `check-feature-registry.mjs` exit 0（登记表未被本计划改动，仍须过门禁）。
5. 提交为显式 pathspec，写集仅限：两工具 + 两 owner doc（如需）+ 生成物（如 D4 实测入库）+ 本计划文档；无并行脏面混入。`docs/testing/` 下两个 tracked-deleted 旧路径文件**不随本计划提交**（迁移计划遗留收口面，执行者不得顺手 add/rm）。

## Execution

- Executor：exec-wi14（独立执行人，coordinator/lead 委派子代理），2026-12-30。
- P1：15 条新增路径逐条实测 `module-<phys>/erp-<mod>-service/src/main/resources/_vfs/erp/<mod>/model` 存在（15/15 OK，无猜测路径）；`MODULE_DIRS` 扩至 19 键；`check-feat-annotations.mjs` 头注释「试点模块」表述同步为 19 域 + common 豁免声明。
- P2：`check-feature-coverage.mjs` 重跑生成全量矩阵（summary.modules=19，summary.features=128，与 D2 公式 135−5−2 精确吻合，无偏离）；`feature-coverage.md` §1 实现侧扫描面实况化为 19 域 + §5 新增「已登记但扫描面外」（common）盲区类；`feature-annotation.md` 用法注释试点表述实况化；`check-feature-coverage.mjs` 头注释「19 表」笔误修正为实测 20 表（comment-only，与登记面实况一致）。
- P4（roadmap tick + kms 日志）按计划归 coordinator，本执行人不做。

## Verification（实测 2026-12-30）

| 命令 | exit | 关键输出 |
| --- | --- | --- |
| `node tools/check-feature-coverage.mjs` | 0 | `OK（缺口 report-only，已写入 docs/generated/feature-coverage.json）`；summary `{"modules":19,"features":128,"coverage":{"full":20,"impl-only":0,"test-only":103,"none":5}}`；gaps 5 条（CT-TEMPLATE-004 / INV-NEGATIVE_STOCK-009 / MD-CATEGORY-006 / MD-COST_CENTER-002 / PRJ-BILLING-007） |
| `node tools/check-feature-coverage.mjs --check` | 0 | `OK：与磁盘 docs/generated/feature-coverage.json 逐字节一致` |
| `node tools/check-feature-coverage.mjs --self-test` | 0 | `self-test OK (9 fault classes)` |
| `node tools/check-feat-annotations.mjs --self-test` | 0 | `self-test OK (7 fault classes)` |
| `node tools/check-feature-registry.mjs` | 0 | `OK (20 registry file(s))` |
| `node tools/check-feat-annotations.mjs` | 0 | `OK (19 模块，75 个 featId 标注)` |
| 确定性：coverage 重跑两次 diff | — | `diff` 为空（生成物逐字节一致） |

## Closure

- accepted #audit-wi14-1 findings=none: 独立闭审人 audit-wi14（非起草评审/非执行人）对 erp commit e66854b73c0348227fcd0d7169e0857fb4b814aa 逐项实测：写集 6 文件整文件归属、无并行脏面混入（worktree 并行脏文件均在提交外）；两文件 docs/testing→docs/generated 先存编辑核实为纯路径改名且提交体已登记来源，docs/testing 两 tracked-deleted 旧路径文件未进提交。MODULE_DIRS 实读 19 键、15 新路径逐一 ls 实存、common 未加。独立复跑全绿（闭审人环境实测 2026-12-30）：coverage exit 0、--check exit 0（逐字节一致）、两 --self-test exit 0（9/7 fault classes）、feature-registry exit 0（20 registry files）、feat-annotations exit 0（19 模块 75 标注）；summary {modules:19, features:128, full:20, impl-only:0, test-only:103, none:5}，gaps 5 条与预期一致；128 公式核实（20 表 135 登记行实数 − common 5 − sal 2 行 deprecated 实读 yaml:48/54）；重跑两次 diff 为空（确定性）。owner doc 前后版本 diff 核实仅改扫描面/矩阵/边界表述（§1-§5 规范语义未动）；计划 verify 六键与实际命令一一对应、验收标准 1-5 逐条满足；gaps 抽验 2 条（CT-TEMPLATE-004、INV-NEGATIVE_STOCK-009）登记行实存、xbiz 无 feat 标注、test-index 0 归属。ownership=whole-files。
