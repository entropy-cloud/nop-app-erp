# Flux Test E2E 迁移 Roadmap — nop-app-erp（307 specs → 上游 flux-test 运行器）

> 最后更新：2026-12-16（v1 初稿；触发来源：nop-entropy `ai-dev/backlog/flux-test-e2e-migration-roadmap.md` W6.1/W6.2 完成——前置消费验证已通过）
> Source（上游分析与验证）：
> - nop-entropy `ai-dev/analysis/2026-12-16-flux-test-erp-e2e-migration-analysis.md`（307 specs 分层统计与策略建议）
> - nop-entropy `ai-dev/backlog/flux-test-e2e-migration-roadmap.md`（W1–W5 全部 done，含 §执行经验：页内导航规则 / 幂等 RPC 登录 / `__FLUX_DEVTOOLS__` 启用缝 / CLI 分发布局）
> - 本仓已验证事实（2026-12-16）：`app-erp-all/pom.xml` 加 `nop-flux-debugger` + `nop-flux-test-support` 依赖后 fast-jar 含两 JAR；`scripts/start-e2e-server.sh`（nop-ib 优先）boot 8011 后 `/debugger/nop-flux-debugger.mjs`、`/test-support/flux-test-driver.mjs` 均 200；nop-entropy `debugger-kernel-attach.flux-spec.ts` 以 `BASE_URL=http://127.0.0.1:8011` **真实跑绿**（登录 + flag + remount + `ft.kernel.attached === true`）。

## 目的

把本仓 307 个 Playwright e2e specs 迁移到上游 flux-test 运行器（上游 nop-chaos-flux 已于 E4 删除 Playwright，唯一运行器为 `flux-test`）。采用**分层迁移 + 双运行器共存**策略（见 nop-entropy 分析文档）：纯 GraphQL/RPC 数据断言 spec 去浏览器化，flux 页面交互 spec 按目录族分波迁移。

## 基线（2026-12-16 实测）

- `tests/e2e/`：307 specs，Playwright + vendored `e2e-shared`；`scripts/start-e2e-server.sh`（nop-ib `ib-run-dev` 优先 + `java -jar` 回退，端口 8011）。
- 分层：约 201 specs 使用浏览器 `page`（真实 UI 交互）；约 125 specs 为 GraphQL 数据断言（浏览器仅承担登录，可去浏览器化）。
- 打包链已就绪：`nop-flux-debugger` / `nop-flux-test-support` JAR 已在本地 m2，`app-erp-all` 已接线（工作区未提交），fast-jar 类路径验证通过。

## Work Item Status

> 唯一的动态状态块。AI 取第一个 `todo` item 起草执行 plan，closure audit 通过后写回 `done`。状态：`todo` / `ready` / `done`。

| # | Work Item | Status | Deps |
|---|-----------|--------|------|
| E0 | 提交前置改动：`app-erp-all/pom.xml` 依赖接线 + 提交本 roadmap 与 nop-entropy 分析文档副本 | todo | — |
| E1 | 去浏览器化：125 个 GraphQL 数据断言 spec 改为 Node fetch 直连（复用 `start-e2e-server.sh` 端口 8011；`loginAndNavigate` 降级为 `LoginApi__login` 取 token）——按目录族分批（crud → business-actions → dashboards） | todo | E0 |
| E2 | flux-test 运行面接入：移植 nop-entropy-e2e `scripts/run-flux-test.sh`（JAR 内 CLI 暂存布局 + esbuild）与 `_shared.ts`/`_crud.ts` helpers（本仓 token key 以 `fixtures.ts` 实测为准，勿假设与 entropy 相同） | todo | E0 |
| E3 | 试点 3 specs：选 crud 族 1 个 + dashboards 1 个 + mobile 1 个迁移为 `*.flux-spec.ts` 跑绿；`page.route` 类 mock 逐 site 裁定（本仓如有 route mock，映射到 gateway intercept 或宿主 mock 层） | todo | E2 |
| E4 | 分波全量迁移：visual（flux-test `--visual write/compare` 重录基线）→ orchestration → negative → examples；每波以「该目录 flux-test 全绿 + 断言等价性登记」收口 | todo | E3 |
| E5 | Playwright 退出：删 `@playwright/test` 依赖与配置（vendored `e2e-shared` 按 nop-entropy 先例冻结为源副本）；CI 切 flux-test | todo | E4 |
| E6 | 文档收口：`docs/testing/`（如 e2e 指南）更新为 flux-test 运行面；normative 不写迁移史 | todo | E5 |

## 硬约束

1. 断言强度不得弱化；`page.route` mock 语义不得静默降级。
2. 协议红线：`record.*`/`intercept.*` 变更必须先改上游 `nop-chaos-flux/packages/nop-debugger/protocol/methods.schema.json` 并两端同步。
3. 迁移期双运行器共存（Playwright 套件保持可跑直至 E5）；每波迁移独立收口，不允许「半迁移」状态跨波滞留。
4. 后端启动沿用 `scripts/start-e2e-server.sh` 的 nop-ib 优先策略；flux-test runner 不自启 server。

## 验证约定

- 每个 work item 的执行 plan 声明验证命令与真实执行结果；scoped 通过必须显式标注范围。
- flux-test 全绿判定以 runner 退出码 + reporter 产物为准。
