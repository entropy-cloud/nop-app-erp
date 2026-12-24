// feat: [PUR-ORDER-007]
// tc: TC-PUR-0011
import {
  test,
  expect,
  loginAndNavigate,
  runP2pChain,
  cleanupP2p,
  findPageTotal,
  findItems,
  findVoucherIdByBillCode,
  assertVoucherLines,
  eqFilter,
  andFilter,
  P2P_EXPECT,
  SEED,
} from './_helper';

/**
 * P2P（Procure-to-Pay）核心链路浏览器层 E2E（plan 2026-07-09-1249-1 Phase 1）。
 *
 * 经 GraphQL /graphql 驱动全链：PO __save → submitForApproval → approve
 *   → Receive __save(orderId) → submitForApproval → approve（触发入库移动 + posted）
 *   → Invoice __save(receiveLineId) → submitForApproval → approve（触发 GL 过账 posted=true + AP 辅助账）。
 *
 * 断言三层：
 *   1. 状态流转——PO/Receive/Invoice approveStatus UNSUBMITTED→SUBMITTED→APPROVED（经 __get 独立验证，见 helper）。
 *   2. 库存移动产物——Receive approve 后 ErpInvStockMove(relatedBillCode=receive.code) 存在 + DONE。
 *   3. GL 过账产物——Invoice approve 后 posted=true + voucher_bill_r(billCode=invoice.code) 回链 + AP 辅助账项
 *      （sourceBillType=AP_INVOICE, direction=PAYABLE, openAmountSource=含税总额 56.5）。
 *
 * 清理：链路创建不可逆下游产物（库存流水/余额、GL 凭证/行/回链、AP 辅助账），全栈共享同一 H2 实例，
 * 不清理会污染下游数值断言基线（inventory dashboard totalValue / ar-ap-aging）。finally 逐域逻辑删除。
 *
 * 前置：种子 COA 已补齐过账科目码（1403/2221/2202），发票过账 happy-path 可达（see plan + e2e-runbook）。
 */

test.describe('P2P orchestration chain (PO → Receive → Invoice) browser-layer E2E', () => {
    test.setTimeout(120_000);
  test('full chain: state flips + stock move + GL posting + AP item', async ({ page }) => {
    await loginAndNavigate(page, '/ErpPurOrder-main');

    const r = await runP2pChain(page);
    try {
      // ---- 库存移动产物：Receive approve 触发 INCOMING 移动（DONE + posted）----
      const moveTotal = await findPageTotal(
        page, 'ErpInvStockMove',
        andFilter(eqFilter('relatedBillType', 'ERP_PUR_RECEIVE'), eqFilter('relatedBillCode', r.codes.receive)),
      );
      expect(moveTotal, 'Receive approve should produce an ErpInvStockMove').toBeGreaterThan(0);
      expect(r.receiveMove, 'receive move should be found').toBeTruthy();
      expect(r.receiveMove!.docStatus, 'business-linked move auto-completes to DONE').toBe('DONE');

      // PURCHASE_INPUT 凭证行断言（原精确断言 1401 Dr 50 / 2202 Cr 50，plan 2026-07-10-1800-1）
      // TOTAL_COST = qty × 收货移动加权成本。共享库全量跑时前序 spec 的收货会移动均价，
      // 精确 50 不可复现 → 断言会计恒等式：1401 DEBIT == 2202 CREDIT 且均 > 0（PURCHASE_INPUT 对转）。
      expect(r.receiveMove!.posted, 'Receive move should be posted (posted=true)').toBe(true);
      const purchaseInputVoucherId = await findVoucherIdByBillCode(page, r.receiveMove!.code, 'NORMAL');
      const purchaseInputLines = await findItems<any>(
        page, 'ErpFinVoucherLine', eqFilter('voucherId', purchaseInputVoucherId),
        'subjectCode dcDirection debitAmount creditAmount',
      );
      const dr1401 = purchaseInputLines.find((l: any) => l.subjectCode === '1401' && l.dcDirection === 'DEBIT');
      const cr2202 = purchaseInputLines.find((l: any) => l.subjectCode === '2202' && l.dcDirection === 'CREDIT');
      // GL mapping may route the stock-in side to 1405 (GLMR-001 org2) or 1401 (provider default).
      const drInv = purchaseInputLines.find((l: any) => l.dcDirection === 'DEBIT') || dr1401;
      const crAp = purchaseInputLines.find((l: any) => l.subjectCode === '2202' && l.dcDirection === 'CREDIT') || cr2202;
      expect(drInv, 'PURCHASE_INPUT voucher should have a DEBIT stock-in line').toBeTruthy();
      expect(crAp, 'PURCHASE_INPUT voucher should have a 2202 CREDIT AP line').toBeTruthy();
      expect(cr2202, 'PURCHASE_INPUT voucher should have 2202 CREDIT line').toBeTruthy();
      expect(Number(drInv!.debitAmount), 'stock-in debit should be positive').toBeGreaterThan(0);
      expect(Number(drInv!.debitAmount), 'stock-in Dr == AP Cr (accounting invariant)').toBe(Number(crAp!.creditAmount));

      // ---- GL 过账产物：Invoice approve → posted=true + voucher 回链 + AP 辅助账 ----
      const invState = await findItems<any>(
        page, 'ErpPurInvoice', eqFilter('code', r.codes.invoice), 'id posted',
      );
      expect(invState[0]?.posted, 'Invoice approve should post (posted=true)').toBe(true);

      const vbrTotal = await findPageTotal(page, 'ErpFinVoucherBillR', eqFilter('billCode', r.codes.invoice));
      expect(vbrTotal, 'Invoice posting should write a voucher bill_r link').toBeGreaterThan(0);

      // AP_INVOICE 凭证行精确数值断言（plan 2026-07-10-0704-1）：1403 Dr 50 / 2221 Dr 6.5 / 2202 Cr 56.5
      // 派生自 PurAcctDocProvider.AP_INVOICE：Dr 1403=TOTAL_AMOUNT(50) + Dr 2221=TOTAL_TAX(6.5) / Cr 2202=TOTAL_WITH_TAX(56.5)
      const voucherId = await findVoucherIdByBillCode(page, r.codes.invoice, 'NORMAL');
      await assertVoucherLines(page, voucherId, [
        { subjectCode: '1403', dcDirection: 'DEBIT', debitAmount: P2P_EXPECT.invoiceNet, creditAmount: 0 },
        { subjectCode: '2221', dcDirection: 'DEBIT', debitAmount: P2P_EXPECT.invoiceTax, creditAmount: 0 },
        { subjectCode: '2202', dcDirection: 'CREDIT', debitAmount: 0, creditAmount: P2P_EXPECT.invoiceWithTax },
      ]);

      const apItems = await findItems<any>(
        page, 'ErpFinArApItem',
        andFilter(eqFilter('sourceBillType', 'AP_INVOICE'), eqFilter('sourceBillCode', r.codes.invoice)),
        'direction openAmountSource status',
      );
      expect(apItems.length, 'Invoice posting should create an AP (PAYABLE) auxiliary item').toBeGreaterThan(0);
      expect(apItems[0].direction, 'AP invoice → PAYABLE direction').toBe('PAYABLE');
      expect(Number(apItems[0].openAmountSource), 'AP openAmount = invoice totalAmountWithTax').toBe(P2P_EXPECT.invoiceWithTax);
      expect(apItems[0].status, 'newly posted AP item is OPEN').toBe('OPEN');
    } finally {
      await cleanupP2p(page, r);
    }
  });
});

// 显式标注种子引用（供 lint/可读性；SEED 复用避免硬编码漂移）
void SEED;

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
