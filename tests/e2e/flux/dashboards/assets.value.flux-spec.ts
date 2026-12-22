// feat: [AST-CARD-005]
// tc: TC-AST-0004
import { assertDashboardKpiValues } from './_helper';

assertDashboardKpiValues({
  domain: 'assets',
  route: '/ast-dashboard-main',
  query: 'query($periodId:String){ ErpAstDashboard__getDashboardKpi(periodId:$periodId) }',
  variables: { periodId: '2026-07' },
  responseKey: 'ErpAstDashboard__getDashboardKpi',
  expected: {
    originalValue: 135000,
    accumulatedDepreciation: 6000,
    netBookValue: 129000,
    periodDepreciation: 2000,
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
