package app.erp.hr.service.report;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.service.MaskHelper;
import app.erp.fin.dao.entity.ErpFinArApItem;
import app.erp.fin.service.ErpFinConstants;
import app.erp.hr.dao.entity.ErpHrEmployee;
import app.erp.hr.dao.entity.ErpHrSalarySimulationItemAdjustment;
import app.erp.md.dao.entity.ErpMdPartner;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.auth.IUserContext;
import io.nop.api.core.beans.WebContentBean;
import io.nop.api.core.exceptions.NopException;
import io.nop.auth.core.login.UserContextImpl;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import app.erp.hr.service.report.ErpHrReportBizModel;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static io.nop.graphql.core.ast.GraphQLOperationType.query;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * HR 报表渲染端到端测试（plan 2026-07-06-1247-1 Phase 2/3 Proof）。
 *
 * <p>覆盖两张 HR 报表（员工净余额 / 薪酬模拟对比）的 {@code renderHtml}/{@code download(xlsx|pdf)}
 * 渲染管线、数据集口径断言、空数据集不报错、以及路径注入防护（非法 reportName 抛
 * {@code ERR_REPORT_NAME_INVALID}）。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-HR-0047")
@Feature("HR-EMPLOYEE-002")
@Feature("HR-PAYROLL_SIM-006")
public class TestErpHrReportRendering extends JunitAutoTestCase {

    private static final io.nop.core.context.IServiceContext CTX = new io.nop.core.context.ServiceContextImpl();

    static final String ORG_ID = "1";
    static final String ACCT_SCHEMA_ID = "1";
    static final String CURRENCY_ID = "1";
    static final String PARTNER_EMP_1 = "5001";
    static final String PARTNER_EMP_2 = "5002";
    static final String DEPT_1 = "4101";
    static final String EMP_SIM_1 = "9001";
    static final String EMP_SIM_2 = "9002";
    static final String SIMULATION_ID = "8001";

    @Inject
    IGraphQLEngine graphQLEngine;
    // R3 处置：download 返回 WebContentBean（二进制产物契约），不经 GraphQL 序列化通道表达，保留直调；断言语义不变
    @Inject
    app.erp.hr.service.report.ErpHrReportBizModel reportBiz;
    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;

    private IUserContext prevCtx;

    @org.junit.jupiter.api.BeforeEach
    void saveContext() {
        prevCtx = IUserContext.get();
    }

    @org.junit.jupiter.api.AfterEach
    void restoreContext() {
        IUserContext.set(prevCtx);
    }

    // ===================== Phase 2: 员工净余额报表 =====================

    @Test
    public void testEmployeeNetBalanceReportRenderHtml() {
        seedEmployeeNetBalanceBaseline();
        String html = rpcHtml("ErpHrReport__renderHtml", "employee-net-balance", null);
        assertNotNull(html, "renderHtml 非空");
        assertFalse(html.trim().isEmpty(), "renderHtml 文本非空");
        assertTrue(html.contains("EMP-NM-1"), "renderHtml 含员工名");
    }

    @Test
    public void testEmployeeNetBalanceReportDownloadXlsxAndPdf() {
        seedEmployeeNetBalanceBaseline();
        for (String renderType : new String[]{"xlsx", "pdf"}) {
            WebContentBean bean = reportBiz.download("employee-net-balance", renderType, null, CTX);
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
    public void testEmployeeNetBalanceDataset() {
        seedEmployeeNetBalanceBaseline();
        List<Map<String, Object>> ds = rpcList("ErpHrReport__employeeNetBalanceData", Map.of());
        assertFalse(ds.isEmpty(), "员工净余额数据集非空");
        // emp1: 预支 1000 − 报销 300 = 净 700（员工欠公司）
        Map<String, Object> emp1 = findRowByPartner(ds, PARTNER_EMP_1);
        assertNotNull(emp1, "数据集含 emp1 行");
        assertEquals(0, bd("1000").compareTo(toBd(emp1.get("advanceBalance"))), "emp1 预支余额=1000");
        assertEquals(0, bd("300").compareTo(toBd(emp1.get("expenseBalance"))), "emp1 报销余额=300");
        assertEquals(0, bd("700").compareTo(toBd(emp1.get("netBalance"))), "emp1 净余额=700");
        assertEquals("Employee owes company", emp1.get("netDirection"), "净额>0 → 员工欠公司");
    }

    @Test
    public void testEmployeeNetBalanceDatasetEmployeeAdvanceOnly() {
        // 仅预支、无报销的员工：净额 = 预支全额
        seedPartner(PARTNER_EMP_2, "EMP-NM-2");
        seedArApItem("6002", PARTNER_EMP_2, bd("500"),
                ErpFinConstants.DIRECTION_RECEIVABLE, ErpFinConstants.SOURCE_BILL_EMPLOYEE_ADVANCE);
        List<Map<String, Object>> ds = rpcList("ErpHrReport__employeeNetBalanceData", Map.of());
        Map<String, Object> emp2 = findRowByPartner(ds, PARTNER_EMP_2);
        assertNotNull(emp2, "数据集含 emp2 行");
        assertEquals(0, bd("500").compareTo(toBd(emp2.get("netBalance"))), "emp2 净余额=500");
        assertEquals(0, BigDecimal.ZERO.compareTo(toBd(emp2.get("expenseBalance"))), "emp2 报销余额=0");
    }

    @Test
    public void testEmployeeNetBalanceExcludesNonEmployeeItems() {
        // 同方向但非员工 sourceBillType 的项不应混入（客户 AR 不计入员工净余额）
        seedPartner(PARTNER_EMP_1, "EMP-NM-1");
        seedArApItem("7001", PARTNER_EMP_1, bd("9999"),
                ErpFinConstants.DIRECTION_RECEIVABLE, ErpFinConstants.SOURCE_BILL_AR_INVOICE);
        List<Map<String, Object>> ds = rpcList("ErpHrReport__employeeNetBalanceData", Map.of());
        assertTrue(ds.isEmpty(), "客户 AR 项不应进入员工净余额数据集");
    }

    @Test
    public void testEmployeeNetBalanceEmptyDatasetNoError() {
        // 无数据：不报错，返回空列表
        List<Map<String, Object>> ds = rpcList("ErpHrReport__employeeNetBalanceData", Map.of());
        assertNotNull(ds, "空数据集不报错");
        assertTrue(ds.isEmpty(), "无员工辅助账 → 空列表");
    }

    // ===================== 路径注入防护 =====================

    @Test
    public void testPathInjectionRejected() {
        ApiResponse<?> resp = executeRpc("ErpHrReport__renderHtml", renderArgs("../etc/passwd", null));
        assertNotEquals(0, resp.getStatus(), "非法 reportName（含 ../）抛 NopException");
        resp = executeRpc("ErpHrReport__renderHtml", renderArgs(null, null));
        assertNotEquals(0, resp.getStatus(), "空 reportName 抛 NopException");
        seedEmployeeNetBalanceBaseline();
        assertThrows(NopException.class,
                () -> reportBiz.download("employee-net-balance", "exe", null, CTX),
                "非法 renderType 抛 NopException");
    }

    // ===================== Phase 3: 薪酬模拟对比报表 =====================

    @Test
    public void testPayrollSimulationComparisonReportRenderHtml() {
        seedPayrollSimulationBaseline();
        Map<String, Object> data = new HashMap<>();
        data.put("simulationId", SIMULATION_ID);
        String html = rpcHtml("ErpHrReport__renderHtml", "payroll-simulation-comparison", data);
        assertNotNull(html, "renderHtml 非空");
        assertFalse(html.trim().isEmpty(), "renderHtml 文本非空");
        assertTrue(html.contains("SIM-EMP-1"), "renderHtml 含员工名");
    }

    @Test
    public void testPayrollSimulationComparisonReportDownloadXlsxAndPdf() {
        seedPayrollSimulationBaseline();
        Map<String, Object> data = new HashMap<>();
        data.put("simulationId", SIMULATION_ID);
        for (String renderType : new String[]{"xlsx", "pdf"}) {
            WebContentBean bean = reportBiz.download("payroll-simulation-comparison", renderType, data, CTX);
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
    public void testPayrollSimulationComparisonDataset() {
        seedPayrollSimulationBaseline();
        // 读取面脱敏（plan 2026-08-25-1956-1）：明文断言改在授权角色（薪酬审批人，SALARY_MASK_ROLES 同源）上下文运行（兼作正向 Proof）
        loginAs(MaskHelper.ROLE_SALARY_APPROVER);
        List<Map<String, Object>> ds = rpcList("ErpHrReport__payrollSimulationComparisonData", Map.of("simulationId", SIMULATION_ID));
        assertFalse(ds.isEmpty(), "模拟对比数据集非空");
        // emp1 basicSalary: 原 10000 → 调整 12000，差异 +2000
        Map<String, Object> basicRow = findRow(ds, EMP_SIM_1, "basicSalary");
        assertNotNull(basicRow, "数据集含 emp1 basicSalary 行");
        assertEquals("DETAIL", basicRow.get("rowType"), "明细行 rowType=DETAIL");
        assertEquals(0, bd("10000").compareTo(toBd(basicRow.get("originalAmount"))), "原值=10000");
        assertEquals(0, bd("12000").compareTo(toBd(basicRow.get("adjustedAmount"))), "调整值=12000");
        assertEquals(0, bd("2000").compareTo(toBd(basicRow.get("difference"))), "差异=+2000");
        // 无用户上下文 fail-closed：三金额列 null（数值零泄漏）
        IUserContext.set(null);
        List<Map<String, Object>> masked = rpcList("ErpHrReport__payrollSimulationComparisonData", Map.of("simulationId", SIMULATION_ID));
        assertFalse(masked.isEmpty(), "fail-closed 数据集仍非空（行结构保持）");
        Map<String, Object> maskedRow = findRow(masked, EMP_SIM_1, "basicSalary");
        assertNotNull(maskedRow, "fail-closed 数据集含 emp1 basicSalary 行");
        assertNull(maskedRow.get("originalAmount"), "无上下文原值=null");
        assertNull(maskedRow.get("adjustedAmount"), "无上下文调整值=null");
        assertNull(maskedRow.get("difference"), "无上下文差异=null");
    }

    @Test
    public void testPayrollSimulationComparisonDeptSubtotal() {
        seedPayrollSimulationBaseline();
        loginAs(MaskHelper.ROLE_SALARY_APPROVER);
        List<Map<String, Object>> ds = rpcList("ErpHrReport__payrollSimulationComparisonData", Map.of("simulationId", SIMULATION_ID));
        // DEPT_1 含 emp1(+2000) + emp2(-500) → 部门小计差异 +1500
        Map<String, Object> subtotal = findDeptSubtotal(ds, DEPT_1);
        assertNotNull(subtotal, "数据集含部门小计行");
        assertEquals("DEPT_SUBTOTAL", subtotal.get("rowType"), "小计行 rowType=DEPT_SUBTOTAL");
        assertEquals(0, bd("1500").compareTo(toBd(subtotal.get("difference"))), "DEPT_1 小计差异=+1500");
        // 无用户上下文 fail-closed：小计 = 已 mask 差异聚合口径 → null
        IUserContext.set(null);
        List<Map<String, Object>> masked = rpcList("ErpHrReport__payrollSimulationComparisonData", Map.of("simulationId", SIMULATION_ID));
        Map<String, Object> maskedSubtotal = findDeptSubtotal(masked, DEPT_1);
        assertNotNull(maskedSubtotal, "fail-closed 小计行仍在（行结构保持）");
        assertNull(maskedSubtotal.get("difference"), "无上下文小计差异=null");
    }

    @Test
    public void testPayrollSimulationComparisonEmptyDatasetNoError() {
        // 无调整项的模拟：不报错，返回空列表
        List<Map<String, Object>> ds = rpcList("ErpHrReport__payrollSimulationComparisonData", Map.of("simulationId", "999999"));
        assertNotNull(ds, "空数据集不报错");
        assertTrue(ds.isEmpty(), "无调整项 → 空列表");
    }

    @Test
    public void testPayrollSimulationComparisonNullSimulationIdNoError() {
        List<Map<String, Object>> ds = rpcList("ErpHrReport__payrollSimulationComparisonData", Map.of());
        assertNotNull(ds, "null simulationId 不报错");
        assertTrue(ds.isEmpty(), "null simulationId → 空列表");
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
    private void seedEmployeeNetBalanceBaseline() {
        seedPartner(PARTNER_EMP_1, "EMP-NM-1");
        // emp1 预支 1000（应收方向）
        seedArApItem("6001", PARTNER_EMP_1, bd("1000"),
                ErpFinConstants.DIRECTION_RECEIVABLE, ErpFinConstants.SOURCE_BILL_EMPLOYEE_ADVANCE);
        // emp1 报销 300（应付方向）
        seedArApItem("6011", PARTNER_EMP_1, bd("300"),
                ErpFinConstants.DIRECTION_PAYABLE, ErpFinConstants.SOURCE_BILL_EXPENSE_CLAIM);
    }

    private void seedPartner(String id, String name) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMdPartner> dao = daoProvider.daoFor(ErpMdPartner.class);
            ErpMdPartner p = dao.newEntity();
            p.orm_propValue(1, id);
            p.setCode("P-" + id);
            p.setName(name);
            p.setPartnerType("EMPLOYEE");
            p.setStatus("ACTIVE");
            p.setReceivableBalance(BigDecimal.ZERO);
            p.setPayableBalance(BigDecimal.ZERO);
            dao.saveEntity(p);
        });
    }

    private void seedArApItem(String id, String partnerId, BigDecimal openAmount,
                              String direction, String sourceBillType) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpFinArApItem> dao = daoProvider.daoFor(ErpFinArApItem.class);
            ErpFinArApItem it = dao.newEntity();
            it.orm_propValue(1, id);
            it.setCode("HR-RPT-" + id);
            it.setOrgId(ORG_ID);
            it.setAcctSchemaId(ACCT_SCHEMA_ID);
            it.setDirection(direction);
            it.setPartnerId(partnerId);
            it.setSourceBillType(sourceBillType);
            it.setSourceBillCode("HR-BILL-" + id);
            it.setBusinessDate(LocalDate.of(2026, 7, 1));
            it.setCurrencyId(CURRENCY_ID);
            it.setExchangeRate(BigDecimal.ONE);
            it.setAmountSource(openAmount);
            it.setAmountFunctional(openAmount);
            it.setSettledAmountSource(BigDecimal.ZERO);
            it.setSettledAmountFunctional(BigDecimal.ZERO);
            it.setOpenAmountSource(openAmount);
            it.setOpenAmountFunctional(openAmount);
            it.setStatus(ErpFinConstants.AR_AP_STATUS_OPEN);
            dao.saveEntity(it);
        });
    }

    private void seedPayrollSimulationBaseline() {
        seedEmployee(EMP_SIM_1, "SIM-EMP-1", DEPT_1);
        seedEmployee(EMP_SIM_2, "SIM-EMP-2", DEPT_1);
        // emp1 basicSalary: 10000 → 12000，差异 +2000
        seedAdjustment("9101", EMP_SIM_1, "basicSalary", bd("10000"), bd("12000"));
        // emp2 performanceBonus: 3000 → 2500，差异 -500
        seedAdjustment("9102", EMP_SIM_2, "performanceBonus", bd("3000"), bd("2500"));
    }

    private void seedEmployee(String id, String fullName, String departmentId) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpHrEmployee> dao = daoProvider.daoFor(ErpHrEmployee.class);
            ErpHrEmployee e = dao.newEntity();
            e.orm_propValue(1, id);
            e.setCode("EMP-" + id);
            e.setFirstName(fullName);
            e.setLastName(fullName);
            e.setFullName(fullName);
            e.orm_propValueByName("gender", "MALE");
            e.setHireDate(LocalDate.of(2024, 1, 1));
            e.orm_propValueByName("employmentStatus", "ACTIVE");
            e.orm_propValueByName("employeeType", "REGULAR");
            e.setDepartmentId(departmentId);
            dao.saveEntity(e);
        });
    }

    private void seedAdjustment(String id, String employeeId, String salaryItemCode,
                                BigDecimal original, BigDecimal adjusted) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpHrSalarySimulationItemAdjustment> dao =
                    daoProvider.daoFor(ErpHrSalarySimulationItemAdjustment.class);
            ErpHrSalarySimulationItemAdjustment adj = dao.newEntity();
            adj.orm_propValue(1, id);
            adj.setSimulationId(SIMULATION_ID);
            adj.setEmployeeId(employeeId);
            adj.setSalaryItemCode(salaryItemCode);
            adj.setOriginalAmount(original);
            adj.setAdjustedAmount(adjusted);
            dao.saveEntity(adj);
        });
    }

    // ---------- helpers ----------

    private void loginAs(String... roles) {
        UserContextImpl ctx = new UserContextImpl();
        ctx.setUserId("hr-rpt-render-test");
        ctx.setUserName("hr-rpt-render-test");
        ctx.setRoles(Set.of(roles));
        IUserContext.set(ctx);
    }

    private static Map<String, Object> findRowByPartner(List<Map<String, Object>> ds, String partnerId) {
        for (Map<String, Object> row : ds) {
            if (String.valueOf(partnerId).equals(row.get("partnerId"))) {
                return row;
            }
        }
        return null;
    }

    private static Map<String, Object> findRow(List<Map<String, Object>> ds, String employeeId, String salaryItemCode) {
        for (Map<String, Object> row : ds) {
            if ("DETAIL".equals(row.get("rowType"))
                    && String.valueOf(employeeId).equals(row.get("employeeId"))
                    && salaryItemCode.equals(row.get("salaryItemCode"))) {
                return row;
            }
        }
        return null;
    }

    private static Map<String, Object> findDeptSubtotal(List<Map<String, Object>> ds, String departmentId) {
        for (Map<String, Object> row : ds) {
            if ("DEPT_SUBTOTAL".equals(row.get("rowType"))
                    && String.valueOf(departmentId).equals(row.get("departmentId"))) {
                return row;
            }
        }
        return null;
    }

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
