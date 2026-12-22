// feat: [AST-DEPRECIATION-001]
// tc: TC-AST-0011
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'ast-depreciation',
  route: '/asset-depreciation-detail',
  query: 'query($reportName:String!){ ErpAstReport__renderHtml(reportName:$reportName) }',
  variables: { reportName: 'asset-depreciation-detail' },
  responseKey: 'ErpAstReport__renderHtml',
  expectedTokens: ['资产折旧明细表', '120000.00', '6000.00', '2000.00', '114000.00'],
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
