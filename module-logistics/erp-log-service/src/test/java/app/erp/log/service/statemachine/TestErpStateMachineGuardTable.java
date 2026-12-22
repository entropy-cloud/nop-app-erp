package app.erp.log.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.log.service.ErpLogConstants;
import app.erp.log.service.ErpLogErrors;
import org.junit.jupiter.api.Test;

/**
 * WI12 动态穷举守卫表——薄声明类（域=log，1 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-log.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-LOG-0020")
@Feature("LOG-SHIPMENT-001")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("log", "target/guard-table/d-log.json")
                .bean(ErpLogShipmentStateMachine.class, ErpLogConstants.class, ErpLogErrors.class, "SHIPMENT_STATUS_")
                .run();
    }
}
