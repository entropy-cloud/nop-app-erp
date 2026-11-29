# 2026-11-29 E2E 重启脚本误杀 Playwright worker（每个严格值 spec 首测 0ms 失败）

## 现象

全量 E2E 中，每个触发 fresh-DB 重启的严格值 spec 的**第一个测试**都以 0ms 失败，错误为
`page.goto: net::ERR_CONNECTION_REFUSED` 或 `worker process exited unexpectedly (code=null, signal=SIGKILL)`；
同一文件后续测试全部通过。full5 因此产生 19 个假失败（1000 passed / 19 failed / 13 skipped），
没有一个是真实断言失败。

## 根因

`tests/e2e/db-reset.ts` 的 auto fixture 调用 `scripts/start-e2e-server.sh restart`，
其中 `stop()` 用 `lsof -ti :8011` 取占用端口的 PID。`lsof -ti :PORT` 默认同时匹配
**LISTEN 与 ESTABLISHED** 连接：调用重启的 Playwright worker 本身就持有到 8011 的
keep-alive 连接，因此它的 PID 也被返回并被 `kill`/`kill -9`，即重启脚本杀死了调用方测试进程。
`ib-run-dev --stop` 已经停止服务端，这个兜底 kill 反而误伤。

## 修复

- `scripts/start-e2e-server.sh` `stop()`：仅杀监听者 —— `lsof -nP -tiTCP:$PORT -sTCP:LISTEN`；
  并保留 `wait_down()`（等待端口真正关闭再启动）。
- `tests/e2e/pages/Navigation.ts`：新增 `gotoWithRetry()`，`login`/`navigateTo` 的 `page.goto`
  对 `ERR_CONNECTION_REFUSED` 做有界重试（15 次 × 2s），作为重启窗口兜底。
- 修复后针对性复核：crud/dashboards/orchestration 混合 8 个测试全绿，无 worker SIGKILL。

## 教训

`lsof -ti :PORT` 不等于「端口的服务进程」；脚本中按端口杀进程必须限定 `-sTCP:LISTEN`，
否则会误杀同机的客户端。测试基础设施自杀类问题表现为「首测偶发失败、后续通过」，
排查时应先看 worker 退出信号而非只怀疑服务端启动竞态。
