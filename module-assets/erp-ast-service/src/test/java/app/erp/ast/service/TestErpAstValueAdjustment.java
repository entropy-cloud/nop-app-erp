package app.erp.ast.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.ast.biz.IErpAstValueAdjustmentBiz;
import app.erp.ast.dao.entity.ErpAstAsset;
import app.erp.ast.dao.entity.ErpAstValueAdjustment;
import app.erp.fin.dao.entity.ErpFinVoucherBillR;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.core.context.IServiceContext;
import io.nop.core.context.ServiceContextImpl;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.graphql.core.IGraphQLExecutionContext;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.and;
import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.graphql.core.ast.GraphQLOperationType.mutation;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 资产价值调整（减值/重估增值/重估减值）审批→过账→净值联动→反向红冲 端到端单测。
 *
 * <p>覆盖：三种调整类型分录 + 净值联动 + 三轴状态机非法迁移 + 反向红冲回退 + 强制审批。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-AST-0039")
@Feature("AST-CARD-005")
@Feature("AST-STATE-004")
public class TestErpAstValueAdjustment extends JunitAutoTestCase {

    private static final IServiceContext CTX = new ServiceContextImpl();

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IErpAstValueAdjustmentBiz adjustmentBiz;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testImpairmentDecreasesNetValue() {
        String[] assetIdHolder = new String[1];
        String adjustmentId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategoryWithSubjects("CAT-IMP", "减值类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-IMP", "减值资产", categoryId, "1",
                    new BigDecimal("12000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetIdHolder[0] = assetId;
            return seedAdjustment("ADJ-IMP-001", assetId, ErpAstConstants.ADJUSTMENT_TYPE_IMPAIRMENT,
                    new BigDecimal("3000"), LocalDate.of(2026, 7, 15));
        });

        assertEquals(0, submitForApproval(adjustmentId).getStatus(), "提交成功");
        assertEquals(0, approve(adjustmentId).getStatus(), "审核成功");
        ErpAstValueAdjustment adjustment = daoProvider.daoFor(ErpAstValueAdjustment.class).getEntityById(adjustmentId);

        assertEquals(ErpAstConstants.APPROVE_STATUS_APPROVED, adjustment.getApproveStatus());
        assertEquals(ErpAstConstants.DOC_STATUS_ACTIVE, adjustment.getDocStatus());
        assertTrue(Boolean.TRUE.equals(adjustment.getPosted()), "减值过账 posted=true");

        ErpAstAsset asset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
        // 净值 12000 - 3000 = 9000
        assertEquals(0, nz(asset.getNetBookValue()).compareTo(new BigDecimal("9000")), "减值后净值=9000");

        assertTrue(!findBillLinks("ADJ-IMP-001", "VALUE_ADJUSTMENT").isEmpty(), "VALUE_ADJUSTMENT 凭证回链已落库");
    }

    /**
     * P1-CK-ast-005 回归：减值金额不得超过账面净值（上限 = NBV − 残值）。
     * 修复前无上限校验——NBV=4500 录减值 10000 → newNbv=−5500 落库，处置 gainLoss 虚高收益进 GL。
     */
    @Test
    public void testImpairmentAmountExceedsNbvRejected() {
        String[] assetIdHolder = new String[1];
        String adjustmentId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategoryWithSubjects("CAT-IMP-OVR", "超限减值类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-IMP-OVR", "超限减值资产", categoryId, "1",
                    new BigDecimal("4500"), new BigDecimal("500"),
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetIdHolder[0] = assetId;
            return seedAdjustment("ADJ-IMP-OVR-001", assetId, ErpAstConstants.ADJUSTMENT_TYPE_IMPAIRMENT,
                    new BigDecimal("10000"), LocalDate.of(2026, 7, 15));
        });

        ApiResponse<?> submitResp = submitForApproval(adjustmentId);
        assertNotEquals(0, submitResp.getStatus(), "超限减值提交应拒绝");
        assertEquals(ErpAstErrors.ERR_ADJUSTMENT_AMOUNT_EXCEEDS_NBV.getErrorCode(), submitResp.getCode(),
                "减值金额 > NBV−残值(4000) 应拒绝（submit 前置校验）");

        ErpAstAsset asset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
        assertEquals(0, nz(asset.getNetBookValue()).compareTo(new BigDecimal("4500")),
                "拒绝后资产净值不变（修复前为负 −5500）");
    }

    @Test
    public void testRevaluationUpIncreasesNetValue() {
        String[] assetIdHolder = new String[1];
        String adjustmentId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategoryWithSubjects("CAT-REV-UP", "重估增值类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-REV-UP", "重估增值资产", categoryId, "1",
                    new BigDecimal("12000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetIdHolder[0] = assetId;
            return seedAdjustment("ADJ-REV-UP-001", assetId, ErpAstConstants.ADJUSTMENT_TYPE_REVALUATION_UP,
                    new BigDecimal("5000"), LocalDate.of(2026, 7, 15));
        });

        assertEquals(0, submitForApproval(adjustmentId).getStatus(), "提交成功");
        assertEquals(0, approve(adjustmentId).getStatus(), "审核成功");
        ErpAstValueAdjustment adjustment = daoProvider.daoFor(ErpAstValueAdjustment.class).getEntityById(adjustmentId);

        assertTrue(Boolean.TRUE.equals(adjustment.getPosted()), "重估增值过账 posted=true");

        ErpAstAsset asset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
        // 净值 12000 + 5000 = 17000
        assertEquals(0, nz(asset.getNetBookValue()).compareTo(new BigDecimal("17000")), "重估增值后净值=17000");
    }

    @Test
    public void testRevaluationDownDecreasesNetValue() {
        String[] assetIdHolder = new String[1];
        String adjustmentId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategoryWithSubjects("CAT-REV-DOWN", "重估减值类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-REV-DOWN", "重估减值资产", categoryId, "1",
                    new BigDecimal("12000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetIdHolder[0] = assetId;
            return seedAdjustment("ADJ-REV-DOWN-001", assetId, ErpAstConstants.ADJUSTMENT_TYPE_REVALUATION_DOWN,
                    new BigDecimal("2000"), LocalDate.of(2026, 7, 15));
        });

        assertEquals(0, submitForApproval(adjustmentId).getStatus(), "提交成功");
        assertEquals(0, approve(adjustmentId).getStatus(), "审核成功");
        ErpAstValueAdjustment adjustment = daoProvider.daoFor(ErpAstValueAdjustment.class).getEntityById(adjustmentId);

        assertTrue(Boolean.TRUE.equals(adjustment.getPosted()), "重估减值过账 posted=true");

        ErpAstAsset asset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
        // 净值 12000 - 2000 = 10000
        assertEquals(0, nz(asset.getNetBookValue()).compareTo(new BigDecimal("10000")), "重估减值后净值=10000");
    }

    @Test
    public void testIllegalTransitionApproveBeforeSubmit() {
        String adjustmentId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategoryWithSubjects("CAT-ILL", "非法迁移类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-ILL", "非法迁移资产", categoryId, "1",
                    new BigDecimal("12000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            return seedAdjustment("ADJ-ILL-001", assetId, ErpAstConstants.ADJUSTMENT_TYPE_IMPAIRMENT,
                    new BigDecimal("1000"), LocalDate.of(2026, 7, 15));
        });

        ApiResponse<?> bad = approve(adjustmentId);
        assertTrue(bad.getStatus() != 0, "未提交直接审核应被拒绝");
    }

    @Test
    public void testCancelDraftAdjustment() {
        String adjustmentId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategoryWithSubjects("CAT-CANC", "作废类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-CANC", "作废资产", categoryId, "1",
                    new BigDecimal("12000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            return seedAdjustment("ADJ-CANC-001", assetId, ErpAstConstants.ADJUSTMENT_TYPE_IMPAIRMENT,
                    new BigDecimal("1000"), LocalDate.of(2026, 7, 15));
        });

        ErpAstValueAdjustment cancelled = ormTemplate.runInSession(session -> adjustmentBiz.cancel(adjustmentId, CTX));
        assertEquals(ErpAstConstants.DOC_STATUS_CANCELLED, cancelled.getDocStatus(), "作废后 docStatus=CANCELLED");
    }

    @Test
    public void testReverseRollsBackNetValue() {
        String[] assetIdHolder = new String[1];
        String adjustmentId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategoryWithSubjects("CAT-REV-IMP", "红冲减值类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-REV-IMP", "红冲减值资产", categoryId, "1",
                    new BigDecimal("12000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetIdHolder[0] = assetId;
            return seedAdjustment("ADJ-REV-IMP-001", assetId, ErpAstConstants.ADJUSTMENT_TYPE_IMPAIRMENT,
                    new BigDecimal("3000"), LocalDate.of(2026, 7, 15));
        });

        assertEquals(0, submitForApproval(adjustmentId).getStatus(), "提交成功");
        assertEquals(0, approve(adjustmentId).getStatus(), "审核成功");
        ErpAstAsset afterApprove = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
        assertEquals(0, nz(afterApprove.getNetBookValue()).compareTo(new BigDecimal("9000")), "减值后净值=9000");

        assertEquals(0, reverseApprove(adjustmentId).getStatus(), "反审核成功");
        ErpAstValueAdjustment reversed = daoProvider.daoFor(ErpAstValueAdjustment.class).getEntityById(adjustmentId);
        assertFalse(Boolean.TRUE.equals(reversed.getPosted()), "红冲后 posted=false");
        assertEquals(ErpAstConstants.APPROVE_STATUS_REJECTED, reversed.getApproveStatus());

        ErpAstAsset afterReverse = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
        assertEquals(0, nz(afterReverse.getNetBookValue()).compareTo(new BigDecimal("12000")), "红冲回退净值=12000");

        assertTrue(isAllVouchersReversed("ADJ-REV-IMP-001", "VALUE_ADJUSTMENT"), "VALUE_ADJUSTMENT 凭证已红字冲销");
    }

    /**
     * F1.2（R1 配对鉴别用例）：凭证失败（posted=false）场景下 reverseApprove 仍无条件回滚 NBV。
     * applyAssetValueChange 已无条件前移（approve 时无论凭证成败 NBV 都已变更），reverse 对称回滚。
     * 场景构造：直种 APPROVED+posted=false 调整单 + 资产净值已减（模拟「价值变更已应用、凭证失败」）。
     */
    @Test
    public void testReverseUnconditionalRollbackWhenPostingFailed() {
        String[] assetIdHolder = new String[1];
        String adjustmentId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategoryWithSubjects("CAT-VA-POSTFAIL", "凭证失败类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-VA-POSTFAIL", "凭证失败资产", categoryId, "1",
                    new BigDecimal("12000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            // 模拟 approve：价值变更已应用（NBV 12000→9000 + 减值准备 +3000），凭证失败 posted=false
            ErpAstAsset asset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetId);
            asset.setNetBookValue(new BigDecimal("9000"));
            asset.setCurrentValue(new BigDecimal("9000"));
            daoProvider.daoFor(ErpAstAsset.class).saveOrUpdateEntity(asset);
            assetIdHolder[0] = assetId;
            return seedAdjustment("ADJ-VA-POSTFAIL-001", assetId, ErpAstConstants.ADJUSTMENT_TYPE_IMPAIRMENT,
                    new BigDecimal("3000"), LocalDate.of(2026, 7, 15));
        });
        // 直种 APPROVED + posted=false（凭证失败态）
        ormTemplate.runInSession(session -> {
            ErpAstValueAdjustment adj = daoProvider.daoFor(ErpAstValueAdjustment.class).getEntityById(adjustmentId);
            adj.setApproveStatus(ErpAstConstants.APPROVE_STATUS_APPROVED);
            adj.setDocStatus("APPROVED");
            adj.setPosted(false);
            daoProvider.daoFor(ErpAstValueAdjustment.class).saveOrUpdateEntity(adj);
            return null;
        });

        assertEquals(0, reverseApprove(adjustmentId).getStatus(), "反审核应成功（posted=false 路径）");
        ErpAstValueAdjustment reversed = daoProvider.daoFor(ErpAstValueAdjustment.class).getEntityById(adjustmentId);
        assertFalse(Boolean.TRUE.equals(reversed.getPosted()), "posted 保持 false");
        assertEquals(ErpAstConstants.APPROVE_STATUS_REJECTED, reversed.getApproveStatus());

        ErpAstAsset afterReverse = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
        assertEquals(0, nz(afterReverse.getNetBookValue()).compareTo(new BigDecimal("12000")),
                "F1.2（R1 配对）：posted=false 时 reverse 仍无条件回滚 NBV 至 12000——修复前该场景净值永久漂移");
    }

    // ---------- rpc helpers ----------

    private ApiResponse<?> submitForApproval(String id) {
        return executeRpc("ErpAstValueAdjustment__submitForApproval", Map.of("id", id));
    }

    private ApiResponse<?> approve(String id) {
        return executeRpc("ErpAstValueAdjustment__approve", Map.of("id", id));
    }

    private ApiResponse<?> reverseApprove(String id) {
        return executeRpc("ErpAstValueAdjustment__reverseApprove", Map.of("id", id));
    }

    private ApiResponse<?> executeRpc(String action, Map<String, Object> data) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(mutation, action, ApiRequest.build(data));
        return graphQLEngine.executeRpc(ctx);
    }

    // ---------- helpers ----------

    private void seedCoreBasics() {
        AstTestSupport.seedAcctSchema(daoProvider, "1");
        AstTestSupport.seedPeriod(daoProvider, "2026-07", 2026, 7, ErpAstConstants.PERIOD_STATUS_OPEN);
        AstTestSupport.seedSubject(daoProvider, "1002", "银行存款");
        AstTestSupport.seedSubject(daoProvider, "6702", "资产减值损失");
        AstTestSupport.seedSubject(daoProvider, "1604", "固定资产减值准备");
        AstTestSupport.seedSubject(daoProvider, "4002", "资本公积");
    }

    private String seedCategoryWithSubjects(String code, String name) {
        return AstTestSupport.seedCategory(daoProvider, code, name,
                ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                AstTestSupport.seedSubject(daoProvider, "1601", "固定资产"),
                AstTestSupport.seedSubject(daoProvider, "1602", "累计折旧"),
                AstTestSupport.seedSubject(daoProvider, "6602", "管理费用"));
    }

    private String seedAdjustment(String code, String assetId, String adjustmentType, BigDecimal amount,
                                LocalDate businessDate) {
        IEntityDao<ErpAstValueAdjustment> dao = daoProvider.daoFor(ErpAstValueAdjustment.class);
        ErpAstValueAdjustment adj = new ErpAstValueAdjustment();
        adj.setCode(code);
        adj.setOrgId("1");
        adj.setAssetId(assetId);
        adj.setAdjustmentType(adjustmentType);
        adj.setAdjustmentAmount(amount);
        adj.setCurrencyId("1");
        adj.setExchangeRate(BigDecimal.ONE);
        adj.setBusinessDate(businessDate);
        adj.setDocStatus(ErpAstConstants.DOC_STATUS_DRAFT);
        adj.setApproveStatus(ErpAstConstants.APPROVE_STATUS_UNSUBMITTED);
        dao.saveEntity(adj);
        return adj.getId();
    }

    private List<ErpFinVoucherBillR> findBillLinks(String billCode, String businessType) {
        IEntityDao<ErpFinVoucherBillR> dao = daoProvider.daoFor(ErpFinVoucherBillR.class);
        QueryBean q = new QueryBean();
        q.addFilter(and(eq("billCode", billCode), eq("businessType", businessType)));
        return dao.findAllByQuery(q);
    }

    private boolean isAllVouchersReversed(String billCode, String businessType) {
        List<ErpFinVoucherBillR> links = findBillLinks(billCode, businessType);
        if (links.isEmpty()) {
            return false;
        }
        IEntityDao<app.erp.fin.dao.entity.ErpFinVoucher> voucherDao =
                daoProvider.daoFor(app.erp.fin.dao.entity.ErpFinVoucher.class);
        for (ErpFinVoucherBillR link : links) {
            app.erp.fin.dao.entity.ErpFinVoucher v = voucherDao.getEntityById(link.getVoucherId());
            if (v != null && !Boolean.TRUE.equals(v.getIsReversed())
                    && (v.getPostingType() == null || "NORMAL".equals(v.getPostingType()))) {
                return false;
            }
        }
        return true;
    }

    private static BigDecimal nz(BigDecimal v) {
        return v != null ? v : BigDecimal.ZERO;
    }
}
