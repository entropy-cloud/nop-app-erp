package app.erp.mfg.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.fin.dao.entity.ErpFinAccountingPeriod;
import app.erp.fin.dao.entity.ErpFinVoucher;
import app.erp.fin.dao.entity.ErpFinVoucherBillR;
import app.erp.fin.dao.entity.ErpFinVoucherLine;
import app.erp.inv.dao.entity.ErpInvStockMove;
import app.erp.mfg.dao.entity.ErpMfgBom;
import app.erp.mfg.dao.entity.ErpMfgBomLine;
import app.erp.mfg.dao.entity.ErpMfgWorkOrder;
import app.erp.mfg.dao.entity.ErpMfgWorkOrderLine;
import app.erp.md.dao.entity.ErpMdMaterial;
import app.erp.md.dao.entity.ErpMdSubject;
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
 * Phase 2 测试：完工入库 GL 过账（plan 2026-07-10-1100-5）。
 *
 * <p>覆盖 MANUFACTURING_RECEIPT 凭证生成（Dr: 产成品存货 1401 / Cr: WIP 在制品 1411），
 * 三种计价方法（MOVING_AVERAGE / STANDARD / FIFO）均正确过账，完工入库移动单 posted=true。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-MFG-0026")
@Feature("MFG-STATE-003")
public class TestErpMfgCompletionPosting extends JunitAutoTestCase {

    @RegisterExtension
    static MfgFrozenClockExtension frozenClock = new MfgFrozenClockExtension();

    static final String ORG_ID = "1501";
    static final String WAREHOUSE_ID = "3501";
    static final String UOM_ID = "5501";
    static final String CURRENCY_ID = "6501";
    static final String ACCT_SCHEMA_ID = "7501";
    static final String P = "1301";
    static final String M1 = "1302";
    static final String FX_FUNCTIONAL_CURRENCY_ID = "6499"; // 本位币（≠ 工单/移动币种 6501，构造多币种场景）
    static final String MOVE_TYPE_INCOMING = "INCOMING";
    static final String VOUCHER_STATUS_POSTED = "POSTED";
    static final String SUBJECT_INVENTORY = "1401";
    static final String SUBJECT_WIP = "1411";

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testMovingAverageCompletionPosting() {
        seedPeriodAndSubjects();
        seedMaterial(P, null);
        seedMaterial(M1, "MOVING_AVERAGE");
        seedBom("9401", P, M1, bd("2"));
        generateIncoming(M1, "PR-CMP-MA", bd("10"), bd("5"));

        String woId = seedWorkOrder("WO-CMP-MA", "9401");
        String inputLineId = seedWorkOrderLine(woId, M1, bd("2"), "INPUT", null);
        seedWorkOrderLine(woId, P, bd("1"), "OUTPUT", WAREHOUSE_ID);

        rpcOk(mutation, "ErpMfgWorkOrder__submitForApproval", Map.of("id", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__approve", Map.of("id", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__checkAvailability", Map.of("workOrderId", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__start", Map.of("workOrderId", woId));

        // 领料 M1×2 → materialCost = 2×5 = 10
        String issueId = seedIssue("MI-CMP-MA", woId);
        seedIssueLine("9501", issueId, M1, bd("2"), inputLineId);
        rpcOk(mutation, "ErpMfgMaterialIssue__confirm", Map.of("issueId", issueId));

        Map<String, Object> completeReq = new LinkedHashMap<>();
        completeReq.put("workOrderId", woId);
        completeReq.put("completedQty", bd("1"));
        rpcOk(mutation, "ErpMfgWorkOrder__reportCompletion", completeReq);

        ErpInvStockMove move = findMove(ErpMfgConstants.RELATED_BILL_TYPE_MFG_WORK_ORDER, "WO-CMP-MA");
        assertNotNull(move, "应生成完工入库移动单");
        assertEquals(ErpMfgConstants.MOVE_TYPE_MANUFACTURING, move.getMoveType());
        assertEquals(true, move.getPosted(), "完工入库 DONE 应过账 posted=true");

        ErpFinVoucher voucher = findVoucherByMoveCode(move.getCode());
        assertNotNull(voucher, "应生成 MANUFACTURING_RECEIPT 凭证");
        assertEquals(VOUCHER_STATUS_POSTED, voucher.getDocStatus());

        ErpFinVoucherLine drLine = findVoucherLine(voucher.getId(), SUBJECT_INVENTORY);
        assertNotNull(drLine, "借方 产成品存货 1401 行存在");
        assertEquals("DEBIT", drLine.getDcDirection());
        assertTrue(drLine.getDebitAmount().signum() > 0, "借方金额 > 0");
        assertEquals(0, bd("10").compareTo(drLine.getDebitAmount()), "借方 = materialCost 10");

        ErpFinVoucherLine crLine = findVoucherLine(voucher.getId(), SUBJECT_WIP);
        assertNotNull(crLine, "贷方 WIP 在制品 1411 行存在");
        assertEquals("CREDIT", crLine.getDcDirection());
        assertEquals(0, drLine.getDebitAmount().compareTo(crLine.getCreditAmount()),
                "借贷平衡");
    }

    @Test
    public void testStandardCostCompletionPosting() {
        seedPeriodAndSubjects();
        seedMaterial(P, "STANDARD");
        seedMaterial(M1, "STANDARD");
        seedBom("9402", P, M1, bd("2"));
        seedStandardCost(P, bd("40"));
        seedStandardCost(M1, bd("5"));
        generateIncoming(M1, "PR-CMP-STD", bd("10"), bd("5"));

        String woId = seedWorkOrder("WO-CMP-STD", "9402");
        String inputLineId = seedWorkOrderLine(woId, M1, bd("2"), "INPUT", null);
        seedWorkOrderLine(woId, P, bd("1"), "OUTPUT", WAREHOUSE_ID);

        rpcOk(mutation, "ErpMfgWorkOrder__submitForApproval", Map.of("id", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__approve", Map.of("id", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__checkAvailability", Map.of("workOrderId", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__start", Map.of("workOrderId", woId));

        String issueId = seedIssue("MI-CMP-STD", woId);
        seedIssueLine("9502", issueId, M1, bd("2"), inputLineId);
        rpcOk(mutation, "ErpMfgMaterialIssue__confirm", Map.of("issueId", issueId));

        Map<String, Object> completeReq = new LinkedHashMap<>();
        completeReq.put("workOrderId", woId);
        completeReq.put("completedQty", bd("1"));
        rpcOk(mutation, "ErpMfgWorkOrder__reportCompletion", completeReq);

        ErpInvStockMove move = findMove(ErpMfgConstants.RELATED_BILL_TYPE_MFG_WORK_ORDER, "WO-CMP-STD");
        assertNotNull(move, "应生成完工入库移动单");
        assertEquals(true, move.getPosted(), "STANDARD 完工入库 posted=true");

        ErpFinVoucher voucher = findVoucherByMoveCode(move.getCode());
        assertNotNull(voucher, "STANDARD 凭证应生成");
        assertEquals(2, countVoucherLines(voucher.getId()), "2 行（Dr Inventory / Cr WIP）");
    }

    @Test
    public void testFifoCompletionPosting() {
        seedPeriodAndSubjects();
        seedMaterial(P, null);
        seedMaterial(M1, "FIFO");
        seedBom("9403", P, M1, bd("1"));
        generateIncoming(M1, "PR-CMP-FIFO-1", bd("10"), bd("3"));
        generateIncoming(M1, "PR-CMP-FIFO-2", bd("5"), bd("7"));

        String woId = seedWorkOrder("WO-CMP-FIFO", "9403");
        String inputLineId = seedWorkOrderLine(woId, M1, bd("2"), "INPUT", null);
        seedWorkOrderLine(woId, P, bd("1"), "OUTPUT", WAREHOUSE_ID);

        rpcOk(mutation, "ErpMfgWorkOrder__submitForApproval", Map.of("id", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__approve", Map.of("id", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__checkAvailability", Map.of("workOrderId", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__start", Map.of("workOrderId", woId));

        String issueId = seedIssue("MI-CMP-FIFO", woId);
        seedIssueLine("9503", issueId, M1, bd("2"), inputLineId);
        rpcOk(mutation, "ErpMfgMaterialIssue__confirm", Map.of("issueId", issueId));

        Map<String, Object> completeReq = new LinkedHashMap<>();
        completeReq.put("workOrderId", woId);
        completeReq.put("completedQty", bd("1"));
        rpcOk(mutation, "ErpMfgWorkOrder__reportCompletion", completeReq);

        ErpInvStockMove move = findMove(ErpMfgConstants.RELATED_BILL_TYPE_MFG_WORK_ORDER, "WO-CMP-FIFO");
        assertNotNull(move, "应生成完工入库移动单");
        assertEquals(true, move.getPosted(), "FIFO 完工入库 posted=true");

        ErpFinVoucher voucher = findVoucherByMoveCode(move.getCode());
        assertNotNull(voucher, "FIFO 凭证应生成");
    }

    /**
     * G2（plan 2026-07-31-0744-1-r2-11）：完工入库多币种凭证行级断言残差（P1-MA3-039 mfg 投影）。
     *
     * <p>seed 第 2 币种（functionalCurrency 6499 ≠ 工单/移动币种 6501）+ wo.exchangeRate=6.5≠ONE。
     * 完工入库经 inventory 域 {@code InvPostingDispatcher.buildEvent:207} <b>硬编码 exchangeRate=ONE</b>
     * （未读 move/ledger/wo 汇率），且 InvAcctDocProvider 未设置 amountSource/amountFunctional。
     * 本测试锁定当前行为为回归基线：凭证行 currencyId=外币但 exchangeRate=1、amountSource==amountFunctional
     * （successor Fix 实现汇率透传+折算后本断言转红，强制更新）。
     */
    @Test
    public void testMultiCurrencyCompletionReceiptVoucherLineBaseline() {
        seedPeriodAndSubjectsFx();
        seedMaterial(P, null);
        seedMaterial(M1, "MOVING_AVERAGE");
        seedBom("9404", P, M1, bd("2"));
        generateIncoming(M1, "PR-CMP-FX", bd("10"), bd("5"));

        String woId = seedWorkOrder("WO-CMP-FX", "9404");
        ormTemplate.runInSession(() -> {
            ErpMfgWorkOrder wo = daoProvider.daoFor(ErpMfgWorkOrder.class).getEntityById(woId);
            wo.orm_propValueByName("exchangeRate", bd("6.5"));
        });
        String inputLineId = seedWorkOrderLine(woId, M1, bd("2"), "INPUT", null);
        seedWorkOrderLine(woId, P, bd("1"), "OUTPUT", WAREHOUSE_ID);

        rpcOk(mutation, "ErpMfgWorkOrder__submitForApproval", Map.of("id", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__approve", Map.of("id", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__checkAvailability", Map.of("workOrderId", woId));
        rpcOk(mutation, "ErpMfgWorkOrder__start", Map.of("workOrderId", woId));

        String issueId = seedIssue("MI-CMP-FX", woId);
        seedIssueLine("9504", issueId, M1, bd("2"), inputLineId);
        rpcOk(mutation, "ErpMfgMaterialIssue__confirm", Map.of("issueId", issueId));

        Map<String, Object> completeReq = new LinkedHashMap<>();
        completeReq.put("workOrderId", woId);
        completeReq.put("completedQty", bd("1"));
        rpcOk(mutation, "ErpMfgWorkOrder__reportCompletion", completeReq);

        ErpInvStockMove move = findMove(ErpMfgConstants.RELATED_BILL_TYPE_MFG_WORK_ORDER, "WO-CMP-FX");
        assertNotNull(move, "应生成完工入库移动单");
        ErpFinVoucher voucher = findVoucherByMoveCode(move.getCode());
        assertNotNull(voucher, "应生成外币 MANUFACTURING_RECEIPT 凭证");

        ErpFinVoucherLine drLine = findVoucherLine(voucher.getId(), SUBJECT_INVENTORY);
        assertNotNull(drLine, "借方 产成品存货行存在");
        assertEquals(CURRENCY_ID, drLine.getCurrencyId(), "凭证行币种=外币 6501");
        assertEquals(0, BigDecimal.ONE.compareTo(drLine.getExchangeRate()),
                "P1-MA3-039 基线：InvPostingDispatcher 硬编码 exchangeRate=ONE（successor Fix）");
        assertEquals(0, drLine.getAmountSource().compareTo(drLine.getAmountFunctional()),
                "P1-MA3-039 基线：Provider 未拆分 → amountSource==amountFunctional（successor Fix）");
    }

    // ---------- seed helpers ----------

    private void seedPeriodAndSubjects() {
        ormTemplate.runInSession(() -> {
            IEntityDao<app.erp.md.dao.entity.ErpMdAcctSchema> asDao =
                    daoProvider.daoFor(app.erp.md.dao.entity.ErpMdAcctSchema.class);
            app.erp.md.dao.entity.ErpMdAcctSchema acctSchema = new app.erp.md.dao.entity.ErpMdAcctSchema();
            acctSchema.orm_propValueByName("id", ACCT_SCHEMA_ID);
            acctSchema.setCode("ACCT-" + ORG_ID);
            acctSchema.setName("账套 " + ORG_ID);
            acctSchema.setOrgId(ORG_ID);
            acctSchema.orm_propValueByName("nature", "FINANCIAL");
            acctSchema.setFunctionalCurrencyId(CURRENCY_ID);
            acctSchema.orm_propValueByName("status", "ACTIVE");
            asDao.saveEntity(acctSchema);

            IEntityDao<ErpFinAccountingPeriod> pdao = daoProvider.daoFor(ErpFinAccountingPeriod.class);
            ErpFinAccountingPeriod period = new ErpFinAccountingPeriod();
            period.setCode("2026-07");
            period.setName("2026-07");
            period.setOrgId(ORG_ID);
            period.orm_propValueByName("year", 2026);
            period.orm_propValueByName("month", 7);
            period.setStartDate(LocalDate.of(2026, 7, 1));
            period.setEndDate(LocalDate.of(2026, 7, 31));
            period.orm_propValueByName("status", "OPEN");
            pdao.saveEntity(period);

            seedSubject(SUBJECT_INVENTORY, "库存商品", "ASSET", "DEBIT");
            seedSubject(SUBJECT_WIP, "在制品-WIP", "ASSET", "DEBIT");
            seedSubject("2202", "应付账款-暂估", "LIABILITY", "CREDIT");
        });
    }

    /** G2 多币种：functionalCurrency 6499 ≠ 工单/移动币种 6501，含 OPEN 期间。 */
    private void seedPeriodAndSubjectsFx() {
        ormTemplate.runInSession(() -> {
            IEntityDao<app.erp.md.dao.entity.ErpMdAcctSchema> asDao =
                    daoProvider.daoFor(app.erp.md.dao.entity.ErpMdAcctSchema.class);
            app.erp.md.dao.entity.ErpMdAcctSchema acctSchema = new app.erp.md.dao.entity.ErpMdAcctSchema();
            acctSchema.orm_propValueByName("id", ACCT_SCHEMA_ID);
            acctSchema.setCode("ACCT-FX-" + ORG_ID);
            acctSchema.setName("多币种账套 " + ORG_ID);
            acctSchema.setOrgId(ORG_ID);
            acctSchema.orm_propValueByName("nature", "FINANCIAL");
            acctSchema.setFunctionalCurrencyId(FX_FUNCTIONAL_CURRENCY_ID);
            acctSchema.orm_propValueByName("status", "ACTIVE");
            asDao.saveEntity(acctSchema);

            IEntityDao<ErpFinAccountingPeriod> pdao = daoProvider.daoFor(ErpFinAccountingPeriod.class);
            ErpFinAccountingPeriod period = new ErpFinAccountingPeriod();
            period.setCode("2026-07-FX");
            period.setName("2026-07-FX");
            period.setOrgId(ORG_ID);
            period.orm_propValueByName("year", 2026);
            period.orm_propValueByName("month", 7);
            period.setStartDate(LocalDate.of(2026, 7, 1));
            period.setEndDate(LocalDate.of(2026, 7, 31));
            period.orm_propValueByName("status", "OPEN");
            pdao.saveEntity(period);

            seedSubject(SUBJECT_INVENTORY, "库存商品", "ASSET", "DEBIT");
            seedSubject(SUBJECT_WIP, "在制品-WIP", "ASSET", "DEBIT");
            seedSubject("2202", "应付账款-暂估", "LIABILITY", "CREDIT");
        });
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

    private void seedMaterial(String id, String costMethod) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMdMaterial> dao = daoProvider.daoFor(ErpMdMaterial.class);
            ErpMdMaterial m = new ErpMdMaterial();
            m.orm_propValueByName("id", id);
            m.setCode("MAT-" + id);
            m.setName("Material " + id);
            m.orm_propValueByName("materialType", "GOODS");
            m.setUoMId(UOM_ID);
            m.setStatus("ACTIVE");
            m.setCostMethod(costMethod);
            dao.saveEntity(m);
        });
    }

    private void seedBom(String bomId, String productId, String componentId, BigDecimal qty) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMfgBom> dao = daoProvider.daoFor(ErpMfgBom.class);
            ErpMfgBom bom = new ErpMfgBom();
            bom.orm_propValueByName("id", bomId);
            bom.setCode("BOM-" + bomId);
            bom.setProductId(productId);
            bom.setBomType(ErpMfgConstants.BOM_TYPE_MANUFACTURED);
            bom.setIsDefault(Boolean.TRUE);
            bom.setIsActive(Boolean.TRUE);
            bom.setQty(bd("1"));
            dao.saveEntity(bom);
            IEntityDao<ErpMfgBomLine> ldao = daoProvider.daoFor(ErpMfgBomLine.class);
            ErpMfgBomLine line = new ErpMfgBomLine();
            line.orm_propValueByName("id", String.valueOf(Long.parseLong(bomId) + 50000));
            line.setBomId(bomId);
            line.setLineNo(10);
            line.setMaterialId(componentId);
            line.setUoMId(UOM_ID);
            line.setQuantity(qty);
            ldao.saveEntity(line);
        });
    }

    private void seedStandardCost(String productId, BigDecimal unitCost) {
        ormTemplate.runInSession(() -> {
            String headerId = String.valueOf(Long.parseLong(productId) * 10000 + 90);
            IEntityDao<app.erp.mfg.dao.entity.ErpMfgCostRollup> hDao =
                    daoProvider.daoFor(app.erp.mfg.dao.entity.ErpMfgCostRollup.class);
            app.erp.mfg.dao.entity.ErpMfgCostRollup header = new app.erp.mfg.dao.entity.ErpMfgCostRollup();
            header.orm_propValueByName("id", headerId);
            header.setCode("ROLLUP-STD-" + productId);
            header.setOrgId(ORG_ID);
            header.setBusinessDate(LocalDate.of(2026, 6, 1));
            header.orm_propValueByName("status", ErpMfgConstants.COST_ROLLUP_STATUS_FIRMED);
            hDao.saveEntity(header);

            IEntityDao<app.erp.mfg.dao.entity.ErpMfgCostRollupLine> lDao =
                    daoProvider.daoFor(app.erp.mfg.dao.entity.ErpMfgCostRollupLine.class);
            app.erp.mfg.dao.entity.ErpMfgCostRollupLine line = new app.erp.mfg.dao.entity.ErpMfgCostRollupLine();
            line.orm_propValueByName("id", String.valueOf(Long.parseLong(productId) * 10000 + 91));
            line.setCostRollupId(headerId);
            line.setLineNo(10);
            line.setMaterialId(productId);
            line.setUoMId(UOM_ID);
            line.setMaterialCost(unitCost);
            line.setUnitCost(unitCost);
            line.setTotalCost(unitCost);
            line.setCurrencyId(CURRENCY_ID);
            lDao.saveEntity(line);
        });
    }

    private void generateIncoming(String materialId, String billCode, BigDecimal qty, BigDecimal unitCost) {
        Map<String, Object> req = new LinkedHashMap<>();
        req.put("moveType", MOVE_TYPE_INCOMING);
        req.put("orgId", ORG_ID);
        req.put("businessDate", "2026-07-01");
        req.put("acctSchemaId", ACCT_SCHEMA_ID);
        req.put("currencyId", CURRENCY_ID);
        req.put("destWarehouseId", WAREHOUSE_ID);
        req.put("relatedBillType", "PUR_RECEIPT");
        req.put("relatedBillCode", billCode);
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("materialId", materialId);
        line.put("uoMId", UOM_ID);
        line.put("quantity", qty);
        line.put("unitCost", unitCost);
        line.put("currencyId", CURRENCY_ID);
        req.put("lines", Collections.singletonList(line));
        rpcOk(mutation, "ErpInvStockMove__generateMove", Map.of("request", req));
    }

    private String seedWorkOrder(String code, String bomId) {
        String id = String.valueOf(8600L + (long) Math.abs(code.hashCode() % 600));
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMfgWorkOrder> dao = daoProvider.daoFor(ErpMfgWorkOrder.class);
            ErpMfgWorkOrder wo = new ErpMfgWorkOrder();
            wo.orm_propValueByName("id", id);
            wo.setCode(code);
            wo.setProductId(P);
            wo.setBomId(bomId);
            wo.setOrgId(ORG_ID);
            wo.setCurrencyId(CURRENCY_ID);
            wo.setPlannedQuantity(bd("1"));
            wo.setBusinessDate(LocalDate.of(2026, 7, 1));
            wo.setDocStatus(ErpMfgConstants.WORK_ORDER_STATUS_DRAFT);
            dao.saveEntity(wo);
        });
        return id;
    }

    private String seedWorkOrderLine(String woId, String materialId, BigDecimal plannedQty, String lineType,
                                     String destWarehouseId) {
        long raw = (woId + "" + materialId + lineType).hashCode();
        String id = String.valueOf(9400L + (long) Math.abs(raw % 600));
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMfgWorkOrderLine> dao = daoProvider.daoFor(ErpMfgWorkOrderLine.class);
            ErpMfgWorkOrderLine wol = new ErpMfgWorkOrderLine();
            wol.orm_propValueByName("id", id);
            wol.setWorkOrderId(woId);
            wol.setLineNo(Integer.parseInt(materialId));
            wol.orm_propValueByName("lineType", lineType);
            wol.setMaterialId(materialId);
            wol.setUoMId(UOM_ID);
            wol.setPlannedQuantity(plannedQty);
            wol.setDestWarehouseId(destWarehouseId);
            dao.saveEntity(wol);
        });
        return id;
    }

    private String seedIssue(String code, String woId) {
        String id = String.valueOf(8700L + (long) Math.abs(code.hashCode() % 500));
        ormTemplate.runInSession(() -> {
            IEntityDao<app.erp.mfg.dao.entity.ErpMfgMaterialIssue> dao =
                    daoProvider.daoFor(app.erp.mfg.dao.entity.ErpMfgMaterialIssue.class);
            app.erp.mfg.dao.entity.ErpMfgMaterialIssue issue = new app.erp.mfg.dao.entity.ErpMfgMaterialIssue();
            issue.orm_propValueByName("id", id);
            issue.setCode(code);
            issue.setWorkOrderId(woId);
            issue.setOrgId(ORG_ID);
            issue.setWarehouseId(WAREHOUSE_ID);
            issue.setBusinessDate(LocalDate.of(2026, 7, 1));
            issue.setCurrencyId(CURRENCY_ID);
            issue.setDocStatus(ErpMfgConstants.ISSUE_STATUS_DRAFT);
            issue.setApproveStatus(ErpMfgConstants.APPROVE_STATUS_UNSUBMITTED);
            dao.saveEntity(issue);
        });
        return id;
    }

    private void seedIssueLine(String id, String issueId, String materialId, BigDecimal qty, String wolId) {
        ormTemplate.runInSession(() -> {
            IEntityDao<app.erp.mfg.dao.entity.ErpMfgMaterialIssueLine> dao =
                    daoProvider.daoFor(app.erp.mfg.dao.entity.ErpMfgMaterialIssueLine.class);
            app.erp.mfg.dao.entity.ErpMfgMaterialIssueLine line = new app.erp.mfg.dao.entity.ErpMfgMaterialIssueLine();
            line.orm_propValueByName("id", id);
            line.setIssueId(issueId);
            line.setLineNo(10);
            line.setMaterialId(materialId);
            line.setUoMId(UOM_ID);
            line.setRequiredQuantity(qty);
            line.setIssuedQuantity(qty);
            line.setWorkOrderLineId(wolId);
            dao.saveEntity(line);
        });
    }

    // ---------- query helpers ----------

    private ErpInvStockMove findMove(String billType, String billCode) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("relatedBillType", billType));
        q.addFilter(eq("relatedBillCode", billCode));
        List<ErpInvStockMove> list = daoProvider.daoFor(ErpInvStockMove.class).findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private ErpFinVoucher findVoucherByMoveCode(String moveCode) {
        IEntityDao<ErpFinVoucherBillR> dao = daoProvider.daoFor(ErpFinVoucherBillR.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("billCode", moveCode));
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

    private long countVoucherLines(String voucherId) {
        IEntityDao<ErpFinVoucherLine> dao = daoProvider.daoFor(ErpFinVoucherLine.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("voucherId", voucherId));
        return dao.findAllByQuery(q).size();
    }

    private ApiResponse<?> rpc(io.nop.graphql.core.ast.GraphQLOperationType op, String action, Map<String, Object> args) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(op, action, ApiRequest.build(args));
        return graphQLEngine.executeRpc(ctx);
    }

    private void rpcOk(io.nop.graphql.core.ast.GraphQLOperationType op, String action, Map<String, Object> args) {
        ApiResponse<?> resp = rpc(op, action, args);
        assertEquals(0, resp.getStatus(), action + " 应成功: " + resp);
    }

    private static BigDecimal bd(String v) {
        return new BigDecimal(v);
    }
}
