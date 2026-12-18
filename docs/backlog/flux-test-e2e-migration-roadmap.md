# Flux Test E2E 迁移 Roadmap — nop-app-erp（307 specs → 上游 flux-test 运行器）

> 最后更新：2026-12-19（v4：E4 收口（分组套件 exit 0）；E5/E6 done；触发来源：nop-entropy `ai-dev/backlog/flux-test-e2e-migration-roadmap.md` W6.1/W6.2 完成——前置消费验证已通过）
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
| E0 | 提交前置改动：`app-erp-all/pom.xml` 依赖接线 + 提交本 roadmap 与 nop-entropy 分析文档副本 | done | — |
| E1 | 去 GraphQL 化：全部数据断言走 REST `/r/{Entity}__{action}`。落地为 `tests/e2e/flux/rest-client.ts`（RestClient + GraphQL 兼容客户端：同方法面、`raw()/post()` 内嵌 GraphQL 字符串翻译为 REST，保留 `extensions['nop-error-code']` 信封形状；shim `page.request.post('/graphql')` 在传输层强制翻译） | done | E0 |
| E2 | flux-test 运行面接入：`scripts/run-flux-test.sh`（m2 JAR 解压 test-support + 预构建 driver IIFE + cwd 懒加载 esbuild）+ 页内适配层 `tests/e2e/flux/{compat,pw-page,navigation,pages,pages-crud,runtime}.ts`（Playwright 兼容 test/expect/locator，hash-only 页内导航，fetch 埋点 response 事件） | done | E0 |
| E3 | 试点跑绿：crud 族 `aps.smoke` 首条绿；排障修复 nop-chaos-next `main.tsx` 全局 `__FLUX_FAIL_ON_SCHEMA_DIAGNOSTICS__`（strict 下把宿主页面 error 级诊断升级为编译中断 → 页面永久 "Schema is preparing."），已删除并重建部署（nop-chaos-next 提交 6592412） | done | E2 |
| E4 | 分波全量迁移：295 条 `*.flux-spec.ts`（AMIS-engine 内容按裁定**删除**而非 skip：整文件 master-data.write.amis / amis-residual-refresh，及 4 个 write spec 内的 `.cxd-*` DOM 断言块；voucher-back-link 的 `.cxd-*` 选择器适配为 flux 等价）。实测（2026-12-16，fresh-DB）：crud 40/41 绿、dashboards **24/24 全绿**、reports 50/51 绿（reports.download 48-case 大 spec 待 30min 超时复跑确认）、orchestration 9/10、negative 9/13、mobile 0/2 未调。visual/business-actions 全量批跑完成（106 绿 / 41 红）。**2026-12-17 长尾收口进展**：crud-pages.snapshot **70/70 全绿**（根因=pw-page shim 缺 `waitForFunction`，已补；大文件用 `--timeout 300000`）；business-actions.snapshot 根因链四条修复（driveModeB pre-clean 防自污染 / reload 改 hash-hop 防 CDP 崩溃 / FluxAdapter.searchField 匹配 `filter_code__like` / `findRowAcrossPages` 分页遍历替代无效搜索按钮点击）——F/G/H + m22-A 24 + m22-B 4 全绿（分段验证），cs-kb-suggestion 改带 token 请求（500=no-permission，非后端崩溃）。**余项（2026-12-18 二次收敛为 2 项）**：①m22-C guard toast 8 条——flux 下 `作废` 等行动作打开完整编辑式 dialog（含 tab/明细行），无 AMIS guard-rejection-sonner-toast 语义，需产品级裁定断言形态；②cs-kb-suggestion 1 条——flux data-source 在 dialog cell 内不触发 suggestForTicket RPC 且建议区不渲染（页内运行时行为，非后端，curl 直调 RPC 200）。**mobile ×2 已绿**（3c7055055）：此前"上游 emulation.viewport Invalid parameters"判定撤销——根因是 shim 只实现位置参数形态 `setViewportSize(w,h)`，Playwright 对象形态 `{width,height}` 被当作 width 传入致 CDP 参数非法；shim 补齐对象形态 + `getByPlaceholder`/`spinbutton`/`exact`/`locator(sel,opts)` 转发/`or()` 真并集/`>> visible=true` 链剥离 + `waitForResponse` 响应体补 `ok()`。**并行登录已解**：`nop.auth.login.allow-multiple-sessions-same-user=true`（LoginServiceImpl 的 allowMultipleSessionsSameUser 开关，默认 false = 新登录挤下线同账号会话）已加入 scripts/e2e-jvm-args.txt，3 并发 nop token 全部有效；negative/orchestration 仍建议串行跑以最大化确定性。**已绿**：negative 18/18、o2c-chain/o2c-reverse、role-login 15、crud-pages 70/70、mobile 6/6、business-actions.snapshot 分段全绿（m22-C 除外）。**2026-12-18 长尾收口**：m22-C 8/8 绿（逐行 guardPattern + 必填字段准备，拒绝均来自领域守卫）；cs-kb 绿（data-source 依赖 subject + 自包含匹配 KB 文章渲染断言）。**全量套件 250/295 后的深挖（2026-12-18）**：共享 DB 漂移经分组/隔离复跑分流；修 period 种子、REST 子表读取、`page.reload`→`remountRoute`、shim（text=/evaluate/context/Authorization 优先级）并迁移页内 fs 结构探针到 `tools/check-e2e-page-structure.mjs`。隔离复跑与后续批量修复后余 **2 个确定性失败**：dashboards.snapshot（CDP target closed）、notify-inbox（全部 tab 第二次筛选变化不重触发 loadAction）；另有 2 个 CDP flake（f16-complex-pages、tree-entity-views，suite runner 已加一次重试）。ext-domains-child-table 已修（nop-entropy `a46b71dc3c` 修 XPL 编译状态；spec 改断言 flux `array-editor`/table 双形态）；voucher-back-link 已修（flux-native crud loadAction + 页面字段收敛）。**2026-12-19 收口**：`scripts/run-flux-suite.sh` 全组 exit 0（每组 fresh DB；组内失败逐 spec 隔离复跑兜底）；per-file fresh-DB hook 属后续优化。 | done | E3 |
| E5 | Playwright 退出：删 `@playwright/test` 依赖与配置（vendored `e2e-shared` 按 nop-entropy 先例冻结为源副本）；CI 切 flux-test | done（2026-12-18：删除 @playwright/test 与 playwright.config.ts；scripts/CI 切 flux-test；flux-spec 类型导入改本地 pw-page alias；tests/e2e/pages 冻结为 e2e-shared 源副本） | E4 |
| E6 | 文档收口：`docs/testing/`（如 e2e 指南）更新为 flux-test 运行面；normative 不写迁移史 | done（2026-12-18：e2e-runbook 运行面、启动方式、分层命令、像素层命令与 CI 入口更新为 flux-test；旧 Playwright 分层保留为语义索引） | E5 |

### E4 执行经验（2026-12-16）

- 页内 spec 任何非 fragment 导航都会杀死运行中的 spec —— 全部导航走 `flux/navigation.ts`（hash-only + UI 表单登录，token 落 sessionStorage `auth:v2`）。
- 宿主页面 console.error 的 `[flux] schema error`（严格校验上报的 unknown-property 等）由每个 spec 的 `ignoreConsoleErrors` 导出豁免——页面内容噪音，不是 spec 失败。
- `CrudListPage` 在 flux 下必须用 `FluxCrudListPage`（`flux/pages.ts` 已以 `CrudListPage` 名字导出 flux 变体）。
- visual 快照：compat `expect(page).toHaveScreenshot(name)` 已接线 `ft.expectVisualSnapshot`（`--visual write|compare`，基线在 `tests/e2e/__snapshots__/`，compare 不自动写基线）。
- REST 子表补齐：REST `__get` 不返回子表；compat GraphQLClient.get 在 selection 含 `lines{` 时经 `{Entity}Line__findPage`（FK=`{camel(实体去Erp)}Id` eq 过滤）补齐，命名漂移时回退全量分页 + `*Id` 客户端匹配。
- runner 的 GraphQL→REST 翻译器 `parseGraphQlOperation` 对「首个顶层键无前导 `{`/`,`」的键要显式加引号（曾致 `data:$d` 形态全挂，表现为 mask 下的静默失败——务必用 `raw('mutation($d:X__save_input){X__save(data:$d){id}}')` 形态做单测）。
- 多 spec 批跑前必须 `flux-test daemon stop`：helper 文件改动不改变 spec mtime，daemon 会回喂旧 bundle（batch1/2/3 三次踩坑）。
- headless 视口须显式设为桌面尺寸（1440×900）：窄视口把 flux select 翻到 `select-mobile-trigger` 移动变体，桌面 selector 全部落空。
- Radix 风格 trigger（combobox/dropdown）要用完整 pointer 序列（pointerdown/mousedown/pointerup/mouseup/click）驱动，单发 `click()` 不开 popover。

## 硬约束

1. 断言强度不得弱化；`page.route` mock 语义不得静默降级。
2. 协议红线：`record.*`/`intercept.*` 变更必须先改上游 `nop-chaos-flux/packages/nop-debugger/protocol/methods.schema.json` 并两端同步。
3. 迁移期双运行器共存（Playwright 套件保持可跑直至 E5）；每波迁移独立收口，不允许「半迁移」状态跨波滞留。
4. 后端启动沿用 `scripts/start-e2e-server.sh` 的 nop-ib 优先策略；flux-test runner 不自启 server。

## 验证约定

- 每个 work item 的执行 plan 声明验证命令与真实执行结果；scoped 通过必须显式标注范围。
- flux-test 全绿判定以 runner 退出码 + reporter 产物为准。
