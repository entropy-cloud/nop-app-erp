// feat: [QA-STATE-003]
// tc: TC-QA-0011
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'qa-ncr-capa',
  route: '/ncr-capa-summary',
  query: 'query($reportName:String!,$startDate:String,$endDate:String){ ErpQaReport__renderHtml(reportName:$reportName,data:{startDate:$startDate,endDate:$endDate}) }',
  variables: { reportName: 'ncr-capa-summary' },
  responseKey: 'ErpQaReport__renderHtml',
  expectedTokens: ['NCR-CAPA 统计表', 'HIGH', 'NORMAL'],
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
