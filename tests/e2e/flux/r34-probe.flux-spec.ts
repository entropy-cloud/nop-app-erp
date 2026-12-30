import { registeredCases, test, expect } from './compat';
import { makePwPage } from './pw-page';
import { bootTraceEvidence, runGqlTrace } from './trace-evidence';

test.describe('R3.4 traceEvidence probe', () => {
  test('boot + one business XHR produces entry', async ({ page }: { page: any }) => {
    test.setTimeout(120_000);
    expect(await bootTraceEvidence(page)).toBe('booted');
    const seeded = await page.evaluate('JSON.stringify((window.__fluxTraceEvidence||[]).length)');
    console.log('[r34] after boot len=' + seeded);
    const token = await page.evaluate(`(function(){ var x=new XMLHttpRequest(); x.open('POST','/r/LoginApi__login',false); x.setRequestHeader('Content-Type','application/json'); x.send(JSON.stringify({loginType:1,principalId:'nop',principalSecret:'123'})); var j={}; try{j=JSON.parse(x.responseText);}catch(e){} return (j.data&&j.data.accessToken)||''; })()`);
    await page.evaluate(`(function(){ var s=JSON.parse(sessionStorage.getItem('auth:v2')||'{}'); s.state=s.state||{}; s.state.token={accessToken:${JSON.stringify('T')}}; sessionStorage.setItem('auth:v2', JSON.stringify(s)); })()`);
    const r = await runGqlTrace(page, 'query{ ErpAstAsset__findById(id:"2"){ id code } }', 'probe');
    console.log('[r34] probe resp len=' + String(r).length);
    const final = await page.evaluate('JSON.stringify(window.__fluxTraceEvidence||[])');
    console.log('[r34] evidence=' + final.slice(0, 300));
    expect(JSON.parse(final).length).toBeGreaterThan(0);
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
