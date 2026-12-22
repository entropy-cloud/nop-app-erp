package app.erp.ast.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.ast.service.ErpAstConstants;
import app.erp.ast.service.ErpAstErrors;
import app.erp.common.test.StateMachineGuardTableHarness;
import org.junit.jupiter.api.Test;

/**
 * WI12 动态穷举守卫表——薄声明类（域=ast，16 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-ast.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-AST-0061")
@Feature("AST-STATE-004")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("ast", "target/guard-table/d-ast.json")
                .bean(ErpAstAssetCapitalizationApprovalStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "APPROVE_STATUS_")
                .bean(ErpAstAssetCapitalizationDocumentStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "DOC_STATUS_")
                .bean(ErpAstAssetStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "ASSET_STATUS_")
                .bean(ErpAstDepreciationScheduleStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "SCHEDULE_STATUS_")
                .bean(ErpAstDisposalApprovalStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "APPROVE_STATUS_")
                .bean(ErpAstDisposalDocumentStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "DOC_STATUS_")
                .bean(ErpAstInventoryStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "INVENTORY_STATUS_")
                .bean(ErpAstMaintenanceStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "MAINTENANCE_STATUS_")
                .bean(ErpAstMergeApprovalStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "APPROVE_STATUS_")
                .bean(ErpAstMergeDocumentStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "DOC_STATUS_")
                .bean(ErpAstMovementApprovalStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "APPROVE_STATUS_")
                .bean(ErpAstMovementDocumentStateMachine.class, ErpAstConstants.class, null, "DOC_STATUS_")
                .bean(ErpAstSplitApprovalStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "APPROVE_STATUS_")
                .bean(ErpAstSplitDocumentStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "DOC_STATUS_")
                .bean(ErpAstValueAdjustmentApprovalStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "APPROVE_STATUS_")
                .bean(ErpAstValueAdjustmentDocumentStateMachine.class, ErpAstConstants.class, ErpAstErrors.class, "DOC_STATUS_")
                .run();
    }
}
