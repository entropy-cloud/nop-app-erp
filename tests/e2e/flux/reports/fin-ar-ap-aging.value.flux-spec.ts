// feat: [FIN-RECON-003]
// tc: TC-FIN-0022

import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'fin-ar-ap-aging',
  route: '/ar-ap-aging',
  query: 'query($reportName:String!,$asOfDate:String){ ErpFinReport__renderHtml(reportName:$reportName,data:{asOfDate:$asOfDate}) }',
  variables: { reportName: 'ar-ap-aging', asOfDate: '2026-07-08' },
  responseKey: 'ErpFinReport__renderHtml',
  expectedTokens: ['应收应付账龄分析表', '未核销余额合计'],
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
