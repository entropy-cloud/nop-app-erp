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
 * ErpCtDocument purgeOverdueDocuments per-mutation Processor（R6.7，
 * {@code processor-extension-pattern.md} 每 mutation 一 Processor）。自包含保留策略批量销毁编排
 * （purgeDate 到达且已归档文档逐条复用 {@link ErpCtDocumentPurgeProcessor} 五守卫，单条失败隔离）。
 * 下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpCtDocumentPurgeOverdueDocumentsProcessor {

    static final Logger LOG = LoggerFactory.getLogger(ErpCtDocumentPurgeOverdueDocumentsProcessor.class);

    @Inject
    IDaoProvider daoProvider;

    @Inject
    ErpCtDocumentPurgeProcessor purgeProcessor;

    public int purgeOverdueDocuments(IServiceContext context) {
        QueryBean query = new QueryBean();
        query.addFilter(eq("isArchived", true));
        query.addFilter(dateBetween("purgeDate", LocalDate.of(1970, 1, 1), CoreMetrics.today()));
        List<ErpCtDocument> due = dao().findAllByQuery(query);
        int count = 0;
        for (ErpCtDocument doc : due) {
            try {
                purgeProcessor.purge(doc.getId(), context);
                count++;
            } catch (Exception ex) {
                LOG.warn("erp-ct-doc-retention: single-document purge failed (isolated, continuing): documentId={}, reason={}",
                        doc.getId(), ex.getMessage());
            }
        }
        return count;
    }

    protected IEntityDao<ErpCtDocument> dao() {
        return daoProvider.daoFor(ErpCtDocument.class);
    }
}
