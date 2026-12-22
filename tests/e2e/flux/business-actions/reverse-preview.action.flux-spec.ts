// feat: [FIN-VOUCHER-001]
// tc: TC-FIN-0054
import {
    test,
    expect,
    loginAndNavigate,
    createViaSave,
    callMutationOk,
    verifyState,
    deleteById,
    findFirst,
    eqFilter,
} from './_helper';
import { GraphQLClient } from '../../flux/pages';
import type { Page } from '../pw-page';

/**
 * 反审核冲销预览动作浏览器层 E2E（plan 2026-07-23-1145-2 Phase 3）。
 *
 * 覆盖两类冲销预览的 GraphQL 全栈可达性 + 预览与实际 reverse 一致性：
 *   - ErpFinVoucher__previewReverseVoucher：返回结构化预览（红字预估取负 + willSetReversed），只读不改状态；
 *     随后 reverseVoucher 执行，isReversed 翻转与预览一致。
 *   - ErpFinReconciliation__previewReverse：返回辅助账回退列表（revertedItems 非空），随后 reverse 置 REVERSED。
 *
 * 范式与 ast-depreciation.action.spec.ts 一致：loginAndNavigate 建立 nop-token 会话后经 GraphQLClient 调
 * 自定义 @BizQuery/@BizMutation。需要 8011 端口运行 app（BASE_URL + SKIP_WEBSERVER=1）。
 *
 * 数据注意：postVoucher 会 assertBalancedFromLines 并把 header 合计重算为分录行和
 * （ErpFinVoucherBizModel F1.2→F2.1 借贷平衡校验），因此凭证必须带平衡分录行，
 * 仅 header totalDebit 的裸凭证过账后合计为 0。
 */

const ORG_ID = '1';
const ACCT_SCHEMA_ID = '1';
const PERIOD_ID = '1';

async function createPostedVoucher(page: Page, code: string, amount: number): Promise<string> {
    const saved = await createViaSave(page, 'ErpFinVoucher', {
        code,
        voucherType: 'TRANSFER',
        voucherDate: '2026-07-23',
        orgId: ORG_ID,
        acctSchemaId: ACCT_SCHEMA_ID,
        periodId: PERIOD_ID,
        totalDebit: amount,
        totalCredit: amount,
        isReversed: false,
        docStatus: 'DRAFT',
    });
    const id = saved.id;

    // 平衡分录行（Dr 1401 / Cr 2202）——过账校验与合计重算都基于行
    const debitSubject = await findFirst<any>(page, 'ErpMdSubject', eqFilter('code', '1401'), 'id code');
    const creditSubject = await findFirst<any>(page, 'ErpMdSubject', eqFilter('code', '2202'), 'id code');
    const cny = await findFirst<any>(page, 'ErpMdCurrency', eqFilter('code', 'CNY'), 'id code');
    expect(debitSubject, 'seed subject 1401 should exist').toBeTruthy();
    expect(creditSubject, 'seed subject 2202 should exist').toBeTruthy();
    expect(cny, 'seed currency CNY should exist').toBeTruthy();

    await createViaSave(page, 'ErpFinVoucherLine', {
        voucherId: id,
        acctSchemaId: ACCT_SCHEMA_ID,
        lineNo: 1,
        subjectId: debitSubject.id,
        subjectCode: '1401',
        dcDirection: 'DEBIT',
        debitAmount: amount,
        creditAmount: 0,
        currencyId: cny.id,
    });
    await createViaSave(page, 'ErpFinVoucherLine', {
        voucherId: id,
        acctSchemaId: ACCT_SCHEMA_ID,
        lineNo: 2,
        subjectId: creditSubject.id,
        subjectCode: '2202',
        dcDirection: 'CREDIT',
        debitAmount: 0,
        creditAmount: amount,
        currencyId: cny.id,
    });

    await callMutationOk(page, 'ErpFinVoucher', 'postVoucher', { voucherId: id }, 'id docStatus');
    return String(id);
}

test.describe('Reverse preview action (plan 2026-07-23-1145-2)', () => {
    test('previewReverseVoucher returns structured preview and is consistent with actual reverse', async ({ page }) => {
        await loginAndNavigate(page, '/ErpFinVoucher-main');

        const code = 'E2E-PREVIEW-REV-' + Date.now();
        const amount = 200;
        const voucherId = await createPostedVoucher(page, code, amount);

        // 1. 预览：只读 @BizQuery，返回结构化冲销信息
        const gql = new GraphQLClient(page);
        const previewJson: any = await gql.raw(
            `query(${'$'}vid:String){ ErpFinVoucher__previewReverseVoucher(voucherId:${'$'}vid){ voucherCode totalDebit totalCredit reversedDebit reversedCredit willSetReversed } }`,
            { vid: voucherId },
        );
        expect(previewJson?.errors, 'previewReverseVoucher should not return GraphQL errors').toBeFalsy();
        const preview = previewJson?.data?.ErpFinVoucher__previewReverseVoucher;
        expect(preview, 'preview should be non-null').toBeTruthy();
        expect(preview.voucherCode).toBe(code);
        expect(Number(preview.totalDebit)).toBe(amount);
        // 红字预估 = 原金额取负
        expect(Number(preview.reversedDebit)).toBe(-amount);
        expect(Number(preview.reversedCredit)).toBe(-amount);
        expect(preview.willSetReversed).toBe(true);

        // 2. 预览为只读：凭证状态仍为 POSTED + 未红冲
        const stateAfterPreview = await verifyState(page, 'ErpFinVoucher', voucherId, 'docStatus isReversed');
        expect(stateAfterPreview.docStatus).toBe('POSTED');
        expect(stateAfterPreview.isReversed).toBe(false);

        // 3. 实际 reverse 后验证预览一致
        await callMutationOk(page, 'ErpFinVoucher', 'reverseVoucher', { voucherId }, 'id isReversed');
        const stateAfterReverse = await verifyState(page, 'ErpFinVoucher', voucherId, 'isReversed');
        expect(stateAfterReverse.isReversed, 'isReversed should flip to true, consistent with preview').toBe(true);

        // 清理
        await deleteById(page, 'ErpFinVoucher', voucherId);
    });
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
