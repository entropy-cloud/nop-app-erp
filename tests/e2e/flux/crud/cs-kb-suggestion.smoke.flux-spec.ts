// feat: [CS-KB-007]
// tc: TC-CS-0001
import { test, expect, loginAndNavigate } from '../../flux/crud-helper';
import { getEngine } from '../../flux/pages';
import { RestClient } from '../../flux/rest-client';

test.describe('CS ticket KB suggestion smoke', () => {
  test('add form refreshes suggestForTicket and renders the matching article', async ({ page }) => {
    await loginAndNavigate(page, '/ErpCsTicket-main');

    // Deterministic discriminator: create a KB row that must match the typed
    // subject. Without a working data-source refresh the cell can only show its
    // empty/prompt state, so rendering this title proves the RPC fired and the
    // item template bound.
    const rest = new RestClient();
    const code = `E2E-KB-${Date.now()}`;
    const title = `打印机故障排查 ${code}`;
    let kbId: unknown;
    try {
      const kb = await rest.save<any>('ErpCsKnowledgeBase', {
        code,
        title,
        content: 'E2E 知识库建议用例：打印机卡纸与缺纸排查步骤。',
        categoryId: '1',
        isPublished: true,
      });
      kbId = kb?.id;

      const suggest = await rest.callQuery<any[]>('ErpCsKnowledgeBase', 'suggestForTicket', {
        subject: '打印机故障',
        limit: 5,
      });
      expect(
        JSON.stringify(suggest.data ?? []).includes(title),
        `suggestForTicket contract should return the created article; got ${JSON.stringify(suggest.data).slice(0, 500)}`,
      ).toBe(true);

      const engine = getEngine();
      const mainContent = engine.crudContainer(page);
      await mainContent.waitFor({ state: 'visible', timeout: 15_000 });

      const addBtn = engine.addButton(page);
      await addBtn.waitFor({ state: 'visible', timeout: 15_000 });
      await addBtn.click({ force: true });

      const subjectInput = dom.formInput(page, 'subject').first();
      await subjectInput.waitFor({ state: 'visible', timeout: 15_000 });
      await subjectInput.fill('打印机故障');

      // kbSuggestion declares dependsOn:['subject']; typing must refresh it.
      const suggestion = page.getByText(title).first();
      await suggestion.waitFor({ state: 'visible', timeout: 15_000 });
      expect(
        await page.getByRole('button', { name: '采纳并参考' }).first().isVisible(),
        'matched suggestion should render its adopt button',
      ).toBe(true);
    } finally {
      if (kbId != null) {
        await rest.delete('ErpCsKnowledgeBase', kbId as any).catch(() => {});
      }
    }

    // Same RPC contract via the authenticated REST client: a bare in-page
    // fetch carries no Authorization header and the backend answers
    // no-permission (roles=[]) — that is a spec-transport gap, not the
    // business contract under test.
    const endpoint = await page.evaluate(async () => {
      const raw = sessionStorage.getItem('auth:v2') || sessionStorage.getItem('auth:tokens:v1');
      let token: string | null = null;
      if (raw) {
        const parsed = JSON.parse(raw);
        token =
          parsed?.state?.tokens?.accessToken ??
          parsed?.state?.token ??
          parsed?.tokens?.accessToken ??
          parsed?.token ??
          null;
      }
      if (!token) token = localStorage.getItem('nop-token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/r/ErpCsKnowledgeBase__suggestForTicket', {
        method: 'POST',
        headers,
        body: JSON.stringify({ subject: '打印机故障', limit: 5 }),
      });
      return res.status;
    });
    expect(endpoint, 'suggestForTicket RPC endpoint should respond 200').toBe(200);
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
