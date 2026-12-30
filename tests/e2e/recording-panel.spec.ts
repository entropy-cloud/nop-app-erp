// R3.1（nop-entropy plan 2719）：真实 ERP E2E 录制入口（Playwright 层——addInitScript
// 在应用 boot 前注入，flag/网关为控制面配置；record.start/stop 全部由真实页面 debugger
// 控件触发，测试代码零 record.* RPC）。
import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

const GATEWAY_WS = 'ws://127.0.0.1:18119/ws/devtools-gateway';

test.describe('R3.1 recording panel entry (plan 2719)', () => {
  test('real-page debugger controls start/stop recording', async ({ page }: { page: Page }) => {
    await page.addInitScript(() => {
      (window as any).__FLUX_DEVTOOLS__ = true;
      (window as any).__NOP_DEBUGGER__ = {
        gateway: { url: 'ws://127.0.0.1:18119/ws/devtools-gateway' },
      };
    });

    // 真实页面控件：开启录制（shell boot 后面板由 devtools host 挂载）
    const start = page.getByTestId('recording-start');
    await expect(start).toBeVisible({ timeout: 45_000 });
    await start.click();

    const sessionEl = page.getByTestId('recording-session');
    await expect(sessionEl).toBeVisible({ timeout: 15_000 });
    const sessionId = ((await sessionEl.textContent()) ?? '').trim();
    expect(sessionId.length).toBeGreaterThan(0);

    // 真实用户交互：业务页面导航（页面自身发起网络请求 → 四头注入 → 服务端条目）
    await page.goto('/#/dashboards');
    await page.waitForTimeout(1500);

    // 真实页面控件：停止录制
    const stop = page.getByTestId('recording-stop');
    await expect(stop).toBeEnabled({ timeout: 15_000 });
    await stop.click();

    // 产物：controller API 可达 + recordingSessionId 已建立（export 产物由 runner 侧归档）
    const artifacts = await page.evaluate(() => {
      const w = window as any;
      const api = w.__NOP_DEBUGGER_API__;
      return {
        hasApi: !!api,
        controllerId: api?.controllerId ?? null,
        overview: api?.getOverview?.() ?? null,
      };
    });
    expect(artifacts.hasApi).toBe(true);
    expect(artifacts.overview).not.toBeNull();

    // 归档：session + traceId 索引（页面内 correlation 由 nop-id/traceparent 承载）
    await page.evaluate((sid) => {
      (window as any).__r31Recording = { sessionId: sid };
    }, sessionId);
    console.log('[r31] recordingSessionId=' + sessionId);
  });
});
