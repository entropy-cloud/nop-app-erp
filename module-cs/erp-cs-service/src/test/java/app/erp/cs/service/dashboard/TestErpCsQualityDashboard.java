package app.erp.cs.service.dashboard;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.cs.dao.entity.ErpCsSlaPolicy;
import app.erp.cs.dao.entity.ErpCsSurvey;
import app.erp.cs.dao.entity.ErpCsTeam;
import app.erp.cs.dao.entity.ErpCsTicket;
import app.erp.cs.service.ErpCsConstants;
import io.nop.api.core.annotations.autotest.EnableSnapshot;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.time.CoreMetrics;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.core.context.IServiceContext;
import io.nop.core.context.ServiceContextImpl;
import io.nop.dao.api.IDaoProvider;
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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 客服绩效聚合看板集成测试（plan 2026-07-11-1234-2 §Phase 4）。
 *
 * <p>覆盖：
 * <ul>
 *   <li>getDashboardKpi：SLA 达标率 / 平均解决时长 / 超时工单数 / 总工单数。</li>
 *   <li>getTeamSlaRanking：按 team.name 分组 SLA 达标率 + 工单数（经 slaPolicy 关联）。</li>
 *   <li>getAgentCsatBreakdown：按 assignedToId 分组 CSAT/NPS/CES 均值。</li>
 * </ul>
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-CS-0024")
@Feature("CS-DASHBOARD-003")
public class TestErpCsQualityDashboard extends JunitAutoTestCase {

    private static final IServiceContext CTX = new ServiceContextImpl();
    static final String PARTNER_ID = "9801";
    static final String TICKET_TYPE_ID = "6201";

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testKpiEmptyDatasetReturnsZeros() {
        Map<String, Object> kpi = rpcMap("ErpCsQualityDashboard__getDashboardKpi", Map.of());
        assertEquals(0, kpi.get("totalTickets"));
        assertEquals(0, kpi.get("slaCompletedCount"));
        assertEquals(0, kpi.get("slaBreachedCount"));
        assertEquals(null, kpi.get("slaCompletionRate"));
    }

    @Test
    public void testKpiAggregation() {
        LocalDate today = CoreMetrics.today();
        ormTemplate.runInSession(() -> {
            seedClosedTicket("9501", "TK-KPI-1", true, 120, today);
            seedClosedTicket("9502", "TK-KPI-2", true, 60, today);
            seedClosedTicket("9503", "TK-KPI-3", false, 30, today);
        });

        Map<String, Object> kpi = rpcMap("ErpCsQualityDashboard__getDashboardKpi", Map.of());
        assertEquals(3, kpi.get("totalTickets"), "3 张已关闭工单");
        assertEquals(2, kpi.get("slaCompletedCount"), "2 张 SLA 达标");
        assertEquals(1, kpi.get("slaBreachedCount"), "1 张 SLA 超时");
        BigDecimal rate = (BigDecimal) kpi.get("slaCompletionRate");
        assertNotNull(rate, "SLA 达标率不应为 null");
        assertEquals(0, rate.compareTo(new BigDecimal("0.6667")), "2/3 ≈ 0.6667");
    }

    @Test
    public void testTeamSlaRanking() {
        LocalDate today = CoreMetrics.today();
        ormTemplate.runInSession(() -> {
            String teamId = seedTeam("9601", "技术支持组");
            String slaPolicyId = seedSlaPolicy("9602", teamId);
            seedClosedTicketWithSla("9510", "TK-TEAM-1", true, 60, today, slaPolicyId);
            seedClosedTicketWithSla("9511", "TK-TEAM-2", false, 30, today, slaPolicyId);
        });

        List<Map<String, Object>> rows = rpcList("ErpCsQualityDashboard__getTeamSlaRanking", Map.of());
        assertFalse(rows.isEmpty(), "团队排名应返回非空");
        boolean found = false;
        for (Map<String, Object> r : rows) {
            if ("技术支持组".equals(r.get("teamName"))) {
                found = true;
                assertEquals(2, r.get("totalTickets"), "技术支持组 2 张工单");
                assertEquals(1, r.get("slaCompletedCount"), "1 张 SLA 达标");
            }
        }
        assertTrue(found, "应包含技术支持组");
    }

    @Test
    public void testAgentCsatBreakdown() {
        LocalDate today = CoreMetrics.today();
        ormTemplate.runInSession(() -> {
            String ticketId = seedClosedTicketAssigned("9520", "TK-CSAT-1", true, 60, today, "agent-001");
            seedSurvey("9701", ticketId, 5, 9, 4);
        });

        List<Map<String, Object>> rows = rpcList("ErpCsQualityDashboard__getAgentCsatBreakdown", Map.of());
        assertFalse(rows.isEmpty(), "客服 CSAT 明细应返回非空");
        boolean found = false;
        for (Map<String, Object> r : rows) {
            if ("agent-001".equals(r.get("agentId"))) {
                found = true;
                assertEquals(1, r.get("surveyCount"), "1 条调查回复");
                BigDecimal avgCsat = (BigDecimal) r.get("avgCsat");
                assertEquals(0, avgCsat.compareTo(new BigDecimal("5.00")), "avgCsat=5");
            }
        }
        assertTrue(found, "应包含 agent-001");
    }

    // ---------- helpers ----------

    // ---------- 引擎通道（合规：BizModel 方法经 IGraphQLEngine 调用；断言业务语义不变） ----------

    private ApiResponse<?> executeRpc(String action, Map<String, Object> data) {
        return graphQLEngine.executeRpc(graphQLEngine.newRpcContext(query, action, ApiRequest.build(data)));
    }

    private ApiResponse<?> executeRpcCtx(String action, Map<String, Object> data, IServiceContext ctx) {
        return graphQLEngine.executeRpc(graphQLEngine.newRpcContext(query, action, ApiRequest.build(data), ctx));
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> rpcMap(String action, Map<String, Object> args) {
        return (Map<String, Object>) executeRpc(action, args).getData();
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> rpcList(String action, Map<String, Object> args) {
        return (List<Map<String, Object>>) executeRpc(action, args).getData();
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> rpcMapCtx(String action, IServiceContext ctx) {
        return (Map<String, Object>) executeRpcCtx(action, Map.of(), ctx).getData();
    }
    private void seedClosedTicket(String id, String code, boolean slaCompleted, int durationMin, LocalDate createDate) {
        seedCustomerIfNeeded();
        IEntityDao<ErpCsTicket> dao = daoProvider.daoFor(ErpCsTicket.class);
        ErpCsTicket t = new ErpCsTicket();
        t.orm_propValueByName("id", id);
        t.setCode(code);
        t.setSubject("工单-" + code);
        t.setCustomerId(PARTNER_ID);
        t.setTicketTypeId(TICKET_TYPE_ID);
        t.setPriority(ErpCsConstants.TICKET_PRIORITY_NORMAL);
        t.setStatus(ErpCsConstants.TICKET_STATUS_CLOSED);
        t.setDocStatus(ErpCsConstants.DOC_STATUS_ACTIVE);
        t.setApproveStatus(ErpCsConstants.APPROVE_STATUS_APPROVED);
        t.setIsSlaCompleted(slaCompleted);
        t.setDuration(durationMin);
        t.setBusinessDate(createDate);
        t.orm_propValueByName("createTime", java.sql.Timestamp.valueOf(createDate.atStartOfDay()));
        dao.saveEntity(t);
    }

    private void seedClosedTicketWithSla(String id, String code, boolean slaCompleted, int durationMin,
                                          LocalDate createDate, String slaPolicyId) {
        seedCustomerIfNeeded();
        IEntityDao<ErpCsTicket> dao = daoProvider.daoFor(ErpCsTicket.class);
        ErpCsTicket t = new ErpCsTicket();
        t.orm_propValueByName("id", id);
        t.setCode(code);
        t.setSubject("工单-" + code);
        t.setCustomerId(PARTNER_ID);
        t.setTicketTypeId(TICKET_TYPE_ID);
        t.setPriority(ErpCsConstants.TICKET_PRIORITY_NORMAL);
        t.setStatus(ErpCsConstants.TICKET_STATUS_CLOSED);
        t.setDocStatus(ErpCsConstants.DOC_STATUS_ACTIVE);
        t.setApproveStatus(ErpCsConstants.APPROVE_STATUS_APPROVED);
        t.setIsSlaCompleted(slaCompleted);
        t.setDuration(durationMin);
        t.setSlaPolicyId(slaPolicyId);
        t.setBusinessDate(createDate);
        t.orm_propValueByName("createTime", java.sql.Timestamp.valueOf(createDate.atStartOfDay()));
        dao.saveEntity(t);
    }

    private String seedClosedTicketAssigned(String id, String code, boolean slaCompleted, int durationMin,
                                           LocalDate createDate, String assignedToId) {
        seedCustomerIfNeeded();
        IEntityDao<ErpCsTicket> dao = daoProvider.daoFor(ErpCsTicket.class);
        ErpCsTicket t = new ErpCsTicket();
        t.orm_propValueByName("id", id);
        t.setCode(code);
        t.setSubject("工单-" + code);
        t.setCustomerId(PARTNER_ID);
        t.setTicketTypeId(TICKET_TYPE_ID);
        t.setPriority(ErpCsConstants.TICKET_PRIORITY_NORMAL);
        t.setStatus(ErpCsConstants.TICKET_STATUS_CLOSED);
        t.setDocStatus(ErpCsConstants.DOC_STATUS_ACTIVE);
        t.setApproveStatus(ErpCsConstants.APPROVE_STATUS_APPROVED);
        t.setIsSlaCompleted(slaCompleted);
        t.setDuration(durationMin);
        t.setAssignedToId(assignedToId);
        t.setBusinessDate(createDate);
        t.orm_propValueByName("createTime", java.sql.Timestamp.valueOf(createDate.atStartOfDay()));
        dao.saveEntity(t);
        return id;
    }

    private boolean customerSeeded = false;

    private void seedCustomerIfNeeded() {
        if (customerSeeded) return;
        IEntityDao<app.erp.md.dao.entity.ErpMdPartner> dao = daoProvider.daoFor(app.erp.md.dao.entity.ErpMdPartner.class);
        app.erp.md.dao.entity.ErpMdPartner p = new app.erp.md.dao.entity.ErpMdPartner();
        p.orm_propValueByName("id", PARTNER_ID);
        p.setCode("CUS-" + PARTNER_ID);
        p.setName("测试客户");
        p.orm_propValueByName("partnerType", "CUSTOMER");
        p.orm_propValueByName("status", "ACTIVE");
        dao.saveEntity(p);
        customerSeeded = true;
    }

    private String seedTeam(String id, String name) {
        IEntityDao<ErpCsTeam> dao = daoProvider.daoFor(ErpCsTeam.class);
        ErpCsTeam team = new ErpCsTeam();
        team.orm_propValueByName("id", id);
        team.setCode("TEAM-" + id);
        team.setName(name);
        dao.saveEntity(team);
        return id;
    }

    private String seedSlaPolicy(String id, String teamId) {
        IEntityDao<ErpCsSlaPolicy> dao = daoProvider.daoFor(ErpCsSlaPolicy.class);
        ErpCsSlaPolicy p = new ErpCsSlaPolicy();
        p.orm_propValueByName("id", id);
        p.setCode("SLA-" + id);
        p.setName("测试SLA");
        p.setTeamId(teamId);
        p.setResolveHours(48);
        p.setIsWorkingDays(false);
        dao.saveEntity(p);
        return id;
    }

    @Test
    public void testAgentCsatBreakdownExcludesUnrespondedSurveys() {
        // P1-CK-cs-002（plan 2026-09-11-2350-1 Phase 6）：未响应调查（respondedAt=null、评分 null）
        // 不入分母——agent-002 两条工单：1 条已响应 csat=5 + 1 条未响应 → surveyCount=1、avgCsat=5.00
        // （修复前：未响应按 0 填充 → surveyCount=2、avgCsat=2.50）
        LocalDate today = CoreMetrics.today();
        ormTemplate.runInSession(() -> {
            String t1 = seedClosedTicketAssigned("9530", "TK-CSAT-R", true, 60, today, "agent-002");
            seedSurvey("9702", t1, 5, 9, 4);
            String t2 = seedClosedTicketAssigned("9531", "TK-CSAT-U", true, 60, today, "agent-002");
            IEntityDao<ErpCsSurvey> dao = daoProvider.daoFor(ErpCsSurvey.class);
            ErpCsSurvey pending = dao.newEntity();
            pending.orm_propValueByName("id", "9703");
            pending.setTicketId(t2);
            // 未响应：respondedAt=null、评分全空
            dao.saveEntity(pending);
        });

        List<Map<String, Object>> rows = rpcList("ErpCsQualityDashboard__getAgentCsatBreakdown", Map.of());
        boolean found = false;
        for (Map<String, Object> r : rows) {
            if ("agent-002".equals(r.get("agentId"))) {
                found = true;
                assertEquals(1, r.get("surveyCount"), "仅已响应调查计入分母");
                BigDecimal avgCsat = (BigDecimal) r.get("avgCsat");
                assertNotNull(avgCsat, "avgCsat 非空");
                assertEquals(0, avgCsat.compareTo(new BigDecimal("5.00")), "avgCsat=5.00（未响应不拉低均分）");
            }
        }
        assertTrue(found, "应包含 agent-002");
    }

    private void seedSurvey(String id, String ticketId, Integer csat, Integer nps, Integer ces) {
        IEntityDao<ErpCsSurvey> dao = daoProvider.daoFor(ErpCsSurvey.class);
        ErpCsSurvey s = new ErpCsSurvey();
        s.orm_propValueByName("id", id);
        s.setTicketId(ticketId);
        s.setCsatScore(csat);
        s.setNpsScore(nps);
        s.setCesScore(ces);
        // P1-CK-cs-002：有评分即已响应（respondedAt 为聚合分母过滤键）；固定时刻保快照确定性
        s.setRespondedAt(java.sql.Timestamp.valueOf(java.time.LocalDateTime.of(2026, 7, 1, 12, 0)));
        dao.saveEntity(s);
    }
    @Test
    public void testClosedTicketQueryRecencyOrderAndCap() {
        // A9 补遗 B-1 护栏：截断方向白盒断言——createTime DESC（保留最近 N 张）+ cap 生效。
        // cap=5000 下种子≪上限，截断行为不可黑盒观测，故对 QueryBean 构造做白盒断言。
        ErpCsQualityDashboardBizModel biz = new ErpCsQualityDashboardBizModel();
        io.nop.api.core.beans.query.QueryBean q = biz.buildClosedTicketQuery(null, null);
        assertNotNull(q.getOrderBy(), "应有排序字段");
        assertEquals(1, q.getOrderBy().size());
        io.nop.api.core.beans.query.OrderFieldBean order = q.getOrderBy().get(0);
        assertEquals("createTime", order.getName());
        assertTrue(order.isDesc(), "必须 createTime DESC=保留最近 N 张（ASC 将截掉最新数据）");
        assertEquals(5000, q.getLimit(), "CS_DASHBOARD_SCAN_CAP");
    }

}
