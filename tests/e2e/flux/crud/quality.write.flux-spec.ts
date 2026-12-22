// feat: [QA-INSPECTION-002]
// tc: TC-QA-0006
import { runCrudWriteCycle } from '../../flux/crud-helper';

runCrudWriteCycle({
  entityName: 'ErpQaRiskRegister',
  route: '/ErpQaRiskRegister-main',
  fields: {
    riskDate: '2026-07-09',
    likelihood: '3',
    severity: '4',
    status: 'OPEN',
  },
  editField: { name: 'status', value: 'MITIGATED' },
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
