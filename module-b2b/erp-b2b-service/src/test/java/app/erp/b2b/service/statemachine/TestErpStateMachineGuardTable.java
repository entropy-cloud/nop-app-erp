package app.erp.b2b.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.b2b.service.ErpB2bConstants;
import app.erp.b2b.service.ErpB2bErrors;
import app.erp.common.test.StateMachineGuardTableHarness;
import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.Map;

/**
 * WI12 动态穷举守卫表——薄声明类（域=b2b，3 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-b2b.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-B2B-0023")
@Feature("B2B-ASN-002")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("b2b", "target/guard-table/d-b2b.json")
                .bean(ErpB2bAsnStateMachine.class, ErpB2bConstants.class, ErpB2bErrors.class, "ASN_STATUS_")
                .bean(ErpB2bEdiDocStateMachine.class, ErpB2bConstants.class, ErpB2bErrors.class, new String[]{"EDI_DOC_STATE_"}, Collections.singletonMap("retry", "data-dependent"))
                .bean(ErpB2bPartnerProfileStateMachine.class, ErpB2bConstants.class, ErpB2bErrors.class, "PARTNER_STATUS_")
                .run();
    }
}
