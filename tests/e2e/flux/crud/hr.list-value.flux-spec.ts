// feat: [HR-EMPLOYEE-002]
// tc: TC-HR-0002
import { assertCrudListValues } from '../../flux/crud-helper';

assertCrudListValues({
  entityName: 'ErpHrEmployee',
  route: '/ErpHrEmployee-main',
  expectedCount: 2,
  expectedTokens: ['HR-EMP-001', 'HR-EMP-002'],
  fields: 'id code fullName',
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
