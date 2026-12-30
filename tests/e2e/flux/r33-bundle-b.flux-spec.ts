// R3.3（nop-entropy plan 2721）Bundle B：缺陷态（ffe329fc3 reverted）录制。
// record.start/stop/export 由真实页面 debugger 控件触发；业务生命周期（seed PENDING
// 期次行 + 维修单全生命周期 + post）经页内 XHR（浏览器来源请求）。
import { registeredCases, test, expect } from './compat';
import { makePwPage } from './pw-page';
import { bootTraceEvidence, runGqlTrace } from './trace-evidence';

const SEED_LOGIN =
  "(function(){ var x=new XMLHttpRequest(); x.open('POST','/r/LoginApi__login',false); x.setRequestHeader('Content-Type','application/json'); x.send(JSON.stringify({ loginType: 1, principalId: 'nop', principalSecret: '123' })); var j={}; try { j=JSON.parse(x.responseText); } catch (e2) {} var t=(j.data&&j.data.accessToken)||(j.data&&j.data.value&&j.data.value.accessToken); if (t) sessionStorage.setItem('auth:v2', JSON.stringify({ state: { token: { accessToken: t } }, version: 0 })); return x.status; })()";

// payload 经 window.__r33q 传入（JSON.stringify 注入，无引号转义问题）
const GQL_XHR_BODY =
  "(function(){ var x=new XMLHttpRequest(); x.open('POST','/graphql',false); x.setRequestHeader('Content-Type','application/json'); var t=null; try { var s=JSON.parse(sessionStorage.getItem('auth:v2')||'{}'); t=s.state&&s.state.token&&s.state.token.accessToken; } catch(e) {} if(t) x.setRequestHeader('Authorization','Bearer '+t); x.send(JSON.stringify({query:window.__r33q})); return x.responseText; })()";

const READ_ACTION =
  "(function(){ var d=document.querySelector('[data-testid=recording-action-result]'); return { ok: d?d.getAttribute('data-ok'):null, text: d?d.textContent:'' }; })()";

test.describe('R3.3 Bundle B defect-state recording (plan 2721)', () => {
  test('record capitalization-maintenance post on reverted build', async ({ page }: { page: any }) => {
    test.setTimeout(300_000);
    await page.evaluate(
      "(function(){ localStorage.setItem('__FLUX_DEVTOOLS__','true'); window.__NOP_DEBUGGER__ = { gateway: { url: 'ws://127.0.0.1:18119/ws/devtools-gateway' } }; })()",
    );
    await page.waitForTimeout(1500);
    expect(await page.evaluate(SEED_LOGIN)).toBe(200);
    await page.waitForTimeout(2500);

    await bootTraceEvidence(page);
    const runGql = async (query: string, op?: string) => await runGqlTrace(page, query, op);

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

    // seed：资产 2 的 PENDING 期次行——必须与 recalc 再生区间（当前月口径）重叠，
    // 否则 WI20 式期次避让会静默绕过 UK 撞键（plan 2721 实验结论）
    const now = new Date();
    const ym = (offset: number) => {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    };
    for (const period of [ym(0), ym(1), ym(2)]) {
      const r = await runGql(
        `mutation{ ErpAstDepreciationSchedule__save(data:{assetId:"2", period:"${period}", status:"PENDING", plannedAmount:1000, orgId:"1"}){ id } }`,
      );
      console.log('[r33a] seed ' + period + '=' + r.slice(0, 80));
    }

    // 维修单全生命周期（唯一 code）
    const code = 'R33-B-' + (Date.now() % 1000000);
    const create = await runGql(
      `mutation{ ErpAstMaintenance__createMaintenance(assetId:"2", code:"${code}", name:"r33 bundle a probe"){ id status } }`,
    );
    console.log('[r33a] create=' + create.slice(0, 120));
    const idMatch = create.match(/"id":"(\d+)"/);
    const mntId = idMatch ? idMatch[1] : '';

    for (const op of ['submit', 'startWork']) {
      const r = await runGql(`mutation{ ErpAstMaintenance__${op}(id:"${mntId}"){ id status } }`);
      console.log('[r33a] ' + op + '=' + r.slice(0, 80));
    }
    for (const [t, a] of [['LABOR', '15000'], ['SPARE_PART', '10000']] as Array<[string, string]>) {
      const r = await runGql(
        `mutation{ ErpAstMaintenanceCost__save(data:{maintenanceId:"${mntId}", orgId:"1", costType:"${t}", amount:${a}, businessDate:"2026-07-15", currencyId:"1"}){ id } }`,
      );
      console.log('[r33a] cost ' + t + '=' + r.slice(0, 80));
    }
    console.log('[r33a] completeWork=' + (await runGql(`mutation{ ErpAstMaintenance__completeWork(id:"${mntId}"){ id status } }`)).slice(0, 80));
    console.log('[r33a] decide=' + (await runGql(`mutation{ ErpAstMaintenance__decideTreatment(id:"${mntId}", treatment:"CAPITALIZE", capitalizedAmount:25000){ id status treatment } }`)).slice(0, 100));
    console.log('[r33a] approve=' + (await runGql(`mutation{ ErpAstMaintenance__approve(id:"${mntId}"){ id status } }`)).slice(0, 80));
    console.log('[r33a] POST=' + (await runGql(`mutation{ ErpAstMaintenance__post(id:"${mntId}"){ id status posted } }`)).slice(0, 200));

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
    console.log('[r33a] action=' + JSON.stringify(actionResult).slice(0, 300));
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
