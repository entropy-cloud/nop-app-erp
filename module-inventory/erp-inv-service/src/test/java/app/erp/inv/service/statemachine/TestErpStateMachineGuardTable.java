package app.erp.inv.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.inv.dao.constants.ErpInvDocStatus;
import app.erp.inv.service.ErpInvConstants;
import app.erp.inv.service.ErpInvErrors;
import org.junit.jupiter.api.Test;

/**
 * WI12 动态穷举守卫表——薄声明类（域=inv，6 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-inv.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-INV-0064")
@Feature("INV-STATE-011")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("inv", "target/guard-table/d-inv.json")
                .bean(ErpInvCostAdjustStateMachine.class, ErpInvDocStatus.class, ErpInvErrors.class, "DOC_STATUS_")
                .bean(ErpInvLandedCostStateMachine.class, ErpInvDocStatus.class, ErpInvErrors.class, "DOC_STATUS_")
                .bean(ErpInvOwnershipTransferStateMachine.class, ErpInvConstants.class, ErpInvErrors.class, "OWNERSHIP_TRANSFER_STATUS_")
                .bean(ErpInvStockMoveStateMachine.class, ErpInvDocStatus.class, ErpInvErrors.class, "DOC_STATUS_")
                .bean(ErpInvStockTakeStateMachine.class, ErpInvDocStatus.class, ErpInvErrors.class, "DOC_STATUS_")
                .bean(ErpInvTransferOrderStateMachine.class, ErpInvDocStatus.class, ErpInvErrors.class, "DOC_STATUS_")
                .run();
    }
}
