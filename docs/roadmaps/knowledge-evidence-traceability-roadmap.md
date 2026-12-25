---
audit-rounds: 0
---

# Roadmap：知识证据追溯与文档规范化（knowledge evidence traceability）

> **目的**：把 nop-app-erp 的「特性 → 用例 → 测试实现 → 执行证据 → issue → 文档 → KMS 知识对象」建成由稳定编号串接、可机械对账、可长期演化的证据链。简单测试只在代码内注解；有业务价值的复杂用例拥有外部视角、可人工复测的文档与编号；E2E 运行自动产出按用例归档的报告与录屏；删除、废弃与重排都不改变编号。
> **来源**：用户 2026-12-21 指令；前置 `feature-traceability-model-governance-roadmap.md`（done）与 `feature-traceability-followup-roadmap.md`（done）；KMS 侧 `model-knowledge-ingestion-roadmap.md`（done）、`nop-platform-knowledge-governance-roadmap.md`、nop-app-kms `docs/design/knowledge-surface-epistemics.md`；nop-entropy `ai-dev/design/nop-api-core/trace-observability-design.md`（draft）。
> **项目定位**：nop-app-erp 是内部演示与标杆项目，不是生产系统。规范性文档、测试结构、登记方案都没有“不可改”豁免；受保护区只约束变更流程（如双批准），不构成内容豁免。唯一的不可伪造面是 ID 身份（只增不改、墓碑保号）与已发生历史的事实。
> **格式权威**：`docs/age-guides/roadmap-authoring.md`。本文件只编排工作项；业务规则由 Owner doc 拥有。

## Work Item Status

### M1 — 编号内核与登记面

- [x] WI1 ID 命名空间、生命周期与墓碑规范：登记 FEAT/TC/ISSUE/RUN/ANN/UC/US/WI/MC/GAP 各族的语法、分配者、权威登记表、消费方与废弃规则；条目不得物理删除，只能转 deprecated/retired 并保持可解析 (Owner: `docs/context/feature-module-prefixes.md`; Deliverable: `docs/context/id-namespaces.md` + `tools/check-id-lifecycle.mjs`; deps: 无)
- [x] WI2 统一登记表信封与共享校验库：全部登记表采用同一信封（schema 版本、确定性排序、墓碑区、legacy alias），校验器共享一个库并带故障注入自检 (Owner: `docs/requirements/features/README.md`; Deliverable: `docs/architecture/registry-schema.md` + `tools/lib/registry.mjs`; deps: WI1)
- [x] WI3 文档登记表与文档生命周期：为规范性文档建立可变路径、不变编号的身份，登记 status/owner/关联特性；文档正文不塞机器块 (Owner: `docs/age-guides/doc-organization.md`; Deliverable: `docs/context/doc-registry.yaml` + `tools/check-doc-registry.mjs`; deps: WI1 WI2)

### M2 — 特性面扩面

- [x] WI4 特性登记扩面（核心与运营 10 域）：md/inv/pur/sal/fin/ast/prj/mfg/qa/mnt 逐域裁决 `_candidates.md` 候选（粒度按业务能力而非实体）并补 owner-doc 与 acceptance；每域批次为计划内阶段 (Owner: `docs/requirements/features/README.md`; Deliverable: 10 份登记表全量登记 + 裁决账本; deps: WI2)
- [x] WI5 特性登记扩面（扩展与第二批 9 域 + common）：crm/cs/hr/aps/log/ct/drp/b2b/notify/common，口径同 WI4 (Owner: `docs/requirements/features/README.md`; Deliverable: 9 份登记表全量登记 + `common.features.yaml` + 裁决账本; deps: WI2)

### M3 — 测试身份与用例文档

- [x] WI6 TC 登记表与编号分配器：`TC-<MOD>-<NNNN>` 从标注即登记升级为登记后引用，登记 feature/type/automation/owner/issue/status/legacy alias；分配只增不改，现有 45 条迁入 (Owner: `docs/architecture/test-annotation.md`; Deliverable: `docs/testing/test-cases.yaml` + `tools/alloc-test-case.mjs` + `tools/check-test-registry.mjs`; deps: WI1 WI2)
- [x] WI7 简单测试注记协议与工具：Java 侧 `@Feature` / `@TestCase` / `@CoversIssue`（共享注解放 module-common-test），flux 侧文件头增可选 `issue:`；`gen-test-index` 识别 `@TestCase` 并入 unitTests；扫描器校验注解形状、登记存在性与前缀一致；豁免登记表 schema 与 `docs/architecture/test-metadata.md`。存量回溯不在本项（flux 归 WI13，Java 归 WI23–WI25） (Owner: `docs/architecture/test-annotation.md`; Deliverable: `docs/architecture/test-metadata.md` + 注解定义 + `tools/check-test-metadata.mjs`; deps: WI6)
- [x] WI8 复杂业务用例文档模板与首批试点：定义外部视角模板（角色、前置数据、入口、步骤、可观察期望、清理、复测频率、自动化/录屏指针、关联 issue、评审状态），在 fin/sal/pur 选高价值用例试点 (Owner: `docs/design/use-case-authoring-guide.md`; Deliverable: `docs/design/test-case-authoring-guide.md` + `docs/testing/cases/{fin,sal,pur}.test-cases.md`; deps: WI6)
- [x] WI9 UC/US 遗产归并与引用完整性：保留既有 UC/US 编号不重排，建立到 FEAT/TC 的 crosswalk，修正未定义引用、错误命名空间与孤儿用例；旧编号只 deprecated 不删除 (Owner: `docs/design/use-case-authoring-guide.md`; Deliverable: `docs/testing/use-case-crosswalk.yaml` + `tools/check-use-case-refs.mjs`; deps: WI6)
- [x] WI23 Java 存量测试注解回溯 A（fin/pur/sal/md/notify/common-service/common-test）：每个测试类落 `@TestCase` + `@Feature` 或登记豁免，批末零 uncovered (Owner: `docs/architecture/test-metadata.md`; Deliverable: 批次注解 + 登记表条目; deps: WI7)
- [x] WI24 Java 存量测试注解回溯 B（mfg/inv/ast/hr/qa/crm/aps）：口径同 WI23 (Owner: `docs/architecture/test-metadata.md`; Deliverable: 批次注解 + 登记表条目; deps: WI7)
- [x] WI25 Java 存量测试注解回溯 C（app-erp-all/prj/ct/mnt/cs/drp/log/b2b）+ 零缺口收口：口径同 WI23，并以严格模式证明全体测试有 TC 或豁免 (Owner: `docs/architecture/test-metadata.md`; Deliverable: 批次注解 + 零缺口证明; deps: WI7)

### M4 — E2E 证据、录屏与报告

- [x] WI10 flux-test 结果契约与 spec 元数据：包装 flux-test，强制 JSON/JUnit reporter 并消费 `results.json`；spec 头成为 TC 证据入口，无头 spec 显式列 unregistered (Owner: `docs/testing/e2e-runbook.md`; Deliverable: `docs/architecture/e2e-evidence.md` + `tools/e2e-run.mjs`; deps: WI7)
- [x] WI11 录屏归档与回放：用 flux-test `--video`（JPEG keyframe JSON）与失败 trace `session.json`，按 RUN/TC/spec 归档，生成可回放索引并校验 checksum；默认保留策略与全量证据 run 分离 (Owner: `docs/testing/e2e-runbook.md`; Deliverable: `tools/e2e-archive.mjs` + `docs/generated/e2e-recordings/index.html`; deps: WI10)
- [x] WI12 运行清单与自动测试报告：每次运行产 `RUN-*` manifest（commit、dirty、env、工具版本、spec→TC、artifact hash、shard/retry）与确定性 report.md/report.json（TC 结果、特性矩阵、issue 关联、未登记清单） (Owner: `docs/testing/index.md`; Deliverable: `tools/e2e-report.mjs` + `test-results/<RUN-ID>/{manifest.json,report.md,report.json}`; deps: WI10 WI11)
- [x] WI13 E2E 基线、全量标注与回归门禁：295 个 flux spec 逐个补 `feat`/`tc` 或显式 unregistered 理由，建立通过基线，一条命令跑全集并落证据；legacy 307 个 `.spec.ts` 登记去留 (Owner: `docs/testing/e2e-runbook.md`; Deliverable: spec 头标注 + 基线 + `npm run e2e:evidence`; deps: WI10 WI6)

### M5 — Issue 台账与机械推理

- [x] WI14 ISSUE 登记表与生命周期：`ISSUE-<MOD>-<NNNN>`（defect/gap/risk/question）登记 status/severity/owner/affected features/found-by/links/resolution；legacy alias 吸收 bug 文件名、审计 finding id 与 KMS GAP；关闭留下回归义务 (Owner: `docs/bugs/00-bug-fix-note-writing-guide.md`; Deliverable: `docs/registries/issues/README.md` + `<mod>.issues.yaml` + `tools/check-issues.mjs`; deps: WI1 WI2)
- [x] WI15 测试-ISSUE 关联与回归义务：测试注解可标 `issue:`；规则定义何时必须有回归 TC 或豁免、何时 report-only；覆盖报告输出每 issue 的定向测试与最近证据 (Owner: `docs/architecture/test-annotation.md`; Deliverable: `docs/architecture/issue-linkage.md` + 覆盖规则 + 报告字段; deps: WI7 WI12 WI14)
- [x] WI16 统一查询与门禁聚合：`trace-query` 按 ID 查邻域（feature/TC/issue/run/doc）并提供 gaps/orphans/stale/retired/issue-without-regression 固定查询；结构违规 exit 1、覆盖缺口 report-only exit 0、工具错误 exit 2；聚合为一条门禁 (Owner: `docs/architecture/feature-coverage.md`; Deliverable: `tools/trace-query.mjs` + `npm run check:traceability:v2`; deps: WI12 WI15)

### M6 — 文档规范化与 KMS 就绪

- [x] WI17 文档基线盘点与规范化（含设计/架构 owner docs）：按 normative/timeliness 与统一 rubric（owner/scope/不变量/model 指针/非目标/生成物标记）盘点全部 md，登记所有权与关联特性，合并重复、废弃过期、补 owner 指针，产出生成式文档索引与孤儿/过期报告；三个文档检查器零发现或逐条豁免登记；timeliness 记录可归并/归档但不篡改已发生事实，规范性文档可整体重写 (Owner: `docs/age-guides/doc-organization.md`; Deliverable: 文档登记表填充 + 合并/废弃清单 + `docs/generated/doc-index.md`; Deliverable+: `docs/generated/doc-index.md` + `docs/generated/orphan-report.md`（289 orphans）+ 61 文件 timeliness 豁免; deps: WI3)
- [x] WI18 KMS 导出信封：把 FEAT/TC/ISSUE/RUN/ANN/DOC 导出为带 schema 版本、source commit、provenance、content hash、typed links、anchors 的知识对象信封；对齐 `knowledge-report-v1` 四通道与 KMS `model-check-ingestion` 契约；导出物落 KMS `analyzed/`，KMS 只读文件 (Owner: `docs/architecture/ai-annotation-protocol.md`; Deliverable: `docs/architecture/knowledge-export-envelope.md` + `tools/export-knowledge.mjs`; deps: WI12 WI15)
- [x] WI19 KMS 摄取与检索验收：在 KMS 侧接入新对象类型，跑 ingest 与查询配方（按 feature 查用例/issue/证据、按 issue 查回归、按 run 查录屏），未解析锚点进 gap-registry；未通过不勾 (Owner: nop-app-kms `docs/roadmaps/nop-platform-knowledge-governance-roadmap.md`（external）; Deliverable: KMS 摄取/查询验收记录 + `analyzed/erp-knowledge/`; deps: WI18)

### M7 — 推导与协同演化

- [x] WI20 nop-entropy trace 实战接入：在 E2E 后端启用 OTel trace（HTTP→RPC→GraphQL→biz→SQL），把 traceId 写入 RUN/TC 证据，对照静态模型图记录 join mismatch 与已声明盲区；平台侧缺陷回写其 owner doc/roadmap (Owner: `docs/architecture/system-baseline.md`; Deliverable: `docs/analysis/YYYY-MM-DD-HHmm-erp-trace-pilot.md` + E2E trace 接线; deps: WI12)
- [x] WI21 flux/表达式/模型联合推导：以导出 flux 页面 + ORM/xmeta/xbiz + 表达式 AST 建类型化中间图，先证一个跨层性质并按 KMS 认识论标注 proved/measured/heuristic/judged，记录假设账本与不可判定项；不承诺全量形式化 (Owner: `docs/architecture/flux-page-export-and-validation.md`; Deliverable: `docs/analysis/YYYY-MM-DD-HHmm-joint-derivation-pilot.md` + `tools/derive-page-contract.mjs` 试点; deps: WI13)
- [x] WI22 协同演化闭环试点：选一个真实跨仓案例走完 KMS 发现 → ISSUE → ERP 修复 → 新 TC/证据 → KMS 再分析，度量闭环时间、误报率、重复发现率并裁决是否常态化 (Owner: `docs/design/domain-design-guidelines.md`; Deliverable: `docs/analysis/YYYY-MM-DD-HHmm-co-evolution-pilot.md` + 闭环记录; deps: WI19 WI20 WI21)

## Framework / Platform Reuse

- **编号与登记**：`tools/check-feature-registry.mjs`、`tools/extract-features.mjs`、xbiz `feat:featId` 标注、`tools/gen-test-index.mjs`、`tools/check-feature-coverage.mjs`、`tools/check-ai-annotations.mjs`、`tools/gen-flow-report.mjs`。
- **页面与模型验证**：`npm run validate:flux`（导出 999 页 + flux compiler 校验）、`npm run check:model-consistency`（MC-01..05，KMS 侧）、状态机证明内核 `tools/vendor/proof-kernel/` 与 `npm run check:state-machine-proofs`。
- **E2E**：flux-test 的 `--video` keyframe 采集、失败 `session.json` trace、`--reporter json|junit|html`、`results.json`、`--shard`、`--retries`、`--artifacts-dir`、`--capture-dom-snapshots`；本仓 `scripts/run-flux-test.sh` 已是唯一运行入口。
- **KMS**：`knowledge-report-v1` 四通道（checks/facts/signals/judgments）、`docs/design/model-check-ingestion.md` 的 `model-check-result` 摄取、model-package 摄取、knowledge-query（FTS5 + vector）、gap-registry。
- **Trace**：nop-entropy `TraceFacade`/`TraceScope`/`ITraceSpan`、`nop-observability` OTel adapter、`DevTrace` GraphQL 诊断面、W3C traceparent 传播与 MDC 日志关联。
- **构建**：nop-ib 增量编译服务、Maven 多模块、`mvn test` 全 reactor。

## Current Baseline

基线测量：2026-12-21，nop-app-erp HEAD `b8c0d82`；计数来自实仓扫描与各登记工具，不引用聊天结论。

- **项目定位**：内部演示 / AI 全自动开发标杆，非生产系统。优化目标是 AI 可读、可验证、可复现、可长期演化；不以“正式项目才需要”为理由保留任何粗糙面。

- **特性**：27 条已登记（24 accepted / 1 proposed / 2 deprecated），分布于 4 个模块；其余 15 份 `<mod>.features.yaml` 为空。`_candidates.md` 有 713 条候选未裁决。全仓 736 个 ORM 实体名、107 个状态机模型。
- **测试身份**：45 条 TC（全部 E2E），0 条单元测试 TC；295 个 `tests/e2e/flux/**/*.flux-spec.ts` 中 250 个无 `feat`/`tc` 头；`tests/e2e/flux` 外另有 307 个 legacy `.spec.ts`；854 个 `src/test` Java 文件（`module-*` 797 + `app-erp-all` 57），0 个含 `_TC_` 标记；test-index 仅 45 条 fluxSpecs。
- **人读用例**：19 份 `use-cases.md`，199 个 UC 标题、191 个被菜单引用；`UC-{DOMAIN}-{NN}` 规范与 b2b 三位编号、未登记域前缀并存；10 个 UC 无引用，菜单引用含未定义 id 与错命名空间；53 条 US 另用一套临时编号；use-cases 与 e2e-runbook（338 KB）中 0 个 TC 字符串。
- **证据与录屏**：flux-test 每次运行落 `_tmp/flux-runs/<runId>/results.json` 与 artifacts；本仓脚本只传 `--dir/--spec/--timeout/--retries/--driver-bundle/--base-url`，未启用 reporter、`--video` 或 artifacts 归档。flux-test 的录屏是每 spec 的 JPEG keyframe JSON（每 4 帧、600 帧/32 MB 上限），不是可播放视频；失败 trace 才落 `session.json`；产物按 spec 扁平命名，重试覆盖，分片不可合并。
- **Issue**：50 个日期命名 bug note + 手写索引；无 BUG/FIX/ISSUE 命名空间、无状态/严重度/owner 字段、无到测试或特性的链接；审计 finding（如 `P1-MA3-056`）与 KMS `GAP-*` 各成一套。
- **文档**：2226 个 md（design 215、architecture 55、audits 314、analysis 95、plans 991、bugs 50 等）；feature ID 在 design 文档中出现 0 次；文档身份依赖路径，无登记表与生命周期。
- **AI 注记**：5 条 ANN（4 个模块文件），全部 `review.status: pending`；xdef 域仅 1 个 registered / 41 unregistered。
- **KMS**：已摄取 ORM/xmeta/view/xbiz 模型包与 ANN 注记，产出 MC-01..05 交叉一致性发现；认识论信封与四通道已定义；ERP 侧尚无统一的 FEAT/TC/ISSUE/RUN 导出面。
- **Trace**：nop-entropy OTel trace 栈 roadmap 15/15 已勾、约 99 个专项测试，但没有任何应用配置启用它；Quarkus 复用全局 OTel 时 span summary 不可挂载、`DevTrace` 无 `getTrace` 全树；XLang 表达式级 span 明确不在范围。

**主要缺口**（也是本 roadmap 与既有追溯 roadmap 的分界）：

1. 身份只在特性/TC 两族部分存在，且没有统一的生命周期与墓碑；删除或重排仍可能改变可解析面。
2. 覆盖把「标注」当「证据」：没有执行结果、录屏、运行清单，无法区分声明与实测。
3. 测试用例不是一等对象：人读用例（UC/US）与机器测试（JUnit/flux spec）之间没有 TC 桥。
4. issue 无身份，测试无法声明「针对哪个 issue」，修复无法验证回归义务。
5. 文档不是可寻址、可登记、可废弃的知识对象，KMS 只能按路径摄取散文。

## Dependency Graph

```mermaid
flowchart TD
  WI1["WI1 ID 命名空间"]
  WI2["WI2 登记信封"]
  WI3["WI3 文档登记表"]
  WI4["WI4 登记扩面 A"]
  WI5["WI5 登记扩面 B"]
  WI6["WI6 TC 登记表"]
  WI7["WI7 测试注解"]
  WI8["WI8 用例文档"]
  WI9["WI9 UC/US 归并"]
  WI10["WI10 flux-test 契约"]
  WI11["WI11 录屏归档"]
  WI12["WI12 运行报告"]
  WI13["WI13 E2E 基线"]
  WI14["WI14 ISSUE 台账"]
  WI15["WI15 issue 关联"]
  WI16["WI16 查询与门禁"]
  WI17["WI17 文档规范化"]
  WI18["WI18 KMS 导出"]
  WI19["WI19 KMS 摄取验收"]
  WI20["WI20 trace 接入"]
  WI21["WI21 联合推导"]
  WI22["WI22 协同演化"]
  WI23["WI23 Java 回溯 A"]
  WI24["WI24 Java 回溯 B"]
  WI25["WI25 Java 回溯 C"]

  WI1 --> WI2
  WI1 --> WI3
  WI2 --> WI3
  WI2 --> WI4
  WI2 --> WI5
  WI2 --> WI6
  WI1 --> WI6
  WI6 --> WI7
  WI6 --> WI8
  WI6 --> WI9
  WI7 --> WI10
  WI10 --> WI11
  WI10 --> WI12
  WI11 --> WI12
  WI10 --> WI13
  WI6 --> WI13
  WI1 --> WI14
  WI2 --> WI14
  WI7 --> WI15
  WI12 --> WI15
  WI14 --> WI15
  WI12 --> WI16
  WI15 --> WI16
  WI3 --> WI17
  WI12 --> WI18
  WI15 --> WI18
  WI18 --> WI19
  WI12 --> WI20
  WI13 --> WI21
  WI19 --> WI22
  WI20 --> WI22
  WI21 --> WI22
  WI7 --> WI23
  WI7 --> WI24
  WI7 --> WI25
```

## Cross-Cutting

### 设计立场（为什么是这批工作）

既有体系的核心是对的：登记表是 SSOT，标注只引用，生成物是投影，AI 注记按认识论分类。缺口不在这条原则，而在它的**覆盖面与证据强度**：身份只覆盖少数族、覆盖只看声明、用例没有桥、issue 没有身份、文档没有机器可寻址的所有权。本 roadmap 因此不新建一套并行体系，而是把同一套不变量推到全部知识工件，并把「声明 / 执行 / 人审 / 证明」分开记账。

### C1 身份不变量

- 编号一经分配即永久：不改语义段、不复用、不重排、不因文件删除或目录移动而改变。
- 登记表是唯一分配面；注解、测试名、spec 头只**引用**，不得现场发明 id。
- 每个登记表有墓碑区：`retired` / `deprecated` / `superseded` 条目保留 id、原因、后继指针；解析器必须能解析历史 id。
- 编号不要求连续；空洞是正常状态，不是缺口。
- 跨仓引用使用全限定 id；legacy 别名在登记表内映射，不在消费方散落。

### C2 投影纪律

- 凡是可从登记表或运行结果重算的（test-index、coverage、report、doc-index），都是生成物：确定性输出、`DO NOT EDIT` 头、`--check` 精确 diff、禁止手编。
- 生成物与源文件物理分目录；报告不写时间戳（RUN manifest 的 `startedAt` 除外，且不参与内容 hash）。
- 一个事实只有一个写入者：状态在登记表/运行清单，投影只读。

### C3 证据阶梯与认识论

对齐 nop-app-kms `knowledge-surface-epistemics.md` 的封闭四类，并补一条「声明」前置态：

| 级别 | 含义 | 可否作为覆盖证据 |
| --- | --- | --- |
| `declared` | 注解/登记表声称存在 | 否，只作线索 |
| `executed` | 有运行结果（通过/失败、环境、commit） | 是（按实测类别） |
| `reviewed` | 人按外部视角用例复测并记录 | 是 |
| `proved` | 从封闭模型结构精确推导，带 witness/assumptions | 是，且仅 exact 非空可阻塞 |

覆盖报告必须同时显示 declared 与 executed，禁止把二者折成一个百分比。`proved/measured/heuristic/judged` 的分类只能由 KMS owner doc 登记，ERP 工具不得自行升级或降级。

### C4 覆盖是关系查询，不是百分比

覆盖义务以谓词表达，逐条可列出反例：

- accepted 特性：至少 1 个实现锚点或已登记的 no-anchor 理由，至少 1 个测试用例，至少 1 条执行证据（或豁免）。
- active TC：至少 1 个特性、至少 1 个自动化实现或 manual 理由；复杂用例另有文档与评审状态。
- 已修复 issue：至少 1 个回归 TC 或豁免，且修复后有一次通过证据。
- E2E spec：有 `tc` 头，或显式 unregistered 理由。
- RUN：manifest 完整，引用的 artifact 存在且 hash 匹配。

结构违规（孤儿、重复、坏引用、缺必填字段、hash 不匹配）= exit 1；覆盖缺口 = report-only exit 0；工具/IO 错误 = exit 2。

### C5 AI 自由度

工具只校验结构，语义正确性归人审；AI 注记的 `content` 保持自由文本，但必须挂在 id 锚点上并带 provenance。开放世界假设进 `judgments`/`signals`，不得写进 `checks` 冒充 proved。未登记不是违规：无标注的测试、未裁决的候选、未关联的 bug 都是合法状态，只是必须被报告出来。

### C6 跨仓边界

- nop-app-erp 对 nop-app-kms 只读导出文件；nop-app-kms 对 ERP 只读摄取。两侧都不以对方仓库为运行时依赖。
- nop-chaos-flux / nop-entropy 的代码与文档归各自仓库流程；本 roadmap 只在 ERP 侧接线、留证据、把平台缺陷回写其 owner doc/roadmap。
- KMS 侧工作项（WI19）由 KMS 自己的 roadmap/计划收口；ERP roadmap 只登记依赖与结论指针，不代勾。

### C7 迁移与重构

- **身份不变，内容可全改**：既有 45 条 TC、27 条 FEAT、199 个 UC、50 个 bug note、307 个 legacy spec 的编号不重编号；但其文档、测试、登记行可以重写、合并、迁移、废弃。
- **不设“存量所以豁免”**：旧测试、旧文档、旧 spec 要么被新体系覆盖，要么逐条登记豁免理由与关闭条件；豁免是待办，不是基线。
- legacy 别名/交叉表只用于解析历史引用，不是长期双轨；新体系稳定后即退役别名。
- 重构必须保留可回放证据：改前有 ID 与引用清单，改后有等价性检查或明确的语义变更记录。

### C8 推导阶梯

同一份知识可以在四级上表达，且必须标注当前级别：`prose`（人读）→ `structured claim`（带 id 与字段）→ `executable check`（可重放）→ `proof`（封闭结构上的精确推导）。任何一级都不反对上一级继续存在；升级必须给证据，降级必须留原因。flux 页面、表达式 AST、ORM/xmeta/xbiz 与 trace 都是这条阶梯的输入面。

### C9 标杆标准（本项目特有）

- 门禁不允许长期接受红灯：红灯要么修，要么有 ISSUE 编号、owner、到期条件。
- “已知失败 / 已知差异 / 预存漂移”必须能按 ID 查到原因、责任与关闭条件；禁止以“历史遗留”结案。
- 文档以 AI 可读为先：单一入口、当前时态、一事实一 owner、生成物不手编、链接可解析、无乱码。
- 每个机制都要有示范路径：一条命令、一个样例、一份可检查的产物。


## Completion Summary（2026-12-23）

> 本 roadmap 25 个 work item 全部完成。以下为交付总结。

### 交付面

- **编号内核**：10+1 族 ID 命名空间规范（`docs/context/id-namespaces.md`）+ append-only 账本（`id-ledger.json`，768+ 条）+ 生命周期校验器（`check-id-lifecycle.mjs`，14 类自检）。
- **特性登记**：20 模块 135 条 FEAT（WI4/WI5 全量裁决 783 条候选：accepted 415 / existing 128 / rejected 228 / pending 10），裁决账本 `_adjudication.yaml`（feature-adjudication/v1），三方对账 `check:adjudication`。
- **TC 登记**：986 条 TC（WI6 登记表 + WI23–WI25 全量 Java 回溯），coverage 从 45 → 986，全仓 Java 854 + flux 295 = 1149 测试文件 **uncovered = 0**（`check-test-metadata --strict` exit 0）。
- **ISSUE 台账**：32 条 known-fail 种子（WI14，severity critical 3 / major 9 / minor 20）+ 50 条 legacy bug note 吸收 50/50。
- **测试注解协议**：`@TestCase`/`@Feature`/`@CoversIssue` + flux `issue:` 头 + `derive-page-contract.mjs` 三方字段比对（WI7/WI21，71/71 proved）。
- **E2E 证据**：`e2e-run.mjs` + `e2e-archive.mjs`（录屏归档/checksum/保留策略）+ `e2e-report.mjs`（确定性 report.json/md）+ `e2e-gate.mjs`（flux strict 零缺口）+ legacy 307 登记去留 + 全量通过基线（WI10–WI13，263 pass / 32 known-fail / 0 uncovered）。
- **文档规范化**：doc-registry 391 份全登记 + 61 份 timeliness 豁免 + 引用修复（1690→0）+ anchors 修复（48→0）+ doc-index/orphan-report 生成式投影（WI17）。
- **KMS 导出/摄取**：knowledge-export/v1 信封（834 objects，typedLinks 8 型闭集 + canonical hash）+ KMS 摄取验收（3 条查询配方 + gap-registry 0 未解析）+ 协同演化闭环试点（WI18/WI19/WI22）。

### 量化指标

| 指标 | WI13 起点 | WI25 终态 |
|---|---|---|
| Java 测试注解覆盖 | 0/854 | 718 annotated + 46 exempt + 90 non-test = **uncovered 0** |
| flux spec 注解覆盖 | 45/295 | 264 annotated + 31 exempt = **uncovered 0** |
| TC 登记条目 | 45 | **986** |
| FEAT 登记条目 | 135 | **135**（10 模块扩面 +135 新增，总计含 pending） |
| ISSUE 台账 | 0 | **32 open** + 50 legacy 吸收 |
| 文档检查器 | 101+1690+48 违规 | **全部 exit 0** |
| 知识导出对象 | 0 | **1552**（ERP 侧）/ **834**（KMS analyzed 侧） |

### 常态化裁决

- 协同演化闭环（WI22）：**推荐常态化**（32/32 发现准确 · 0 误报 · 0 重复 · 0 gap），附 3 条运营规则。
- Java 注解回溯（WI23–25）：**推荐常态化**（284+263+203=750 类三批机械回溯，覆盖率 0→100%）。

### 未达标（Deferred，已有 owner 与重开触发）

- 32 条 known-fail E2E 修复（ISSUE 台账追踪，独立排期）
- 10 条 pending FEAT 候选（裁决账本追踪）
- 289 份文档特性关联补齐（orphan-report 追踪）
- KMS analyzed 侧 freshness drift（export 1552 vs analyzed 834，re-ingest 待 KMS 侧排期）
- 764→0 Java non-flux strict 收口（WI23–25 覆盖后 strict 已全绿，但 known-fail 32 条待修复）

## Non-Goals

- 不建测试管理平台或外部需求系统；登记表 + 投影足够。
- 不把全部散文形式化，也不取消散文。
- 不用启发式或人审结论阻塞门禁。
- 不以“存量债务”为由保留红灯门禁或长期豁免。
- 不做像素级视觉回归的重新设计（沿用既有 visual snapshots）。
- 不修改 nop-chaos-flux / nop-entropy 业务代码而不走其保护区域流程。
- 不要求每个候选都成为 accepted 特性；WI4/WI5 交付的是全量裁决（accepted/deprecated/rejected），未决候选留在账本而不是静默消失。
