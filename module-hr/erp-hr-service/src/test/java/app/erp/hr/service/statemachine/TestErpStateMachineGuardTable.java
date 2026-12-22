package app.erp.hr.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.hr.service.ErpHrConstants;
import app.erp.hr.service.ErpHrErrors;
import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.Map;

/**
 * WI12 动态穷举守卫表——薄声明类（域=hr，6 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-hr.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-HR-0056")
@Feature("HR-PAYROLL-001")
@Feature("HR-LEAVE-007")
@Feature("HR-EMPLOYEE-002")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("hr", "target/guard-table/d-hr.json")
                .bean(ErpHrEmployeeStateMachine.class, ErpHrConstants.class, null, "EMPLOYMENT_")
                .bean(ErpHrEmploymentContractStateMachine.class, ErpHrConstants.class, ErpHrErrors.class, "CONTRACT_STATUS_")
                .bean(ErpHrLeaveRequestStateMachine.class, ErpHrConstants.class, ErpHrErrors.class, "LEAVE_STATUS_")
                .bean(ErpHrSalaryApprovalStateMachine.class, ErpHrConstants.class, ErpHrErrors.class, new String[]{"APPROVE_STATUS_"}, Collections.singletonMap("markPaid", "data-dependent"))
                .bean(ErpHrSalaryPaymentStateMachine.class, ErpHrConstants.class, ErpHrErrors.class, "PAYMENT_")
                .bean(ErpHrTimesheetStateMachine.class, ErpHrConstants.class, ErpHrErrors.class, "TIMESHEET_STATUS_")
                .run();
    }
}
