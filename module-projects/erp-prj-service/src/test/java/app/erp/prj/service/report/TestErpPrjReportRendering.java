package app.erp.prj.service.report;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.prj.dao.entity.ErpPrjProject;
import app.erp.prj.dao.entity.ErpPrjTimesheet;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.WebContentBean;
import io.nop.api.core.exceptions.NopException;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import app.erp.prj.service.report.ErpPrjReportBizModel;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static io.nop.graphql.core.ast.GraphQLOperationType.query;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 项目域报表渲染端到端测试（plan 2026-07-06-1815-1 Phase 1 Proof）。
 *
 * <p>覆盖两张项目报表（项目成本汇总 / 工时明细）的 {@code renderHtml}/{@code download(xlsx|pdf)} 渲染管线、
 * 数据集口径断言、空数据集不报错、以及路径注入防护（非法 reportName 抛 {@code ERR_REPORT_NAME_INVALID}）。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-PRJ-0039")
@Feature("PRJ-DASHBOARD-001")
public class TestErpPrjReportRendering extends JunitAutoTestCase {

    private static final io.nop.core.context.IServiceContext CTX = new io.nop.core.context.ServiceContextImpl();

    static final String ORG_ID = "1";
    static final String CURRENCY_ID = "1";
    static final String PROJECT_STATUS_OPEN = "OPEN";
    static final String TIMESHEET_STATUS_APPROVED = "APPROVED";

    @Inject
    IGraphQLEngine graphQLEngine;
    // R3 处置：download 返回 WebContentBean（二进制产物契约），不经 GraphQL 序列化通道表达，保留直调；断言语义不变
    @Inject
    app.erp.prj.service.report.ErpPrjReportBizModel reportBiz;
    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;

    // ===================== Phase 1: 项目成本汇总报表 =====================

    @Test
    public void testProjectCostSummaryRenderHtml() {
        seedProjectBaseline();
        String html = rpcHtml("ErpPrjReport__renderHtml", "project-cost-summary", null);
        assertNotNull(html, "renderHtml 非空");
        assertFalse(html.trim().isEmpty(), "renderHtml 文本非空");
        assertTrue(html.contains("PRJ-CST-1"), "renderHtml 含项目编码");
    }

    @Test
    public void testProjectCostSummaryDownloadXlsxAndPdf() {
        seedProjectBaseline();
        for (String renderType : new String[]{"xlsx", "pdf"}) {
            WebContentBean bean = reportBiz.download("project-cost-summary", renderType, null, CTX);
            assertNotNull(bean, "download 非空: " + renderType);
            Object content = bean.getContent();
            assertNotNull(content, "download 内容非空: " + renderType);
            assertTrue(content instanceof java.io.File, "download 返回 File: " + renderType);
            java.io.File f = (java.io.File) content;
            assertTrue(f.exists() && f.length() > 0, "download 文件有效: " + renderType);
            f.delete();
        }
    }

    @Test
    public void testProjectCostSummaryDataset() {
        seedProjectBaseline();
        List<Map<String, Object>> ds = rpcList("ErpPrjReport__projectCostSummaryData", Map.of());
        assertFalse(ds.isEmpty(), "项目成本汇总数据集非空");
        Map<String, Object> row = ds.get(0);
        // budget=10000, actualCost=4000 → executionRate=0.4
        assertEquals(0, bd("10000").compareTo(toBd(row.get("budget"))), "budget=10000");
        assertEquals(0, bd("4000").compareTo(toBd(row.get("actualCost"))), "actualCost=4000");
        assertEquals(0, bd("0.4").compareTo(toBd(row.get("executionRate"))), "executionRate=0.4");
    }

    @Test
    public void testProjectCostSummaryEmptyDatasetNoError() {
        List<Map<String, Object>> ds = rpcList("ErpPrjReport__projectCostSummaryData", Map.of());
        assertNotNull(ds, "空数据集不报错");
        assertTrue(ds.isEmpty(), "无项目记录 → 空列表");
    }

    // ===================== Phase 1: 工时明细报表 =====================

    @Test
    public void testTimesheetDetailRenderHtml() {
        seedTimesheetBaseline();
        String html = rpcHtml("ErpPrjReport__renderHtml", "timesheet-detail", null);
        assertNotNull(html, "renderHtml 非空");
        assertFalse(html.trim().isEmpty(), "renderHtml 文本非空");
    }

    @Test
    public void testTimesheetDetailDownloadXlsxAndPdf() {
        seedTimesheetBaseline();
        for (String renderType : new String[]{"xlsx", "pdf"}) {
            WebContentBean bean = reportBiz.download("timesheet-detail", renderType, null, CTX);
            assertNotNull(bean, "download 非空: " + renderType);
            Object content = bean.getContent();
            assertTrue(content instanceof java.io.File, "download 返回 File: " + renderType);
            java.io.File f = (java.io.File) content;
            assertTrue(f.exists() && f.length() > 0, "download 文件有效: " + renderType);
            f.delete();
        }
    }

    @Test
    public void testTimesheetDetailDataset() {
        seedTimesheetBaseline();
        List<Map<String, Object>> ds = rpcList("ErpPrjReport__timesheetDetailData", Map.of());
        assertFalse(ds.isEmpty(), "工时明细数据集非空");
        Map<String, Object> row = ds.get(0);
        // 同项目+员工 2 行：hours=8+6=14, costAmount=400+300=700
        assertEquals(0, bd("14").compareTo(toBd(row.get("hours"))), "hours=8+6=14");
        assertEquals(0, bd("700").compareTo(toBd(row.get("costAmount"))), "costAmount=400+300=700");
    }

    @Test
    public void testTimesheetDetailEmptyDatasetNoError() {
        List<Map<String, Object>> ds = rpcList("ErpPrjReport__timesheetDetailData", Map.of());
        assertNotNull(ds, "空数据集不报错");
        assertTrue(ds.isEmpty(), "无工时记录 → 空列表");
    }

    // ===================== 路径注入防护 =====================

    @Test
    public void testPathInjectionRejected() {
        ApiResponse<?> resp = executeRpc("ErpPrjReport__renderHtml", renderArgs("../etc/passwd", null));
        assertNotEquals(0, resp.getStatus(), "非法 reportName（含 ../）抛 NopException");
        resp = executeRpc("ErpPrjReport__renderHtml", renderArgs(null, null));
        assertNotEquals(0, resp.getStatus(), "空 reportName 抛 NopException");
        seedProjectBaseline();
        assertThrows(NopException.class,
                () -> reportBiz.download("project-cost-summary", "exe", null, CTX),
                "非法 renderType 抛 NopException");
    }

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
    private void seedProjectBaseline() {
        ormTemplate.runInSession(() -> {
            seedProject("5001", "PRJ-CST-1", "成本汇总报表项目",
                    bd("10000"), bd("4000"), PROJECT_STATUS_OPEN,
                    LocalDate.of(2026, 7, 1), LocalDate.of(2026, 7, 31));
        });
    }

    private void seedTimesheetBaseline() {
        ormTemplate.runInSession(() -> {
            String projectId = "5002";
            seedProject(projectId, "PRJ-TS-1", "工时明细报表项目",
                    bd("5000"), bd("700"), PROJECT_STATUS_OPEN,
                    LocalDate.of(2026, 7, 1), LocalDate.of(2026, 7, 31));
            // 同员工 2 行：hours 8/6, costAmount 400/300
            seedTimesheet("6001", projectId, "7001", "TS-RPT-1",
                    LocalDate.of(2026, 7, 10), bd("8"), bd("400"));
            seedTimesheet("6002", projectId, "7001", "TS-RPT-2",
                    LocalDate.of(2026, 7, 11), bd("6"), bd("300"));
        });
    }

    private void seedProject(String id, String code, String name, BigDecimal budget, BigDecimal actualCost,
                             String status, LocalDate startDate, LocalDate endDate) {
        IEntityDao<ErpPrjProject> dao = daoProvider.daoFor(ErpPrjProject.class);
        ErpPrjProject p = new ErpPrjProject();
        p.orm_propValueByName("id", id);
        p.setCode(code);
        p.setName(name);
        p.setOrgId(ORG_ID);
        p.setCurrencyId(CURRENCY_ID);
        p.setStartDate(startDate);
        p.setEndDate(endDate);
        p.setBudget(budget);
        p.setActualCost(actualCost);
        p.orm_propValueByName("committedCost", bd("0"));
        p.orm_propValueByName("billedAmount", bd("0"));
        p.orm_propValueByName("status", status);
        dao.saveEntity(p);
    }

    private void seedTimesheet(String id, String projectId, String userId, String code,
                               LocalDate workDate, BigDecimal hours, BigDecimal costAmount) {
        IEntityDao<ErpPrjTimesheet> dao = daoProvider.daoFor(ErpPrjTimesheet.class);
        ErpPrjTimesheet t = new ErpPrjTimesheet();
        t.orm_propValueByName("id", id);
        t.setCode(code);
        t.setOrgId(ORG_ID);
        t.setProjectId(projectId);
        t.setUserId(userId);
        t.setWorkDate(workDate);
        t.setHours(hours);
        t.setCurrencyId(CURRENCY_ID);
        t.setCostAmount(costAmount);
        t.orm_propValueByName("status", TIMESHEET_STATUS_APPROVED);
        dao.saveEntity(t);
    }

    // ===================== helpers =====================

    private static BigDecimal bd(String v) {
        return new BigDecimal(v);
    }

    private static BigDecimal toBd(Object v) {
        if (v == null) return BigDecimal.ZERO;
        if (v instanceof BigDecimal) return (BigDecimal) v;
        if (v instanceof Number) return new BigDecimal(v.toString());
        return new BigDecimal(String.valueOf(v));
    }
}
