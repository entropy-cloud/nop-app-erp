// feat: [FIN-REPORT-012]
// tc: TC-FIN-0028
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'fin-cash-flow',
  route: '/cash-flow',
  query: 'query($reportName:String!,$periodId:String){ ErpFinReport__renderHtml(reportName:$reportName,data:{periodId:$periodId}) }',
  variables: { reportName: 'cash-flow-statement', periodId: '1' },
  responseKey: 'ErpFinReport__renderHtml',
  expectedTokens: ['现金流量表', '银行存款', '960.50', 'OUTFLOW'],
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
