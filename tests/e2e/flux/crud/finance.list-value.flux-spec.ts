// feat: [FIN-VOUCHER-001, FIN-RECON-003]
// tc: TC-FIN-0015

import { assertCrudListValues } from '../../flux/crud-helper';

assertCrudListValues({
  entityName: 'ErpFinVoucher',
  route: '/ErpFinVoucher-main',
  expectedCount: 4,
  expectedTokens: ['PZ-2026-001', 'TRANSFER'],
  fields: 'id code voucherType',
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
