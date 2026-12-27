package app.erp.ct.service.processor;

import app.erp.contract.dao.entity.ErpCtDocument;
import app.erp.ct.dao.ErpCtDaoConstants;
import app.erp.ct.service.ErpCtErrors;
import io.nop.api.core.exceptions.NopException;
import io.nop.core.context.IServiceContext;
import io.nop.core.lang.json.JsonTool;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * ErpCtDocument submitOcrText per-mutation Processor（R6.7，{@code processor-extension-pattern.md}
 * 每 mutation 一 Processor）。自包含人工补录 OCR 编排（补录等同 COMPLETED 语义 + PROCESSING 并发拒绝 +
 * fullTextSearch 重建）。fullTextSearch 构建逻辑与 BizModel 保留副本（startOcr 仍使用）一致。
 * 下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpCtDocumentSubmitOcrTextProcessor {

    static final int FULL_TEXT_MAX_LENGTH = 4000;

    @Inject
    IDaoProvider daoProvider;

    public ErpCtDocument submitOcrText(String documentId, String ocrText, IServiceContext context) {
        ErpCtDocument doc = requireDocument(documentId, context);
        checkOcrNotProcessing(doc);
        doc.setOcrText(ocrText);
        doc.setOcrStatus(ErpCtDaoConstants.OCR_STATUS_COMPLETED);
        rebuildFullTextSearch(doc);
        dao().updateEntity(doc);
        return doc;
    }

    // ---------- helpers ----------

    private void checkOcrNotProcessing(ErpCtDocument doc) {
        if (ErpCtDaoConstants.OCR_STATUS_PROCESSING.equals(doc.getOcrStatus())) {
            throw new NopException(ErpCtErrors.ERR_CT_DOCUMENT_OCR_ILLEGAL_TRANSITION)
                    .param(ErpCtErrors.ARG_DOCUMENT_CODE, doc.getCode())
                    .param(ErpCtErrors.ARG_CURRENT_STATUS, doc.getOcrStatus());
        }
    }

    /**
     * {@code fullTextSearch = docName + ocrText + code + metadataTags 关键值} 拼接
     * （空白分段跳过；metadataTags 解析 JSON 取 value 集合，解析失败按原文拼接；上限 4000 对齐列宽）。
     */
    private void rebuildFullTextSearch(ErpCtDocument doc) {
        StringBuilder sb = new StringBuilder();
        appendPart(sb, doc.getDocName());
        appendPart(sb, doc.getOcrText());
        appendPart(sb, doc.getCode());
        appendPart(sb, metadataTagValues(doc.getMetadataTags()));
        String fullText = sb.length() == 0 ? null : sb.toString();
        if (fullText != null && fullText.length() > FULL_TEXT_MAX_LENGTH) {
            fullText = fullText.substring(0, FULL_TEXT_MAX_LENGTH);
        }
        doc.setFullTextSearch(fullText);
    }

    private void appendPart(StringBuilder sb, String part) {
        if (part == null || part.trim().isEmpty()) {
            return;
        }
        if (sb.length() > 0) {
            sb.append(' ');
        }
        sb.append(part.trim());
    }

    @SuppressWarnings("unchecked")
    private String metadataTagValues(String metadataTags) {
        if (metadataTags == null || metadataTags.trim().isEmpty()) {
            return null;
        }
        try {
            Object parsed = JsonTool.parseNonStrict(metadataTags);
            if (parsed instanceof Map) {
                // 关键值拼接（含键名——标签键与值均可命中检索）
                List<String> pairs = new ArrayList<>();
                for (Map.Entry<String, Object> e : ((Map<String, Object>) parsed).entrySet()) {
                    if (e.getValue() != null && !String.valueOf(e.getValue()).trim().isEmpty()) {
                        pairs.add(e.getKey() + "=" + e.getValue());
                    }
                }
                return String.join(" ", pairs);
            }
        } catch (Exception ignored) {
            // 非 JSON 原文拼接
        }
        return metadataTags.trim();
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
