---
status: active
mission: flux-test-e2e-migration
work-item: E4
verify: [resolver-tests, flux-tests, flux-typecheck, main-suite, erp-e2e]
---

# 2026-12-18-1600-1 @mutation 命名 URL 参数解析修复（跨仓 nop-chaos-flux + nop-chaos-next）

> Last Reviewed: 2026-12-18
> Source: `docs/backlog/flux-test-e2e-migration-roadmap.md` E4 余项排查（m22-C guard toast）暴露的壳层缺陷
> Related: `docs/context/ai-autonomy-policy.md`（外部仓库代码 = auto + dual-agent-approval）、`docs/testing/e2e-runbook.md`
> **Protected Area**: nop-chaos-flux 与 nop-chaos-next 外部仓库代码（请求准备层与 RPC 解析）——本计划须两个独立子 agent 批准后才可实施。

## Current Baseline

- `nop-chaos-next` `apps/main/src/services/nopRpcResolver.ts` 对未注册的 `@mutation:X__custom` 无条件回退 `data = { data: cleaned }`（:392-394）。
- URL 命名参数在 :379-381 先合并进 `data`，随后被整体包进 `data`。
- 实测（2026-12-18，flux-test + ErpMfgWorkOrder WO-2026-003 作废）：确认框正常打开，确认后 toast = `操作[ErpMfgWorkOrder__cancel]没有定义参数[data],允许的参数为:[workOrderId]`；领域守卫未被触达。（`docs/logs/2026/12-18.md` 中更早的「无 toast」记录对应 shim 修复前点击到「查看」的旧观察，已被本轮 probe 取代。）
- 既有单测 `apps/main/src/services/nopRpcResolver.test.ts:211-214` 固定了「无 URL 参数时包 data」的行为；没有覆盖「有 URL 命名参数」的形态。
- nop-chaos-next owner doc `docs/design/backend-integration.md` 描述 `@mutation` 数据无条件包装为 `{data: filteredData}`。

## Goals

- 解析前展开 URL 中的 `$name` / `$form.field` 简写（编码注入，仅标量）。
- 未注册 `@mutation` 且 URL 带命名参数时：提交 URL 命名参数 + flux 标记的显式 data 键（URL 优先）；`includeScope` 提取的 scope 字段不进入请求体。无 URL 参数时保持既有 `{ data: cleaned }` 回退。
- 已注册 CRUD 操作（save/update/delete/batchDelete 等）行为零变化。
- 单测覆盖十八类形态（含已注册回归、scope 泄漏排除、显式 form data 保留、编码、`${...}` 不改写），owner doc 同步契约。
- 经重建链后，m22-C 的 ErpMfgWorkOrder 作废 probe 不再出现参数绑定错误，而是到达领域守卫。

## Non-Goals

- nop-app-erp 的页面/spec 调整（m22-C 8 行断言形态、cs-kb、E5/E6）由本仓 roadmap E4/E5/E6 与日志记录，不属本计划交付面。
- 修改 flux 渲染器或 data-source 语义（仅请求准备层给显式 data 键打标）。
- 为「确实是 `Map data` 参数 + URL 参数」的操作设计自动判别（无实仓签名，登记 watch-only）。

## Task Route

- Type: `implementation-only change`（跨仓库壳层缺陷修复）
- Owner Docs: `../nop-chaos-next/docs/design/backend-integration.md`（RPC URL 契约）；本仓 `docs/backlog/flux-test-e2e-migration-roadmap.md`（迁移状态）
- Skill Selection Basis: 无匹配可复用技能（本仓 `.agents/skills/` 仅 nop-git / nop-grillme）；方法来自 owner doc 与既有单测范式。Skill: none

## Infrastructure And Config Prereqs

- nop-chaos-next 工作树：`../nop-chaos-next`（symlink → `nop-chaos-next-master`），pnpm + vitest。
- nop-chaos-flux 工作树：`../nop-chaos-flux`（master；执行期实测 tracked-clean，仅未跟踪的 `.zcode/`、`.vitest/`、一份 plan 文档，不进入 npm 包内容）→ 直接按默认 `FLUX_ROOT` 打包，不另建 worktree。改动提交为 `ffcb2fedf`。
- 前端重建链：`FLUX_ROOT=<clean-worktree> bash scripts/rebuild-flux-chain.sh`（flux repack → next build → sync-site → nop-web-site install → ERP runner jar）；不得 `--skip-flux`。`repack-flux-and-refresh.sh` 以 `FLUX_ROOT` 选择打包源（缺省是脏的 master worktree）。
- 后端 E2E server：`scripts/start-e2e-server.sh restart`（8011，fresh-DB）。
- flux-test：`scripts/run-flux-test.sh`。

## Phase 1 — 解析器修复 + 单测 + owner doc

Targets: `../nop-chaos-flux/packages/flux-core/src/types/schema-base-types.ts`、`../nop-chaos-flux/packages/flux-runtime/src/async-data/request-runtime.ts`、`../nop-chaos-flux/packages/flux-runtime/src/async-data/api-cache.ts`、`../nop-chaos-next/apps/main/src/services/http.ts`、`../nop-chaos-next/apps/main/src/services/nopRpcResolver.ts`、`../nop-chaos-next/apps/main/src/services/nopRpcResolver.test.ts`、`../nop-chaos-next/apps/main/src/flux/adapter.ts`、`../nop-chaos-next/docs/design/backend-integration.md`
Skill: none

- [x] Fix: 解析前按派发 scope 展开 URL 中的 AMIS 时代 `$name` / `$form.field` 简写（`encodeURIComponent` 编码注入值；仅标量展开，数组按逗号连接、对象不展开；未命中保留原文）。`readScopePath` 首段优先匹配 scope 的 `$` 前缀键（派发 scope 的运行时表单状态是 `$form`），再回退无前缀键。展开源优先用 adapter 传入的 `scopeData: ctx.scope.readVisible()`（表单提交的 payload 可能不含 row id），缺省回退 rawData。
- [x] Fix: nop-chaos-flux `ExecutableApiRequest` 携带 `explicitDataKeys?: string[]`；`prepareApiData` 计算（显式 data 为普通对象 → `Object.keys`；未提供 → `[]`；非对象表达式 → `undefined`）。**无 cast 传播**：`PreparedApiRequest.explicitDataKeys` 是 materialize 期派生值，`ExecutableApiRequest.explicitDataKeys` 是唯一 canonical 载荷；`prepareApiRequestForExecution` 经 `finalizeMaterializedApiRequest(adaptedApi, explicitDataKeys)` 显式传参，`executeApiRequest` 的重建点（`request-runtime.ts:532`）经 `readExplicitDataKeys(api)` 运行时收窄（`Array.isArray` + 字符串过滤）后传给 `finalizeApiRequest(api as ApiSchema, explicitDataKeys)`（不新增 cast，既有 `api as ApiSchema` 不动）。`createRequestKey` 与 `generateCacheKey` 纳入该字段（同 data/url 不同显式键可产生不同 payload，防 dedup/cache 碰撞）。`finalizeApiRequest` 缺省不写 `[]`（避免既有 `toEqual` 契约变化）。compat 分支（`undefined` → 合并 `cleaned`）只在请求未经 materialize（无键标记）时可达，owner doc 明示。
- [x] Fix: nop-chaos-next `nopRpcRequest`/adapter 透传 `explicitDataKeys`；未注册 `@mutation` 有 URL 命名参数时：`payload = {...urlParams}`，若 `explicitDataKeys` 为数组则对每个未在 URL 中且 `key in cleaned` 的键从 `cleaned` 取值；若为 `undefined`（非对象显式 data）则合并 `cleaned`（兼容）。无 URL 参数保持 `{ data: cleaned }`。
- [x] Add: 单测 (a) `@mutation:CustomOp__doSomething?key=val` → `{ key: 'val' }`；(b) 已注册回归 `@mutation:NopAuthRole__delete?id=r1` → `{ id: 'r1' }`；(c) `@mutation:X__op?@selection=id,name` 仍走 `{data: ...}`；(d) `explicitDataKeys: []` 时 body/scope 的 id/code/pagination/ids 不进入请求体；(e) `explicitDataKeys: ['assignedToId']` 时 `{id, assignedToId}` + URL `ticketId` → `{ticketId, assignedToId}`；(f) `explicitDataKeys: undefined` 时合并 `cleaned`；(g) URL 显式 `ids=1,2` 保留；(h) `?workOrderId=$id` 经 scope 展开为实际值；(i) `?key=$form.key` 以真实 `{$form:{key}}` fixture 展开；(j) 未命中 `$missing` 保留原文；(k) 含 `&`/`+`/`%` 的值编码后仍解析为单参数；(l) `${id}` flux 原生表达式不被改写；(m) `@query:` 与已注册操作中的 `$id` 同样正确展开；(n) URL 参数与显式 data 同名时 URL 胜；(o) 显式 `{}`（`explicitDataKeys: []`）只发 URL；(p) 对象值不被 `$` 展开；(q) `{$form:{...}, form:{...}}` 时 `$form` 优先、仅 `form` 时回退；(r) payload 缺 id 但 scopeData 有 id 时 `?ticketId=$id` 仍能展开。
- [x] Add: nop-chaos-flux request-runtime 单测断言 prepared request 暴露 `explicitDataKeys`（`[]` / `['x']` / `undefined` 三态，且 `data` 本身不改变），并覆盖 `executeApiRequest` 路径：env.fetcher 收到的 executable request 携带该字段。
- [x] Add: 更新 nop-chaos-next owner doc `docs/design/backend-integration.md` 的 `@mutation` 包装与 URL scope 简写描述。
- [x] Proof: nop-chaos-next `pnpm --filter @nop-chaos/main exec vitest run src/services/nopRpcResolver.test.ts` exit 0。
- [x] Proof: `cd ../nop-chaos-flux && pnpm --filter @nop-chaos/flux-runtime exec vitest run src/__tests__/request-runtime.test.ts` exit 0（含 explicitDataKeys 三态 + executeApiRequest 路径）。
- [x] Proof: `cd ../nop-chaos-flux && pnpm --filter @nop-chaos/flux-core typecheck && pnpm --filter @nop-chaos/flux-runtime typecheck` exit 0。
- [x] Proof: `@nop-chaos/main` 全量 vitest + typecheck exit 0。

Exit Criteria:

- [x] 解析器对十八类形态的行为由单测锁定，`NopAuthRole__delete?id=r1` 行为不变。
- [x] owner doc 与实际行为一致。
- [x] No ERP owner-doc update required（迁移状态由 roadmap E4 承载）；`docs/logs/` 在 Phase 2 合并记录。

## Phase 2 — 重建链 + ERP 运行时验证（m22-C probe）

Targets: `../nop-chaos-flux`（commit）、`../nop-chaos-next`（commit）、`nop-app-erp/_tmp`（验证产物）
Skill: none

- [x] Fix: nop-chaos-flux 提交 `ffcb2fedf`、nop-chaos-next 提交 `2fdb8ff`（回滚 = 两个 commit 各自 revert + 重建）。
- [x] Proof: 前端重建实际分步执行：flux repack（master，tracked-clean）→ nop-chaos-next vite build（因 `example-extension-demo` Tailwind 与 `flux-lib/theme-tokens` 预存构建问题，手动执行 build 步骤）→ sync-site → nop-web-site install → app-erp-all fast-jar package，全部 exit 0；`bash scripts/start-e2e-server.sh restart` 就绪。（`rebuild-flux-chain.sh` 整体命令在本环境因上述预存问题 exit 1，**未**记为通过。）
- [x] Proof: `bash scripts/run-flux-test.sh --spec tests/e2e/flux/visual/business-actions.snapshot.flux-spec.ts --timeout 300000` exit 0；m22-C 8 条全部通过逐行 `guardPattern`（状态机/领域守卫原文），不含 `没有定义参数[data]`。`MODE_C_ROWS` 的 `prepare` 补填必填字段（assign picker / resolution），使拒绝来自领域守卫而非客户端校验。
- [x] Proof: `bash scripts/run-flux-test.sh --spec tests/e2e/flux/crud/cs-kb-suggestion.smoke.flux-spec.ts` 绿（壳层解析器改动零回归抽样）。

Exit Criteria:

- [x] 解析器修复在真实 ERP 页面上可观测，且不是仅单测绿。
- [x] 提交 hash 与重建来源可追溯；回滚策略已记录。
- [x] `docs/logs/` 更新一条（决策 + 验证状态）。

## Execution

- Executor: ses_d78157ae0ffeRDKbcXAd5HFGTF

## Draft Review Record

- dispatch review #review-e4-nr-1-2f3a9c1d to ses_d77e75714ffejk5rmEryVhiqne
- 2026-12-18：iteration 1，共识 approved #review-e4-nr-1-2f3a9c1d
- dispatch review #review-e4-nr-2-8b1d4e6a to ses_d77e7571effdkRmMYRAxs7TsxJ
- 2026-12-18：iteration 3，共识 approved #review-e4-nr-2-8b1d4e6a
- dispatch review #review-e4-nr-4-9c2f7a1e to ses_d77e75714ffejk5rmEryVhiqne
- 2026-12-18：iteration 4，共识 approved #review-e4-nr-4-9c2f7a1e
- dispatch review #review-e4-nr-6-5d8b3e0f to ses_d77e7571effdkRmMYRAxs7TsxJ
- 2026-12-18：iteration 6，共识 approved #review-e4-nr-6-5d8b3e0f
- dispatch review #review-e4-nr-8-1a7c5e2b to ses_d77e75714ffejk5rmEryVhiqne
- 2026-12-18：iteration 8，共识 approved #review-e4-nr-8-1a7c5e2b
- dispatch review #review-e4-nr-9-6b2d8f4a to ses_d77e7571effdkRmMYRAxs7TsxJ
- 2026-12-18：iteration 9，共识 approved #review-e4-nr-9-6b2d8f4a

## Verification

- pass resolver-tests 2026-12-18-nop-rpc-resolver exit=0
- pass flux-tests 2026-12-18-flux-request-runtime exit=0
- pass flux-typecheck 2026-12-18-flux-typecheck exit=0
- pass main-suite 2026-12-18-main-vitest exit=0
- pass erp-e2e 2026-12-18-m22-business-actions exit=0

## Closure

- dispatch audit #audit-e4-final-1-7c4a9e2d to ses_d778ce044ffexFx4ZHNlQvhrkn
- accepted #audit-e4-final-1-7c4a9e2d: 独立审计确认全部 Phase/Exit Criteria 与 5 个 verify 回执；两个外部仓库提交 ffcb2fedf/2fdb8ff 存在；Deferred 项均带分类与 successor；m22-C 8 行逐行守卫与 cs-kb 回归有记录证据。

## Deferred But Adjudicated

### includeScope 数组选中的 scope 键
- Classification: `watch-only residual`
- Why Not Blocking Closure: URL 命名参数分支只保留 URL 参数 + 显式 data 键；`includeScope:['x']` 的 x 属 scope 提取，会被丢弃。ERP 当前只有 `includeScope:'*'` 用法（`_dump/nop-app/erp`），无数组消费者。
- Successor Required: `yes`（出现 `includeScope` 数组用法时）。

### m22-C 逐行 guard 断言形态
- Classification: `out-of-scope improvement`
- Resolution: 执行期已在本仓完成（`MODE_C_ROWS.guardPattern` + `prepare` 补填必填字段）；完整 business-actions spec 绿。
- Successor Required: `no`。

### requestAdaptor 新增 data 键
- Classification: `watch-only residual`
- Why Not Blocking Closure: `explicitDataKeys` 在 adaptor 前计算；如果 adaptor 动态新增 data 键，它们不会被标记。ERP 页面当前未使用 `requestAdaptor` 增键。
- Successor Required: `no`（出现该用法时再评估）。

### 显式 data 为非对象表达式且 includeScope='*'
- Classification: `watch-only residual`
- Why Not Blocking Closure: `explicitDataKeys` 无法静态得知（如 `data: '${payload}'`），解析器退回合并载荷；ERP 页面当前用普通对象声明显式 data。触发条件 = 出现该形态且后端拒绝 scope 字段。
- Successor Required: `yes`（出现该形态的调用点时）。

### 真 `Map data` 参数 + URL 命名参数并存的操作
- Classification: `watch-only residual`
- Why Not Blocking Closure: 实仓未发现该签名；URL 命名参数是作者显式意图，`data` 包装仅在无 URL 参数时保留。
- Successor Required: `yes`（出现该签名的调用点时）。
