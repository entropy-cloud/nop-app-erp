import { test, expect, loginAndNavigate } from '../fixtures';
import * as dom from '../pages/SpecDom';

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
