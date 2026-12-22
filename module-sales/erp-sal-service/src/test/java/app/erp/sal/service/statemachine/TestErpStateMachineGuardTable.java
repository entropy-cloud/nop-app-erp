package app.erp.sal.service.statemachine;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.test.StateMachineGuardTableHarness;
import app.erp.sal.dao.constants.ErpSalDocStatus;
import app.erp.sal.service.ErpSalErrors;
import org.junit.jupiter.api.Test;

/**
 * WI12 动态穷举守卫表——薄声明类（域=sal，12 Bean）。
 *
 * <p>权威口径：{@code docs/architecture/state-machine-proof-check.md §6}；登记本模块 Bean 清单 + 常量接口（dao DocStatus 优先、
 * 缺省 service Constants）+ 轴前缀过滤 + 输出路径 {@code target/guard-table/d-sal.json}。
 * Bean 清单按 main 源码 find *StateMachine.java 实测登记，非报告转抄。
 */
@TestCase("TC-SAL-0069")
@Feature("SAL-STATE-006")
public class TestErpStateMachineGuardTable {

    @Test
    public void generateGuardTable() throws Exception {
        StateMachineGuardTableHarness.module("sal", "target/guard-table/d-sal.json")
                .bean(ErpSalDeliveryApprovalStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "APPROVE_STATUS_")
                .bean(ErpSalDeliveryDocumentStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "DOC_STATUS_")
                .bean(ErpSalInvoiceApprovalStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "APPROVE_STATUS_")
                .bean(ErpSalInvoiceDocumentStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "DOC_STATUS_")
                .bean(ErpSalOrderApprovalStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "APPROVE_STATUS_")
                .bean(ErpSalOrderDocumentStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "DOC_STATUS_")
                .bean(ErpSalQuotationApprovalStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "APPROVE_STATUS_")
                .bean(ErpSalQuotationDocumentStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "DOC_STATUS_")
                .bean(ErpSalReceiptApprovalStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "APPROVE_STATUS_")
                .bean(ErpSalReceiptDocumentStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "DOC_STATUS_")
                .bean(ErpSalReturnApprovalStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "APPROVE_STATUS_")
                .bean(ErpSalReturnDocumentStateMachine.class, ErpSalDocStatus.class, ErpSalErrors.class, "DOC_STATUS_")
                .run();
    }
}
