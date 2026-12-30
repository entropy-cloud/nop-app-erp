// R3.1（nop-entropy plan 2719）：真实 ERP E2E 录制入口。
// record.start/stop 必须由真实页面 debugger 控件触发（测试代码零 record.* RPC）；
// flag/网关为控制面配置，经 spec 层 evaluate 在页面 boot 后置位（mount 有界轮询兜底）。
import { registeredCases, test, expect } from './compat';
import { makePwPage } from './pw-page';

const GATEWAY_WS = 'ws://127.0.0.1:18119/ws/devtools-gateway';

test.describe('R3.1 recording panel entry (plan 2719)', () => {
  test('real-page debugger controls start/stop recording', async ({ page }: { page: any }) => {
    // spec 层置位 flag + 网关（mount 的 1s 有界轮询在 30s 内拾取并挂载面板）
    await page.evaluate(
      "(function(){ localStorage.setItem('__FLUX_DEVTOOLS__','true'); })()",
    );
    await page.waitForTimeout(1500);

    // 诊断：flag/mount/chunk 状态
    const diag = await page.evaluate(
      "(function(){ const dbg={}; for (let i=1;i<=3;i++){ const v=localStorage.getItem('r31dbg'+i); if(v) dbg['d'+i]=v; } return { dbg, flag: window.__FLUX_DEVTOOLS__, mount: !!document.querySelector('[data-testid=flux-debugger-panel-mount]'), mountHtml: (document.querySelector('[data-testid=flux-debugger-panel-mount]')||{innerHTML:''}).innerHTML.slice(0,150), rootLen: (document.getElementById('root')||{innerHTML:''}).innerHTML.length }; })()",
    );
    console.log('[r31-diag(pre-auth)] ' + JSON.stringify(diag));

    // 打开调试器浮窗（挂载后默认收起：title=打开调试器）
    const opener = page.locator('[data-testid=flux-debugger-panel-mount] button[title="打开调试器"]').first();
    console.log('[r31] waiting opener');
    try {
      await expect(opener).toBeVisible({ timeout: 15_000 });
    } catch {
      const dbg2 = await page.evaluate(
        "(function(){ const o={}; for (let i=1;i<=3;i++){ const v=localStorage.getItem('r31dbg'+i); if(v) o['d'+i]=v; } o.mount=!!document.querySelector('[data-testid=flux-debugger-panel-mount]'); o.token=!!sessionStorage.getItem('auth:v2'); return o; })()",
      );
      throw new Error('OPENER-NOT-VISIBLE ' + JSON.stringify(dbg2));
    }
    console.log('[r31] opener visible, clicking');
    await opener.click();
    console.log('[r31] opener clicked');

    // 面板 tab 激活：recording 为最后一个 tab（overview/timeline/network/node/recording）
    console.log('[r31] waiting recording-tab');
    const tabs = page.locator('[data-testid=flux-debugger-panel-mount] [role="tab"]');
    const tabCount = await tabs.count();
    const postDiag = await page.evaluate(
      "(function(){ var m=document.querySelector('[data-testid=flux-debugger-panel-mount]'); return { mountLen: m?m.innerHTML.length:0, tabCount: document.querySelectorAll('[data-testid=flux-debugger-panel-mount] [role=tab]').length, hasStart: !!document.querySelector('[data-testid=recording-start]') }; })()",
    );
    console.log('[r31-post] ' + JSON.stringify(postDiag));
    if (tabCount > 0) await tabs.nth(tabCount - 1).click();

    // 真实页面控件：开启录制
    const start = page.getByTestId('recording-start');
    await expect(start).toBeVisible({ timeout: 15_000 });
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

    // 产物：controller API + recordingSessionId
    const artifacts = await page.evaluate(
      "(function(){ const api = window.__NOP_DEBUGGER_API__; return { hasApi: !!api, controllerId: api && api.controllerId, overview: api && api.getOverview && api.getOverview() }; })()",
    );
    expect(artifacts.hasApi).toBe(true);
    expect(artifacts.overview).not.toBeNull();
    console.log('[r31] recordingSessionId=' + sessionId);
  });
});

export default async function main(ft: any) {
  for (const c of registeredCases()) {
    await ft.test(c.title, async () => {
      const page = makePwPage(ft);
      await c.fn({ page, ft, request: page.request });
    });
  }
}
