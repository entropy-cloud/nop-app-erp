package app.erp.inv.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.inv.biz.IErpInvReservationBiz;
import app.erp.inv.biz.ReservationConsumeRequest;
import app.erp.inv.dao.ErpInvDaoConstants;
import app.erp.inv.dao.entity.ErpInvReservation;
import app.erp.inv.dao.entity.ErpInvReservationLine;
import app.erp.inv.dao.entity.ErpInvStockBalance;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.context.ContextProvider;
import io.nop.autotest.junit.JunitBaseTestCase;
import io.nop.core.context.IServiceContext;
import io.nop.core.context.ServiceContextImpl;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.graphql.core.IGraphQLExecutionContext;
import io.nop.graphql.core.ast.GraphQLOperationType;
import io.nop.graphql.core.engine.IGraphQLEngine;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.graphql.core.ast.GraphQLOperationType.mutation;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * WI4（roadmap M4）unconsumeReservation 红冲回退直接测试（P1-CK-mfg-003 闭环）：
 * 此前仅经 mfg ReverseConfirmProcessor 间接覆盖，双裁决一致判高危前置。
 *
 * <p>覆盖：consume 后 unconsume 恢复行量与余额（restoreBalance，BigDecimal min 封顶语义）、
 * 头状态映射（resolveConsumeStatus 重算）、防御路径（查无预留 no-op / 已取消不再恢复 / null request）。
 * 经 {@link IGraphQLEngine} 调 {@code ErpInvReservation__unconsumeReservation}
 * + 直接注入 {@link IErpInvReservationBiz}（对齐 TestErpInvReservationWriteApi 范式）。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-INV-0035")
@Feature("INV-RESERVATION-012")
public class TestErpInvReservationUnconsumeApi extends JunitBaseTestCase {

    static final String ORG_ID = "10101";
    static final String MATERIAL_ID = "12002";
    static final String WAREHOUSE_ID = "13002";
    static final String UOM_ID = "15002";
    static final String CURRENCY_ID = "16002";
    static final String SOURCE_BILL_TYPE = "WORK_ORDER";
    static final String SOURCE_BILL_CODE = "WO-RSV-UNC-001";

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IGraphQLEngine graphQLEngine;
    @Inject
    IErpInvReservationBiz reservationBiz;

    // ---------- 红冲恢复（consume → unconsume 逆操作） ----------

    @Test
    public void testUnconsumeRestoresLineAndBalance() {
        generateIncoming(new BigDecimal("10"));
        rpcCreate(new BigDecimal("10"));
        rpcConsume(new BigDecimal("6"));
        assertEquals(0, findBalance().getReservedQuantity().compareTo(new BigDecimal("4")), "前置：消耗 6 后余额预留量 = 4");

        ApiResponse<?> resp = rpcUnconsume(new BigDecimal("4"));
        assertEquals(0, resp.getStatus(), "unconsumeReservation 应成功: " + resp);

        ErpInvReservation header = findHeader();
        assertNotNull(header);
        List<ErpInvReservationLine> lines = findLines(header.getId());
        assertEquals(0, lines.get(0).getConsumedQuantity().compareTo(new BigDecimal("2")),
                "consumedQuantity -= 4 → 2");
        assertEquals(0, lines.get(0).getReservedQuantity().compareTo(new BigDecimal("10")),
                "行 reservedQuantity 保持初始预留量不变");
        assertEquals(0, findBalance().getReservedQuantity().compareTo(new BigDecimal("8")),
                "库存余额.预留量 += 4 → 8");
        assertEquals(0, findBalance().getAvailableQuantity().compareTo(new BigDecimal("2")),
                "可用量 = 10 − 8 = 2");
        assertEquals(ErpInvDaoConstants.RESERVATION_STATUS_PARTIALLY_CONSUMED, header.getStatus(),
                "红冲后仍部分已领 → PARTIALLY_CONSUMED");
    }

    @Test
    public void testUnconsumeCapsAtConsumed() {
        generateIncoming(new BigDecimal("10"));
        rpcCreate(new BigDecimal("5"));
        rpcConsume(new BigDecimal("3"));

        rpcUnconsume(new BigDecimal("5"));
        ErpInvReservation header = findHeader();
        List<ErpInvReservationLine> lines = findLines(header.getId());
        assertEquals(0, lines.get(0).getConsumedQuantity().compareTo(BigDecimal.ZERO),
                "实回退 = min(请求5, 已消耗3) = 3，不产生负消耗");
        assertEquals(0, findBalance().getReservedQuantity().compareTo(new BigDecimal("5")),
                "余额预留量回满至初始 5");
        assertEquals(0, findBalance().getAvailableQuantity().compareTo(new BigDecimal("5")));
        assertEquals(ErpInvDaoConstants.RESERVATION_STATUS_OPEN, header.getStatus(),
                "全部回退完 → 头状态回到 OPEN（resolveConsumeStatus 零消耗）");
    }

    @Test
    public void testUnconsumeAfterFullConsumeReopens() {
        generateIncoming(new BigDecimal("10"));
        rpcCreate(new BigDecimal("10"));
        rpcConsume(new BigDecimal("10"));
        assertEquals(ErpInvDaoConstants.RESERVATION_STATUS_CONSUMED, findHeader().getStatus(), "前置：全领 → CONSUMED");

        rpcUnconsume(new BigDecimal("10"));
        ErpInvReservation header = findHeader();
        List<ErpInvReservationLine> lines = findLines(header.getId());
        assertEquals(0, lines.get(0).getConsumedQuantity().compareTo(BigDecimal.ZERO), "consumedQuantity 归零");
        assertEquals(0, findBalance().getReservedQuantity().compareTo(new BigDecimal("10")), "余额预留量回满 10");
        assertEquals(ErpInvDaoConstants.RESERVATION_STATUS_OPEN, header.getStatus(), "CONSUMED 红冲完 → OPEN");
    }

    @Test
    public void testUnconsumeZeroRequestNoStatusChange() {
        generateIncoming(new BigDecimal("10"));
        rpcCreate(new BigDecimal("10"));
        rpcConsume(new BigDecimal("4"));

        rpcUnconsume(BigDecimal.ZERO);
        ErpInvReservation header = findHeader();
        List<ErpInvReservationLine> lines = findLines(header.getId());
        assertEquals(0, lines.get(0).getConsumedQuantity().compareTo(new BigDecimal("4")), "零请求零回退");
        assertEquals(0, findBalance().getReservedQuantity().compareTo(new BigDecimal("6")), "余额不变");
        assertEquals(ErpInvDaoConstants.RESERVATION_STATUS_PARTIALLY_CONSUMED, header.getStatus(), "头状态不变");
    }

    // ---------- 防御路径（MINOR-4 no-op / 已取消不再恢复 / null request） ----------

    @Test
    public void testUnconsumeNoOpWhenNoReservation() {
        generateIncoming(new BigDecimal("10"));

        ApiResponse<?> resp = rpcUnconsume(new BigDecimal("3"));
        assertEquals(0, resp.getStatus(), "查无预留 unconsume 应静默成功: " + resp);
        assertNull(reservationBiz.unconsumeReservation(consumeReq(SOURCE_BILL_TYPE, "WO-NONE", new BigDecimal("3")),
                new ServiceContextImpl()), "查无预留返回 null");
        assertEquals(0, findBalance().getReservedQuantity().compareTo(BigDecimal.ZERO),
                "零写入：余额预留量不变");
    }

    @Test
    public void testUnconsumeOnCancelledReservationSkipped() {
        generateIncoming(new BigDecimal("10"));
        rpcCreate(new BigDecimal("10"));
        rpcConsume(new BigDecimal("4"));
        rpcRelease("CANCELLED");
        assertEquals(ErpInvDaoConstants.RESERVATION_STATUS_CANCELLED, findHeader().getStatus(), "前置：已取消");

        rpcUnconsume(new BigDecimal("2"));
        ErpInvReservation header = findHeader();
        assertEquals(ErpInvDaoConstants.RESERVATION_STATUS_CANCELLED, header.getStatus(), "已取消保持 CANCELLED");
        List<ErpInvReservationLine> lines = findLines(header.getId());
        assertEquals(0, lines.get(0).getConsumedQuantity().compareTo(new BigDecimal("4")), "已取消不再恢复消耗量");
    }

    @Test
    public void testUnconsumeNullRequestReturnsNull() {
        IServiceContext ctx = new ServiceContextImpl();
        ContextProvider.newContext();
        try {
            assertNull(reservationBiz.unconsumeReservation(null, ctx), "null request → null（防御）");
        } finally {
            ContextProvider.instance().detachContext();
        }
    }

    // ---------- helpers ----------

    private void generateIncoming(BigDecimal qty) {
        Map<String, Object> req = new LinkedHashMap<>();
        req.put("moveType", ErpInvConstants.MOVE_TYPE_INCOMING);
        req.put("orgId", ORG_ID);
        req.put("businessDate", "2026-07-01");
        req.put("acctSchemaId", 7001L);
        req.put("currencyId", CURRENCY_ID);
        req.put("destWarehouseId", WAREHOUSE_ID);
        req.put("relatedBillType", "PUR_RECEIPT");
        req.put("relatedBillCode", "PR-RSV-UNC-" + System.nanoTime());
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("materialId", MATERIAL_ID);
        line.put("uoMId", UOM_ID);
        line.put("quantity", qty);
        line.put("unitCost", new BigDecimal("5"));
        line.put("currencyId", CURRENCY_ID);
        req.put("lines", Collections.singletonList(line));
        ApiResponse<?> resp = executeRpc(mutation, "ErpInvStockMove__generateMove", ApiRequest.build(Map.of("request", req)));
        assertEquals(0, resp.getStatus(), "generateMove 应成功: " + resp);
    }

    private void rpcCreate(BigDecimal requested) {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("materialId", MATERIAL_ID);
        line.put("warehouseId", WAREHOUSE_ID);
        line.put("requestedQuantity", requested);
        line.put("uomId", UOM_ID);
        line.put("sourceLineCode", "10");
        Map<String, Object> req = new LinkedHashMap<>();
        req.put("orgId", ORG_ID);
        req.put("businessDate", "2026-07-01");
        req.put("sourceBillType", SOURCE_BILL_TYPE);
        req.put("sourceBillCode", SOURCE_BILL_CODE);
        req.put("lines", Collections.singletonList(line));
        ApiResponse<?> resp = executeRpc(mutation, "ErpInvReservation__createReservation", ApiRequest.build(Map.of("request", req)));
        assertEquals(0, resp.getStatus(), "createReservation 应成功: " + resp);
    }

    private void rpcConsume(BigDecimal qty) {
        ApiResponse<?> resp = executeRpc(mutation, "ErpInvReservation__consumeReservation",
                ApiRequest.build(Map.of("request", consumeReqMap(SOURCE_BILL_CODE, qty))));
        assertEquals(0, resp.getStatus(), "consumeReservation 应成功: " + resp);
    }

    private ApiResponse<?> rpcUnconsume(BigDecimal qty) {
        return executeRpc(mutation, "ErpInvReservation__unconsumeReservation",
                ApiRequest.build(Map.of("request", consumeReqMap(SOURCE_BILL_CODE, qty))));
    }

    private void rpcRelease(String reason) {
        ApiResponse<?> resp = executeRpc(mutation, "ErpInvReservation__releaseReservation",
                ApiRequest.build(Map.of("sourceBillType", SOURCE_BILL_TYPE, "sourceBillCode", SOURCE_BILL_CODE, "reason", reason)));
        assertEquals(0, resp.getStatus(), "releaseReservation 应成功: " + resp);
    }

    private Map<String, Object> consumeReqMap(String sourceBillCode, BigDecimal qty) {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("materialId", MATERIAL_ID);
        line.put("warehouseId", WAREHOUSE_ID);
        line.put("quantity", qty);
        Map<String, Object> req = new LinkedHashMap<>();
        req.put("sourceBillType", SOURCE_BILL_TYPE);
        req.put("sourceBillCode", sourceBillCode);
        req.put("lines", Collections.singletonList(line));
        return req;
    }

    private ReservationConsumeRequest consumeReq(String sourceBillType, String sourceBillCode, BigDecimal qty) {
        ReservationConsumeRequest req = new ReservationConsumeRequest();
        req.setSourceBillType(sourceBillType);
        req.setSourceBillCode(sourceBillCode);
        app.erp.inv.biz.ReservationConsumeLine line = new app.erp.inv.biz.ReservationConsumeLine();
        line.setMaterialId(MATERIAL_ID);
        line.setWarehouseId(WAREHOUSE_ID);
        line.setQuantity(qty);
        req.setLines(Collections.singletonList(line));
        return req;
    }

    private ApiResponse<?> executeRpc(GraphQLOperationType opType, String action, ApiRequest<?> request) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(opType, action, request);
        return graphQLEngine.executeRpc(ctx);
    }

    private ErpInvReservation findHeader() {
        IEntityDao<ErpInvReservation> dao = daoProvider.daoFor(ErpInvReservation.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("sourceBillType", SOURCE_BILL_TYPE));
        q.addFilter(eq("sourceBillCode", SOURCE_BILL_CODE));
        List<ErpInvReservation> list = dao.findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private List<ErpInvReservationLine> findLines(String reservationId) {
        IEntityDao<ErpInvReservationLine> dao = daoProvider.daoFor(ErpInvReservationLine.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("reservationId", reservationId));
        q.addOrderField("lineNo", false);
        return new ArrayList<>(dao.findAllByQuery(q));
    }

    private ErpInvStockBalance findBalance() {
        IEntityDao<ErpInvStockBalance> dao = daoProvider.daoFor(ErpInvStockBalance.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("materialId", MATERIAL_ID));
        q.addFilter(eq("warehouseId", WAREHOUSE_ID));
        List<ErpInvStockBalance> list = dao.findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }
}
