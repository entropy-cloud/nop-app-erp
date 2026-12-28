package app.erp.qa.biz;

import io.nop.api.core.annotations.data.DataBean;

import java.time.LocalDate;

/**
 * 召回事件登记入参（{@code IErpQaRecallBiz.register} 的 {@code data} 入参）。
 *
 * <p>字段名 = 原 raw Map 键名（行为等价重构，plan 2026-12-28-2230-biz-param-contract-refactor-plan）。
 * null 字段 = 不设置；status/approveStatus/notifyCustomer/businessDate 默认值由
 * {@code ErpQaRecallRegisterProcessor} 编排，不经入参直设。
 */
@DataBean
public class RecallRegisterInput {

    private String code;
    private String recallName;
    private String triggerType;
    private String sourceNcrId;
    private String materialId;
    private String batchId;
    private String serialNo;
    private String rootCause;
    private String severityLevel;
    private LocalDate businessDate;
    private String remark;

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    public String getRecallName() {
        return recallName;
    }

    public void setRecallName(String recallName) {
        this.recallName = recallName;
    }

    public String getTriggerType() {
        return triggerType;
    }

    public void setTriggerType(String triggerType) {
        this.triggerType = triggerType;
    }

    public String getSourceNcrId() {
        return sourceNcrId;
    }

    public void setSourceNcrId(String sourceNcrId) {
        this.sourceNcrId = sourceNcrId;
    }

    public String getMaterialId() {
        return materialId;
    }

    public void setMaterialId(String materialId) {
        this.materialId = materialId;
    }

    public String getBatchId() {
        return batchId;
    }

    public void setBatchId(String batchId) {
        this.batchId = batchId;
    }

    public String getSerialNo() {
        return serialNo;
    }

    public void setSerialNo(String serialNo) {
        this.serialNo = serialNo;
    }

    public String getRootCause() {
        return rootCause;
    }

    public void setRootCause(String rootCause) {
        this.rootCause = rootCause;
    }

    public String getSeverityLevel() {
        return severityLevel;
    }

    public void setSeverityLevel(String severityLevel) {
        this.severityLevel = severityLevel;
    }

    public LocalDate getBusinessDate() {
        return businessDate;
    }

    public void setBusinessDate(LocalDate businessDate) {
        this.businessDate = businessDate;
    }

    public String getRemark() {
        return remark;
    }

    public void setRemark(String remark) {
        this.remark = remark;
    }
}
