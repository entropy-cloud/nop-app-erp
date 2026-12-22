package app.erp.prj.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.fin.dao.entity.ErpFinAccountingPeriod;
import app.erp.fin.service.ErpFinConstants;
import app.erp.md.dao.entity.ErpMdAcctSchema;
import app.erp.md.dao.entity.ErpMdPartner;
import app.erp.md.service.ErpMdConstants;
import app.erp.prj.biz.IErpPrjProjectPnlBiz;
import app.erp.prj.biz.IErpPrjBillingBiz;
import app.erp.prj.dao.entity.ErpPrjBilling;
import app.erp.prj.dao.entity.ErpPrjBudget;
import app.erp.prj.dao.entity.ErpPrjBudgetLine;
import app.erp.prj.dao.entity.ErpPrjCostCollection;
import app.erp.prj.dao.entity.ErpPrjCostCollectionLine;
import app.erp.prj.dao.entity.ErpPrjProject;
import app.erp.prj.dao.entity.ErpPrjProjectPnl;
import app.erp.prj.dao.entity.ErpPrjProjectType;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.exceptions.NopException;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.core.context.IServiceContext;
import io.nop.core.context.ServiceContextImpl;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static io.nop.api.core.beans.FilterBeans.eq;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 项目损益汇总计算引擎端到端单测（plan 2026-07-07-0305-1 Phase 4）。验证：
 * <ul>
 *   <li>含 Billing 收入 + 四类成本项目的 refreshPnl：毛利/毛利率数值与手算一致。</li>
 *   <li>空项目产出零行汇总（不报错）。</li>
 *   <li>非法期间（periodFrom 晚于 periodTo）抛 {@link ErpPrjErrors#ERR_PRJ_PNL_PERIOD_INVALID}。</li>
 *   <li>重算幂等：同期间重算不产生重复行，数值更新。</li>
 * </ul>
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-PRJ-0027")
@Feature("PRJ-PROFITABILITY-004")
public class TestErpPrjProjectPnl extends JunitAutoTestCase {

    @RegisterExtension
    static PrjFrozenClockExtension frozenClock = new PrjFrozenClockExtension();

    private static final IServiceContext CTX = new ServiceContextImpl();

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IErpPrjProjectPnlBiz pnlBiz;
    @Inject
    IErpPrjBillingBiz billingBiz;

    @Test
    public void testRefreshPnlWithRevenueAndFourCategoryCost() {
        String[] holder = new String[1];
        ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-07");
            seedAcctSchema("1");
            String subjectId = seedSubject("5101", "项目成本");
            String projectTypeId = seedProjectType("PT-PNL", "损益", subjectId);
            String customerId = seedPartner("CUST-PNL", "测试客户");
            String projectId = seedProject("PRJ-PNL-001", "损益汇总项目", projectTypeId,
                    ErpPrjConstants.PROJECT_STATUS_OPEN);
            holder[0] = projectId;

            seedBilling("B-PNL-001", projectId, customerId, "10000");
            String ccId = seedCostCollection("CC-PNL-001", projectId);
            seedCostLine(ccId, ErpPrjConstants.COST_CATEGORY_LABOR, "2000");
            seedCostLine(ccId, ErpPrjConstants.COST_CATEGORY_MATERIAL, "1500");
            seedCostLine(ccId, ErpPrjConstants.COST_CATEGORY_EXPENSE, "1000");
            seedCostLine(ccId, ErpPrjConstants.COST_CATEGORY_SUBCONTRACT, "1500");

            String budgetId = seedBudget("BG-PNL-001", projectId, "20000");
            seedBudgetLine(budgetId, ErpPrjConstants.COST_CATEGORY_LABOR, "8000", "3000");
            return null;
        });

        ErpPrjProjectPnl pnl = ormTemplate.runInSession(session -> pnlBiz.refreshPnl(holder[0], null, null, CTX));

        assertEquals(0, pnl.getRevenueAmount().compareTo(new BigDecimal("10000")), "收入合计=10000");
        assertEquals(0, pnl.getCostLabor().compareTo(new BigDecimal("2000")), "人工成本=2000");
        assertEquals(0, pnl.getCostMaterial().compareTo(new BigDecimal("1500")), "物料成本=1500");
        assertEquals(0, pnl.getCostExpense().compareTo(new BigDecimal("1000")), "费用成本=1000");
        assertEquals(0, pnl.getCostSubcontract().compareTo(new BigDecimal("1500")), "分包成本=1500");
        assertEquals(0, pnl.getTotalCost().compareTo(new BigDecimal("6000")), "成本合计=6000");
        assertEquals(0, pnl.getGrossProfit().compareTo(new BigDecimal("4000")), "毛利=4000");
        assertEquals(0, pnl.getGrossMarginPct().compareTo(new BigDecimal("40.0000")), "毛利率=40%");
        assertEquals(0, pnl.getCommittedCost().compareTo(new BigDecimal("3000")), "已承诺成本=3000");
        assertEquals(0, pnl.getBudgetAmount().compareTo(new BigDecimal("20000")), "预算=20000");
        // EAC = totalCost + max(budget - committed, 0) = 6000 + 17000 = 23000
        assertEquals(0, pnl.getForecastCompleteCost().compareTo(new BigDecimal("23000")), "EAC=23000");
        assertEquals(ErpPrjConstants.PNL_CALC_STATUS_CALCULATED, pnl.getCalcStatus());
    }

    @Test
    public void testEmptyProjectProducesZeroPnl() {
        String[] holder = new String[1];
        ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-07");
            seedAcctSchema("1");
            String subjectId = seedSubject("5101", "项目成本");
            String projectTypeId = seedProjectType("PT-EMPTY", "空项目", subjectId);
            String projectId = seedProject("PRJ-EMPTY-001", "空损益项目", projectTypeId,
                    ErpPrjConstants.PROJECT_STATUS_OPEN);
            holder[0] = projectId;
            return null;
        });

        ErpPrjProjectPnl pnl = ormTemplate.runInSession(session -> pnlBiz.refreshPnl(holder[0], null, null, CTX));

        assertEquals(0, pnl.getRevenueAmount().compareTo(BigDecimal.ZERO), "收入=0");
        assertEquals(0, pnl.getTotalCost().compareTo(BigDecimal.ZERO), "成本=0");
        assertEquals(0, pnl.getGrossProfit().compareTo(BigDecimal.ZERO), "毛利=0");
        assertEquals(0, pnl.getGrossMarginPct().compareTo(BigDecimal.ZERO), "毛利率=0（收入为零）");
        assertEquals(ErpPrjConstants.PNL_CALC_STATUS_CALCULATED, pnl.getCalcStatus());
    }

    @Test
    public void testInvalidPeriodThrows() {
        String[] holder = new String[1];
        ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-07");
            seedAcctSchema("1");
            String subjectId = seedSubject("5101", "项目成本");
            String projectTypeId = seedProjectType("PT-INV", "非法期间", subjectId);
            String projectId = seedProject("PRJ-INV-001", "非法期间项目", projectTypeId,
                    ErpPrjConstants.PROJECT_STATUS_OPEN);
            holder[0] = projectId;
            return null;
        });

        NopException ex = assertThrows(NopException.class, () ->
                ormTemplate.runInSession(session -> pnlBiz.refreshPnl(holder[0], LocalDate.of(2026, 7, 31), LocalDate.of(2026, 7, 1), CTX)));
        assertEquals(ErpPrjErrors.ERR_PRJ_PNL_PERIOD_INVALID.getErrorCode(), ex.getErrorCode());
    }

    @Test
    public void testRecalcIsIdempotent() {
        String[] holder = new String[1];
        ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-07");
            seedAcctSchema("1");
            String subjectId = seedSubject("5101", "项目成本");
            String projectTypeId = seedProjectType("PT-IDEM", "幂等", subjectId);
            String customerId = seedPartner("CUST-IDEM", "幂等客户");
            String projectId = seedProject("PRJ-IDEM-PNL-001", "幂等损益项目", projectTypeId,
                    ErpPrjConstants.PROJECT_STATUS_OPEN);
            holder[0] = projectId;
            seedBilling("B-IDEM-001", projectId, customerId, "5000");
            return null;
        });

        ErpPrjProjectPnl first = ormTemplate.runInSession(session -> pnlBiz.refreshPnl(holder[0], null, null, CTX));
        ErpPrjProjectPnl second = ormTemplate.runInSession(session -> pnlBiz.refreshPnl(holder[0], null, null, CTX));

        assertEquals(first.getId(), second.getId(), "重算幂等：同期间不产生重复行");
        assertEquals(1, countPnlForProject(holder[0]), "仅一行汇总");
        assertEquals(0, second.getRevenueAmount().compareTo(new BigDecimal("5000")), "收入数值保持一致");
    }

    /**
     * P1-CK-prj-002：开票单 BizModel save/update 触发 amountFunctional 联动（totalAmount × exchangeRate）。
     * 修复前 amountFunctional 全仓零 writer（默认 0）——PnL 收入/结算收入读该字段恒 0，
     * 开票金额 totalAmount 永不进入收入计算。
     */
    @Test
    public void testBillingSaveSyncsAmountFunctional() {
        String[] holder = new String[2];
        ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-07");
            seedAcctSchema("1");
            String subjectId = seedSubject("5101", "项目成本");
            String projectTypeId = seedProjectType("PT-BILL-SYNC", "开票联动", subjectId);
            String customerId = seedPartner("CUST-SYNC", "联动客户");
            String projectId = seedProject("PRJ-BILL-SYNC-001", "开票联动测试项目", projectTypeId,
                    ErpPrjConstants.PROJECT_STATUS_OPEN);
            holder[0] = projectId;
            holder[1] = customerId;
            return null;
        });

        // 单币种 rate=1：amountFunctional = 10000 × 1 = 10000
        java.util.Map<String, Object> data1 = new java.util.LinkedHashMap<>();
        data1.put("code", "B-SYNC-001");
        data1.put("projectId", holder[0]);
        data1.put("customerId", holder[1]);
        data1.put("businessDate", "2026-07-15");
        data1.put("exchangeRate", 1);
        data1.put("totalAmount", 10000);
        data1.put("docStatus", ErpPrjConstants.DOC_STATUS_DRAFT);
        data1.put("approveStatus", ErpPrjConstants.APPROVE_STATUS_UNSUBMITTED);
        ErpPrjBilling b1 = ormTemplate.runInSession(session -> billingBiz.save(data1, CTX));
        assertEquals(0, b1.getAmountFunctional().compareTo(new BigDecimal("10000.00")),
                "单币种 amountFunctional=totalAmount×1");

        // 多币种 rate=0.85：amountFunctional = 5000 × 0.85 = 4250
        java.util.Map<String, Object> data2 = new java.util.LinkedHashMap<>();
        data2.put("code", "B-SYNC-002");
        data2.put("projectId", holder[0]);
        data2.put("customerId", holder[1]);
        data2.put("businessDate", "2026-07-15");
        data2.put("exchangeRate", new java.math.BigDecimal("0.85"));
        data2.put("totalAmount", 5000);
        data2.put("docStatus", ErpPrjConstants.DOC_STATUS_DRAFT);
        data2.put("approveStatus", ErpPrjConstants.APPROVE_STATUS_UNSUBMITTED);
        ErpPrjBilling b2 = ormTemplate.runInSession(session -> billingBiz.save(data2, CTX));
        assertEquals(0, b2.getAmountFunctional().compareTo(new BigDecimal("4250.0000")),
                "多币种 amountFunctional=totalAmount×exchangeRate");
    }

    // ---------- seed helpers ----------

    private void seedBilling(String code, String projectId, String customerId, String amountFunctional) {
        IEntityDao<ErpPrjBilling> dao = daoProvider.daoFor(ErpPrjBilling.class);
        ErpPrjBilling b = new ErpPrjBilling();
        b.setCode(code);
        b.setProjectId(projectId);
        b.setOrgId("1");
        b.setCustomerId(customerId);
        b.setBusinessDate(LocalDate.of(2026, 6, 15));
        b.setCurrencyId("1");
        b.setExchangeRate(BigDecimal.ONE);
        b.setTotalAmount(new BigDecimal(amountFunctional));
        b.setAmountFunctional(new BigDecimal(amountFunctional));
        b.setDocStatus(ErpPrjConstants.DOC_STATUS_APPROVED);
        b.setApproveStatus(ErpPrjConstants.APPROVE_STATUS_APPROVED);
        dao.saveEntity(b);
    }

    private String seedCostCollection(String code, String projectId) {
        IEntityDao<ErpPrjCostCollection> dao = daoProvider.daoFor(ErpPrjCostCollection.class);
        ErpPrjCostCollection cc = new ErpPrjCostCollection();
        cc.setCode(code);
        cc.setProjectId(projectId);
        cc.setOrgId("1");
        cc.setBusinessDate(LocalDate.of(2026, 6, 15));
        cc.setCurrencyId("1");
        cc.setTotalAmount(BigDecimal.ZERO);
        cc.setDocStatus(ErpPrjConstants.DOC_STATUS_APPROVED);
        cc.setApproveStatus(ErpPrjConstants.APPROVE_STATUS_APPROVED);
        cc.setPosted(false);
        cc.setExchangeRate(BigDecimal.ONE);
        cc.setAmountSource(BigDecimal.ZERO);
        cc.setAmountFunctional(BigDecimal.ZERO);
        dao.saveEntity(cc);
        return cc.getId();
    }

    private void seedCostLine(String costCollectionId, String category, String amount) {
        IEntityDao<ErpPrjCostCollectionLine> dao = daoProvider.daoFor(ErpPrjCostCollectionLine.class);
        ErpPrjCostCollectionLine line = new ErpPrjCostCollectionLine();
        line.setCostCollectionId(costCollectionId);
        line.setLineNo(1);
        line.setCostCategory(category);
        line.setAmount(new BigDecimal(amount));
        dao.saveEntity(line);
    }

    private String seedBudget(String code, String projectId, String totalAmount) {
        IEntityDao<ErpPrjBudget> dao = daoProvider.daoFor(ErpPrjBudget.class);
        ErpPrjBudget bg = new ErpPrjBudget();
        bg.setCode(code);
        bg.setProjectId(projectId);
        bg.setOrgId("1");
        bg.setBusinessDate(LocalDate.of(2026, 7, 1));
        bg.setCurrencyId("1");
        bg.setTotalAmount(new BigDecimal(totalAmount));
        bg.setDocStatus(ErpPrjConstants.DOC_STATUS_APPROVED);
        bg.setApproveStatus(ErpPrjConstants.APPROVE_STATUS_APPROVED);
        dao.saveEntity(bg);
        return bg.getId();
    }

    private void seedBudgetLine(String budgetId, String category, String planned, String committed) {
        IEntityDao<ErpPrjBudgetLine> dao = daoProvider.daoFor(ErpPrjBudgetLine.class);
        ErpPrjBudgetLine line = new ErpPrjBudgetLine();
        line.setBudgetId(budgetId);
        line.setLineNo(1);
        line.setCostCategory(category);
        line.setPlannedAmount(new BigDecimal(planned));
        line.setCommittedAmount(new BigDecimal(committed));
        line.setActualAmount(BigDecimal.ZERO);
        dao.saveEntity(line);
    }

    private int countPnlForProject(String projectId) {
        IEntityDao<ErpPrjProjectPnl> dao = daoProvider.daoFor(ErpPrjProjectPnl.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("projectId", projectId));
        return dao.findAllByQuery(q).size();
    }

    private String seedProject(String code, String name, String projectTypeId, String status) {
        IEntityDao<ErpPrjProject> dao = daoProvider.daoFor(ErpPrjProject.class);
        ErpPrjProject p = new ErpPrjProject();
        p.setCode(code);
        p.setName(name);
        p.setOrgId("1");
        p.setProjectTypeId(projectTypeId);
        p.setCurrencyId("1");
        p.setStatus(status);
        p.setBudget(new BigDecimal("100000"));
        p.setActualCost(BigDecimal.ZERO);
        dao.saveEntity(p);
        return p.getId();
    }

    private String seedProjectType(String code, String name, String defaultSubjectId) {
        IEntityDao<ErpPrjProjectType> dao = daoProvider.daoFor(ErpPrjProjectType.class);
        ErpPrjProjectType t = new ErpPrjProjectType();
        t.setCode(code);
        t.setName(name);
        t.setDefaultSubjectId(defaultSubjectId);
        dao.saveEntity(t);
        return t.getId();
    }

    private String seedPartner(String code, String name) {
        IEntityDao<ErpMdPartner> dao = daoProvider.daoFor(ErpMdPartner.class);
        ErpMdPartner p = new ErpMdPartner();
        p.setCode(code);
        p.setName(name);
        p.setPartnerType("CUSTOMER");
        p.setStatus(ErpMdConstants.ACTIVE_STATUS_ACTIVE);
        dao.saveEntity(p);
        return p.getId();
    }

    private String seedSubject(String code, String name) {
        IEntityDao<app.erp.md.dao.entity.ErpMdSubject> dao = daoProvider.daoFor(app.erp.md.dao.entity.ErpMdSubject.class);
        app.erp.md.dao.entity.ErpMdSubject s = new app.erp.md.dao.entity.ErpMdSubject();
        s.setCode(code);
        s.setName(name);
        s.setSubjectClass("EXPENSE");
        s.setDirection(ErpFinConstants.DC_DEBIT);
        s.setStatus(ErpMdConstants.ACTIVE_STATUS_ACTIVE);
        dao.saveEntity(s);
        return s.getId();
    }

    private void seedAcctSchema(String orgId) {
        IEntityDao<ErpMdAcctSchema> dao = daoProvider.daoFor(ErpMdAcctSchema.class);
        ErpMdAcctSchema schema = new ErpMdAcctSchema();
        schema.setCode("AS-" + orgId);
        schema.setName("账套-" + orgId);
        schema.setOrgId(orgId);
        schema.setNature("FINANCIAL");
        schema.setFunctionalCurrencyId("1");
        schema.setStatus(ErpMdConstants.ACTIVE_STATUS_ACTIVE);
        dao.saveEntity(schema);
    }

    private void seedOpenPeriod(String code) {
        IEntityDao<ErpFinAccountingPeriod> dao = daoProvider.daoFor(ErpFinAccountingPeriod.class);
        ErpFinAccountingPeriod period = new ErpFinAccountingPeriod();
        period.setCode(code);
        period.setName(code);
        period.setOrgId("1");
        period.setYear(2026);
        period.setMonth(7);
        period.setStartDate(LocalDate.of(2026, 7, 1));
        period.setEndDate(LocalDate.of(2026, 7, 31));
        period.setStatus(ErpFinConstants.PERIOD_STATUS_OPEN);
        dao.saveEntity(period);
    }
}
