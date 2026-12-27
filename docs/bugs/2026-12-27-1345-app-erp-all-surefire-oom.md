# app-erp-all surefire OOM：平台模型元数据每测试类累积 ~200–270MB，8G 耗尽

> 状态：✅ 已处置（2026-12-27，`app-erp-all` surefire `-Xmx8G` → `-Xmx16G`；JFR + class-histogram 证据见本笔记）
> 诊断工具链：JDK 26 JFR（`-XX:StartFlightRecording`）+ `jcmd GC.class_histogram` 时间线 + surefire 日志解析

## 问题

- `mvn test -pl app-erp-all`（41 测试类 / 80 测试，surefire `forkCount=1 reuseForks=true` 单长驻 JVM）在 `-Xmx8G` 下 OOM：`java.lang.OutOfMemoryError: Java heap space`，发生于跑完 ~35–36/41 测试类后（2026-12-27 复现 2 次：13:12、13:25）。
- 父 POM 缺省 `-Xmx8G`；其他测试类较多的聚合模块可能触碰同一边界。
- 影响：构建/测试基础设施，无生产运行时影响。严重性：🟡 P2（已用堆余量处置；测试类增至 ~60+ 会复发）。

## 复现

```bash
# app-erp-all/pom.xml surefire argLine 置 -Xmx8G（可加 -XX:+HeapDumpOnOutOfMemoryError 生成 hprof）
mvn -ntp test -pl app-erp-all
# → java.lang.OutOfMemoryError: Java heap space（TestErpFinApDocumentPipeline / TestErpAuditProductionPath 附近）
```

JFR 参数模板（JDK 26 语法已验证，`jdk.OldObjectSample`/`jdk.ObjectAllocationSample` 默认关闭需显式开启）：

```text
-XX:StartFlightRecording=filename=<f>.jfr,dumponexit=true,settings=profile,maxsize=4g,jdk.OldObjectSample#enabled=true,jdk.OldObjectSample#period=100ms,jdk.ObjectAllocationSample#enabled=true,jdk.ObjectAllocationSample#period=20ms
```

运行中取样：`jcmd <surefire-fork-pid> GC.class_histogram`（0.4s，含类级实例数/字节数）；`jcmd <pid> JFR.dump` 取中途快照。注意 `jps -l | grep surefire` 在共享机器上可能匹配到其他会话的 fork，需以 `surefirebooter-<时间戳>.jar` 的启动时间核对 pid。

## 诊断（证据链）

### 1. 堆增长曲线：线性累积，非工作集平台期（JFR `jdk.GCHeapSummary`，163s 全程录制，Xmx=8G）

post-GC 占用（`when=After GC` 的 `heapUsed`）：

| t(s) | 7 | 25 | 52 | 75 | 90 | 96–148 |
|---|---|---|---|---|---|---|
| heapUsed | 0.31G | 1.91G | 4.33G | 6.89G | **8.00G** | 7.6–8.0G（钉死顶棚） |

~90MB/s 近线性增长 → 触 8G 顶棚后 GC 无法回收（post-GC 仍 ~8G = 全为存活对象）→ OOM。单调增长排除「一次性大工作集」假说。

### 2. OOM 时刻类直方图（`jcmd GC.class_histogram`，tracked 总量 7.9GiB）

| 类 | 实例数 | 字节 |
|---|---|---|
| java.lang.String | 43.8M | 1002MiB |
| **io.nop.api.core.util.SourceLocation** | **15.9M** | **849MiB** |
| [Ljava.util.HashMap$Node; | 9.1M | 728MiB |
| java.util.LinkedHashMap$Entry | 19.0M | 724MiB |
| java.util.HashMap$Node | 16.6M | 507MiB |
| java.util.LinkedHashMap | 6.6M | 401MiB |
| **io.nop.commons.util.objects.ValueWithLocation** | **12.6M** | **287MiB** |
| io.nop.graphql.core.ast.GraphQLFieldDefinition | 2.1M | 243MiB |
| io.nop.core.reflect.impl.FunctionModel | 2.0M | 199MiB |
| io.nop.graphql.core.ast.GraphQLNamedType | 4.1M | 187MiB |
| io.nop.core.lang.xml.XNode | 2.6M | 141MiB |

主体为平台模型元数据（SourceLocation / GraphQL AST / 反射模型 / XML 树）及其 String/HashMap 载体。`java.lang.Class` 仅 24,133、`java.lang.Module` 70 → 单 classloader 体系，排除 classloader 重复加载。末 70s 窗口 FunctionModel（+7MiB）/MethodModelCollection（+4.4MiB）/FunctionArgument（+2.6MiB）仍在增长 → 累积持续至死亡时刻。

### 3. 模型重解析是按设计的，但解析产物未释放（surefire 日志 + nop-entropy 源码）

- run2.log 共 **162,404** 条 `begin-parse-resource`（~8.1 万次真实解析）：`/nop/biz/defaults/service-base.beans.xml` ×736、各域 `app.orm.xml` ×160，时间横跨全程（13:25:04→13:28:21）→ 每个测试类都重解析全量模型。
- 这是 `nop-autotest-junit` `NopJunitExtension` 的设计行为：每类 `beforeAll` → `ResourceComponentManager.instance().clearAllCache()` + `CoreInitialization.initialize()`；`afterAll` → `CoreInitialization.destroy()`。源码注释明确：xlib/xdef 按当时配置做条件编译（feature:on 等），缓存跨类复用会带上前序类的配置产物，故每类必须清缓存重解析。
- `CoreInitialization.destroy()` 已清理：initializers（逆序）/ cleanup tasks / `ReflectionManager.clearCache()+clearInvokers()` / `GlobalCacheRegistry.clearAllCache()` / `ResourceTenantManager.clearAllTenants()`——**但每类 ~200–270MB 解析产物图仍存活**。数量级吻合：15.9M SourceLocation ≈ 8.1 万解析 × ~200 元素/类 × 41 类。

### 4. 已排除假说

| 假说 | 判定 | 依据 |
|---|---|---|
| classloader 重复加载 | ✗ | Class 24K / Module 70，单 loader 体系 |
| H2 种子数据为主体 | ✗ | MVStore 结构在 old-gen 采样中占比小；主体是模型元数据 |
| JaCoCo 插桩 | ✗ | 8G OOM 与 16G 绿跑均带 jacoco argLine；插桩量 bounded by 类数 |
| Metaspace 不足 | ✗ | `-XX:MaxMetaspaceSize=2g` 未触发；OOM 类型为 Java heap space |
| 工作集平台期（只需更大堆） | ✗ | post-GC 占用线性增长至顶棚，无平台期 |
| 并行 fork × 共享 H2 竞态 | ✗（本 OOM） | OOM 在 forkCount=1 串行下复现；并行竞态是另一已知约束（pom 注释） |

## 根因

**平台级（nop-entropy）teardown 缺口**：reuseForks 长驻 JVM 中，每个测试类重新初始化平台并重解析全量 ORM/XBiz/GraphQL/XDef 模型；`CoreInitialization.destroy()` 后每类 ~200–270MB 的解析产物图未被完全释放（存在存活过 destroy 的全量持有者——候选：长驻线程如 `nop-global-timer` 上的 ThreadLocal、GraphQL 全局类型/schema 注册表、未纳入 GlobalCacheRegistry 的静态字段、按 initialize 注册而 destroy 未注销的注册表），41 类线性累积：峰值堆 ≈ 基线 + 类数 × ~200–270MB ≈ **9–11G**。`-Xmx8G` 在 ~36 类处耗尽。

精确存活持有者需对 OOM 生成的 13.6GB HPROF 做 MAT 支配树分析定位——属 nop-entropy 平台侧工作，不在本仓范围。

## 处置

- `app-erp-all/pom.xml` surefire argLine `-Xmx8G` → `-Xmx16G`（注释指向本笔记）。实测需求 ~9–11G，16G 留 ~5G 余量（≈ 再容纳 ~20 个测试类）；本机 128G、单 fork 无并发压力。
- 应用侧缓解方案评估（均不可行/不划算）：
  - `forkCount=2` 并行 fork：共享文件型 H2（`app-erp-all/db/erp.mv.db`）文件锁不允许双 JVM 并发打开；且违反模块级串行化约束（pom 注释「集成测试路线图已知约束 1」）。
  - `reuseForks=false`（每类新 JVM）：累积归零但每类付出 ~25–30s JVM 启动 + 模型装配，套件 ~3min → ~20min+，日常开发流程不可接受。
  - 缩减每类模型足迹：无已知配置开关；ORM/GraphQL 模型为测试套件必需。
- 平台侧建议（nop-entropy，供上游跟踪）：
  1. 按上文 JFR 模板 + `-XX:+HeapDumpOnOutOfMemoryError` 复现取 HPROF；
  2. MAT dominator tree /「merge shortest paths to GC roots」分析 15.9M `SourceLocation` 实例的存活持有链；
  3. JFR `jdk.OldObjectSample#stackTrace`（录制内已含）直接给出存活对象分配栈；
  4. 修复方向：补全 destroy() 清理覆盖面，或将 per-test-context 产物改为上下文作用域持有（不挂全局）。

## 验证

- 8G 复现 ×2：13:12 run（~36/41 类处 `Java heap space`，生成 13.6GB hprof + 24MB 完整 JFR）；13:25 run2（68 tests / 1 error，同型 OOM）。
- 16G 全量绿：41 类 / 80 tests / 0 failures（当日 `/tmp/erp-all-final.log` ~2min10s）；最终 pom 状态复验 `mvn -ntp test -pl app-erp-all` → **BUILD SUCCESS**，80 tests / 0 failures / 0 errors / 1 intentional skip，无 OOM（`/tmp/erp-oom-diag/run-final-16g.log`，FINAL_EXIT=0）。

## 证据文件索引（/tmp，重启即失；重制配方见「复现」节）

- `/tmp/erp-oom-diag/erp-oom.jfr`（24MB，163s 全程录制）、`insurance-1.jfr`（20MB 中途快照）
- `/tmp/erp-oom-diag/hist/h2-*.txt`（OOM 期 class histogram ×5 + heap_info）
- `/tmp/erp-oom-diag/run.log` / `run2.log`（8G OOM 复现日志，含 162K 解析事件）
- `/tmp/erp-oom-diag/analysis-full.txt`（JFR 四段分析输出）、`analyze_jfr.py`（分析脚本，JDK 26 JSON 结构：`recording.events` + ISO 时间串）
- `/tmp/erp-oom-diag/heapdump.hprof`（13.6GB OOM 堆 dump，MAT 分析用）

## 持有者确认实验（2026-12-27 14:30，grace=0 关闭档）

用户追问「具体没有清除干净的到底是什么」「直接在 CoreInitialization.destroy 中清除队列能否确认」。

**持有者 = `ResourceRetirementQueue.global().pending`（静态无界退役队列）强引用的退役旧代对象图**。
该队列 2026-10-26 由 nop-entropy commit `75b7942e73`（plan 2504 Phase 2 提交 1/3）引入，为三处代际替换点
（RoundRobinSupplier resize / DefaultVirtualFileSystem zip 代际 / ResourceCacheEntry reload+clear）提供
「发布新代 + 旧代退役登记 + 宽限延迟关闭」的在飞读者安全语义（grace 默认 5s）。设计假设为
「退役频率 = 替换频率 = 低频运维动作 → 队列有界」；测试套件每类重初始化（×41）+ 每资源 reload 打破该假设，
且 **排空从未执行**（OOM 直方图中 55,184 个 `Retirement` 实例跨 70s 两次快照完全持平——5s 宽限的对象存活 70s+，
说明 `drainDue` 未运行或 deadline 永不到期），`CoreInitialization.destroy()` 从不调用队列自身的 `close()`
（生产代码零调用方）→ 旧代对象图无界累积。

**确认实验**（零平台改动，用平台自带「确定性测试缝」）：`nop.commons.concurrent.retirement.grace-period=PT0S`
（关闭档：retire 同步立即关闭，队列全程为空；`SimpleConfigProvider` 直读 `System.getProperty`，
`ConvertHelper.stringToDuration` 走 `Duration.parse` → ISO-8601 `PT0S`），经 surefire `systemPropertyVariables`
注入 + `-Xmx8G` 重跑全量：

- **无 OOM**：80 tests 全部执行（对照：8G 基线 ~36/41 类处 `Java heap space` ×2）；
- **堆占用 220–502MB**（15 次直方图全程），对照 OOM 时刻 7.9GiB → 队列持有 **~7.5GB 旧代对象图**（XNode/SourceLocation/GraphQL AST 等），为唯一主导持有者；
- **`Retirement` 实例 = 0**（15 次直方图，对照 OOM run 的 55,184）→ 关闭档参数生效、队列全程为空；
- 1 个 Error：`TestErpC09QaNcrCapaScrap.testQaNcrCapaScrapClosedLoop` `check-output-fail`（输出内容不匹配，
  非堆问题）。该测试在 16G + 正常 grace 下通过；关闭档 = 「修复前语义」（plan 2504 注释原文），同步关闭
  重新引入在飞读者竞态，此 Error 大概率为其副作用 → **grace=0 仅作诊断缝，不可作为交付配置**。

**修复落地（2026-12-27 15:00，已验证）**：
1. ✅ 平台侧正解已实施：`CoreInitialization.destroy()` finally 末位（`clearAllTenants()` 之后——clearAllCache/
   clearAllTenants 自身亦产生退役，末位排空保证返回时队列必空）增加 `ResourceRetirementQueue.global().drainAllNow()`。
   选 `drainAllNow` 而非 `close()`：排空但队列保持可用，后续类不受影响（队列级无 closed 态）；
   `Retirement.close()` 自带 try/catch，排空点异常安全。nop-core 单模块重编译安装（12s）+ 平台定向测试 9/9 绿。
   **验证（8G、无 grace=0）：80 tests 全绿（0F/0E/1 skip）、无 OOM、峰值堆 ~0.6G**（OOM 时 7.9GiB）；
   Retirement 计数按类有界（~489↔0 锯齿，类边界归零，对照 OOM run 的 55,184 持平卡死）。
   **E2E 全量 295/295 passed**（fast-jar 重打包 + 服务器重启 + 全新 H2，`run-flux-test.sh` exit 0）。
   grace=0 run 的那 1 个 Error 在正常 grace 下消失 → 反证其为关闭档「修复前语义」竞态副作用。
2. ⏳ 平台侧根因跟进（不阻塞）：排空为何在类执行期未执行——首要假设 **TestClock 时间锚**：deadline 以
   autotest TestClock 计算、`afterAll` 重置回 defaultClock、TestClock 重负载下超前系统钟 → deadline 在系统
   时间轴上遥不可及 → `drainDue` 判「未到期」→ 条目冻结；需 live probe（pendingCount/drainScheduled/timer
   状态）确认。destroy 排空不依赖此根因（类边界强制关闭，与 deadline 语义无关）。
3. ✅ 应用侧：16G 缓解撤销，`app-erp-all/pom.xml` 恢复父 POM `-Xmx8G` 基线（注释更新为终态）。
