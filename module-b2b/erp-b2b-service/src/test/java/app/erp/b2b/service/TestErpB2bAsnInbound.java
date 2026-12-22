package app.erp.b2b.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.b2b.biz.IErpB2bAsnBiz;
import app.erp.b2b.biz.IErpB2bEdiDocBiz;
import app.erp.b2b.dao.entity.ErpB2bAsn;
import app.erp.b2b.dao.entity.ErpB2bAsnLine;
import app.erp.b2b.dao.entity.ErpB2bEdiDoc;
import app.erp.b2b.dao.entity.ErpB2bPartnerProfile;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.config.AppConfig;
import io.nop.api.core.exceptions.NopException;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.core.context.IServiceContext;
import io.nop.core.context.ServiceContextImpl;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static io.nop.api.core.beans.FilterBeans.eq;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * ASN 入站处理行为测试（Phase 5）。覆盖：
 * <ul>
 *   <li>webhook HMAC 签名校验（通过/失败）+ 幂等（eventId+formatCode）；</li>
 *   <li>parse→建 Asn/AsnLine（UBL DespatchAdvice XML 解析）；</li>
 *   <li>PO 未匹配保留 RECEIVED（本期无 PO seed，验证不阻断路径）；</li>
 *   <li>追溯链 sourceEdiDocId→EdiDoc→EdiLog 完整。</li>
 * </ul>
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-B2B-0012")
@Feature("B2B-ASN-002")
public class TestErpB2bAsnInbound extends JunitAutoTestCase {

    @RegisterExtension
    static B2bFrozenClockExtension frozenClock = new B2bFrozenClockExtension();

    private static final IServiceContext CTX = new ServiceContextImpl();

    private static final String UBL_DESPATCH_ADVICE_XML =
            "<DespatchAdvice xmlns=\"urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2\"" +
            " xmlns:cac=\"urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2\"" +
            " xmlns:cbc=\"urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2\">" +
            "  <cac:DespatchSupplierParty>" +
            "    <cbc:CustomerAssignedAccountID>SUP-001</cbc:CustomerAssignedAccountID>" +
            "  </cac:DespatchSupplierParty>" +
            "  <cac:OrderReference>" +
            "    <cbc:ID>PO-TEST-001</cbc:ID>" +
            "  </cac:OrderReference>" +
            "  <cac:Delivery>" +
            "    <cbc:ActualDeliveryDate>2026-07-10</cbc:ActualDeliveryDate>" +
            "  </cac:Delivery>" +
            "  <cac:DespatchLine>" +
            "    <cbc:ID>1</cbc:ID>" +
            "    <cbc:DeliveredQuantity>100</cbc:DeliveredQuantity>" +
            "    <cac:Item>" +
            "      <cac:SellersItemIdentification>" +
            "        <cbc:ID>SUP-PART-001</cbc:ID>" +
            "      </cac:SellersItemIdentification>" +
            "    </cac:Item>" +
            "  </cac:DespatchLine>" +
            "</DespatchAdvice>";

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IErpB2bAsnBiz asnBiz;

    @BeforeEach
    void setup() {
        AppConfig.getConfigProvider().assignConfigValue(ErpB2bConfigs.CONFIG_WEBHOOK_SIGNATURE_REQUIRED, true);
    }

    @Test
    public void testWebhookValidSignatureCreatesAsn() {
        String partnerId = seedPartner();
        seedPartnerProfile("PARTNER-ASN-1", partnerId, "webhook-secret-1");

        String payload = UBL_DESPATCH_ADVICE_XML;
        String sig = hmacSha256(payload, "webhook-secret-1");

        String asnId = ormTemplate.runInSession(session -> asnBiz.handleInboundWebhook("UBL_DESPATCH_ADVICE", "PARTNER-ASN-1",
                sig, "EVT-001", payload, CTX));

        assertNotNull(asnId, "应创建 ASN 并返回 ID");
        ErpB2bAsn asn = daoProvider.daoFor(ErpB2bAsn.class).getEntityById(asnId);
        assertEquals(ErpB2bConstants.ASN_STATUS_RECEIVED, asn.getStatus());
        assertEquals("PO-TEST-001", asn.getRelatedBillCode());
        assertEquals(ErpB2bConstants.RELATED_BILL_TYPE_PO_ORDER, asn.getRelatedBillType());
        assertNotNull(asn.getSourceEdiDocId(), "ASN 应有 sourceEdiDocId 追溯链");

        // AsnLine 创建
        List<ErpB2bAsnLine> lines = findAsnLines(asnId);
        assertEquals(1, lines.size(), "应有 1 行 AsnLine");
        assertEquals("SUP-PART-001", lines.get(0).getSupplierPartNo());

        // EdiDoc 追溯
        ErpB2bEdiDoc ediDoc = daoProvider.daoFor(ErpB2bEdiDoc.class)
                .getEntityById(asn.getSourceEdiDocId());
        assertNotNull(ediDoc);
        assertEquals(ErpB2bConstants.EDI_DOC_STATE_RECEIVED, ediDoc.getState());
    }

    @Test
    public void testWebhookInvalidSignatureRejected() {
        String partnerId = seedPartner();
        seedPartnerProfile("PARTNER-ASN-2", partnerId, "webhook-secret-2");

        assertThrows(NopException.class,
                () -> ormTemplate.runInSession(session -> asnBiz.handleInboundWebhook("UBL_DESPATCH_ADVICE", "PARTNER-ASN-2",
                        "badsignature", "EVT-002", UBL_DESPATCH_ADVICE_XML, CTX)),
                "错误签名应抛 ERR_B2B_WEBHOOK_SIGNATURE_INVALID");
    }

    @Test
    public void testWebhookIdempotentDuplicate() {
        String partnerId = seedPartner();
        seedPartnerProfile("PARTNER-ASN-3", partnerId, "webhook-secret-3");

        String payload = UBL_DESPATCH_ADVICE_XML;
        String sig = hmacSha256(payload, "webhook-secret-3");

        String asnId1 = ormTemplate.runInSession(session -> asnBiz.handleInboundWebhook("UBL_DESPATCH_ADVICE", "PARTNER-ASN-3",
                sig, "EVT-DUP-001", payload, CTX));
        assertNotNull(asnId1);

        // 重复 eventId → 抛异常
        assertThrows(NopException.class,
                () -> ormTemplate.runInSession(session -> asnBiz.handleInboundWebhook("UBL_DESPATCH_ADVICE", "PARTNER-ASN-3",
                        sig, "EVT-DUP-001", payload, CTX)),
                "重复 eventId 应抛 ERR_B2B_WEBHOOK_DUPLICATE_EVENT");
    }

    @Test
    public void testAsnNoPoMatchStaysReceived() {
        String partnerId = seedPartner();
        seedPartnerProfile("PARTNER-ASN-4", partnerId, "webhook-secret-4");

        String payload = UBL_DESPATCH_ADVICE_XML;
        String sig = hmacSha256(payload, "webhook-secret-4");

        String asnId = ormTemplate.runInSession(session -> asnBiz.handleInboundWebhook("UBL_DESPATCH_ADVICE", "PARTNER-ASN-4",
                sig, "EVT-003", payload, CTX));

        // 尝试匹配 PO（无 PO seed → 保留 RECEIVED）
        ErpB2bAsn result = ormTemplate.runInSession(session -> asnBiz.matchPurchaseOrder(asnId, CTX));
        assertEquals(ErpB2bConstants.ASN_STATUS_RECEIVED, result.getStatus(),
                "无 PO 时 ASN 应保留 RECEIVED（不阻断）");
    }

    @Test
    public void testSignatureNotRequired() {
        AppConfig.getConfigProvider().assignConfigValue(ErpB2bConfigs.CONFIG_WEBHOOK_SIGNATURE_REQUIRED, false);
        String partnerId = seedPartner();
        seedPartnerProfile("PARTNER-ASN-5", partnerId, "webhook-secret-5");

        String asnId = ormTemplate.runInSession(session -> asnBiz.handleInboundWebhook("UBL_DESPATCH_ADVICE", "PARTNER-ASN-5",
                null, "EVT-004", UBL_DESPATCH_ADVICE_XML, CTX));
        assertNotNull(asnId, "签名非必填时应正常创建 ASN");
    }

    /**
     * 确定性 ASN code（plan 2026-07-30-0841-2 R1.28 P1-MA2-088）：eventId 非空 → ASN-WEBHOOK-{eventId}，
     * 复用既有 (code,orgId) UK 作为重复 webhook 兜底。
     */
    @Test
    public void testWebhookDeterministicAsnCode() {
        AppConfig.getConfigProvider().assignConfigValue(ErpB2bConfigs.CONFIG_WEBHOOK_SIGNATURE_REQUIRED, false);
        String partnerId = seedPartner();
        seedPartnerProfile("PARTNER-ASN-DET", partnerId, "webhook-secret-det");

        String asnId = ormTemplate.runInSession(session -> asnBiz.handleInboundWebhook("UBL_DESPATCH_ADVICE", "PARTNER-ASN-DET",
                null, "EVT-DET-001", UBL_DESPATCH_ADVICE_XML, CTX));
        ErpB2bAsn asn = daoProvider.daoFor(ErpB2bAsn.class).getEntityById(asnId);
        assertEquals("ASN-WEBHOOK-EVT-DET-001", asn.getCode(),
                "eventId 非空时 ASN code 应确定性派生为 ASN-WEBHOOK-{eventId}");
    }

    /**
     * eventId==null 回退（plan P1-MA2-088 残留风险）：确定性 code 在 eventId==null 时退化为时间戳，
     * 避免多个 null-eventId webhook 塌缩为 ASN-WEBHOOK-null 互撞。两次 null-eventId webhook 应产生不同 code。
     */
    @Test
    public void testWebhookNullEventIdFallbackDistinct() {
        AppConfig.getConfigProvider().assignConfigValue(ErpB2bConfigs.CONFIG_WEBHOOK_SIGNATURE_REQUIRED, false);
        String partnerId = seedPartner();
        seedPartnerProfile("PARTNER-ASN-NULL-1", partnerId, "webhook-secret-n1");
        seedPartnerProfile("PARTNER-ASN-NULL-2", partnerId, "webhook-secret-n2");

        String asn1 = ormTemplate.runInSession(session -> asnBiz.handleInboundWebhook("UBL_DESPATCH_ADVICE", "PARTNER-ASN-NULL-1",
                null, null, UBL_DESPATCH_ADVICE_XML, CTX));
        String asn2 = ormTemplate.runInSession(session -> asnBiz.handleInboundWebhook("UBL_DESPATCH_ADVICE", "PARTNER-ASN-NULL-2",
                null, null, UBL_DESPATCH_ADVICE_XML, CTX));
        String code1 = daoProvider.daoFor(ErpB2bAsn.class).getEntityById(asn1).getCode();
        String code2 = daoProvider.daoFor(ErpB2bAsn.class).getEntityById(asn2).getCode();
        assertTrue(code1.startsWith("ASN-WEBHOOK-"), "null-eventId code 仍以 ASN-WEBHOOK- 前缀");
        assertTrue(!code1.equals(code2), "两次 null-eventId webhook 应产生不同 code（时间戳回退避免互撞）");
    }

    // ---------- helpers ----------

    private String seedPartner() {
        return ormTemplate.runInSession(session -> {
            app.erp.md.dao.entity.ErpMdPartner partner = new app.erp.md.dao.entity.ErpMdPartner();
            partner.setCode("P-" + System.nanoTime());
            partner.setName("测试供应商");
            partner.setPartnerType("VENDOR");
            partner.setStatus("ACTIVE");
            daoProvider.daoFor(app.erp.md.dao.entity.ErpMdPartner.class).saveEntity(partner);
            return partner.getId();
        });
    }

    private void seedPartnerProfile(String code, String partnerId, String webhookSecret) {
        ormTemplate.runInSession(session -> {
            ErpB2bPartnerProfile profile = new ErpB2bPartnerProfile();
            profile.setCode(code);
            profile.setPartnerId(partnerId);
            profile.setPartnerName("测试伙伴档案");
            profile.setStatus("PRODUCTION");
            profile.setProtocol("HTTPS");
            profile.setTransportEndpoint("https://mock.endpoint/webhook");
            profile.setAuthMethod("HMAC");
            profile.setWebhookSecret(webhookSecret);
            daoProvider.daoFor(ErpB2bPartnerProfile.class).saveEntity(profile);
            return null;
        });
    }

    @SuppressWarnings("unchecked")
    // ===================== P1-CK-b2b-001（plan 2026-09-12-0400-1 Phase 2） =====================

    @Test
    public void testWebhookResolvesMaterialIdToAsnLine() {
        // webhook 入站把映射结果解析为 materialId 写入 AsnLine（修复前写 remark、materialId 恒 null：
        // matchPurchaseOrder 行级匹配死代码 + createReceiveFromAsn 必抛守卫错）
        String partnerId = seedPartner();
        seedPartnerProfile("PARTNER-ASN-9", partnerId, "webhook-secret-9");
        // 物料 code = 供应商编码（resolveInbound 无映射行时回退 externalCode）
        String materialId = ormTemplate.runInSession(session -> {
            app.erp.md.dao.entity.ErpMdMaterial material = new app.erp.md.dao.entity.ErpMdMaterial();
            material.setCode("SUP-PART-001");
            material.setName("测试物料-SUP-PART-001");
            material.setMaterialType("FINISHED_PRODUCT");
            material.setUoMId("1");
            material.setStatus("ACTIVE");
            daoProvider.daoFor(app.erp.md.dao.entity.ErpMdMaterial.class).saveEntity(material);
            return material.getId();
        });

        String payload = UBL_DESPATCH_ADVICE_XML;
        String sig = hmacSha256(payload, "webhook-secret-9");
        String asnId = ormTemplate.runInSession(session -> asnBiz.handleInboundWebhook("UBL_DESPATCH_ADVICE",
                "PARTNER-ASN-9", sig, "EVT-009", payload, CTX));

        List<ErpB2bAsnLine> lines = findAsnLines(asnId);
        assertEquals(1, lines.size());
        assertEquals(materialId, lines.get(0).getMaterialId(),
                "webhook 路径 AsnLine.materialId 应解析写入（修复前恒 null）");
    }

    private List<ErpB2bAsnLine> findAsnLines(String asnId) {
        IEntityDao<ErpB2bAsnLine> dao = daoProvider.daoFor(ErpB2bAsnLine.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("asnId", asnId));
        return dao.findAllByQuery(q);
    }

    private static String hmacSha256(String payload, String secret) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] raw = mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(raw.length * 2);
            for (byte b : raw) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }
}
