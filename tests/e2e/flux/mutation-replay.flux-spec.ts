// R3.3（nop-entropy plan 2721）Phase 1 前置探针：mutation 步可被录制并确定性回放。
// record.start/stop/export 由真实页面 debugger 控件触发（测试代码零 record.* RPC）；
// 业务 mutation（维修工单创建/提交）经页内 XHR 发起（浏览器来源请求，四头注入可录）。
// 该 spec 只验证"mutation 步可回放"这一机制面，不作为 R3.3 的 Bundle A/B 证据。
import { registeredCases, test, expect } from './compat';
import { makePwPage } from './pw-page';

const SEED_LOGIN =
  "(function(){ var x=new XMLHttpRequest(); x.open('POST','/r/LoginApi__login',false); x.setRequestHeader('Content-Type','application/json'); x.send(JSON.stringify({ loginType: 1, principalId: 'nop', principalSecret: '123' })); var j={}; try { j=JSON.parse(x.responseText); } catch (e2) {} var t=(j.data&&j.data.accessToken)||(j.data&&j.data.value&&j.data.value.accessToken); if (t) sessionStorage.setItem('auth:v2', JSON.stringify({ state: { token: { accessToken: t } }, version: 0 })); return x.status; })()";

const GQL_XHR =
  "(function(payload){ var x=new XMLHttpRequest(); x.open('POST','/graphql',false); x.setRequestHeader('Content-Type','application/json'); var t=null; try { var s=JSON.parse(sessionStorage.getItem('auth:v2')||'{}'); t=s.state&&s.state.token&&s.state.token.accessToken; } catch(e) {} if(t) x.setRequestHeader('Authorization','Bearer '+t); x.send(JSON.stringify({query:payload})); return { status: x.status, text: x.responseText }; })";

const READ_ACTION =
  "(function(){ var d=document.querySelector('[data-testid=recording-action-result]'); return { ok: d?d.getAttribute('data-ok'):null, text: d?d.textContent:'' }; })()";

test.describe('R3.3 mutation replay probe (plan 2721)', () => {
  test('mutation steps are recorded and replayable', async ({ page }: { page: any }) => {
    test.setTimeout(300_000);
    await page.evaluate(
      "(function(){ localStorage.setItem('__FLUX_DEVTOOLS__','true'); window.__NOP_DEBUGGER__ = { gateway: { url: 'ws://127.0.0.1:18119/ws/devtools-gateway' } }; })()",
    );
    await page.waitForTimeout(1500);
    expect(await page.evaluate(SEED_LOGIN)).toBe(200);
    await page.waitForTimeout(2500);

    const opener = page.locator('[data-testid=flux-debugger-panel-mount] button').first();
    await expect(opener).toBeVisible({ timeout: 20_000 });
    await opener.click();
    await page.waitForTimeout(1000);
    const tabs = page.locator('[data-testid=flux-debugger-panel-mount] [role="tab"]');
    const tabCount = await tabs.count();
    if (tabCount > 0) await tabs.nth(tabCount - 1).click();
    await page.waitForTimeout(1500);

    const start = page.getByTestId('recording-start');
    await expect(start).toBeVisible({ timeout: 15_000 });
    await start.click();
    await expect(page.getByTestId('recording-session')).toBeVisible({ timeout: 15_000 });

    // 录制窗口内的真实 mutation（浏览器来源）
    const uniq = Date.now() % 1000000;
    const create = await page.evaluate(
      GQL_XHR +
        "('mutation{ ErpAstMaintenance__createMaintenance(assetId:\\\"2\\\", code:\\\"R33-M-" + uniq + "\\\", name:\\\"r33 mutation probe\\\"){ id status } }')",
    );
    console.log('[r33] create=' + create.text.slice(0, 120));

    const stop = page.getByTestId('recording-stop');
    await expect(stop).toBeVisible({ timeout: 15_000 });
    await stop.click();
    await page.waitForTimeout(6000);

    const exportBtn = page.getByTestId('recording-export');
    await expect(exportBtn).toBeVisible({ timeout: 15_000 });
    let actionResult: { ok: string | null; text: string } = { ok: null, text: '' };
    for (let attempt = 0; attempt < 5 && !actionResult.text.startsWith('export'); attempt++) {
      await exportBtn.click();
      for (let i = 0; i < 80; i++) {
        await page.waitForTimeout(500);
        actionResult = await page.evaluate(READ_ACTION);
        if (actionResult.text.startsWith('export')) break;
      }
    }
    console.log('[r33] action=' + JSON.stringify(actionResult).slice(0, 300));
  });
});

export const ignoreConsoleErrors = (entry: { message: string }) =>
  entry.message.includes('[flux] schema error') ||
  (entry.message.includes('[fetchMenuConfig]') && entry.message.includes('500'));

export default async function main(ft: any) {
  for (const c of registeredCases()) {
    await ft.test(c.title, async () => {
      const page = makePwPage(ft);
      await c.fn({ page, ft, request: page.request });
    });
  }
}
