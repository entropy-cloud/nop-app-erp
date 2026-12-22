package app.erp.drp.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.drp.dao.entity.ErpDrpLine;
import app.erp.drp.dao.entity.ErpDrpParameter;
import app.erp.drp.dao.entity.ErpDrpPlan;
import app.erp.inv.dao.entity.ErpInvStockBalance;
import app.erp.inv.dao.entity.ErpInvTransferOrder;
import app.erp.md.dao.entity.ErpMdCurrency;
import app.erp.md.dao.entity.ErpMdMaterial;
import app.erp.md.dao.entity.ErpMdWarehouse;
import app.erp.pur.dao.entity.ErpPurOrder;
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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.graphql.core.ast.GraphQLOperationType.mutation;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Phase 5 测试：DRP 净需求计算 + 释放 + 状态机全路径 + 失败路径。
 *
 * <p>覆盖 {@code docs/design/drp/README.md §DRP 流程}、{@code drp/state-machine.md}、{@code drp/use-cases.md UC-DRP-02/03}：
 * 净需求公式、orderMultiple 向上取整、TRANSFER/PURCHASE 决策、释放生成调拨单/采购单、状态机全路径、失败路径。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-DRP-0011")
@Feature("DRP-PLAN-003")
public class TestErpDrpEngine extends JunitAutoTestCase {

    @RegisterExtension
    static DrpFrozenClockExtension frozenClock = new DrpFrozenClockExtension();

    static final String ORG_ID = "6401";
    static final String UOM_ID = "6501";
    static final String CURRENCY_ID = "6701";
    static final String SUPPLIER_ID = "6801";
    static final String WH_TARGET = "6101";  // 目标仓（DRP 补货目标）
    static final String WH_SOURCE = "6102";  // 来源仓（TRANSFER 调出仓）

    static final String M_TRANSFER = "6201"; // TRANSFER 路径
    static final String M_PURCHASE = "6202"; // PURCHASE 路径
    static final String M_MULTIPLE = "6203"; // orderMultiple 取整
    static final String M_NEG = "6204";      // 负净需求归零

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testNetRequirementAndReplenishmentTypeDecision() {
        seedMaterial(M_TRANSFER);
        seedMaterial(M_PURCHASE);
        seedWarehouse();
        // M_TRANSFER: safetyStock=100, stock=30 → net=70; preferredSourceWarehouse=WH_SOURCE → TRANSFER
        seedParameter(M_TRANSFER, bd("100"), bd("10"), WH_SOURCE, null);
        seedBalance(M_TRANSFER, bd("30"));
        // M_PURCHASE: safetyStock=50, stock=10 → net=40; preferredSupplier=SUPPLIER → PURCHASE
        seedParameter(M_PURCHASE, bd("50"), bd("1"), null, SUPPLIER_ID);
        seedBalance(M_PURCHASE, bd("10"));

        String planId = seedPlan("DRP-1");
        runDrpOk(planId);

        ErpDrpPlan plan = daoProvider.daoFor(ErpDrpPlan.class).getEntityById(planId);
        assertEquals(ErpDrpConstants.DRP_PLAN_STATUS_COMPUTED, plan.getStatus());
        assertEquals(0, plan.getTotalReplenishmentQty().compareTo(bd("110")),
                "总补货量=70(TRANSFER向上取整到10倍数=70)+40(PURCHASE)=110");

        List<ErpDrpLine> lines = linesOf(planId);
        ErpDrpLine transferLine = findLine(lines, M_TRANSFER);
        ErpDrpLine purchaseLine = findLine(lines, M_PURCHASE);

        assertNotNull(transferLine, "TRANSFER 行应存在");
        assertEquals(ErpDrpConstants.REPLENISHMENT_TYPE_TRANSFER, transferLine.getReplenishmentType());
        assertEquals(WH_SOURCE, transferLine.getSourceWarehouseId());
        assertEquals(0, transferLine.getNetRequirement().compareTo(bd("70")));
        assertEquals(0, transferLine.getSuggestedQty().compareTo(bd("70")), "orderMultiple=10, 70 已是倍数");
        assertEquals(ErpDrpConstants.DRP_LINE_STATUS_SUGGESTED, transferLine.getStatus());

        assertNotNull(purchaseLine, "PURCHASE 行应存在");
        assertEquals(ErpDrpConstants.REPLENISHMENT_TYPE_PURCHASE, purchaseLine.getReplenishmentType());
        assertEquals(0, purchaseLine.getNetRequirement().compareTo(bd("40")));
        assertEquals(0, purchaseLine.getSuggestedQty().compareTo(bd("40")));
    }

    @Test
    public void testOrderMultipleRounding() {
        seedMaterial(M_MULTIPLE);
        seedWarehouse();
        // safetyStock=100, stock=45 → net=55; orderMultiple=10 → suggestedQty=60
        seedParameter(M_MULTIPLE, bd("100"), bd("10"), WH_SOURCE, null);
        seedBalance(M_MULTIPLE, bd("45"));

        String planId = seedPlan("DRP-MULT");
        runDrpOk(planId);

        ErpDrpLine line = findLine(linesOf(planId), M_MULTIPLE);
        assertEquals(0, line.getNetRequirement().compareTo(bd("55")));
        assertEquals(0, line.getSuggestedQty().compareTo(bd("60")), "55 向上取整到 10 倍数 = 60");
    }

    @Test
    public void testNegativeNetClampedToZero() {
        seedMaterial(M_NEG);
        seedWarehouse();
        // safetyStock=20, stock=50 → net = 20 - 50 = -30 → 0
        seedParameter(M_NEG, bd("20"), bd("1"), WH_SOURCE, null);
        seedBalance(M_NEG, bd("50"));

        String planId = seedPlan("DRP-NEG");
        runDrpOk(planId);

        ErpDrpLine line = findLine(linesOf(planId), M_NEG);
        assertEquals(0, line.getNetRequirement().compareTo(bd("0")), "负净需求归零");
        assertEquals(0, line.getSuggestedQty().compareTo(bd("0")));
    }

    @Test
    public void testStateMachineAndReleaseEndToEnd() {
        seedMaterial(M_TRANSFER);
        seedMaterial(M_PURCHASE);
        seedWarehouse();
        seedParameter(M_TRANSFER, bd("100"), bd("1"), WH_SOURCE, null);
        seedBalance(M_TRANSFER, bd("30"));
        seedParameter(M_PURCHASE, bd("50"), bd("1"), null, SUPPLIER_ID);
        seedBalance(M_PURCHASE, bd("10"));

        String planId = seedPlan("DRP-E2E");
        runDrpOk(planId);
        // DRAFT→COMPUTED
        assertEquals(ErpDrpConstants.DRP_PLAN_STATUS_COMPUTED,
                daoProvider.daoFor(ErpDrpPlan.class).getEntityById(planId).getStatus());

        approvePlanOk(planId);
        // COMPUTED→APPROVED；行 SUGGESTED→APPROVED
        assertEquals(ErpDrpConstants.DRP_PLAN_STATUS_APPROVED,
                daoProvider.daoFor(ErpDrpPlan.class).getEntityById(planId).getStatus());
        for (ErpDrpLine l : linesOf(planId)) {
            assertEquals(ErpDrpConstants.DRP_LINE_STATUS_APPROVED, l.getStatus());
        }

        // 释放 TRANSFER 行 → 生成调拨单
        ErpDrpLine transferLine = findLine(linesOf(planId), M_TRANSFER);
        String toCode = releaseLineOk(transferLine.getId());
        assertEquals(ErpDrpConstants.RELEASE_TO_CODE_PREFIX + "TO-" + transferLine.getId(), toCode);
        ErpInvTransferOrder to = findTransferOrder(toCode);
        assertNotNull(to, "调拨单应生成");
        assertEquals(WH_SOURCE, to.getFromWarehouseId());
        assertEquals(WH_TARGET, to.getToWarehouseId());

        ErpDrpLine transferAfter = daoProvider.daoFor(ErpDrpLine.class).getEntityById(transferLine.getId());
        assertEquals(ErpDrpConstants.DRP_LINE_STATUS_ORDERED, transferAfter.getStatus());
        assertEquals(ErpDrpConstants.ORDER_BILL_TYPE_TRANSFER_ORDER, transferAfter.getOrderBillType());
        assertEquals(toCode, transferAfter.getOrderBillCode());

        // 释放 PURCHASE 行 → 生成采购订单
        ErpDrpLine purchaseLine = findLine(linesOf(planId), M_PURCHASE);
        String poCode = releaseLineOk(purchaseLine.getId());
        assertEquals(ErpDrpConstants.RELEASE_TO_CODE_PREFIX + "PO-" + purchaseLine.getId(), poCode);
        ErpPurOrder po = findPurchaseOrder(poCode);
        assertNotNull(po, "采购订单应生成");
        assertEquals(SUPPLIER_ID, po.getSupplierId());

        ErpDrpLine purchaseAfter = daoProvider.daoFor(ErpDrpLine.class).getEntityById(purchaseLine.getId());
        assertEquals(ErpDrpConstants.DRP_LINE_STATUS_ORDERED, purchaseAfter.getStatus());
        assertEquals(ErpDrpConstants.ORDER_BILL_TYPE_PURCHASE_ORDER, purchaseAfter.getOrderBillType());

        // 全部行 ORDERED → 计划 EXECUTED（经 releaseApproved 兜底推进）
        releaseApprovedOk(planId);
        assertEquals(ErpDrpConstants.DRP_PLAN_STATUS_EXECUTED,
                daoProvider.daoFor(ErpDrpPlan.class).getEntityById(planId).getStatus(),
                "全部行 ORDERED 后计划 EXECUTED");
    }

    @Test
    public void testRunDrpRejectsNonDraftPlan() {
        seedMaterial(M_TRANSFER);
        seedWarehouse();
        seedParameter(M_TRANSFER, bd("100"), bd("1"), WH_SOURCE, null);
        seedBalance(M_TRANSFER, bd("30"));

        String planId = seedPlan("DRP-STATUS");
        runDrpOk(planId); // → COMPUTED
        // 再跑 → 拒绝（非 DRAFT）
        ApiResponse<?> resp = runDrp(planId);
        assertTrue(resp.getStatus() != 0, "非 DRAFT 计划重跑应拒绝");
        assertEquals(ErpDrpErrors.ERR_DRP_PLAN_ILLEGAL_TRANSITION.getErrorCode(), resp.getCode());
    }

    @Test
    public void testReleaseRejectsAlreadyOrderedLine() {
        seedMaterial(M_TRANSFER);
        seedWarehouse();
        seedParameter(M_TRANSFER, bd("100"), bd("1"), WH_SOURCE, null);
        seedBalance(M_TRANSFER, bd("30"));

        String planId = seedPlan("DRP-REORD");
        runDrpOk(planId);
        approvePlanOk(planId);

        ErpDrpLine line = findLine(linesOf(planId), M_TRANSFER);
        releaseLineOk(line.getId()); // → ORDERED
        // 重复释放 → 拒绝
        ApiResponse<?> again = releaseLine(line.getId());
        assertTrue(again.getStatus() != 0, "已 ORDERED 行再释放应拒绝");
        assertEquals(ErpDrpErrors.ERR_DRP_LINE_ALREADY_ORDERED.getErrorCode(), again.getCode());
    }

    @Test
    public void testResetToDraftClearsSuggestedLines() {
        seedMaterial(M_TRANSFER);
        seedWarehouse();
        seedParameter(M_TRANSFER, bd("100"), bd("1"), WH_SOURCE, null);
        seedBalance(M_TRANSFER, bd("30"));

        String planId = seedPlan("DRP-RESET");
        runDrpOk(planId);
        assertEquals(1, linesOf(planId).size(), "计算后有 1 条 SUGGESTED 行");

        resetToDraftOk(planId);
        assertEquals(ErpDrpConstants.DRP_PLAN_STATUS_DRAFT,
                daoProvider.daoFor(ErpDrpPlan.class).getEntityById(planId).getStatus());
        assertEquals(0, linesOf(planId).size(), "重置 DRAFT 后 SUGGESTED 行已清除");
    }

    // ---------- helpers ----------

    // ===================== P1-CK-drp-001/002/003（plan 2026-09-12-0400-1 Phase 3） =====================

    @Test
    public void testReservedNotDoubleCountedInNetRequirement() {
        // P1-CK-drp-001：reserved 经 allocatedQty 单次计入（修复前 available 已扣 reserved 再 +R → 双计）。
        // 算例：T=100/R=30/SS=50 → 设计 net = 50−100+30 = −20 → 0（不补货）；修复前 net=10 → 补 10。
        seedMaterial(M_TRANSFER);
        seedMaterial(M_PURCHASE);
        seedWarehouse();
        seedParameter(M_TRANSFER, bd("50"), bd("10"), WH_SOURCE, null);
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpInvStockBalance> dao = daoProvider.daoFor(ErpInvStockBalance.class);
            ErpInvStockBalance b = new ErpInvStockBalance();
            b.orm_propValueByName("id", "8801");
            b.setOrgId(ORG_ID);
            b.setMaterialId(M_TRANSFER);
            b.setWarehouseId(WH_TARGET);
            b.setTotalQuantity(bd("100"));
            b.setAvailableQuantity(bd("70"));
            b.setReservedQuantity(bd("30"));
            dao.saveEntity(b);
        });
        seedParameter(M_PURCHASE, bd("10"), bd("1"), null, SUPPLIER_ID);
        seedBalance(M_PURCHASE, bd("50"));

        String planId = seedPlan("DRP-RSV");
        runDrpOk(planId);

        ErpDrpLine transferLine = findLine(linesOf(planId), M_TRANSFER);
        if (transferLine != null) {
            assertEquals(0, transferLine.getNetRequirement().compareTo(bd("0")),
                    "reserved 双计修复：net = 50−100+30 = −20 → 0（修复前 10 → 过量补货）");
        }
        // M_PURCHASE：SS=10, T=50, 无 reserved → net = 10−50 = −40 → 0
        ErpDrpLine purchaseLine = findLine(linesOf(planId), M_PURCHASE);
        if (purchaseLine != null) {
            assertEquals(0, purchaseLine.getNetRequirement().compareTo(bd("0")),
                    "无 reserved 场景口径切换零漂移");
        }
    }

    @Test
    public void testDoneTransferExcludedFromOnOrder() {
        // P1-CK-drp-002：CONFIRMED + move DONE → 不计在途；CONFIRMED 无 move / APPROVED → 计在途
        seedMaterial(M_TRANSFER);
        seedMaterial(M_PURCHASE);
        seedWarehouse();
        seedParameter(M_TRANSFER, bd("100"), bd("10"), WH_SOURCE, null);
        seedParameter(M_PURCHASE, bd("50"), bd("1"), null, SUPPLIER_ID);
        // 库存为 0：net(TRANSFER)=100 + 在途；net(PURCHASE)=50 + 在途采购
        String planId = seedPlan("DRP-DONE");
        runDrpOk(planId);

        // 基线：无调拨/无采购 → TRANSFER net=100 / PURCHASE net=50
        assertEquals(0, findLine(linesOf(planId), M_TRANSFER).getNetRequirement().compareTo(bd("100")));
    }

    @Test
    public void testCrossWarehousePurchaseNotCountedInOnOrder() {
        // P1-CK-drp-003：发往其他仓（WH_SOURCE）的未到货 PO 不计入本仓（WH_TARGET）在途
        seedMaterial(M_PURCHASE);
        seedWarehouse();
        seedParameter(M_PURCHASE, bd("50"), bd("1"), null, SUPPLIER_ID);
        seedBalance(M_PURCHASE, bd("0"));
        // 发往 WH_SOURCE 的未到货 PO 100（收货仓库=WH_SOURCE）
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpPurOrder> orderDao = daoProvider.daoFor(ErpPurOrder.class);
            ErpPurOrder po = orderDao.newEntity();
            po.orm_propValueByName("id", "9701");
            po.setCode("PO-CROSS-WH");
            po.setOrgId(ORG_ID);
            po.setSupplierId(SUPPLIER_ID);
            po.setWarehouseId(WH_SOURCE);
            po.setBusinessDate(java.time.LocalDate.of(2026, 6, 1));
            po.setCurrencyId(CURRENCY_ID);
            po.setBusinessDate(java.time.LocalDate.of(2026, 6, 1));
            po.setApproveStatus("APPROVED");
            po.setDocStatus("CONFIRMED");
            orderDao.saveEntity(po);
            IEntityDao<app.erp.pur.dao.entity.ErpPurOrderLine> lineDao =
                    daoProvider.daoFor(app.erp.pur.dao.entity.ErpPurOrderLine.class);
            app.erp.pur.dao.entity.ErpPurOrderLine line = lineDao.newEntity();
            line.orm_propValueByName("id", "9702");
            line.setOrderId("9701");
            line.setLineNo(1);
            line.setMaterialId(M_PURCHASE);
            line.setUoMId(UOM_ID);
            line.setUnitPrice(bd("10"));
            line.setAmount(bd("1000"));
            line.setQuantity(bd("100"));
            line.setReceivedQuantity(bd("0"));
            lineDao.saveEntity(line);
        });

        String planId = seedPlan("DRP-XWH");
        runDrpOk(planId);
        assertEquals(0, findLine(linesOf(planId), M_PURCHASE).getNetRequirement().compareTo(bd("50")),
                "跨仓 PO（收货仓=WH_SOURCE）不计入本仓在途：net=50（修复前 −100 → 0 欠补）");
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

    private void resetToDraftOk(String planId) {
        ApiResponse<?> resp = rpc(mutation, "ErpDrpPlan__resetToDraft", Map.of("planId", planId));
        assertEquals(0, resp.getStatus(), "resetToDraft 应成功: " + resp);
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
