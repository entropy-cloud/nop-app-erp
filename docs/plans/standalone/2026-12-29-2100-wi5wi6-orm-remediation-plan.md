---
status: active
mission: standalone
work-item: local:kms-wi5wi6-orm-remediation
verify: [orm-checker-rerun, orm-module-tests, regen-diff-audit, ib-check]
---

# 2026-12-29-2100-wi5wi6-orm-remediation-plan kms roadmap WI5+WI6 ORM 保护区合规修复

> Source: kms `docs/roadmaps/erp-compliance-and-spec-reasoning-roadmap.md` WI5（ORM-02 unique-key 缺 constraint×192）+ WI6（ORM-07 单据头四公共字段×50 中无争议子集 + ORM-01 金额 DECIMAL/domain×33）；erp `docs/architecture/checker-exemption-registry.md` §10-§14
> Related: `docs/plans/standalone/2026-12-29-0700-erp-rule-checker-remediation-plan.md`（首跑裁定，本计划为其 ORM 簇后继）；kms checker 首跑/重跑报告

## Current Baseline（实测 2026-12-29 21:00，kms `node tools/check-orm-model-rules.mjs --repo ../nop-app-erp --json` 现场复跑）

- 复跑 FAIL 分布（与 WI2 词干细化后预期一致）：**ORM-01×33、ORM-02×192、ORM-06×1、ORM-07×50、ORM-08×1，合计 277**。
- **ORM-01×33 逐条实测分型**（33 条逐列实读）：
  - **A 类「缺 domain 标注」（DECIMAL 已就位，纯加性标注，无 SQL 类型变更）≈29 处**：exchangeRate×12（ast×9/mfg×2/prj×1）、conversionRate×4（crm/md-sku/md-uom-conversion 等）、单价族×5（ErpMdMaterialSku purchase/sale/wholesale/retailPrice + ErpCtContractLine.unitPrice×2）、金额族×4（ErpAstSplitLine/MergeLine originalCostAmount/accumulatedDepreciationAmount + ErpMdMaterialCustoms vatAmount/dutyAmount）、ErpMdMaterial.vatRate（DECIMAL(6,4) 在位，缺 domain="taxRate" 一类标注）——抽样证实均为 `stdSqlType="DECIMAL" precision/scale` 完备仅缺 `domain=` 属性。
  - **B 类「SQL 类型错」（涉数据迁移，超本计划范围）3 处**：`module-assets` ErpAstInventoryLine bookQuantity/actualQuantity/varianceQuantity 为 `stdSqlType="INTEGER" stdDataType="int"`——数量词干按 domain-design-guidelines 应为 DECIMAL domain；INTEGER→DECIMAL 涉 DDL 变更 + 存量数据迁移，**入 Deferred**。
  - **C 类「词干误报候选」1 处**：`module-finance` ErpFinVoucherTemplateLine.amountExpression 为 VARCHAR(200) 表达式列（`domain="amountExpression"` 已在位），被 `*Amount*` 词干命中——语义非金额，属规则 over 面，**执行时逐条裁定为豁免转登记**。
- **ORM-02×192 全仓 unique-key 缺 `constraint` 属性**（模块分布：fin 20/crm 18/md 17/hr 16/cs 14/ast 13/mfg 12/qa 11/prj 11/inv 10/mnt 10/b2b 5/ct 5/drp 7/pur 7/sal 9/aps 3/log 2/notify 2）。现场先例实读：**已有 8 处带 constraint**（b2b/hr/inv/log×2/mfg×2/pur），形态全部为 `<unique-key name="UK_X" constraint="UK_X" columns="..."/>`——constraint 属性值与 name **逐字相同**，全大写 `UK_` 惯例。根因权威：nop-entropy `docs-for-ai/02-core-guides/orm-model-design.md` §「唯一约束与索引的 DDL 物化规则」：**无 constraint 属性的 unique-key 在任何 DDL 路径（deploy createTables / 运行时自动建表）都不物化**。
- **ORM-07×50**：台账归类单据型约 35 / 非过账型约 15；50 全量清单已按 checker 输出归档（aps×2、ast×2、b2b×2、ct×3、cs×2、drp×1、fin×4、hr×12、inv×6、log×1、mnt×3、mfg×3、prj×1、pur×3、qa×3、sal×2）。口径权威：`docs/design/domain-design-guidelines.md` 公共字段节（orgId/businessDate 适用于事务型单据头；posted 仅适用于业财过账绑定事务头，A/B/C 三档分类见 `docs/analysis/2026-07-08-0056-extended-domains-posted-businessdate-classification.md`）。
- **ORM-06×1 待用户裁定不动；ORM-08×1 纳入本计划**——registry §14 与 kms ledger WI2 表均载「须修 1（trivial 大写改名，随 WI5 顺带）」，0700 首跑裁定的「DDL churn 入豁免」以顺带 rename 方式落地（不动摇约束语义），不失实引用静默排除。
- **工作区状态**：erp `git status` 199 脏文件，其中 _gen/regen 面 78——并行会话 ORM regen 面未收口（此前 135 处 GEN-01 口径条目仍在）。本计划与并行会话在 dao/meta 生成物上强冲突（见 Decisions D5 协调策略）。
- 验证基线：受影响模块上轮测试全绿（见 0700 计划 Verification：10 服务模块 + app-erp-all 全绿）；156 reactor 全绿基线见 `docs/testing/known-good-baselines.md`。

## Goals

- dual-agent-approval 流程落地：两个独立子 agent 分别实测批准本次 orm.xml 修改面，批准记录（agent 指针 + 结论）落档本计划，两批准齐备前不触碰任何 `model/*.orm.xml`。
- ORM-02×192：全仓 unique-key 批量补 `constraint` 属性（constraint 值 = name 逐字），checker 重跑 ORM-02 归零。
- ORM-01 A 类（≈29 处缺 domain 标注）+ ORM-07 无争议子集（真单据头公共字段）修复归零；B/C 类与待裁定子集如实挂 Deferred，不静默扩权。
- mvn 增量重生成 + 模块测试全绿；DDL 影响评估落档（含存量表 ALTER 语义结论）。

## Non-Goals

- **ORM-06「360」dict option 不动（待用户裁定）；ORM-08 `uk_config_org`→`UK_MD_CONFIG_KEY_ORG` 纳入 P2 rename 批次（须修 1，checker 复跑预期 -1）**——checker-exemption-registry §12/§14 对应。
- **ORM-01 B 类（INTEGER→DECIMAL ×3）与任何存量数据迁移不入本计划**——SQL 类型变更涉数据迁移，Deferred。
- **ORM-07 待裁定子集（aps 计划面/库存台账/HR 考勤排班等非过账实体 ≈15 处）不动**——待「单据头」口径人工裁定。
- 不改 kms checker 判定规则；不做生产/存量数据库 ALTER 迁移脚本交付（仅评估落档）。
- 不触碰并行会话脏文件；不重跑 `nop-cli gen`（orm.xml 变更后走 mvn 增量重生成）。

## Task Route

- 类型：implementation-only change（ORM 模型面，保护区 auto + dual-agent-approval）。
- 规则权威：nop-entropy `docs-for-ai/02-core-guides/orm-model-design.md`（UK constraint 物化、domain/DECIMAL、precision 覆盖语义）；erp `docs/design/domain-design-guidelines.md`（金额/单价/数量/汇率 domain 表 + 公共字段节 §429 起）；erp `docs/context/ai-autonomy-policy.md` 保护区表（`model/*.orm.xml` = auto + dual-agent-approval，批准记录必须落盘计划文件）。
- 裁定权威：erp `docs/architecture/checker-exemption-registry.md` §10-§14。
- 验证命令：kms `node tools/check-orm-model-rules.mjs --repo ../nop-app-erp --json`（orm-checker-rerun）；erp `mvn -pl <受影响 dao/meta/service 模块> test`（orm-module-tests）；regen 面 diff 审计（regen-diff-audit）；`~/nop-ib/bin/ib-run check`（ib-check，并行脏面致回退时如实记录并以模块测试替代）。
- Skill: none（规则权威为 owner docs；无匹配可复用技能）。

## Decisions

- **D1 ORM-02 命名规范**：`constraint` 属性值 = unique-key `name` 逐字相同（8 处既有先例一致形态，无一例外），即 `UK_<域短码>_<实体>_<列语义>` 全大写。执行为机械变换：对 192 个缺 constraint 的 `<unique-key name="UK_X" ...>` 统一补 `constraint="UK_X"`；不新造命名、不改既有 name。ORM-08 rename 例外：原名 `uk_config_org` 为小写非合规形态、不带原 name 逐字，按 D1 惯例带 md 域短码改 `UK_MD_CONFIG_KEY_ORG`（registry §14 建议形态），name 与 constraint 同步。
- **D2 ORM-02 DDL 影响（实读 orm-model-design.md「DDL 物化规则」后结论）**：补 constraint 后 unique-key **首次物化**——deploy `createTables` 模板与运行时 `DataBaseSchemaInitializer` 两条路径均开始输出唯一约束 DDL。影响面：① 测试/开发环境 `@NopTestConfig(localDb=true, initDatabaseSchema=TRUE)` 每次全新建表 → 约束自然生效，唯一性开始真实执法，**若种子/测试数据存在违反唯一键的重复行，测试将从绿转红**——这是期望中的执法行为，但须在 P4 预期并处置（修种子或暴露真缺陷）。② **存量数据库**：`init-database-schema` 只在表不存在时建表，已有表不会自动获得约束——存量表需要显式 `ALTER TABLE ... ADD CONSTRAINT`（或唯一索引）迁移。结论如实写：**约束加名字会改 DDL 语义（从「无约束」变「有约束」），不只是加注释；存量表迁移在评估范围（P4 落档），迁移脚本交付超本计划范围（Deferred）**。③ 并行影响：regen 后 dao/meta 生成物变化面 = 全 19 域，与并行会话 regen 脏面重叠——重生成必须在收口窗口内执行（D5）。
- **D3 ORM-01 分型修复**：A 类 ≈29 处为纯加性 `domain=` 标注（DECIMAL/precision/scale 已在位且与 domain 声明一致——orm-model-design.md 明示列级 precision 会静默覆盖 domain，故标注前逐列核对 precision 一致性，不一致项单独裁定），**不产生 SQL 类型变更、无数据迁移**。B 类 ×3（ErpAstInventoryLine 整型数量列）与 C 类 ×1（amountExpression 词干误报候选）执行时逐条裁定：B 类 Deferred、C 类转豁免登记。
- **D4 ORM-07 判定口径与子集**：以 domain-design-guidelines 公共字段节裁决 + `docs/analysis/2026-07-08-0056` A/B/C 三档分类为判据。**本计划只修无争议子集**：进入过账管道或明确事务型单据头（如 ErpInvStockMove/ErpInvTransferOrder/ErpInvStockTake/ErpInvPickingOrder/ErpB2bEdiDoc/ErpB2bAsn/ErpCtContract/ErpLogShipment/ErpSalQuotation/ErpSalContract/ErpPurRequisition/ErpPurRfq/ErpPurQuotation 等单据型——执行时逐实体对照 A/B/C 分类表落定，字段只补缺，不重命名不改型）。**待裁定子集挂起**：aps 计划/排程面（ErpApsSchedule/ErpApsOperationOrder）、台账与计算面（ErpInvStockLedger/ErpFinBudgetControlLog/ErpMfgMrpPlan/ErpMfgCostRollup/ErpMfgCostVariance/ErpFinBadDebt/ErpFinReconciliation/ErpFinArApItem/ErpInvReservation/ErpPrjBudget/ErpDrpPlan）及 HR 非单据面（考勤/排班/工时等）——`posted` 对非过账实体语义不成立，强行补字段是 schema 噪声，转用户裁定。
- **D5 与并行会话冲突协调策略**：erp 工作区 199 脏文件含并行 ORM regen 面 78 处，orm.xml 修改 + mvn 重生成会与并行会话在同一批 `_gen/` 生成物上碰撞。策略（按优先序）：① **首选等待收口窗口**——P1 批准阶段（不改文件）可与并行会话并存；P2/P3 的 orm.xml 编辑本身与 regen 面文件不相交（orm.xml 是手写源、非生成物，外科手术式 pathspec 提交即可安全落库），故 P2/P3 可先行；**P4 重生成必须在并行会话 regen 面收口（其提交或明确移交）之后执行**，否则重生成会覆写/混入并行会话未提交的生成物。② 若窗口长期不开，降级为**协调分域执行**：与并行会话按模块分域（本计划认领的域清单写入 Execution），P4 重生成限定 `-pl <本计划域模块>` 逐域执行并 regen-diff-audit 逐域核验。③ 全程提交走显式 pathspec（kms roadmap 纪律），共享 index 中并行会话 staged 文件不纳入。
- **D6 dual-agent-approval 载体**：保护区流程按 ai-autonomy-policy.md 执行——两个**独立 fresh-session 子 agent**（approval-1/approval-2，互不共享执行者上下文，且 ≠ 执行者 ≠ 起草者）各自实读裁定权威（registry §10-§14）+ 本计划 + domain-design-guidelines + orm-model-design.md，各自独立给出 approve/reject 与理由；载体 = 本计划 `## Draft Review Record` 之后的 **`## Protected Zone Approval Record` 节**（追加式：dispatch 行 + 各 agent 结论行 + 双批准齐备门线）。任一未通过 → 修改不得实施，退回修订计划后再批。双批准记录是 P2/P3 任何 orm.xml 编辑的前置闸门。
- **D7 批次**：P1 批准流程（产出批准记录工件）/ P2 ORM-02 批量 constraint（机械变换，19 域）/ P3 ORM-01 A 类 + ORM-07 无争议子集（语义标注与字段补缺）/ P4 重生成 + 验证 + DDL 评估落档。P2/P3 修复分域提交，P4 汇总。

## Infrastructure And Config Prereqs

- nop-ib 服务健康：`curl -s http://127.0.0.1:8188/v1/health`。
- kms checker 可运行：`node tools/check-orm-model-rules.mjs --repo ../nop-app-erp --json`（exit=1 为豁免簇 FAIL 工具语义，非失败）。
- 受影响模块测试起点为绿的假设以实际重跑为准；起点偏差在 Execution 记录。
- 数据迁移前置：本计划无生产数据迁移（B 类已 Deferred）；测试库为 localDb 每次重建，无迁移需求。

## Phase 1 — dual-agent-approval 保护区批准流程（前置闸门）

Targets: 本计划 `## Protected Zone Approval Record` 节；不改任何 orm.xml。

- [ ] Add 起草批准材料包：本计划 + registry §10-§14 + domain-design-guidelines 公共字段节 + orm-model-design.md DDL 物化节 + checker 现场清单（D6 载体） Skill: none
- [ ] Decision dispatch approval-1（独立 fresh-session 子 agent）实读材料并独立裁定 approve/reject，结论落 Protected Zone Approval Record
- [ ] Decision dispatch approval-2（第二独立子 agent，与 approval-1 无共享上下文）独立复核同一证据，结论落 Protected Zone Approval Record
- [ ] Proof 双批准齐备门：两条 approve 结论在档且 agent 指针完整；任一 reject 则本计划退回修订、P2-P4 全部保持未勾（门未过即停，不做任何 orm.xml 修改）

Exit Criteria:

- [ ] 双独立批准记录落档本计划（agent 指针 + 结论 + 日期），闸门语义明确（未过门不得执行）

## Phase 2 — ORM-02 ×192 全仓 unique-key 补 constraint（D1/D2）

Targets: 19 域 `module-*/model/*.orm.xml` 中 192 个缺 constraint 的 `<unique-key>`（清单以执行时 checker 复跑输出为准）+ master-data `uk_config_org` rename → `UK_MD_CONFIG_KEY_ORG`（name 与 constraint 同步，registry §14 建议形态）。

- [ ] Fix 机械变换：每个 `<unique-key name="UK_X" ...>` 补 `constraint="UK_X"`（值=name 逐字；分域批量 sed/脚本 + 逐域 diff 人工抽验 ≥3 域） Skill: none
- [ ] Proof 抽验 8 处既有带 constraint 先例未被触碰（b2b/hr/inv/log×2/mfg×2/pur 逐字 diff 为空）
- [ ] Proof 分域提交：显式 pathspec，逐域 `git show --stat` 无并行会话文件混入
- [ ] Proof kms checker 复跑：ORM-02 = 0（orm-checker-rerun 首轮中间点，完整归零对照在 P4）

Exit Criteria:

- [ ] ORM-02 192 处全部带 constraint 且形态与先例一致；无 ORM-06/08 误伤
- [ ] Fix ORM-08×1 `uk_config_org` rename：name 与 constraint 同步 `UK_MD_CONFIG_KEY_ORG`（核对引用面） Skill: none
- [ ] Proof checker 重跑 ORM-08=0（预期 -1） Skill: none
- [ ] No owner-doc update required（纯合规标注，无行为设计变更；DDL 语义评估归 P4 落档）

## Phase 3 — ORM-01 A 类 + ORM-07 无争议子集修复（D3/D4）

Targets: ORM-01 A 类 ≈29 列（清单 = checker 输出逐条分型后）；ORM-07 无争议单据头实体（逐实体对照 A/B/C 分类表落定后的清单）。

- [ ] Decision ORM-01 C 类裁定：amountExpression（VARCHAR 表达式列）词干误报裁定为豁免，理由写入 Execution 并转豁免登记
- [ ] Fix ORM-01 A 类逐列补 `domain=` 标注（对照 domain-design-guidelines domain 表选 domain；标注前逐列核对 precision/scale 与 domain 声明一致——不一致项单独记录裁定，禁止盲改） Skill: none
- [ ] Decision ORM-07 无争议清单落定：逐实体对照 `docs/analysis/2026-07-08-0056` A/B/C 分类 + domain-design-guidelines 裁决节，A 档入修、B/C 档与歧义面入待裁定子集（清单与理由落 Execution）
- [ ] Fix ORM-07 无争议子集补缺公共字段（orgId/businessDate/posted/多币种字段中实缺者；字段名/型严格对照 domain-design-guidelines 公共字段表，不动既有列） Skill: none
- [ ] Proof kms checker 复跑：ORM-01 仅剩 B 类 ×3 + C 类豁免面、ORM-07 仅剩待裁定子集（逐条与挂起清单对账）
- [ ] Proof 分域提交：显式 pathspec，无并行会话文件混入
- [ ] Add 种子冲突静态抽验（P3 末尾步骤）：对 P2 后 192+1 个新约束的自然键在 `deploy/sql` 种子与测试 fixture 做重复行扫描（一次性 Node 脚本），输出「预计冲突约束清单」落 Execution——P4 首次执法前量化冲突量级，冲突行逐条修复或预期处置登记，避免与 regen 窗口叠加一次性爆发 Skill: none

Exit Criteria:

- [ ] 无争议子集全部修复；挂起子集逐条在 Execution 列名并给出挂起理由
- [ ] No owner-doc update required（公共字段口径已在 domain-design-guidelines 在案，无新裁决）


## Phase 4 — mvn 重生成 + 验证 + DDL 影响评估落档（D2/D5）

Targets: 全 19 域 dao/meta 生成物（重生成产出）；本计划 Verification/Execution 落档。

- [ ] Proof regen 窗口确认：并行会话 ORM regen 面已收口（提交或书面移交），否则按 D5-② 分域降级执行（决策与证据落 Execution）
- [ ] Add DDL 影响评估落档：constraint 物化后两条 DDL 路径输出变化、存量表 ALTER 需求结论、种子/测试数据唯一性执法风险面（D2 结论实证化）写入 Execution；生产迁移脚本交付转 Deferred
- [ ] Fix 若测试库重建后唯一性执法暴露种子重复行：修种子数据或确认真缺陷（真缺陷立 bug note 评估）
- [ ] Proof `mvn -pl <受影响模块> clean install -DskipTests` 增量重生成成功；regen-diff-audit：`git status` 生成物变化仅限 orm.xml 驱动的预期面，逐域 diff 抽验无手改生成物（GEN-01 不新增）
- [ ] Proof orm-module-tests：受影响 dao/meta/service 模块 `mvn -pl <modules> test` 全绿（清单与数字落 Verification）
- [ ] Proof orm-checker-rerun 终验：ORM-02=0、ORM-08=0、ORM-01 仅剩 Deferred 面、ORM-07 仅剩待裁定子集，对照表写入 Execution（含 ORM-08 -1 行）
- [ ] Proof ib-check：`~/nop-ib/bin/ib-run check --paths <变更 orm.xml> --json`；并行脏面触发回退超时则如实记录（以 orm-module-tests 替代证明，不虚报 exit=0）
- [ ] Add `docs/logs/<year>/<month>-<day>.md` 收口条目（含 record-note 评估） Skill: none

Exit Criteria:

- [ ] checker ORM 簇对照表与本计划范围/挂起面完全一致；模块测试全绿；regen 面审计干净
- [ ] docs/logs 收口条目在档

## Execution

- Executor: <待 coordinator 派发>

## Draft Review Record
- dispatch review #review-20261229-wi5wi6-orm-1-c94a7b21 to review-10
- 2026-12-29 审查结论（review-10）：rejected——3 条 must-fix（ORM-08 引用失实/ORM-07 数字失准 hr×12 合计 50/种子冲突量级缺静态抽验步骤）已录阻塞清单节
- dispatch review #review-20261229-wi5wi6-orm-2-517ce403 to review-10
- dispatch review #review-20261229-wi5wi6-orm-3-e93f6c18 to review-10
- 2026-12-29：iteration 3，共识 pass #review-20261229-wi5wi6-orm-3-e93f6c18
- 2026-12-29 复审结论（review-10）：rejected（第二轮）——B1/B2/B3 修订方向全部核实到位（hr×12 合计 50 对平；ORM-08 纳入 Non-Goals/D1/种子抽验「192+1」口径一致），但纳入不彻底，遗留 3 条 must-fix 见下「阻塞清单（第二轮）」节；status 保持 draft
- 2026-12-29：review #review-20261229-wi5wi6-orm-1-c94a7b21 verdict = rejected（退回修订；结论行避开进度轮次字样，status 保持 draft）。实测核验通过面：ORM-02×192/ORM-01×33/ORM-06/07/08 = 277 基线分布与 kms 现场复跑逐簇一致（含 ORM-02 19 域模块分布逐域对账）；8 处带 constraint 先例（b2b/hr/inv/log×2/mfg×2/pur）grep 实读与 D1「constraint=name 逐字」形态一致；「无 constraint 即零物化」与 orm-model-design.md:1101-1105 原文逐字吻合；`init-database-schema`「表不存在时才创建」语义经 orm-model-design.md:649 实读确认，D2-② 存量表需显式 ALTER 结论成立；A/B/C 三类抽验（ast exchangeRate DECIMAL 缺 domain、ast INTEGER 数量列×3、fin amountExpression VARCHAR+domain 在位）全部属实；D6 双 agent 批准语义与 ai-autonomy-policy.md 保护区表 + `auto + dual-agent-approval` 规则全文（fresh session / 互不共享 / 任一未通过即停 / 批准记录落盘计划文件）相容；4 个 verify 键绑定命令实存（checker 已现场跑通 exit=1 工具语义）；orm.xml 手写源不在并行 regen 脏面（git status 200 脏 / 78 _gen / orm.xml 零命中），D5 不相交论证实证成立。

### 阻塞清单（修订后才可重新送审）

1. **ORM-08 裁定引用失实（must-fix）**：计划称「ORM-06/08 checker-exemption-registry §12/§14 已载待用户裁定」——§12（ORM-06）属实，但 **§14（ORM-08 uk_config_org）登记为「须修 1（trivial：改大写 UK_ 名，随 WI5 批次顺带）」**，kms ledger WI2 重跑表 §14 同载「须修 1 归 WI5 顺带」。两处裁定权威均把 ORM-08 指派给本计划（WI5），计划却以「待裁定」排除且引用失实。修订须二选一：(a) 将 uk_config_org 大写重命名纳入 P2 批次（trivial rename，同 D1 形态）；或 (b) 显式记录与 §14/ledger 的裁定冲突，援引 0700 首跑裁定（「uk_config_org DDL churn 入豁免登记」）作为偏离理由，并将该冲突挂 Deferred But Adjudicated 供用户裁决——不得以失实引用静默排除。
2. **ORM-07 清单数字失准（must-fix）**：Current Baseline ORM-07 模块分布载 hr×15，全列合计 53 ≠ 50；kms 现场复跑实测 hr×12、合计 50。以复跑输出修正分布后再送审（「清单以执行时 checker 复跑为准」可保留，但 baseline 实测数字须与本轮复跑一致）。
3. **种子重复行冲突量级缺静态评估（must-fix）**：D2-① 正确识别「测试由绿转红」为最大行为变更面，但计划未做任何量级评估——192 个约束首次执法，若种子大面积冲突将在 P4 一次性爆发且与 regen 窗口叠加。修订须在 P3 后、P4 前增加一个静态抽验步骤：对本批 constraint 中自然键形态（code,orgId 类 + 含 delVersion 软删类）在种子/测试 fixture 数据源（seed xml/sql、test resources）做脚本化重复行抽验，输出预计冲突约束数落 Execution；纯量级抽验，不提前修数据。

### 阻塞清单（第二轮）

1. **Deferred 节未同步撤销 ORM-08（must-fix）**：「Deferred But Adjudicated」末节仍为「ORM-06「360」/ ORM-08 uk_config_org」watch-only residual，且重复第一轮已纠正的失实引用「§12/§14 已载待用户裁定，不在本计划」——与 Non-Goals/D1 已将 ORM-08 rename 纳入本计划直接矛盾。须把该节拆为仅 ORM-06（保留待用户裁定），删除 ORM-08 条目。
2. **P2 缺 rename 执行项与对账（must-fix）**：P2 Targets 仍写「uk_config_org 除外」且 checklist 无 rename 的 Fix/Proof 项；P4 checker 终验与 P2 Exit 均未落「ORM-08 = 0 / checker 预期 -1」对账。须在 P2 增补：Fix `uk_config_org`→新大写名（同步 name 与 constraint）+ Proof checker ORM-08=0；P4 终验对照表补 ORM-08 行。
3. **rename 命名形态与 D1 自洽（must-fix）**：选定名 `UK_CONFIG_ORG` 缺域短码，与 D1 自述惯例「UK_<域短码>_<实体>_<列语义>」及 registry §14 建议（「UK_MD_CONFIG_KEY_ORG 一类」）不一致；master-data 域既有先例均带 `UK_MD_` 前缀。建议改为 `UK_MD_CONFIG_KEY_ORG` 一类带域短码形态，或在 D1/P2 显式注明该处豁免域短码的理由。
4. （格式项，随修订顺带）B3 种子抽验 checklist 项现落在 P3 Exit Criteria 之后、Phase 4 标题之前，请上移至 P3 checklist 块内，避免执行者漏读。

## Protected Zone Approval Record

（P1 闸门产物，追加式；双批准齐备前不得实施任何 `model/*.orm.xml` 修改）

- Approver B（orm-approver-b）：2026-12-29：approve：数据与运行时影响面独立实测通过（种子唯一性全量静态扫描 192 约束仅 1 个真实冲突候选、rename 引用面干净、存量 ALTER Deferred 可接受、公共字段补缺为加性默认列），approve 附 4 条件——① P3 种子抽验脚本必须做 camelCase→snake_case 列映射否则大面积假阳性，UK_CS_TIMER_SESSION_AGENT_ACTIVE（erp_cs_ticket_timer_session.csv 行1/2 agentId=3+ACTIVE_FLAG 空→按 false 载入即违反）须在 P4 首次执法前修种子或登记预期处置；② deploy/sql 三方言 `_create_*.sql` 为在档 DDL 工件且与 orm 同步维护（先例 UK_INV_STOCK_BALANCE_NATURAL/2026-10-05 barcode 三方言追加），192+1 新约束后 deploy/sql 将整体缺新 unique 约束——P4 DDL 评估落档须含 deploy/sql 漂移结论（同步刷新或显式 Deferred 登记）；③ ORM-07 补缺抽验 ErpPurRequisition/ErpSalQuotation/ErpInvStockMove：orgId/businessDate 均已在位、实际只补 posted 族，须沿用 `posted BOOLEAN defaultValue="false" 非强制` 先例，禁止新增无默认值 mandatory 列（种子 CSV 缺该列会加载失败）；④ 存量表 ALTER Deferred 可接受（deploy/ 交付形态存在、impl-guide 面向实施顾问，但无存量生产部署证据，触发事件=存量库升级须在 P4 落档明示）。

- Approver A（orm-approver-a）：2026-12-29：approve：独立实测复核通过——kms checker 现场复跑 FAIL=277 与基线逐簇一致（ORM-01×33/02×192/06×1/07×50/08×1）；7 处现场抽验属实（constraint=name 先例形态、UK_FIN_VOUCHER_CODE_ORG 等缺 constraint 样本、md:1258 uk_config_org 小写、ast exchangeRate DECIMAL(20,8) 缺 domain、ErpAstInventoryLine INTEGER×3 B 类、fin amountExpression VARCHAR+domain 在位 C 类、ErpInvStockMove 缺 businessDate/posted）；UK 零物化根因、公共字段口径、A/B/C 分类均与权威文档原文吻合；修复均为合规缺陷修复而非设计变更，B 类/待裁定面如实 Deferred。条件：① A 类补 domain 前逐列核对 precision/scale 与本地 domain 声明一致（D3 既定）；② P3 末种子冲突静态抽验须在 P4 重生成前完成并落 Execution；③ 提交全程显式 pathspec，P4 重生成待并行会话 regen 面收口（D5）。

## Verification

（append-only）

## Closure

（append-only）

## Deferred But Adjudicated

### ORM-01 B 类：INTEGER 数量列 SQL 类型变更（ErpAstInventoryLine bookQuantity/actualQuantity/varianceQuantity ×3）

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: INTEGER→DECIMAL 涉 DDL 变更 + 存量数据迁移，与「纯加性标注」不同面；须先裁定库存盘点整型计数是否有意设计。
- Successor Required: `yes`（`Next plan:` 待用户裁定后立迁移计划）

### ORM-07 待裁定子集：非过账实体「单据头」口径（aps 计划面/库存台账/HR 考勤排班/计算中间面 ≈15 处）

- Classification: `watch-only residual`
- Why Not Blocking Closure: `posted` 对无过账接线的实体语义不成立，须用户裁定口径后才能动；强行补字段为 schema 噪声。
- Successor Required: `yes`（`Next plan:` 裁定后立，或并入 checker 豁免登记）

### ORM-01 C 类：amountExpression 词干误报豁免登记

- Classification: `watch-only residual`
- Why Not Blocking Closure: checker 词干过宽 over 面，转 checker-exemption-registry 登记（与 ORM-06/08 同渠道）。
- Successor Required: `yes`（`Next plan:` 豁免登记工作项承载）

### 存量数据库 ALTER 迁移脚本交付

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 本计划交付评估落档（P4）；生产/存量库迁移脚本属交付实施面（guide/impl-guide 语境），触发事件 = 存量库升级。
- Successor Required: `yes`（`Next plan:` 触发后立）

### ORM-06「360」dict option code（待用户裁定）
- hr orm.xml:219 `code="360"` 数字开头；方案 A 改语义码（涉数据/引用迁移）vs 方案 B 显式白名单。权衡见登记 §12；裁定权：用户。ORM-08 已纳入 P2 rename 批次（见 P2），不再挂 Deferred。
