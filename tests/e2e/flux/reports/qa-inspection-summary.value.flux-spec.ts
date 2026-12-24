// feat: [QA-INSPECTION-002]
// tc: TC-QA-0009
import { assertReportRenderedWithValue } from './_helper';

assertReportRenderedWithValue({
  reportLabel: 'qa-inspection-summary',
  route: '/inspection-summary',
  query: 'query($reportName:String!){ ErpQaReport__renderHtml(reportName:$reportName) }',
  variables: { reportName: 'inspection-summary' },
  responseKey: 'ErpQaReport__renderHtml',
  expectedTokens: ['质检合格率统计表', '产品甲', '100.00%', '50.00%'],
});

import { registeredCases, isCaseSkipped } from '../../flux/compat';

test.setTimeout(120_000);

import { makePwPage } from '../../flux/pw-page';
import { test } from "../../flux/runtime";

test.setTimeout(120_000);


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
