// feat: [AST-CARD-005]
// tc: TC-AST-0013
import { assertReportRenderedWithValue } from './_helper';

// ast-disposal: E2E seeded DB carries 2 frozen disposal rows
// (app-erp-all/_vfs/_init-data/erp_ast_disposal.csv: DSP-2026-001 SOLD 500.00
// 2026-07-10 DRAFT / DSP-2026-002 SCRAPPED 0 2026-07-12 CANCELLED, added by
// plan 2026-09-01-2255-1 M1.2c). buildAssetDisposalDetailDataset applies no
// filter for an empty date range (ErpAstReportBizModel.loadDisposals), so the
// zero-param render includes both rows — verified live against the seeded
// runner (plan 2026-09-03-0400-3 M2.3 Phase 2). The tokens below assert row
// identity + amounts + statuses so an empty/zero render FAILS (upgraded from
// the title-only structural token registered as the M1.2c Deferred successor:
// "ast-disposal gains E2E seed data" → numeric tokens).
assertReportRenderedWithValue({
  reportLabel: 'ast-disposal',
  route: '/asset-disposal-detail',
  query: 'query($reportName:String!,$startDate:String,$endDate:String){ ErpAstReport__renderHtml(reportName:$reportName,data:{startDate:$startDate,endDate:$endDate}) }',
  variables: { reportName: 'asset-disposal-detail' },
  responseKey: 'ErpAstReport__renderHtml',
  expectedTokens: [
    'DSP-2026-001',
    'DSP-2026-002',
    '500.00',
    '2026-07-10',
    '2026-07-12',
    'SOLD',
    'SCRAPPED',
    'DRAFT',
    'CANCELLED',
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
