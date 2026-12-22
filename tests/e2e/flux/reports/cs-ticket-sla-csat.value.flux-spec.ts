// feat: [CS-CSAT-002]
// tc: TC-CS-0004
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'cs-ticket-sla-csat-summary',
  route: '/ticket-sla-csat-summary',
  query: 'query($reportName:String!,$ticketType:String){ ErpCsReport__renderHtml(reportName:$reportName,data:{ticketType:$ticketType}) }',
  variables: { reportName: 'ticket-sla-csat-summary', ticketType: '1' },
  responseKey: 'ErpCsReport__renderHtml',
  expectedTokens: ['工单 SLA/CSAT 综合统计表', '投诉', '5.00', '9.00'],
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
