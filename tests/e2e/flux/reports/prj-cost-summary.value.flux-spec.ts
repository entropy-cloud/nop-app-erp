// feat: [PRJ-COST-002]
// tc: TC-PRJ-0007
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'prj-cost-summary',
  route: '/project-cost-summary',
  query: 'query($reportName:String!){ ErpPrjReport__renderHtml(reportName:$reportName) }',
  variables: { reportName: 'project-cost-summary' },
  responseKey: 'ErpPrjReport__renderHtml',
  expectedTokens: ['项目成本汇总表', '50000.00', '30000.00', '60.00%'],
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
