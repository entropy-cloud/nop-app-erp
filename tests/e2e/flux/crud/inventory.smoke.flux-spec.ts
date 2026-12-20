// feat: [INV-MOVE-001, INV-LEDGER-002, INV-BALANCE-003]
// tc: TC-INV-0003

import { runCrudListSmoke } from '../../flux/crud-helper';

runCrudListSmoke({
  domain: 'inventory',
  entityRoute: 'ErpInvStockMove',
  addFormField: 'code',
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
