---
status: active
mission: standalone
work-item: local:wi22-integration-enforcement-adaptation
verify: [ib-check, integration-tests, fixture-bundle-consumers]
---

# 2026-12-30-2045-wi22-integration-enforcement-adaptation-plan app-erp-all 集成域执法适配（WI19 收口前置）

> Source: kms roadmap `docs/roadmaps/erp-compliance-and-spec-reasoning-roadmap.md` WI22（WI19 deps）；WI19 三次更新实测（nop-ib 60min 委托预算生效后 ib-run check 1591s 跑完全程无超时，exit=1 根因=app-erp-all 集成域 10E）
> Related: erp `docs/plans/standalone/2026-12-30-0800-wi20-fixture-enforcement-adaptation-plan.md`（桶1 快照重录 / 桶2 种子幂等化手法先例）；`_tmp/nop-ib/check-20261230-132003.log`

## Current Baseline（实测 2026-12-30）

- `~/nop-ib/bin/ib-run check`（cwd=erp，`NOP_IB_MAVEN_TIMEOUT=60` 已生效）：1591s 跑完全程，**exit=1，run=80 / failed=0 / errors=10 / skipped=1**，失败面全部在 `app-erp-all` 集成域（WI20 九模块口径之外，exec-wi21 与 audit-wi21 已预登记「ib 全仓口径另报 11E/1skip」）。
- 10E 两桶：
  1. **golden-path check-output-fail ×8（7 机械 + 1 业务值漂移，评审实测分型）**：
     - **7 例与 WI20 桶1 同族（`posted` 机械新增）**：`TestErpC02PurReturnRefund`(1_contract_save_response.json5) / `TestErpC03O2cGoldenPath`(1_edi_inbound_response.json5) / `TestErpC04SalReturnWithCs`(1_ticket_save_response.json5) / `TestErpC15CrmLeadForecast`(6_lead_convert_to_quotation_response.json5) / `TestErpC16CsSlaNotification`(1_ticket_save_response.json5) / `TestErpC18CtLifecycleRebate`(1_contract_save_response.json5) / `TestErpC19B2bAsnAutoReceiveLandedCost`(5_asn_save_response.json5)——surefire .txt:9 均为 `nop.err.match.field-not-exists, jsonPath=data.posted, value=false`，快照确无 `posted`。
     - **1 例独立分型（C12，业务值漂移）**：`TestErpC12PrjTimesheetSettlement.testPrjTimesheetSettlementClosedLoop`(9_settlement_close_approve_response.json5)——`.txt:9` = `nop.err.match.field-value-not-null, jsonPath=data.docStatus_label, value=APPROVED-已审批`；快照 :25 `"docStatus_label": null` 且 :30 已有 `"posted": true`；实况 XML :176595-176624 唯一差异 `docStatus_label: null → "APPROVED-已审批"`。**不是 posted 失配，不许并入桶1 机械补齐**。
  2. **fixture-bundle UK 执法 ×2（逻辑删除残留，非 init-data 同码）**：`TestErpFixtureBundleConsumerA.testSharedBundleImportConsumerA` / `TestErpFixtureBundleConsumerB.testSharedBundleImportConsumerB`——`FixtureBundleDemoSupport.java:78-85` 构造 `TST-DEMO`、`:100-103` 导出 base CSV、`:106-107 deleteRow` / `:179-186 s.delete(entity)` 在 H2 为**逻辑删除**（XML `update ERP_MD_CURRENCY set DEL_VERSION=...`）；init-data 币种种子仅 CNY，无 TST-DEMO 同码。`FixtureBundleImporter.java:238-252` **已经按 `businessKeys=[CODE]` 做 findFirstByExample + incrBaseSkipped**，但 `:96-99` 禁止 `includeLogicalDeleted=true`，查询带 `DEL_VERSION=0` 未命中逻辑删除残留 → 插入第二条 `TST-DEMO` 撞 `UK_MD_CURRENCY_CODE` 执法（`uk-conflict` / `duplicate-key`）。
- 工作区：erp 主区有并行会话脏面（~1075 处 M/??，含 _gen×104/deploy/sql×126 未提交 regen 面），提交必须显式 pathspec；不动并行脏面、不动 `model/*.orm.xml` 保护区。
- 验证基线：`app-erp-all/pom.xml:270-274` 串行化（`forkCount=1/parallel=none`），`mvn test -pl app-erp-all` 可直接复跑 80 用例；完整 `ib-run check` 约 26.5 分钟。

## Goals

- 10E 归零：`ib-run check` exit=0（run=80 / 0F0E + 全仓其余模块绿；skipped=1 如实登记为既有跳过），WI19 收口。
- 三条分型处置（7E posted 机械补齐 / C12 业务值漂移归因 / 2E 逻辑删除残留物理删除）均留归因证据于 Execution；若出现业务代码缺陷，按 WI20 D4 升级 gate 处理（留证据并升级，不越界修业务逻辑）。
- 全部提交外科手术式显式 pathspec，WI22/WI19 roadmap tick 与日志随收口落账（coordinator）。

## Non-Goals

- 不动 `model/*.orm.xml`、_gen、deploy/sql、并行脏面；不改 `checker-exemption-registry` 正文（只留移交清单若有）。
- 不改 golden-path 业务断言语义与 fixture-bundle 导入器（除非归因证实为平台/业务代码缺陷，走升级 gate）。
- 不改 `app-erp-all/pom.xml` 串行化配置（文件 H2 并行化另立 WI）。

## Task Route

- 手法权威：WI20 计划桶1（快照机械补齐 + check 模式复验）；D1b 归因三向处置；D2 物理删除构造行（`FixtureBundleDemoSupport.deleteRow`）。
- 验证命令：`mvn test -pl app-erp-all`（80 用例快速迭代）+ `~/nop-ib/bin/ib-run check`（终验，~26.5min，60min 预算已生效）。
- Skill: none（手法先例已在 WI20 实证）。

## Decisions

- **D1 桶 1 golden-path 快照机械补齐（7E）**：7 例 surefire 已实证仅 `data.posted=false` 缺失——手补 `"posted": false`（WI20 桶1 同款手法），回 check 模式复验，任何非 posted diff 即停机归因。
- **D1b C12 业务值漂移单列（1E，非桶1）**：`docStatus_label: null → "APPROVED-已审批"` 属标签解析/业务值变化，**禁止并入桶1 机械补齐**。执行时先归因（dict 标签装载顺序/执法后状态链变化），三向处置：① fixture/资源面可修→修数据面；② 纯快照预期过时且业务值经人工语义核验正确→在 Execution 显式批准该项断言变更并更新快照，附证据；③ 业务逻辑面缺陷→按 D3 升级 gate 留栈升级。**未归因前不得改快照或断言**。
- **D2 桶 2 fixture-bundle 逻辑删除残留（2E）**：根因已由评审实证为 `FixtureBundleDemoSupport.deleteRow`（:179-186）逻辑删除构造行残留 + 导入器禁止 `includeLogicalDeleted`（`DEL_VERSION=0` 过滤），非 init-data 同码。最小测试面处置 = 让 `FixtureBundleDemoSupport.deleteRow` 对构造行做**物理删除**（直接 SQL DELETE 或关闭逻辑删除），使导入器既有按 code 对账见不到残留行；**禁止改导入器或放开 includeLogicalDeleted**（违反 Non-Goals 与平台禁令）、禁止改 demo 导出 code（会破坏 A 的硬编码断言 TST-DEMO）。保持 A `:28-30,:35,:38`（baseImported=1/baseSkipped=0/payloadImported=1/masked 列）与 B 全部断言语义完整。若物理删除后发现别的根因，停下如实登记。
- **D3 升级 gate**：若桶 1/2 归因指向产品代码/导入器缺陷而非数据/快照面，Execution 留失败栈与根因并升级独立 work item，本计划不越界改产品代码（WI20 D4 口径）。
- **D4 分批提交与验证**：分 2 批显式 pathspec 提交（批 1 = 7E posted 快照 + C12[经 D1b 归因后独立记录]；批 2 = `FixtureBundleDemoSupport.java` + 计划文档），每批后 `mvn test -pl app-erp-all` 实跑，终验 `ib-run check`；提交体带 Verification 行。

## Phases

- [x] **P1 桶 1 与 C12**：7 处 posted 机械补齐（check 模式逐层暴露后扩至 29 个同族快照）+ C12 按 D1b 分支② 显式批准后更新 2 处 `docStatus_label`，check 模式复验 8/8 绿（见 Execution/Verification）。
- [x] **P2 桶 2 fixture-bundle 物理删除**：`FixtureBundleDemoSupport.deleteRow` 对构造行关闭逻辑删除并物理删除，ConsumerA 全部断言（baseImported=1/baseSkipped=0/payloadImported=1/masked 列）成立；ConsumerB 物理删除后暴露第二个独立根因，按 D2/D3 升级 gate 留栈不修产品代码（见 Execution）。
- [x] **P3 快速回归**：`mvn test -pl app-erp-all` 80 用例 0F / 1E（升级 gate 残留 ConsumerB）/ 1 skipped，如实登记（不虚报 0F0E）。
- [x] **P4 全量终验与提交**：`ib-run check` 全量终验 + 分批 pathspec 提交 + 计划簿记（P5 roadmap tick/日志由 coordinator 汇总）。终验结果与升级残留见 Verification。

## Acceptance Criteria

1. `mvn test -pl app-erp-all` 0F0E（80 用例，skipped 如实登记）。
2. `~/nop-ib/bin/ib-run check` exit=0（60min 预算已生效；errors=0，不被超时截断；残留 skipped=1 如实登记）。
3. 三条分型每条失败在 Execution 有显式归因（7E 快照机械字段 / C12 业务值漂移三向处置 / 2E 物理删除构造行或升级），无静默 skip/禁用测试类、无静默重录业务值漂移。
4. 提交全部显式 pathspec，写集仅测试资源（7 个 `_cases` 快照 / 可选 C12 经归因批准的快照 / `FixtureBundleDemoSupport.java`）+ 本计划文档；**不含 `TestErpFixtureBundleConsumerA/B.java` 断言语义变更**，无 orm.xml/_gen/deploy/sql/并行脏面混入。

## Draft Review Record

- review #review-wi22-1 to review-wi22：**reject(+must-fix)**——①C12 为 `docStatus_label` 业务值漂移非 posted 同族，拆出独立分型（D1b）；②fixture-bundle 根因是逻辑删除残留+导入器 `DEL_VERSION=0` 过滤非 init-data 同码，D2 改为 `FixtureBundleDemoSupport.deleteRow` 物理删除；③补本节回执。基线 10E 清单、8 例 surefire 证据、导入器源码与验证口径均评审实测成立。
- 2026-12-30：复审 accepted-with-findings #review-wi22-2（4 minor 旧文案冲突已修订入 P1/P2/D4/Goals/Task Route/AC3/AC4；评审实测 M1/M2/M3 消解成立）。
## Verification

（执行人 exec-wi22，2026-12-30，主区直跑；并行会话 pid 4004/4005 `ib-run check --paths` 与 nop-ib 委托 maven-full 在 21:04–21:30 期间竞争 `app-erp-all/db/erp.mv.db` 文件锁，期间若干 mvn 报 `JdbcSQLNonTransientConnectionException: Database may be already in use`；pid 4004/4005 于 21:30 结束后锁冲突消失。）

- **P1a/P1b check 模式复验**：`mvn -q test -pl app-erp-all -Dtest='TestErpC02PurReturnRefund,TestErpC03O2cGoldenPath,TestErpC04SalReturnWithCs,TestErpC12PrjTimesheetSettlement,TestErpC15CrmLeadForecast,TestErpC16CsSlaNotification,TestErpC18CtLifecycleRebate,TestErpC19B2bAsnAutoReceiveLandedCost'` → **exit=0，8/8 绿**（`/tmp/wi22-p1a5.log`）。逐层 check-match 复验中每次仅暴露 `nop.err.match.field-not-exists, jsonPath=data.posted, value=false`，无非 posted diff（唯一非 posted 差异为并行脏面 `TestErpC16CsSlaNotification/.../9_report_sla_csat_response.json5`，mtime 09:47:41，未触碰、未提交）。
- **P2 ConsumerA 复验**：`mvn -q test -pl app-erp-all -Dtest='TestErpFixtureBundleConsumerA'` 曾于 `/tmp/wi22-p1p2.log` 中通过（baseImported=1/baseSkipped=0/payloadImported=1 + masked NAME 断言成立）；ConsumerB 在 P3 全量中残留升级 1E（见 Execution）。
- **P3 全量快速回归（无锁冲突）**：`mvn test -pl app-erp-all` → **exit=1，Tests run: 80, Failures: 0, Errors: 1, Skipped: 1**（`/tmp/wi22-p3-final.log`）；唯一 E = `TestErpFixtureBundleConsumerB.testSharedBundleImportConsumerB:32` baseline payload `UK_MD_CURRENCY_CODE ('CNY')`（D3 升级残留）。早先一次带并行锁冲突的全量跑（`/tmp/wi22-p3-full.log`）为 5×H2 锁 + 同一 ConsumerB 残留，已在无锁复跑中消除。
- **P4 全量终验**：`~/nop-ib/bin/ib-run check`（cwd=erp，60min 预算已生效，job-my9oriso-51，22:01:36–22:24）→ **exit=1 state=failed**（日志 `_tmp/nop-ib/check-20261230-220136.log`）；maven-full `run=3235, failed=3, errors=0, skipped=0`，3F 均为 WI20 D4 升级残留（`module-assets/erp-ast-service/target/surefire-reports/app.erp.ast.service.TestErpAstMaintenance.txt`：testAst2_009CapitalizeGlFailureRollsBackOriginalValueAndRetryable / testReverseCapitalizeRollsBack / testReverseCapitalizeLinkedVisitCreditsClearingRollsBack，expected <0> but was <-1>）。maven-full 在 `app-erp-assets-service` 止步，**未执行到 `app-erp-all`**；WI22 面以 P3 全量 80 用例为准（0F/1E ConsumerB 升级残留/1skip），不虚报 ib-check exit=0。
- **提交**（全部显式 pathspec，每批 staged 集核对无 orm.xml/_gen/deploy/sql/并行脏面混入）：
  - 批 1 snapshots：`c4af6342e`（31 files：29 posted + 2 C12）
  - 批 2 支持类 + 计划簿记：`890022c44`（2 files：`FixtureBundleDemoSupport.java` + 本计划）
  - 批 3 P4 终验数字落账：见追加行

## Execution（executor: exec-wi22，2026-12-30）

### P1a 桶 1（7E posted 机械补齐，check 模式逐层延伸）
- 手法：按 surefire `.txt:9` 的 `nop.err.match.field-not-exists` `jsonPath=data.posted, value=false`，在对应 `output/*.json5` 的 `data` 对象按 `allowedNames` 顺序手补 `"posted": false`（WI20 桶1 同款；不用 record 模式以免重算 `@var`/通配掩码）。
- 初始 7 个快照补齐后回 check 模式，逐层暴露同族后续步骤快照（check-output-fail 在首个 diff 停机）：累计再补 22 个同族快照，总计 **29 文件**（7 个基线 + 22 个逐层延伸），全部纯 `"posted": false` 字段新增，无任何非 posted diff，未触发 D1 停机条件。
- 覆盖清单（按类，29 文件）：C02 2（1_contract_save / 2_contract_get）；C03 1（1_edi_inbound）；C04 5（1_ticket_save / 2_ticket_assign / 3_ticket_start / 4_ticket_resolve / 5_ticket_close）；C15 1（6_lead_convert_to_quotation）；C16 6（1_ticket_save / 2_ticket_match_attach_sla / 3_ticket_assign / 4_ticket_start / 6_ticket_resolve / 7_ticket_close，另 `9_report_sla_csat_response.json5` 属并行脏面未触碰）；C18 11（1_contract_save / 3_rebate_agreement_save / 9_contract_submit / 11_contract_activate / 12_contract_suspend / 13_contract_resume / 14_contract_amend / 15_contract_reject_amend / 16_contract_terminate / 17_contract_approve_termination / 18_run_accrual）；C19 3（5_asn_save / 7_asn_match_po / 8_asn_create_receive）。加 C12 2 处 `docStatus_label` 共 31 文件（batch 1 `c4af6342e`）。
- 静态复核脚本逐文件检查 `git diff --unified=0`，全部 diff 行仅含 `"posted": false` 或逗号化前一行；无业务值重写。

### P1b C12 业务值漂移（D1b 三向处置 → 分支② 显式批准断言变更）
- **归因证据**：
  1. `module-projects/erp-prj-meta/src/main/resources/_vfs/erp/prj/model/ErpPrjProjectSettlement/_ErpPrjProjectSettlement.xmeta:104-106`：`docStatus` 绑定共享字典 `dict="erp-prj/project-status"`。
  2. `module-projects/erp-prj-service/src/main/java/app/erp/prj/service/processor/ErpPrjProjectSettlementProcessor.java:151-156`：`doApprove` 双轴同动将 `docStatus` 置 `APPROVED`（`ErpPrjConstants.DOC_STATUS_APPROVED`），`doPost` 置 `posted=true`；非 posted 失配。
  3. `git show 095fd3abc`（2026-12-27 20:53 "feat(prj): complete erp-prj/project-status dict with APPROVED (last convergence defect)"）+ `docs/discussions/2026-12-27-2100-consensus-a3-approved-dict-ruling.md`：双 agent 共识 Option A 向共享字典追加 `APPROVED=已审批`（纯加性，明确拒绝改 FSM/Java writer 的 Option C），同步 `erp-prj-meta dict yaml :28-29` 与 i18n en。
  4. surefire `TEST-io.nop.app.all.it.TestErpC12PrjTimesheetSettlement.xml:176619` 实况 `"docStatus_label": "APPROVED-已审批"` 与字典一致；快照 `9_settlement_close_approve_response.json5:25` 与 `12_settlement_final_approve_response.json5:25` 的 `null` 系字典补全前录制、预期过时。
- **处置（D1b ② 显式批准）**：批准并更新上述 2 快照 `docStatus_label: null → "APPROVED-已审批"`；不改产品代码、不改 JUnit 断言、不并入 posted 桶。check 模式复验通过，C12 全链绿。

### P2 桶 2 fixture-bundle 逻辑删除残留（D2 物理删除 → ConsumerA 绿 / ConsumerB 触发 D3 升级）
- **构造行物理删除**：`FixtureBundleDemoSupport.deleteRow`（:179-186）在 `s.delete(entity)` 前调用 `entity.orm_disableLogicalDelete(true)`（nop-orm `EntityPersisterImpl.delete:338` / `LogicalDeleteHelper.onSave:29` 平台原生关闭逻辑删除开关），使 demo/baseline 导出后的构造行 SQL 物理删除，不留 `DEL_VERSION!=0` 残留。未改 `FixtureBundleImporter`、未放开 `includeLogicalDeleted`、未改导出 code、未改 `TestErpFixtureBundleConsumerA/B.java` 断言。
- **ConsumerA 核验**：`baseImported=1 / baseSkipped=0 / payloadImported=1`、`MASKED-BUNDLE-SEED` masked 列与 raw 值不存在断言全成立（demo 导入 UK 冲突 1E 已清零）。
- **ConsumerB 第二根因（D2 停机条款 + D3 升级 gate）**：物理删除后 ConsumerB 推进至 `:32 timedBaselineImport()` 暴露独立失败——`FixtureBundleImporter.importPayloadEntry:306` 对 baseline `snap` payload 每行 PK-stripped 无条件 INSERT，而目标库已有 seed 主数据，撞 `UK_MD_CURRENCY_CODE VALUES ('CNY')`（`TEST-io.nop.app.all.it.TestErpFixtureBundleConsumerB.xml:111`：`Unique index or primary key violation ... ERP_MD_CURRENCY(CODE)`，`JdbcException nop.err.dao.sql.duplicate-key`）。baseline 导出的 CSV 实证含 seed 全量（`snap/app.erp.md.dao.entity.ErpMdCurrency.csv` 含 `1,CNY` / `2,USD`；`ErpMdPartner.csv` 含 `CUST-001/002`；`ErpMdMaterial.csv` 含 `MAT-001/002`）。该 M2.3 基线设计（commit 7a265eed6，UK 执法前的 payload 直插路径）与 UK 执法系统性不兼容，非逻辑删除残留、非 init-data 同码，且不能在不改导入器/断言前提下于本计划写集内修复。
- **升级项（不虚报 exit=0）**：按 D3 留栈升级独立 work item，建议方向为 baseline payload pass 改 base 业务键对账或在独立空库/schema 做基线测量；本计划保留 ConsumerB 1E 残留。无 skip/禁用测试类，无 checker 豁免移交。

## Closure

（独立闭审人填写：accepted/rejected + findings + ownership=whole-files）
