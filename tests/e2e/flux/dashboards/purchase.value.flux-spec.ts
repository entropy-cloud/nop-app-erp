// feat: [PUR-DASHBOARD-001]
// tc: TC-PUR-0006
import { assertDashboardKpiValues } from './_helper';

assertDashboardKpiValues({
  domain: 'purchase',
  route: '/pur-dashboard-main',
  query: 'query($startDate:String,$endDate:String){ ErpPurDashboard__getDashboardKpi(startDate:$startDate,endDate:$endDate) }',
  variables: { startDate: '2026-07-01', endDate: '2026-07-31' },
  responseKey: 'ErpPurDashboard__getDashboardKpi',
  expected: { purchaseAmount: 850, orderCount: 1 },
});

import { registeredCases, isCaseSkipped } from '../../flux/compat';

test.setTimeout(120_000);

import { makePwPage } from '../../flux/pw-page';
import { test } from "../../flux/runtime";

test.setTimeout(120_000);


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
