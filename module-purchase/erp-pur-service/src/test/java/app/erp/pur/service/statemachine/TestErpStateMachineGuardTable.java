package app.erp.pur.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.pur.dao.constants.ErpPurDocStatus;
import app.erp.pur.service.ErpPurErrors;
import org.junit.jupiter.api.Test;

/**
 * WI12 动态穷举守卫表——薄声明类（域=pur，16 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-pur.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-PUR-0081")
@Feature("PUR-STATE-005")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("pur", "target/guard-table/d-pur.json")
                .bean(ErpPurInvoiceApprovalStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "APPROVE_STATUS_")
                .bean(ErpPurInvoiceDocumentStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "DOC_STATUS_")
                .bean(ErpPurOrderApprovalStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "APPROVE_STATUS_")
                .bean(ErpPurOrderDocumentStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "DOC_STATUS_")
                .bean(ErpPurPaymentApprovalStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "APPROVE_STATUS_")
                .bean(ErpPurPaymentDocumentStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "DOC_STATUS_")
                .bean(ErpPurQuotationApprovalStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "APPROVE_STATUS_")
                .bean(ErpPurQuotationDocumentStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "DOC_STATUS_")
                .bean(ErpPurReceiveApprovalStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "APPROVE_STATUS_")
                .bean(ErpPurReceiveDocumentStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "DOC_STATUS_")
                .bean(ErpPurRequisitionApprovalStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "APPROVE_STATUS_")
                .bean(ErpPurRequisitionDocumentStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "DOC_STATUS_")
                .bean(ErpPurReturnApprovalStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "APPROVE_STATUS_")
                .bean(ErpPurReturnDocumentStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "DOC_STATUS_")
                .bean(ErpPurRfqApprovalStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "APPROVE_STATUS_")
                .bean(ErpPurRfqDocumentStateMachine.class, ErpPurDocStatus.class, ErpPurErrors.class, "DOC_STATUS_")
                .run();
    }
}
