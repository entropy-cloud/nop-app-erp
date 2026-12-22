// feat: [SAL-WIZARD-010]
// tc: TC-SAL-0013
import { test, expect, loginAndNavigate } from './_helper';

/**
 * 向导/作业页交互反馈完整性探针（plan 2026-10-06-0355-4 Phase 3）。
 *
 * 空值门断言（disabled 初始态）+ 范式结构断言（messages/i18nEn/min 门在位）。
 * 成功路径（toast + 数据刷新）由 flux-rewired-buttons 的 startTake 全链覆盖
 * （该按钮带 messages.success，翻转断言即成功路径证明）。
 */

test.describe('wizard feedback completeness (plan 2026-10-06-0355-4)', () => {
  test('pda save button disabled until required fields filled', async ({ page }) => {
    await loginAndNavigate(page, '/pda-stock-take');
    const save = page.getByRole('button', { name: /保存盘点行|Save/ });
    await expect(save).toBeVisible({ timeout: 15_000 });
    await expect(save, 'empty fields → save disabled (F-R9 gate)').toBeDisabled();
  });

  // Page-file structural assertions (lead-conversion gate, period-close
  // messages/limit, disposal/pda/stock-flow guards) live in
  // tools/check-e2e-page-structure.mjs: flux-test specs run in-page and
  // cannot read the filesystem.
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
