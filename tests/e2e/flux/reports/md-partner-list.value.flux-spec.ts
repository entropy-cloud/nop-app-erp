// feat: [MD-PARTY-008]
// tc: TC-MD-0009
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'md-partner-list',
  route: '/partner-list',
  query: 'query($reportName:String!){ ErpMdReport__renderHtml(reportName:$reportName) }',
  variables: { reportName: 'partner-list' },
  responseKey: 'ErpMdReport__renderHtml',
  expectedTokens: [
    '往来单位清单',
    'CUST-001',
    'CUST-002',
    'SUP-001',
    'SUP-002',
    'CUSTOMER',
    'SUPPLIER',
    '500000.00',
    '300000.00',
    'ACTIVE',
  ],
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
