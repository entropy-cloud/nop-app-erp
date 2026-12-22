package app.erp.fin.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.fin.service.ErpFinConstants;
import app.erp.fin.service.ErpFinErrors;
import org.junit.jupiter.api.Test;

/**
 * WI12 动态穷举守卫表——薄声明类（域=fin，12 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-fin.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-FIN-0169")
@Feature("FIN-STATE-011")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("fin", "target/guard-table/d-fin.json")
                .bean(ErpFinAccountingPeriodStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "PERIOD_STATUS_")
                .bean(ErpFinBadDebtApprovalStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "APPROVE_STATUS_")
                .bean(ErpFinBudgetScenarioApprovalStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "APPROVE_STATUS_")
                .bean(ErpFinBudgetScenarioDocumentStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "BUDGET_STATUS_")
                .bean(ErpFinEmployeeAdvanceApprovalStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "APPROVE_STATUS_")
                .bean(ErpFinEmployeeAdvanceDocumentStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "DOC_STATUS_")
                .bean(ErpFinExpenseClaimApprovalStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "APPROVE_STATUS_")
                .bean(ErpFinExpenseClaimDocumentStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "DOC_STATUS_")
                .bean(ErpFinNotesPayableStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "NOTES_PAY_")
                .bean(ErpFinNotesReceivableStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "NOTES_RECV_")
                .bean(ErpFinReconciliationDocumentStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "RECON_STATUS_")
                .bean(ErpFinVoucherDocumentStateMachine.class, ErpFinConstants.class, ErpFinErrors.class, "VOUCHER_STATUS_")
                .run();
    }
}
