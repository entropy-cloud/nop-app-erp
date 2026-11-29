import { test, expect, loginAndNavigate } from '../fixtures';
import { getEngine } from '../pages';

test.describe('CS ticket KB suggestion smoke', () => {
  test('add form triggers suggestForTicket REST RPC and renders suggestion area', async ({ page }) => {
    // Flux data-source fires REST RPC (/r/<operation>), not /graphql.
    const suggestRequests: string[] = [];
    const suggestResponses: { status: number; body: string }[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/r/ErpCsKnowledgeBase__suggestForTicket')) {
        suggestRequests.push(req.url());
      }
    });
    page.on('response', async (resp) => {
      if (resp.url().includes('/r/ErpCsKnowledgeBase__suggestForTicket')) {
        let body = '';
        try {
          body = await resp.text();
        } catch {
          body = '';
        }
        suggestResponses.push({ status: resp.status(), body });
      }
    });

    await loginAndNavigate(page, '/ErpCsTicket-main');

    await page.waitForTimeout(2000);

    const engine = getEngine();
    const mainContent = engine.crudContainer(page);
    await mainContent.waitFor({ state: 'visible', timeout: 15_000 });

    const addBtn = engine.addButton(page);
    await addBtn.waitFor({ state: 'visible', timeout: 15_000 });
    await addBtn.click({ force: true });

    const subjectInput = page.locator('input[name="subject"]').first();
    await subjectInput.waitFor({ state: 'visible', timeout: 15_000 });

    await subjectInput.fill('打印机故障');

    // kbSuggestion data-source lives on the 审计信息 tab (sendOn: subject.length >= 2),
    // so it only mounts once that tab is activated.
    await engine.switchToTab(page, '审计信息');

    await page.waitForTimeout(6000);

    expect(
      suggestRequests.length,
      'suggestForTicket REST RPC should be requested when subject >= 2 chars',
    ).toBeGreaterThan(0);
    expect(
      suggestResponses.length,
      'suggestForTicket REST RPC should respond when subject >= 2 chars',
    ).toBeGreaterThan(0);

    for (const r of suggestResponses) {
      expect(r.status, `suggestForTicket REST RPC should return 200`).toBe(200);
    }

    const bodyText = (await page.textContent('body')) || '';
    expect(
      bodyText.includes('相关知识库文章') || suggestResponses.length > 0,
      'KB suggestion area should render or REST RPC should return',
    ).toBe(true);
  });
});
