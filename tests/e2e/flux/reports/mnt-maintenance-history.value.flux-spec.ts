// feat: [MNT-EQUIPMENT-001]
// tc: TC-MNT-0010
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'mnt-maintenance-history',
  route: '/maintenance-history',
  query: 'query($reportName:String!){ ErpMntReport__renderHtml(reportName:$reportName) }',
  variables: { reportName: 'maintenance-history' },
  responseKey: 'ErpMntReport__renderHtml',
  expectedTokens: ['维护历史表', 'VIS-2026-001', '120.00', '90.00'],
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
