package app.erp.ct.service.processor;

import app.erp.contract.dao.entity.ErpCtDocument;
import app.erp.ct.service.ErpCtConstants;
import app.erp.ct.service.ErpCtErrors;
import io.nop.api.core.exceptions.NopException;
import io.nop.api.core.auth.IUserContext;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;

/**
 * ErpCtDocument setLegalHold per-mutation Processor（R6.7，{@code processor-extension-pattern.md}
 * 每 mutation 一 Processor）。自包含法律保留设置编排（admin 角色守卫 fail-closed + legalHold 字段写入）。
 * 下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpCtDocumentSetLegalHoldProcessor {

    @Inject
    IDaoProvider daoProvider;

    public ErpCtDocument setLegalHold(String documentId, Boolean legalHold, IServiceContext context) {
        checkLegalHoldRole();
        ErpCtDocument doc = requireDocument(documentId, context);
        doc.setLegalHold(legalHold);
        dao().updateEntity(doc);
        return doc;
    }

    // ---------- helpers ----------

    protected void checkLegalHoldRole() {
        checkRole(ErpCtConstants.LEGAL_HOLD_ROLE_ID);
    }

    private void checkRole(String roleId) {
        IUserContext userContext = IUserContext.get();
        if (userContext == null || !userContext.isUserInRole(roleId)) {
            throw new NopException(ErpCtErrors.ERR_CT_DOCUMENT_ROLE_REQUIRED)
                    .param(ErpCtErrors.ARG_ROLE_NAME, roleId);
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
