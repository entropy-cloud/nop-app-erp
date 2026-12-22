package app.erp.inv.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.fin.dao.entity.ErpFinAccountingPeriod;
import app.erp.fin.dao.entity.ErpFinVoucher;
import app.erp.fin.dao.entity.ErpFinVoucherBillR;
import app.erp.fin.dao.entity.ErpFinVoucherLine;
import app.erp.inv.dao.entity.ErpInvStockBalance;
import app.erp.inv.dao.entity.ErpInvStockLedger;
import app.erp.inv.dao.entity.ErpInvStockMove;
import app.erp.mfg.dao.entity.ErpMfgCostRollup;
import app.erp.mfg.dao.entity.ErpMfgCostRollupLine;
import app.erp.md.dao.entity.ErpMdMaterial;
import app.erp.md.dao.entity.ErpMdSubject;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.convert.ConvertHelper;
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
import java.time.LocalDate;
import java.util.Collections;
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
 * STANDARD 计价方法集成测试（plan 2026-07-05-0427-2）。
 *
 * <p>覆盖：
 * <ul>
 *   <li>STANDARD 出库按标准成本 COGS（ledger.unitCost = 标准成本，经 InvPostingDispatcher 既有通道）</li>
 *   <li>无标准成本抛 ERR_STANDARD_COST_NOT_AVAILABLE</li>
 *   <li>PPV 双向（实际>标准→借价差；实际<标准→贷价差；金额=|实际−标准|×qty）</li>
 *   <li>config 关闭 PPV 不生成（标准成本仍记账）</li>
 *   <li>移动加权平均 + FIFO 零回归由既有 TestErpInvStockMoveBookkeeping / TestErpInvFifoCosting 套件覆盖</li>
 * </ul>
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-INV-0041")
@Feature("INV-LEDGER-002")
public class TestErpInvStandardCosting extends JunitAutoTestCase {

    static final String ORG_ID = "1401";
    static final String WAREHOUSE_ID = "3401";
    static final String LOCATION_ID = "4401";
    static final String UOM_ID = "5401";
    static final String CURRENCY_ID = "6401";
    static final String ACCT_SCHEMA_ID = "7401";
    static final String PERIOD_CODE = "2026-07";
    static final String VOUCHER_STATUS_POSTED = "POSTED";

    static final String SUBJECT_INVENTORY = "1401";
    static final String SUBJECT_ESTIMATED_AP = "2202";
    static final String SUBJECT_COGS = "6401";
    static final String SUBJECT_PPV = "1404";

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testStandardOutgoingUsesStandardCostForCogs() {
        String materialId = "2401";
        seedStandardMaterial(materialId);
        seedFirmedRollup(materialId, new BigDecimal("10"));
        seedPeriodAndSubjects();

        generateIncoming(materialId, "PR-STD-001", new BigDecimal("20"), new BigDecimal("12"));
        generateOutgoing(materialId, "SS-STD-001", new BigDecimal("8"));

        ErpInvStockLedger outLedger = findOutgoingLedger(materialId);
        assertEquals(0, outLedger.getUnitCost().compareTo(new BigDecimal("10")),
                "STANDARD 出库 ledger.unitCost = 标准成本 10");
        assertEquals(0, outLedger.getTotalCost().compareTo(new BigDecimal("-80")),
                "STANDARD 出库 totalCost = -8×10 = -80（负号，InvPostingDispatcher .abs() 拾取）");
        assertEquals(ErpInvConstants.COST_METHOD_STANDARD, outLedger.getCostMethod(),
                "流水 costMethod=STANDARD");

        ErpInvStockBalance balance = findBalance(materialId);
        assertEquals(0, balance.getTotalQuantity().compareTo(new BigDecimal("12")),
                "余额 20-8=12");
        assertEquals(0, balance.getTotalCost().compareTo(new BigDecimal("120")),
                "余额 totalCost = 12×10 = 120（标准成本）");
    }

    @Test
    public void testNoStandardCostThrowsError() {
        String materialId = "2402";
        seedStandardMaterial(materialId);
        seedPeriodAndSubjects();

        setNegativeStock(true);
        try {
            ApiResponse<?> resp = genMove(outgoingReq(materialId, "SS-STD-ERR", new BigDecimal("5")));
            assertEquals(ErpInvErrors.ERR_STANDARD_COST_NOT_AVAILABLE.getErrorCode(), resp.getCode(),
                    "无标准成本应返回 ERR_STANDARD_COST_NOT_AVAILABLE");
        } finally {
            setNegativeStock(false);
        }
    }

    @Test
    public void testPpvUnfavorableActualGreaterThanStandard() {
        String materialId = "2403";
        seedStandardMaterial(materialId);
        seedFirmedRollup(materialId, new BigDecimal("10"));
        seedPeriodAndSubjects();

        String moveId = generateIncoming(materialId, "PR-STD-PPV-U", new BigDecimal("20"), new BigDecimal("12"));
        String moveCode = daoProvider.daoFor(ErpInvStockMove.class).getEntityById(moveId).getCode();

        ErpInvStockLedger inLedger = findIncomingLedger(materialId);
        assertEquals(0, inLedger.getUnitCost().compareTo(new BigDecimal("10")),
                "入库 ledger.unitCost = 标准成本 10（非实际 12）");

        ErpFinVoucher ppvVoucher = findVoucherByBillCode(moveCode + "-PPV");
        assertNotNull(ppvVoucher, "实际>标准应生成 PPV 凭证");
        assertEquals(VOUCHER_STATUS_POSTED, ppvVoucher.getDocStatus(), "PPV 凭证已过账");

        BigDecimal variance = new BigDecimal("2").multiply(new BigDecimal("20"));
        assertEquals(0, ppvVoucher.getTotalDebit().compareTo(variance),
                "PPV 借方（材料成本差异）= |12-10|×20 = 40");
        assertEquals(0, ppvVoucher.getTotalCredit().compareTo(variance),
                "PPV 贷方（暂估应付）= 40");

        ErpFinVoucherLine ppvLine = findVoucherLine(ppvVoucher.getId(), SUBJECT_PPV);
        assertNotNull(ppvLine, "应有 PPV 科目行");
        assertEquals("DEBIT", ppvLine.getDcDirection(), "实际>标准→PPV 科目借方");
    }

    @Test
    public void testPpvFavorableActualLessThanStandard() {
        String materialId = "2404";
        seedStandardMaterial(materialId);
        seedFirmedRollup(materialId, new BigDecimal("10"));
        seedPeriodAndSubjects();

        String moveId = generateIncoming(materialId, "PR-STD-PPV-F", new BigDecimal("20"), new BigDecimal("8"));
        String moveCode = daoProvider.daoFor(ErpInvStockMove.class).getEntityById(moveId).getCode();

        ErpFinVoucher ppvVoucher = findVoucherByBillCode(moveCode + "-PPV");
        assertNotNull(ppvVoucher, "实际<标准应生成 PPV 凭证");

        BigDecimal variance = new BigDecimal("2").multiply(new BigDecimal("20"));
        assertEquals(0, ppvVoucher.getTotalDebit().compareTo(variance),
                "PPV 借方（暂估应付）= |8-10|×20 = 40");
        assertEquals(0, ppvVoucher.getTotalCredit().compareTo(variance),
                "PPV 贷方（材料成本差异）= 40");

        ErpFinVoucherLine ppvLine = findVoucherLine(ppvVoucher.getId(), SUBJECT_PPV);
        assertNotNull(ppvLine, "应有 PPV 科目行");
        assertEquals("CREDIT", ppvLine.getDcDirection(), "实际<标准→PPV 科目贷方");
    }

    @Test
    public void testPpvDisabledSkipsVoucherButStandardCostStillRecorded() {
        String materialId = "2405";
        seedStandardMaterial(materialId);
        seedFirmedRollup(materialId, new BigDecimal("10"));
        seedPeriodAndSubjects();

        setPpvEnabled(false);
        try {
            String moveId = generateIncoming(materialId, "PR-STD-PPV-OFF", new BigDecimal("20"), new BigDecimal("12"));
            String moveCode = daoProvider.daoFor(ErpInvStockMove.class).getEntityById(moveId).getCode();

            ErpInvStockLedger inLedger = findIncomingLedger(materialId);
            assertEquals(0, inLedger.getUnitCost().compareTo(new BigDecimal("10")),
                    "config 关闭 PPV 时标准成本仍记账（ledger.unitCost = 标准 10）");

            ErpFinVoucher ppvVoucher = findVoucherByBillCode(moveCode + "-PPV");
            assertNull(ppvVoucher, "config 关闭 PPV 不应生成 PPV 凭证");
        } finally {
            setPpvEnabled(true);
        }
    }

    @Test
    public void testReverseRestoresCostInvariantAcrossRevaluation() {
        String materialId = "2406";
        seedStandardMaterial(materialId);
        // 旧标准成本 = 10（businessDate 2026-06-01）
        seedFirmedRollup(materialId, new BigDecimal("10"));
        seedPeriodAndSubjects();

        // 入库 20 @ 实际 12（标准 10）：balance qty=20, totalCost=200
        generateIncoming(materialId, "PR-STD-REV-001", new BigDecimal("20"), new BigDecimal("12"));
        BigDecimal totalCostBeforeOut = nz(findBalance(materialId).getTotalCost());
        assertEquals(0, totalCostBeforeOut.compareTo(new BigDecimal("200")), "出库前余额 totalCost=200");

        // 出库 8 @ 旧标准 10：扣 80 → balance qty=12, totalCost=120；onOutgoing 刷新 line.unitCost=10
        String outMoveId = generateOutgoing(materialId, "SS-STD-REV-001", new BigDecimal("8"));
        BigDecimal oldStd = new BigDecimal("10");

        // 发布新 FIRMED rollup（新标准 15，businessDate 晚于旧 rollup）→ StandardCostResolver 后续 resolve=15。
        // 模拟制造域 re-rollup / STANDARD_REVALUATION 发布新 FIRMED rollup 后 reverse 跨重估场景。
        seedFirmedRollup(materialId, new BigDecimal("15"), String.valueOf(ConvertHelper.toLong(materialId) * 10000 + 101L),
                LocalDate.of(2026, 6, 2));

        // 红冲出库：reverse 生成反向入库 8 行，line.unitCost=10（onOutgoing 刷新的旧标准，reverse 透传）
        // → onIncoming 沿用 10（Choice B），加回 8×10=80 → balance totalCost 恢复至出库前 200，qty=20
        reverseMove(outMoveId);

        ErpInvStockBalance balance = findBalance(materialId);
        assertEquals(0, balance.getTotalQuantity().compareTo(new BigDecimal("20")),
                "红冲后余额 totalQuantity 恢复 20");
        BigDecimal balanceCostDrift = nz(balance.getTotalCost()).subtract(totalCostBeforeOut).abs();
        assertTrue(balanceCostDrift.compareTo(new BigDecimal("0.01")) < 0,
                "红冲后余额 totalCost 应恢复至出库前 " + totalCostBeforeOut
                        + "（容差 0.01，实际=" + balance.getTotalCost() + "）");

        // 反向入库流水 unitCost = 旧标准 10（非新标准 15），直接证明 onIncoming 沿用了透传的旧标准成本
        ErpInvStockLedger reverseInLedger = findLatestIncomingLedger(materialId);
        assertNotNull(reverseInLedger, "应有红冲反向入库流水");
        assertEquals(0, reverseInLedger.getUnitCost().compareTo(oldStd),
                "红冲反向入库 ledger.unitCost = 旧标准 10（跨重估沿用原出库扣减成本，非新标准 15）");
    }

    // ---------- move generation ----------

    private String generateIncoming(String materialId, String billCode, BigDecimal qty, BigDecimal unitCost) {
        Map<String, Object> req = baseReq(materialId, ErpInvConstants.MOVE_TYPE_INCOMING);
        req.put("destWarehouseId", WAREHOUSE_ID);
        req.put("destLocationId", LOCATION_ID);
        req.put("relatedBillType", "PUR_RECEIPT");
        req.put("relatedBillCode", billCode);
        req.put("lines", Collections.singletonList(line(materialId, qty, unitCost)));
        return idOf(genMove(req));
    }

    private String generateOutgoing(String materialId, String billCode, BigDecimal qty) {
        Map<String, Object> req = baseReq(materialId, ErpInvConstants.MOVE_TYPE_OUTGOING);
        req.put("sourceWarehouseId", WAREHOUSE_ID);
        req.put("sourceLocationId", LOCATION_ID);
        req.put("relatedBillType", "SALES_SHIP");
        req.put("relatedBillCode", billCode);
        req.put("lines", Collections.singletonList(line(materialId, qty, null)));
        return idOf(genMove(req));
    }

    private ApiResponse<?> genMove(Map<String, Object> req) {
        return executeRpc(mutation, "ErpInvStockMove__generateMove", ApiRequest.build(Map.of("request", req)));
    }

    private void reverseMove(String moveId) {
        ApiResponse<?> resp = executeRpc(mutation, "ErpInvStockMove__reverse",
                ApiRequest.build(Map.of("moveId", moveId)));
        assertEquals(0, resp.getStatus(), "reverse 应成功");
    }

    private Map<String, Object> outgoingReq(String materialId, String billCode, BigDecimal qty) {
        Map<String, Object> req = baseReq(materialId, ErpInvConstants.MOVE_TYPE_OUTGOING);
        req.put("sourceWarehouseId", WAREHOUSE_ID);
        req.put("sourceLocationId", LOCATION_ID);
        req.put("relatedBillType", "SALES_SHIP");
        req.put("relatedBillCode", billCode);
        req.put("lines", Collections.singletonList(line(materialId, qty, null)));
        return req;
    }

    private Map<String, Object> baseReq(String materialId, String moveType) {
        Map<String, Object> req = new LinkedHashMap<>();
        req.put("moveType", moveType);
        req.put("orgId", ORG_ID);
        req.put("businessDate", "2026-07-01");
        req.put("acctSchemaId", ACCT_SCHEMA_ID);
        req.put("currencyId", CURRENCY_ID);
        return req;
    }

    private Map<String, Object> line(String materialId, BigDecimal qty, BigDecimal unitCost) {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("materialId", materialId);
        line.put("uoMId", UOM_ID);
        line.put("quantity", qty);
        if (unitCost != null) {
            line.put("unitCost", unitCost);
        }
        line.put("currencyId", CURRENCY_ID);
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

    // ---------- queries ----------

    private ErpInvStockBalance findBalance(String materialId) {
        IEntityDao<ErpInvStockBalance> dao = daoProvider.daoFor(ErpInvStockBalance.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("materialId", materialId));
        q.addFilter(eq("warehouseId", WAREHOUSE_ID));
        List<ErpInvStockBalance> list = dao.findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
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

    private ErpInvStockLedger findIncomingLedger(String materialId) {
        IEntityDao<ErpInvStockLedger> dao = daoProvider.daoFor(ErpInvStockLedger.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("materialId", materialId));
        q.addFilter(eq("warehouseId", WAREHOUSE_ID));
        return dao.findAllByQuery(q).stream()
                .filter(l -> l.getQuantity() != null && l.getQuantity().signum() > 0)
                .findFirst()
                .orElse(null);
    }

    private ErpInvStockLedger findLatestIncomingLedger(String materialId) {
        IEntityDao<ErpInvStockLedger> dao = daoProvider.daoFor(ErpInvStockLedger.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("materialId", materialId));
        q.addFilter(eq("warehouseId", WAREHOUSE_ID));
        return dao.findAllByQuery(q).stream()
                .filter(l -> l.getQuantity() != null && l.getQuantity().signum() > 0)
                .max(java.util.Comparator.comparingLong(l -> ConvertHelper.toLong(l.orm_id())))
                .orElse(null);
    }

    private ErpFinVoucher findVoucherByBillCode(String billCode) {
        IEntityDao<ErpFinVoucherBillR> dao = daoProvider.daoFor(ErpFinVoucherBillR.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("billCode", billCode));
        List<ErpFinVoucherBillR> links = dao.findAllByQuery(q);
        if (links.isEmpty()) {
            return null;
        }
        return daoProvider.daoFor(ErpFinVoucher.class).getEntityById(links.get(0).getVoucherId());
    }

    private ErpFinVoucherLine findVoucherLine(String voucherId, String subjectCode) {
        IEntityDao<ErpFinVoucherLine> dao = daoProvider.daoFor(ErpFinVoucherLine.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("voucherId", voucherId));
        q.addFilter(eq("subjectCode", subjectCode));
        List<ErpFinVoucherLine> list = dao.findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private void setNegativeStock(boolean value) {
        AppConfig.getConfigProvider()
                .assignConfigValue(ErpInvConstants.CONFIG_ALLOW_NEGATIVE_STOCK, String.valueOf(value));
    }

    private void setPpvEnabled(boolean value) {
        AppConfig.getConfigProvider()
                .assignConfigValue(ErpInvConstants.CONFIG_STANDARD_COST_PPV_ENABLED, String.valueOf(value));
    }

    private static BigDecimal nz(BigDecimal v) {
        return v != null ? v : BigDecimal.ZERO;
    }

    // ---------- seed ----------

    private void seedStandardMaterial(String id) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMdMaterial> dao = daoProvider.daoFor(ErpMdMaterial.class);
            ErpMdMaterial material = new ErpMdMaterial();
            material.orm_propValueByName("id", id);
            material.setCode("MATS-" + id);
            material.setName("STANDARD Material " + id);
            material.orm_propValueByName("materialType", "GOODS");
            material.setUoMId(UOM_ID);
            material.setStatus("ACTIVE");
            material.setCostMethod(ErpInvConstants.COST_METHOD_STANDARD);
            dao.saveEntity(material);
        });
    }

    private void seedFirmedRollup(String materialId, BigDecimal unitCost) {
        seedFirmedRollup(materialId, unitCost, String.valueOf(ConvertHelper.toLong(materialId) * 10000 + 1), LocalDate.of(2026, 6, 1));
    }

    private void seedFirmedRollup(String materialId, BigDecimal unitCost, String headerId, LocalDate businessDate) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMfgCostRollup> headerDao = daoProvider.daoFor(ErpMfgCostRollup.class);
            ErpMfgCostRollup header = new ErpMfgCostRollup();
            header.orm_propValueByName("id", headerId);
            header.setCode("ROLLUP-" + materialId + "-" + headerId);
            header.setOrgId(ORG_ID);
            header.setBusinessDate(businessDate);
            header.orm_propValueByName("status", "FIRMED");
            headerDao.saveEntity(header);

            IEntityDao<ErpMfgCostRollupLine> lineDao = daoProvider.daoFor(ErpMfgCostRollupLine.class);
            ErpMfgCostRollupLine line = new ErpMfgCostRollupLine();
            line.orm_propValueByName("id", String.valueOf(ConvertHelper.toLong(headerId) + 1));
            line.setCostRollupId(headerId);
            line.setLineNo(1);
            line.setMaterialId(materialId);
            line.setUoMId(UOM_ID);
            line.setUnitCost(unitCost);
            line.setTotalCost(unitCost);
            line.setMaterialCost(unitCost);
            line.setCurrencyId(CURRENCY_ID);
            lineDao.saveEntity(line);
        });
    }

    private void seedPeriodAndSubjects() {
        ormTemplate.runInSession(() -> {
            seedOpenPeriod();
            seedSubject(SUBJECT_INVENTORY, "库存商品", "ASSET", "DEBIT");
            seedSubject(SUBJECT_ESTIMATED_AP, "应付账款-暂估", "LIABILITY", "CREDIT");
            seedSubject(SUBJECT_COGS, "主营业务成本", "EXPENSE", "DEBIT");
            seedSubject(SUBJECT_PPV, "材料成本差异", "ASSET", "DEBIT");
        });
    }

    private void seedOpenPeriod() {
        IEntityDao<ErpFinAccountingPeriod> dao = daoProvider.daoFor(ErpFinAccountingPeriod.class);
        ErpFinAccountingPeriod period = new ErpFinAccountingPeriod();
        period.setCode(PERIOD_CODE);
        period.setName(PERIOD_CODE);
        period.setOrgId(ORG_ID);
        period.orm_propValueByName("year", 2026);
        period.orm_propValueByName("month", 7);
        period.setStartDate(LocalDate.of(2026, 7, 1));
        period.setEndDate(LocalDate.of(2026, 7, 31));
        period.orm_propValueByName("status", "OPEN");
        dao.saveEntity(period);
    }

    private void seedSubject(String code, String name, String subjectClass, String direction) {
        IEntityDao<ErpMdSubject> dao = daoProvider.daoFor(ErpMdSubject.class);
        ErpMdSubject subject = new ErpMdSubject();
        subject.setCode(code);
        subject.setName(name);
        subject.orm_propValueByName("subjectClass", subjectClass);
        subject.orm_propValueByName("direction", direction);
        subject.orm_propValueByName("status", "ACTIVE");
        dao.saveEntity(subject);
    }
}
