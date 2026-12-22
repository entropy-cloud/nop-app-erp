package app.erp.mfg.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.fin.dao.ErpFinBusinessType;
import app.erp.fin.dao.entity.ErpFinAccountingPeriod;
import app.erp.fin.dao.entity.ErpFinVoucher;
import app.erp.fin.dao.entity.ErpFinVoucherBillR;
import app.erp.fin.dao.entity.ErpFinVoucherLine;
import app.erp.inv.dao.entity.ErpInvStockBalance;
import app.erp.inv.dao.entity.ErpInvStockMove;
import app.erp.inv.dao.entity.ErpInvStockMoveLine;
import app.erp.mfg.dao.entity.ErpMfgMrpPlan;
import app.erp.mfg.dao.entity.ErpMfgMrpPlanLine;
import app.erp.mfg.dao.entity.ErpMfgSubcontractOrder;
import app.erp.mfg.dao.entity.ErpMfgSubcontractOrderLine;
import app.erp.md.dao.entity.ErpMdAcctSchema;
import app.erp.md.dao.entity.ErpMdMaterial;
import app.erp.md.dao.entity.ErpMdSubject;
import app.erp.notify.dao.entity.ErpSysNotification;
import app.erp.notify.dao.entity.ErpSysNotificationTemplate;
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

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.and;
import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.graphql.core.ast.GraphQLOperationType.mutation;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
/**
 * 委外加工生命周期 + GL 过账 + MRP 释放测试（plan 2026-07-13-0455-1 §Phase 5）。
 *
 * <p>覆盖：
 * <ul>
 *   <li>委外全链：创建→提交→审核→发料→收货→加工费过账，状态按 8 态子集流转。</li>
 *   <li>发料/收货各产 1 条 inventory StockMove（OUTGOING/INCOMING 方向正确）。</li>
 *   <li>加工费过账后 posted=true，凭证行科目分解（Dr 委外物资 1408 / Cr 应付账款 2202）。</li>
 *   <li>非法状态迁移抛 ErrorCode。</li>
 *   <li>MRP SUBCONTRACT_REQUEST 释放生成 APPROVED 委外单；重复释放被幂等门控拦截。</li>
 * </ul>
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-MFG-0050")
@Feature("MFG-STATE-003")
public class TestErpMfgSubcontracting extends JunitAutoTestCase {

    static final String ORG_ID = "1601";
    static final String WAREHOUSE_ID = "3601";
    static final String UOM_ID = "5601";
    static final String CURRENCY_ID = "6601";
    static final String ACCT_SCHEMA_ID = "7601";
    static final String FX_FUNCTIONAL_CURRENCY_ID = "6501"; // 本位币（≠ 委外单币种 6601，构造多币种场景）
    static final String SUPPLIER_ID = "4601";
    static final String P = "2401";
    static final String M1 = "2402";
    static final String MOVE_TYPE_INCOMING = "INCOMING";
    static final String SUBJECT_RAW = "1401";
    static final String SUBJECT_FINISHED = "1405";
    static final String SUBJECT_SUBCONTRACT = "1408";
    static final String SUBJECT_AP = "2202";
    static final String VOUCHER_STATUS_POSTED = "POSTED";
    static final String NOTIFY_EVENT_SUBCONTRACT_FAILURE = "mfg.subcontract-posting-failure";
    static final String NOTIFY_RECIPIENT = "mfg-subcontract-failure-recipient";

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testFullLifecycleWithPosting() {
        seedPeriodAndSubjects();
        seedMaterial(M1, "MOVING_AVERAGE");
        seedMaterial(P, null);
        generateIncoming(M1, "PR-SC-MA", bd("10"), bd("5"));

        String orderId = seedSubcontractOrder("SUB-LC", bd("50"));
        seedSubcontractLine("9801", orderId, M1, bd("2"));

        setConfig(ErpMfgConstants.CONFIG_SUBCONTRACT_POSTING_ENABLED, "true");
        try {
            rpcOk(mutation, "ErpMfgSubcontractOrder__submitForApproval", Map.of("id", orderId));
            assertEquals(ErpMfgConstants.SUBCONTRACT_STATUS_SUBMITTED, statusOf(orderId));

            rpcOk(mutation, "ErpMfgSubcontractOrder__approve", Map.of("id", orderId));
            assertEquals(ErpMfgConstants.SUBCONTRACT_STATUS_APPROVED, statusOf(orderId));

            Map<String, Object> issueReq = new LinkedHashMap<>();
            issueReq.put("subcontractOrderId", orderId);
            issueReq.put("sourceWarehouseId", WAREHOUSE_ID);
            rpcOk(mutation, "ErpMfgSubcontractOrder__issueMaterials", issueReq);
            assertEquals(ErpMfgConstants.SUBCONTRACT_STATUS_ISSUED, statusOf(orderId));

            ErpInvStockMove issueMove = findMove(ErpMfgConstants.RELATED_BILL_TYPE_MFG_SUBCONTRACT_ISSUE, "SUB-LC");
            assertNotNull(issueMove, "应生成发料出库移动单");

            Map<String, Object> recvReq = new LinkedHashMap<>();
            recvReq.put("subcontractOrderId", orderId);
            recvReq.put("receivedQty", bd("1"));
            recvReq.put("destWarehouseId", WAREHOUSE_ID);
            rpcOk(mutation, "ErpMfgSubcontractOrder__receiveFinished", recvReq);
            assertEquals(ErpMfgConstants.SUBCONTRACT_STATUS_RECEIVED, statusOf(orderId));

            ErpInvStockMove receiptMove = findMove(ErpMfgConstants.RELATED_BILL_TYPE_MFG_SUBCONTRACT_RECEIPT, "SUB-LC");
            assertNotNull(receiptMove, "应生成成品入库移动单");

            // P1-CK-mfg3-001：成品单位成本 = (材料成本 + 加工费)/收货量。
            // 发料 M1 2 件@5 = 10 材料成本；加工费 50；收货 1 → (10+50)/1 = 60（修复前 50，材料成本缺失）。
            ErpInvStockMoveLine receiptLine = findMoveLine(receiptMove.getId(), P);
            assertNotNull(receiptLine, "收货移动单行应存在");
            assertEquals(0, bd("60").compareTo(receiptLine.getUnitCost()),
                    "委外成品单位成本含材料成本：(2×5 + 50)/1 = 60");
            ErpInvStockBalance finishedBalance = findBalance(P, WAREHOUSE_ID);
            assertNotNull(finishedBalance, "产成品余额应存在");
            assertEquals(0, bd("60").compareTo(finishedBalance.getTotalCost()),
                    "产成品存货金额 = 材料成本 10 + 加工费 50 = 60（修复前 50）");

            rpcOk(mutation, "ErpMfgSubcontractOrder__postProcessingFee", Map.of("subcontractOrderId", orderId));
            assertEquals(ErpMfgConstants.SUBCONTRACT_STATUS_COMPLETED, statusOf(orderId));

            ErpMfgSubcontractOrder order = daoProvider.daoFor(ErpMfgSubcontractOrder.class).getEntityById(orderId);
            assertEquals(true, order.getPosted(), "加工费过账后 posted=true");

            ErpFinVoucher feeVoucher = findVoucher("SUB-LC-SF", ErpFinBusinessType.SUBCONTRACT_FEE);
            assertNotNull(feeVoucher, "应生成 SUBCONTRACT_FEE 加工费凭证");

            ErpFinVoucherLine drLine = findVoucherLine(feeVoucher.getId(), SUBJECT_SUBCONTRACT);
            assertNotNull(drLine, "借方 委外物资 1408 行存在");
            assertEquals("DEBIT", drLine.getDcDirection());
            assertEquals(0, bd("50").compareTo(drLine.getDebitAmount()), "借方 = processingFee 50");

            ErpFinVoucherLine crLine = findVoucherLine(feeVoucher.getId(), SUBJECT_AP);
            assertNotNull(crLine, "贷方 应付账款 2202 行存在");
            assertEquals("CREDIT", crLine.getDcDirection());
            assertEquals(0, drLine.getDebitAmount().compareTo(crLine.getCreditAmount()), "借贷平衡");
        } finally {
            setConfig(ErpMfgConstants.CONFIG_SUBCONTRACT_POSTING_ENABLED, "false");
        }
    }

    @Test
    public void testIllegalTransitionsRejected() {
        seedPeriodAndSubjects();
        seedMaterial(M1, "MOVING_AVERAGE");
        seedMaterial(P, null);

        String orderId = seedSubcontractOrder("SUB-ILL", bd("30"));

        ApiResponse<?> resp = rpc(mutation, "ErpMfgSubcontractOrder__issueMaterials",
                Map.of("subcontractOrderId", orderId, "sourceWarehouseId", WAREHOUSE_ID));
        assertEquals(ErpMfgErrors.ERR_SUBCONTRACT_ILLEGAL_STATUS_TRANSITION.getErrorCode(), resp.getCode(),
                "DRAFT→ISSUED 非法迁移应拒绝");
    }

    /**
     * P1-CK-mfg3-003 回归：CANCELLED 终态不可复活。
     * 修复前 Pattern B custom override 绕过骨架 validateNotCancelled——cancel 只翻 docStatus 不动
     * approveStatus，CANCELLED+SUBMITTED 单可经 approve 复活为已审核（重新进入发料链）；
     * DRAFT 态 cancel 后可经 submitForApproval 复活。
     */
    @Test
    public void testCancelledOrderCannotRevive() {
        seedPeriodAndSubjects();
        seedMaterial(M1, "MOVING_AVERAGE");
        seedMaterial(P, null);

        // 复活路径一：submit → approve → cancel（approveStatus 仍 SUBMITTED）→ 再 approve 应拒绝
        String orderId = seedSubcontractOrder("SUB-REVIVE", bd("30"));
        seedSubcontractLine("9802", orderId, M1, bd("1"));
        rpcOk(mutation, "ErpMfgSubcontractOrder__submitForApproval", Map.of("id", orderId));
        rpcOk(mutation, "ErpMfgSubcontractOrder__approve", Map.of("id", orderId));
        rpcOk(mutation, "ErpMfgSubcontractOrder__cancel", Map.of("subcontractOrderId", orderId));
        assertEquals(ErpMfgConstants.SUBCONTRACT_STATUS_CANCELLED, statusOf(orderId));

        ApiResponse<?> approveResp = rpc(mutation, "ErpMfgSubcontractOrder__approve", Map.of("id", orderId));
        assertEquals(ErpMfgErrors.ERR_SUBCONTRACT_ILLEGAL_STATUS_TRANSITION.getErrorCode(), approveResp.getCode(),
                "CANCELLED 单不可重新审核（复活路径一）");
        assertEquals(ErpMfgConstants.SUBCONTRACT_STATUS_CANCELLED, statusOf(orderId),
                "approve 失败后状态保持 CANCELLED");

        // 复活路径二：DRAFT 态 cancel 后 submitForApproval 应拒绝
        String order2 = seedSubcontractOrder("SUB-REVIVE2", bd("30"));
        rpcOk(mutation, "ErpMfgSubcontractOrder__cancel", Map.of("subcontractOrderId", order2));
        ApiResponse<?> submitResp = rpc(mutation, "ErpMfgSubcontractOrder__submitForApproval", Map.of("id", order2));
        assertEquals(ErpMfgErrors.ERR_SUBCONTRACT_ILLEGAL_STATUS_TRANSITION.getErrorCode(), submitResp.getCode(),
                "CANCELLED 单不可重新提交（复活路径二）");
    }

    @Test
    public void testMrpSubcontractRelease() {
        seedPeriodAndSubjects();
        seedMaterial(M1, null);

        String planId = seedMrpPlan("MRP-SC");
        String lineId = seedMrpPlanLine(planId, M1, bd("5"));

        setConfig(ErpMfgConstants.CONFIG_SUBCONTRACT_RELEASE_ENABLED, "true");
        try {
            Map<String, Object> req = new LinkedHashMap<>();
            req.put("planLineId", lineId);
            req.put("supplierId", SUPPLIER_ID);
            req.put("currencyId", CURRENCY_ID);
            rpcOk(mutation, "ErpMfgMrpPlanLine__releaseSubcontractRequest", req);

            ErpMfgMrpPlanLine line = daoProvider.daoFor(ErpMfgMrpPlanLine.class).getEntityById(lineId);
            assertEquals(true, line.getIsFirmed(), "释放后 isFirmed=true");
            String billCode = line.getConvertedBillCode();
            assertNotNull(billCode, "回写 convertedBillCode");

            ErpMfgSubcontractOrder order = findSubcontractByCode(billCode);
            assertNotNull(order, "应生成委外加工单");
            assertEquals(ErpMfgConstants.SUBCONTRACT_STATUS_APPROVED, order.getDocStatus(),
                    "MRP 释放生成 APPROVED 委外单");
            assertEquals(SUPPLIER_ID, order.getSupplierId());

            ApiResponse<?> dup = rpc(mutation, "ErpMfgMrpPlanLine__releaseSubcontractRequest", req);
            assertEquals(ErpMfgErrors.ERR_MRP_LINE_ALREADY_FIRMED.getErrorCode(), dup.getCode(),
                    "重复释放被幂等门控拦截");
        } finally {
            setConfig(ErpMfgConstants.CONFIG_SUBCONTRACT_RELEASE_ENABLED, "false");
        }
    }

    // ---------- helpers ----------

    /**
     * withdrawApproval 提取路径（plan 2026-07-30-1909-2 R5.5 Phase 3）。
     * 原 xbiz withdrawApproval 为 inline-script（NopScriptError 守卫），提取为 per-mutation Processor
     * custom public override（经 facade helper）。本测试建立错误码语义等价断言：
     * 非 SUBMITTED withdrawApproval → ERR_SUBCONTRACT_ILLEGAL_STATUS_TRANSITION（替代原 wf
     * nop.err.wf.approve.invalid-status），并验证提取激活 per-mutation 运行时路径。
     */
    @Test
    public void testWithdrawApprovalGuardAndExtraction() {
        seedPeriodAndSubjects();
        seedMaterial(M1, "MOVING_AVERAGE");
        seedMaterial(P, null);

        String orderId = seedSubcontractOrder("SUB-WD", bd("30"));

        // 负向守卫：初始 UNSUBMITTED withdrawApproval → ERR_SUBCONTRACT_ILLEGAL_STATUS_TRANSITION
        ApiResponse<?> resp = rpc(mutation, "ErpMfgSubcontractOrder__withdrawApproval", Map.of("id", orderId));
        assertEquals(ErpMfgErrors.ERR_SUBCONTRACT_ILLEGAL_STATUS_TRANSITION.getErrorCode(), resp.getCode(),
                "非 SUBMITTED withdrawApproval 应拒绝（错误码等价）");

        // 正向：submit → SUBMITTED → withdraw → UNSUBMITTED（验证 inline-script 提取激活 per-mutation 运行时路径）
        rpcOk(mutation, "ErpMfgSubcontractOrder__submitForApproval", Map.of("id", orderId));
        assertEquals(ErpMfgConstants.APPROVE_STATUS_SUBMITTED, approveStatusOf(orderId));
        rpcOk(mutation, "ErpMfgSubcontractOrder__withdrawApproval", Map.of("id", orderId));
        assertEquals(ErpMfgConstants.APPROVE_STATUS_UNSUBMITTED, approveStatusOf(orderId),
                "withdrawApproval 后 approveStatus 回到 UNSUBMITTED");
    }

    /**
     * G1（plan 2026-07-31-0744-1-r2-11）：委外加工费过账失败悬挂 posted=false 可观测 + dispatchFailureAlert 触发
     * （P1-MA4-007/010/009(a)/011(b)；R1.16 已落地 Subcontract 告警）。
     *
     * <p>无 mock 确定性失败诱导：seed 账套+科目+告警模板但故意不 seed 会计期间 → SubcontractPostingDispatcher
     * 三段（发料/收货/加工费）GL 过账找不到 OPEN 期间抛异常被 try/catch 吞咽 → 加工费段 posted=false 持续，
     * dispatchFailureAlert 派发 {@code mfg.subcontract-posting-failure} 通知使悬挂对测试可观测，委外单终态不受影响。
     */
    @Test
    public void testPostingFailureLeavesSubcontractPostedFalseAndAlerts() {
        seedAcctSchemaAndSubjectsOnly();
        seedMaterial(M1, "MOVING_AVERAGE");
        seedMaterial(P, null);
        generateIncoming(M1, "PR-SC-FAIL", bd("10"), bd("5"));
        seedNotifyTemplateForSubcontractFailure();

        String orderId = seedSubcontractOrder("SUB-FAIL", bd("50"));
        seedSubcontractLine("9811", orderId, M1, bd("2"));

        setConfig(ErpMfgConstants.CONFIG_SUBCONTRACT_POSTING_ENABLED, "true");
        try {
            rpcOk(mutation, "ErpMfgSubcontractOrder__submitForApproval", Map.of("id", orderId));
            rpcOk(mutation, "ErpMfgSubcontractOrder__approve", Map.of("id", orderId));
            rpcOk(mutation, "ErpMfgSubcontractOrder__issueMaterials",
                    Map.of("subcontractOrderId", orderId, "sourceWarehouseId", WAREHOUSE_ID));
            rpcOk(mutation, "ErpMfgSubcontractOrder__receiveFinished",
                    Map.of("subcontractOrderId", orderId, "receivedQty", bd("1"), "destWarehouseId", WAREHOUSE_ID));
            rpcOk(mutation, "ErpMfgSubcontractOrder__postProcessingFee", Map.of("subcontractOrderId", orderId));

            ErpMfgSubcontractOrder order = daoProvider.daoFor(ErpMfgSubcontractOrder.class).getEntityById(orderId);
            assertEquals(ErpMfgConstants.SUBCONTRACT_STATUS_COMPLETED, order.getDocStatus(),
                    "过账失败不影响委外单终态 COMPLETED");
            assertEquals(false, order.getPosted(), "加工费过账失败 posted=false（业财悬挂窗口对测试可观测）");
            assertTrue(countNotifications(NOTIFY_EVENT_SUBCONTRACT_FAILURE) > 0,
                    "过账失败应派发 mfg.subcontract-posting-failure 告警（dispatchFailureAlert 触发）");
            assertEquals(null, findVoucher("SUB-FAIL-SF", ErpFinBusinessType.SUBCONTRACT_FEE),
                    "过账失败不产生 SUBCONTRACT_FEE 加工费凭证");
        } finally {
            setConfig(ErpMfgConstants.CONFIG_SUBCONTRACT_POSTING_ENABLED, "false");
        }
    }

    /**
     * G2（plan 2026-07-31-0744-1-r2-11）：委外加工费多币种凭证行级断言（闭合 P1-MA3-039 mfg 投影残差）。
     *
     * <p>seed 第 2 币种（functionalCurrency 6501 ≠ 委外单币种 6601）+ exchangeRate=6.5≠ONE。
     * SubcontractPostingDispatcher 三段 event 透传 {@code order.exchangeRate}（:198/232/266），故凭证行
     * {@code exchangeRate=6.5}、{@code currencyId=6601} 多币种维度对测试可观测。
     *
     * <p>P1-MA3-039 残差基线：SubcontractFeeAcctDocProvider.fact 仅 setAmount，未设置 amountSource/amountFunctional
     * （GL 引擎不计算 functional=source×rate，由 Provider 显式传递「方案 A」）→ amountSource==amountFunctional。
     * 本测试锁定当前行为为回归基线（successor Fix 实现折算后本断言转红，强制更新）。
     */
    @Test
    public void testMultiCurrencyFeeVoucherLineBaseline() {
        seedPeriodAndSubjectsFx();
        seedMaterial(M1, "MOVING_AVERAGE");
        seedMaterial(P, null);
        generateIncoming(M1, "PR-SC-FX", bd("10"), bd("5"));

        String orderId = seedSubcontractOrderWithFx("SUB-FX", bd("50"), bd("6.5"));
        seedSubcontractLine("9812", orderId, M1, bd("2"));

        setConfig(ErpMfgConstants.CONFIG_SUBCONTRACT_POSTING_ENABLED, "true");
        try {
            rpcOk(mutation, "ErpMfgSubcontractOrder__submitForApproval", Map.of("id", orderId));
            rpcOk(mutation, "ErpMfgSubcontractOrder__approve", Map.of("id", orderId));
            rpcOk(mutation, "ErpMfgSubcontractOrder__issueMaterials",
                    Map.of("subcontractOrderId", orderId, "sourceWarehouseId", WAREHOUSE_ID));
            rpcOk(mutation, "ErpMfgSubcontractOrder__receiveFinished",
                    Map.of("subcontractOrderId", orderId, "receivedQty", bd("1"), "destWarehouseId", WAREHOUSE_ID));
            rpcOk(mutation, "ErpMfgSubcontractOrder__postProcessingFee", Map.of("subcontractOrderId", orderId));

            ErpFinVoucher feeVoucher = findVoucher("SUB-FX-SF", ErpFinBusinessType.SUBCONTRACT_FEE);
            assertNotNull(feeVoucher, "应生成外币加工费凭证");
            ErpFinVoucherLine drLine = findVoucherLine(feeVoucher.getId(), SUBJECT_SUBCONTRACT);
            assertNotNull(drLine, "借方 委外物资行存在");
            assertEquals(CURRENCY_ID, drLine.getCurrencyId(), "凭证行币种=外币 6601");
            assertEquals(0, bd("6.5").compareTo(drLine.getExchangeRate()),
                    "行汇率=6.5（SubcontractPostingDispatcher 透传 order.exchangeRate）");
            assertEquals(0, bd("50").compareTo(drLine.getAmountSource()), "amountSource=加工费 50");
            assertEquals(0, drLine.getAmountSource().compareTo(drLine.getAmountFunctional()),
                    "P1-MA3-039 基线：Provider 未拆分 amountFunctional → == amountSource（successor Fix）");
        } finally {
            setConfig(ErpMfgConstants.CONFIG_SUBCONTRACT_POSTING_ENABLED, "false");
        }
    }

    private String statusOf(String orderId) {
        ErpMfgSubcontractOrder order = daoProvider.daoFor(ErpMfgSubcontractOrder.class).getEntityById(orderId);
        return order.getDocStatus();
    }

    private String approveStatusOf(String orderId) {
        ErpMfgSubcontractOrder order = daoProvider.daoFor(ErpMfgSubcontractOrder.class).getEntityById(orderId);
        return order.getApproveStatus();
    }

    private void seedPeriodAndSubjects() {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMdAcctSchema> asDao = daoProvider.daoFor(ErpMdAcctSchema.class);
            ErpMdAcctSchema acctSchema = new ErpMdAcctSchema();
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
            period.setCode("2026-07-SC");
            period.setName("2026-07-SC");
            period.setOrgId(ORG_ID);
            period.orm_propValueByName("year", 2026);
            period.orm_propValueByName("month", 7);
            period.setStartDate(LocalDate.of(2026, 7, 1));
            period.setEndDate(LocalDate.of(2026, 7, 31));
            period.orm_propValueByName("status", "OPEN");
            pdao.saveEntity(period);

            seedSubject(SUBJECT_RAW, "原材料", "ASSET", "DEBIT");
            seedSubject(SUBJECT_FINISHED, "库存商品", "ASSET", "DEBIT");
            seedSubject(SUBJECT_SUBCONTRACT, "委外物资", "ASSET", "DEBIT");
            seedSubject(SUBJECT_AP, "应付账款", "LIABILITY", "CREDIT");
        });
    }

    /** G1 失败诱导：seed 账套+科目但故意不 seed 会计期间 → GL 过账找不到 OPEN 期间 → 抛异常被 catch。 */
    private void seedAcctSchemaAndSubjectsOnly() {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMdAcctSchema> asDao = daoProvider.daoFor(ErpMdAcctSchema.class);
            ErpMdAcctSchema acctSchema = new ErpMdAcctSchema();
            acctSchema.orm_propValueByName("id", ACCT_SCHEMA_ID);
            acctSchema.setCode("ACCT-" + ORG_ID);
            acctSchema.setName("账套 " + ORG_ID);
            acctSchema.setOrgId(ORG_ID);
            acctSchema.orm_propValueByName("nature", "FINANCIAL");
            acctSchema.setFunctionalCurrencyId(CURRENCY_ID);
            acctSchema.orm_propValueByName("status", "ACTIVE");
            asDao.saveEntity(acctSchema);

            seedSubject(SUBJECT_RAW, "原材料", "ASSET", "DEBIT");
            seedSubject(SUBJECT_FINISHED, "库存商品", "ASSET", "DEBIT");
            seedSubject(SUBJECT_SUBCONTRACT, "委外物资", "ASSET", "DEBIT");
            seedSubject(SUBJECT_AP, "应付账款", "LIABILITY", "CREDIT");
        });
    }

    private void seedNotifyTemplateForSubcontractFailure() {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpSysNotificationTemplate> dao = daoProvider.daoFor(ErpSysNotificationTemplate.class);
            ErpSysNotificationTemplate t = new ErpSysNotificationTemplate();
            t.orm_propValueByName("id", "7661");
            t.setNotificationType(NOTIFY_EVENT_SUBCONTRACT_FAILURE);
            t.setName("委外过账失败告警");
            t.setChannelSet("IN_APP");
            t.setSubjectTpl("委外过账失败: ${subcontractCode} ${stage}");
            t.setBodyTpl("委外单 ${subcontractCode} ${stage} 段过账失败：${errorCode} ${errorMessage}");
            t.setRecipientResolver("USER_LIST");
            t.setRecipientConfig("{\"userIds\":[\"" + NOTIFY_RECIPIENT + "\"]}");
            t.setMergeWindowSeconds(60);
            t.setMergeStrategy("MERGE_BY_USER_TYPE");
            t.setStatus("ACTIVE");
            dao.saveEntity(t);
        });
    }

    private int countNotifications(String eventType) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("notificationType", eventType));
        return daoProvider.daoFor(ErpSysNotification.class).findAllByQuery(q).size();
    }

    /** G2 多币种：functionalCurrency 6501 ≠ 委外单币种 6601。 */
    private void seedPeriodAndSubjectsFx() {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMdAcctSchema> asDao = daoProvider.daoFor(ErpMdAcctSchema.class);
            ErpMdAcctSchema acctSchema = new ErpMdAcctSchema();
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
            period.setCode("2026-07-SC-FX");
            period.setName("2026-07-SC-FX");
            period.setOrgId(ORG_ID);
            period.orm_propValueByName("year", 2026);
            period.orm_propValueByName("month", 7);
            period.setStartDate(LocalDate.of(2026, 7, 1));
            period.setEndDate(LocalDate.of(2026, 7, 31));
            period.orm_propValueByName("status", "OPEN");
            pdao.saveEntity(period);

            seedSubject(SUBJECT_RAW, "原材料", "ASSET", "DEBIT");
            seedSubject(SUBJECT_FINISHED, "库存商品", "ASSET", "DEBIT");
            seedSubject(SUBJECT_SUBCONTRACT, "委外物资", "ASSET", "DEBIT");
            seedSubject(SUBJECT_AP, "应付账款", "LIABILITY", "CREDIT");
        });
    }

    /** G2 多币种：委外单币种=6601（≠ functional 6501），exchangeRate=rate≠ONE。 */
    private String seedSubcontractOrderWithFx(String code, BigDecimal processingFee, BigDecimal rate) {
        String id = String.valueOf(8700 + Math.abs(code.hashCode() % 500));
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMfgSubcontractOrder> dao = daoProvider.daoFor(ErpMfgSubcontractOrder.class);
            ErpMfgSubcontractOrder order = new ErpMfgSubcontractOrder();
            order.orm_propValueByName("id", id);
            order.setCode(code);
            order.setOrgId(ORG_ID);
            order.setSupplierId(SUPPLIER_ID);
            order.setProductId(P);
            order.setBusinessDate(LocalDate.of(2026, 7, 1));
            order.setCurrencyId(CURRENCY_ID);
            order.setExchangeRate(rate);
            order.setProcessingFee(processingFee);
            order.setTotalAmount(processingFee);
            order.setDocStatus(ErpMfgConstants.SUBCONTRACT_STATUS_DRAFT);
            order.setApproveStatus(ErpMfgConstants.APPROVE_STATUS_UNSUBMITTED);
            order.orm_propValueByName("postedStatus", "DRAFT");
            dao.saveEntity(order);
        });
        return id;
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

    private String seedSubcontractOrder(String code, BigDecimal processingFee) {
        String id = String.valueOf(8700 + Math.abs(code.hashCode() % 500));
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMfgSubcontractOrder> dao = daoProvider.daoFor(ErpMfgSubcontractOrder.class);
            ErpMfgSubcontractOrder order = new ErpMfgSubcontractOrder();
            order.orm_propValueByName("id", id);
            order.setCode(code);
            order.setOrgId(ORG_ID);
            order.setSupplierId(SUPPLIER_ID);
            order.setProductId(P);
            order.setBusinessDate(LocalDate.of(2026, 7, 1));
            order.setCurrencyId(CURRENCY_ID);
            order.setExchangeRate(BigDecimal.ONE);
            order.setProcessingFee(processingFee);
            order.setTotalAmount(processingFee);
            order.setDocStatus(ErpMfgConstants.SUBCONTRACT_STATUS_DRAFT);
            order.setApproveStatus(ErpMfgConstants.APPROVE_STATUS_UNSUBMITTED);
            order.orm_propValueByName("postedStatus", "DRAFT");
            dao.saveEntity(order);
        });
        return id;
    }

    private void seedSubcontractLine(String id, String orderId, String materialId, BigDecimal qty) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMfgSubcontractOrderLine> dao = daoProvider.daoFor(ErpMfgSubcontractOrderLine.class);
            ErpMfgSubcontractOrderLine line = new ErpMfgSubcontractOrderLine();
            line.orm_propValueByName("id", id);
            line.setSubcontractOrderId(orderId);
            line.setLineNo(10);
            line.setMaterialId(materialId);
            line.setUoMId(UOM_ID);
            line.setQuantity(qty);
            dao.saveEntity(line);
        });
    }

    private String seedMrpPlan(String code) {
        String id = String.valueOf(7700 + Math.abs(code.hashCode() % 500));
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMfgMrpPlan> dao = daoProvider.daoFor(ErpMfgMrpPlan.class);
            ErpMfgMrpPlan plan = new ErpMfgMrpPlan();
            plan.orm_propValueByName("id", id);
            plan.setCode(code);
            plan.setOrgId(ORG_ID);
            plan.setBusinessDate(LocalDate.of(2026, 7, 1));
            plan.orm_propValueByName("status", ErpMfgConstants.MRP_STATUS_COMPLETED);
            dao.saveEntity(plan);
        });
        return id;
    }

    private String seedMrpPlanLine(String planId, String materialId, BigDecimal qty) {
        String id = String.valueOf(7800 + (Long.parseLong(planId) + Long.parseLong(materialId)) % 500);
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMfgMrpPlanLine> dao = daoProvider.daoFor(ErpMfgMrpPlanLine.class);
            ErpMfgMrpPlanLine line = new ErpMfgMrpPlanLine();
            line.orm_propValueByName("id", id);
            line.setMrpPlanId(planId);
            line.setMaterialId(materialId);
            line.setUoMId(UOM_ID);
            line.setPlannedQuantity(qty);
            line.orm_propValueByName("grossRequirement", qty);
            line.orm_propValueByName("netRequirement", qty);
            line.setPlannedDate(LocalDate.of(2026, 7, 10));
            line.orm_propValueByName("orderType", ErpMfgConstants.MRP_ORDER_TYPE_SUBCONTRACT_REQUEST);
            line.setIsFirmed(Boolean.FALSE);
            line.orm_propValueByName("lineNo", 10);
            dao.saveEntity(line);
        });
        return id;
    }

    private ErpInvStockMove findMove(String billType, String billCode) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("relatedBillType", billType));
        q.addFilter(eq("relatedBillCode", billCode));
        List<ErpInvStockMove> list = daoProvider.daoFor(ErpInvStockMove.class).findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private ErpInvStockMoveLine findMoveLine(String moveId, String materialId) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("moveId", moveId));
        List<ErpInvStockMoveLine> lines = daoProvider.daoFor(ErpInvStockMoveLine.class).findAllByQuery(q);
        for (ErpInvStockMoveLine l : lines) {
            if (materialId.equals(l.getMaterialId())) {
                return l;
            }
        }
        return lines.isEmpty() ? null : lines.get(0);
    }

    private ErpInvStockBalance findBalance(String materialId, String warehouseId) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("materialId", materialId));
        q.addFilter(eq("warehouseId", warehouseId));
        List<ErpInvStockBalance> list = daoProvider.daoFor(ErpInvStockBalance.class).findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private ErpMfgSubcontractOrder findSubcontractByCode(String code) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("code", code));
        List<ErpMfgSubcontractOrder> list = daoProvider.daoFor(ErpMfgSubcontractOrder.class).findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private ErpFinVoucher findVoucher(String billHeadCode, ErpFinBusinessType type) {
        IEntityDao<ErpFinVoucherBillR> dao = daoProvider.daoFor(ErpFinVoucherBillR.class);
        QueryBean q = new QueryBean();
        q.addFilter(and(eq("billCode", billHeadCode), eq("businessType", type.name())));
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

    private ApiResponse<?> rpc(io.nop.graphql.core.ast.GraphQLOperationType op, String action, Map<String, Object> args) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(op, action, ApiRequest.build(args));
        return graphQLEngine.executeRpc(ctx);
    }

    private void rpcOk(io.nop.graphql.core.ast.GraphQLOperationType op, String action, Map<String, Object> args) {
        ApiResponse<?> resp = rpc(op, action, args);
        assertEquals(0, resp.getStatus(), action + " 应成功: " + resp);
    }

    private void setConfig(String key, String value) {
        io.nop.api.core.config.AppConfig.getConfigProvider().assignConfigValue(key, value);
    }

    private static BigDecimal bd(String v) {
        return new BigDecimal(v);
    }
}
