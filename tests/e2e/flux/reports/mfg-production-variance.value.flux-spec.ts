// feat: [MFG-VARIANCE-002]
// tc: TC-MFG-0016
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'mfg-production-variance',
  route: '/production-variance-report',
  query: 'query($reportName:String!){ ErpMfgReport__renderHtml(reportName:$reportName) }',
  variables: { reportName: 'production-variance-report' },
  responseKey: 'ErpMfgReport__renderHtml',
  expectedTokens: ['生产差异分析表', 'WO-2026-001', '6000.00', '6300.00', '300.00'],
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
