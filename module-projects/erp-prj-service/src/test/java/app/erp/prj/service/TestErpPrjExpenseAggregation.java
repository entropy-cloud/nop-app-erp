package app.erp.prj.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.fin.biz.IErpFinExpenseClaimBiz;
import app.erp.fin.dao.entity.ErpFinAccountingPeriod;
import app.erp.fin.dao.entity.ErpFinExpenseClaim;
import app.erp.fin.dao.entity.ErpFinExpenseClaimLine;
import app.erp.fin.service.ErpFinConstants;
import app.erp.md.dao.entity.ErpMdAcctSchema;
import app.erp.md.dao.entity.ErpMdEmployee;
import app.erp.md.dao.entity.ErpMdSubject;
import app.erp.md.service.ErpMdConstants;
import app.erp.prj.biz.IErpPrjCostCollectionBiz;
import app.erp.prj.biz.IErpPrjProjectBiz;
import app.erp.prj.dao.entity.ErpPrjCostCollection;
import app.erp.prj.dao.entity.ErpPrjCostCollectionLine;
import app.erp.prj.dao.entity.ErpPrjProject;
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

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static io.nop.api.core.beans.FilterBeans.and;
import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.api.core.beans.FilterBeans.or;
import static io.nop.api.core.beans.FilterBeans.startsWith;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 费用报销归集端到端单测（Phase 3）。验证 projects 驱动只读聚合（对齐 data-dependency-matrix §3.2/§4.2）：
 * <ul>
 *   <li>报销单 approve（行带 projectId）→ projects {@code refreshExpenseCost} → 归集行生成
 *       （costCategory=EXPENSE/sourceBillType=EXPENSE）+ actualCost 回写。</li>
 *   <li>幂等去重：重复 refreshExpenseCost 不重复归集。</li>
 *   <li>config-gated：{@code erp-prj.expense-aggregation-enabled=false} 时 refreshExpenseCost 返回 0。</li>
 *   <li>{@code closeProject} 关闭前强制刷新费用归集（actualCost 含费用）。</li>
 *   <li>状态门控（RC-R1.62 / P1-RC-050，UC-PRJ-09 AC-①）：ON_HOLD/COMPLETED/CANCELLED 项目经
 *       {@code requireReferenceable} 单一咽喉拒绝新费用归集（零落库 + 既有归集保留）。</li>
 *   <li>预算检查（RC-R1.62 / P1-RC-051 报销路径，UC-PRJ-04 AC-①）：STRICT 超预算抛
 *       {@code ERR_BUDGET_EXCEEDED} 零落库 / WARNING 放行落库。</li>
 * </ul>
 *
 * <p>报销单经 finance-service {@link IErpFinExpenseClaimBiz} 直接构造（已审核 APPROVED+未作废），
 * projects 侧 {@link IErpPrjCostCollectionBiz#refreshExpenseCost} 只读查 + 自写归集表。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-PRJ-0023")
@Feature("PRJ-COST-002")
public class TestErpPrjExpenseAggregation extends JunitAutoTestCase {

    private static final IServiceContext CTX = new ServiceContextImpl();

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IErpPrjProjectBiz projectBiz;
    @Inject
    IErpPrjCostCollectionBiz collectionBiz;

    @Test
    public void testRefreshExpenseCostAggregatesFromApprovedClaim() {
        String[] projectHolder = new String[1];
        ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-07");
            seedAcctSchema("1");
            String expenseSubjectId = seedSubject("6602", "管理费用");
            String projectTypeId = seedProjectType("PT-RD", "研发", expenseSubjectId);
            String projectId = seedProject("PRJ-EXP-001", "费用归集项目", projectTypeId,
                    ErpPrjConstants.PROJECT_STATUS_OPEN);
            projectHolder[0] = projectId;
            String claimantId = seedEmployee();
            // 报销单 100（不含税），行标 projectId
            seedApprovedClaimWithProjectLine("EC-EXP-001", claimantId, projectId, expenseSubjectId,
                    new BigDecimal("100"), new BigDecimal("13"), new BigDecimal("113"));
            return null;
        });

        BigDecimal added = ormTemplate.runInSession(session -> collectionBiz.refreshExpenseCost(projectHolder[0], CTX));
        assertEquals(0, added.compareTo(new BigDecimal("100")), "新增归集=不含税金额 100");

        // 归集行已生成
        ErpPrjCostCollectionLine line = findCollectionLine(
                ErpPrjConstants.SOURCE_BILL_TYPE_EXPENSE, "EC-EXP-001");
        assertTrue(line != null, "EXPENSE 归集行已生成");
        assertEquals(ErpPrjConstants.COST_CATEGORY_EXPENSE, line.getCostCategory());
        // P1-CK-prj-003：行级幂等键 = claimCode-lineNo（行 lineNo=1）
        assertEquals("EC-EXP-001-1", line.getSourceBillCode());
        assertEquals(0, line.getAmount().compareTo(new BigDecimal("100.00")));

        // actualCost 已回写
        ErpPrjProject project = daoProvider.daoFor(ErpPrjProject.class).getEntityById(projectHolder[0]);
        assertEquals(0, project.getActualCost().compareTo(new BigDecimal("100.00")),
                "项目 actualCost=100");
    }

    @Test
    public void testRefreshExpenseCostIsIdempotent() {
        String[] projectHolder = new String[1];
        ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-07");
            seedAcctSchema("1");
            String expenseSubjectId = seedSubject("6602", "管理费用");
            String projectTypeId = seedProjectType("PT-RD", "研发", expenseSubjectId);
            String projectId = seedProject("PRJ-EXP-002", "幂等项目", projectTypeId,
                    ErpPrjConstants.PROJECT_STATUS_OPEN);
            projectHolder[0] = projectId;
            String claimantId = seedEmployee();
            seedApprovedClaimWithProjectLine("EC-EXP-002", claimantId, projectId, expenseSubjectId,
                    new BigDecimal("200"), new BigDecimal("26"), new BigDecimal("226"));
            return null;
        });

        ormTemplate.runInSession(() -> collectionBiz.refreshExpenseCost(projectHolder[0], CTX));
        BigDecimal secondCall = ormTemplate.runInSession(session -> collectionBiz.refreshExpenseCost(projectHolder[0], CTX));
        assertEquals(0, secondCall.compareTo(BigDecimal.ZERO), "第二次调用无新增（幂等去重）");

        List<ErpPrjCostCollectionLine> lines = findAllCollectionLines(
                ErpPrjConstants.SOURCE_BILL_TYPE_EXPENSE, "EC-EXP-002");
        assertEquals(1, lines.size(), "仅一条归集行（幂等）");
    }

    @Test
    public void testExpenseAggregationDisabledByConfig() {
        System.setProperty(ErpPrjConstants.CONFIG_EXPENSE_AGGREGATION_ENABLED, "false");
        try {
            String[] projectHolder = new String[1];
            ormTemplate.runInSession(session -> {
                seedOpenPeriod("2026-07");
                seedAcctSchema("1");
                String expenseSubjectId = seedSubject("6602", "管理费用");
                String projectTypeId = seedProjectType("PT-RD", "研发", expenseSubjectId);
                String projectId = seedProject("PRJ-EXP-003", "禁用项目", projectTypeId,
                        ErpPrjConstants.PROJECT_STATUS_OPEN);
                projectHolder[0] = projectId;
                String claimantId = seedEmployee();
                seedApprovedClaimWithProjectLine("EC-EXP-003", claimantId, projectId, expenseSubjectId,
                        new BigDecimal("100"), new BigDecimal("13"), new BigDecimal("113"));
                return null;
            });

            BigDecimal added = ormTemplate.runInSession(session -> collectionBiz.refreshExpenseCost(projectHolder[0], CTX));
            assertEquals(0, added.compareTo(BigDecimal.ZERO), "config-gated 关闭时返回 0");
            assertNull(findCollectionLine(ErpPrjConstants.SOURCE_BILL_TYPE_EXPENSE, "EC-EXP-003"),
                    "config-gated 关闭时不生成归集行");
        } finally {
            System.clearProperty(ErpPrjConstants.CONFIG_EXPENSE_AGGREGATION_ENABLED);
        }
    }

    @Test
    public void testCloseProjectRefreshesExpenseBeforeClose() {
        String[] projectHolder = new String[1];
        ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-07");
            seedAcctSchema("1");
            String expenseSubjectId = seedSubject("6602", "管理费用");
            String projectTypeId = seedProjectType("PT-RD", "研发", expenseSubjectId);
            String projectId = seedProject("PRJ-CLOSE-EXP", "关闭前刷新项目", projectTypeId,
                    ErpPrjConstants.PROJECT_STATUS_OPEN);
            projectHolder[0] = projectId;
            String claimantId = seedEmployee();
            seedApprovedClaimWithProjectLine("EC-CLOSE-EXP", claimantId, projectId, expenseSubjectId,
                    new BigDecimal("500"), new BigDecimal("65"), new BigDecimal("565"));
            return null;
        });

        ErpPrjProject closed = ormTemplate.runInSession(session -> projectBiz.closeProject(projectHolder[0], CTX));
        assertEquals(ErpPrjConstants.PROJECT_STATUS_COMPLETED, closed.getStatus());

        // closeProject 前已刷新费用归集 → actualCost 含费用
        ErpPrjProject project = daoProvider.daoFor(ErpPrjProject.class).getEntityById(projectHolder[0]);
        assertEquals(0, project.getActualCost().compareTo(new BigDecimal("500.00")),
                "关闭后 actualCost=费用 500");
        assertFalse(findAllCollectionLines(
                ErpPrjConstants.SOURCE_BILL_TYPE_EXPENSE, "EC-CLOSE-EXP").isEmpty(),
                "关闭前已生成 EXPENSE 归集行");
    }

    @Test
    public void testOnHoldProjectRejectsExpenseAggregation() {
        String[] projectHolder = new String[1];
        ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-07");
            seedAcctSchema("1");
            String expenseSubjectId = seedSubject("6602", "管理费用");
            String projectTypeId = seedProjectType("PT-ONHOLD", "研发", expenseSubjectId);
            String projectId = seedProject("PRJ-ONHOLD-001", "暂停项目", projectTypeId,
                    ErpPrjConstants.PROJECT_STATUS_ON_HOLD);
            projectHolder[0] = projectId;
            String claimantId = seedEmployee();
            seedApprovedClaimWithProjectLine("EC-ONHOLD-001", claimantId, projectId, expenseSubjectId,
                    new BigDecimal("100"), new BigDecimal("13"), new BigDecimal("113"));
            // 既有归集保留断言：预先落一条 EXPENSE 归集行
            seedCostCollectionLine(projectId, "EC-ONHOLD-OLD");
            return null;
        });

        NopException ex = assertThrows(NopException.class, () -> ormTemplate.runInSession(
                () -> collectionBiz.refreshExpenseCost(projectHolder[0], CTX)));
        assertEquals(ErpPrjErrors.ERR_PROJECT_NOT_REFERENCEABLE.getErrorCode(), ex.getErrorCode(),
                "ON_HOLD 项目拒绝新费用归集（P1-RC-050，UC-PRJ-09 AC-①）");
        assertEquals(ErpPrjConstants.PROJECT_STATUS_ON_HOLD, ex.getParam(ErpPrjErrors.ARG_CURRENT_STATUS),
                "错误携带 currentStatus=ON_HOLD——requireReferenceable Facade 消费路径实证（P2-RC-048 闭合）");

        // 零落库 + 既有归集保留
        assertNull(findCollectionLine(ErpPrjConstants.SOURCE_BILL_TYPE_EXPENSE, "EC-ONHOLD-001"),
                "ON_HOLD 拒绝时不写入新归集行");
        assertTrue(findCollectionLine(ErpPrjConstants.SOURCE_BILL_TYPE_EXPENSE, "EC-ONHOLD-OLD") != null,
                "既有归集行保留");
        ErpPrjProject project = daoProvider.daoFor(ErpPrjProject.class).getEntityById(projectHolder[0]);
        assertEquals(0, project.getActualCost().compareTo(BigDecimal.ZERO), "actualCost 零变化");
    }

    @Test
    public void testCompletedAndCancelledProjectRejectExpenseAggregation() {
        for (String status : new String[]{
                ErpPrjConstants.PROJECT_STATUS_COMPLETED, ErpPrjConstants.PROJECT_STATUS_CANCELLED}) {
            String subjectCode = "660" + (status.equals(ErpPrjConstants.PROJECT_STATUS_COMPLETED) ? "4" : "5");
            String code = "EC-" + status + "-001";
            String[] projectHolder = new String[1];
            ormTemplate.runInSession(session -> {
                seedOpenPeriod("2026-07-" + status);
                seedAcctSchema(status.equals(ErpPrjConstants.PROJECT_STATUS_COMPLETED) ? "1" : "2");
                String expenseSubjectId = seedSubject(subjectCode, status + " 费用");
                String projectTypeId = seedProjectType("PT-" + status, status, expenseSubjectId);
                String projectId = seedProject("PRJ-" + status + "-001", status + " 项目", projectTypeId,
                        status);
                projectHolder[0] = projectId;
                String claimantId = seedEmployee();
                seedApprovedClaimWithProjectLine(code, claimantId, projectId, expenseSubjectId,
                        new BigDecimal("100"), new BigDecimal("13"), new BigDecimal("113"));
                return null;
            });

            NopException ex = assertThrows(NopException.class, () -> ormTemplate.runInSession(
                    () -> collectionBiz.refreshExpenseCost(projectHolder[0], CTX)));
            assertEquals(ErpPrjErrors.ERR_PROJECT_NOT_REFERENCEABLE.getErrorCode(), ex.getErrorCode(),
                    status + " 项目拒绝新费用归集（P1-RC-050）");
            assertNull(findCollectionLine(ErpPrjConstants.SOURCE_BILL_TYPE_EXPENSE, code),
                    status + " 拒绝时不写入归集行");
        }
    }

    @Test
    public void testExpenseBudgetStrictRejectsOverBudget() {
        System.setProperty(ErpPrjConstants.CONFIG_BUDGET_CONTROL_MODE, "STRICT");
        try {
            String[] projectHolder = new String[1];
            ormTemplate.runInSession(session -> {
                seedOpenPeriod("2026-07");
                seedAcctSchema("1");
                String expenseSubjectId = seedSubject("6602", "管理费用");
                String projectTypeId = seedProjectType("PT-EXP-S", "STRICT", expenseSubjectId);
                String projectId = seedProject("PRJ-EXP-S-001", "STRICT 费用项目", projectTypeId,
                        ErpPrjConstants.PROJECT_STATUS_OPEN);
                daoProvider.daoFor(ErpPrjProject.class).getEntityById(projectId)
                        .setBudget(new BigDecimal("1000"));
                projectHolder[0] = projectId;
                String claimantId = seedEmployee();
                seedApprovedClaimWithProjectLine("EC-EXP-S-001", claimantId, projectId, expenseSubjectId,
                        new BigDecimal("1500"), new BigDecimal("195"), new BigDecimal("1695"));
                return null;
            });

            NopException ex = assertThrows(NopException.class, () -> ormTemplate.runInSession(
                    () -> collectionBiz.refreshExpenseCost(projectHolder[0], CTX)));
            assertEquals(ErpPrjErrors.ERR_BUDGET_EXCEEDED.getErrorCode(), ex.getErrorCode(),
                    "STRICT 超预算报销归集拒绝（P1-RC-051 报销路径，UC-PRJ-04）");
            assertNull(findCollectionLine(ErpPrjConstants.SOURCE_BILL_TYPE_EXPENSE, "EC-EXP-S-001"),
                    "STRICT 拒绝时不写入归集行");
            ErpPrjProject project = daoProvider.daoFor(ErpPrjProject.class).getEntityById(projectHolder[0]);
            assertEquals(0, project.getActualCost().compareTo(BigDecimal.ZERO), "STRICT 拒绝 actualCost 零变化（零落库）");
        } finally {
            System.clearProperty(ErpPrjConstants.CONFIG_BUDGET_CONTROL_MODE);
        }
    }

    @Test
    public void testExpenseBudgetWarningAllowsOverBudget() {
        System.setProperty(ErpPrjConstants.CONFIG_BUDGET_CONTROL_MODE, "WARNING");
        try {
            String[] projectHolder = new String[1];
            ormTemplate.runInSession(session -> {
                seedOpenPeriod("2026-07");
                seedAcctSchema("1");
                String expenseSubjectId = seedSubject("6602", "管理费用");
                String projectTypeId = seedProjectType("PT-EXP-W", "WARNING", expenseSubjectId);
                String projectId = seedProject("PRJ-EXP-W-001", "WARNING 费用项目", projectTypeId,
                        ErpPrjConstants.PROJECT_STATUS_OPEN);
                daoProvider.daoFor(ErpPrjProject.class).getEntityById(projectId)
                        .setBudget(new BigDecimal("1000"));
                projectHolder[0] = projectId;
                String claimantId = seedEmployee();
                seedApprovedClaimWithProjectLine("EC-EXP-W-001", claimantId, projectId, expenseSubjectId,
                        new BigDecimal("1500"), new BigDecimal("195"), new BigDecimal("1695"));
                return null;
            });

            BigDecimal added = ormTemplate.runInSession(session -> collectionBiz.refreshExpenseCost(
                    projectHolder[0], CTX));
            assertEquals(0, added.compareTo(new BigDecimal("1500")), "WARNING 放行并写入");
            assertTrue(findCollectionLine(ErpPrjConstants.SOURCE_BILL_TYPE_EXPENSE, "EC-EXP-W-001") != null,
                    "WARNING 放行时归集行写入（LOG.warn 放行语义）");
        } finally {
            System.clearProperty(ErpPrjConstants.CONFIG_BUDGET_CONTROL_MODE);
        }
    }

    // ---------- seed helpers ----------

    private void seedApprovedClaimWithProjectLine(String code, String claimantId, String projectId,
                                                  String subjectId, BigDecimal amountWithoutTax,
                                                  BigDecimal tax, BigDecimal withTax) {
        IEntityDao<ErpFinExpenseClaim> dao = daoProvider.daoFor(ErpFinExpenseClaim.class);
        ErpFinExpenseClaim claim = new ErpFinExpenseClaim();
        claim.setCode(code);
        claim.setOrgId("1");
        claim.setClaimantId(claimantId);
        claim.setBusinessDate(LocalDate.of(2026, 7, 15));
        claim.setPaymentMode(ErpFinConstants.PAYMENT_MODE_OWN_ACCOUNT);
        claim.setCurrencyId("1");
        claim.setExchangeRate(BigDecimal.ONE);
        claim.setAmountWithoutTax(amountWithoutTax);
        claim.setTaxAmount(tax);
        claim.setAmountWithTax(withTax);
        claim.setReason("项目费用");
        claim.setDocStatus(ErpFinConstants.DOC_STATUS_DRAFT);
        claim.setApproveStatus(ErpFinConstants.APPROVE_STATUS_APPROVED);
        dao.saveEntity(claim);

        IEntityDao<ErpFinExpenseClaimLine> lineDao = daoProvider.daoFor(ErpFinExpenseClaimLine.class);
        ErpFinExpenseClaimLine line = new ErpFinExpenseClaimLine();
        line.setClaimId(claim.getId());
        line.setLineNo(1);
        line.setExpenseType("TRAVEL");
        line.setProjectId(projectId);
        line.setSubjectId(subjectId);
        line.setAmountWithoutTax(amountWithoutTax);
        line.setTaxAmount(tax);
        line.setAmountWithTax(withTax);
        lineDao.saveEntity(line);
    }

    private String seedEmployee() {
        IEntityDao<ErpMdEmployee> dao = daoProvider.daoFor(ErpMdEmployee.class);
        ErpMdEmployee emp = new ErpMdEmployee();
        emp.setCode("EMP-" + System.nanoTime());
        emp.setName("测试员工");
        emp.setOrgId("1");
        emp.setStatus(ErpMdConstants.ACTIVE_STATUS_ACTIVE);
        dao.saveEntity(emp);
        return emp.getId();
    }

    /** 预置一条 EXPENSE 归集行（既有归集保留断言用）。 */
    private void seedCostCollectionLine(String projectId, String sourceBillCode) {
        IEntityDao<ErpPrjCostCollection> headDao = daoProvider.daoFor(ErpPrjCostCollection.class);
        ErpPrjCostCollection head = new ErpPrjCostCollection();
        head.setCode("CC-EXIST-" + sourceBillCode + "-" + System.nanoTime());
        head.setProjectId(projectId);
        head.setOrgId("1");
        head.setBusinessDate(LocalDate.of(2026, 7, 15));
        head.setTotalAmount(BigDecimal.ONE);
        head.setDocStatus(ErpPrjConstants.DOC_STATUS_APPROVED);
        head.setApproveStatus(ErpPrjConstants.APPROVE_STATUS_APPROVED);
        head.setPosted(false);
        head.setExchangeRate(BigDecimal.ONE);
        head.setAmountSource(BigDecimal.ONE);
        head.setAmountFunctional(BigDecimal.ONE);
        headDao.saveEntity(head);

        IEntityDao<ErpPrjCostCollectionLine> lineDao = daoProvider.daoFor(ErpPrjCostCollectionLine.class);
        ErpPrjCostCollectionLine line = new ErpPrjCostCollectionLine();
        line.setCostCollectionId(head.getId());
        line.setLineNo(1);
        line.setCostCategory(ErpPrjConstants.COST_CATEGORY_EXPENSE);
        line.setSourceBillType(ErpPrjConstants.SOURCE_BILL_TYPE_EXPENSE);
        line.setSourceBillCode(sourceBillCode);
        line.setAmount(BigDecimal.ONE);
        lineDao.saveEntity(line);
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

    private String seedSubject(String code, String name) {
        IEntityDao<ErpMdSubject> dao = daoProvider.daoFor(ErpMdSubject.class);
        ErpMdSubject s = new ErpMdSubject();
        s.setCode(code);
        s.setName(name);
        s.setSubjectClass("ASSET");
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

    private ErpPrjCostCollectionLine findCollectionLine(String sourceBillType, String sourceBillCode) {
        List<ErpPrjCostCollectionLine> lines = findAllCollectionLines(sourceBillType, sourceBillCode);
        return lines.isEmpty() ? null : lines.get(0);
    }

    private List<ErpPrjCostCollectionLine> findAllCollectionLines(String sourceBillType, String sourceBillCode) {
        IEntityDao<ErpPrjCostCollectionLine> dao = daoProvider.daoFor(ErpPrjCostCollectionLine.class);
        QueryBean q = new QueryBean();
        // P1-CK-prj-003：兼容两种键形态（裸 claimCode 与行级 claimCode-lineNo）
        q.addFilter(and(eq("sourceBillType", sourceBillType),
                or(eq("sourceBillCode", sourceBillCode), startsWith("sourceBillCode", sourceBillCode + "-"))));
        return dao.findAllByQuery(q);
    }
}
