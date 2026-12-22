// feat: [PRJ-TIMESHEET-008]
// tc: TC-PRJ-0009
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'prj-timesheet',
  route: '/timesheet-detail',
  query: 'query($reportName:String!,$projectId:String,$startDate:String,$endDate:String){ ErpPrjReport__renderHtml(reportName:$reportName,data:{projectId:$projectId,startDate:$startDate,endDate:$endDate}) }',
  variables: { reportName: 'timesheet-detail' },
  responseKey: 'ErpPrjReport__renderHtml',
  expectedTokens: ['工时明细表', '800.00', '8.00'],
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
