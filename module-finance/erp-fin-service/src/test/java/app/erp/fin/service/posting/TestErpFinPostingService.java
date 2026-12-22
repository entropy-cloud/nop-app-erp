package app.erp.fin.service.posting;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.fin.biz.IErpFinVoucherBiz;
import app.erp.fin.dao.ErpFinBusinessType;
import app.erp.fin.dao.PostingEvent;
import app.erp.fin.dao.entity.ErpFinAccountingPeriod;
import app.erp.fin.dao.entity.ErpFinVoucher;
import app.erp.fin.dao.entity.ErpFinVoucherBillR;
import app.erp.fin.dao.entity.ErpFinVoucherLine;
import app.erp.fin.dao.entity.ErpFinVoucherTemplate;
import app.erp.fin.dao.entity.ErpFinVoucherTemplateLine;
import app.erp.fin.service.ErpFinConstants;
import app.erp.md.dao.entity.ErpMdCurrency;
import app.erp.md.dao.entity.ErpMdSubject;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.exceptions.NopException;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;
import io.nop.core.context.IServiceContext;
import io.nop.core.context.ServiceContextImpl;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static io.nop.api.core.beans.FilterBeans.eq;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 业财过账编排服务 + 默认模板 Provider 的服务层集成测试（Phase 2）。
 *
 * <p>{@code @NopTestConfig(localDb=true, initDatabaseSchema=TRUE, enableActionAuth=FALSE)} + H2，
 * 直接调用凭证聚合根 Facade {@link IErpFinVoucherBiz} 的 Java API（过账 Facade 入口，不走 GraphQL 快照），
 * 断言实体落库状态而非响应 JSON。测试自包含：seed 期间+科目+模板 → 调 post() → 断言凭证/分录/回链。
 *
 * <p>覆盖：happy path（凭证+分录+回链落库、凭证 docStatus=POSTED、借贷平衡）、幂等（重复过账空操作）、
 * 借贷不平衡拒绝、期间已结账拒绝。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-FIN-0139")
@Feature("FIN-POSTING-002")
public class TestErpFinPostingService extends JunitAutoTestCase {
    private static final IServiceContext CTX = new ServiceContextImpl();


    static final String DC_DEBIT = ErpFinConstants.DC_DEBIT;
    static final String DC_CREDIT = ErpFinConstants.DC_CREDIT;
    static final String BUSINESS_TYPE_AP_INVOICE = ErpFinBusinessType.AP_INVOICE.name();
    static final String VOUCHER_TYPE_TRANSFER = "TRANSFER";
    static final String PERIOD_STATUS_OPEN = ErpFinConstants.PERIOD_STATUS_OPEN;
    static final String PERIOD_STATUS_CLOSED = ErpFinConstants.PERIOD_STATUS_CLOSED;
    static final String VOUCHER_STATUS_POSTED = ErpFinConstants.VOUCHER_STATUS_POSTED;

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IErpFinVoucherBiz voucherBiz;

    @Test
    public void testPostHappyPath() {
        LocalDate voucherDate = LocalDate.of(2026, 6, 15);
        seed(() -> {
            seedOpenPeriod("2026-06", 2026, 6, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 6, 30),
                    PERIOD_STATUS_OPEN);
            seedSubject("6602", "管理费用");
            seedSubject("2221", "应交税费-进项税");
            seedSubject("2202", "应付账款");
            seedApInvoiceTemplate();
        });

        PostingEvent event = apInvoiceEvent("AP-HAPPY-001", voucherDate,
                new BigDecimal("100"), new BigDecimal("13"), new BigDecimal("113"));

        String voucherId = ormTemplate.runInSession(session -> voucherBiz.post(event, CTX));
        output("1_post_response.json5", voucherId);

        assertNotNull(voucherId, "happy path 应生成并返回凭证 ID");
        IEntityDao<ErpFinVoucher> voucherDao = daoProvider.daoFor(ErpFinVoucher.class);
        ErpFinVoucher voucher = voucherDao.requireEntityById(voucherId);
        output("2_voucher_state.json5", voucherState(voucher));
        assertEquals(VOUCHER_STATUS_POSTED, voucher.getDocStatus(), "凭证应为已过账");
        assertEquals(false, voucher.getIsReversed(), "非红字凭证");
        assertTrue(voucher.getTotalDebit().compareTo(new BigDecimal("113")) == 0,
                "借方合计 113");
        assertTrue(voucher.getTotalCredit().compareTo(new BigDecimal("113")) == 0,
                "贷方合计 113");
        assertEquals(VOUCHER_TYPE_TRANSFER, voucher.getVoucherType(), "凭证字来自模板");

        assertEquals(3, countLines(voucherId), "应生成 3 行分录");
        assertEquals(1, countBillLinks("AP-HAPPY-001", BUSINESS_TYPE_AP_INVOICE), "应生成 1 条业财回链");
    }

    /**
     * F1.4（P1-CK-fin-005）：账套解析空 fail-closed——acctSchemaId=null（组织零账套行）时
     * 引擎抛 ERR_NO_ACTIVE_SCHEMA（经 recordPostFailure 进异常工作台），不再静默零凭证返回 null。
     */
    @Test
    public void testNullSchemaFailsClosed() {
        LocalDate voucherDate = LocalDate.of(2026, 6, 15);
        seed(() -> {
            seedOpenPeriod("2026-06", 2026, 6, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 6, 30),
                    PERIOD_STATUS_OPEN);
        });

        PostingEvent event = apInvoiceEvent("AP-NULLSCHEMA-001", voucherDate,
                new BigDecimal("100"), new BigDecimal("13"), new BigDecimal("113"));
        event.setAcctSchemaId(null);

        NopException ex = assertThrows(NopException.class,
                () -> ormTemplate.runInSession(session -> voucherBiz.post(event, CTX)),
                "F1.4：null 账套应 fail-closed 抛错（修复前静默返回 null 零凭证）");
        assertEquals("erp.err.fin.posting.no-active-schema", ex.getErrorCode(),
                "错误码 = 组织未配置账套");
        assertEquals("AP-NULLSCHEMA-001", ex.getParam("billHeadCode"), "错误参数携带单号");
        assertEquals(0, countBillLinks("AP-NULLSCHEMA-001", BUSINESS_TYPE_AP_INVOICE),
                "零凭证/零回链（fail-closed 而非静默第三态）");
    }

    @Test
    public void testPostIdempotent() {
        LocalDate voucherDate = LocalDate.of(2026, 6, 15);
        seed(() -> {
            seedOpenPeriod("2026-06", 2026, 6, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 6, 30),
                    PERIOD_STATUS_OPEN);
            seedSubject("6602", "管理费用");
            seedSubject("2221", "应交税费-进项税");
            seedSubject("2202", "应付账款");
            seedApInvoiceTemplate();
        });

        PostingEvent event = apInvoiceEvent("AP-IDEM-001", voucherDate,
                new BigDecimal("100"), new BigDecimal("13"), new BigDecimal("113"));

        String first = ormTemplate.runInSession(session -> voucherBiz.post(event, CTX));
        String second = ormTemplate.runInSession(session -> voucherBiz.post(event, CTX));
        output("1_idempotent_responses.json5", java.util.Arrays.asList(first, second));

        assertNotNull(first, "首次过账应生成凭证");
        assertNotNull(second, "重复过账幂等命中应返回既有凭证 id（F1.1：非 null 防 dispatcher posted 悬挂）");
        assertEquals(first, second, "幂等命中返回的应是与首单相同的凭证 id");
        assertEquals(1, countBillLinks("AP-IDEM-001", BUSINESS_TYPE_AP_INVOICE),
                "幂等：不应产生第二张凭证/回链");
    }

    @Test
    public void testPostUnbalancedRejected() {
        LocalDate voucherDate = LocalDate.of(2026, 6, 15);
        seed(() -> {
            seedOpenPeriod("2026-06", 2026, 6, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 6, 30),
                    PERIOD_STATUS_OPEN);
            seedSubject("6602", "管理费用");
            seedSubject("2221", "应交税费-进项税");
            seedSubject("2202", "应付账款");
            seedApInvoiceTemplate();
        });

        // TOTAL 与 AMOUNT+TAX 不等 → 借贷不平衡
        PostingEvent event = apInvoiceEvent("AP-UNBAL-001", voucherDate,
                new BigDecimal("100"), new BigDecimal("13"), new BigDecimal("200"));

        NopException unbalanced = assertThrows(NopException.class,
                () -> ormTemplate.runInSession(session -> voucherBiz.post(event, CTX)), "借贷不平衡应抛 NopException");
        output("1_reject_exception.json5", exceptionInfo(unbalanced));
        assertEquals(0, countBillLinks("AP-UNBAL-001", BUSINESS_TYPE_AP_INVOICE), "被拒不应落库回链");
    }

    @Test
    public void testPostPeriodClosedRejected() {
        LocalDate voucherDate = LocalDate.of(2026, 7, 15);
        seed(() -> {
            seedOpenPeriod("2026-07", 2026, 7, LocalDate.of(2026, 7, 1), LocalDate.of(2026, 7, 31),
                    PERIOD_STATUS_CLOSED);
            seedSubject("6602", "管理费用");
            seedSubject("2221", "应交税费-进项税");
            seedSubject("2202", "应付账款");
            seedApInvoiceTemplate();
        });

        PostingEvent event = apInvoiceEvent("AP-CLOSED-001", voucherDate,
                new BigDecimal("100"), new BigDecimal("13"), new BigDecimal("113"));

        NopException periodClosed = assertThrows(NopException.class,
                () -> ormTemplate.runInSession(session -> voucherBiz.post(event, CTX)), "期间已结账应抛 NopException");
        output("1_reject_exception.json5", exceptionInfo(periodClosed));
        assertEquals(0, countBillLinks("AP-CLOSED-001", BUSINESS_TYPE_AP_INVOICE), "被拒不应落库回链");
    }

    @Test
    public void testReverse() {
        LocalDate voucherDate = LocalDate.of(2026, 6, 15);
        seed(() -> {
            seedOpenPeriod("2026-06", 2026, 6, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 6, 30),
                    PERIOD_STATUS_OPEN);
            seedSubject("6602", "管理费用");
            seedSubject("2221", "应交税费-进项税");
            seedSubject("2202", "应付账款");
            seedApInvoiceTemplate();
        });

        String originalId = ormTemplate.runInSession(session -> voucherBiz.post(apInvoiceEvent("AP-REV-001", voucherDate,
                new BigDecimal("100"), new BigDecimal("13"), new BigDecimal("113")), CTX));
        assertNotNull(originalId, "前置：先 happy 过账生成原凭证");

        String redId = ormTemplate.runInSession(session -> voucherBiz.reverse("AP-REV-001", ErpFinBusinessType.AP_INVOICE, CTX));
        output("1_reverse_red_id.json5", redId);
        assertNotNull(redId, "红冲应生成红字凭证");
        assertNotEquals(originalId, redId, "红字凭证是新凭证，非原凭证");

        IEntityDao<ErpFinVoucher> voucherDao = daoProvider.daoFor(ErpFinVoucher.class);
        ErpFinVoucher original = voucherDao.requireEntityById(originalId);
        ErpFinVoucher red = voucherDao.requireEntityById(redId);

        assertEquals(true, red.getIsReversed(), "红字凭证 isReversed=true");
        assertEquals(originalId, red.getReversalOfVoucherId(), "红字凭证关联原凭证");
        assertEquals(VOUCHER_STATUS_POSTED, red.getDocStatus(), "红字凭证走正常 DRAFT→POSTED");
        // O-8：原正常凭证经引擎公共流程 markOriginalVoucherReversed 统一补标 isReversed=true，
        // 使账簿反映原凭证已被红冲、并允许幂等重过账（同 billCode 再过账时 alreadyPosted 不再命中已冲销凭证）。
        assertEquals(true, original.getIsReversed(), "原凭证已被红冲，isReversed=true（O-8 统一行为）");

        BigDecimal redDebit = red.getTotalDebit();
        BigDecimal redCredit = red.getTotalCredit();
        assertTrue(redDebit.compareTo(BigDecimal.ZERO) < 0, "红字凭证借方合计为负");
        assertTrue(redCredit.compareTo(BigDecimal.ZERO) < 0, "红字凭证贷方合计为负");
        assertTrue(redDebit.compareTo(redCredit) == 0, "红字凭证自身借贷平衡");

        BigDecimal origDebit = original.getTotalDebit();
        BigDecimal origCredit = original.getTotalCredit();
        assertTrue(origDebit.add(redDebit).compareTo(BigDecimal.ZERO) == 0, "原+红 借方净额为 0");
        assertTrue(origCredit.add(redCredit).compareTo(BigDecimal.ZERO) == 0, "原+红 贷方净额为 0");

        assertEquals(3, countLines(redId), "红字凭证应有 3 行分录（金额取负）");

        // 双向回链：从红字凭证 reversalOfVoucherId 可达原凭证；从原凭证反查 reversalOfVoucherId 可达红字凭证
        List<ErpFinVoucher> reversedOf = findVouchersReversing(originalId);
        assertEquals(1, reversedOf.size(), "从原凭证应能反查到 1 张红字凭证");
        assertEquals(redId, reversedOf.get(0).getId(), "反查到的红字凭证 id 一致");

        // 业财回链：原 + 红 各 1 条，关联同一业务单据
        assertEquals(2, countBillLinks("AP-REV-001", BUSINESS_TYPE_AP_INVOICE), "原凭证与红字凭证各 1 条回链");
    }

    @Test
    public void testReverseNotFound() {
        assertThrows(NopException.class,
                () -> ormTemplate.runInSession(session -> voucherBiz.reverse("AP-NOSUCH-001", ErpFinBusinessType.AP_INVOICE, CTX)),
                "无已过账凭证应抛 NopException");
    }

    /**
     * G1（P1-MA4-002 残差 / P1-MA3-039 通用过账路径测试可见性）：通用模板过账路径多币种 E2E。
     *
     * <p>构造非 ONE exchangeRate（6.5）+ 外币币种（USD）的 AP 发票 PostingEvent，调 {@code voucherBiz.post()}，
     * 断言凭证行级 {@code amountSource/amountFunctional/exchangeRate/debitAmount/creditAmount}。
     *
     * <p>实测行为（对齐 {@code posting.md §多币种处理 §实现契约} + P1-MA3-039 R1.9 已核实）：
     * 默认模板 Provider {@code ErpFinTemplateAcctDocProvider} 仅填充 {@code fact.amount}，未显式传双金额字段，
     * {@code persistVoucher} 回退使 {@code amountSource == amountFunctional == amount}（单币种回退，非按汇率折算）；
     * 而 {@code exchangeRate} 经 ctx 原样落库（非 ONE 折算率保留）。步断言使 P1-MA3-039（amountSource=amountFunctional）
     * 在通用过账路径对测试可见（test-visibility）——完整多币种源币金额的全域迁移为 documented successor（见 owner doc），
     * 不在本测试计划修复生产代码。
     */
    @Test
    public void testMultiCurrencyPostingLineLevelAssertions() {
        LocalDate voucherDate = LocalDate.of(2026, 6, 15);
        BigDecimal rate = new BigDecimal("6.5");
        seed(() -> {
            seedOpenPeriod("2026-06", 2026, 6, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 6, 30),
                    PERIOD_STATUS_OPEN);
            seedSubject("6602", "管理费用");
            seedSubject("2221", "应交税费-进项税");
            seedSubject("2202", "应付账款");
            seedCurrency("2", "USD");
            seedApInvoiceTemplate();
        });

        // 外币 AP 发票：源币金额 货款 100 / 税 13 / 价税合计 113，汇率 6.5（外币 USD，currencyId=2）。
        PostingEvent event = apInvoiceEvent("AP-FX-001", voucherDate,
                new BigDecimal("100"), new BigDecimal("13"), new BigDecimal("113"), "2", rate);

        String voucherId = ormTemplate.runInSession(session -> voucherBiz.post(event, CTX));
        assertNotNull(voucherId, "多币种过账应生成凭证");

        List<ErpFinVoucherLine> lines = linesOf(voucherId);
        output("1_multiccy_line_level.json5", lineLevelState(lines));

        for (ErpFinVoucherLine line : lines) {
            assertEquals(0, line.getExchangeRate().compareTo(rate),
                    "exchangeRate 经 ctx 原样落库（非 ONE 折算率保留）");
            assertEquals("2", line.getCurrencyId(), "行级币种为外币 USD(2)");
        }

        // 通用模板路径单币种回退（P1-MA3-039 通用过账路径测试可见性）：amountSource == amountFunctional == 源币金额。
        assertTemplateFallbackLine(lineOfSubject(lines, "6602"), new BigDecimal("100"), DC_DEBIT);
        assertTemplateFallbackLine(lineOfSubject(lines, "2221"), new BigDecimal("13"), DC_DEBIT);
        assertTemplateFallbackLine(lineOfSubject(lines, "2202"), new BigDecimal("113"), DC_CREDIT);
    }

    // ---------- helpers ----------

    private java.util.Map<String, Object> exceptionInfo(NopException ex) {
        java.util.Map<String, Object> info = new java.util.LinkedHashMap<>();
        info.put("errorCode", ex.getErrorCode());
        info.put("params", ex.getParams());
        return info;
    }

    private java.util.Map<String, Object> voucherState(ErpFinVoucher v) {
        java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("id", v.getId());
        m.put("docStatus", v.getDocStatus());
        m.put("isReversed", v.getIsReversed());
        m.put("voucherType", v.getVoucherType());
        m.put("totalDebit", v.getTotalDebit());
        m.put("totalCredit", v.getTotalCredit());
        return m;
    }

    private void seed(Runnable action) {
        ormTemplate.runInSession(action);
    }

    private PostingEvent apInvoiceEvent(String billHeadCode, LocalDate voucherDate, BigDecimal amount,
                                        BigDecimal tax, BigDecimal total) {
        return apInvoiceEvent(billHeadCode, voucherDate, amount, tax, total, "1", BigDecimal.ONE);
    }

    private PostingEvent apInvoiceEvent(String billHeadCode, LocalDate voucherDate, BigDecimal amount,
                                        BigDecimal tax, BigDecimal total, String currencyId, BigDecimal exchangeRate) {
        PostingEvent event = new PostingEvent();
        event.setBusinessType(ErpFinBusinessType.AP_INVOICE);
        event.setBillHeadCode(billHeadCode);
        event.setAcctSchemaId("1");
        event.setOrgId("1");
        event.setCurrencyId(currencyId);
        event.setExchangeRate(exchangeRate);
        event.setVoucherDate(voucherDate);
        event.getBillData().put("AMOUNT", amount);
        event.getBillData().put("TAX", tax);
        event.getBillData().put("TOTAL", total);
        // AP 发票生成应收应付辅助账（ErpFinArApItem）需要 partnerId 与业务日期
        event.getBillData().put("partnerId", "1");
        event.getBillData().put("businessDate", voucherDate);
        return event;
    }

    private void seedApInvoiceTemplate() {
        IEntityDao<ErpFinVoucherTemplate> dao = daoProvider.daoFor(ErpFinVoucherTemplate.class);
        ErpFinVoucherTemplate tpl = new ErpFinVoucherTemplate();
        tpl.setCode("TPL-AP-INVOICE");
        tpl.setName("应付发票模板");
        tpl.setBusinessType(BUSINESS_TYPE_AP_INVOICE);
        tpl.setVoucherType(VOUCHER_TYPE_TRANSFER);
        tpl.setIsActive(true);
        dao.saveEntity(tpl);

        IEntityDao<ErpFinVoucherTemplateLine> lineDao = daoProvider.daoFor(ErpFinVoucherTemplateLine.class);
        lineDao.saveEntity(templateLine(tpl.getId(), 1, "6602", DC_DEBIT, "AMOUNT", "EXPENSE"));
        lineDao.saveEntity(templateLine(tpl.getId(), 2, "2221", DC_DEBIT, "TAX", "INPUT_TAX"));
        lineDao.saveEntity(templateLine(tpl.getId(), 3, "2202", DC_CREDIT, "TOTAL", "AP"));
    }

    private ErpFinVoucherTemplateLine templateLine(String templateId, int lineNo, String subjectCode,
                                                   String dcDirection, String amountKey, String accountKey) {
        ErpFinVoucherTemplateLine line = new ErpFinVoucherTemplateLine();
        line.setTemplateId(templateId);
        line.setLineNo(lineNo);
        line.setSubjectCode(subjectCode);
        line.setDcDirection(dcDirection);
        line.setAmountKey(amountKey);
        line.setAccountKey(accountKey);
        return line;
    }

    private void seedSubject(String code, String name) {
        IEntityDao<ErpMdSubject> dao = daoProvider.daoFor(ErpMdSubject.class);
        ErpMdSubject subject = new ErpMdSubject();
        subject.setCode(code);
        subject.setName(name);
        subject.setSubjectClass("ASSET");
        subject.setDirection("DEBIT");
        subject.setStatus("ACTIVE");
        dao.saveEntity(subject);
    }

    private void seedCurrency(String id, String code) {
        IEntityDao<ErpMdCurrency> dao = daoProvider.daoFor(ErpMdCurrency.class);
        ErpMdCurrency currency = new ErpMdCurrency();
        currency.setId(id);
        currency.setCode(code);
        currency.setName(code);
        currency.setIsFunctional(false);
        dao.saveEntity(currency);
    }

    private List<ErpFinVoucherLine> linesOf(String voucherId) {
        IEntityDao<ErpFinVoucherLine> dao = daoProvider.daoFor(ErpFinVoucherLine.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("voucherId", voucherId));
        List<ErpFinVoucherLine> lines = new java.util.ArrayList<>(dao.findAllByQuery(q));
        lines.sort(java.util.Comparator.comparingInt(l -> l.getLineNo() == null ? Integer.MAX_VALUE : l.getLineNo()));
        return lines;
    }

    private ErpFinVoucherLine lineOfSubject(List<ErpFinVoucherLine> lines, String subjectCode) {
        return lines.stream().filter(l -> subjectCode.equals(l.getSubjectCode())).findFirst().orElseThrow();
    }

    private java.util.List<java.util.Map<String, Object>> lineLevelState(List<ErpFinVoucherLine> lines) {
        java.util.List<java.util.Map<String, Object>> result = new java.util.ArrayList<>();
        for (ErpFinVoucherLine l : lines) {
            java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
            m.put("lineNo", l.getLineNo());
            m.put("subjectCode", l.getSubjectCode());
            m.put("dcDirection", l.getDcDirection());
            m.put("currencyId", l.getCurrencyId());
            m.put("exchangeRate", l.getExchangeRate());
            m.put("amountSource", l.getAmountSource());
            m.put("amountFunctional", l.getAmountFunctional());
            m.put("debitAmount", l.getDebitAmount());
            m.put("creditAmount", l.getCreditAmount());
            result.add(m);
        }
        return result;
    }

    /**
     * 断言通用模板路径单币种回退（P1-MA3-039 通用过账路径测试可见性）：模板 Provider 未显式传双金额字段，
     * persistVoucher 回退使 amountSource == amountFunctional == 源币金额；debit/credit 按 functional 记账。
     */
    private void assertTemplateFallbackLine(ErpFinVoucherLine line, BigDecimal sourceAmount, String dc) {
        assertEquals(0, line.getAmountSource().compareTo(sourceAmount),
                "amountSource = 源币金额（单币种回退，P1-MA3-039 可见）");
        assertEquals(0, line.getAmountFunctional().compareTo(sourceAmount),
                "amountFunctional = amountSource（未按汇率折算，P1-MA3-039 可见）");
        assertEquals(0, line.getAmountSource().compareTo(line.getAmountFunctional()),
                "amountSource == amountFunctional（P1-MA3-039 通用过账路径可见）");
        if (DC_DEBIT.equals(dc)) {
            assertEquals(0, line.getDebitAmount().compareTo(sourceAmount), "借方按 functional 记账");
            assertEquals(0, line.getCreditAmount().compareTo(BigDecimal.ZERO), "借方行 credit=0");
        } else {
            assertEquals(0, line.getCreditAmount().compareTo(sourceAmount), "贷方按 functional 记账");
            assertEquals(0, line.getDebitAmount().compareTo(BigDecimal.ZERO), "贷方行 debit=0");
        }
    }

    private void seedOpenPeriod(String code, int year, int month, LocalDate start, LocalDate end, String status) {
        IEntityDao<ErpFinAccountingPeriod> dao = daoProvider.daoFor(ErpFinAccountingPeriod.class);
        ErpFinAccountingPeriod period = new ErpFinAccountingPeriod();
        period.setCode(code);
        period.setName(code);
        period.setOrgId("1");
        period.setYear(year);
        period.setMonth(month);
        period.setStartDate(start);
        period.setEndDate(end);
        period.setStatus(status);
        dao.saveEntity(period);
    }

    private long countLines(String voucherId) {
        IEntityDao<ErpFinVoucherLine> dao = daoProvider.daoFor(ErpFinVoucherLine.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("voucherId", voucherId));
        return dao.findAllByQuery(q).size();
    }

    private long countBillLinks(String billCode, String businessType) {
        IEntityDao<ErpFinVoucherBillR> dao = daoProvider.daoFor(ErpFinVoucherBillR.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("billCode", billCode));
        q.addFilter(eq("businessType", businessType));
        List<ErpFinVoucherBillR> links = dao.findAllByQuery(q);
        return links.size();
    }

    private List<ErpFinVoucher> findVouchersReversing(String originalVoucherId) {
        IEntityDao<ErpFinVoucher> dao = daoProvider.daoFor(ErpFinVoucher.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("reversalOfVoucherId", originalVoucherId));
        return dao.findAllByQuery(q);
    }
}
