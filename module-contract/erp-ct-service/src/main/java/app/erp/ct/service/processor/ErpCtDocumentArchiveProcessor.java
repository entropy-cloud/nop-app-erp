package app.erp.ct.service.processor;

import app.erp.contract.dao.entity.ErpCtContract;
import app.erp.contract.dao.entity.ErpCtDocument;
import app.erp.ct.service.ErpCtConstants;
import app.erp.ct.service.ErpCtErrors;
import io.nop.api.core.exceptions.NopException;
import io.nop.api.core.time.CoreMetrics;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;

/**
 * ErpCtDocument archive per-mutation Processor（R6.7，{@code processor-extension-pattern.md}
 * 每 mutation 一 Processor）。自包含文档归档编排（已归档幂等返回 + legalHold/合同 ACTIVE 三守卫）。
 * 下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpCtDocumentArchiveProcessor {

    @Inject
    IDaoProvider daoProvider;

    public ErpCtDocument archive(String documentId, IServiceContext context) {
        ErpCtDocument doc = requireDocument(documentId, context);
        if (Boolean.TRUE.equals(doc.getIsArchived())) {
            return doc;
        }
        if (Boolean.TRUE.equals(doc.getLegalHold())) {
            throw new NopException(ErpCtErrors.ERR_CT_DOCUMENT_LEGAL_HOLD)
                    .param(ErpCtErrors.ARG_DOCUMENT_CODE, doc.getCode());
        }
        ErpCtContract contract = doc.getContract();
        if (contract != null && ErpCtConstants.CONTRACT_STATUS_ACTIVE.equals(contract.getStatus())) {
            throw new NopException(ErpCtErrors.ERR_CT_DOCUMENT_CONTRACT_ACTIVE)
                    .param(ErpCtErrors.ARG_CONTRACT_CODE, contract.getCode())
                    .param(ErpCtErrors.ARG_CURRENT_STATUS, contract.getStatus());
        }
        doc.setIsArchived(true);
        doc.setArchiveDate(CoreMetrics.today());
        dao().updateEntity(doc);
        return doc;
    }

    // ---------- helpers ----------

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
