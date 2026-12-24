// feat: [QA-DASHBOARD-001]
// tc: TC-QA-0003
import { assertDashboardKpiValues } from './_helper';

assertDashboardKpiValues({
  domain: 'quality',
  route: '/qa-dashboard-main',
  query: 'query($startDate:String,$endDate:String){ ErpQaDashboard__getDashboardKpi(startDate:$startDate,endDate:$endDate) }',
  variables: { startDate: '2026-07-01', endDate: '2026-07-31' },
  responseKey: 'ErpQaDashboard__getDashboardKpi',
  expected: {
    inspectionCount: 3,
    passRate: 0.6666666666666666,
    rejectedCount: 1,
    openNcrCount: 3,
  },
});

assertDashboardKpiValues({
  domain: 'quality-spc-warning',
  route: '/qa-dashboard-main',
  query: 'query{ ErpQaDashboard__getSpcOutOfControlWarning }',
  variables: {},
  responseKey: 'ErpQaDashboard__getSpcOutOfControlWarning',
  expected: { outOfControlChartCount: 1, inadequateCapabilityCount: 1, openSpcNcrCount: 1 },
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
