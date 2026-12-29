package app.erp.ast.service.report;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.ast.dao.entity.ErpAstAsset;
import app.erp.ast.dao.entity.ErpAstAssetCategory;
import app.erp.ast.dao.entity.ErpAstDepreciationSchedule;
import app.erp.ast.dao.entity.ErpAstDisposal;
import app.erp.ast.service.ErpAstConstants;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.WebContentBean;
import io.nop.api.core.exceptions.NopException;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import app.erp.ast.service.report.ErpAstReportBizModel;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static io.nop.graphql.core.ast.GraphQLOperationType.query;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 资产域报表渲染端到端测试（plan 2026-07-06-1815-1 Phase 1 Proof）。
 *
 * <p>覆盖两张资产报表（资产折旧明细 / 资产处置明细）的 {@code renderHtml}/{@code download(xlsx|pdf)} 渲染管线、
 * 数据集口径断言、空数据集不报错、以及路径注入防护（非法 reportName 抛 {@code ERR_REPORT_NAME_INVALID}）。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-AST-0044")
@Feature("AST-CARD-005")
public class TestErpAstReportRendering extends JunitAutoTestCase {

    private static final io.nop.core.context.IServiceContext CTX = new io.nop.core.context.ServiceContextImpl();

    static final String ORG_ID = "1";
    static final String CURRENCY_ID = "1";

    @Inject
    IGraphQLEngine graphQLEngine;
    // R3 处置：download 返回 WebContentBean（二进制产物契约），不经 GraphQL 序列化通道表达，保留直调；断言语义不变
    @Inject
    app.erp.ast.service.report.ErpAstReportBizModel reportBiz;
    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;

    // ===================== Phase 1: 资产折旧明细报表 =====================

    @Test
    public void testAssetDepreciationDetailRenderHtml() {
        seedDepreciationBaseline();
        String html = rpcHtml("ErpAstReport__renderHtml", "asset-depreciation-detail", null);
        assertNotNull(html, "renderHtml 非空");
        assertFalse(html.trim().isEmpty(), "renderHtml 文本非空");
        assertTrue(html.contains("AST-DEP-1"), "renderHtml 含资产编码");
    }

    @Test
    public void testAssetDepreciationDetailDownloadXlsxAndPdf() {
        seedDepreciationBaseline();
        for (String renderType : new String[]{"xlsx", "pdf"}) {
            WebContentBean bean = reportBiz.download("asset-depreciation-detail", renderType, null, CTX);
            assertNotNull(bean, "download 非空: " + renderType);
            Object content = bean.getContent();
            assertNotNull(content, "download 内容非空: " + renderType);
            assertTrue(content instanceof java.io.File, "download 返回 File: " + renderType);
            java.io.File f = (java.io.File) content;
            assertTrue(f.exists() && f.length() > 0, "download 文件有效: " + renderType);
            f.delete();
        }
    }

    @Test
    public void testAssetDepreciationDetailDataset() {
        seedDepreciationBaseline();
        List<Map<String, Object>> ds = rpcList("ErpAstReport__assetDepreciationDetailData", Map.of());
        assertFalse(ds.isEmpty(), "折旧明细数据集非空");
        Map<String, Object> row = ds.get(0);
        // originalValue=12000, accumulatedDepreciation=2000, netBookValue=10000, periodDepreciation=1000
        assertEquals(0, bd("12000").compareTo(toBd(row.get("originalValue"))), "originalValue=12000");
        assertEquals(0, bd("2000").compareTo(toBd(row.get("accumulatedDepreciation"))), "accumulatedDepreciation=2000");
        assertEquals(0, bd("10000").compareTo(toBd(row.get("netBookValue"))), "netBookValue=10000");
        assertEquals(0, bd("1000").compareTo(toBd(row.get("periodDepreciation"))), "periodDepreciation=1000");
    }

    @Test
    public void testAssetDepreciationDetailEmptyDatasetNoError() {
        // 无数据：不报错，返回空列表
        List<Map<String, Object>> ds = rpcList("ErpAstReport__assetDepreciationDetailData", Map.of());
        assertNotNull(ds, "空数据集不报错");
        assertTrue(ds.isEmpty(), "无资产记录 → 空列表");
    }

    // ===================== Phase 1: 资产处置明细报表 =====================

    @Test
    public void testAssetDisposalDetailRenderHtml() {
        seedDisposalBaseline();
        String html = rpcHtml("ErpAstReport__renderHtml", "asset-disposal-detail", null);
        assertNotNull(html, "renderHtml 非空");
        assertFalse(html.trim().isEmpty(), "renderHtml 文本非空");
        assertTrue(html.contains("DISP-RPT-1"), "renderHtml 含处置单编码");
    }

    @Test
    public void testAssetDisposalDetailDownloadXlsxAndPdf() {
        seedDisposalBaseline();
        for (String renderType : new String[]{"xlsx", "pdf"}) {
            WebContentBean bean = reportBiz.download("asset-disposal-detail", renderType, null, CTX);
            assertNotNull(bean, "download 非空: " + renderType);
            Object content = bean.getContent();
            assertTrue(content instanceof java.io.File, "download 返回 File: " + renderType);
            java.io.File f = (java.io.File) content;
            assertTrue(f.exists() && f.length() > 0, "download 文件有效: " + renderType);
            f.delete();
        }
    }

    @Test
    public void testAssetDisposalDetailDataset() {
        seedDisposalBaseline();
        List<Map<String, Object>> ds = rpcList("ErpAstReport__assetDisposalDetailData", Map.of());
        assertFalse(ds.isEmpty(), "处置明细数据集非空");
        Map<String, Object> row = ds.get(0);
        // disposalAmount=8000, gainLoss=-2000（清理损失）
        assertEquals(0, bd("8000").compareTo(toBd(row.get("disposalAmount"))), "disposalAmount=8000");
        assertEquals(0, bd("-2000").compareTo(toBd(row.get("gainLoss"))), "gainLoss=-2000");
        assertEquals(ErpAstConstants.DISPOSAL_TYPE_SOLD, row.get("disposalType"), "disposalType=SOLD");
    }

    @Test
    public void testAssetDisposalDetailEmptyDatasetNoError() {
        List<Map<String, Object>> ds = rpcList("ErpAstReport__assetDisposalDetailData", Map.of());
        assertNotNull(ds, "空数据集不报错");
        assertTrue(ds.isEmpty(), "无处置记录 → 空列表");
    }

    // ===================== 路径注入防护 =====================

    @Test
    public void testPathInjectionRejected() {
        ApiResponse<?> resp = executeRpc("ErpAstReport__renderHtml", renderArgs("../etc/passwd", null));
        assertNotEquals(0, resp.getStatus(), "非法 reportName（含 ../）抛 NopException");
        resp = executeRpc("ErpAstReport__renderHtml", renderArgs(null, null));
        assertNotEquals(0, resp.getStatus(), "空 reportName 抛 NopException");
        seedDepreciationBaseline();
        assertThrows(NopException.class,
                () -> reportBiz.download("asset-depreciation-detail", "exe", null, CTX),
                "非法 renderType 抛 NopException");
    }

    // ===================== 数据准备 =====================

    // ---------- 引擎通道（合规：BizModel 方法经 IGraphQLEngine 调用；断言业务语义不变） ----------

    private ApiResponse<?> executeRpc(String action, Map<String, Object> data) {
        return graphQLEngine.executeRpc(graphQLEngine.newRpcContext(query, action, ApiRequest.build(data)));
    }

    private Map<String, Object> renderArgs(String reportName, Map<String, Object> data) {
        Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("reportName", reportName);
        if (data != null) m.put("data", data);
        return m;
    }

    private String rpcHtml(String action, String reportName, Map<String, Object> data) {
        return (String) executeRpc(action, renderArgs(reportName, data)).getData();
    }


    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> rpcList(String action, Map<String, Object> args) {
        return (List<Map<String, Object>>) executeRpc(action, args).getData();
    }
    private void seedDepreciationBaseline() {
        ormTemplate.runInSession(() -> {
            String categoryId = seedCategory("CAT-RPT-DEP", "折旧报表类别");
            String assetId = "2001";
            seedAsset(assetId, "AST-DEP-1", "折旧报表资产", categoryId,
                    bd("12000"), bd("2000"), bd("10000"),
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            // 本期已执行折旧计划：actualAmount=1000
            seedSchedule("9001", assetId, "2026-07", bd("1000"), LocalDate.of(2026, 7, 31));
        });
    }

    private void seedDisposalBaseline() {
        ormTemplate.runInSession(() -> {
            String categoryId = seedCategory("CAT-RPT-DISP", "处置报表类别");
            String assetId = "2002";
            seedAsset(assetId, "AST-DISP-1", "处置报表资产", categoryId,
                    bd("12000"), bd("2000"), bd("10000"),
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            // 处置单：disposalAmount=8000, gainLoss=8000-(12000-2000)=-2000
            IEntityDao<ErpAstDisposal> dao = daoProvider.daoFor(ErpAstDisposal.class);
            ErpAstDisposal d = new ErpAstDisposal();
            d.orm_propValueByName("id", "2011");
            d.setCode("DISP-RPT-1");
            d.setOrgId(ORG_ID);
            d.setAssetId(assetId);
            d.orm_propValueByName("disposalType", ErpAstConstants.DISPOSAL_TYPE_SOLD);
            d.setDisposalAmount(bd("8000"));
            d.setCurrencyId(CURRENCY_ID);
            d.setBusinessDate(LocalDate.of(2026, 7, 20));
            d.setGainLoss(bd("-2000"));
            d.orm_propValueByName("reason", "出售清理");
            d.orm_propValueByName("docStatus", "APPROVED");
            d.orm_propValueByName("approveStatus", ErpAstConstants.APPROVE_STATUS_APPROVED);
            dao.saveEntity(d);
        });
    }

    private String seedCategory(String code, String name) {
        IEntityDao<ErpAstAssetCategory> dao = daoProvider.daoFor(ErpAstAssetCategory.class);
        ErpAstAssetCategory c = new ErpAstAssetCategory();
        String id = String.valueOf(3000L + (long) Math.abs(code.hashCode() % 1000));
        c.orm_propValueByName("id", id);
        c.setCode(code);
        c.setName(name);
        dao.saveEntity(c);
        return id;
    }

    private void seedAsset(String id, String code, String name, String categoryId,
                           BigDecimal originalValue, BigDecimal accumulatedDep,
                           BigDecimal netBookValue, String status) {
        IEntityDao<ErpAstAsset> dao = daoProvider.daoFor(ErpAstAsset.class);
        ErpAstAsset a = new ErpAstAsset();
        a.orm_propValueByName("id", id);
        a.setCode(code);
        a.setName(name);
        a.setOrgId(ORG_ID);
        a.setCategoryId(categoryId);
        a.setAcquisitionDate(LocalDate.of(2026, 1, 1));
        a.setCurrencyId(CURRENCY_ID);
        a.setOriginalValue(originalValue);
        a.setAccumulatedDepreciation(accumulatedDep);
        a.setNetBookValue(netBookValue);
        a.orm_propValueByName("depreciationMethod", ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE);
        a.orm_propValueByName("usefulLifeMonths", 12);
        a.setStatus(status);
        dao.saveEntity(a);
    }

    private void seedSchedule(String id, String assetId, String period, BigDecimal actualAmount, LocalDate businessDate) {
        IEntityDao<ErpAstDepreciationSchedule> dao = daoProvider.daoFor(ErpAstDepreciationSchedule.class);
        ErpAstDepreciationSchedule s = new ErpAstDepreciationSchedule();
        s.orm_propValueByName("id", id);
        s.setAssetId(assetId);
        s.setOrgId(ORG_ID);
        s.orm_propValueByName("period", period);
        s.setPlannedAmount(actualAmount);
        s.setActualAmount(actualAmount);
        s.setBusinessDate(businessDate);
        s.setCurrencyId(CURRENCY_ID);
        s.orm_propValueByName("status", ErpAstConstants.SCHEDULE_STATUS_EXECUTED);
        dao.saveEntity(s);
    }

    // ===================== helpers =====================

    private static BigDecimal bd(String v) {
        return new BigDecimal(v);
    }

    private static BigDecimal toBd(Object v) {
        if (v == null) return BigDecimal.ZERO;
        if (v instanceof BigDecimal) return (BigDecimal) v;
        if (v instanceof Number) return new BigDecimal(v.toString());
        return new BigDecimal(String.valueOf(v));
    }
}
