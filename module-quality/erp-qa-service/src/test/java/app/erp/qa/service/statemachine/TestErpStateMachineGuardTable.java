package app.erp.qa.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.qa.service.ErpQaConstants;
import app.erp.qa.service.ErpQaErrors;
import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.Map;

/**
 * WI12 动态穷举守卫表——薄声明类（域=qa，5 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-qa.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-QA-0054")
@Feature("QA-STATE-003")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("qa", "target/guard-table/d-qa.json")
                .bean(ErpQaInspectionApprovalStateMachine.class, ErpQaConstants.class, ErpQaErrors.class, "APPROVE_STATUS_")
                .bean(ErpQaInspectionResultStateMachine.class, ErpQaConstants.class, ErpQaErrors.class, new String[]{"INSPECTION_RESULT_"}, Collections.singletonMap("recordResult", "data-dependent"))
                .bean(ErpQaNonConformanceStateMachine.class, ErpQaConstants.class, ErpQaErrors.class, "NCR_STATUS_")
                .bean(ErpQaRecallApprovalStateMachine.class, ErpQaConstants.class, ErpQaErrors.class, "APPROVE_STATUS_")
                .bean(ErpQaRecallStateMachine.class, ErpQaConstants.class, ErpQaErrors.class, "RECALL_STATUS_")
                .run();
    }
}
