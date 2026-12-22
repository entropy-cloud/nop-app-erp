package app.erp.crm.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.crm.service.ErpCrmConstants;
import app.erp.crm.service.ErpCrmErrors;
import org.junit.jupiter.api.Test;

/**
 * WI12 动态穷举守卫表——薄声明类（域=crm，2 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-crm.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-CRM-0039")
@Feature("CRM-LEAD-003")
@Feature("CRM-EVENT-010")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("crm", "target/guard-table/d-crm.json")
                .bean(ErpCrmEventStateMachine.class, ErpCrmConstants.class, ErpCrmErrors.class, "EVENT_STATUS_")
                .bean(ErpCrmLeadStateMachine.class, ErpCrmConstants.class, ErpCrmErrors.class, "DOC_STATUS_")
                .run();
    }
}
