package app.erp.drp.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.drp.service.ErpDrpConstants;
import app.erp.drp.service.ErpDrpErrors;
import org.junit.jupiter.api.Test;

/**
 * WI12 动态穷举守卫表——薄声明类（域=drp，2 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-drp.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-DRP-0025")
@Feature("DRP-PLAN-003")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("drp", "target/guard-table/d-drp.json")
                .bean(ErpDrpLineStateMachine.class, ErpDrpConstants.class, ErpDrpErrors.class, "DRP_LINE_STATUS_")
                .bean(ErpDrpPlanStateMachine.class, ErpDrpConstants.class, ErpDrpErrors.class, "DRP_PLAN_STATUS_")
                .run();
    }
}
