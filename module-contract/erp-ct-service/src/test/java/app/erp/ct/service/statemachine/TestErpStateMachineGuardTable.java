package app.erp.ct.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.ct.service.ErpCtConstants;
import app.erp.ct.service.ErpCtErrors;
import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.Map;

/**
 * WI12 动态穷举守卫表——薄声明类（域=ct，4 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-ct.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-CT-0035")
@Feature("CT-LIFECYCLE-003")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("ct", "target/guard-table/d-ct.json")
                .bean(ErpCtContractStateMachine.class, ErpCtConstants.class, ErpCtErrors.class, "CONTRACT_STATUS_")
                .bean(ErpCtContractVersionStateMachine.class, ErpCtConstants.class, ErpCtErrors.class, "VERSION_STATUS_")
                .bean(ErpCtRebateAgreementStateMachine.class, ErpCtConstants.class, ErpCtErrors.class, new String[]{"REBATE_AGREEMENT_STATUS_"}, Collections.singletonMap("activate", "data-dependent"))
                .bean(ErpCtRebateSettlementStateMachine.class, ErpCtConstants.class, ErpCtErrors.class, "SETTLEMENT_STATUS_")
                .run();
    }
}
