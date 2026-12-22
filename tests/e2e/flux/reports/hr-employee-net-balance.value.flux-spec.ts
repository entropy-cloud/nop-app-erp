// feat: [HR-PAYROLL-001]
// tc: TC-HR-0006
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'hr-employee-net-balance',
  route: '/employee-net-balance',
  query: 'query($reportName:String!){ ErpHrReport__renderHtml(reportName:$reportName) }',
  variables: { reportName: 'employee-net-balance' },
  responseKey: 'ErpHrReport__renderHtml',
  expectedTokens: ['员工净余额报表', '张三员工往来', 'Employee owes company', '1000.00', '700.00'],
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
