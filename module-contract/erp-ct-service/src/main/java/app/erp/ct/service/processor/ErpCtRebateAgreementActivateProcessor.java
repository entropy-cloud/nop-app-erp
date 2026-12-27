package app.erp.ct.service.processor;

import app.erp.contract.dao.entity.ErpCtRebateAgreement;
import app.erp.ct.service.ErpCtConstants;
import app.erp.ct.service.ErpCtErrors;
import app.erp.ct.service.statemachine.ErpCtRebateAgreementStateMachine;
import io.nop.api.core.exceptions.NopException;
import io.nop.api.core.time.CoreMetrics;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;

import java.time.LocalDate;

/**
 * ErpCtRebateAgreement activate per-mutation Processor（R6.7，{@code processor-extension-pattern.md}
 * 每 mutation 一 Processor）。自包含协议生效编排（ct-026-r3 修复面：DRAFT → ACTIVE 命名动作 writer，
 * 守卫 = DRAFT 源态经 {@link ErpCtRebateAgreementStateMachine#assertCanActivate} + 生效日
 * startDate ≤ 今天）。与 {@link ErpCtRebateAgreementRunAccrualProcessor} 同形注入状态机 Bean。
 * 下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpCtRebateAgreementActivateProcessor {

    @Inject
    IDaoProvider daoProvider;

    @Inject
    ErpCtRebateAgreementStateMachine stateMachine;

    public ErpCtRebateAgreement activate(String agreementId, IServiceContext context) {
        ErpCtRebateAgreement agreement = requireAgreement(agreementId, context);
        try {
            stateMachine.assertCanActivate(agreement.getStatus());
        } catch (NopException e) {
            throw e.param(ErpCtErrors.ARG_REBATE_AGREEMENT_ID, agreementId);
        }
        LocalDate today = CoreMetrics.today();
        if (agreement.getStartDate() != null && agreement.getStartDate().isAfter(today)) {
            throw new NopException(ErpCtErrors.ERR_CT_REBATE_AGREEMENT_NOT_EFFECTIVE)
                    .param(ErpCtErrors.ARG_REBATE_AGREEMENT_ID, agreementId)
                    .param("startDate", agreement.getStartDate())
                    .param("currentDate", today);
        }
        agreement.setStatus(ErpCtConstants.REBATE_AGREEMENT_STATUS_ACTIVE);
        dao().updateEntity(agreement);
        return agreement;
    }

    // ---------- helpers ----------

    protected ErpCtRebateAgreement requireAgreement(String agreementId, IServiceContext context) {
        ErpCtRebateAgreement agreement = dao().getEntityById(agreementId);
        if (agreement == null) {
            throw new NopException(ErpCtErrors.ERR_CT_REBATE_AGREEMENT_NOT_ACTIVE)
                    .param(ErpCtErrors.ARG_REBATE_AGREEMENT_ID, agreementId);
        }
        return agreement;
    }

    protected IEntityDao<ErpCtRebateAgreement> dao() {
        return daoProvider.daoFor(ErpCtRebateAgreement.class);
    }
}
