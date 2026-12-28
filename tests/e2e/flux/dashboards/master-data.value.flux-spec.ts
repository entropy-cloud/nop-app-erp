// feat: [MD-DASHBOARD-001]
// tc: TC-MD-0002
import { test, expect, loginAndNavigate } from '../../flux/runtime';
import { assertDashboardKpiValues } from './_helper';
import { GraphQLClient } from '../../flux/pages';
import { createViaSave, deleteById } from '../business-actions/_helper';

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

// 隔离修复（audit 2026-07-29-1430-arm-ma5 P2-MA5-005）：258 个 E2E spec 共享一个 H2 库，其它 spec
// 的「无 SKU 物料 / 无价格 SKU」测试数据会让旧的「空集 = 种子基线」断言在脏库下误报。改为自包含
// 功能断言（自建探针 → 断言预警命中 → finally 清理），与 assertDashboardKpiDelta 的写后读范式一致，
// 对共享库污染免疫；种子数据质量本身仍由 fresh-DB 全量回归门承载（known-good-baselines）。
test.describe('master-data dashboard alerts (self-contained, shared-DB immune)', () => {
  test('findMaterialWithoutSkuAlert flags a SKU-less material it creates', async ({ page }) => {
    await loginAndNavigate(page, '/md-dashboard-main');

    const suffix = String(Date.now()).slice(-6);
    const uom = await createViaSave(page, 'ErpMdUoM',
      { code: `E2E-MD-UOM-${suffix}`, name: 'e2e alert probe uom' }, 'id');
    const material = await createViaSave(page, 'ErpMdMaterial',
      { code: `E2E-MD-NOSKU-${suffix}`, name: 'e2e alert probe material', materialType: 'GOODS', uoMId: uom.id, status: 'ACTIVE' },
      'id code');

    try {
      const json: any = await new GraphQLClient(page).raw('{ ErpMdDashboard__findMaterialWithoutSkuAlert }');
      const list = json?.data?.ErpMdDashboard__findMaterialWithoutSkuAlert;
      expect(Array.isArray(list), 'alert should be a list').toBe(true);
      expect(
        list.some((m: any) => m.materialCode === material.code),
        'alert must flag the SKU-less probe material',
      ).toBe(true);
    } finally {
      await deleteById(page, 'ErpMdMaterial', material.id);
      await deleteById(page, 'ErpMdUoM', uom.id);
    }
  });

  test('findSkuWithoutPriceAlert flags a price-less SKU it creates', async ({ page }) => {
    await loginAndNavigate(page, '/md-dashboard-main');

    const suffix = String(Date.now()).slice(-6);
    const uom = await createViaSave(page, 'ErpMdUoM',
      { code: `E2E-MD-UOM-${suffix}`, name: 'e2e alert probe uom' }, 'id');
    const material = await createViaSave(page, 'ErpMdMaterial',
      { code: `E2E-MD-NOPRICE-${suffix}`, name: 'e2e alert probe material', materialType: 'GOODS', uoMId: uom.id, status: 'ACTIVE' },
      'id code');
    const sku = await createViaSave(page, 'ErpMdMaterialSku',
      { skuCode: `E2E-MD-SKUP-${suffix}`, barcode: `690${suffix.padStart(10, '0')}`, materialId: material.id, uoMId: uom.id },
      'id skuCode');

    try {
      const json: any = await new GraphQLClient(page).raw('{ ErpMdDashboard__findSkuWithoutPriceAlert }');
      const list = json?.data?.ErpMdDashboard__findSkuWithoutPriceAlert;
      expect(Array.isArray(list), 'alert should be a list').toBe(true);
      expect(
        list.some((s: any) => s.skuCode === sku.skuCode),
        'alert must flag the price-less probe SKU',
      ).toBe(true);
    } finally {
      await deleteById(page, 'ErpMdMaterialSku', sku.id);
      await deleteById(page, 'ErpMdMaterial', material.id);
      await deleteById(page, 'ErpMdUoM', uom.id);
    }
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
