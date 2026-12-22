// feat: [CRM-LEAD-003]
// tc: TC-CRM-0001
import { assertCrudListValues } from '../../flux/crud-helper';

assertCrudListValues({
  entityName: 'ErpCrmLead',
  route: '/ErpCrmLead-main',
  expectedCount: 2,
  expectedTokens: ['LEAD-2026-001', 'OPPORTUNITY'],
  fields: 'id code leadType',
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
