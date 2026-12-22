// feat: [MNT-EQUIPMENT-001]
// tc: TC-MNT-0006
import { runCrudWriteCycle } from '../../flux/crud-helper';

runCrudWriteCycle({
  entityName: 'ErpMntEquipmentCategory',
  route: '/ErpMntEquipmentCategory-main',
  fields: { name: 'E2E Write Cycle Equipment Category' },
  editField: { name: 'name', value: 'E2E Write Cycle Category UPDATED' },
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
