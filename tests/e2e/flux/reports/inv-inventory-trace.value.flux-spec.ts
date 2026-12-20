// feat: [INV-TRACE-006]
// tc: TC-INV-0012

import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'inv-inventory-trace',
  route: '/inventory-trace-report',
  query: 'query($reportName:String!,$moveId:String){ ErpInvReport__renderHtml(reportName:$reportName,data:{moveId:$moveId}) }',
  variables: { reportName: 'inventory-trace-report', moveId: '1' },
  responseKey: 'ErpInvReport__renderHtml',
  expectedTokens: ['库存追溯链可视化报表', 'MV-2026-001', '100.00'],
});

import { registeredCases, isCaseSkipped } from '../../flux/compat';
import { makePwPage } from '../../flux/pw-page';

// Host pages carry flux schema diagnostics (unknown-property collapsable /
// onEvent / mode:"vertical" ...) logged as console.error by the strict
// validation reporter — these are page-content noise, not spec failures.
export const ignoreConsoleErrors = (entry: { message: string }) =>
  entry.message.includes('[flux] schema error');

export default async function main(ft: any) {
  for (const c of registeredCases()) {
    if (isCaseSkipped(c)) continue;
    await ft.test(c.title, async () => {
      const page = makePwPage(ft);
      await c.fn({ page, ft, request: page.request });
    });
  }
}
