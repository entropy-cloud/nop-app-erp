package app.erp.mfg.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.mfg.service.ErpMfgConstants;
import app.erp.mfg.service.ErpMfgErrors;
import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.Map;

/**
 * WI12 动态穷举守卫表——薄声明类（域=mfg，8 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-mfg.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-MFG-0073")
@Feature("MFG-STATE-003")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("mfg", "target/guard-table/d-mfg.json")
                .bean(ErpMfgForecastStateMachine.class, ErpMfgConstants.class, ErpMfgErrors.class, "FORECAST_STATUS_")
                .bean(ErpMfgJobCardStateMachine.class, ErpMfgConstants.class, ErpMfgErrors.class, new String[]{"JOB_CARD_STATUS_"}, Collections.singletonMap("recordWork", "data-dependent"))
                .bean(ErpMfgMaterialIssueStateMachine.class, ErpMfgConstants.class, ErpMfgErrors.class, "ISSUE_STATUS_")
                .bean(ErpMfgMrpPlanStateMachine.class, ErpMfgConstants.class, ErpMfgErrors.class, "MRP_STATUS_")
                .bean(ErpMfgSubcontractOrderApprovalStateMachine.class, ErpMfgConstants.class, ErpMfgErrors.class, "APPROVE_STATUS_")
                .bean(ErpMfgSubcontractOrderDocumentStateMachine.class, ErpMfgConstants.class, ErpMfgErrors.class, "SUBCONTRACT_STATUS_")
                .bean(ErpMfgWorkOrderApprovalStateMachine.class, ErpMfgConstants.class, ErpMfgErrors.class, "APPROVE_STATUS_")
                .bean(ErpMfgWorkOrderDocumentStateMachine.class, ErpMfgConstants.class, ErpMfgErrors.class, new String[]{"WORK_ORDER_STATUS_"}, Collections.singletonMap("checkAvailability", "data-dependent"))
                .run();
    }
}
