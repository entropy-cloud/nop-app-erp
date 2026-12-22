package app.erp.fin.service.entity;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.fin.biz.IErpFinBudgetControlBiz;
import app.erp.fin.biz.IErpFinBudgetLineBiz;
import app.erp.fin.biz.IErpFinBudgetScenarioBiz;
import app.erp.fin.dao.dto.BudgetCheckResult;
import app.erp.fin.dao.dto.BudgetVsActualRow;
import app.erp.fin.dao.entity.ErpFinAccountingPeriod;
import app.erp.fin.dao.entity.ErpFinBudgetControlLog;
import app.erp.fin.dao.entity.ErpFinBudgetLine;
import app.erp.fin.dao.entity.ErpFinBudgetScenario;
import app.erp.fin.dao.entity.ErpFinVoucher;
import app.erp.fin.dao.entity.ErpFinVoucherLine;
import app.erp.md.dao.entity.ErpMdSubject;
import app.erp.fin.service.ErpFinConstants;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.exceptions.NopException;
import io.nop.api.core.time.CoreMetrics;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.core.context.IServiceContext;
import io.nop.core.context.ServiceContextImpl;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static io.nop.api.core.beans.FilterBeans.eq;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 预算管理端到端集成测试（plan 2026-07-10-1100-4 §Phase 2 Proof）。
 *
 * <p>覆盖预算编制→审批→过账→控制→对比→作废全链路（budget.md）：
 * <ul>
 *   <li>场景1：审批 → BUDGET 影子凭证生成 → VoucherLine 聚合预算余额</li>
 *   <li>场景2：HARD 拦截（余量不足抛 ERR_BUDGET_EXCEEDED）</li>
 *   <li>场景3：WARN 放行 + 写 BudgetControlLog</li>
 *   <li>场景4：NONE 不控制（PASS）</li>
 *   <li>场景5：作废 → 红冲 BUDGET 凭证 → 预算余额归零</li>
 * </ul>
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE,
        testConfigFile = "classpath:budget-test.yaml")
@TestCase("TC-FIN-0080")
@Feature("FIN-BUDGET-013")
public class TestErpFinBudgetEndToEnd extends JunitAutoTestCase {

    private static final IServiceContext CTX = new ServiceContextImpl();

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IErpFinBudgetScenarioBiz scenarioBiz;
    @Inject
    IErpFinBudgetControlBiz budgetControlBiz;
    @Inject
    IErpFinBudgetLineBiz budgetLineBiz;

    @Test
    public void testApproveGeneratesBudgetVoucher() {
        String[] ids = seedReturn(() -> {
            String pid = seedOpenPeriod("2024-06", 2024, 6);
            ErpMdSubject expense = seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT);
            ErpMdSubject income = seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT);
            String scenarioId = seedBudgetScenario("BUD-2024-06", pid, 2024, ErpFinConstants.BUDGET_CONTROL_NONE,
                    expense, income, new BigDecimal("1000"));
            return new String[]{pid, scenarioId};
        });
        String periodId = ids[0];
        String scenarioId = ids[1];

        ormTemplate.runInSession(() -> scenarioBiz.submit(scenarioId, CTX));
        ErpFinBudgetScenario approved = ormTemplate.runInSession(session -> scenarioBiz.approve(scenarioId, CTX));

        assertEquals(ErpFinConstants.BUDGET_STATUS_APPROVED, approved.getDocStatus());
        assertTrue(approved.getVoucherId() != null, "审批后应回写预算凭证 ID");

        // 预算余额从 VoucherLine（关联凭证 postingType=BUDGET）聚合 = 1000
        BigDecimal budgetBalance = budgetAmountForSubject(periodId, "6601");
        assertEquals(0, budgetBalance.compareTo(new BigDecimal("1000")), "预算余额应为 1000");
    }

    @Test
    public void testHardControlBlocked() {
        String[] ids = seedReturn(() -> {
            String pid = seedOpenPeriod("2024-07", 2024, 7);
            ErpMdSubject expense = seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT);
            ErpMdSubject income = seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT);
            String scenarioId = seedBudgetScenario("BUD-2024-07", pid, 2024, ErpFinConstants.BUDGET_CONTROL_HARD,
                    expense, income, new BigDecimal("1000"));
            // 实际凭证：费用 800（NORMAL）
            seedActualVoucher("V-ACT-07", pid, expense, income, new BigDecimal("800"));
            return new String[]{pid, scenarioId};
        });
        String periodId = ids[0];
        String scenarioId = ids[1];
        ErpMdSubject expense = findSubjectByCode("6601");

        ormTemplate.runInSession(() -> scenarioBiz.submit(scenarioId, CTX));
        ormTemplate.runInSession(() -> scenarioBiz.approve(scenarioId, CTX));

        // 余量 = 1000 − 800 = 200 < 300 → HARD 拦截
        assertThrows(NopException.class, () ->
                ormTemplate.runInSession(session -> budgetControlBiz.check(expense.getId(), null, periodId, new BigDecimal("300"),
                        "PURCHASE_ORDER", "PO-001", CTX)),
                "HARD 级别余量不足应抛 NopException(ERR_BUDGET_EXCEEDED)");
    }

    @Test
    public void testWarnControlLogsAndPasses() {
        String[] ids = seedReturn(() -> {
            String pid = seedOpenPeriod("2024-08", 2024, 8);
            ErpMdSubject expense = seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT);
            ErpMdSubject income = seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT);
            String scenarioId = seedBudgetScenario("BUD-2024-08", pid, 2024, ErpFinConstants.BUDGET_CONTROL_WARN,
                    expense, income, new BigDecimal("1000"));
            seedActualVoucher("V-ACT-08", pid, expense, income, new BigDecimal("800"));
            return new String[]{pid, scenarioId};
        });
        String periodId = ids[0];
        String scenarioId = ids[1];
        ErpMdSubject expense = findSubjectByCode("6601");

        ormTemplate.runInSession(() -> scenarioBiz.submit(scenarioId, CTX));
        ormTemplate.runInSession(() -> scenarioBiz.approve(scenarioId, CTX));

        BudgetCheckResult result = ormTemplate.runInSession(session -> budgetControlBiz.check(expense.getId(), null, periodId,
                new BigDecimal("300"), "PURCHASE_ORDER", "PO-002", CTX));

        assertEquals(BudgetCheckResult.ACTION_WARNED, result.getActionResult());
        assertEquals(0, result.getAvailableAmount().compareTo(new BigDecimal("200")));
        assertTrue(countControlLogs("PO-002") >= 1, "WARN 应写预算控制日志");
    }

    @Test
    public void testNoneControlPasses() {
        String[] ids = seedReturn(() -> {
            String pid = seedOpenPeriod("2024-09", 2024, 9);
            ErpMdSubject expense = seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT);
            ErpMdSubject income = seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT);
            String scenarioId = seedBudgetScenario("BUD-2024-09", pid, 2024, ErpFinConstants.BUDGET_CONTROL_NONE,
                    expense, income, new BigDecimal("1000"));
            return new String[]{pid, scenarioId};
        });
        String periodId = ids[0];
        String scenarioId = ids[1];
        ErpMdSubject expense = findSubjectByCode("6601");

        ormTemplate.runInSession(() -> scenarioBiz.submit(scenarioId, CTX));
        ormTemplate.runInSession(() -> scenarioBiz.approve(scenarioId, CTX));

        BudgetCheckResult result = ormTemplate.runInSession(session -> budgetControlBiz.check(expense.getId(), null, periodId,
                new BigDecimal("9999"), "PURCHASE_ORDER", "PO-003", CTX));
        assertEquals(BudgetCheckResult.ACTION_PASS, result.getActionResult());
    }

    @Test
    public void testCancelReversesBudgetVoucher() {
        String[] ids = seedReturn(() -> {
            String pid = seedOpenPeriod("2024-10", 2024, 10);
            ErpMdSubject expense = seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT);
            ErpMdSubject income = seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT);
            String scenarioId = seedBudgetScenario("BUD-2024-10", pid, 2024, ErpFinConstants.BUDGET_CONTROL_NONE,
                    expense, income, new BigDecimal("1000"));
            return new String[]{pid, scenarioId};
        });
        String periodId = ids[0];
        String scenarioId = ids[1];

        ormTemplate.runInSession(() -> scenarioBiz.submit(scenarioId, CTX));
        ormTemplate.runInSession(() -> scenarioBiz.approve(scenarioId, CTX));
        assertEquals(0, budgetAmountForSubject(periodId, "6601").compareTo(new BigDecimal("1000")),
                "审批后预算余额为 1000");

        ErpFinBudgetScenario cancelled = ormTemplate.runInSession(session -> scenarioBiz.cancel(scenarioId, CTX));
        assertEquals(ErpFinConstants.BUDGET_STATUS_CANCELLED, cancelled.getDocStatus());

        // 红冲后净预算余额归零（原凭证 isReversed=true 不计入，红冲凭证 isReversed=true 也不计入）
        assertEquals(0, budgetAmountForSubject(periodId, "6601").compareTo(BigDecimal.ZERO),
                "作废红冲后预算余额应归零");
    }

    @Test
    public void testGetBudgetVsActual() {
        // P1-RC-003 三通道：BUDGET(1000) → budgetAmount；NORMAL(400) → actualAmount；COMMITMENT(200) → commitmentAmount；
        // available = budget − actual − commitment = 1000 − 400 − 200 = 400。
        String[] ids = seedReturn(() -> {
            String pid = seedOpenPeriod("2024-11", 2024, 11);
            ErpMdSubject expense = seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT);
            ErpMdSubject income = seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT);
            String scenarioId = seedBudgetScenario("BUD-2024-11", pid, 2024, ErpFinConstants.BUDGET_CONTROL_NONE,
                    expense, income, new BigDecimal("1000"));
            // 实际凭证：费用 400（NORMAL）
            seedActualVoucher("V-ACT-11", pid, expense, income, new BigDecimal("400"));
            // 承付凭证（postingType=COMMITMENT）：占用 expense 科目 200
            seedCommitmentVoucher("V-CMT-11", pid, expense, new BigDecimal("200"));
            return new String[]{pid, scenarioId};
        });
        String periodId = ids[0];
        String scenarioId = ids[1];
        ErpMdSubject expense = findSubjectByCode("6601");

        ormTemplate.runInSession(() -> scenarioBiz.submit(scenarioId, CTX));
        ormTemplate.runInSession(() -> scenarioBiz.approve(scenarioId, CTX));

        List<BudgetVsActualRow> rows = ormTemplate.runInSession(session -> budgetLineBiz.getBudgetVsActual("1", periodId, expense.getId(), CTX));
        assertEquals(1, rows.size(), "应返回 1 行（费用科目×期间×成本中心）");
        BudgetVsActualRow row = rows.get(0);
        assertEquals(0, row.getBudgetAmount().compareTo(new BigDecimal("1000")), "预算数=1000");
        assertEquals(0, row.getActualAmount().compareTo(new BigDecimal("400")), "实际数=400（不含承付）");
        assertEquals(0, row.getCommitmentAmount().compareTo(new BigDecimal("200")), "承付款=200");
        assertEquals(0, row.getAvailableAmount().compareTo(new BigDecimal("400")),
                "余量=预算1000−实际400−承付200=400（三项式）");
    }

    @Test
    public void testGetBudgetVsActualNoCommitmentDegeneratesToTwoTerm() {
        // P1-RC-003 边界等价：无 COMMITMENT 凭证时 commitmentAmount=0，available 退化为两项式（预算−实际）。
        String[] ids = seedReturn(() -> {
            String pid = seedOpenPeriod("2025-02", 2025, 2);
            ErpMdSubject expense = seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT);
            ErpMdSubject income = seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT);
            String scenarioId = seedBudgetScenario("BUD-2025-02", pid, 2025, ErpFinConstants.BUDGET_CONTROL_NONE,
                    expense, income, new BigDecimal("1000"));
            seedActualVoucher("V-ACT-02", pid, expense, income, new BigDecimal("400"));
            // 无 COMMITMENT 凭证（commitment=0）
            return new String[]{pid, scenarioId};
        });
        String periodId = ids[0];
        String scenarioId = ids[1];
        ErpMdSubject expense = findSubjectByCode("6601");

        ormTemplate.runInSession(() -> scenarioBiz.submit(scenarioId, CTX));
        ormTemplate.runInSession(() -> scenarioBiz.approve(scenarioId, CTX));

        List<BudgetVsActualRow> rows = ormTemplate.runInSession(session -> budgetLineBiz.getBudgetVsActual("1", periodId, expense.getId(), CTX));
        assertEquals(1, rows.size(), "应返回 1 行（费用科目×期间×成本中心）");
        BudgetVsActualRow row = rows.get(0);
        assertEquals(0, row.getBudgetAmount().compareTo(new BigDecimal("1000")), "预算数=1000");
        assertEquals(0, row.getActualAmount().compareTo(new BigDecimal("400")), "实际数=400");
        assertEquals(0, row.getCommitmentAmount().compareTo(BigDecimal.ZERO), "无 COMMITMENT 时 commitmentAmount=0");
        assertEquals(0, row.getAvailableAmount().compareTo(new BigDecimal("600")),
                "available 退化为两项式 = 预算1000−实际400=600");
    }

    @Test
    public void testAvailableDeductsCommitmentSeparately() {
        // P1-MA2-084 三通道分离：available = budget − actual − commitment 显式三项式。
        // 构造 BUDGET(1000) + ACTUAL/NORMAL(300) + COMMITMENT(200) → available 应 = 500。
        String[] ids = seedReturn(() -> {
            String pid = seedOpenPeriod("2024-12", 2024, 12);
            ErpMdSubject expense = seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT);
            ErpMdSubject income = seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT);
            String scenarioId = seedBudgetScenario("BUD-2024-12", pid, 2024, ErpFinConstants.BUDGET_CONTROL_WARN,
                    expense, income, new BigDecimal("1000"));
            seedActualVoucher("V-ACT-12", pid, expense, income, new BigDecimal("300"));
            // 承付凭证（postingType=COMMITMENT）：占用 expense 科目 200
            seedCommitmentVoucher("V-CMT-12", pid, expense, new BigDecimal("200"));
            return new String[]{pid, scenarioId};
        });
        String periodId = ids[0];
        String scenarioId = ids[1];
        ErpMdSubject expense = findSubjectByCode("6601");

        ormTemplate.runInSession(() -> scenarioBiz.submit(scenarioId, CTX));
        ormTemplate.runInSession(() -> scenarioBiz.approve(scenarioId, CTX));

        // amount=100 < available=500 → PASS，断言 available 精确为 500（= 1000 − 300 − 200）
        BudgetCheckResult result = ormTemplate.runInSession(session -> budgetControlBiz.check(expense.getId(), null, periodId,
                new BigDecimal("100"), "PURCHASE_ORDER", "PO-084-1", CTX));
        assertEquals(BudgetCheckResult.ACTION_PASS, result.getActionResult());
        assertEquals(0, result.getAvailableAmount().compareTo(new BigDecimal("500")),
                "available 应 = budget(1000) − actual(300) − commitment(200) = 500（三通道分离）");
    }

    @Test
    public void testCommitmentZeroEquivalentAndReservationCountsAsActual() {
        // P1-MA2-084 回归：(a) commitment=0 时与旧公式等价（available = budget − actual）；
        // (b) RESERVATION 凭证仍计入 actual 通道（不因三通道分离而漏算）。
        String[] ids = seedReturn(() -> {
            String pid = seedOpenPeriod("2025-01", 2025, 1);
            ErpMdSubject expense = seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT);
            ErpMdSubject income = seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT);
            String scenarioId = seedBudgetScenario("BUD-2025-01", pid, 2025, ErpFinConstants.BUDGET_CONTROL_WARN,
                    expense, income, new BigDecimal("1000"));
            seedActualVoucher("V-ACT-01", pid, expense, income, new BigDecimal("300"));
            // RESERVATION 凭证 100（应计入 actual 通道）
            seedReservationVoucher("V-RSV-01", pid, expense, new BigDecimal("100"));
            // 无 COMMITMENT 凭证（commitment=0）
            return new String[]{pid, scenarioId};
        });
        String periodId = ids[0];
        String scenarioId = ids[1];
        ErpMdSubject expense = findSubjectByCode("6601");

        ormTemplate.runInSession(() -> scenarioBiz.submit(scenarioId, CTX));
        ormTemplate.runInSession(() -> scenarioBiz.approve(scenarioId, CTX));

        // available = 1000 − (actual 300 + RESERVATION 100) − commitment(0) = 600
        BudgetCheckResult result = ormTemplate.runInSession(session -> budgetControlBiz.check(expense.getId(), null, periodId,
                new BigDecimal("100"), "PURCHASE_ORDER", "PO-084-2", CTX));
        assertEquals(BudgetCheckResult.ACTION_PASS, result.getActionResult());
        assertEquals(0, result.getAvailableAmount().compareTo(new BigDecimal("600")),
                "RESERVATION 应计入 actual：available = budget(1000) − actual(300+RESERVATION100) − commitment(0) = 600");
    }

    // ---------- helpers ----------

    private <T> T seedReturn(java.util.function.Supplier<T> action) {
        return ormTemplate.runInSession(session -> action.get());
    }

    private String seedOpenPeriod(String code, int year, int month) {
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

    private ErpMdSubject seedSubject(String code, String name, String subjectClass, String direction) {
        IEntityDao<ErpMdSubject> dao = daoProvider.daoFor(ErpMdSubject.class);
        ErpMdSubject s = new ErpMdSubject();
        s.setCode(code);
        s.setName(name);
        s.setSubjectClass(subjectClass);
        s.setDirection(direction);
        s.setStatus("ACTIVE");
        dao.saveEntity(s);
        return s;
    }

    /** 创建预算方案（DRAFT）+ 2 行预算（费用 + 收入，金额相同以使预算凭证自然平衡）。返回方案 ID。 */
    private String seedBudgetScenario(String code, String periodId, int fiscalYear, String controlLevel,
                                    ErpMdSubject expense, ErpMdSubject income, BigDecimal amount) {
        IEntityDao<ErpFinBudgetScenario> sDao = daoProvider.daoFor(ErpFinBudgetScenario.class);
        ErpFinBudgetScenario s = new ErpFinBudgetScenario();
        s.setCode(code);
        s.setName(code);
        s.setOrgId("1");
        s.setAcctSchemaId("1");
        s.setFiscalYear(fiscalYear);
        s.setScenarioType("ANNUAL");
        s.setCurrencyId("1");
        s.setExchangeRate(BigDecimal.ONE);
        s.setControlLevel(controlLevel);
        s.setDocStatus(ErpFinConstants.BUDGET_STATUS_DRAFT);
        s.setApproveStatus(ErpFinConstants.BUDGET_STATUS_DRAFT);
        sDao.saveEntity(s);

        IEntityDao<ErpFinBudgetLine> lDao = daoProvider.daoFor(ErpFinBudgetLine.class);
        ErpFinBudgetLine l1 = new ErpFinBudgetLine();
        l1.setScenarioId(s.getId());
        l1.setLineNo(1);
        l1.setOrgId("1");
        l1.setAcctSchemaId("1");
        l1.setPeriodId(periodId);
        l1.setSubjectId(expense.getId());
        l1.setSubjectCode(expense.getCode());
        l1.setBudgetAmountSource(amount);
        l1.setBudgetAmountFunctional(amount);
        l1.setCurrencyId("1");
        l1.setExchangeRate(BigDecimal.ONE);
        lDao.saveEntity(l1);

        ErpFinBudgetLine l2 = new ErpFinBudgetLine();
        l2.setScenarioId(s.getId());
        l2.setLineNo(2);
        l2.setOrgId("1");
        l2.setAcctSchemaId("1");
        l2.setPeriodId(periodId);
        l2.setSubjectId(income.getId());
        l2.setSubjectCode(income.getCode());
        l2.setBudgetAmountSource(amount);
        l2.setBudgetAmountFunctional(amount);
        l2.setCurrencyId("1");
        l2.setExchangeRate(BigDecimal.ONE);
        lDao.saveEntity(l2);
        return s.getId();
    }

    /** 实际费用凭证（NORMAL）：借费用 / 贷收入，平衡。 */
    private void seedActualVoucher(String code, String periodId, ErpMdSubject expense, ErpMdSubject income, BigDecimal amount) {
        IEntityDao<ErpFinVoucher> vDao = daoProvider.daoFor(ErpFinVoucher.class);
        ErpFinVoucher v = new ErpFinVoucher();
        v.setCode(code);
        v.setVoucherType("TRANSFER");
        v.setPostingType(ErpFinConstants.POSTING_TYPE_NORMAL);
        v.setVoucherDate(CoreMetrics.today());
        v.setOrgId("1");
        v.setAcctSchemaId("1");
        v.setPeriodId(periodId);
        v.setTotalDebit(amount);
        v.setTotalCredit(amount);
        v.setIsReversed(false);
        v.setDocStatus(ErpFinConstants.VOUCHER_STATUS_POSTED);
        vDao.saveEntity(v);

        IEntityDao<ErpFinVoucherLine> lDao = daoProvider.daoFor(ErpFinVoucherLine.class);
        ErpFinVoucherLine d = new ErpFinVoucherLine();
        d.setVoucherId(v.getId());
        d.setLineNo(1);
        d.setSubjectId(expense.getId());
        d.setSubjectCode(expense.getCode());
        d.setDcDirection(ErpFinConstants.DC_DEBIT);
        d.setDebitAmount(amount);
        d.setCreditAmount(BigDecimal.ZERO);
        d.setCurrencyId("1");
        d.setExchangeRate(BigDecimal.ONE);
        d.setAmountSource(amount);
        d.setAmountFunctional(amount);
        d.setAcctSchemaId("1");
        lDao.saveEntity(d);

        ErpFinVoucherLine c = new ErpFinVoucherLine();
        c.setVoucherId(v.getId());
        c.setLineNo(2);
        c.setSubjectId(income.getId());
        c.setSubjectCode(income.getCode());
        c.setDcDirection(ErpFinConstants.DC_CREDIT);
        c.setDebitAmount(BigDecimal.ZERO);
        c.setCreditAmount(amount);
        c.setCurrencyId("1");
        c.setExchangeRate(BigDecimal.ONE);
        c.setAmountSource(amount);
        c.setAmountFunctional(amount);
        c.setAcctSchemaId("1");
        lDao.saveEntity(c);
    }

    /** 承付凭证（postingType=COMMITMENT）：借承付占用科目（P1-MA2-084 三通道测试种子）。 */
    private void seedCommitmentVoucher(String code, String periodId, ErpMdSubject subject, BigDecimal amount) {
        seedSingleLineVoucher(code, periodId, subject, amount, ErpFinConstants.POSTING_TYPE_COMMITMENT);
    }

    /** 预留凭证（postingType=RESERVATION）：借 subject（P1-MA2-084 验证 RESERVATION 仍计入 actual 通道）。 */
    private void seedReservationVoucher(String code, String periodId, ErpMdSubject subject, BigDecimal amount) {
        seedSingleLineVoucher(code, periodId, subject, amount, "RESERVATION");
    }

    /** 单边凭证（仅借方），用于三通道聚合测试。 */
    private void seedSingleLineVoucher(String code, String periodId, ErpMdSubject subject, BigDecimal amount, String postingType) {
        IEntityDao<ErpFinVoucher> vDao = daoProvider.daoFor(ErpFinVoucher.class);
        ErpFinVoucher v = new ErpFinVoucher();
        v.setCode(code);
        v.setVoucherType("TRANSFER");
        v.setPostingType(postingType);
        v.setVoucherDate(CoreMetrics.today());
        v.setOrgId("1");
        v.setAcctSchemaId("1");
        v.setPeriodId(periodId);
        v.setTotalDebit(amount);
        v.setTotalCredit(BigDecimal.ZERO);
        v.setIsReversed(false);
        v.setDocStatus(ErpFinConstants.VOUCHER_STATUS_POSTED);
        vDao.saveEntity(v);

        IEntityDao<ErpFinVoucherLine> lDao = daoProvider.daoFor(ErpFinVoucherLine.class);
        ErpFinVoucherLine d = new ErpFinVoucherLine();
        d.setVoucherId(v.getId());
        d.setLineNo(1);
        d.setSubjectId(subject.getId());
        d.setSubjectCode(subject.getCode());
        d.setDcDirection(ErpFinConstants.DC_DEBIT);
        d.setDebitAmount(amount);
        d.setCreditAmount(BigDecimal.ZERO);
        d.setCurrencyId("1");
        d.setExchangeRate(BigDecimal.ONE);
        d.setAmountSource(amount);
        d.setAmountFunctional(amount);
        d.setAcctSchemaId("1");
        lDao.saveEntity(d);
    }

    /** 聚合 BUDGET 凭证在该期间该科目的净预算额（借方科目=借−贷）。 */
    private BigDecimal budgetAmountForSubject(String periodId, String subjectCode) {
        ErpMdSubject s = findSubjectByCode(subjectCode);
        QueryBean vq = new QueryBean();
        vq.addFilter(eq("periodId", periodId));
        vq.addFilter(eq("docStatus", ErpFinConstants.VOUCHER_STATUS_POSTED));
        vq.addFilter(eq("isReversed", Boolean.FALSE));
        vq.addFilter(eq("postingType", ErpFinConstants.POSTING_TYPE_BUDGET));
        List<String> vids = daoProvider.daoFor(ErpFinVoucher.class).findAllByQuery(vq).stream()
                .map(ErpFinVoucher::getId).collect(java.util.stream.Collectors.toList());
        BigDecimal debit = BigDecimal.ZERO, credit = BigDecimal.ZERO;
        if (!vids.isEmpty()) {
            QueryBean lq = new QueryBean();
            lq.addFilter(eq("subjectId", s.getId()));
            for (ErpFinVoucherLine l : daoProvider.daoFor(ErpFinVoucherLine.class).findAllByQuery(lq)) {
                if (vids.contains(l.getVoucherId())) {
                    debit = debit.add(l.getDebitAmount() != null ? l.getDebitAmount() : BigDecimal.ZERO);
                    credit = credit.add(l.getCreditAmount() != null ? l.getCreditAmount() : BigDecimal.ZERO);
                }
            }
        }
        return ErpFinConstants.DC_CREDIT.equals(s.getDirection()) ? credit.subtract(debit) : debit.subtract(credit);
    }

    private int countControlLogs(String sourceBillCode) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("sourceBillCode", sourceBillCode));
        return daoProvider.daoFor(ErpFinBudgetControlLog.class).findAllByQuery(q).size();
    }

    private ErpMdSubject findSubjectByCode(String code) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("code", code));
        List<ErpMdSubject> list = daoProvider.daoFor(ErpMdSubject.class).findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }
}
