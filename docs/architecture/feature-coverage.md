# 特性覆盖对账规范（feature-coverage.json / check-feature-coverage.mjs）

> 工具：`node tools/check-feature-coverage.mjs`（缺省 / `--check` / `--self-test`）
> 计划：`docs/plans/2026-12-20-4-wi-f4-feature-coverage.md`（roadmap WI-F4）
> 前序：`docs/architecture/feature-annotation.md`（实现侧锚点）· `docs/architecture/test-annotation.md`（测试侧标注与索引）· `docs/requirements/features/README.md`（登记表 schema）

本指南定义三向对账（登记表 ↔ 实现 featId 标注 ↔ 测试标注）的输入面、覆盖义务语义、退出码语义与生成物 schema。工具只做集合运算层对账，不复刻前序校验器（登记表 schema/owner-doc 校验属 `check-feature-registry.mjs`，xbiz 标注语法校验属 `check-feat-annotations.mjs`，TC 格式校验属 `gen-test-index.mjs`）。

## 1 三侧输入面

| 侧 | 来源 | 说明 |
| --- | --- | --- |
| 登记表侧 | `docs/requirements/features/*.features.yaml`（20 表全解析，取 `id` / `status` 两字段） | 受限平面 schema，行级解析；schema 越界按不可解析输入报错（复用 `check-feature-registry.mjs` 的解析器） |
| 实现侧 | 手维护 xbiz 的 `feat:featId` csv 标注，扫描面与 `check-feat-annotations.mjs` 一致：19 域 `module-<phys>/erp-<mod>-service/src/main/resources/_vfs/erp/<mod>/model/*/*.xbiz`（SSOT = `check-feat-annotations.mjs` `MODULE_DIRS`，sal/inv/fin/crm/md/pur/mfg/qa/ast/prj/mnt/hr/aps/ct/drp/log/b2b/cs/notify）；`common` 为跨域子系统、无 service 特性承载模型面，显式豁免（见 §5） | 仅 `src/main/resources`（`target/` 镜像天然不在扫描面）；`_` 前缀生成文件跳过；锚点文件相对路径随 id 记录 |
| 测试侧 | **直接消费生成物 `docs/generated/test-index.json`**（`unitTests[].tc` + `fluxSpecs[].tc/feat` → id→TC 集合映射） | **不在本工具内重复扫描测试源**——重复扫描即双写，漂移风险正是 roadmap §0 禁止项；新鲜度由既有 `npm run check:test-index` 门禁保证（verify 面引用） |

`test-index.json` 缺失或不可解析 JSON → 本工具报错非零退出（依赖生成物先行：先跑 `node tools/gen-test-index.mjs` 再跑本工具）。

测试侧 TC 归属模块由 id / TC 的 `<MOD>` 前缀段（如 `SAL-…` / `TC-SAL-…`）小写化决定；模块键 = 前缀表模块名（`docs/context/feature-module-prefixes.md`）。

## 2 覆盖义务语义（status 枚举处理）

- `proposed` 与 `accepted` 登记行均要求**实现证据（xbiz 锚点）+ 测试证据（test-index 中 TC）**。proposed 是 M1 试点既定状态（WI-F1 裁定标注不回写 status）；若 proposed 豁免，则 26 行试点全免、工具空转，违背 roadmap 初衷。
- `deprecated` 行**豁免**三向对账（append-only 保留，不产生缺口，不进入 features 矩阵）。
- stub 登记表（0 行）= 零特性零缺口，**不豁免扫描**（工具照常解析与对账，未来扩面零工具改动）。
- 边界警示：proposed 行被人工否决时应置 `deprecated` 走豁免通道，不得长期滞留 proposed 制造虚假缺口。

正例（对账输出四级分类）：

```text
coverage: full      → impl ∩ tests 均非空（如 SAL-ORDER-002）
coverage: impl-only → 有实现锚点、无测试（如 SAL-PRICE-009，处置：补测试标注）
coverage: test-only → 有测试、无 xbiz 锚点（合法类见 §5，如 SAL-DASHBOARD-008）
coverage: none      → 双缺（进入 gaps 缺口清单，如 SAL-USECASE-007）
```

反例（结构性违规，非缺口）：

```text
实现引用 id 不在登记表 → 孤儿 impl id（exit 1）
测试 feat 引用 id 不在登记表 → 孤儿 test id（exit 1）
id 格式坏（小写 / 段数错，不符 <MOD>-<FEATURE>-<NNN>）→ 格式违规（exit 1）
test-index.json 缺失 / 不可解析 → 输入面报错（exit 1）
```

孤儿与缺口的区别：孤儿是**已引用但未登记**（引用完整性违规）；缺口是**已登记但缺证据**（交付缺口，属交付物而非门禁）。

## 3 退出码语义

- `exit 1`：结构性违规——孤儿 id（实现侧 / 测试侧）、id 格式坏、输入不可解析（登记表 schema 越界 / test-index.json 缺失或坏 JSON）。
- `exit 0`：**纯覆盖缺口 report-only**——缺实现 / 缺测试 / 双缺只进报告与生成物 `gaps` 区。缺口清单是移交业务排期的交付物而非 CI 门禁：若缺口致非零，则试点永远红、工具不可接线。
- `exit 2`：操作性失败（未知参数、文件系统不可读等）。
- 三模式共用上述语义：缺省 = 校验 + 生成/覆写 `docs/generated/feature-coverage.json` + stdout 人读报告（缺口清单在前）；`--check` = 重算 + 与磁盘 diff，不一致非零退出（手编辑检测）；`--self-test` = 9 类故障注入（内嵌 fixture，不落盘）。

## 4 产出物 schema（docs/generated/feature-coverage.json）

生成物，确定性输出（模块 / id / TC 全排序、无时间戳）支撑 `--check` 精确 diff；带 DO NOT EDIT 机器头，禁止手编辑（对齐 `test-index.json` 先例）。JSON 为机器 SSOT；人读缺口走工具 stdout + 计划附录，**不另产生成 md**。

```jsonc
{
  "_generated": "DO NOT EDIT — 生成物，手编辑将被 --check 拒绝。再生成：node tools/check-feature-coverage.mjs（spec 见 docs/architecture/feature-coverage.md）",
  "modules": {
    "<mod>": {
      "features": [ { "id": "<MOD>-<FEATURE>-<NNN>", "status": "proposed|accepted", "impl": ["<xbiz 相对路径>", "..."], "tests": ["TC-<MOD>-<NNNN>"], "coverage": "full|impl-only|test-only|none" } ],
      "orphanImplIds": [],
      "orphanTestIds": [],
      "specCount": 0            // 模块测试矩阵：fluxSpecs + unitTests 中归属本模块的 TC 数
    }
  },
  "gaps": ["<coverage: none 的 id，全模块排序>"],
  "summary": { "modules": 3, "features": 26, "coverage": { "full": 15, "impl-only": 3, "test-only": 5, "none": 3 }, "orphanImpl": 0, "orphanTest": 0, "fluxSpecs": 45, "unitTests": 0 }
}
```

## 5 反向缺口盲区（边界声明）

工具只检测"已引用但未登记"的孤儿 id。"已实现/已测试但**未登记**"的面（如 ErpFinExpenseClaim / ErpFinEmployeeAdvance 的审批 action、WI-F3 裁定不标注的 fin budget/credit-facility、inv-landed-cost、sal-date-range-validation 等 spec）**机制上不可见——无引用即无孤儿**。它们进入对账的唯一通道是**先登记**（WI-F1 append-only，登记是人工动作）；盲区清单随缺口交付一并移交业务排期，**不虚构 id**（`feature-annotation.md` §6 明文）。

第二类盲区：**已登记但扫描面外**（与上述「已实现/已测试但未登记——先登记才可见」方向相反）。`common` 域为跨域子系统，无 `module-common/erp-common-service/_vfs` 特性承载模型面，不进 `MODULE_DIRS`；其 5 条登记行仍解析（`check-feature-registry.mjs` 门禁），但不进本工具 features 矩阵与 gaps（summary.features = 登记总行数 − common 行数 − deprecated 豁免行数，如 135 − 5 − 2 = 128）。此类行**不虚构模块路径**，对账通道待 common 获得特性承载模型面后再登记。

## 6 用法

```bash
node tools/check-feature-coverage.mjs              # 校验 + 生成/覆写 feature-coverage.json + 人读报告
node tools/check-feature-coverage.mjs --check      # 重算 diff 磁盘（手编辑检测）
node tools/check-feature-coverage.mjs --self-test  # 9 类故障注入自检（不落盘）
npm run check:feature-coverage                     # = 缺省模式
npm run check:feature-coverage:self-test           # = --self-test
npm run check:test-index                           # 测试侧输入新鲜度门禁（先于本工具）
```

`--self-test` 9 类：(1) 实现侧孤儿 id；(2) 测试侧孤儿 feat id；(3) 实现 id 格式坏；(4) 测试 feat id 格式坏；(5) 登记特性双缺（none 入 gaps）；(6) deprecated 行豁免；(7) `--check` 检出产出物手编辑 diff；(8) 矩阵计数断言；(9) 测试侧输入面坏（test-index.json 缺失 / 不可解析 → 报错非零）。任一断言失败打印 `[self-test] FAIL` 并非零退出。

## 7 统一查询与 v2 门禁（WI16，trace-query.mjs）

> 工具：`node tools/trace-query.mjs`（只读投影消费者；计划 `docs/plans/knowledge-evidence-traceability/2026-12-22-1340-1-wi16-trace-query-gate.md`，roadmap WI16）
> 原则：**不重复单族校验**——解析复用 `tools/lib/registry.mjs` 与 `check-id-lifecycle.mjs` 导出的 `parseSpecDoc`/`parsePrefixes`/`parseLedgerText`；族语法唯一表述在 `docs/context/id-namespaces.md`；exit 1 只对**跨族结构违规**。

### 7.1 按 ID 查邻域（`--id <ID>`）

识别族 FEAT / TC / ISSUE / RUN / DOC / UC / US（语法取自族表），输出定义面 + 引用面：

| 族 | 定义面 | 引用面 |
| --- | --- | --- |
| FEAT | `<mod>.features.yaml` 登记行 | TC 登记（features）、ISSUE（affectedFeatures）、DOC（features）、UC crosswalk、coverage 投影、owner-doc |
| TC | `test-cases.yaml` 登记行 | test-index spec 投影、ISSUE.links、e2e-baseline |
| ISSUE | issues 登记行（含 regression/resolution） | TC.issue 权威反向投影（targetedTcs）、baseline lastResult |
| RUN | run registry 登记行 + manifest 存在性 | baseline latestRun、ISSUE foundBy |
| DOC | doc-registry 登记行 | feature owner-doc 反查 |
| UC/US | crosswalk 登记行 | crosswalk 内 features/tcs |

### 7.2 固定查询与退出码

| 查询 | 口径 | 违规分级 |
| --- | --- | --- |
| `--gaps` | `feature-coverage.json` coverage ∈ {none, impl-only, test-only} | report-only（永远 exit 0） |
| `--orphans` | 跨族已引用未登记：TC.features/issue、ISSUE.affectedFeatures/links/foundBy、crosswalk、doc-registry、coverage.tests | 结构违规 exit 1 |
| `--stale` | 过期豁免（expires < today）；baseline 与登记面漂移（登记 TC 悬空、exempt 标记与豁免 pattern 不一致、specs 计数漂移） | 结构违规 exit 1 |
| `--retired` | 墓碑/retired 条目清单（report-only）；retired 仍被引用 = 结构违规 | 清单 exit 0 / 引用 exit 1 |
| `--issue-without-regression` | resolved/closed 缺 regression、悬空 TC、双向不一致（issue-linkage §2）= exit 1；open/in-progress 无定向 TC（TC.issue 反投影为空）= report-only | 按 Decision 3 分级 |

退出码：`0` = pass（查询结果 / 覆盖缺口 report-only）· `1` = 跨族结构违规 / 自检失败 · `2` = 用法错 / IO 或解析失败（含 `--id` 不属任何已登记族）。`--json` 输出机器可读全量。

`--self-test`：13 组断言（12 类故障注入：孤儿引用、跨族 ID 不一致、retired 仍被引用、registry/baseline 漂移、links 投影边界、regression 双向不一致、stale 豁免过期、gaps 口径、bad json、unknown family、resolved 无回归、open 无定向 TC report-only、baseline exempt 标记漂移 + 绿色零误报），内嵌 fixture 不落盘。

### 7.3 聚合门禁 v2（`check:traceability:v2`）

```bash
npm run check:traceability:v2   # = v1 全链（不变） + trace-query --orphans --stale --retired --issue-without-regression
npm run check:traceability      # v1 回滚面，保持不变
```

v2 = v1 段 + trace-query 固定查询的**结构违规段**（gaps/orphans 清单为 report-only 输出，不阻塞 — Decision 2）。v2 不比 v1 更严：只增量加跨族视角；回滚面 = v1 独立存在。

## 8 crm/inv/aps 的权威覆盖真相（KMS 对账替代声明）

模块 **crm、inv、aps** 的权威覆盖真相是 KMS 侧（`nop-app-kms`，roadmap `erp-practice-absorption`，work-item M3-WI8）的对账结论，不再是本指南 §4 生成的 `docs/generated/feature-coverage.json` 中这三处的口径。KMS 对账面以真实 flux run 日志（`docs/testing/e2e-runs/RUN-20261224T201134Z-flux`）+ `docs/generated/test-index.json` SSOT 映射为输入：逐模块 spec→TC→`erp:<ID>` 特性集（归属规则 = spec 的 `feat[]` id 带模块前缀；计数口径 = results.json 295 条原始 spec 执行 = report.json/test-index 264 条头注册 + 31 条 reason `no-header` 未注册），以 `test-result-v1`（acs 承载真实覆盖的 `erp:<ID>` 集）+ verifies 链接落库，覆盖真相逐条为 `{implemented, verified, outcomes, gaps}`——covered 特性 `verified=true` + `outcomes` 跟随真实 run、未验证特性显式登记缺口、无粉饰。人读逐模块对照（KMS 对账行 vs 存档 run 日志）见 KMS 侧 `_tmp/wi8-corroboration.json` 与对应执行 plan（`docs/plans/erp-practice-absorption/2026-12-26-0330-wi8-erp-coverage-truth-plan.md`，KMS 仓）。

相应地，`docs/generated/feature-coverage.json` 相对 crm/inv/aps 三模块**降级为遗留生成物**（legacy artifact）：其内容仍由 `node tools/check-feature-coverage.mjs` 按原口径确定性生成，但对这三模块的覆盖问题以 KMS 对账结论为准。其余模块继续按本指南原口径运行，直至逐模块接入 KMS 对账。

### 8.1 对 WI6 §4 裁定的显式偏离登记

WI6 §4 曾裁定「替代后旧 json 与其生成器在 ERP 侧退役（删除或归档由 ERP 仓自行决定）」。本仓库当前采取**仅文档声明降级、不退役生成器/门禁**的较小步：`check:feature-coverage` 位于 `check:traceability` 门禁链内，静默拆除会破坏 17+ 段既有 CI 门禁链（超出该替代变更的两文件范围，且其余 17 模块仍依赖旧口径运行）。**重开触发器**：其余模块接入 KMS 对账（后续路线），或 ERP 侧对 `check:traceability` 门禁链重组时，必须执行 §4 的退役裁定。**责任人**：ERP 仓维护者（退役执行归 ERP 仓决策；KMS 侧仅登记本偏离）。此为诚实登记，非静默缩水。
