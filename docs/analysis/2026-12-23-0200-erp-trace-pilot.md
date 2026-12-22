# 2026-12-23-0200 ERP Trace 试点分析（WI20）

> Plan: `docs/plans/knowledge-evidence-traceability/2026-12-22-1350-1-wi20-trace-pilot.md`
> Scope: E2E 后端（app-erp-all, quarkus profile=test, port 8011）OTel trace 试点；不接 WI10 RUN 契约（Decision 2）。

## 1. OTel 启用（落地变更）

- `app-erp-all/pom.xml`：新增 `io.quarkus:quarkus-opentelemetry`（版本由 nop-entropy parent `quarkus.platform.version=4.0.0.Beta1` 管理；本地 m2 已有 4.0.0.Beta1 jar）。同一 pom 中 pre-existing 未提交的 `nop-actuator` 依赖未动。
- `app-erp-all/src/main/resources/application.yaml`：`quarkus.otel.enabled=true`、`service.name=erp-e2e`、`traces.sampler=always_on`。
- **偏离 Decision 1（配置即可启用）**：Quarkus 4 已移除内置 logging span exporter（`otel.traces.exporter=logging` 报 `opentelemetry-exporter-logging not found on classpath`，且该 artifact 不在本地 m2，离线不可解）。因此新增最小 CDI exporter `app-erp-all/src/main/java/app/erp/all/LoggingSpanExporter.java`（`@ApplicationScoped @Named("logging") implements SpanExporter`，逐 span 一行 INFO 日志），走 Quarkus 默认 `cdi` exporter 通道，实现"trace 输出到 stdout 日志"的等价落地。仍不改 nop-entropy 源码。
- 构建：`mvn -pl app-erp-all clean package -DskipTests -Dmaven.test.skip=true -Dquarkus.package.type=fast-jar -Dquarkus.datasource.db-kind=h2 -Dquarkus.platform.version=4.0.1` exit 0（`-Dmaven.test.skip=true` 为偏离项：测试编译因 `app-erp-common-test` 注解在离线 m2 下不可解析而失败，属 pre-existing 离线环境问题，与 OTel 无关；nop-ib model refresh exit 0 但 156 模块 dependency facts unresolved，同因离线 contention）。
- 启动：`bash scripts/start-e2e-server.sh start` → `started: app-erp-all pid=56592 framework=quarkus`，服务在跑（log: `_tmp/nop-ib/dev/app-erp-all/app.log`）。
- 请求验证：`curl http://127.0.0.1:8011/q/health` → HTTP 200 `{"status":"UP",...}`；后端日志出现 `OTEL-TRACE` 行（累计 2300+ 条）。

## 2. Trace 样本（节选，2026-12-23 01:53）

```text
INFO  [app.erp.all.LoggingSpanExporter] (BatchSpanProcessor_WorkerThread-1) OTEL-TRACE traceId=341d7c866646f505e1af2348a448ab25 spanId=0b55034f70eb9c90 parentSpanId=0000000000000000 name=GET / kind=SERVER durationMs=43
INFO  [app.erp.all.LoggingSpanExporter] (BatchSpanProcessor_WorkerThread-1) OTEL-TRACE traceId=162160da2b6d36ab0163b1760f24fdfb spanId=4d364e5ac2ffdf73 parentSpanId=0000000000000000 name=GET kind=SERVER durationMs=33
INFO  [app.erp.all.LoggingSpanExporter] (BatchSpanProcessor_WorkerThread-1) OTEL-TRACE traceId=162160da2b6d36ab0163b1760f24fdfb spanId=689db66183e6f287 parentSpanId=0000000000000000 name=trace-context kind=INTERNAL durationMs=33
INFO  [app.erp.all.LoggingSpanExporter] (BatchSpanProcessor_WorkerThread-1) OTEL-TRACE traceId=c58214df219f06716a6f912a1b2b4933 spanId=00b09da8d23f02ef parentSpanId=0000000000000000 name=jdbc.executeQuery kind=INTERNAL durationMs=20
INFO  [app.erp.all.LoggingSpanExporter] (BatchSpanProcessor_WorkerThread-1) OTEL-TRACE traceId=1eeb4c1b535ea269e6c947d25b2338f6 spanId=fce412924a9adaa4 parentSpanId=0000000000000000 name=jdbc.executeUpdate kind=INTERNAL durationMs=36
INFO  [app.erp.all.LoggingSpanExporter] (BatchSpanProcessor_WorkerThread-1) OTEL-TRACE traceId=fa9af363a3bd7909e3349555c346d4e5 spanId=c18888188bc7ca3d parentSpanId=0000000000000000 name=trace-context kind=INTERNAL durationMs=11
INFO  [app.erp.all.LoggingSpanExporter] (BatchSpanProcessor_WorkerThread-1) OTEL-TRACE traceId=00eb573245bc67356a1c4450e134db2c spanId=06b329ab3e900636 parentSpanId=0000000000000000 name=trace-context kind=INTERNAL durationMs=2
```

Span 名称分布（试点窗口）：`jdbc.executeUpdate` 1545 · `jdbc.executeQuery` 451 · `jdbc.runWithConnection` 384 · `trace-context` 5 · `GET`（SERVER）1 · `nop-trace-facade-probe` 1。

## 3. Join mismatch 分析（对照静态模型图，107 个 `.fsm.xml`）

静态模型图（107 fsm.xml + feature-coverage 投影）是**按业务步骤/状态转移组织的静态调用图**，预期 trace 能提供 HTTP→biz→SQL 的动态调用链作为旁证。试点观察到的 join mismatch：

1. **span 树断裂（全量 parentSpanId=0）**：样本窗口内所有 span 的 `parentSpanId=0000000000000000`，包括 `trace-context` 与 `jdbc.*`。即 JDBC span 没有挂在 HTTP SERVER span 之下——Quarkus/Vertx 层到 Nop DAO 层的 context 未传播（Nop 侧用自己的事务/执行上下文，未接 OTel Context）。HTTP→biz→SQL 链**只能靠时间窗口近似 join，不能靠 trace 树直接 join**。
2. **traceId 与 Nop 内部 trace id 不互通**：Nop 平台自身有 `trace-context`/`nop-trace-facade-probe` span（io.nop.log trace facade），与 OTel SERVER span 的 traceId 不同、无父子关系。静态模型图的"步骤"若要 join OTel traceId，当前两条 trace 体系是平行世界。
3. **SERVER span 覆盖率极低**：`/q/health` 请求只产生 `trace-context` INTERNAL span，无 `SERVER` span——`quarkus.otel.traces.suppress-non-application-uris` 默认 true 压掉了 `/q/*`。业务 API（`/r/*`、`/gql`）在试点窗口内无人工流量，未采样到 SERVER span；E2E spec 流量下的覆盖率待后续试点验证。
4. **粒度错配**：静态模型图以"业务步骤/状态转移"为节点；OTel span 是技术层（jdbc/connection/http）。两者之间没有 `featureId/testCaseId` 维度的 span attribute，直接 join 键不存在。

结论：WI20 的"HTTP→biz 调用链提取"在当前 instrumentation 下**不可直接兑现**；需先打通 Nop DAO/biz 层的 OTel Context 传播并注入业务 attribute（featureId、bizKey），才能让 trace 与静态模型图形成稳定 join。

## 4. 已声明盲区（OTel 不覆盖）

- **BizModel 方法级 span**：无 instrumentation，`@BizQuery/@BizMutation` 调用不出 span。
- **XLang 脚本层**（xpl/xbiz 执行、批处理 job/batch chunk、工作流）：不产 span。
- **业务语义**：审批、过账、结账等状态转移在 trace 中不可见；trace 只有 jdbc 耗时等技术信号。
- **前端/E2E runner→后端的跨进程传播**：本试点只验证服务端；traceId 不回写 RUN/TC 证据（Decision 2）。
- **`/q/*` 与静态资源**：默认 suppressed，无 SERVER span。
- **时间近似 join 的误差**：BatchSpanProcessor 异步批量导出（5s 间隔），span 导出时间 ≠ 发生时间，窗口 join 有秒级误差。

## 5. 后续建议（非本计划范围）

1. 在 nop-entropy 侧给 ORM 事务入口加 OTel span（context 传播打通后 parent 链自然恢复）。
2. 给 BizModel dispatch 加 `erp.biz` span，attribute 带 bizObjName/bizMethod，与 feature-registry join。
3. 试点扩到真实 E2E spec 流量，采样业务 API SERVER span。

---
*产出时间：2026-12-23 02:00（Asia/Shanghai）。executor: wi20-executor。*
