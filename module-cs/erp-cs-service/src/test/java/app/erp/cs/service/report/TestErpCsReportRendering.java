package app.erp.cs.service.report;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.cs.dao.entity.ErpCsSurvey;
import app.erp.cs.dao.entity.ErpCsTicket;
import app.erp.cs.service.ErpCsConstants;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.WebContentBean;
import io.nop.api.core.exceptions.NopException;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import app.erp.cs.service.report.ErpCsReportBizModel;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDateTime;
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
 * 客服域报表渲染端到端测试（plan 2026-07-06-1815-1 Phase 3 Proof）。
 *
 * <p>覆盖工单 SLA/CSAT 综合统计表的 {@code renderHtml}/{@code download(xlsx|pdf)} 渲染管线、数据集口径断言、
 * 空数据集不报错、以及路径注入防护（非法 reportName 抛 {@code ERR_REPORT_NAME_INVALID}）。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-CS-0031")
@Feature("CS-DASHBOARD-003")
public class TestErpCsReportRendering extends JunitAutoTestCase {

    private static final io.nop.core.context.IServiceContext CTX = new io.nop.core.context.ServiceContextImpl();

    static final String ORG_ID = "1";
    static final String CUSTOMER_ID = "5001";
    static final String TICKET_TYPE_ID = "6001";

    @Inject
    IGraphQLEngine graphQLEngine;
    // R3 处置：download 返回 WebContentBean（二进制产物契约），不经 GraphQL 序列化通道表达，保留直调；断言语义不变
    @Inject
    app.erp.cs.service.report.ErpCsReportBizModel reportBiz;
    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;

    // ===================== Phase 3: 工单 SLA/CSAT 综合统计报表 =====================

    @Test
    public void testTicketSlaCsatSummaryRenderHtml() {
        seedBaseline();
        String html = rpcHtml("ErpCsReport__renderHtml", "ticket-sla-csat-summary", null);
        assertNotNull(html, "renderHtml 非空");
        assertFalse(html.trim().isEmpty(), "renderHtml 文本非空");
        assertTrue(html.contains("CSAT"), "renderHtml 含 CSAT 标识");
    }

    @Test
    public void testTicketSlaCsatSummaryDownloadXlsxAndPdf() {
        seedBaseline();
        for (String renderType : new String[]{"xlsx", "pdf"}) {
            WebContentBean bean = reportBiz.download("ticket-sla-csat-summary", renderType, null, CTX);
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
    public void testTicketSlaCsatSummaryDataset() {
        seedBaseline();
        List<Map<String, Object>> ds = rpcList("ErpCsReport__ticketSlaCsatSummaryData", Map.of());
        assertFalse(ds.isEmpty(), "SLA/CSAT 数据集非空");
        Map<String, Object> row = ds.get(0);
        // 3 工单：1 SLA 命中 + 2 SLA 超时；2 调查回复 csat=4/5 nps=8/9 → avgCsat=4.5 avgNps=8.5
        assertEquals(3, ((Number) row.get("totalTickets")).intValue(), "totalTickets=3");
        assertEquals(1, ((Number) row.get("slaCompletedCount")).intValue(), "slaCompletedCount=1");
        assertEquals(2, ((Number) row.get("slaBreachedCount")).intValue(), "slaBreachedCount=2");
        assertEquals(2, ((Number) row.get("surveyCount")).intValue(), "surveyCount=2");
        assertEquals(0, bd("4.5").compareTo(toBd(row.get("avgCsat"))), "avgCsat=(4+5)/2=4.5");
        assertEquals(0, bd("8.5").compareTo(toBd(row.get("avgNps"))), "avgNps=(8+9)/2=8.5");
    }

    @Test
    public void testTicketSlaCsatSummaryEmptyDatasetNoError() {
        List<Map<String, Object>> ds = rpcList("ErpCsReport__ticketSlaCsatSummaryData", Map.of());
        assertNotNull(ds, "空数据集不报错");
        assertTrue(ds.isEmpty(), "无工单记录 → 空列表");
    }

    // ===================== 路径注入防护 =====================

    @Test
    public void testPathInjectionRejected() {
        ApiResponse<?> resp = executeRpc("ErpCsReport__renderHtml", renderArgs("../etc/passwd", null));
        assertNotEquals(0, resp.getStatus(), "非法 reportName（含 ../）抛 NopException");
        resp = executeRpc("ErpCsReport__renderHtml", renderArgs(null, null));
        assertNotEquals(0, resp.getStatus(), "空 reportName 抛 NopException");
        seedBaseline();
        assertThrows(NopException.class,
                () -> reportBiz.download("ticket-sla-csat-summary", "exe", null, CTX),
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
    private void seedBaseline() {
        ormTemplate.runInSession(() -> {
            // 3 工单：1 SLA 命中 + 2 SLA 超时
            String t1 = seedTicket("7001", "TKT-RPT-1", Boolean.TRUE);
            String t2 = seedTicket("7002", "TKT-RPT-2", Boolean.FALSE);
            String t3 = seedTicket("7003", "TKT-RPT-3", Boolean.FALSE);
            // 2 调查回复：csat 4/5, nps 8/9
            seedSurvey("7101", t1, 4, 8);
            seedSurvey("7102", t2, 5, 9);
        });
    }

    private String seedTicket(String id, String code, Boolean isSlaCompleted) {
        IEntityDao<ErpCsTicket> dao = daoProvider.daoFor(ErpCsTicket.class);
        ErpCsTicket t = new ErpCsTicket();
        t.setBusinessDate(java.time.LocalDate.of(2026, 7, 1));
        t.setBusinessDate(java.time.LocalDate.of(2026, 7, 1));
        t.orm_propValueByName("id", id);
        t.setCode(code);
        t.setOrgId(ORG_ID);
        t.orm_propValueByName("subject", "工单-" + code);
        t.setCustomerId(CUSTOMER_ID);
        t.setTicketTypeId(TICKET_TYPE_ID);
        t.orm_propValueByName("priority", ErpCsConstants.TICKET_PRIORITY_HIGH);
        t.orm_propValueByName("status", ErpCsConstants.TICKET_STATUS_CLOSED);
        t.orm_propValueByName("docStatus", ErpCsConstants.DOC_STATUS_ACTIVE);
        t.orm_propValueByName("approveStatus", ErpCsConstants.APPROVE_STATUS_UNSUBMITTED);
        t.setIsSlaCompleted(isSlaCompleted);
        dao.saveEntity(t);
        return id;
    }

    private void seedSurvey(String id, String ticketId, int csat, int nps) {
        IEntityDao<ErpCsSurvey> dao = daoProvider.daoFor(ErpCsSurvey.class);
        ErpCsSurvey s = new ErpCsSurvey();
        s.orm_propValueByName("id", id);
        s.setOrgId(ORG_ID);
        s.setTicketId(ticketId);
        s.setCsatScore(csat);
        s.setNpsScore(nps);
        s.setRespondedAt(Timestamp.valueOf(LocalDateTime.of(2026, 7, 10, 12, 0)));
        dao.saveEntity(s);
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
