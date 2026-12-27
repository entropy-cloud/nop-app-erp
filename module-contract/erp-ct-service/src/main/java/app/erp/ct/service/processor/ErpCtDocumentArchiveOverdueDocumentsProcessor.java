package app.erp.ct.service.processor;

import app.erp.contract.dao.entity.ErpCtDocument;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.time.CoreMetrics;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.LocalDate;
import java.util.List;

import static io.nop.api.core.beans.FilterBeans.dateBetween;
import static io.nop.api.core.beans.FilterBeans.eq;

/**
 * ErpCtDocument archiveOverdueDocuments per-mutation Processor（R6.7，
 * {@code processor-extension-pattern.md} 每 mutation 一 Processor）。自包含保留策略批量归档编排
 * （retentionDate 到达且未归档文档逐条复用 {@link ErpCtDocumentArchiveProcessor} 三守卫，单条失败隔离）。
 * 下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpCtDocumentArchiveOverdueDocumentsProcessor {

    static final Logger LOG = LoggerFactory.getLogger(ErpCtDocumentArchiveOverdueDocumentsProcessor.class);

    @Inject
    IDaoProvider daoProvider;

    @Inject
    ErpCtDocumentArchiveProcessor archiveProcessor;

    public int archiveOverdueDocuments(IServiceContext context) {
        QueryBean query = new QueryBean();
        query.addFilter(eq("isArchived", false));
        // retentionDate <= today 语义：dateBetween(epoch, today)（XMeta 默认过滤集不含 le，
        // 对齐 expireOverdueContracts 注记）
        query.addFilter(dateBetween("retentionDate", LocalDate.of(1970, 1, 1), CoreMetrics.today()));
        List<ErpCtDocument> due = dao().findAllByQuery(query);
        int count = 0;
        for (ErpCtDocument doc : due) {
            try {
                archiveProcessor.archive(doc.getId(), context);
                count++;
            } catch (Exception ex) {
                LOG.warn("erp-ct-doc-retention: single-document archive failed (isolated, continuing): documentId={}, reason={}",
                        doc.getId(), ex.getMessage());
            }
        }
        return count;
    }

    protected IEntityDao<ErpCtDocument> dao() {
        return daoProvider.daoFor(ErpCtDocument.class);
    }
}
