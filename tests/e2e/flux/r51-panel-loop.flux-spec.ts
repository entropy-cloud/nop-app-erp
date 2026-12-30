// R5.1（nop-entropy plan 2729）：真实页面新控件闭环——export 后 bundleDir 可见、
// 回放按钮发起 ReplayDriver__replay、状态条/gaps 区渲染。
// 测试代码零 record.* RPC（与 R3.1 口径一致）：全部经真实页面控件。
import { registeredCases, test, expect } from './compat';
import { makePwPage } from './pw-page';

const SEED_LOGIN =
  "(function(){ var x=new XMLHttpRequest(); x.open('POST','/r/LoginApi__login',false); x.setRequestHeader('Content-Type','application/json'); x.send(JSON.stringify({ loginType: 1, principalId: 'nop', principalSecret: '123' })); var j={}; try { j=JSON.parse(x.responseText); } catch (e2) {} var t=(j.data&&j.data.accessToken)||(j.data&&j.data.value&&j.data.value.accessToken); if (t) sessionStorage.setItem('auth:v2', JSON.stringify({ state: { token: { accessToken: t } }, version: 0 })); return x.status; })()";

const READ = (sel: string) =>
  `(function(){ var d=document.querySelector('[data-testid=${sel}]'); return d ? d.textContent : null; })()`;

test.describe('R5.1 panel minimal loop (plan 2729)', () => {
  test('export -> bundleDir visible -> replay -> result', async ({ page }: { page: any }) => {
    await page.evaluate(
      "(function(){ localStorage.setItem('__FLUX_DEVTOOLS__','true'); window.__NOP_DEBUGGER__ = { gateway: { url: 'ws://127.0.0.1:18119/ws/devtools-gateway' } }; })()",
    );
    await page.waitForTimeout(1500);
    const status = await page.evaluate(SEED_LOGIN);
    expect(status).toBe(200);
    await page.waitForTimeout(2500);
    // shell 内登录（真实表单）
    const userInput = page.locator('input[name="username"]').first();
    if ((await userInput.count()) > 0) {
      await userInput.fill('nop');
      await page.locator('input[name="password"]').first().fill('123');
      const loginBtn = page.locator('button[type="submit"]').first();
      if ((await loginBtn.count()) > 0) await loginBtn.click();
      await page.waitForTimeout(2000);
    }
    await page.waitForTimeout(2000);
    // shell 登录等待（hash 离开 login）
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(500);
      const h = await page.evaluate('(function(){ return location.hash; })()');
      if (!String(h).includes('login')) break;
    }
    // 打开调试器浮窗（挂载后默认收起）+ 激活 recording tab（最后一个）
    const opener = page.locator('[data-testid=flux-debugger-panel-mount] button').first();
    await opener.waitFor({ state: 'visible', timeout: 20000 });
    await opener.click();
    await page.waitForTimeout(1000);
    const tabs = page.locator('[data-testid=flux-debugger-panel-mount] [role="tab"]');
    const tabCount = await tabs.count();
    if (tabCount > 0) await tabs.nth(tabCount - 1).click();
    await page.waitForTimeout(1500);
    // start 录制（真实控件）
    const startBtn = page.locator('[data-testid=recording-start]').first();
    await startBtn.click();
    await page.waitForTimeout(1500);
    // stop 录制（真实控件）——export 需要 SEALED 状态
    const stopBtn = page.locator('[data-testid=recording-stop]').first();
    await stopBtn.click();
    await page.waitForTimeout(1500);
    // export（真实控件，重试至成功）
    const exportBtn = page.locator('[data-testid=recording-export]').first();
    let exported = false;
    for (let attempt = 0; attempt < 3 && !exported; attempt++) {
      await exportBtn.click();
      await page.waitForTimeout(2500);
      const dirText = await page.evaluate(READ('recording-bundle-dir'));
      if (dirText && String(dirText).includes('bundleDir')) exported = true;
    }
    if (!exported) {
      const diag = await page.evaluate("(function(){ var a=document.querySelector('[data-testid=recording-action-result]'); var b=document.querySelector('[data-testid=recording-bundle-dir]'); var c=document.querySelector('[data-testid=recording-status-bar]'); return { action: a?a.textContent:null, ok: a?a.getAttribute('data-ok'):null, dir: b?b.textContent:null, status: c?c.textContent:null }; })()");
      console.log('[r51-diag] ' + JSON.stringify(diag));
    }
    expect(exported).toBe(true);
    // bundleDir 可见 + 回放按钮存在
    const dirText = await page.evaluate(READ('recording-bundle-dir'));
    expect(String(dirText)).toContain('bundleDir');
    const replayCount = await page.locator('[data-testid=recording-replay]').count();
    expect(replayCount).toBeGreaterThan(0);
    // 发起回放（真实页面按钮 → GraphQL ReplayDriver__replay）
    await page.locator('[data-testid=recording-replay]').first().click();
    let replayText = '';
    for (let i = 0; i < 30; i++) {
      await page.waitForTimeout(1000);
      replayText = (await page.evaluate(READ('recording-replay-result'))) || '';
      if (replayText.length > 0) break;
    }
    expect(replayText.length).toBeGreaterThan(0);
    // 状态条/gaps 区渲染
    const gaps = await page.evaluate(READ('recording-capture-gaps'));
    expect(String(gaps)).toContain('capture gaps');
    console.log('[r51] replay=' + replayText.slice(0, 120) + ' gaps=' + String(gaps).slice(0, 80));
  });
});

export const ignoreConsoleErrors = (entry: { message: string }) =>
  entry.message.includes('[flux] schema error') ||
  entry.message.includes('authCascadeUp');

export default async function main(ft: any) {
  for (const c of registeredCases()) {
    await ft.test(c.title, async () => {
      const page = makePwPage(ft);
      await c.fn({ page, ft, request: page.request });
    });
  }
}
