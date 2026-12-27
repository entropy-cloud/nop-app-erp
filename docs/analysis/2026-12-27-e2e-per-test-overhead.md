# E2E 每测试固定开销分析与优化建议

- 日期：2026-12-27
- 范围：flux-test E2E（295 specs）每 spec 固定开销的根因、实证与优化路径
- 前置：OOM 修复后 E2E 基线 295/295 全绿（8 workers 墙钟 13 分 48 秒）；本文回答「如何降低每测试的固定消耗」

## 结论速览

- **根因**：flux-test runner 在每个 spec 执行前调用 `installFt({ waitForKernelMs: 15_000 })`，in-page driver 轮询 `window.__NOP_DEBUGGER_API__`（nop 调试器内核全局）**最多 15 秒**；ERP 应用虽已携带内核 JAR（`nop-flux-debugger`），但内核安装被运行时开关 `window.__FLUX_DEVTOOLS__` 门控，E2E 流程从不置位 → 内核永不安装 → **每个 spec 烧满 15 秒超时后放弃**（`kernelAttach.attached=false`，295/295）。
- **实证**：把该等待钳制到 300ms（仅改 /tmp 中的 driver bundle 副本，不动仓库）后单 spec 从 16s 降到 1s 且通过；**全量 295 specs 复跑 295/295 全绿，墙钟 13 分 48 秒 → 4 分 50 秒（2.85x），每 spec 开销中位 15.4s → 0.94s（16.4x）**。
- **结论**：15 秒内核等待是当前唯一的、占主导的每 spec 固定开销（占串行总时长 69%）。测试体本身很轻（中位 1.11s）。
- **推荐修复**：让 `waitForKernelMs` 可配置并在 ERP 运行中调小（已实证安全）；战略性后续是置位 `__FLUX_DEVTOOLS__` 让内核在启动期挂载（等待变成有意义的快速就绪门，并解锁内核诊断能力）。

## 1. 基线数据（8 workers，295 specs）

来源：`_tmp/flux-runs/2026-12-27T10-44-51-375Z-ai-interface-value/results.json`（墙钟 18:44:51→18:58:39）。

- 串行总和 110.0 min；墙钟 13.8 min（并行效率近 100%，无 H2 写锁竞争）。
- **每 spec 固定开销**（spec_dur − Σ test body）：总计 **76.1 min，占串行 69%**。
- 开销分布：**median 15.4s，p25–p75 = 15.3–15.5s（极平）**，min 0.0s，max 21.6s；**294/295 个 spec 开销 > 15s**（唯一例外 `reports.amis-download` 为测量离群值）。
- 测试体分布：median 1.11s，mean 6.90s，max 148.3s（`business-actions.snapshot`）。

分类型（中位数）——**所有类型的开销都≈15.4s，与测试内容无关**（纯 API 的 value spec 与重渲染的 visual/snapshot 开销一致）→ 开销是每 spec 生命周期成本，不是断言/渲染成本：

| 类型 | n | spec_dur 中位 | 开销中位 | 测试体中位 |
|---|---|---|---|---|
| snapshot | 4 | 98.1s | 16.1s | 82.0s |
| visual | 20 | 29.7s | 15.5s | 14.0s |
| action | 116 | 16.9s | 15.4s | 1.55s |
| smoke | 72 | 16.3s | 15.4s | 1.03s |
| value | 45 | 16.0s | 15.4s | 0.61s |
| list-value | 13 | 16.0s | 15.4s | 0.60s |
| write | 6 | 15.9s | 15.3s | 0.60s |

最慢的 spec 全部是测试体主导（`business-actions.snapshot` 164.3s 中 body 148.3s），LPT 调度已正确处理；固定开销对它们同样只是叠加的 ~15s。

## 2. 根因分析

### 2.1 每 spec 生命周期（runner.js）

`runSingleSpec`（`nop-flux-test-support/.../flux-test-server/dist/runner.js`）对每个 spec 依次：

1. `slot.browser.newPage(baseUrl, { isolatedContext: plan.multiInstance })` —— 建页（`multiInstance` 默认 true → 每 spec 独立 context，冷启动）。
2. 注入 CDP 捕获、设置 gateway 端口/token 全局。
3. **`page.evaluate(driverCode + installFt({ gateway: true, waitForKernelMs: 15_000 }))`** —— 安装 in-page driver 并等待内核（runner.js:399，**15_000 硬编码**）。
4. `page.evaluate(specEvaluateExpression(bundled))` —— 执行 spec（测试体计时从这里开始）。
5. teardown（诊断收集 + `page.close()`）。

### 2.2 内核等待机制（flux-test-driver）

`installFt`（`flux-test-driver.mjs:1838`）：

```js
const getApi = () => window.__NOP_DEBUGGER_API__;
const deadline = nativeMonotonicNow() + (options.waitForKernelMs ?? 0);
const waitForKernel = async () => {
  while (!getApi() && nativeMonotonicNow() < deadline) {
    await nativeSleep(100);          // 每 100ms 轮询，直到 deadline
  }
  const result = install();          // 无内核也继续（attached:false）
  // gateway 连接不依赖内核（controllerId ?? "no-kernel"）→ spec 照常工作
};
```

- 等待对象是 `window.__NOP_DEBUGGER_API__`（nop 调试器内核 API）。
- 内核不存在时**轮询满 15 秒**才放弃；之后 gateway 正常连接，spec 通过 gateway 执行（所以测试能过，但每 spec 白等 15s）。
- 错误信息直接给出修复方向：`"kernel-not-attached: page has no __NOP_DEBUGGER_API__; enable exposeAutomationApi or install the debugger kernel"`。

### 2.3 内核门控链（为何 ERP 永不 attach）

- 内核由 **`nop-flux-debugger`** 模块提供（`nop-frontend-support/nop-flux-debugger`，pom 注明「existence on classpath is not activation」）。
- **ERP 应用已携带该 JAR**（`app-erp-all/pom.xml:226`「e2e: flux debugger kernel + ft driver」）。
- 但内核安装被运行时开关 **`window.__FLUX_DEVTOOLS__`** 门控：`FluxRouteRenderer` 在每次 flux-route mount 时检查该全局，置位才调用 `installFluxDebuggerKernel()`（见参照 spec `nop-entropy-e2e/tests/e2e/flux/debugger-kernel-attach.flux-spec.ts`：「flag unset → no kernel global; set flag + remount → kernel installs and ft.kernel.attached turns true」）。
- E2E 流程从不置位 `__FLUX_DEVTOOLS__` → 首次 route mount 时内核不装 → `__NOP_DEBUGGER_API__` 永不出现 → 每 spec 烧满 15s。
- 数据印证：`kernelAttach.attached=false` **295/295**，`gatewayConnected=true` 295/295。

### 2.4 A/B 实证

| 运行 | driver bundle | 单 spec（md-material-price-list.value） | 结果 |
|---|---|---|---|
| A | 原始（15s 等待） | **16s** | passed |
| B' | 钳制 `waitForKernelMs`→300ms | **1s** | passed（body 同为 ~70ms，断言一致） |

钳制方式：在 bundle 的 `function installFt(options = {}) {` 函数体首部插入 opts 钳制（`waitForKernelMs > 300 → 300`），仅写 /tmp 副本，经 `node --check` 校验。**注意**：导出的 `installFt` 是不可重定义的 getter（`__toCommonJS` 无 `configurable`），不能用 `Object.defineProperty` 包装（会 `Cannot redefine property` 致整个 driverCode 抛错）——必须改函数体。

B' 同时证明：**当前套件对页面启动是自举的**——spec 自身的 `loginAndNavigate` 轮询（15s deadline 等登录表单）吸收了启动延迟，15s 内核等待并非套件必需的启动门。

## 3. 验证：全量复跑（钳制 bundle，8 workers）

命令（与 `scripts/run-flux-test.sh` 全量等价，仅替换 driver bundle）：

```bash
node _tmp/flux-test-support/.../flux-test-server/cli.js \
  --driver-bundle /tmp/erp-oom-diag/driver-clamped.js \
  --base-url http://127.0.0.1:8011 --timeout 300000 --workers 8 \
  --dir tests/e2e/flux
```

结果（`_tmp/flux-runs/2026-12-27T11-52-57-576Z-ai-interface-value/results.json`，墙钟 19:52:57→19:57:47）：

| 指标 | 基线 | 钳制后 | 变化 |
|---|---|---|---|
| 通过 | 295/295 | **295/295** | — |
| 墙钟 | 13 min 48 s | **4 min 50 s** | **2.85x** |
| 串行总和 | 110.0 min | 37.2 min | 2.96x |
| 每 spec 开销中位 | 15.4s | **0.94s**（p25–p75 0.79–1.22s，max 3.4s） | **16.4x** |
| 开销总计 | 76.1 min（69%） | 5.3 min | 14.4x |
| 开销 > 5s 的 spec | 294/295 | **0/295** | — |

钳制后最慢 spec 纯为测试体主导（`business-actions.snapshot` 160.6s，body 159.4s）。8 workers 理想墙钟 = 37.2/8 ≈ 4.65 min，实测 4.83 min → **并行已接近最优**；理论下限 = 最慢单 spec ≈ 2.7 min。

## 4. 修复选项

| 选项 | 改动位置 | 工作量 | 收益 | 风险 |
|---|---|---|---|---|
| **1. `waitForKernelMs` 可配置 + ERP 调小（推荐）** | nop-entropy：runner.js:399 改 `options.waitForKernelMs ?? 15_000`，cli.js 加 `--wait-for-kernel-ms`；ERP `run-flux-test.sh` 传 `--wait-for-kernel-ms 500` | 小 | 已实证 2.85x（295/295 绿） | 低：默认值不变（15s），仅 ERP 显式调小；当前套件自举启动已实证 |
| **2. 置位 `__FLUX_DEVTOOLS__` 启用内核（战略）** | nop-entropy runner 在建页前 `addInitScript('window.__FLUX_DEVTOOLS__=true')`（需浏览器 init-script 支持）；或应用侧 test profile 向服务 HTML 注入 | 中 | 内核启动期挂载 → 等待变快速就绪门（~1s）；**解锁内核诊断**（`ft.kernel.attached`、why 通道、节点检查） | 中：改变所有 flux 运行的内核启用状态，宜加 flag 门控；需验证 init-script 注入点 |
| 3. 运行脚本补丁 bundle（临时止血） | ERP `run-flux-test.sh` 对解压出的 bundle 做 sed 钳制 | 极小 | 立即生效，零平台依赖 | 高：hack 平台产物、依赖 bundle 精确文本、升级即碎——仅作过渡 |

**推荐**：选项 1 立即落地（已全量实证），选项 2 作为后续战略改进（两者可叠加：内核挂载后等待本身无害）。选项 1 的默认值保持 15s 不变，避免影响其他依赖内核作启动门的应用。

### 修复归属

选项 1/2 的主体改动在 **nop-entropy**（flux-test runner/driver，平台层）——按 AGENTS.md 需记 `nop-entropy/ai-dev/logs/` 并谨慎验证；ERP 侧仅 `run-flux-test.sh` 加一个 flag。nop-entropy 改动后需 `mvn install` 使 `run-flux-test.sh` 从 m2 取到新 cli.js。

## 5. 后续优化杠杆（开销消除后）

消除 15s 等待后，串行 37.2 min 中 **~86% 是真实测试体**，瓶颈转移：

1. **Worker 数**：8 workers 已近最优（4.83 vs 理想 4.65 min）。提到 12–16 workers 可逼近理论下限 ~2.7 min（最慢单 spec 160.6s 决定）；需观察 H2 写锁与 CPU（16 核）。
2. **重 spec 瘦身**：`business-actions.snapshot`（body 159s）、`crud-pages.snapshot`（105s）、若干 visual（55–84s）是串行长尾——拆分或减少步数比任何框架优化收益都大。
3. **硬编码等待**：124 处 `waitForTimeout`（78×1500ms 等，串行合计 ~3 min）——可改条件等待，但现已是次要项。
4. **Context 策略**：开销消除后，独立冷 context 的残余开销仅 ~0.94s/spec；共享 context（`--no-multi-instance`）会强制串行（37 min），**反而更慢**——保持 `multiInstance=true`（并行）是正确选择。

## 附录：证据与复现

- 钳制 bundle：`/tmp/erp-oom-diag/driver-clamped.js`（原 bundle + installFt 函数体钳制，300ms）。
- 全量钳制运行日志：`/tmp/erp-oom-diag/e2e-clamped-w8.log`（START/END/295 passed/EXIT=0）。
- 基线运行：`_tmp/flux-runs/2026-12-27T10-44-51-375Z-ai-interface-value/results.json`；钳制运行：`_tmp/flux-runs/2026-12-27T11-52-57-576Z-ai-interface-value/results.json`。
- 关键源码：`nop-flux-test-support/src/main/resources/META-INF/resources/test-support/flux-test-server/dist/runner.js`（:399 硬编码 15_000）、`.../test-support/flux-test-driver.mjs`（:1838 installFt / :1857 waitForKernel）、`nop-flux-debugger/pom.xml`（门控说明）、`nop-entropy-e2e/tests/e2e/flux/debugger-kernel-attach.flux-spec.ts`（门控参照）、`app-erp-all/pom.xml:226`（ERP 已带内核 JAR）。