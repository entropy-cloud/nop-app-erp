import { runAmisFormWrite } from '../../flux/crud-helper';

runAmisFormWrite({
  entityName: 'ErpMdPartner',
  route: '/ErpMdPartner-main',
  textFields: {
    code: `AMIS-PARTNER-${Date.now()}`,
    name: 'AMIS Form Write Partner',
    status: true,
  },
  dictFields: [
    { label: ['partnerType'], option: ['客户', 'CUSTOMER', 'Customer'] },
  ],
  editTextField: { name: 'name', value: 'AMIS Form Write UPDATED' },
  verifySelection: 'id',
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
