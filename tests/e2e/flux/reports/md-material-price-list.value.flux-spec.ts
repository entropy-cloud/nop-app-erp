// feat: [MD-MATERIAL-005]
// tc: TC-MD-0007
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'md-material-price-list',
  route: '/material-price-list',
  query: 'query($reportName:String!){ ErpMdReport__renderHtml(reportName:$reportName) }',
  variables: { reportName: 'material-price-list' },
  responseKey: 'ErpMdReport__renderHtml',
  // SKU 价格列经 MaskHelper 脱敏：授权角色 采购员/管理员 见明文，平台 admin 见 null。
  role: '采购员',
  expectedTokens: [
    '物料价格清单',
    'MAT-001',
    'MAT-002',
    'FINISHED_PRODUCT',
    'RAW_MATERIAL',
    '120.00',
    '200.00',
    '280.00',
    '300.00',
    '500.00',
    '680.00',
    '8.50',
  ],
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
