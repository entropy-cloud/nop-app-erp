package app.erp.ast.service.dashboard;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.ast.dao.entity.ErpAstAsset;
import app.erp.ast.dao.entity.ErpAstAssetCategory;
import app.erp.ast.dao.entity.ErpAstCip;
import app.erp.ast.dao.entity.ErpAstDepreciationSchedule;
import app.erp.ast.service.AstFrozenClockExtension;
import app.erp.ast.service.ErpAstConstants;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.time.CoreMetrics;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static io.nop.graphql.core.ast.GraphQLOperationType.query;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 资产看板聚合（{@code ErpAstDashboard__*}）集成测试。覆盖：原值/累计折旧/净值/本期折旧/在建工程余额算术、
 * 类别分布、折旧未计提预警触发/不触发两路径、空数据集零值。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-AST-0040")
@Feature("AST-CARD-005")
public class TestErpAstDashboard extends JunitAutoTestCase {

    @RegisterExtension
    static AstFrozenClockExtension astClock = new AstFrozenClockExtension();

    // 冻结时钟硬化（plan 2026-08-01-1357-1 Phase 3）：期间由冻结参考日派生为常量，
    // 与 ErpAstDashboardBizModel 经 CoreMetrics.currentDate() 派生的当期一致，消除月初翻车税。
    private static final String CURRENT_PERIOD =
            AstFrozenClockExtension.REFERENCE_DATE.getYear() + "-" + String.format("%02d", AstFrozenClockExtension.REFERENCE_DATE.getMonthValue());

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testKpiEmptyDatasetReturnsZeros() {
        Map<String, Object> kpi = kpi();
        assertEquals(0, ((BigDecimal) kpi.get("originalValue")).compareTo(BigDecimal.ZERO));
        assertEquals(0, ((BigDecimal) kpi.get("accumulatedDepreciation")).compareTo(BigDecimal.ZERO));
        assertEquals(0, ((BigDecimal) kpi.get("netBookValue")).compareTo(BigDecimal.ZERO));
        assertEquals(0, ((BigDecimal) kpi.get("periodDepreciation")).compareTo(BigDecimal.ZERO));
        assertEquals(0, ((BigDecimal) kpi.get("cipBalance")).compareTo(BigDecimal.ZERO));
    }

    @Test
    public void testKpiAggregationArithmetic() {
        ormTemplate.runInSession(() -> {
            // 资产 A: 原值 1000, 累计折旧 200 → 净值 800
            seedAsset("101", "11", new BigDecimal("1000"), new BigDecimal("200"),
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            // 资产 B: 原值 3000, 累计折旧 500 → 净值 2500
            seedAsset("102", "12", new BigDecimal("3000"), new BigDecimal("500"),
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            // 非 IN_SERVICE 资产不计入（SCRAPPED）
            seedAsset("103", "11", new BigDecimal("9999"), new BigDecimal("0"),
                    ErpAstConstants.ASSET_STATUS_SCRAPPED);
            // 本期已计提折旧：A 分摊 50, B 分摊 80 → 合计 130
            seedDepreciationSchedule("201", "101", CURRENT_PERIOD,
                    new BigDecimal("50"), ErpAstConstants.SCHEDULE_STATUS_EXECUTED);
            seedDepreciationSchedule("202", "102", CURRENT_PERIOD,
                    new BigDecimal("80"), ErpAstConstants.SCHEDULE_STATUS_EXECUTED);
            // PENDING 状态不计入本期折旧
            // WI20 桶2：UK_AST_DEPRECIATION_ASSET_PERIOD 执法后同 (asset,period) 不允许两行；
            // PENDING 行改挂到独立资产 104（IN_SERVICE，0 值），保留「同期间 PENDING 不计入」的断言语义
            seedAsset("104", "11", new BigDecimal("0"), new BigDecimal("0"),
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            seedDepreciationSchedule("203", "104", CURRENT_PERIOD,
                    new BigDecimal("999"), ErpAstConstants.SCHEDULE_STATUS_PENDING);
            // 在建工程：未转固 600 + 已转固 100（不计入）
            // P2-CK-ast-010：KPI 余额聚合源 = CostItem.postedTransferFlag=false（修复前汇总头表
            // accumulatedCost）——夹具按新口径补 CostItem 行：301 未转固 600 / 302 已转固 100。
            seedCip("301", new BigDecimal("600"), false);
            seedCip("302", new BigDecimal("100"), true);
            seedCipCostItem("3011", "301", new BigDecimal("600"), false);
            seedCipCostItem("3012", "302", new BigDecimal("100"), true);
        });

        Map<String, Object> kpi = kpi();
        // 原值 1000+3000=4000（SCRAPPED 不计入）
        assertEquals(0, ((BigDecimal) kpi.get("originalValue")).compareTo(new BigDecimal("4000")));
        // 累计折旧 200+500=700
        assertEquals(0, ((BigDecimal) kpi.get("accumulatedDepreciation")).compareTo(new BigDecimal("700")));
        // 净值 4000-700=3300
        assertEquals(0, ((BigDecimal) kpi.get("netBookValue")).compareTo(new BigDecimal("3300")));
        // 本期折旧 50+80=130（PENDING 不计入）
        assertEquals(0, ((BigDecimal) kpi.get("periodDepreciation")).compareTo(new BigDecimal("130")));
        // 在建工程 600（已转固不计入）
        assertEquals(0, ((BigDecimal) kpi.get("cipBalance")).compareTo(new BigDecimal("600")));
    }

    @Test
    public void testAssetCategoryDistribution() {
        ormTemplate.runInSession(() -> {
            seedCategory("21", "机器设备");
            seedCategory("22", "交通工具");
            // 类别 21: 原值 1000 折旧 200 → 净值 800
            seedAsset("111", "21", new BigDecimal("1000"), new BigDecimal("200"),
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            // 类别 21: 原值 500 折旧 100 → 净值 400（类别 21 合计 1200）
            seedAsset("112", "21", new BigDecimal("500"), new BigDecimal("100"),
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            // 类别 22: 原值 2000 折旧 0 → 净值 2000
            seedAsset("113", "22", new BigDecimal("2000"), new BigDecimal("0"),
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
        });
        List<Map<String, Object>> dist = categoryDistribution();
        assertEquals(2, dist.size(), "2 个类别");
        // 类别 22 净值 2000 > 类别 21 净值 1200 → 22 排第一
        assertEquals("22", dist.get(0).get("categoryId"));
        assertEquals("交通工具", dist.get(0).get("categoryName"), "类别名称已解析");
        assertEquals(0, ((BigDecimal) dist.get(0).get("netBookValue")).compareTo(new BigDecimal("2000")));
        assertEquals("21", dist.get(1).get("categoryId"));
        assertEquals("机器设备", dist.get(1).get("categoryName"), "类别名称已解析");
        assertEquals(0, ((BigDecimal) dist.get(1).get("netBookValue")).compareTo(new BigDecimal("1200")));
    }

    @Test
    public void testDepreciationMissingAlertTriggers() {
        ormTemplate.runInSession(() -> {
            // 资产 A: IN_SERVICE 但本期无 EXECUTED 折旧 → 触发预警
            seedAsset("121", "31", new BigDecimal("1000"), new BigDecimal("0"),
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            // 资产 B: IN_SERVICE 且本期有 EXECUTED 折旧 → 不触发
            seedAsset("122", "31", new BigDecimal("2000"), new BigDecimal("0"),
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            seedDepreciationSchedule("221", "122", CURRENT_PERIOD,
                    new BigDecimal("100"), ErpAstConstants.SCHEDULE_STATUS_EXECUTED);
            // 资产 C: 非 IN_SERVICE → 不计入
            seedAsset("123", "31", new BigDecimal("3000"), new BigDecimal("0"),
                    ErpAstConstants.ASSET_STATUS_IDLE);
        });
        List<Map<String, Object>> alerts = depreciationAlerts();
        assertEquals(1, alerts.size(), "仅资产 A 触发预警");
        assertEquals("121", alerts.get(0).get("assetId"));
    }

    @Test
    public void testTrendMonthlySeries() {
        String lastMonth = minusMonthsPeriod(1);
        ormTemplate.runInSession(() -> {
            seedDepreciationSchedule("231", "141", CURRENT_PERIOD,
                    new BigDecimal("150"), ErpAstConstants.SCHEDULE_STATUS_EXECUTED);
            seedDepreciationSchedule("232", "142", lastMonth,
                    new BigDecimal("250"), ErpAstConstants.SCHEDULE_STATUS_EXECUTED);
        });
        List<Map<String, Object>> trend = dashboardTrend(2);
        assertEquals(2, trend.size(), "近 2 月序列长度");
        BigDecimal total = BigDecimal.ZERO;
        for (Map<String, Object> row : trend) {
            total = total.add((BigDecimal) row.get("depreciationAmount"));
        }
        assertEquals(0, total.compareTo(new BigDecimal("400")), "近 2 月折旧合计 150+250=400");
    }

    /**
     * P2-CK-ast-010 回归：部分转固后 cipBalance = 未转固成本（按 CostItem postedTransferFlag=false 汇总）。
     * 修复前汇总 CIP 头表 accumulatedCost——部分转固（CostItem 整行置 postedTransferFlag=true，头表只增不减）
     * 后已转固部分被双计：夹具 CIP-B 头表累计 700，其中 100 已转固 → KPI 余额应为 600 而非 700；
     * 完工 CIP-C 的未转固成本行不计入（父 CIP isCompleted=true 排除）。
     */
    @Test
    public void testAst010CipBalanceExcludesTransferredCost() {
        ormTemplate.runInSession(() -> {
            // CIP-A：在建、未转固 400 → 全额计入
            seedCip("401", new BigDecimal("400"), false);
            seedCipCostItem("4011", "401", new BigDecimal("400"), false);
            // CIP-B：在建、头表累计 700 = 未转固 600 + 已转固 100（部分转固）→ 仅 600 计入
            seedCip("402", new BigDecimal("700"), false);
            seedCipCostItem("4021", "402", new BigDecimal("600"), false);
            seedCipCostItem("4022", "402", new BigDecimal("100"), true);
            // CIP-C：已完工（父 CIP 排除）——其未转固成本行不进 KPI 余额
            seedCip("403", new BigDecimal("999"), true);
            seedCipCostItem("4031", "403", new BigDecimal("999"), false);
        });

        Map<String, Object> kpi = kpi();
        assertEquals(0, ((BigDecimal) kpi.get("cipBalance")).compareTo(new BigDecimal("1000")),
                "cipBalance = 未转固成本 400+600=1000（已转固 100 与完工 CIP 999 均不计入；修复前=1707 双计）");
    }

    // ---------- 引擎通道（合规：BizModel 方法经 IGraphQLEngine 调用，业务断言不变） ----------

    @SuppressWarnings("unchecked")
    private Map<String, Object> kpi() {
        return (Map<String, Object>) executeRpc("ErpAstDashboard__getDashboardKpi", Map.of()).getData();
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> categoryDistribution() {
        return (List<Map<String, Object>>) executeRpc("ErpAstDashboard__getAssetCategoryDistribution", Map.of()).getData();
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> depreciationAlerts() {
        return (List<Map<String, Object>>) executeRpc("ErpAstDashboard__findDepreciationMissingAlert", Map.of()).getData();
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> dashboardTrend(int months) {
        return (List<Map<String, Object>>) executeRpc("ErpAstDashboard__getDashboardTrend", Map.of("months", months)).getData();
    }

    private ApiResponse<?> executeRpc(String action, Map<String, Object> data) {
        return graphQLEngine.executeRpc(graphQLEngine.newRpcContext(query, action, ApiRequest.build(data)));
    }

    private void seedCategory(String id, String name) {
        IEntityDao<ErpAstAssetCategory> dao = daoProvider.daoFor(ErpAstAssetCategory.class);
        ErpAstAssetCategory c = dao.newEntity();
        c.orm_propValue(1, id);
        c.setCode("CAT-" + id);
        c.setName(name);
        dao.saveEntity(c);
    }

    private void seedAsset(String id, String categoryId, BigDecimal originalValue,
                           BigDecimal accumulatedDepreciation, String status) {
        IEntityDao<ErpAstAsset> dao = daoProvider.daoFor(ErpAstAsset.class);
        ErpAstAsset a = dao.newEntity();
        a.orm_propValue(1, id);
        a.setCode("AST-" + id);
        a.setName("资产-" + id);
        a.setOrgId("1");
        a.setCategoryId(categoryId);
        a.setAcquisitionDate(LocalDate.of(2026, 1, 1));
        a.setCurrencyId("1");
        a.setOriginalValue(originalValue);
        a.setCurrentValue(originalValue);
        a.setResidualValue(BigDecimal.ZERO);
        a.setDepreciationMethod("STRAIGHT_LINE");
        a.setUsefulLifeMonths(60);
        a.setAccumulatedDepreciation(accumulatedDepreciation);
        a.setNetBookValue(originalValue.subtract(accumulatedDepreciation));
        a.setStatus(status);
        dao.saveEntity(a);
    }

    private void seedDepreciationSchedule(String id, String assetId, String period,
                                          BigDecimal actualAmount, String status) {
        IEntityDao<ErpAstDepreciationSchedule> dao = daoProvider.daoFor(ErpAstDepreciationSchedule.class);
        ErpAstDepreciationSchedule s = dao.newEntity();
        s.orm_propValue(1, id);
        s.setAssetId(assetId);
        s.setOrgId("1");
        s.setPeriod(period);
        s.setPlannedAmount(actualAmount);
        s.setActualAmount(actualAmount);
        s.setAccumulatedDepreciation(actualAmount);
        s.setNetBookValue(actualAmount);
        s.setStatus(status);
        s.setBusinessDate(CoreMetrics.currentDate());
        dao.saveEntity(s);
    }

    private void seedCip(String id, BigDecimal balance, boolean completed) {
        IEntityDao<ErpAstCip> dao = daoProvider.daoFor(ErpAstCip.class);
        ErpAstCip c = dao.newEntity();
        c.orm_propValue(1, id);
        c.setCode("CIP-" + id);
        c.setName("在建工程-" + id);
        c.setOrgId("1");
        c.setCategoryId("1");
        c.setBusinessDate(LocalDate.of(2026, 1, 1));
        c.setAccumulatedCost(balance);
        c.setIsCompleted(completed);
        c.setStatus(ErpAstConstants.ASSET_STATUS_DRAFT);
        c.setCurrencyId("1");
        c.setExchangeRate(BigDecimal.ONE);
        c.setAmountSource(balance);
        c.setAmountFunctional(balance);
        dao.saveEntity(c);
    }

    /** P2-CK-ast-010：KPI 余额聚合源 CostItem 行（postedTransferFlag 标记转固粒度）。 */
    private void seedCipCostItem(String id, String cipId, BigDecimal amount, boolean postedTransfer) {
        IEntityDao<app.erp.ast.dao.entity.ErpAstCipCostItem> dao =
                daoProvider.daoFor(app.erp.ast.dao.entity.ErpAstCipCostItem.class);
        app.erp.ast.dao.entity.ErpAstCipCostItem item = dao.newEntity();
        item.orm_propValue(1, id);
        item.setCipId(cipId);
        item.setOrgId("1");
        item.setLineNo(1);
        item.setCostType(ErpAstConstants.CIP_COST_TYPE_PURCHASE);
        item.setAmountSource(amount);
        item.setExchangeRate(BigDecimal.ONE);
        item.setAmountFunctional(amount);
        item.setPostedTransferFlag(postedTransfer);
        item.setCurrencyId("1");
        item.setBusinessDate(LocalDate.of(2026, 1, 1));
        dao.saveEntity(item);
    }

    private static String minusMonthsPeriod(int monthsAgo) {
        LocalDate d = CoreMetrics.currentDate().minusMonths(monthsAgo);
        return d.getYear() + "-" + String.format("%02d", d.getMonthValue());
    }
}
