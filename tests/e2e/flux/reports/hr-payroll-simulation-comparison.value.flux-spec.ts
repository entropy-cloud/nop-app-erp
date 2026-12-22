// feat: [HR-PAYROLL_SIM-006]
// tc: TC-HR-0007
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'hr-payroll-simulation-comparison',
  route: '/payroll-simulation-comparison',
  query: 'query($reportName:String!,$simulationId:String){ ErpHrReport__renderHtml(reportName:$reportName,data:{simulationId:$simulationId}) }',
  variables: { reportName: 'payroll-simulation-comparison', simulationId: '1' },
  responseKey: 'ErpHrReport__renderHtml',
  // 薪资明细经 MaskHelper 脱敏：仅 薪酬审批人 见明文，但该角色无 ErpHrReport:query
  // 授权（renderHtml 会被 action-auth 拒绝）。平台 admin 可读报表但金额返 null →
  // 断言明文金额不披露，同时保留标题/姓名/项目编码等非敏感种子值断言。
  expectedTokens: [
    '薪酬模拟对比报表',
    '赵明',
    '钱华',
    'Department subtotal',
    'BASE_SALARY',
  ],
  absentTokens: ['10000.00', '11000.00'],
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
