package app.erp.mnt.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.mnt.dao.ErpMntDaoConstants;
import app.erp.mnt.service.ErpMntErrors;
import org.junit.jupiter.api.Test;

/**
 * WI12 动态穷举守卫表——薄声明类（域=mnt，4 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-mnt.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-MNT-0050")
@Feature("MNT-STATE-002")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("mnt", "target/guard-table/d-mnt.json")
                .bean(ErpMntRequestStateMachine.class, ErpMntDaoConstants.class, ErpMntErrors.class, "REQUEST_STATUS_")
                .bean(ErpMntSparePartUsageApprovalStateMachine.class, ErpMntDaoConstants.class, ErpMntErrors.class, "APPROVE_STATUS_")
                .bean(ErpMntSparePartUsageDocumentStateMachine.class, ErpMntDaoConstants.class, ErpMntErrors.class, "DOC_STATUS_")
                .bean(ErpMntVisitStateMachine.class, ErpMntDaoConstants.class, ErpMntErrors.class, "VISIT_STATUS_")
                .run();
    }
}
