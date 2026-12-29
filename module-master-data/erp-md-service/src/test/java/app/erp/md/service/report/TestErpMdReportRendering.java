package app.erp.md.service.report;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.common.service.MaskHelper;
import app.erp.md.dao.entity.ErpMdMaterial;
import app.erp.md.dao.entity.ErpMdMaterialSku;
import app.erp.md.dao.entity.ErpMdPartner;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.auth.IUserContext;
import io.nop.api.core.beans.WebContentBean;
import io.nop.api.core.exceptions.NopException;
import io.nop.auth.core.login.UserContextImpl;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import app.erp.md.service.report.ErpMdReportBizModel;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static io.nop.graphql.core.ast.GraphQLOperationType.query;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 主数据域报表渲染端到端测试（plan 2026-07-06-1815-1 Phase 3 Proof）。
 *
 * <p>覆盖两张主数据报表（物料价格清单 / 往来单位清单）的 {@code renderHtml}/{@code download(xlsx|pdf)}
 * 渲染管线、数据集口径断言、空数据集不报错、以及路径注入防护（非法 reportName 抛 {@code ERR_REPORT_NAME_INVALID}）。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-MD-0037")
@Feature("MD-MATERIAL-005")
public class TestErpMdReportRendering extends JunitAutoTestCase {

    private static final io.nop.core.context.IServiceContext CTX = new io.nop.core.context.ServiceContextImpl();

    @Inject
    IGraphQLEngine graphQLEngine;
    // R3 处置：download 返回 WebContentBean（二进制产物契约），不经 GraphQL 序列化通道表达，保留直调；断言语义不变
    @Inject
    app.erp.md.service.report.ErpMdReportBizModel reportBiz;
    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;

    private IUserContext prevCtx;

    @org.junit.jupiter.api.BeforeEach
    void saveContext() {
        prevCtx = IUserContext.get();
    }

    @org.junit.jupiter.api.AfterEach
    void restoreContext() {
        IUserContext.set(prevCtx);
    }

    // ===================== Phase 3: 物料价格清单报表 =====================

    @Test
    public void testMaterialPriceListRenderHtml() {
        seedMaterialBaseline();
        String html = rpcHtml("ErpMdReport__renderHtml", "material-price-list", null);
        assertNotNull(html, "renderHtml 非空");
        assertFalse(html.trim().isEmpty(), "renderHtml 文本非空");
        assertTrue(html.contains("MAT-MD-RPT"), "renderHtml 含物料编码");
    }

    @Test
    public void testMaterialPriceListDownloadXlsxAndPdf() {
        seedMaterialBaseline();
        for (String renderType : new String[]{"xlsx", "pdf"}) {
            WebContentBean bean = reportBiz.download("material-price-list", renderType, null, CTX);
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
    public void testMaterialPriceListDataset() {
        seedMaterialBaseline();
        // 读取面脱敏（plan 2026-08-25-1956-1）：明文断言改在授权角色（采购员，PRICE_ROLES 同源）上下文运行（兼作正向 Proof）
        loginAs(MaskHelper.ROLE_PURCHASER);
        List<Map<String, Object>> ds = rpcList("ErpMdReport__materialPriceListData", Map.of());
        assertFalse(ds.isEmpty(), "物料价格清单数据集非空");
        Map<String, Object> row = ds.get(0);
        // 默认 SKU 四档价格：100/200/180/220
        assertEquals(0, bd("100").compareTo(toBd(row.get("purchasePrice"))), "purchasePrice=100");
        assertEquals(0, bd("200").compareTo(toBd(row.get("salePrice"))), "salePrice=200");
        assertEquals(0, bd("180").compareTo(toBd(row.get("wholesalePrice"))), "wholesalePrice=180");
        assertEquals(0, bd("220").compareTo(toBd(row.get("retailPrice"))), "retailPrice=220");
        // 无用户上下文 fail-closed：四价格列 null（数值零泄漏）
        IUserContext.set(null);
        List<Map<String, Object>> masked = rpcList("ErpMdReport__materialPriceListData", Map.of());
        assertFalse(masked.isEmpty(), "fail-closed 数据集仍非空（行结构保持）");
        Map<String, Object> maskedRow = masked.get(0);
        assertNull(maskedRow.get("purchasePrice"), "无上下文 purchasePrice=null");
        assertNull(maskedRow.get("salePrice"), "无上下文 salePrice=null");
        assertNull(maskedRow.get("wholesalePrice"), "无上下文 wholesalePrice=null");
        assertNull(maskedRow.get("retailPrice"), "无上下文 retailPrice=null");
    }

    @Test
    public void testMaterialPriceListEmptyDatasetNoError() {
        List<Map<String, Object>> ds = rpcList("ErpMdReport__materialPriceListData", Map.of());
        assertNotNull(ds, "空数据集不报错");
        assertTrue(ds.isEmpty(), "无物料记录 → 空列表");
    }

    // ===================== Phase 3: 往来单位清单报表 =====================

    @Test
    public void testPartnerListRenderHtml() {
        seedPartnerBaseline();
        String html = rpcHtml("ErpMdReport__renderHtml", "partner-list", null);
        assertNotNull(html, "renderHtml 非空");
        assertFalse(html.trim().isEmpty(), "renderHtml 文本非空");
        assertTrue(html.contains("P-MD-RPT"), "renderHtml 含往来单位编码");
    }

    @Test
    public void testPartnerListDownloadXlsxAndPdf() {
        seedPartnerBaseline();
        for (String renderType : new String[]{"xlsx", "pdf"}) {
            WebContentBean bean = reportBiz.download("partner-list", renderType, null, CTX);
            assertNotNull(bean, "download 非空: " + renderType);
            Object content = bean.getContent();
            assertTrue(content instanceof java.io.File, "download 返回 File: " + renderType);
            java.io.File f = (java.io.File) content;
            assertTrue(f.exists() && f.length() > 0, "download 文件有效: " + renderType);
            f.delete();
        }
    }

    @Test
    public void testPartnerListDataset() {
        seedPartnerBaseline();
        List<Map<String, Object>> ds = rpcList("ErpMdReport__partnerListData", Map.of());
        assertFalse(ds.isEmpty(), "往来单位清单数据集非空");
        boolean hasCustomer = false;
        for (Map<String, Object> row : ds) {
            if ("CUSTOMER".equals(row.get("partnerType"))) {
                hasCustomer = true;
                break;
            }
        }
        assertTrue(hasCustomer, "数据集含 CUSTOMER 类型");
    }

    @Test
    public void testPartnerListEmptyDatasetNoError() {
        List<Map<String, Object>> ds = rpcList("ErpMdReport__partnerListData", Map.of());
        assertNotNull(ds, "空数据集不报错");
        assertTrue(ds.isEmpty(), "无往来单位记录 → 空列表");
    }

    // ===================== 路径注入防护 =====================

    @Test
    public void testPathInjectionRejected() {
        ApiResponse<?> resp = executeRpc("ErpMdReport__renderHtml", renderArgs("../etc/passwd", null));
        assertNotEquals(0, resp.getStatus(), "非法 reportName（含 ../）抛 NopException");
        resp = executeRpc("ErpMdReport__renderHtml", renderArgs(null, null));
        assertNotEquals(0, resp.getStatus(), "空 reportName 抛 NopException");
        seedMaterialBaseline();
        assertThrows(NopException.class,
                () -> reportBiz.download("material-price-list", "exe", null, CTX),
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
    private void seedMaterialBaseline() {
        ormTemplate.runInSession(() -> {
            Long matId = 8001L;
            seedMaterial(matId, "MAT-MD-RPT", "ACTIVE");
            seedDefaultSku(8101L, matId, bd("100"), bd("200"), bd("180"), bd("220"));
        });
    }

    private void seedPartnerBaseline() {
        ormTemplate.runInSession(() -> {
            seedPartner(8201L, "P-MD-RPT", "客户报表", "CUSTOMER", "ACTIVE");
            seedPartner(8202L, "V-MD-RPT", "供应商报表", "SUPPLIER", "ACTIVE");
        });
    }

    private void seedMaterial(Long id, String code, String status) {
        IEntityDao<ErpMdMaterial> dao = daoProvider.daoFor(ErpMdMaterial.class);
        ErpMdMaterial m = new ErpMdMaterial();
        m.orm_propValueByName("id", String.valueOf(id));
        m.setCode(code);
        m.setName("物料-" + code);
        m.orm_propValueByName("materialType", "GOODS");
        m.setUoMId("1");
        m.setStatus(status);
        m.orm_propValueByName("costMethod", "MOVING_AVERAGE");
        dao.saveEntity(m);
    }

    private void seedDefaultSku(Long id, Long materialId, BigDecimal purchase, BigDecimal sale,
                                BigDecimal wholesale, BigDecimal retail) {
        IEntityDao<ErpMdMaterialSku> dao = daoProvider.daoFor(ErpMdMaterialSku.class);
        ErpMdMaterialSku s = new ErpMdMaterialSku();
        s.orm_propValueByName("id", String.valueOf(id));
        s.setMaterialId(String.valueOf(materialId));
        s.setSkuCode("SKU-" + id);
        s.setUoMId("1");
        s.setPurchasePrice(purchase);
        s.setSalePrice(sale);
        s.setWholesalePrice(wholesale);
        s.setRetailPrice(retail);
        s.setIsDefault(Boolean.TRUE);
        dao.saveEntity(s);
    }

    private void seedPartner(Long id, String code, String name, String partnerType, String status) {
        IEntityDao<ErpMdPartner> dao = daoProvider.daoFor(ErpMdPartner.class);
        ErpMdPartner p = new ErpMdPartner();
        p.orm_propValueByName("id", String.valueOf(id));
        p.setCode(code);
        p.setName(name);
        p.orm_propValueByName("partnerType", partnerType);
        p.setStatus(status);
        p.setReceivableBalance(BigDecimal.ZERO);
        p.setPayableBalance(BigDecimal.ZERO);
        dao.saveEntity(p);
    }

    // ===================== helpers =====================

    private void loginAs(String... roles) {
        UserContextImpl ctx = new UserContextImpl();
        ctx.setUserId("md-rpt-render-test");
        ctx.setUserName("md-rpt-render-test");
        ctx.setRoles(Set.of(roles));
        IUserContext.set(ctx);
    }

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
