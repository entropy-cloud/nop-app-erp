// feat: [MD-DASHBOARD-001]
// tc: TC-MD-0002
import { test, expect, loginAndNavigate } from '../../flux/runtime';
import { assertDashboardKpiValues } from './_helper';
import { GraphQLClient } from '../../flux/pages';

assertDashboardKpiValues({
  domain: 'master-data',
  route: '/md-dashboard-main',
  query: '{ ErpMdDashboard__getDashboardKpi }',
  variables: {},
  responseKey: 'ErpMdDashboard__getDashboardKpi',
  expected: {
    materialCount: 4,
    customerCount: 2,
    vendorCount: 2,
    inactiveMaterialCount: 0,
    inactivePartnerCount: 0,
  },
});

test.describe('master-data dashboard alerts empty-set', () => {
  test('findMaterialWithoutSkuAlert returns empty list (seed: all materials have SKU)', async ({ page }) => {
    await loginAndNavigate(page, '/md-dashboard-main');

    const json: any = await new GraphQLClient(page).raw('{ ErpMdDashboard__findMaterialWithoutSkuAlert }');
    const list = json?.data?.ErpMdDashboard__findMaterialWithoutSkuAlert;
    expect(Array.isArray(list), 'alert should be a list').toBe(true);
    expect(list.length, 'no material without SKU in seed baseline').toBe(0);
  });

  test('findSkuWithoutPriceAlert returns empty list (seed: all SKUs have purchase price)', async ({ page }) => {
    await loginAndNavigate(page, '/md-dashboard-main');

    const json2: any = await new GraphQLClient(page).raw('{ ErpMdDashboard__findSkuWithoutPriceAlert }');
    const list = json2?.data?.ErpMdDashboard__findSkuWithoutPriceAlert;
    expect(Array.isArray(list), 'alert should be a list').toBe(true);
    expect(list.length, 'no SKU without price in seed baseline').toBe(0);
  });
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
