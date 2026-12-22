// feat: [CRM-FORECAST-006]
// tc: TC-CRM-0005
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'crm-forecast-accuracy',
  route: '/forecast-accuracy',
  query: 'query($reportName:String!,$forecastId:String){ ErpCrmReport__renderHtml(reportName:$reportName,data:{forecastId:$forecastId}) }',
  variables: { reportName: 'forecast-accuracy', forecastId: '1' },
  responseKey: 'ErpCrmReport__renderHtml',
  expectedTokens: ['销售预测准确率表', '50000.00', '45000.00', '80000.00', '63000.00'],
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
