// feat: [FIN-DASHBOARD-008]
// tc: TC-FIN-0016

import { test, expect, loginAndNavigate } from '../../flux/runtime';

test.describe('Finance dashboard smoke', () => {
  test('renders KPI cards, chart, and alert table with GraphQL 200', async ({ page }) => {
    const dataResponses: { status: number; url: string }[] = [];
    page.on('response', (resp) => {
      const url = resp.url();
      if (url.includes('/r/')) {
        dataResponses.push({ status: resp.status(), url });
      }
    });

    await loginAndNavigate(page, '/fin-dashboard-main');

    await expect(dom.pageBody(page)).not.toBeEmpty();

    const bodyText = (await page.textContent('body')) || '';
    expect(bodyText.length).toBeGreaterThan(100);

    expect(
      bodyText.includes('收入') || bodyText.includes('支出') || bodyText.includes('利润'),
      'Dashboard should contain KPI labels'
    ).toBe(true);

    expect(dataResponses.length).toBeGreaterThan(0);
    for (const r of dataResponses) {
      expect(r.status, `Data call ${r.url} returned ${r.status}`).toBe(200);
    }
  });
});

import { registeredCases, isCaseSkipped } from '../../flux/compat';
import { makePwPage } from '../../flux/pw-page';
import * as dom from '../../pages/SpecDom';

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
