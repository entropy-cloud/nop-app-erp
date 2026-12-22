// feat: [MNT-EQUIPMENT-001]
// tc: TC-MNT-0008
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'mnt-downtime-summary',
  route: '/downtime-summary',
  query: 'query($reportName:String!,$equipmentId:String,$startDate:String,$endDate:String){ ErpMntReport__renderHtml(reportName:$reportName,data:{equipmentId:$equipmentId,startDate:$startDate,endDate:$endDate}) }',
  variables: { reportName: 'downtime-summary' },
  responseKey: 'ErpMntReport__renderHtml',
  expectedTokens: ['停机统计表', '预防性维护停机', '240.00', '数控机床'],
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
