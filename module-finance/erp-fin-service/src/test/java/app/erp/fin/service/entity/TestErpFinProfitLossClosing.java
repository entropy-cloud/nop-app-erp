package app.erp.fin.service.entity;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.fin.biz.IErpFinAccountingPeriodBiz;
import app.erp.fin.dao.ErpFinBusinessType;
import app.erp.fin.dao.entity.ErpFinAccountingPeriod;
import app.erp.fin.dao.entity.ErpFinTrialBalance;
import app.erp.fin.dao.entity.ErpFinVoucher;
import app.erp.fin.dao.entity.ErpFinVoucherBillR;
import app.erp.fin.dao.entity.ErpFinVoucherLine;
import app.erp.md.dao.entity.ErpMdSubject;
import app.erp.fin.service.ErpFinConstants;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.query.QueryBean;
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

import static io.nop.api.core.beans.FilterBeans.and;
import static io.nop.api.core.beans.FilterBeans.eq;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 损益结转单测（Phase 2）。验证收入(40)/费用(50)/成本(60) 三类余额经 PERIOD_CLOSE(120) 凭证结转至本年利润，
 * 借贷平衡、结转后损益类科目余额清零、本年利润净额=收入−费用−成本，且生成试算平衡表快照。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE,
        testConfigFile = "classpath:profit-loss-test.yaml")
@TestCase("TC-FIN-0099")
@Feature("FIN-CLOSE-005")
public class TestErpFinProfitLossClosing extends JunitAutoTestCase {

    private static final IServiceContext CTX = new ServiceContextImpl();

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IErpFinAccountingPeriodBiz periodBiz;

    @Test
    public void testProfitLossClosing() {
        String periodId = seedReturn(() -> {
            String pid = seedOpenPeriod("2024-03", 2024, 3,
                    LocalDate.of(2024, 3, 1), LocalDate.of(2024, 3, 31));
            java.util.Map<String, ErpMdSubject> subjects = new java.util.HashMap<>();
            subjects.put("1001", seedSubject("1001", "库存现金", "ASSET", ErpFinConstants.DC_DEBIT));
            subjects.put("6001", seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT));
            subjects.put("6601", seedSubject("6601", "销售费用", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT));
            subjects.put("6401", seedSubject("6401", "主营业务成本", ErpFinConstants.SUBJECT_CLASS_COST, ErpFinConstants.DC_DEBIT));
            subjects.put("4103", seedSubject("4103", "本年利润", "EQUITY", ErpFinConstants.DC_CREDIT));
            // 收入 150
            seedPostedVoucher("V-INCOME-001", pid, LocalDate.of(2024, 3, 10), subjects,
                    line("1001", "库存现金", ErpFinConstants.DC_DEBIT, "150"),
                    line("6001", "主营业务收入", ErpFinConstants.DC_CREDIT, "150"));
            // 费用 50
            seedPostedVoucher("V-EXP-001", pid, LocalDate.of(2024, 3, 12), subjects,
                    line("6601", "销售费用", ErpFinConstants.DC_DEBIT, "50"),
                    line("1001", "库存现金", ErpFinConstants.DC_CREDIT, "50"));
            // 成本 30
            seedPostedVoucher("V-COST-001", pid, LocalDate.of(2024, 3, 15), subjects,
                    line("6401", "主营业务成本", ErpFinConstants.DC_DEBIT, "30"),
                    line("1001", "库存现金", ErpFinConstants.DC_CREDIT, "30"));
            return pid;
        });

        ormTemplate.runInSession(() -> periodBiz.closePeriod(periodId, CTX));

        // 结转凭证存在（PERIOD_CLOSE，billCode=PERIOD-CLOSE-2024-03）。
        ErpFinVoucher closeVoucher = findCloseVoucher("PERIOD-CLOSE-2024-03",
                ErpFinBusinessType.PERIOD_CLOSE.name());
        assertNotNull(closeVoucher, "应生成损益结转凭证");
        assertTrue(closeVoucher.getTotalDebit().compareTo(closeVoucher.getTotalCredit()) == 0, "结转凭证借贷平衡");

        // 收入/费用/成本科目净额（含结转凭证）清零。
        assertEquals(0, netCredit("6001", periodId).compareTo(BigDecimal.ZERO), "收入科目结转后净额为 0");
        assertEquals(0, netDebit("6601", periodId).compareTo(BigDecimal.ZERO), "费用科目结转后净额为 0");
        assertEquals(0, netDebit("6401", periodId).compareTo(BigDecimal.ZERO), "成本科目结转后净额为 0");

        // 本年利润净额 = 收入 150 − 费用 50 − 成本 30 = 70（贷方余额）。
        ErpMdSubject cyp = findSubjectByCode("4103");
        BigDecimal cypNet = netCreditById(cyp.getId(), periodId);
        assertEquals(0, cypNet.compareTo(new BigDecimal("70")), "本年利润净额=收入−费用−成本=70");

        // 试算平衡表快照存在。
        assertTrue(!findTrialBalance(periodId).isEmpty(), "应生成试算平衡表快照");
    }

    /**
     * FX 场景（P0-MA2-016 回归）：汇兑重估凭证（businessType=EXCHANGE_GAIN_LOSS）的汇兑损益（费用类）
     * 余额须正常结转至本年利润，结账后汇兑损益科目净额归零（period-close.md §步骤5）。
     *
     * <p>复现审计证据：外币 AR 重估产生汇兑收益 50（贷汇兑损益 50），结账后该费用类科目应被结转清零，
     * 本年利润含该汇兑净额。
     */
    @Test
    public void testProfitLossClosingIncludesFxGainLoss() {
        String periodId = seedReturn(() -> {
            String pid = seedOpenPeriod("2024-04", 2024, 4,
                    LocalDate.of(2024, 4, 1), LocalDate.of(2024, 4, 30));
            java.util.Map<String, ErpMdSubject> subjects = new java.util.HashMap<>();
            subjects.put("1001", seedSubject("1001", "库存现金", "ASSET", ErpFinConstants.DC_DEBIT));
            subjects.put("6001", seedSubject("6001", "主营业务收入", ErpFinConstants.SUBJECT_CLASS_INCOME, ErpFinConstants.DC_CREDIT));
            subjects.put("1122", seedSubject("1122", "应收账款", "ASSET", ErpFinConstants.DC_DEBIT));
            subjects.put("6603", seedSubject("6603", "汇兑损益", ErpFinConstants.SUBJECT_CLASS_EXPENSE, ErpFinConstants.DC_DEBIT));
            subjects.put("4103", seedSubject("4103", "本年利润", "EQUITY", ErpFinConstants.DC_CREDIT));
            // 收入 100
            seedPostedVoucher("V-INCOME-FX-001", pid, LocalDate.of(2024, 4, 10), subjects,
                    line("1001", "库存现金", ErpFinConstants.DC_DEBIT, "100"),
                    line("6001", "主营业务收入", ErpFinConstants.DC_CREDIT, "100"));
            // 汇兑重估凭证（模拟 ExchangeRevaluationService 产出）：AR 升值产生汇兑收益 50（贷汇兑损益）。
            seedPostedVoucherBizType(ErpFinBusinessType.EXCHANGE_GAIN_LOSS.name(),
                    "V-FX-001", pid, LocalDate.of(2024, 4, 30), subjects,
                    line("1122", "应收账款", ErpFinConstants.DC_DEBIT, "50"),
                    line("6603", "汇兑损益", ErpFinConstants.DC_CREDIT, "50"));
            return pid;
        });

        ormTemplate.runInSession(() -> periodBiz.closePeriod(periodId, CTX));

        // 汇兑损益（费用类）经结转后净额归零——P0-MA2-016 核心断言（修复前残留贷方余额 50）。
        assertEquals(0, netDebit("6603", periodId).compareTo(BigDecimal.ZERO),
                "汇兑损益科目结转后净额为 0（含 EXCHANGE_GAIN_LOSS 分录）");
        // 收入科目结转后归零。
        assertEquals(0, netCredit("6001", periodId).compareTo(BigDecimal.ZERO), "收入科目结转后净额为 0");

        // 本年利润含汇兑净额：收入 100 + 汇兑收益 50 = 150（贷方余额）。
        ErpMdSubject cyp = findSubjectByCode("4103");
        BigDecimal cypNet = netCreditById(cyp.getId(), periodId);
        assertEquals(0, cypNet.compareTo(new BigDecimal("150")),
                "本年利润净额含汇兑净额=收入100+汇兑收益50=150");

        // 试算平衡表快照存在。
        assertTrue(!findTrialBalance(periodId).isEmpty(), "应生成试算平衡表快照");
    }

    // ---------- helpers ----------

    private void seedReturn(Runnable action) {
        ormTemplate.runInSession(action);
    }

    private <T> T seedReturn(java.util.function.Supplier<T> action) {
        return ormTemplate.runInSession(session -> action.get());
    }

    private String seedOpenPeriod(String code, int year, int month, LocalDate start, LocalDate end) {
        IEntityDao<ErpFinAccountingPeriod> dao = daoProvider.daoFor(ErpFinAccountingPeriod.class);
        ErpFinAccountingPeriod p = new ErpFinAccountingPeriod();
        p.setCode(code);
        p.setName(code);
        p.setOrgId("1");
        p.setYear(year);
        p.setMonth(month);
        p.setStartDate(start);
        p.setEndDate(end);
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

    private ErpMdSubject findSubjectByCode(String code) {
        IEntityDao<ErpMdSubject> dao = daoProvider.daoFor(ErpMdSubject.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("code", code));
        List<ErpMdSubject> list = dao.findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private Object[] line(String subjectCode, String subjectName, String dc, String amount) {
        return new Object[]{subjectCode, subjectName, dc, new BigDecimal(amount)};
    }

    private void seedPostedVoucher(String code, String periodId, LocalDate date,
                                   java.util.Map<String, ErpMdSubject> subjects, Object[]... lines) {
        seedPostedVoucherBizType(null, code, periodId, date, subjects, lines);
    }

    private void seedPostedVoucherBizType(String businessType, String code, String periodId, LocalDate date,
                                          java.util.Map<String, ErpMdSubject> subjects, Object[]... lines) {
        IEntityDao<ErpFinVoucher> vDao = daoProvider.daoFor(ErpFinVoucher.class);
        BigDecimal total = BigDecimal.ZERO;
        for (Object[] l : lines) {
            total = total.add((BigDecimal) l[3]);
        }
        ErpFinVoucher v = new ErpFinVoucher();
        v.setCode(code);
        v.setVoucherType("TRANSFER");
        v.setVoucherDate(date);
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
            if (businessType != null) {
                line.setBusinessType(businessType);
            }
            lDao.saveEntity(line);
        }
    }

    private ErpFinVoucher findCloseVoucher(String billCode, String businessType) {
        IEntityDao<ErpFinVoucherBillR> dao = daoProvider.daoFor(ErpFinVoucherBillR.class);
        QueryBean q = new QueryBean();
        q.addFilter(and(eq("billCode", billCode), eq("businessType", businessType)));
        List<ErpFinVoucherBillR> links = dao.findAllByQuery(q);
        if (links.isEmpty()) {
            return null;
        }
        return daoProvider.daoFor(ErpFinVoucher.class).getEntityById(links.get(0).getVoucherId());
    }

    /** 该科目在本期所有已过账非红冲凭证分录的净贷方（贷−借）。 */
    private BigDecimal netCredit(String subjectCode, String periodId) {
        ErpMdSubject s = findSubjectByCode(subjectCode);
        return netCreditById(s.getId(), periodId);
    }

    private BigDecimal netCreditById(String subjectId, String periodId) {
        return sum(subjectId, periodId)[1].subtract(sum(subjectId, periodId)[0]);
    }

    private BigDecimal netDebit(String subjectCode, String periodId) {
        return netDebitById(findSubjectByCode(subjectCode).getId(), periodId);
    }

    private BigDecimal netDebitById(String subjectId, String periodId) {
        return sum(subjectId, periodId)[0].subtract(sum(subjectId, periodId)[1]);
    }

    private BigDecimal[] sum(String subjectId, String periodId) {
        QueryBean vq = new QueryBean();
        vq.addFilter(eq("periodId", periodId));
        vq.addFilter(eq("docStatus", ErpFinConstants.VOUCHER_STATUS_POSTED));
        List<String> vids = daoProvider.daoFor(ErpFinVoucher.class).findAllByQuery(vq).stream()
                .map(ErpFinVoucher::getId).collect(java.util.stream.Collectors.toList());
        BigDecimal d = BigDecimal.ZERO, c = BigDecimal.ZERO;
        for (ErpFinVoucherLine l : linesOf(subjectId, vids)) {
            d = d.add(l.getDebitAmount() != null ? l.getDebitAmount() : BigDecimal.ZERO);
            c = c.add(l.getCreditAmount() != null ? l.getCreditAmount() : BigDecimal.ZERO);
        }
        return new BigDecimal[]{d, c};
    }

    private List<ErpFinVoucherLine> linesOf(String subjectId, List<String> vids) {
        if (vids.isEmpty()) {
            return java.util.Collections.emptyList();
        }
        IEntityDao<ErpFinVoucherLine> dao = daoProvider.daoFor(ErpFinVoucherLine.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("subjectId", subjectId));
        return dao.findAllByQuery(q).stream()
                .filter(l -> vids.contains(l.getVoucherId()))
                .collect(java.util.stream.Collectors.toList());
    }

    private List<ErpFinTrialBalance> findTrialBalance(String periodId) {
        IEntityDao<ErpFinTrialBalance> dao = daoProvider.daoFor(ErpFinTrialBalance.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("periodId", periodId));
        return dao.findAllByQuery(q);
    }
}
