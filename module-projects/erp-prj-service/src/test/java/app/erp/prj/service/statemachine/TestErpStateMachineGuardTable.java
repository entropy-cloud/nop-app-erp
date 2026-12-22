package app.erp.prj.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.prj.service.ErpPrjConstants;
import app.erp.prj.service.ErpPrjErrors;
import org.junit.jupiter.api.Test;

/**
 * WI12 动态穷举守卫表——薄声明类（域=prj，5 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-prj.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-PRJ-0045")
@Feature("PRJ-LIFECYCLE-006")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("prj", "target/guard-table/d-prj.json")
                .bean(ErpPrjProjectSettlementApprovalStateMachine.class, ErpPrjConstants.class, ErpPrjErrors.class, "APPROVE_STATUS_")
                .bean(ErpPrjProjectSettlementDocumentStateMachine.class, ErpPrjConstants.class, ErpPrjErrors.class, "DOC_STATUS_")
                .bean(ErpPrjProjectStateMachine.class, ErpPrjConstants.class, ErpPrjErrors.class, "PROJECT_STATUS_")
                .bean(ErpPrjTaskStateMachine.class, ErpPrjConstants.class, ErpPrjErrors.class, "TASK_STATUS_")
                .bean(ErpPrjTimesheetStateMachine.class, ErpPrjConstants.class, ErpPrjErrors.class, "APPROVE_STATUS_")
                .run();
    }
}
