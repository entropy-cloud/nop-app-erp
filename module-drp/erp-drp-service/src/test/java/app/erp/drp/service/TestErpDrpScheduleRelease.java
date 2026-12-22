package app.erp.drp.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.drp.dao.entity.ErpDrpLine;
import app.erp.drp.dao.entity.ErpDrpParameter;
import app.erp.drp.dao.entity.ErpDrpPlan;
import app.erp.inv.dao.entity.ErpInvStockBalance;
import app.erp.inv.dao.entity.ErpInvTransferOrder;
import app.erp.inv.dao.entity.ErpInvTransferOrderLine;
import app.erp.md.dao.entity.ErpMdCurrency;
import app.erp.md.dao.entity.ErpMdMaterial;
import app.erp.md.dao.entity.ErpMdPartner;
import app.erp.md.dao.entity.ErpMdWarehouse;
import app.erp.pur.dao.entity.ErpPurOrder;
import app.erp.pur.dao.entity.ErpPurOrderLine;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.graphql.core.IGraphQLExecutionContext;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.graphql.core.ast.GraphQLOperationType.mutation;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-DRP-0018")
@Feature("DRP-PLAN-003")
public class TestErpDrpScheduleRelease extends JunitAutoTestCase {

    @RegisterExtension
    static DrpFrozenClockExtension frozenClock = new DrpFrozenClockExtension();

    static final String ORG_ID = "6401";
    static final String UOM_ID = "6501";
    static final String CURRENCY_ID = "6701";
    static final String SUPPLIER_ID = "6801";
    static final String WH_TARGET = "6101";
    static final String WH_SOURCE = "6102";

    static final String M_TRANSFER = "6201";
    static final String M_PURCHASE = "6202";

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testApprovePlanTransitionsLinesToApproved() {
        seedMaterial(M_TRANSFER);
        seedMaterial(M_PURCHASE);
        seedWarehouse();
        seedParameter(M_TRANSFER, bd("100"), bd("1"), WH_SOURCE, null);
        seedBalance(M_TRANSFER, bd("30"));
        seedParameter(M_PURCHASE, bd("50"), bd("1"), null, SUPPLIER_ID);
        seedBalance(M_PURCHASE, bd("10"));

        String planId = seedPlan("DRP-APPR");
        runDrpOk(planId);

        approvePlanOk(planId);
        assertEquals(ErpDrpConstants.DRP_PLAN_STATUS_APPROVED,
                daoProvider.daoFor(ErpDrpPlan.class).getEntityById(planId).getStatus());

        List<ErpDrpLine> lines = linesOf(planId);
        assertEquals(2, lines.size());
        for (ErpDrpLine line : lines) {
            assertEquals(ErpDrpConstants.DRP_LINE_STATUS_APPROVED, line.getStatus());
            assertNotNull(line.getApprovedQty());
            assertTrue(line.getApprovedQty().signum() > 0);
            assertEquals(0, line.getApprovedQty().compareTo(line.getSuggestedQty()));
        }
    }

    @Test
    public void testReleaseTransferLineGeneratesTransferOrder() {
        seedMaterial(M_TRANSFER);
        seedWarehouse();
        seedParameter(M_TRANSFER, bd("100"), bd("1"), WH_SOURCE, null);
        seedBalance(M_TRANSFER, bd("30"));

        String planId = seedPlan("DRP-REL-TO");
        runDrpOk(planId);
        approvePlanOk(planId);

        ErpDrpLine line = findLine(linesOf(planId), M_TRANSFER);
        assertNotNull(line);
        String toCode = releaseLineOk(line.getId());

        ErpInvTransferOrder to = findTransferOrder(toCode);
        assertNotNull(to);
        assertEquals(WH_SOURCE, to.getFromWarehouseId());
        assertEquals(WH_TARGET, to.getToWarehouseId());

        ErpDrpLine after = daoProvider.daoFor(ErpDrpLine.class).getEntityById(line.getId());
        assertEquals(ErpDrpConstants.DRP_LINE_STATUS_ORDERED, after.getStatus());
        assertEquals(ErpDrpConstants.ORDER_BILL_TYPE_TRANSFER_ORDER, after.getOrderBillType());
        assertEquals(toCode, after.getOrderBillCode());
    }

    @Test
    public void testReleasePurchaseLineGeneratesPurchaseOrder() {
        seedMaterial(M_PURCHASE);
        seedWarehouse();
        seedParameter(M_PURCHASE, bd("50"), bd("1"), null, SUPPLIER_ID);
        seedBalance(M_PURCHASE, bd("10"));

        String planId = seedPlan("DRP-REL-PO");
        runDrpOk(planId);
        approvePlanOk(planId);

        ErpDrpLine line = findLine(linesOf(planId), M_PURCHASE);
        assertNotNull(line);
        String poCode = releaseLineOk(line.getId());

        ErpPurOrder po = findPurchaseOrder(poCode);
        assertNotNull(po);
        assertEquals(SUPPLIER_ID, po.getSupplierId());

        ErpDrpLine after = daoProvider.daoFor(ErpDrpLine.class).getEntityById(line.getId());
        assertEquals(ErpDrpConstants.DRP_LINE_STATUS_ORDERED, after.getStatus());
        assertEquals(ErpDrpConstants.ORDER_BILL_TYPE_PURCHASE_ORDER, after.getOrderBillType());
    }

    @Test
    public void testReleaseApprovedAdvancesPlanToExecuted() {
        seedMaterial(M_TRANSFER);
        seedMaterial(M_PURCHASE);
        seedWarehouse();
        seedParameter(M_TRANSFER, bd("100"), bd("1"), WH_SOURCE, null);
        seedBalance(M_TRANSFER, bd("30"));
        seedParameter(M_PURCHASE, bd("50"), bd("1"), null, SUPPLIER_ID);
        seedBalance(M_PURCHASE, bd("10"));

        String planId = seedPlan("DRP-EXEC");
        runDrpOk(planId);
        approvePlanOk(planId);

        for (ErpDrpLine line : linesOf(planId)) {
            releaseLineOk(line.getId());
        }

        releaseApprovedOk(planId);
        assertEquals(ErpDrpConstants.DRP_PLAN_STATUS_EXECUTED,
                daoProvider.daoFor(ErpDrpPlan.class).getEntityById(planId).getStatus());
    }

    @Test
    public void testZeroValueLineReleaseGeneratesZeroQuantityOrder() {
        seedMaterial(M_TRANSFER);
        seedMaterial(M_PURCHASE);
        seedWarehouse();
        seedActiveSupplier(SUPPLIER_ID);
        // safetyStock=0、库存 100 → netReq = max(0, 0+0-100) = 0 → 0 值行（L1 异常"不生成行"偏差；P2-RC-069）
        seedParameter(M_TRANSFER, bd("0"), bd("1"), WH_SOURCE, null);
        seedBalance(M_TRANSFER, bd("100"));
        seedParameter(M_PURCHASE, bd("0"), bd("1"), null, SUPPLIER_ID);
        seedBalance(M_PURCHASE, bd("100"));

        String planId = seedPlan("DRP-ZERO");
        runDrpOk(planId);

        List<ErpDrpLine> lines = linesOf(planId);
        assertEquals(2, lines.size(), "netReq=0 仍生成 0 值行");
        for (ErpDrpLine line : lines) {
            assertEquals(0, line.getNetRequirement().compareTo(BigDecimal.ZERO));
            assertEquals(0, line.getSuggestedQty().compareTo(BigDecimal.ZERO));
        }

        approvePlanOk(planId);
        for (ErpDrpLine line : linesOf(planId)) {
            assertEquals(0, line.getApprovedQty().compareTo(BigDecimal.ZERO),
                    "approvePlan 回填 approvedQty=suggestedQty=0");
        }

        // 0 值 TRANSFER 行释放 → 0 量调拨单生成
        ErpDrpLine transferLine = findLine(linesOf(planId), M_TRANSFER);
        String toCode = releaseLineOk(transferLine.getId());
        ErpInvTransferOrder to = findTransferOrder(toCode);
        assertNotNull(to, "0 值行释放应生成调拨单");
        ErpInvTransferOrderLine toLine = findTransferLine(to.getId());
        assertNotNull(toLine, "调拨单行应存在");
        assertEquals(0, toLine.getQuantity().compareTo(BigDecimal.ZERO), "调拨行数量=0");

        // 0 值 PURCHASE 行释放 → 0 量采购单生成（unitPrice/amount=0，P2-RC-070）
        ErpDrpLine purchaseLine = findLine(linesOf(planId), M_PURCHASE);
        String poCode = releaseLineOk(purchaseLine.getId());
        ErpPurOrder po = findPurchaseOrder(poCode);
        assertNotNull(po, "0 值行释放应生成采购单");
        ErpPurOrderLine poLine = findPurchaseLine(po.getId());
        assertNotNull(poLine, "采购单行应存在");
        assertEquals(0, poLine.getQuantity().compareTo(BigDecimal.ZERO), "采购行数量=0");
        assertEquals(0, poLine.getUnitPrice().compareTo(BigDecimal.ZERO), "采购行单价=0");

        // 下游 inventory/purchase 接受 0 量单（confirm/submitForApproval 无数量>0 守卫）
        ApiResponse<?> confirm = rpc(mutation, "ErpInvTransferOrder__confirm", Map.of("transferOrderId", to.getId()));
        assertEquals(0, confirm.getStatus(), "0 量调拨单 confirm 应成功（inventory 无数量守卫）: " + confirm);
        ApiResponse<?> submit = rpc(mutation, "ErpPurOrder__submitForApproval", Map.of("id", String.valueOf(po.getId())));
        assertEquals(0, submit.getStatus(), "0 量采购单 submitForApproval 应成功（purchase 无数量守卫）: " + submit);
    }

    @Test
    public void testReleaseApprovedFailureRollsBackWholeBatch() {
        seedMaterial(M_TRANSFER);
        seedMaterial(M_PURCHASE);
        seedWarehouse();
        // M_TRANSFER：合法可释放；M_PURCHASE：无首选供应商 → releaseLine 抛 ERR_DRP_NO_PREFERRED_SUPPLIER
        seedParameter(M_TRANSFER, bd("100"), bd("1"), WH_SOURCE, null);
        seedBalance(M_TRANSFER, bd("30"));
        seedParameter(M_PURCHASE, bd("50"), bd("1"), null, null);
        seedBalance(M_PURCHASE, bd("10"));

        String planId = seedPlan("DRP-BATCH-FAIL");
        runDrpOk(planId);
        approvePlanOk(planId);
        assertEquals(2, linesOf(planId).size());

        ApiResponse<?> resp = rpc(mutation, "ErpDrpLine__releaseApproved", Map.of("planId", planId));
        assertTrue(resp.getStatus() != 0, "批量释放某行失败应整批失败: " + resp);
        assertEquals(ErpDrpErrors.ERR_DRP_NO_PREFERRED_SUPPLIER.getErrorCode(), resp.getCode());

        // 单事务回滚：先释放成功的 TRANSFER 行也被回滚——无调拨单生成、全部行保持 APPROVED
        for (ErpDrpLine line : linesOf(planId)) {
            assertEquals(ErpDrpConstants.DRP_LINE_STATUS_APPROVED, line.getStatus(),
                    "失败批释放后全部行保持 APPROVED（无 per-line 错误态）");
            assertNull(line.getOrderBillCode(), "失败批释放后无 orderBillCode 回写");
        }
        QueryBean q = new QueryBean();
        q.addFilter(eq("code", ErpDrpConstants.RELEASE_TO_CODE_PREFIX + "TO-" + findLine(linesOf(planId), M_TRANSFER).getId()));
        assertEquals(0, daoProvider.daoFor(ErpInvTransferOrder.class).findAllByQuery(q).size(),
                "单事务回滚：已先释放的调拨单不存在");
        assertEquals(ErpDrpConstants.DRP_PLAN_STATUS_APPROVED,
                daoProvider.daoFor(ErpDrpPlan.class).getEntityById(planId).getStatus(),
                "计划保持 APPROVED");
    }

    private void runDrpOk(String planId) {
        ApiResponse<?> resp = runDrp(planId);
        assertEquals(0, resp.getStatus(), "runDrp 应成功: " + resp);
    }

    private ApiResponse<?> runDrp(String planId) {
        return rpc(mutation, "ErpDrpPlan__runDrp", Map.of("planId", planId));
    }

    private void approvePlanOk(String planId) {
        ApiResponse<?> resp = rpc(mutation, "ErpDrpPlan__approvePlan", Map.of("planId", planId));
        assertEquals(0, resp.getStatus(), "approvePlan 应成功: " + resp);
    }

    private String releaseLineOk(String lineId) {
        ApiResponse<?> resp = releaseLine(lineId);
        assertEquals(0, resp.getStatus(), "releaseLine 应成功: " + resp);
        ErpDrpLine released = daoProvider.daoFor(ErpDrpLine.class).getEntityById(lineId);
        return released.getOrderBillCode();
    }

    private ApiResponse<?> releaseLine(String lineId) {
        return rpc(mutation, "ErpDrpLine__releaseLine", Map.of("lineId", lineId));
    }

    private void releaseApprovedOk(String planId) {
        ApiResponse<?> resp = rpc(mutation, "ErpDrpLine__releaseApproved", Map.of("planId", planId));
        assertEquals(0, resp.getStatus(), "releaseApproved 应成功: " + resp);
    }

    private ApiResponse<?> rpc(io.nop.graphql.core.ast.GraphQLOperationType op, String action, Map<String, Object> args) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(op, action, ApiRequest.build(args));
        return graphQLEngine.executeRpc(ctx);
    }

    private List<ErpDrpLine> linesOf(String planId) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("planId", planId));
        q.addOrderField("lineNo", false);
        return daoProvider.daoFor(ErpDrpLine.class).findAllByQuery(q);
    }

    private ErpDrpLine findLine(List<ErpDrpLine> lines, String materialId) {
        for (ErpDrpLine l : lines) {
            if (materialId.equals(l.getMaterialId())) {
                return l;
            }
        }
        return null;
    }

    private ErpInvTransferOrder findTransferOrder(String code) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("code", code));
        List<ErpInvTransferOrder> list = daoProvider.daoFor(ErpInvTransferOrder.class).findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private ErpPurOrder findPurchaseOrder(String code) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("code", code));
        List<ErpPurOrder> list = daoProvider.daoFor(ErpPurOrder.class).findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private ErpInvTransferOrderLine findTransferLine(String transferId) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("transferId", transferId));
        List<ErpInvTransferOrderLine> list = daoProvider.daoFor(ErpInvTransferOrderLine.class).findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private ErpPurOrderLine findPurchaseLine(String orderId) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("orderId", orderId));
        List<ErpPurOrderLine> list = daoProvider.daoFor(ErpPurOrderLine.class).findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private void seedActiveSupplier(String id) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMdPartner> dao = daoProvider.daoFor(ErpMdPartner.class);
            ErpMdPartner partner = new ErpMdPartner();
            partner.setId(id);
            partner.setCode("SUP-" + id);
            partner.setName("供应商" + id);
            partner.setPartnerType("SUPPLIER");
            partner.setStatus("ACTIVE");
            dao.saveEntity(partner);
        });
    }

    private String seedPlan(String code) {
        String id = String.valueOf(6001L + Math.abs(code.hashCode() % 600));
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpDrpPlan> dao = daoProvider.daoFor(ErpDrpPlan.class);
            ErpDrpPlan plan = new ErpDrpPlan();
            plan.setBusinessDate(java.time.LocalDate.of(2026, 7, 1));
            plan.setBusinessDate(java.time.LocalDate.of(2026, 7, 1));
            plan.orm_propValueByName("id", id);
            plan.setCode(code);
            plan.setPlanName("DRP-" + code);
            plan.setPeriodFrom(LocalDate.of(2026, 7, 1));
            plan.setPeriodTo(LocalDate.of(2026, 7, 31));
            plan.setStatus(ErpDrpConstants.DRP_PLAN_STATUS_DRAFT);
            plan.setOrgId(ORG_ID);
            dao.saveEntity(plan);
        });
        return id;
    }

    private void seedParameter(String materialId, BigDecimal safetyStock, BigDecimal orderMultiple,
                               String sourceWarehouseId, String supplierId) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpDrpParameter> dao = daoProvider.daoFor(ErpDrpParameter.class);
            ErpDrpParameter p = new ErpDrpParameter();
            p.orm_propValueByName("id", String.valueOf(6900L + Long.parseLong(materialId)));
            p.setMaterialId(materialId);
            p.setWarehouseId(WH_TARGET);
            p.setSafetyStock(safetyStock);
            p.setOrderMultiple(orderMultiple);
            p.setPreferredSourceWarehouseId(sourceWarehouseId);
            p.setPreferredSupplierId(supplierId);
            p.setReplenishmentLeadTime(7);
            p.orm_propValueByName("replenishmentMethod", ErpDrpConstants.REPLENISHMENT_METHOD_MIN_MAX);
            p.setOrgId(ORG_ID);
            dao.saveEntity(p);
        });
    }

    private void seedBalance(String materialId, BigDecimal available) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpInvStockBalance> dao = daoProvider.daoFor(ErpInvStockBalance.class);
            ErpInvStockBalance b = new ErpInvStockBalance();
            b.orm_propValueByName("id", String.valueOf(8000L + Long.parseLong(materialId)));
            b.setOrgId(ORG_ID);
            b.setMaterialId(materialId);
            b.setWarehouseId(WH_TARGET);
            b.setTotalQuantity(available);
            b.setAvailableQuantity(available);
            dao.saveEntity(b);
        });
    }

    private void seedMaterial(String id) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMdMaterial> dao = daoProvider.daoFor(ErpMdMaterial.class);
            ErpMdMaterial m = new ErpMdMaterial();
            m.orm_propValueByName("id", id);
            m.setCode("MAT-" + id);
            m.setName("Material " + id);
            m.orm_propValueByName("materialType", "GOODS");
            m.setUoMId(UOM_ID);
            m.setStatus("ACTIVE");
            dao.saveEntity(m);
        });
    }

    private void seedWarehouse() {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMdWarehouse> dao = daoProvider.daoFor(ErpMdWarehouse.class);
            for (String wid : new String[]{WH_TARGET, WH_SOURCE}) {
                ErpMdWarehouse w = new ErpMdWarehouse();
                w.orm_propValueByName("id", wid);
                w.setCode("WH-" + wid);
                w.setName("Warehouse " + wid);
                w.setStatus("ACTIVE");
                dao.saveEntity(w);
            }
            IEntityDao<ErpMdCurrency> cdao = daoProvider.daoFor(ErpMdCurrency.class);
            ErpMdCurrency c = new ErpMdCurrency();
            c.orm_propValueByName("id", CURRENCY_ID);
            c.setCode("CNY");
            c.setName("人民币");
            c.orm_propValueByName("isActive", Boolean.TRUE);
            cdao.saveEntity(c);
        });
    }

    private static BigDecimal bd(String v) {
        return new BigDecimal(v);
    }
}
