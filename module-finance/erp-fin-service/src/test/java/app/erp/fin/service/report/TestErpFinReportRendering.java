package app.erp.fin.service.report;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.fin.dao.ErpFinBusinessType;
import app.erp.fin.dao.entity.ErpFinAccountingPeriod;
import app.erp.fin.dao.entity.ErpFinAccountingPeriodStatus;
import app.erp.fin.dao.entity.ErpFinArApItem;
import app.erp.fin.dao.entity.ErpFinGlBalance;
import app.erp.fin.dao.entity.ErpFinVoucher;
import app.erp.fin.dao.entity.ErpFinVoucherBillR;
import app.erp.fin.dao.entity.ErpFinVoucherLine;
import app.erp.fin.service.ErpFinConstants;
import app.erp.fin.service.FinFrozenClockExtension;
import app.erp.md.dao.entity.ErpMdCurrency;
import app.erp.md.dao.entity.ErpMdSubject;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.WebContentBean;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.exceptions.NopException;
import io.nop.api.core.time.CoreMetrics;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import app.erp.fin.service.report.ErpFinReportBizModel;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.graphql.core.ast.GraphQLOperationType.query;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 财务报表渲染子系统端到端测试（plan 2026-07-06-0504-2 Phase 2/3/4 Proof）。
 *
 * <p>覆盖五张种子报表的 {@code renderHtml}/{@code download(xlsx|pdf)} 渲染管线、数据集口径断言、
 * 以及路径注入防护（非法 reportName 抛 {@code ERR_REPORT_NAME_INVALID}）。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-FIN-0157")
@Feature("FIN-REPORT-012")
public class TestErpFinReportRendering extends JunitAutoTestCase {

    @RegisterExtension
    static FinFrozenClockExtension frozenClock = new FinFrozenClockExtension();

    private static final io.nop.core.context.IServiceContext CTX = new io.nop.core.context.ServiceContextImpl();

    @Inject
    IGraphQLEngine graphQLEngine;
    // R3 处置：download 返回 WebContentBean（二进制产物契约），不经 GraphQL 序列化通道表达，保留直调；断言语义不变
    @Inject
    app.erp.fin.service.report.ErpFinReportBizModel reportBiz;
    @Inject
    IDaoProvider daoProvider;

    private String periodId;
    private String cashSubjectId;

    // ===================== 数据准备 =====================

    // ---------- 引擎通道（合规：BizModel 方法经 IGraphQLEngine 调用；断言业务语义不变） ----------

    private ApiResponse<?> executeRpc(String action, Map<String, Object> data) {
        return graphQLEngine.executeRpc(graphQLEngine.newRpcContext(query, action, ApiRequest.build(data)));
    }

    private Map<String, Object> renderArgs(String reportName, Map<String, Object> data) {
        Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("reportName", reportName);
        if (data != null) m.put("data", data);
        return m;
    }

    private String rpcHtml(String action, String reportName, Map<String, Object> data) {
        return (String) executeRpc(action, renderArgs(reportName, data)).getData();
    }


    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> rpcList(String action, Map<String, Object> args) {
        return (List<Map<String, Object>>) executeRpc(action, args).getData();
    }
    private void seed() {
        periodId = seedPeriod("2025-06", 2025, 6);
        seedCurrency("1", "CNY");

        ErpMdSubject cash = seedSubject("1001", "库存现金", "ASSET", ErpFinConstants.DC_DEBIT);
        ErpMdSubject ar = seedSubject("1122", "应收账款", "ASSET", ErpFinConstants.DC_DEBIT);
        ErpMdSubject ap = seedSubject("2202", "应付账款", "LIABILITY", ErpFinConstants.DC_CREDIT);
        ErpMdSubject eq = seedSubject("4103", "实收资本", "EQUITY", ErpFinConstants.DC_CREDIT);
        ErpMdSubject inc = seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT);
        ErpMdSubject exp = seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT);
        cashSubjectId = cash.getId();

        // 资产负债表：期末余额
        seedGlBalance(cash, new BigDecimal("500"), null, null, null);     // 资产 500
        seedGlBalance(ar, new BigDecimal("200"), null, null, null);       // 资产 200
        seedGlBalance(ap, null, new BigDecimal("300"), null, null);       // 负债 300
        seedGlBalance(eq, null, new BigDecimal("400"), null, null);       // 权益 400
        // 利润表：本期发生额
        seedGlBalance(inc, null, null, null, new BigDecimal("1000"));     // 收入 1000（贷方科目 periodCredit-periodDebit）
        seedGlBalance(exp, null, null, new BigDecimal("600"), null);      // 费用 600（借方科目 periodDebit-periodCredit）

        // 现金流量表：posted 凭证含 1001 现金科目借方 80（流入）
        String voucherId = seedPostedVoucherWithCashLine();

        // AR/AP 账龄：一笔 100 天前的开口应收 → 90+ 桶
        seedOpenArAp(CoreMetrics.currentDate().minusDays(100), new BigDecimal("250"));

        // 期末结账报告：模块状态 + 损益结转业财回链
        seedPeriodStatus();
        seedVoucherBillR(voucherId, ErpFinBusinessType.PERIOD_CLOSE.name(), "PERIOD-CLOSE-2025-06");
        seedVoucherBillR(voucherId, ErpFinBusinessType.EXCHANGE_GAIN_LOSS.name(), "FX-REVAL-2025-06");
    }

    // ===================== 渲染端到端 =====================

    @Test
    public void testFiveReportsRenderHtml() {
        seed();
        for (String name : new String[]{"balance-sheet", "income-statement", "cash-flow-statement",
                "ar-ap-aging", "period-close-report"}) {
            Map<String, Object> data = new HashMap<>();
            data.put("periodId", periodId);
            String html = rpcHtml("ErpFinReport__renderHtml", name, data);
            assertNotNull(html, "renderHtml 非空: " + name);
            assertFalse(html.trim().isEmpty(), "renderHtml 文本非空: " + name);
        }
    }

    @Test
    public void testFiveReportsDownloadXlsxAndPdf() {
        seed();
        for (String name : new String[]{"balance-sheet", "income-statement", "cash-flow-statement",
                "ar-ap-aging", "period-close-report"}) {
            Map<String, Object> data = new HashMap<>();
            data.put("periodId", periodId);
            for (String renderType : new String[]{"xlsx", "pdf"}) {
                WebContentBean bean = reportBiz.download(name, renderType, data, CTX);
                assertNotNull(bean, "download 非空: " + name + "/" + renderType);
                Object content = bean.getContent();
                assertNotNull(content, "download 内容非空: " + name + "/" + renderType);
                assertTrue(content instanceof java.io.File,
                        "download 返回 File: " + name + "/" + renderType);
                java.io.File f = (java.io.File) content;
                assertTrue(f.exists() && f.length() > 0,
                        "download 文件有效: " + name + "/" + renderType);
                f.delete();
            }
        }
    }

    // ===================== 数据集口径断言 =====================

    @Test
    public void testBalanceSheetDataset() {
        seed();
        List<Map<String, Object>> ds = rpcList("ErpFinReport__balanceSheetData", Map.of("periodId", periodId));
        BigDecimal assetTotal = sumBySection(ds, "ASSET");
        BigDecimal liabilityTotal = sumBySection(ds, "LIABILITY");
        BigDecimal equityTotal = sumBySection(ds, "EQUITY");
        assertEquals(new BigDecimal("700.00"), assetTotal.setScale(2), "资产合计 = 500+200");
        assertEquals(new BigDecimal("300.00"), liabilityTotal.setScale(2), "负债合计 = 300");
        assertEquals(new BigDecimal("400.00"), equityTotal.setScale(2), "权益合计 = 400");
    }

    @Test
    public void testIncomeStatementDataset() {
        seed();
        List<Map<String, Object>> ds = rpcList("ErpFinReport__incomeStatementData", Map.of("periodId", periodId));
        // 收入（贷方科目）= periodCredit - periodDebit = 1000
        assertEquals(new BigDecimal("1000.00"), sumBySection(ds, "INCOME").setScale(2), "收入 1000");
        // 费用（借方科目）= periodDebit - periodCredit = 600
        assertEquals(new BigDecimal("600.00"), sumBySection(ds, "EXPENSE").setScale(2), "费用 600");
    }

    @Test
    public void testCashFlowDataset() {
        seed();
        List<Map<String, Object>> ds = reportBiz.buildCashFlowDataset(periodId);
        assertFalse(ds.isEmpty(), "现金流量数据集非空");
        BigDecimal inflow = BigDecimal.ZERO;
        for (Map<String, Object> r : ds) {
            if (ErpFinConstants.CASH_FLOW_INFLOW.equals(r.get("direction"))) {
                inflow = inflow.add((BigDecimal) r.get("amount"));
            }
        }
        assertEquals(new BigDecimal("80.00"), inflow.setScale(2), "现金流入 80");
    }

    /** RC-R1.45 / P1-RC-007：直接法按科目 cashFlowType 三分类（经营/投资/筹资），既有现金流入额断言零回归。 */
    @Test
    public void testCashFlowThreeSectionClassification() {
        seed();
        Map<String, ErpMdSubject> subs = new HashMap<>();
        subs.put("1012", seedSubject("1012", "其他货币资金", "ASSET", ErpFinConstants.DC_DEBIT,
                ErpFinConstants.CASH_FLOW_TYPE_INVESTING));
        subs.put("1031", seedSubject("1031", "存出保证金", "ASSET", ErpFinConstants.DC_DEBIT,
                ErpFinConstants.CASH_FLOW_TYPE_FINANCING));
        subs.put("1601", seedSubject("1601", "固定资产", "ASSET", ErpFinConstants.DC_DEBIT));
        subs.put("5001", seedSubject("5001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT));
        // 投资：1012 借 200（其他货币资金转入）
        seedPostedVoucher("V-INV", ErpFinConstants.POSTING_TYPE_NORMAL, subs,
                line("1012", "其他货币资金", ErpFinConstants.DC_DEBIT, "200"),
                line("1601", "固定资产", ErpFinConstants.DC_CREDIT, "200"));
        // 筹资：1031 贷 50（保证金返还）
        seedPostedVoucher("V-FIN", ErpFinConstants.POSTING_TYPE_NORMAL, subs,
                line("1031", "存出保证金", ErpFinConstants.DC_CREDIT, "50"),
                line("5001", "主营业务收入", ErpFinConstants.DC_DEBIT, "50"));

        List<Map<String, Object>> ds = reportBiz.buildCashFlowDataset(periodId);
        // 基础 seed 的 1001 现金科目 cashFlowType null → 回退 OPERATING（base 凭证流入 80）
        assertEquals(new BigDecimal("80.00"), sumBySection(ds, "OPERATING").setScale(2), "经营净额 80");
        assertEquals(new BigDecimal("200.00"), sumBySection(ds, "INVESTING").setScale(2), "投资净额 200");
        assertEquals(new BigDecimal("50.00"), sumBySection(ds, "FINANCING").setScale(2), "筹资净额 50");
        BigDecimal total = BigDecimal.ZERO;
        for (Map<String, Object> r : ds) {
            total = total.add((BigDecimal) r.get("amount"));
        }
        assertEquals(new BigDecimal("330.00"), total.setScale(2), "直接法总额 330（分类后总额不变零回归）");
    }

    /** RC-R1.45 / P1-RC-007：间接法 = 净利润 + 非现金项目 + 营运资金变动。 */
    @Test
    public void testIndirectCashFlowDataset() {
        periodId = seedPeriod("2025-06", 2025, 6);
        seedCurrency("1", "CNY");
        Map<String, ErpMdSubject> subs = new HashMap<>();
        subs.put("1001", seedSubject("1001", "库存现金", "ASSET", ErpFinConstants.DC_DEBIT,
                ErpFinConstants.CASH_FLOW_TYPE_OPERATING));
        subs.put("5001", seedSubject("5001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT));
        subs.put("6001", seedSubject("6001", "主营业务成本", ErpFinConstants.SUBJECT_CLASS_COST, ErpFinConstants.DC_DEBIT));
        subs.put("6602", seedSubject("6602", "折旧费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT,
                ErpFinConstants.CASH_FLOW_TYPE_NON_CASH));
        subs.put("1602", seedSubject("1602", "累计折旧", "ASSET", ErpFinConstants.DC_CREDIT));
        subs.put("1122", seedSubject("1122", "应收账款", "ASSET", ErpFinConstants.DC_DEBIT));
        subs.put("2202", seedSubject("2202", "应付账款", "LIABILITY", ErpFinConstants.DC_CREDIT));
        // 现金销售：净利润 +100
        seedPostedVoucher("V-CASH-SALE", ErpFinConstants.POSTING_TYPE_NORMAL, subs,
                line("1001", "库存现金", ErpFinConstants.DC_DEBIT, "100"),
                line("5001", "主营业务收入", ErpFinConstants.DC_CREDIT, "100"));
        // 赊销：净利润 +50 / 应收增加 −50
        seedPostedVoucher("V-CREDIT-SALE", ErpFinConstants.POSTING_TYPE_NORMAL, subs,
                line("1122", "应收账款", ErpFinConstants.DC_DEBIT, "50"),
                line("5001", "主营业务收入", ErpFinConstants.DC_CREDIT, "50"));
        // 赊购费用：净利润 −30 / 应付增加 +30
        seedPostedVoucher("V-CREDIT-EXP", ErpFinConstants.POSTING_TYPE_NORMAL, subs,
                line("6001", "主营业务成本", ErpFinConstants.DC_DEBIT, "30"),
                line("2202", "应付账款", ErpFinConstants.DC_CREDIT, "30"));
        // 折旧：净利润 −20 / 非现金项目 +20（1602 累计折旧 CREDIT 方向资产不重复计入营运资金）
        seedPostedVoucher("V-DEP", ErpFinConstants.POSTING_TYPE_NORMAL, subs,
                line("6602", "折旧费用", ErpFinConstants.DC_DEBIT, "20"),
                line("1602", "累计折旧", ErpFinConstants.DC_CREDIT, "20"));

        List<Map<String, Object>> ds = rpcList("ErpFinReport__indirectCashFlowData", Map.of("periodId", periodId));
        Map<String, BigDecimal> byKey = componentMap(ds);
        assertEquals(new BigDecimal("100.00"), byKey.get(ErpFinConstants.CASH_FLOW_INDIRECT_NET_PROFIT).setScale(2),
                "净利润 = 100+50−30−20");
        assertEquals(new BigDecimal("20.00"), byKey.get(ErpFinConstants.CASH_FLOW_INDIRECT_NON_CASH).setScale(2),
                "非现金项目 = 折旧 20");
        assertEquals(new BigDecimal("20.00"), byKey.get(ErpFinConstants.CASH_FLOW_INDIRECT_WORKING_CAPITAL).setScale(2),
                "营运资金变动 |−20| = 应收 −50 + 应付 +30");
        assertEquals(ErpFinConstants.CASH_FLOW_OUTFLOW,
                componentDirection(ds, ErpFinConstants.CASH_FLOW_INDIRECT_WORKING_CAPITAL),
                "营运资金变动为流出（应收净增加）");
        assertEquals(new BigDecimal("100.00"), byKey.get(ErpFinConstants.CASH_FLOW_INDIRECT_NET).setScale(2),
                "间接法净额 = 100+20−20");
        // 全经营场景下直接法经营净额 == 间接法净额（口径一致性）
        List<Map<String, Object>> direct = reportBiz.buildCashFlowDataset(periodId);
        assertEquals(new BigDecimal("100.00"), sumBySection(direct, "OPERATING").setScale(2),
                "直接法经营 100 与间接法净额恒等");
    }

    /** RC-R1.45 / P1-RC-007：null cashFlowType 科目回退 OPERATING（零回归基线）。 */
    @Test
    public void testCashFlowNullFallbackToOperating() {
        seed();
        List<Map<String, Object>> ds = reportBiz.buildCashFlowDataset(periodId);
        assertFalse(ds.isEmpty(), "现金流量数据集非空");
        for (Map<String, Object> r : ds) {
            assertEquals("OPERATING", r.get("section"),
                    "seed 1001 未设 cashFlowType → 回退 OPERATING");
        }
        assertEquals(new BigDecimal("80.00"), sumBySection(ds, "OPERATING").setScale(2), "经营净额 80");
    }

    /** RC-R1.45 / P1-RC-007（D3 子裁决）：间接法聚合排除 BUDGET/COMMITMENT 影子凭证损益行；直接法不受污染。 */
    @Test
    public void testIndirectExcludesShadowVoucherLines() {
        periodId = seedPeriod("2025-06", 2025, 6);
        seedCurrency("1", "CNY");
        Map<String, ErpMdSubject> subs = new HashMap<>();
        subs.put("1001", seedSubject("1001", "库存现金", "ASSET", ErpFinConstants.DC_DEBIT,
                ErpFinConstants.CASH_FLOW_TYPE_OPERATING));
        subs.put("5001", seedSubject("5001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT));
        subs.put("6601", seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT));
        // 实际凭证：现金销售 200 → 净利润 +200
        seedPostedVoucher("V-ACT", ErpFinConstants.POSTING_TYPE_NORMAL, subs,
                line("1001", "库存现金", ErpFinConstants.DC_DEBIT, "200"),
                line("5001", "主营业务收入", ErpFinConstants.DC_CREDIT, "200"));
        // 影子凭证：BUDGET 费用 500/收入 400（非平衡——若不过滤将污染净利润：200−500+400−100=0）
        seedPostedVoucher("V-BUDGET", ErpFinConstants.POSTING_TYPE_BUDGET, subs,
                line("6601", "销售费用", ErpFinConstants.DC_DEBIT, "500"),
                line("5001", "主营业务收入", ErpFinConstants.DC_CREDIT, "400"));
        // 影子凭证：COMMITMENT 费用 100（单向）
        seedPostedVoucher("V-COMMIT", ErpFinConstants.POSTING_TYPE_COMMITMENT, subs,
                line("6601", "销售费用", ErpFinConstants.DC_DEBIT, "100"));

        List<Map<String, Object>> ds = rpcList("ErpFinReport__indirectCashFlowData", Map.of("periodId", periodId));
        Map<String, BigDecimal> byKey = componentMap(ds);
        assertEquals(new BigDecimal("200.00"), byKey.get(ErpFinConstants.CASH_FLOW_INDIRECT_NET_PROFIT).setScale(2),
                "净利润不含 BUDGET/COMMITMENT 影子凭证损益行（无过滤将 = 0）");
        // 直接法不受污染（影子凭证无现金科目行）
        List<Map<String, Object>> direct = reportBiz.buildCashFlowDataset(periodId);
        assertEquals(new BigDecimal("200.00"), sumBySection(direct, "OPERATING").setScale(2),
                "直接法经营 200（影子凭证零污染）");
    }

    @Test
    public void testArApAgingBuckets() {
        seed();
        List<Map<String, Object>> ds = rpcList("ErpFinReport__arApAgingData", Map.of("asOfDate", CoreMetrics.currentDate()));
        assertFalse(ds.isEmpty(), "账龄数据集非空");
        BigDecimal bucketTotal = BigDecimal.ZERO;
        BigDecimal openSum = BigDecimal.ZERO;
        for (Map<String, Object> r : ds) {
            bucketTotal = bucketTotal.add((BigDecimal) r.get("openAmount"));
            openSum = openSum.add((BigDecimal) r.get("openAmount"));
            assertEquals("90+", r.get("bucket"), "100 天前应收 → 90+ 桶");
        }
        assertEquals(new BigDecimal("250.00"), bucketTotal.setScale(2), "账龄桶合计 = openAmount");
        // 与 ErpFinArApItem.openAmountFunctional 直接聚合一致
        QueryBean q = new QueryBean();
        q.addFilter(eq("status", ErpFinConstants.AR_AP_STATUS_OPEN));
        BigDecimal direct = BigDecimal.ZERO;
        for (ErpFinArApItem it : daoProvider.daoFor(ErpFinArApItem.class).findAllByQuery(q)) {
            direct = direct.add(it.getOpenAmountFunctional());
        }
        assertEquals(openSum.setScale(2), direct.setScale(2), "账龄合计 = 辅助账开口项合计");
    }

    @Test
    public void testPeriodCloseDataset() {
        seed();
        List<Map<String, Object>> ds = rpcList("ErpFinReport__periodCloseReportData", Map.of("periodId", periodId));
        assertFalse(ds.isEmpty(), "结账报告数据集非空");
        boolean hasModuleStatus = false;
        boolean hasPeriodCloseVoucher = false;
        boolean hasFxRevalVoucher = false;
        for (Map<String, Object> r : ds) {
            String section = (String) r.get("section");
            String label = String.valueOf(r.get("label"));
            if ("module-status".equals(section)) hasModuleStatus = true;
            if ("voucher".equals(section) && label.contains("P&L closing")) {
                hasPeriodCloseVoucher = Integer.valueOf(1).equals(asInt(r.get("value")));
            }
            if ("voucher".equals(section) && label.contains("FX revaluation")) {
                hasFxRevalVoucher = Integer.valueOf(1).equals(asInt(r.get("value")));
            }
        }
        assertTrue(hasModuleStatus, "结账报告覆盖模块关账状态");
        assertTrue(hasPeriodCloseVoucher, "结账报告覆盖损益结转凭证");
        assertTrue(hasFxRevalVoucher, "结账报告覆盖汇兑重估凭证");
    }

    // ===================== 路径注入防护 =====================

    @Test
    public void testPathInjectionRejected() {
        ApiResponse<?> resp = executeRpc("ErpFinReport__renderHtml", renderArgs("../etc/passwd", null));
        assertNotEquals(0, resp.getStatus(), "非法 reportName（含 ../）抛 NopException");
        resp = executeRpc("ErpFinReport__renderHtml", renderArgs(null, null));
        assertNotEquals(0, resp.getStatus(), "空 reportName 抛 NopException");
        // 渲染类型非法
        seed();
        assertThrows(NopException.class,
                () -> reportBiz.download("balance-sheet", "exe", null, CTX),
                "非法 renderType 抛 NopException");
    }

    // ===================== helpers =====================

    private static BigDecimal sumBySection(List<Map<String, Object>> ds, String section) {
        BigDecimal total = BigDecimal.ZERO;
        for (Map<String, Object> r : ds) {
            if (section.equals(r.get("section"))) {
                total = total.add((BigDecimal) r.get("amount"));
            }
        }
        return total;
    }

    private static int asInt(Object v) {
        if (v == null) return 0;
        return Integer.parseInt(v.toString());
    }

    private String seedPeriod(String code, int year, int month) {
        IEntityDao<ErpFinAccountingPeriod> dao = daoProvider.daoFor(ErpFinAccountingPeriod.class);
        ErpFinAccountingPeriod p = new ErpFinAccountingPeriod();
        p.setCode(code);
        p.setName(code);
        p.setOrgId("1");
        p.setYear(year);
        p.setMonth(month);
        p.setStartDate(LocalDate.of(year, month, 1));
        p.setEndDate(LocalDate.of(year, month, 28));
        p.setStatus(ErpFinConstants.PERIOD_STATUS_OPEN);
        dao.saveEntity(p);
        return p.getId();
    }

    private void seedCurrency(String id, String code) {
        IEntityDao<ErpMdCurrency> dao = daoProvider.daoFor(ErpMdCurrency.class);
        ErpMdCurrency c = new ErpMdCurrency();
        c.setId(id);
        c.setCode(code);
        c.setName(code);
        c.setIsFunctional(true);
        dao.saveEntity(c);
    }

    private ErpMdSubject seedSubject(String code, String name, String subjectClass, String direction) {
        return seedSubject(code, name, subjectClass, direction, null);
    }

    private ErpMdSubject seedSubject(String code, String name, String subjectClass, String direction,
                                     String cashFlowType) {
        IEntityDao<ErpMdSubject> dao = daoProvider.daoFor(ErpMdSubject.class);
        ErpMdSubject s = new ErpMdSubject();
        s.setCode(code);
        s.setName(name);
        s.setSubjectClass(subjectClass);
        s.setDirection(direction);
        s.setCashFlowType(cashFlowType);
        s.setStatus("ACTIVE");
        dao.saveEntity(s);
        return s;
    }

    private Object[] line(String subjectCode, String subjectName, String dc, String amount) {
        return new Object[]{subjectCode, subjectName, dc, new BigDecimal(amount)};
    }

    private void seedPostedVoucher(String code, String postingType,
                                   Map<String, ErpMdSubject> subjects, Object[]... lines) {
        IEntityDao<ErpFinVoucher> vDao = daoProvider.daoFor(ErpFinVoucher.class);
        BigDecimal total = BigDecimal.ZERO;
        for (Object[] l : lines) {
            total = total.add((BigDecimal) l[3]);
        }
        ErpFinVoucher v = new ErpFinVoucher();
        v.setCode(code);
        v.setVoucherType("TRANSFER");
        v.setPostingType(postingType);
        v.setVoucherDate(LocalDate.of(2025, 6, 10));
        v.setOrgId("1");
        v.setAcctSchemaId("1");
        v.setPeriodId(periodId);
        v.setTotalDebit(total);
        v.setTotalCredit(total);
        v.setIsReversed(false);
        v.setDocStatus(ErpFinConstants.VOUCHER_STATUS_POSTED);
        vDao.saveEntity(v);

        IEntityDao<ErpFinVoucherLine> lDao = daoProvider.daoFor(ErpFinVoucherLine.class);
        int lineNo = 1;
        for (Object[] l : lines) {
            ErpMdSubject subj = subjects.get((String) l[0]);
            String dc = (String) l[2];
            BigDecimal amt = (BigDecimal) l[3];
            ErpFinVoucherLine line = new ErpFinVoucherLine();
            line.setVoucherId(v.getId());
            line.setLineNo(lineNo++);
            line.setSubjectId(subj.getId());
            line.setSubjectCode((String) l[0]);
            line.setSubjectName((String) l[1]);
            line.setDcDirection(dc);
            line.setDebitAmount(ErpFinConstants.DC_DEBIT.equals(dc) ? amt : BigDecimal.ZERO);
            line.setCreditAmount(ErpFinConstants.DC_CREDIT.equals(dc) ? amt : BigDecimal.ZERO);
            line.setCurrencyId("1");
            line.setExchangeRate(BigDecimal.ONE);
            line.setAmountSource(amt);
            line.setAmountFunctional(amt);
            line.setAcctSchemaId("1");
            lDao.saveEntity(line);
        }
    }

    private static Map<String, BigDecimal> componentMap(List<Map<String, Object>> ds) {
        Map<String, BigDecimal> m = new HashMap<>();
        for (Map<String, Object> r : ds) {
            m.put((String) r.get("code"), (BigDecimal) r.get("amount"));
        }
        return m;
    }

    private static String componentDirection(List<Map<String, Object>> ds, String code) {
        for (Map<String, Object> r : ds) {
            if (code.equals(r.get("code"))) {
                return (String) r.get("direction");
            }
        }
        return null;
    }

    private ErpMdSubject findSubjectByCode(String code) {
        IEntityDao<ErpMdSubject> dao = daoProvider.daoFor(ErpMdSubject.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("code", code));
        List<ErpMdSubject> list = dao.findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private void seedGlBalance(ErpMdSubject s, BigDecimal closingDebit, BigDecimal closingCredit,
                               BigDecimal periodDebit, BigDecimal periodCredit) {
        IEntityDao<ErpFinGlBalance> dao = daoProvider.daoFor(ErpFinGlBalance.class);
        ErpFinGlBalance b = new ErpFinGlBalance();
        b.setOrgId("1");
        b.setAcctSchemaId("1");
        b.setPeriodId(periodId);
        b.setSubjectId(s.getId());
        b.setCurrencyId("1");
        b.setOpeningDebit(BigDecimal.ZERO);
        b.setOpeningCredit(BigDecimal.ZERO);
        b.setClosingDebit(closingDebit != null ? closingDebit : BigDecimal.ZERO);
        b.setClosingCredit(closingCredit != null ? closingCredit : BigDecimal.ZERO);
        b.setPeriodDebit(periodDebit != null ? periodDebit : BigDecimal.ZERO);
        b.setPeriodCredit(periodCredit != null ? periodCredit : BigDecimal.ZERO);
        b.setYearOpeningDebit(BigDecimal.ZERO);
        b.setYearOpeningCredit(BigDecimal.ZERO);
        dao.saveEntity(b);
    }

    private String seedPostedVoucherWithCashLine() {
        IEntityDao<ErpFinVoucher> vDao = daoProvider.daoFor(ErpFinVoucher.class);
        BigDecimal amt = new BigDecimal("80");
        ErpFinVoucher v = new ErpFinVoucher();
        v.setCode("V-CF-2025-06");
        v.setVoucherType("TRANSFER");
        v.setVoucherDate(LocalDate.of(2025, 6, 10));
        v.setOrgId("1");
        v.setAcctSchemaId("1");
        v.setPeriodId(periodId);
        v.setTotalDebit(amt);
        v.setTotalCredit(amt);
        v.setIsReversed(false);
        v.setDocStatus(ErpFinConstants.VOUCHER_STATUS_POSTED);
        vDao.saveEntity(v);

        IEntityDao<ErpFinVoucherLine> lDao = daoProvider.daoFor(ErpFinVoucherLine.class);
        ErpFinVoucherLine cashLine = new ErpFinVoucherLine();
        cashLine.setVoucherId(v.getId());
        cashLine.setLineNo(1);
        cashLine.setSubjectId(cashSubjectId);
        cashLine.setSubjectCode("1001");
        cashLine.setSubjectName("库存现金");
        cashLine.setDcDirection(ErpFinConstants.DC_DEBIT);
        cashLine.setDebitAmount(amt);
        cashLine.setCreditAmount(BigDecimal.ZERO);
        cashLine.setCurrencyId("1");
        cashLine.setExchangeRate(BigDecimal.ONE);
        cashLine.setAmountSource(amt);
        cashLine.setAmountFunctional(amt);
        cashLine.setAcctSchemaId("1");
        lDao.saveEntity(cashLine);

        ErpFinVoucherLine offsetLine = new ErpFinVoucherLine();
        offsetLine.setVoucherId(v.getId());
        offsetLine.setLineNo(2);
        offsetLine.setSubjectId(cashSubjectId); // 对冲科目无所谓口径，仅现金行参与现金流
        offsetLine.setSubjectCode("6001");
        offsetLine.setSubjectName("主营业务收入");
        offsetLine.setDcDirection(ErpFinConstants.DC_CREDIT);
        offsetLine.setDebitAmount(BigDecimal.ZERO);
        offsetLine.setCreditAmount(amt);
        offsetLine.setCurrencyId("1");
        offsetLine.setExchangeRate(BigDecimal.ONE);
        offsetLine.setAmountSource(amt);
        offsetLine.setAmountFunctional(amt);
        offsetLine.setAcctSchemaId("1");
        lDao.saveEntity(offsetLine);
        return v.getId();
    }

    private void seedOpenArAp(LocalDate businessDate, BigDecimal openFunctional) {
        IEntityDao<ErpFinArApItem> dao = daoProvider.daoFor(ErpFinArApItem.class);
        ErpFinArApItem it = new ErpFinArApItem();
        it.setCode("ARI-AGING-001");
        it.setOrgId("1");
        it.setAcctSchemaId("1");
        it.setDirection(ErpFinConstants.DIRECTION_RECEIVABLE);
        it.setPartnerId("1");
        it.setSourceBillType(ErpFinConstants.SOURCE_BILL_AR_INVOICE);
        it.setSourceBillCode("ARI-AGING-001");
        it.setBusinessDate(businessDate);
        it.setDueDate(businessDate);
        it.setCurrencyId("1");
        it.setExchangeRate(BigDecimal.ONE);
        it.setAmountSource(openFunctional);
        it.setAmountFunctional(openFunctional);
        it.setSettledAmountSource(BigDecimal.ZERO);
        it.setSettledAmountFunctional(BigDecimal.ZERO);
        it.setOpenAmountSource(openFunctional);
        it.setOpenAmountFunctional(openFunctional);
        it.setStatus(ErpFinConstants.AR_AP_STATUS_OPEN);
        it.setPeriodId(periodId);
        dao.saveEntity(it);
    }

    private void seedPeriodStatus() {
        IEntityDao<ErpFinAccountingPeriodStatus> dao = daoProvider.daoFor(ErpFinAccountingPeriodStatus.class);
        ErpFinAccountingPeriodStatus s = new ErpFinAccountingPeriodStatus();
        s.setPeriodId(periodId);
        s.setAcctSchemaId("1");
        s.setTotalVouchers(1);
        s.setPostedVouchers(1);
        s.setUnpostedVouchers(0);
        s.setArStatus(ErpFinConstants.MODULE_CLOSE_CLOSED);
        s.setApStatus(ErpFinConstants.MODULE_CLOSE_CLOSED);
        s.setInvStatus(ErpFinConstants.MODULE_CLOSE_CLOSED);
        s.setGlStatus(ErpFinConstants.MODULE_CLOSE_CLOSED);
        s.setAssetStatus(ErpFinConstants.MODULE_CLOSE_CLOSED);
        dao.saveEntity(s);
    }

    private void seedVoucherBillR(String voucherId, String businessType, String billCode) {
        IEntityDao<ErpFinVoucherBillR> dao = daoProvider.daoFor(ErpFinVoucherBillR.class);
        ErpFinVoucherBillR r = new ErpFinVoucherBillR();
        r.setVoucherId(voucherId);
        r.setBillType("PERIOD_CLOSE");
        r.setBillCode(billCode);
        r.setBusinessType(businessType);
        dao.saveEntity(r);
    }
}
