// feat: [MFG-VARIANCE-002]
// tc: TC-MFG-0014
import { test } from "../../flux/runtime";
import { assertReportRenderedWithValue } from './_helper';

test.setTimeout(120_000);

assertReportRenderedWithValue({
  reportLabel: 'mfg-forecast-variance',
  route: '/forecast-variance-report',
  query: 'query($reportName:String!){ ErpMfgReport__renderHtml(reportName:$reportName) }',
  variables: { reportName: 'forecast-variance-report' },
  responseKey: 'ErpMfgReport__renderHtml',
  expectedTokens: ['需求预测差异分析表', '200.00', '180.00', '-20.00'],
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
