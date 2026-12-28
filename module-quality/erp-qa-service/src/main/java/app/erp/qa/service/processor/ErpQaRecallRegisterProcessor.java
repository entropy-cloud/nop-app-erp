package app.erp.qa.service.processor;

import app.erp.qa.biz.RecallRegisterInput;
import app.erp.qa.dao.entity.ErpQaRecall;
import app.erp.qa.service.ErpQaConstants;
import io.nop.api.core.time.CoreMetrics;
import io.nop.core.context.IServiceContext;

/**
 * ErpQaRecall register per-mutation Processor（R6.6，{@code processor-extension-pattern.md} 每 mutation 一 Processor）。
 * 自包含召回事件登记编排：字段映射 → 状态/approve/notify 初始化 → 保存（{@code docs/design/quality/recall.md §召回状态机`}）。
 * 下游可经 Delta beans.xml 同名 bean id 覆盖本类。共享 helper 单一真相源在 {@link AbstractErpQaRecallProcessor}。
 */
public class ErpQaRecallRegisterProcessor extends AbstractErpQaRecallProcessor {

    public ErpQaRecall register(RecallRegisterInput data, IServiceContext context) {
        ErpQaRecall recall = recallDao().newEntity();
        if (data != null) {
            applyRecallFields(recall, data);
        }
        recall.setStatus(statusStateMachine.registerTargetStatus());
        recall.setApproveStatus(ErpQaConstants.APPROVE_STATUS_UNSUBMITTED);
        recall.setNotifyCustomer(Boolean.FALSE);
        if (recall.getBusinessDate() == null) {
            recall.setBusinessDate(CoreMetrics.today());
        }
        recallDao().saveEntity(recall);
        return recall;
    }

    private void applyRecallFields(ErpQaRecall recall, RecallRegisterInput data) {
        if (data.getCode() != null) {
            recall.setCode(data.getCode());
        }
        if (data.getRecallName() != null) {
            recall.setRecallName(data.getRecallName());
        }
        if (data.getTriggerType() != null) {
            recall.setTriggerType(data.getTriggerType());
        }
        if (data.getSourceNcrId() != null) {
            recall.setSourceNcrId(data.getSourceNcrId());
        }
        if (data.getMaterialId() != null) {
            recall.setMaterialId(data.getMaterialId());
        }
        if (data.getBatchId() != null) {
            recall.setBatchId(data.getBatchId());
        }
        if (data.getSerialNo() != null) {
            recall.setSerialNo(data.getSerialNo());
        }
        if (data.getRootCause() != null) {
            recall.setRootCause(data.getRootCause());
        }
        if (data.getSeverityLevel() != null) {
            recall.setSeverityLevel(data.getSeverityLevel());
        }
        if (data.getBusinessDate() != null) {
            recall.setBusinessDate(data.getBusinessDate());
        }
        if (data.getRemark() != null) {
            recall.setRemark(data.getRemark());
        }
    }
}
