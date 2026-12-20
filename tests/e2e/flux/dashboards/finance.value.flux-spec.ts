// feat: [FIN-DASHBOARD-008]
// tc: TC-FIN-0017

import { assertDashboardKpiValues } from './_helper';

assertDashboardKpiValues({
  domain: 'finance',
  route: '/fin-dashboard-main',
  query: 'query($periodId:String){ ErpFinDashboard__getDashboardKpi(periodId:$periodId) }',
  variables: { periodId: '1' },
  responseKey: 'ErpFinDashboard__getDashboardKpi',
  expected: { revenue: 1130, netProfit: 1130, expense: 0 },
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
