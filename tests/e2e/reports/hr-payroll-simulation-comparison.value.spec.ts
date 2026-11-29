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
