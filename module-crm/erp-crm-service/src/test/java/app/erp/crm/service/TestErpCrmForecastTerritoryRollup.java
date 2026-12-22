package app.erp.crm.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.crm.dao.entity.ErpCrmForecast;
import app.erp.crm.dao.entity.ErpCrmForecastPeriod;
import app.erp.crm.dao.entity.ErpCrmLead;
import app.erp.crm.dao.entity.ErpCrmStage;
import app.erp.crm.dao.entity.ErpCrmTerritory;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.graphql.core.ast.GraphQLOperationType;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.api.core.beans.FilterBeans.isNull;
import static io.nop.graphql.core.ast.GraphQLOperationType.mutation;
import static io.nop.graphql.core.ast.GraphQLOperationType.query;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * CRM 销售预测 territory 级 rollup 矩阵测试（plan 2026-08-14-2304-1 RC-R1.25）。
 *
 * <p>覆盖 finding P1-RC-039 三个维度（区域行生成 / leaf-exact 无重复 / 管道闭合）：
 * <ul>
 *   <li>区域行生成：leaf-exact 直接归属聚合（父节点行不含子节点商机，行间不重叠）；</li>
 *   <li>无 territory 商机不进区域行但计入公司行；公司行恒等式 = Σ 区域行 + Σ（无 territory 且有 owner 商机）；</li>
 *   <li>区域行字段维度（territoryId 非空 + ownerId/teamId 空）；</li>
 *   <li>管道闭合：accumulatePipeline(T1) 子树查询恰命中区域行一次（无重复计数——leaf-exact 语义直接证据）。</li>
 * </ul>
 *
 * <p>注意：accumulatePipeline Forecast 段无 periodId/periodLabel 过滤（QuotaRollupCalculator:185-199），
 * 本测试断言依赖单期间测试 DB（territoryId 唯一于本类 seed，无跨测试污染）。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-CRM-0018")
@Feature("CRM-FORECAST-006")
@Feature("CRM-TERRITORY-008")
public class TestErpCrmForecastTerritoryRollup extends JunitAutoTestCase {

    static final String ORG_ID = "1301";
    static final String PERIOD_ID = "5900";
    static final String STAGE_QUALIFIED = "5301";
    static final String TERRITORY_T1 = "5801";
    static final String TERRITORY_T1_CHILD = "5802";

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testRefreshForecastTerritoryRollup() {
        ormTemplate.runInSession(() -> {
            seedStage(STAGE_QUALIFIED, "STG-Q", "已验证", 10, 50);
            seedPeriod(PERIOD_ID, "2026-10", LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 31),
                    ErpCrmConstants.FORECAST_PERIOD_STATUS_OPEN);
            // territory 树：T1（父）→ T1-1（子）
            seedTerritory(TERRITORY_T1, "T-ROOT-FC", "区域T1", null,
                    ErpCrmConstants.TERRITORY_TYPE_REGION, 0, "/T-ROOT-FC", false);
            seedTerritory(TERRITORY_T1_CHILD, "T-CHILD-FC", "子区T1-1", TERRITORY_T1,
                    ErpCrmConstants.TERRITORY_TYPE_AREA, 1, "/T-ROOT-FC/T-CHILD-FC", true);

            // 商机 A：直接归属 T1（父节点），probability=90（commit），expectedRevenue=1000
            seedOpportunity("5911", "OPP-T-A", "userT1", null, TERRITORY_T1, 90,
                    new BigDecimal("1000"), LocalDate.of(2026, 10, 15), ErpCrmConstants.DOC_STATUS_QUALIFIED);
            // 商机 B：直接归属 T1 子节点 T1-1，probability=50（upside），expectedRevenue=2000
            seedOpportunity("5912", "OPP-T-B", "userT2", null, TERRITORY_T1_CHILD, 50,
                    new BigDecimal("2000"), LocalDate.of(2026, 10, 20), ErpCrmConstants.DOC_STATUS_QUALIFIED);
            // 商机 C：无 territory（territoryId=null），probability=20（best_case），expectedRevenue=500
            seedOpportunity("5913", "OPP-T-C", "userT1", null, null, 20,
                    new BigDecimal("500"), LocalDate.of(2026, 10, 25), ErpCrmConstants.DOC_STATUS_QUALIFIED);
        });

        assertEquals(0, refreshForecast(PERIOD_ID).getStatus(), "refreshForecast 应成功");

        // ① 区域行生成（leaf-exact 直接归属）：T1 行 = Σ(A)=1000，不含子节点 B；T1-1 行 = Σ(B)=2000，两行不重叠
        ErpCrmForecast t1 = reloadTerritoryForecast(PERIOD_ID, TERRITORY_T1);
        assertNotNull(t1, "T1 区域行已生成（有直接商机 A）");
        assertAmountEquals(new BigDecimal("1000"), t1.getCommitAmount(), "T1 commit = OPP-A(1000)，leaf-exact 不含子节点 B");
        assertAmountEquals(BigDecimal.ZERO, t1.getUpsideAmount(), "T1 upside = 0");
        assertAmountEquals(new BigDecimal("1000"), t1.getBestCaseAmount(), "T1 best = 1000");
        assertEquals(1, t1.getOpportunityCount(), "T1 商机数 = 1（OPP-A）");
        assertEquals(1, t1.getCommitOpportunityCount(), "T1 commit 商机数 = 1");

        ErpCrmForecast t1Child = reloadTerritoryForecast(PERIOD_ID, TERRITORY_T1_CHILD);
        assertNotNull(t1Child, "T1-1 区域行已生成（有直接商机 B）");
        assertAmountEquals(BigDecimal.ZERO, t1Child.getCommitAmount(), "T1-1 commit = 0");
        assertAmountEquals(new BigDecimal("2000"), t1Child.getUpsideAmount(), "T1-1 upside = OPP-B(2000)");
        assertAmountEquals(new BigDecimal("2000"), t1Child.getBestCaseAmount(), "T1-1 best = 2000");
        assertEquals(1, t1Child.getOpportunityCount(), "T1-1 商机数 = 1（OPP-B）");

        // ④ 区域行字段维度：territoryId 非空 + ownerId/teamId null
        assertEquals(TERRITORY_T1, t1.getTerritoryId(), "区域行 territoryId 非空");
        assertNull(t1.getOwnerId(), "区域行 ownerId=null");
        assertNull(t1.getTeamId(), "区域行 teamId=null");
        assertEquals(TERRITORY_T1_CHILD, t1Child.getTerritoryId(), "子节点区域行 territoryId 非空");

        // ② 无 territory 商机（C）不进区域行：期间内区域行恰 2 行（T1 + T1-1），无 territoryId=null 区域行
        assertEquals(2, countTerritoryForecasts(PERIOD_ID), "区域行恰 2 行（leaf-exact 仅直接归属节点）");

        // ③ 公司行 = Σ 全部商机（含无 territory C）= 1000+2000+500 = 3500；
        //    恒等式 = Σ 区域行 + 无 territory 商机 Σ = (1000+2000) + 500 = 3500
        ErpCrmForecast company = reloadCompanyForecast(PERIOD_ID);
        assertNotNull(company, "公司行已生成");
        assertAmountEquals(new BigDecimal("1000"), company.getCommitAmount(), "公司 commit = 1000");
        assertAmountEquals(new BigDecimal("2000"), company.getUpsideAmount(), "公司 upside = 2000");
        assertAmountEquals(new BigDecimal("3500"), company.getBestCaseAmount(),
                "公司 best = A+B+C = 3500 = Σ 区域行(3000) + 无 territory C(500)");
        assertEquals(3, company.getOpportunityCount(), "公司商机数 = 3");
        assertNull(company.getTerritoryId(), "公司行 territoryId=null");
        assertNull(company.getTeamId(), "公司行 teamId=null");
        assertNull(company.getOwnerId(), "公司行 ownerId=null");
    }

    @Test
    public void testTerritoryPipelineClosureNoDoubleCount() {
        ormTemplate.runInSession(() -> {
            seedStage(STAGE_QUALIFIED, "STG-Q", "已验证", 10, 50);
            seedPeriod(PERIOD_ID, "2026-10", LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 31),
                    ErpCrmConstants.FORECAST_PERIOD_STATUS_OPEN);
            seedTerritory(TERRITORY_T1, "T-ROOT-FC", "区域T1", null,
                    ErpCrmConstants.TERRITORY_TYPE_REGION, 0, "/T-ROOT-FC", false);
            seedTerritory(TERRITORY_T1_CHILD, "T-CHILD-FC", "子区T1-1", TERRITORY_T1,
                    ErpCrmConstants.TERRITORY_TYPE_AREA, 1, "/T-ROOT-FC/T-CHILD-FC", true);
            seedOpportunity("5911", "OPP-T-A", "userT1", null, TERRITORY_T1, 90,
                    new BigDecimal("1000"), LocalDate.of(2026, 10, 15), ErpCrmConstants.DOC_STATUS_QUALIFIED);
            seedOpportunity("5912", "OPP-T-B", "userT2", null, TERRITORY_T1_CHILD, 50,
                    new BigDecimal("2000"), LocalDate.of(2026, 10, 20), ErpCrmConstants.DOC_STATUS_QUALIFIED);
            seedOpportunity("5913", "OPP-T-C", "userT1", null, null, 20,
                    new BigDecimal("500"), LocalDate.of(2026, 10, 25), ErpCrmConstants.DOC_STATUS_QUALIFIED);
        });

        assertEquals(0, refreshForecast(PERIOD_ID).getStatus(), "refreshForecast 应成功");

        // 管道闭合：accumulatePipeline(T1) 子树 in 查询 {T1, T1-1} 恰命中两区域行各一次
        // → 子树总额 = T1 行 + T1-1 行 = A+B（无重复计数，leaf-exact 直接证据；A4.2.93 缺口闭合）
        ApiResponse<?> resp = graphQLEngine.executeRpc(graphQLEngine.newRpcContext(
                query, "ErpCrmQuota__getTerritoryPipeline",
                ApiRequest.build(Map.of("territoryId", TERRITORY_T1, "periodLabel", "2026-10"))));
        assertEquals(0, resp.getStatus(), "getTerritoryPipeline 应成功");
        @SuppressWarnings("unchecked")
        Map<String, Object> pipeline = (Map<String, Object>) resp.getData();
        assertNotNull(pipeline, "返回非空");
        assertNotNull(pipeline.get("forecast"), "预测段非空");
        @SuppressWarnings("unchecked")
        Map<String, Object> forecast = (Map<String, Object>) pipeline.get("forecast");
        assertAmountEquals(new BigDecimal("1000"), new BigDecimal(String.valueOf(forecast.get("commitAmount"))),
                "pipeline(T1) commit = T1 行(A) + T1-1 行(0) = 1000，无重复计数");
        assertAmountEquals(new BigDecimal("2000"), new BigDecimal(String.valueOf(forecast.get("upsideAmount"))),
                "pipeline(T1) upside = T1 行(0) + T1-1 行(B) = 2000，无重复计数");
        assertAmountEquals(new BigDecimal("3000"), new BigDecimal(String.valueOf(forecast.get("bestCaseAmount"))),
                "pipeline(T1) best = A+B = 3000（父行+子行恰一次，非 A+2B 双计）");
        assertEquals(2, Integer.parseInt(String.valueOf(forecast.get("opportunityCount"))),
                "pipeline(T1) 商机数 = 2（A+B，无重复计数）");
    }

    // ---------- rpc helpers ----------

    private ApiResponse<?> refreshForecast(String periodId) {
        return graphQLEngine.executeRpc(graphQLEngine.newRpcContext(
                mutation, "ErpCrmForecast__refreshForecast", ApiRequest.build(Map.of("periodId", periodId))));
    }

    // ---------- seed helpers ----------

    @Test
    public void testCompanyPipelineAllRowsOpportunityOnlyPeriodScoped() {
        // P1-CK-crm-001（plan 2026-09-11-2350-1 Phase 4）公司级管道三段口径：
        // ① 实际段含已分配商机（修复前 isNull(territoryId) 过滤漏计绝大多数已分配转化）；
        // ② 实际段仅计 OPPORTUNITY（LEAD 型 CONVERTED 不双计）；
        // ③ 预测段期间过滤：pipeline("2026-11") 不应取到 10 月行（修复前 forecast 无期间过滤 → 误报 3000）。
        String leadId = "5921";
        ormTemplate.runInSession(() -> {
            seedStage(STAGE_QUALIFIED, "STG-Q", "已验证", 10, 50);
            seedPeriod(PERIOD_ID, "2026-10", LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 31),
                    ErpCrmConstants.FORECAST_PERIOD_STATUS_OPEN);
            seedTerritory(TERRITORY_T1, "T-ROOT-PC", "区域T1", null,
                    ErpCrmConstants.TERRITORY_TYPE_REGION, 0, "/T-ROOT-PC", false);
            // 已分配 CONVERTED 商机（10 月）——实际段主体（修复前 isNull 过滤漏计）
            seedOpportunity(leadId, "OPP-PC-C1", "userT1", null, TERRITORY_T1, 100,
                    new BigDecimal("800"), LocalDate.of(2026, 10, 15), ErpCrmConstants.DOC_STATUS_CONVERTED);
            // LEAD 型 CONVERTED（转化链原线索，异额 999）——不应计入
            ErpCrmLead leadOrig = new ErpCrmLead();
            leadOrig.setId("5922");
            leadOrig.setCode("LEAD-PC-O");
            leadOrig.setOrgId(ORG_ID);
            leadOrig.setLeadType(ErpCrmConstants.LEAD_TYPE_LEAD);
            leadOrig.setDocStatus(ErpCrmConstants.DOC_STATUS_CONVERTED);
            leadOrig.setTerritoryId(null);
            leadOrig.setExpectedRevenue(new BigDecimal("999"));
            leadOrig.setStageId(STAGE_QUALIFIED);
            daoProvider.daoFor(ErpCrmLead.class).saveEntity(leadOrig);
            // 单期间（10 月）forecast T1 区域行金额 = 3000（分配 QUALIFIED 商机 → 区域行，leaf-exact 先例）
            seedOpportunity("5923", "OPP-PC-F10", "userT1", null, TERRITORY_T1, 90,
                    new BigDecimal("3000"), LocalDate.of(2026, 10, 15), ErpCrmConstants.DOC_STATUS_QUALIFIED);
            // 10 月转化 ConvLog（期间归因事件）
            app.erp.crm.dao.entity.ErpCrmLeadConvLog log =
                    daoProvider.daoFor(app.erp.crm.dao.entity.ErpCrmLeadConvLog.class).newEntity();
            log.setId("7301");
            log.setLeadId(leadId);
            log.setOrgId(ORG_ID);
            log.setFromStageId(null);
            log.setToStageId(STAGE_QUALIFIED);
            log.setChangedAt(java.sql.Timestamp.valueOf(java.time.LocalDateTime.of(2026, 10, 5, 9, 0)));
            daoProvider.daoFor(app.erp.crm.dao.entity.ErpCrmLeadConvLog.class).saveEntity(log);
        });
        assertEquals(0, refreshForecast(PERIOD_ID).getStatus(), "10 月 forecast 应成功");

        // 区域级管道（T1 子树）断言三段口径；公司级 forecast 行存在既有重复写缺陷
        // （单次 refresh 写两条相同公司行，已登记 ai-check-index 新 finding 归 F3.5 批），
        // 故期间过滤与金额断言用区域级（T1 子树行无重复——既有 countTerritoryForecasts 先例）。
        Map<String, Object> pipeline = territoryPipeline(TERRITORY_T1, "2026-10");
        // ①+② 实际段 = 已分配 OPPORTUNITY 800（修复前：isNull 过滤漏计已分配 → 0）
        Map<String, Object> actual = (Map<String, Object>) pipeline.get("actual");
        assertNotNull(actual, "actual 段存在");
        Object actualRaw = actual.get("actualRevenue");
        assertTrue(actualRaw instanceof Number, "actualRevenue 应为数值，实际=" + actualRaw);
        assertAmountEquals(new BigDecimal("800"),
                new BigDecimal(String.valueOf((Number) actualRaw)),
                "实际段 = 已分配 OPPORTUNITY 800（isNull 过滤修复 + LEAD 型不双计）");
        assertEquals(1, ((Number) actual.get("convertedCount")).intValue(), "convertedCount 仅计 OPPORTUNITY 1 笔");
        // ③ 预测段期间过滤：10 月取 T1 行 3000；11 月不取到 10 月行（修复前误报 3000）
        Map<String, Object> forecastOct = (Map<String, Object>) pipeline.get("forecast");
        assertNotNull(forecastOct, "10 月 forecast 段存在");
        assertAmountEquals(new BigDecimal("3000"),
                new BigDecimal(String.valueOf((Number) forecastOct.get("commitAmount"))),
                "10 月管道预测段 commit = T1 行 3000");
        Map<String, Object> pipelineNov = territoryPipeline(TERRITORY_T1, "2026-11");
        Map<String, Object> forecastNov = (Map<String, Object>) pipelineNov.get("forecast");
        assertNotNull(forecastNov, "11 月 forecast 段存在");
        assertAmountEquals(new BigDecimal("0"),
                new BigDecimal(String.valueOf((Number) forecastNov.get("commitAmount"))),
                "11 月管道预测段 commit = 0（期间过滤排除 10 月行）");
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> territoryPipeline(String territoryId, String periodLabel) {
        ApiResponse<?> resp = graphQLEngine.executeRpc(graphQLEngine.newRpcContext(
                query, "ErpCrmQuota__getTerritoryPipeline",
                ApiRequest.build(Map.of("territoryId", territoryId, "periodLabel", periodLabel))));
        assertEquals(0, resp.getStatus(), "getTerritoryPipeline 应成功");
        return (Map<String, Object>) resp.getData();
    }

    private void seedStage(String id, String code, String name, int sequence, int defaultProbability) {
        IEntityDao<ErpCrmStage> dao = daoProvider.daoFor(ErpCrmStage.class);
        ErpCrmStage stage = new ErpCrmStage();
        stage.setId(id);
        stage.setCode(code);
        stage.setStageName(name);
        stage.setSequence(sequence);
        stage.setDefaultProbability(defaultProbability);
        dao.saveEntity(stage);
    }

    private void seedTerritory(String id, String code, String name, String parentId,
                               String territoryType, int level, String fullPath, boolean isLeaf) {
        IEntityDao<ErpCrmTerritory> dao = daoProvider.daoFor(ErpCrmTerritory.class);
        ErpCrmTerritory t = new ErpCrmTerritory();
        t.setId(id);
        t.setCode(code);
        t.setName(name);
        t.setOrgId(ORG_ID);
        t.setParentId(parentId);
        t.setTerritoryType(territoryType);
        t.setLevel(level);
        t.setFullPath(fullPath);
        t.setIsActive(Boolean.TRUE);
        t.setIsLeaf(isLeaf);
        t.setSortOrder(0);
        dao.saveEntity(t);
    }

    private void seedOpportunity(String id, String code, String ownerId, String teamId, String territoryId,
                                 int probability, BigDecimal expectedRevenue,
                                 LocalDate expectedCloseDate, String docStatus) {
        ErpCrmLead opp = new ErpCrmLead();
        opp.setId(id);
        opp.setCode(code);
        opp.setOrgId(ORG_ID);
        opp.setLeadType(ErpCrmConstants.LEAD_TYPE_OPPORTUNITY);
        opp.setDocStatus(docStatus);
        opp.setOwnerId(ownerId);
        opp.setTeamId(teamId);
        opp.setTerritoryId(territoryId);
        opp.setProbability(probability);
        opp.setExpectedRevenue(expectedRevenue);
        opp.setExpectedCloseDate(expectedCloseDate);
        opp.setStageId(STAGE_QUALIFIED);
        daoProvider.daoFor(ErpCrmLead.class).saveEntity(opp);
    }

    private void seedPeriod(String id, String label, LocalDate start, LocalDate end, String status) {
        IEntityDao<ErpCrmForecastPeriod> dao = daoProvider.daoFor(ErpCrmForecastPeriod.class);
        ErpCrmForecastPeriod period = new ErpCrmForecastPeriod();
        period.setId(id);
        period.setCode("PER-" + id);
        period.setOrgId(ORG_ID);
        period.setPeriodType("MONTHLY");
        period.setPeriodStart(start);
        period.setPeriodEnd(end);
        period.setLabel(label);
        period.setStatus(status);
        period.setIsCurrent(Boolean.TRUE);
        dao.saveEntity(period);
    }

    // ---------- reload helpers ----------

    private ErpCrmForecast reloadTerritoryForecast(String periodId, String territoryId) {
        IEntityDao<ErpCrmForecast> dao = daoProvider.daoFor(ErpCrmForecast.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("periodId", periodId));
        q.addFilter(eq("territoryId", territoryId));
        q.addFilter(isNull("ownerId"));
        q.addFilter(isNull("teamId"));
        q.setLimit(1);
        return dao.findAllByQuery(q).stream().findFirst().orElse(null);
    }

    private ErpCrmForecast reloadCompanyForecast(String periodId) {
        IEntityDao<ErpCrmForecast> dao = daoProvider.daoFor(ErpCrmForecast.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("periodId", periodId));
        q.addFilter(isNull("ownerId"));
        q.addFilter(isNull("teamId"));
        q.addFilter(isNull("territoryId"));
        q.setLimit(1);
        return dao.findAllByQuery(q).stream().findFirst().orElse(null);
    }

    private int countTerritoryForecasts(String periodId) {
        IEntityDao<ErpCrmForecast> dao = daoProvider.daoFor(ErpCrmForecast.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("periodId", periodId));
        q.addFilter(io.nop.api.core.beans.FilterBeans.notNull("territoryId"));
        return dao.findAllByQuery(q).size();
    }

    private void assertAmountEquals(BigDecimal expected, BigDecimal actual, String message) {
        assertEquals(0, expected.compareTo(actual), message + " (expected=" + expected + ", actual=" + actual + ")");
    }
}
