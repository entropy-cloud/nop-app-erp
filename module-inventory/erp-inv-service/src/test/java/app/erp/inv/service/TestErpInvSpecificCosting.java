package app.erp.inv.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.inv.dao.entity.ErpInvCostLayer;
import app.erp.inv.dao.entity.ErpInvStockLedger;
import app.erp.md.dao.entity.ErpMdMaterial;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.config.AppConfig;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.graphql.core.IGraphQLExecutionContext;
import io.nop.graphql.core.ast.GraphQLOperationType;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.graphql.core.ast.GraphQLOperationType.mutation;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * SPECIFIC（个别计价/具体辨认）成本策略集成测试（L-2，杠杆 E）。验证 {@code SpecificCostingStrategy}
 *（{@code COST_METHOD_INDIVIDUAL}）：每批入库创建独立 cost layer，出库按移动单行 {@code batchNo}
 * 精确匹配对应成本层消耗——不同批次物料各自保留独立单位成本；出库行未指定 batchNo/serialNo 时拒绝。
 *
 * <p>权威：{@code docs/design/finance/costing-methods.md §SPECIFIC}。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-INV-0039")
@Feature("INV-LEDGER-002")
public class TestErpInvSpecificCosting extends JunitAutoTestCase {

    static final String ORG_ID = "1201";
    static final String WAREHOUSE_ID = "3201";
    static final String LOCATION_ID = "4201";
    static final String UOM_ID = "5201";
    static final String CURRENCY_ID = "6201";
    static final String ACCT_SCHEMA_ID = "7201";

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testIncomingAppendsCostLayerByBatch() {
        String materialId = "2501";
        seedSpecificMaterial(materialId);

        generateIncoming(materialId, "PR-SPEC-001", "S01", new BigDecimal("10"), new BigDecimal("100"));

        List<ErpInvCostLayer> layers = findCostLayers(materialId);
        assertEquals(1, layers.size(), "入库应追加 1 个 SPECIFIC cost layer");
        ErpInvCostLayer layer = layers.get(0);
        assertEquals("S01", layer.getBatchNo(), "层 batchNo=S01");
        assertEquals(ErpInvConstants.COST_METHOD_INDIVIDUAL, layer.getCostMethod(), "costMethod=SPECIFIC(60)");
        assertEquals(0, layer.getUnitCost().compareTo(new BigDecimal("100")), "unitCost=100");
        assertEquals(0, layer.getRemainingQuantity().compareTo(new BigDecimal("10")), "remainingQuantity=10");
    }

    @Test
    public void testOutgoingMatchesSpecificBatch() {
        String materialId = "2502";
        seedSpecificMaterial(materialId);

        generateIncoming(materialId, "PR-SPEC-002", "S01", new BigDecimal("10"), new BigDecimal("100"));
        generateOutgoing(materialId, "SS-SPEC-002", "S01", new BigDecimal("4"));

        ErpInvCostLayer layer = findCostLayerByBatch(materialId, "S01");
        assertEquals(0, layer.getRemainingQuantity().compareTo(new BigDecimal("6")),
                "S01 10@100 消耗 4 → remainingQuantity=6");

        ErpInvStockLedger outLedger = findOutgoingLedger(materialId);
        // SPECIFIC 每层独立计价：4×100=400
        assertEquals(0, outLedger.getUnitCost().compareTo(new BigDecimal("100")),
                "出库 unitCost=100（S01 批次单价）");
        assertEquals(0, outLedger.getTotalCost().compareTo(new BigDecimal("-400")),
                "出库 totalCost=-400（4×100，负号）");
        assertEquals(ErpInvConstants.COST_METHOD_INDIVIDUAL, outLedger.getCostMethod(),
                "流水 costMethod=SPECIFIC(60)");
    }

    @Test
    public void testOutgoingIsolatesByBatch() {
        String materialId = "2503";
        seedSpecificMaterial(materialId);

        // 两批次各自独立单价：S01 10@100，S02 8@200
        generateIncoming(materialId, "PR-SPEC-003A", "S01", new BigDecimal("10"), new BigDecimal("100"));
        generateIncoming(materialId, "PR-SPEC-003B", "S02", new BigDecimal("8"), new BigDecimal("200"));
        // 出库 S01 4 → 仅消耗 S01 层（4×100=400），S02 层单价/余量不变
        generateOutgoing(materialId, "SS-SPEC-003", "S01", new BigDecimal("4"));

        ErpInvCostLayer s01 = findCostLayerByBatch(materialId, "S01");
        ErpInvCostLayer s02 = findCostLayerByBatch(materialId, "S02");
        assertEquals(0, s01.getRemainingQuantity().compareTo(new BigDecimal("6")),
                "S01 10@100 消耗 4 → remainingQuantity=6");
        assertEquals(0, s02.getRemainingQuantity().compareTo(new BigDecimal("8")),
                "S02 8@200 不受 S01 出库影响（批次隔离）");
        assertEquals(0, s02.getUnitCost().compareTo(new BigDecimal("200")), "S02 单价仍 200");

        ErpInvStockLedger outLedger = findOutgoingLedger(materialId);
        assertEquals(0, outLedger.getTotalCost().compareTo(new BigDecimal("-400")),
                "S01 出库 COGS totalCost=-400（4×100，未取 S02 的高价）");
    }

    @Test
    public void testOutgoingIgnoresFutureDatedSameBatchLayer() {
        String materialId = "2510";
        seedSpecificMaterial(materialId);

        // 历史日入库：S01 10@100（incomingDate=2026-07-01）
        generateIncoming(materialId, "PR-SPEC-010A", "S01", new BigDecimal("10"),
                new BigDecimal("100"), "2026-07-01");
        // 同 batchNo 的 future-dated 入库：S01 5@200（incomingDate=2026-08-15，晚于出库日）
        generateIncoming(materialId, "PR-SPEC-010B", "S01", new BigDecimal("5"),
                new BigDecimal("200"), "2026-08-15");

        // 出库 S01 12 件，businessDate=2026-07-10。余额总量=15（≥12，预留量校验通过），
        // 但历史成本过滤下仅历史层（10 件，incomingDate <= 2026-07-10）可见 → 12 > 10 → ERR_COST_NOT_AVAILABLE。
        // 确定性回归守卫：无日期过滤时两层均可见（15 ≥ 12）→ 出库成功（消耗 10@100 + 2@200，unitCost≈116.67）；
        // 有过滤时被拒，直接证明 future-dated 层被排除。
        ApiResponse<?> resp = genMove(outgoingReq(materialId, "SS-SPEC-010", "S01",
                new BigDecimal("12"), "2026-07-10"));
        assertEquals(ErpInvErrors.ERR_COST_NOT_AVAILABLE.getErrorCode(), resp.getCode(),
                "出库量(12)超过 businessDate 当日可见层(10)应返回 ERR_COST_NOT_AVAILABLE（future-dated 层不可见）");

        // 拒绝路径不消耗任何层：历史层与 future-dated 层 remainingQuantity 均保持入库值
        ErpInvCostLayer historyLayer = findCostLayerByBatchAndCost(materialId, "S01", new BigDecimal("100"));
        ErpInvCostLayer futureLayer = findCostLayerByBatchAndCost(materialId, "S01", new BigDecimal("200"));
        assertNotNull(historyLayer, "历史层应存在");
        assertNotNull(futureLayer, "future-dated 层应存在");
        assertEquals(0, historyLayer.getRemainingQuantity().compareTo(new BigDecimal("10")),
                "拒绝路径不消耗历史层 → remainingQuantity=10");
        assertEquals(0, futureLayer.getRemainingQuantity().compareTo(new BigDecimal("5")),
                "future-dated 层 5@200 不受今日出库影响（历史成本过滤）");
    }

    @Test
    public void testOutgoingWithoutBatchOrSerialRejected() {
        String materialId = "2504";
        seedSpecificMaterial(materialId);

        generateIncoming(materialId, "PR-SPEC-004", "S01", new BigDecimal("10"), new BigDecimal("100"));
        // 出库行既无 batchNo 也无 serialNo → ERR_COST_NOT_AVAILABLE（个别计价要求明确指定来源）
        setNegativeStock(true);
        try {
            ApiResponse<?> resp = genMove(outgoingReqNoBatch(materialId, "SS-SPEC-004", new BigDecimal("2")));
            assertEquals(ErpInvErrors.ERR_COST_NOT_AVAILABLE.getErrorCode(), resp.getCode(),
                    "SPECIFIC 出库未携带 batchNo/serialNo 应返回 ERR_COST_NOT_AVAILABLE");
        } finally {
            setNegativeStock(false);
        }
    }

    // ---------- helpers ----------

    private String generateIncoming(String materialId, String billCode, String batchNo, BigDecimal qty, BigDecimal unitCost) {
        return generateIncoming(materialId, billCode, batchNo, qty, unitCost, "2026-07-01");
    }

    private String generateIncoming(String materialId, String billCode, String batchNo, BigDecimal qty,
                                  BigDecimal unitCost, String businessDate) {
        Map<String, Object> req = baseReq(ErpInvConstants.MOVE_TYPE_INCOMING);
        req.put("businessDate", businessDate);
        req.put("destWarehouseId", WAREHOUSE_ID);
        req.put("destLocationId", LOCATION_ID);
        req.put("relatedBillType", "PUR_RECEIPT");
        req.put("relatedBillCode", billCode);
        req.put("lines", Collections.singletonList(line(materialId, batchNo, qty, unitCost)));
        return idOf(genMove(req));
    }

    private String generateOutgoing(String materialId, String billCode, String batchNo, BigDecimal qty) {
        return generateOutgoing(materialId, billCode, batchNo, qty, "2026-07-01");
    }

    private String generateOutgoing(String materialId, String billCode, String batchNo, BigDecimal qty,
                                  String businessDate) {
        Map<String, Object> req = baseReq(ErpInvConstants.MOVE_TYPE_OUTGOING);
        req.put("businessDate", businessDate);
        req.put("sourceWarehouseId", WAREHOUSE_ID);
        req.put("sourceLocationId", LOCATION_ID);
        req.put("relatedBillType", "SALES_SHIP");
        req.put("relatedBillCode", billCode);
        req.put("lines", Collections.singletonList(line(materialId, batchNo, qty, null)));
        return idOf(genMove(req));
    }

    private Map<String, Object> outgoingReqNoBatch(String materialId, String billCode, BigDecimal qty) {
        Map<String, Object> req = baseReq(ErpInvConstants.MOVE_TYPE_OUTGOING);
        req.put("sourceWarehouseId", WAREHOUSE_ID);
        req.put("sourceLocationId", LOCATION_ID);
        req.put("relatedBillType", "SALES_SHIP");
        req.put("relatedBillCode", billCode);
        req.put("lines", Collections.singletonList(line(materialId, null, qty, null)));
        return req;
    }

    private Map<String, Object> outgoingReq(String materialId, String billCode, String batchNo,
                                            BigDecimal qty, String businessDate) {
        Map<String, Object> req = baseReq(ErpInvConstants.MOVE_TYPE_OUTGOING);
        req.put("businessDate", businessDate);
        req.put("sourceWarehouseId", WAREHOUSE_ID);
        req.put("sourceLocationId", LOCATION_ID);
        req.put("relatedBillType", "SALES_SHIP");
        req.put("relatedBillCode", billCode);
        req.put("lines", Collections.singletonList(line(materialId, batchNo, qty, null)));
        return req;
    }

    private ApiResponse<?> genMove(Map<String, Object> req) {
        return executeRpc(mutation, "ErpInvStockMove__generateMove", ApiRequest.build(Map.of("request", req)));
    }

    private Map<String, Object> baseReq(String moveType) {
        Map<String, Object> req = new LinkedHashMap<>();
        req.put("moveType", moveType);
        req.put("orgId", ORG_ID);
        req.put("businessDate", "2026-07-01");
        req.put("acctSchemaId", ACCT_SCHEMA_ID);
        req.put("currencyId", CURRENCY_ID);
        return req;
    }

    private Map<String, Object> line(String materialId, String batchNo, BigDecimal qty, BigDecimal unitCost) {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("materialId", materialId);
        line.put("uoMId", UOM_ID);
        line.put("quantity", qty);
        if (unitCost != null) {
            line.put("unitCost", unitCost);
        }
        line.put("currencyId", CURRENCY_ID);
        if (batchNo != null) {
            line.put("batchNo", batchNo);
        }
        return line;
    }

    private ApiResponse<?> executeRpc(GraphQLOperationType opType, String action, ApiRequest<?> request) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(opType, action, request);
        return graphQLEngine.executeRpc(ctx);
    }

    private String idOf(ApiResponse<?> resp) {
        Object id = ((Map<?, ?>) resp.getData()).get("id");
        return String.valueOf(id);
    }

    private List<ErpInvCostLayer> findCostLayers(String materialId) {
        IEntityDao<ErpInvCostLayer> dao = daoProvider.daoFor(ErpInvCostLayer.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("materialId", materialId));
        q.addFilter(eq("warehouseId", WAREHOUSE_ID));
        return dao.findAllByQuery(q);
    }

    private ErpInvCostLayer findCostLayerByBatch(String materialId, String batchNo) {
        return findCostLayers(materialId).stream()
                .filter(l -> batchNo.equals(l.getBatchNo())).findFirst().orElse(null);
    }

    private ErpInvCostLayer findCostLayerByBatchAndCost(String materialId, String batchNo, BigDecimal unitCost) {
        return findCostLayers(materialId).stream()
                .filter(l -> batchNo.equals(l.getBatchNo())
                        && l.getUnitCost() != null && l.getUnitCost().compareTo(unitCost) == 0)
                .findFirst().orElse(null);
    }

    private ErpInvStockLedger findOutgoingLedger(String materialId) {
        IEntityDao<ErpInvStockLedger> dao = daoProvider.daoFor(ErpInvStockLedger.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("materialId", materialId));
        q.addFilter(eq("warehouseId", WAREHOUSE_ID));
        return dao.findAllByQuery(q).stream()
                .filter(l -> l.getQuantity() != null && l.getQuantity().signum() < 0)
                .findFirst()
                .orElse(null);
    }

    private void seedSpecificMaterial(String id) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMdMaterial> dao = daoProvider.daoFor(ErpMdMaterial.class);
            ErpMdMaterial material = new ErpMdMaterial();
            material.orm_propValueByName("id", id);
            material.setCode("MATS-" + id);
            material.setName("SPECIFIC Material " + id);
            material.orm_propValueByName("materialType", "GOODS");
            material.setUoMId(UOM_ID);
            material.setStatus("ACTIVE");
            material.setCostMethod(ErpInvConstants.COST_METHOD_INDIVIDUAL);
            dao.saveEntity(material);
        });
    }

    private void setNegativeStock(boolean value) {
        AppConfig.getConfigProvider()
                .assignConfigValue(ErpInvConstants.CONFIG_ALLOW_NEGATIVE_STOCK, String.valueOf(value));
    }
}
