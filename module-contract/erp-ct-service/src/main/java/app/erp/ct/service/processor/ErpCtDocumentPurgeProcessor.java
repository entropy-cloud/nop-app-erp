package app.erp.ct.service.processor;

import app.erp.contract.dao.entity.ErpCtContract;
import app.erp.contract.dao.entity.ErpCtDocument;
import app.erp.ct.service.ErpCtConstants;
import app.erp.ct.service.ErpCtErrors;
import app.erp.notify.biz.IErpSysNotificationBiz;
import io.nop.api.core.exceptions.NopException;
import io.nop.api.core.time.CoreMetrics;
import io.nop.api.core.auth.IUserContext;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.LocalDate;
import java.util.Map;

/**
 * ErpCtDocument purge per-mutation Processor（R6.7，{@code processor-extension-pattern.md}
 * 每 mutation 一 Processor）。自包含文档销毁编排（五守卫 + remark 审计 + best-effort 通知 +
 * 逻辑删除，D4 裁决）。销毁审计通知（可选依赖：notify 子系统缺失时 best-effort 跳过）。
 * 下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpCtDocumentPurgeProcessor {

    static final Logger LOG = LoggerFactory.getLogger(ErpCtDocumentPurgeProcessor.class);

    @Inject
    IDaoProvider daoProvider;

    /** 销毁审计通知（可选依赖：notify 子系统缺失时 best-effort 跳过）。 */
    @Inject
    IErpSysNotificationBiz notificationBiz;

    public ErpCtDocument purge(String documentId, IServiceContext context) {
        checkPurgeRole();
        ErpCtDocument doc = requireDocument(documentId, context);
        if (Boolean.TRUE.equals(doc.getLegalHold())) {
            throw new NopException(ErpCtErrors.ERR_CT_DOCUMENT_LEGAL_HOLD)
                    .param(ErpCtErrors.ARG_DOCUMENT_CODE, doc.getCode());
        }
        if (!Boolean.TRUE.equals(doc.getIsArchived())) {
            throw new NopException(ErpCtErrors.ERR_CT_DOCUMENT_PURGE_NOT_ARCHIVED)
                    .param(ErpCtErrors.ARG_DOCUMENT_CODE, doc.getCode());
        }
        ErpCtContract contract = doc.getContract();
        if (contract != null && ErpCtConstants.CONTRACT_STATUS_ACTIVE.equals(contract.getStatus())) {
            throw new NopException(ErpCtErrors.ERR_CT_DOCUMENT_CONTRACT_ACTIVE)
                    .param(ErpCtErrors.ARG_CONTRACT_CODE, contract.getCode())
                    .param(ErpCtErrors.ARG_CURRENT_STATUS, contract.getStatus());
        }
        LocalDate today = CoreMetrics.today();
        if (doc.getPurgeDate() == null || doc.getPurgeDate().isAfter(today)) {
            throw new NopException(ErpCtErrors.ERR_CT_DOCUMENT_PURGE_NOT_DUE)
                    .param(ErpCtErrors.ARG_DOCUMENT_CODE, doc.getCode())
                    .param("purgeDate", doc.getPurgeDate());
        }

        String operator = resolveOperator();
        doc.setRemark(appendRemark(doc.getRemark(),
                "Purged: " + today + " by " + operator + " (D4 logical delete, physical delete is a successor)"));
        dao().updateEntity(doc);
        notifyPurged(doc, context);

        // 逻辑删除（useLogicalDelete=true → delVersion 软删；行从常规查询消失）
        dao().deleteEntity(doc);
        LOG.info("erp-ct-doc-purged: documentId={}, code={}, operator={}", doc.getId(), doc.getCode(), operator);
        return doc;
    }

    // ---------- helpers ----------

    private void checkPurgeRole() {
        checkRole(ErpCtConstants.LEGAL_HOLD_ROLE_ID);
    }

    private void checkRole(String roleId) {
        IUserContext userContext = IUserContext.get();
        if (userContext == null || !userContext.isUserInRole(roleId)) {
            throw new NopException(ErpCtErrors.ERR_CT_DOCUMENT_ROLE_REQUIRED)
                    .param(ErpCtErrors.ARG_ROLE_NAME, roleId);
        }
    }

    private String resolveOperator() {
        IUserContext userContext = IUserContext.get();
        return userContext == null || userContext.getUserId() == null ? "system" : userContext.getUserId();
    }

    private String appendRemark(String remark, String message) {
        return remark == null || remark.trim().isEmpty() ? message : remark + "；" + message;
    }

    /**
     * 销毁审计通知（best-effort：通知模板缺失/通知子系统不可用时静默跳过不阻断销毁主流程；
     * 耐久审计载体 = 软删行 + remark）。
     */
    private void notifyPurged(ErpCtDocument doc, IServiceContext context) {
        try {
            IErpSysNotificationBiz notificationBiz = this.notificationBiz;
            if (notificationBiz != null) {
                Map<String, Object> payload = new java.util.LinkedHashMap<>();
                payload.put("documentId", doc.getId());
                payload.put("code", doc.getCode());
                payload.put("docName", doc.getDocName());
                payload.put("purgeDate", doc.getPurgeDate());
                notificationBiz.notify(ErpCtConstants.NOTIFY_EVENT_DOCUMENT_PURGED, payload, context);
            }
        } catch (Exception ex) {
            LOG.warn("erp-ct-doc-purged: audit notification dispatch failed (best-effort skip): documentId={}, reason={}",
                    doc.getId(), ex.getMessage());
        }
    }

    protected ErpCtDocument requireDocument(String documentId, IServiceContext context) {
        ErpCtDocument doc = dao().getEntityById(documentId);
        if (doc == null) {
            throw new NopException(ErpCtErrors.ERR_CT_DOCUMENT_NOT_FOUND)
                    .param(ErpCtErrors.ARG_DOCUMENT_ID, documentId);
        }
        return doc;
    }

    protected IEntityDao<ErpCtDocument> dao() {
        return daoProvider.daoFor(ErpCtDocument.class);
    }
}
