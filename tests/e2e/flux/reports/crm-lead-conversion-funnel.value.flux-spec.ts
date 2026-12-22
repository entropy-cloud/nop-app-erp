// feat: [CRM-CONVERSION-009]
// tc: TC-CRM-0006
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'crm-lead-conversion-funnel',
  route: '/lead-conversion-funnel',
  query: 'query($reportName:String!){ ErpCrmReport__renderHtml(reportName:$reportName) }',
  variables: { reportName: 'lead-conversion-funnel' },
  responseKey: 'ErpCrmReport__renderHtml',
  expectedTokens: ['线索转化漏斗表', '验证', '报价', '50000.00', '80000.00'],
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
