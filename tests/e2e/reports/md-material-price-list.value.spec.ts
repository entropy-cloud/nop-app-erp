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
