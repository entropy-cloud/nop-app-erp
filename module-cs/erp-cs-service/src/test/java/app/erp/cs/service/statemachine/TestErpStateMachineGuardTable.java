package app.erp.cs.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.cs.service.ErpCsConstants;
import app.erp.cs.service.ErpCsErrors;
import org.junit.jupiter.api.Test;

/**
 * WI12 动态穷举守卫表——薄声明类（域=cs，1 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-cs.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-CS-0035")
@Feature("CS-TICKET-005")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("cs", "target/guard-table/d-cs.json")
                .bean(ErpCsTicketStateMachine.class, ErpCsConstants.class, ErpCsErrors.class, "TICKET_STATUS_")
                .run();
    }
}
