// feat: [MFG-STATE-003]
// tc: TC-MFG-0012
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'mfg-crp-load',
  route: '/crp-load-report',
  query:
    'query($reportName:String!,$workcenterId:String,$startDate:String,$endDate:String){ ErpMfgReport__renderHtml(reportName:$reportName,data:{workcenterId:$workcenterId,startDate:$startDate,endDate:$endDate}) }',
  variables: {
    reportName: 'crp-load-report',
    workcenterId: '1',
    startDate: '2026-07-15',
    endDate: '2026-07-15',
  },
  responseKey: 'ErpMfgReport__renderHtml',
  expectedTokens: ['CRP 工作中心负荷分析表', 'WC-001', '2026-07-15', '4.00', '8.00', '0.50'],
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
