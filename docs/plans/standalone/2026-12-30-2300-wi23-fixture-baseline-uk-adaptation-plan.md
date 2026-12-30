---
status: active
mission: standalone
work-item: local:wi23-fixture-baseline-uk-adaptation
verify: [consumer-b, app-erp-all-tests, ib-check]
---

# 2026-12-30-2300-wi23-fixture-baseline-uk-adaptation-plan fixture-bundle baseline 导入与唯一键执法兼容（WI22 升级项）

> Source: kms roadmap `docs/roadmaps/erp-compliance-and-spec-reasoning-roadmap.md` WI23（WI22 闭审 D3 升级承载行）；WI22 计划 P2/Closure 与 `TEST-io.nop.app.all.it.TestErpFixtureBundleConsumerB.xml:110-111`
> Related: erp `docs/plans/standalone/2026-12-30-2045-wi22-integration-enforcement-adaptation-plan.md`；M2.3 基线设计 commit `7a265eed6`（Decision K：payload 直插 + 前置态 fresh seeded + 基线耗时 ≈25ms/115 行）

## Current Baseline（实测 2026-12-30）

- `TestErpFixtureBundleConsumerB.testSharedBundleImportConsumerB:32` 调 `FixtureBundleDemoSupport.timedBaselineImport()`（:160-167）→ `new FixtureBundleImporterHolder().importer.importBundle(BASELINE_DIR, orm())` 向**当前已 seed 的集成库**导入 baseline bundle。
- `FixtureBundleDemoSupport.ensureBaselineExported()`（:114-153）导出的 `BASELINE_DIR`（`target/fixture-bundle-baseline/entry`）的 `snapshots/snap/` payload 含全量 seed 主数据（`erp_md_currency.csv` `1,CNY`/`2,USD`、`erp_md_partner.csv` `CUST-001/002`、`erp_md_material.csv` `MAT-001/002` …，25 实体 115 行）。
- `FixtureBundleImporter.importPayloadEntry:306` 对 payload 行做 PK-stripped 无条件 INSERT → 撞 `UK_MD_CURRENCY_CODE ('CNY')`（`TEST-...ConsumerB.xml:110-111`，`JdbcException duplicate-key`）。系 M2.3 Decision K「payload 直插路径 + fresh seeded 前置态」与 WI5/WI6 192+1 唯一约束首次执法系统性不兼容，**非逻辑删除残留、非 init-data 同码**（WI22 已实证）。
- WI22 已修 ConsumerA（逻辑删除残留物理删除转绿）+ 7E posted 快照 + C12 docStatus_label 批准更新；`mvn test -pl app-erp-all` 当前 80t/0F/1E(仅 ConsumerB)/1skip。
- WI21 工作区回退事故已恢复（HEAD 完好，assets 370t/0F0E）。工作区有并行脏面，提交显式 pathspec。

## Goals

- ConsumerB 1E 归零：`mvn test -pl app-erp-all` 80t/0F0E（skipped=1 如实登记）；`ib-run check` exit=0（60min 预算，WI19/WI22 收口）。
- 保留 M2.3 基线语义：仍以**同一 baseline bundle（25 实体 115 行）**测导入耗时，`assertTrue(elapsedNanos > 0)` 与 `getBaselineRows() > 0` 断言不弱化；不得静默 skip/禁用 ConsumerB。
- 不改 `FixtureBundleImporter` 全局语义（payload pass 对账策略属平台面，另议），不改 A/B 的 demo 断言（baseImported=1/baseSkipped=0/payloadImported=1/masked 列）。

## Non-Goals

- 不动 `model/*.orm.xml`、_gen、deploy/sql、并行脏面；不改平台 `FixtureBundleImporter`。
- 不改 demo bundle（`target/fixture-bundle-demo/entry`）与 `TestErpFixtureBundleConsumerA` 任何断言。
- 不改 `app-erp-all/pom.xml` 串行化配置。

## Task Route

- 手法权威：WI22 计划 P2/D3 归因与升级建议；M2.3 Decision K 基线口径 owner doc 单点 `docs/architecture/seed-data.md:32`（`docs/design/testing-strategy*` 不存在，实为 `docs/architecture/testing-strategy.md:104` 无该基线登记）。
- 验证命令：`mvn test -pl app-erp-all`、`~/nop-ib/bin/ib-run check`（~26.5min）。
- Skill: none。

## Decisions

- **D1 基线测量隔离（独立同构空库 + 独立 IOrmTemplate，review-wi23 M1/M2 修订）**：
  1. **真实构造链（不得改全局数据源）**：`JdbcFactory.newSimpleDataSource(DataSourceConfig)`（`nop-dao .../jdbc/impl/JdbcFactory.java:26-50`，`SimpleDataSource` AutoCloseable 且跟踪 openConnections，`.../datasource/SimpleDataSource.java:24-71`）→ `JdbcFactory.newJdbcTemplateFor(DataSource)` → `OrmSessionFactoryBean`（`OrmConfigs`... `OrmSessionFactoryBean.java:79-141`、`SessionFactoryConfig.java:209/244` 公开 setJdbcTemplate/setBeanProvider）→ `new OrmTemplateImpl(sessionFactory)`（`OrmTemplateImpl.java:59-61`）。`FixtureBundleImporter.importBundle(File, IOrmTemplate)` 的 payload `session.newEntity`/`save` 走传入 template 的 sessionFactory→独立 JdbcTemplate→独立 H2 库。**禁止**沿用 `TestErpSeedDataIntegrity.java:157-162` 的 `System.setProperty("nop.datasource.jdbc-url")` 或 `NopTestConfigProcessor` 的 `setTestConfig`——两者都是全局配置覆盖，会污染 `ErpIntegrationTestCase.java:62-80` 共享文件 H2 与 A/B 前置态。
  2. **同构且 UK 执法生效（M2）**：在隔离库上以独立 `IJdbcTemplate` + 独立 `IOrmSessionFactory` 调用 `DataBaseSchemaInitializer.init()` 建全量表结构 + 唯一索引（仅 schema，不跑 `DataInitInitializer`），保证空库但同构，`UK_MD_CURRENCY_CODE INDEX_F ON ERP_MD_CURRENCY(CODE)` 等执法条件与主库一致，再导入 115 行 payload（验证非关约束的假通过）。
  3. **计时与清理**：`System.gc()` 括弧仍包住 `importBundle(BASELINE_DIR, isolatedTemplate)`，保持 `M23BASELINE elapsedMs=... rows=...` 输出与 ConsumerB 断言；teardown 关闭 `SimpleDataSource`/sessionFactory 并删临时文件（mem 库天然无文件残留，file 库按 `_tmp/` 随机路径删除）。
  4. **已知耦合如实登记**：`FixtureBundleImporter.java:141-143` 仍从 `BeanContainer` 取全局 `nopJdbcTemplate` 的 `txn` 包住两 pass（主库事务边界），独立库 115 行写入不共享导入器事务原子性；`importBundle:117` 的 `orm.getSessionFactory().getOrmModel()` 要求独立 sessionFactory 正常加载 ORM 模型（`DefaultOrmModelProvider`）。
- **D2 为什么不是改导入器**：`FixtureBundleImporter.importPayloadEntry` 的 PK-stripped 无条件 INSERT 是 M2.3 刻意登记的「payload 直插路径」（Decision K）且为平台公共语义；把它改成 base 对账会改变全平台导入契约，超本计划边界。基线耗时基准本身要测的是「空库导入全量主数据」的成本，独立空库反而**更贴合基准语义**（原 fresh seeded 前置态是 UK 执法前为省事借用主库，本来就混入同键冲突风险）。
- **D3 断言与口径核验**：ConsumerB 的 `elapsedNanos > 0`、`getBaselineRows() > 0`（115 行）与 M2.3 owner doc 单点 `docs/architecture/seed-data.md:32` 同步更新前置态说明（记录变更理由：UK 执法使前置态由 fresh seeded 改为独立同构空库，不改变被测 payload 直插路径）。
- **D4 提交与终验**：显式 pathspec（测试辅助类 + 可选 owner doc + 本计划文档），每批后 `mvn test -pl app-erp-all`，终验 `ib-run check` exit=0；提交体带 Verification 行。

## Phases

- [x] **P1 独立空库基线测量**：`timedBaselineImport()` 改用隔离空库/连接 + teardown 清理；保留计时/行数语义与 M23BASELINE 输出。
- [x] **P2 快速回归**：`mvn test -pl app-erp-all` 80t/0F0E（ConsumerA/B 双绿）。
- [x] **P3 全量终验与提交**：`ib-run check` exit=0（60min 预算）+ 显式 pathspec 提交 + 计划簿记（P4 roadmap tick/日志由 coordinator 汇总）。

## Execution

- **Actor**：`exec-wi23`（独立执行人，冷启动；2026-12-30 23:13~23:51 +08:00）。
- **P1 写集**（3 文件）：
  1. `app-erp-all/src/test/java/io/nop/app/all/it/FixtureBundleDemoSupport.java`：`timedBaselineImport()` 改为独立同构空 H2 库 + 独立 `IOrmTemplate` 导入同一 `BASELINE_DIR`；构造链严格遵循 D1.1：`DataSourceConfig` → `JdbcFactory.newSimpleDataSource` → `JdbcFactory.newJdbcTemplateFor` → `OrmSessionFactoryBean`(`setJdbcTemplate`/`setBeanProvider`/`setRegisterGlobalCache(false)`/`init()`) → `new OrmTemplateImpl(sessionFactory)`；`DataBaseSchemaInitializer.init()` 独立建全量表 + 唯一索引（含 `UK_MD_CURRENCY_CODE` 实证见 `../_tmp/wi23-consumerB-only.log:71583,71602,176596,176615`），不跑 `DataInitInitializer`。零 `System.setProperty("nop.datasource.jdbc-url")`、零 `setTestConfig` 全局覆盖。
  2. **D1.4 事务注册表耦合守卫（实测发现并登记）**：`FixtureBundleImporter.importBundle:141-143` 在主库开全局 `default` txn；初版隔离库写入被 `TransactionRegistry.instance().get("default")` 劫持至 Agroal 主库连接（实测 `../_tmp/wi23-p2-mvn-test.log:5234564` 出现 `io.agroal.pool.wrapper.PreparedStatementWrapper`，`UK_MD_CURRENCY_CODE` 冲突）。在不改平台导入器的边界内，于隔离 `IJdbcTemplate` 的 `DefaultTransactionManager` 注册专用 querySpace/txnGroup（`addTransactionFactory(isolatedQuerySpace, txnManager.getTransactionFactory("default"))`）并以 `QuerySpaceEnv.runWithQuerySpace(isolatedQuerySpace, ...)` 线程局部包裹 schema init + import；全局事务注册表与全局配置零触碰，`System.gc()` 括弧、`importBundle(BASELINE_DIR, isolatedTemplate)` 计时与 `M23BASELINE elapsedMs=... rows=...` 输出、ConsumerB 断言（115 行）不弱化。
  3. `docs/architecture/seed-data.md:32`（D3 单点）：追加 WI23 前置态说明（fresh seeded → 独立同构空库，payload 直插路径不变）。
- **独立库 teardown 与清理清单**：
  - `factoryBean.destroy()`（关 `IOrmSessionFactory` + `DefaultOrmModelProvider`，注销 GlobalCacheRegistry 条目）、`SHUTDOWN` SQL 丢弃 `jdbc:h2:mem:wi23_baseline_<uuid>;DB_CLOSE_DELAY=-1` 内存库、`IoHelper.safeCloseObject(SimpleDataSource)` 关闭全部 openConnections。
  - 临时文件清单：**空**（采用 mem 库，无 `_tmp/` 文件产生；`../_tmp/` 下仅有执行人验证日志 `wi23-consumerB-only.log`、`wi23-p2-mvn-test*.log`、`wi23-p3-ib-run-check.log`）；`app-erp-all/db/erp.mv.db` 为 `ErpIntegrationTestCase` 共享文件 H2、`db/erp-integrity.*` 为 `TestErpSeedDataIntegrity` 产物，均非 WI23 新增残留。
  - 消费者断言：`TestErpFixtureBundleConsumerB.java:33-34` 未改（`elapsedNanos > 0`、`getBaselineRows() > 0`），`M23BASELINE` 可复现：ConsumerB 单跑 `elapsedMs=35 rows=115`；P2 三次全量分别 `20/115`、`20/115`、`18/115`；ib-run check 4247t 全绿。
- **P2 实测轨迹**：
  - 初跑 `mvn test -pl app-erp-all`：exit=1，80t/0F/4E/1skip（C05/C16/ConsumerA NoClassDefFound + ConsumerB UK 冲突 → 定位为上述全局 txn 注册表劫持，修复后复跑）。
  - 修复后第 1 次：exit=1，80t/0F/2E/1skip（`TestErpC20aDrpNetRequirementRelease.<init>` 类文件未找到 + `TestErpFixtureBundleDirtyImport` `nop.datasource.driver-class-name` 空配置，并行类启动竞争，与 WI23 改动无关）。
  - 第 2 次（AC1 连续复跑）：exit=1，80t/0F/2E/1skip，**唯一 2E 均为已知 C09/C10 毫秒尾零截断/1ms 边界 flake**：C09 `20_action_complete_response.json5` `ErpQaAction@updateTime_2` 变量空；C10 `8_visit_complete_response.json5` `data.endTime=...55.635` vs `ErpMntEquipment@updateTime_1=...55.636`；独立归因登记为已知 flake，不计 WI23 失败。
  - 第 3 次（连续复跑确认）：**exit=0，80t/0F/0E/1skip**，`M23BASELINE elapsedMs=18 rows=115`；日志 `/Volumes/data2/app/nop-app-erp/_tmp/wi23-p2-mvn-test-run3.log`。
- **P3 实测**：`~/nop-ib/bin/ib-run check`（cwd=erp）**exit=0**，surefire `run=4247, failed=0, errors=0, skipped=1`，约 1040s（17.3min，60min 预算未超时）；日志 `/Volumes/data2/app/nop-app-erp/_tmp/nop-ib/check-20261230-233321.log` 与 `/Volumes/data2/app/nop-app-erp/_tmp/wi23-p3-ib-run-check.log`。
- **偏离说明**：D1.4 登记的导入器全局 `txn` 耦合在实测中通过 `TransactionRegistry` 传导至独立库写入，故在 D1 构造链内增加隔离 querySpace + 线程局部 `QuerySpaceEnv.runWithQuerySpace` 守卫（不改平台导入器/全局配置，不改 D1 构造链主干）；此为实现 D1「独立库写入真实落独立库、UK 执法非假通过」的必要 bounded 补强，如实登记。

## Acceptance Criteria

1. `mvn test -pl app-erp-all` 80t/0F0E（skipped=1 如实登记，ConsumerB 1E 归零，无 skip/禁用）；若唯一 E 为 C09/C10 毫秒尾零截断 check-output-fail（如 `...689` vs `...69`，WI22 闭审已登记之已知 flake），须连续复跑 1 次确认并把该 E 独立归因登记为已知 flake，不得计为 WI23 失败，也不得在未复跑时宣称 exit=0。
2. `~/nop-ib/bin/ib-run check` exit=0（errors=0/failed=0，60min 预算不被超时截断；C09/C10 flake 同 AC1 口径处理）。
3. ConsumerB 断言 `elapsedNanos > 0` 与 `getBaselineRows() > 0` 保持；M23BASELINE 输出可复现；独立空库 teardown 无连接/文件残留（Execution 落目录清单）。
4. 提交显式 pathspec，写集不含导入器、orm.xml/_gen/deploy/sql/并行脏面。

## Verification

- P1 编译与单测（迭代）：`mvn test -pl app-erp-all -Dtest=TestErpFixtureBundleConsumerB` → exit=0，1t/0F/0E，`M23BASELINE elapsedMs=35 rows=115`；日志 `/Volumes/data2/app/nop-app-erp/_tmp/wi23-consumerB-only.log`。
- P2 终验：`mvn test -pl app-erp-all` → **exit=0，80t/0F/0E/1skip**，`M23BASELINE elapsedMs=18 rows=115`；日志 `/Volumes/data2/app/nop-app-erp/_tmp/wi23-p2-mvn-test-run3.log`；中间 flake 轨迹见 `/Volumes/data2/app/nop-app-erp/_tmp/wi23-p2-mvn-test.log`、`...-run2.log`。
- P3 终验：`~/nop-ib/bin/ib-run check`（cwd=erp，60min 预算）→ **exit=0**，`{"ok":true,"module":"maven-full","kind":"surefire","run":4247,"failed":0,"errors":0,"skipped":1}`；日志 `/Volumes/data2/app/nop-app-erp/_tmp/nop-ib/check-20261230-233321.log`、`/Volumes/data2/app/nop-app-erp/_tmp/wi23-p3-ib-run-check.log`。
- AC1/AC2 flake 口径：P2 第 2 次唯一 2E 为 C09/C10 已知毫秒尾零截断 flake，连续复跑第 3 次 0F0E；P3 无 flake，直接 exit=0。

## Closure

（独立闭审人填写：accepted/rejected + findings + ownership=whole-files）
