// feat: [PRJ-DASHBOARD-001]
// tc: TC-PRJ-0002
import { assertDashboardKpiValues } from './_helper';

assertDashboardKpiValues({
  domain: 'projects',
  route: '/prj-dashboard-main',
  query: 'query{ ErpPrjDashboard__getDashboardKpi }',
  variables: {},
  responseKey: 'ErpPrjDashboard__getDashboardKpi',
  expected: { openProjectCount: 1, totalBudget: 50000, incurredCost: 30000, executionRate: 0.6 },
});

assertDashboardKpiValues({
  domain: 'projects-gross-margin',
  route: '/prj-dashboard-main',
  query: 'query{ ErpPrjDashboard__getProjectGrossMargin }',
  variables: {},
  responseKey: 'ErpPrjDashboard__getProjectGrossMargin',
  expected: {
    projectCount: 1,
    totalRevenue: 50000,
    totalCost: 30000,
    totalGrossProfit: 20000,
    grossMarginPct: 0.4,
  },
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
