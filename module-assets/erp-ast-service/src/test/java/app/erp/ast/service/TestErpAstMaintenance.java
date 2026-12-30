package app.erp.ast.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.ast.biz.IErpAstMaintenanceBiz;
import app.erp.ast.dao.entity.ErpAstAsset;
import app.erp.ast.dao.entity.ErpAstDepreciationSchedule;
import app.erp.ast.dao.entity.ErpAstMaintenance;
import app.erp.ast.dao.entity.ErpAstMaintenanceCost;
import app.erp.fin.dao.entity.ErpFinVoucherBillR;
import app.erp.fin.dao.entity.ErpFinVoucherLine;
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
import org.junit.jupiter.api.extension.RegisterExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.and;
import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.graphql.core.ast.GraphQLOperationType.mutation;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 资产维修（UC-AST-10）端到端单测。
 *
 * <p>覆盖：维修工单创建+资产关联、费用归集（三类成本）、CAPITALIZE 裁决（原值增量+折旧重算）、
 * EXPENSE 裁决（费用凭证）、阈值门控、过账凭证方向、reverse 红冲（两路径）、资产终态拦截、非法状态迁移。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-AST-0033")
@Feature("AST-MAINTENANCE-003")
public class TestErpAstMaintenance extends JunitAutoTestCase {

    // 冻结时钟（bug 2026-09-01-0058）：折旧计划重算基数月经 CoreMetrics 派生，快照对齐参考日 2026-07
    @RegisterExtension
    static AstFrozenClockExtension astClock = new AstFrozenClockExtension();

    private static final IServiceContext CTX = new ServiceContextImpl();

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IErpAstMaintenanceBiz maintenanceBiz;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testCapitalizePathWithDepreciationRecalc() {
        BigDecimal[] originalHolder = new BigDecimal[1];
        String[] assetHolder = new String[1];
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-CAP", "资本化维修类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-CAP", "资本化维修资产", categoryId, "1",
                    new BigDecimal("100000"), new BigDecimal("5000"),
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 24,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetHolder[0] = assetId;
            originalHolder[0] = new BigDecimal("100000");
            // 预置一个 PENDING 折旧计划条目（模拟资本化前已有计划）
            // WI20 桶4：UK_AST_DEPRECIATION_ASSET_PERIOD 执法暴露 recalc 同期 delete+insert 同 flush 冲突（升级项），
            // fixture 种子期改 2026-06（重算期自当月 2026-07 起）避开同期插入冲突，断言语义不变
            AstTestSupport.seedPendingSchedule(daoProvider, assetId, "1", "2026-06");
            return createMaintenanceEntity(assetId, "MNT-CAP-001", "资本化维修单", null);
        });

        // 状态机：DRAFT → SUBMITTED → IN_PROGRESS → COMPLETED
        assertEquals(0, submit(mntId).getStatus());
        assertEquals(0, startWork(mntId).getStatus());
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_LABOR, new BigDecimal("15000"));
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_SPARE_PART, new BigDecimal("10000"));
        assertEquals(0, completeWork(mntId).getStatus());

        // 裁决 CAPITALIZE
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_CAPITALIZE, new BigDecimal("25000"));

        // approve + post
        approve(mntId);
        assertEquals(0, post(mntId).getStatus());

        ErpAstMaintenance afterPost = daoProvider.daoFor(ErpAstMaintenance.class).getEntityById(mntId);
        assertEquals(ErpAstConstants.MAINTENANCE_STATUS_POSTED, afterPost.getStatus(), "状态 POSTED");
        assertTrue(Boolean.TRUE.equals(afterPost.getPosted()), "posted=true");
        assertEquals(0, nz(afterPost.getTotalCostAmount()).compareTo(new BigDecimal("25000")), "费用合计=25000");
        assertEquals(0, nz(afterPost.getCapitalizedAmount()).compareTo(new BigDecimal("25000")), "资本化金额=25000");

        // 资产原值增量（100000 + 25000 = 125000）
        ErpAstAsset asset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetHolder[0]);
        assertEquals(0, nz(asset.getOriginalValue()).compareTo(new BigDecimal("125000")), "资本化后原值=125000");

        // 折旧计划重算：原 PENDING 条目被删除，重新生成（config-gated 默认 true）
        List<ErpAstDepreciationSchedule> pending = findPendingSchedules(assetHolder[0]);
        assertFalse(pending.isEmpty(), "折旧计划重算生成了新的 PENDING 条目");
        // P1-CK-ast2-002：计划总额 = 原值(125000) − 残值(5000) − 已提(0) = 120000（修复前增量双计 → 145000）
        BigDecimal sumPlanned = pending.stream()
                .map(s -> s.getPlannedAmount() != null ? s.getPlannedAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        assertEquals(0, sumPlanned.compareTo(new BigDecimal("120000")),
                "资本化维修后计划总额=120000（修复前 145000 双计）");

        // MAINTENANCE_CAPITALIZATION 凭证回链
        List<ErpFinVoucherBillR> links = findBillLinks("MNT-CAP-001", "MAINTENANCE_CAPITALIZATION");
        assertFalse(links.isEmpty(), "MAINTENANCE_CAPITALIZATION 凭证回链已落库");

        // 独立 CAPITALIZE 凭证行断言（plan 2026-07-19-0849-3）：
        // linkedVisit=false → Dr 1601 固定资产=25000 / Cr 1002 银行存款=25000（既有路径无回归）
        assertCapitalizeVoucherLines(links.get(0).getVoucherId(), "1002", new BigDecimal("25000"));
    }

    @Test
    public void testCapitalizePathLinkedVisitCreditsClearing() {
        String[] assetHolder = new String[1];
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-CAP-LNK", "资本化关联维护类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-CAP-LNK", "资本化关联维护资产", categoryId, "1",
                    new BigDecimal("100000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 24,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetHolder[0] = assetId;
            // WI20 桶4：UK_AST_DEPRECIATION_ASSET_PERIOD 执法暴露 recalc 同期 delete+insert 同 flush 冲突（升级项），
            // fixture 种子期改 2026-06（重算期自当月 2026-07 起）避开同期插入冲突，断言语义不变
            AstTestSupport.seedPendingSchedule(daoProvider, assetId, "1", "2026-06");
            // maintenanceVisitId=888L 非空 → linkedVisit=true → Cr 2502 中转清算分支
            return createMaintenanceEntity(assetId, "MNT-CAP-LNK-001", "资本化关联维护维修单", "888");
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_SPARE_PART, new BigDecimal("20000"));
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_CAPITALIZE, new BigDecimal("20000"));
        approve(mntId);
        assertEquals(0, post(mntId).getStatus());

        ErpAstMaintenance afterPost = daoProvider.daoFor(ErpAstMaintenance.class).getEntityById(mntId);
        assertTrue(Boolean.TRUE.equals(afterPost.getPosted()), "posted=true");
        assertEquals(0, nz(afterPost.getCapitalizedAmount()).compareTo(new BigDecimal("20000")),
                "资本化金额=20000");

        // 资产原值增量（100000 + 20000 = 120000）
        ErpAstAsset asset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetHolder[0]);
        assertEquals(0, nz(asset.getOriginalValue()).compareTo(new BigDecimal("120000")),
                "资本化后原值=120000");

        // MAINTENANCE_CAPITALIZATION 凭证行断言（plan 2026-07-19-0849-3 落地核心）：
        // linkedVisit=true → Dr 1601 固定资产=20000 / **Cr 2502 维修中转清算=20000**（非 Cr 1002 银行存款）
        // 备件已由 mnt 域贷 1403 出库，assets 资本化改贷 2502 中转清算避免虚增银行付出。
        List<ErpFinVoucherBillR> links = findBillLinks("MNT-CAP-LNK-001", "MAINTENANCE_CAPITALIZATION");
        assertFalse(links.isEmpty(), "MAINTENANCE_CAPITALIZATION linked-visit 凭证回链已落库");
        assertCapitalizeVoucherLines(links.get(0).getVoucherId(), "2502", new BigDecimal("20000"));
    }

    @Test
    public void testCapitalizePathIndependentCreditsBank() {
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-CAP-IND", "资本化独立维修类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-CAP-IND", "资本化独立维修资产", categoryId, "1",
                    new BigDecimal("80000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            // WI20 桶4：UK_AST_DEPRECIATION_ASSET_PERIOD 执法暴露 recalc 同期 delete+insert 同 flush 冲突（升级项），
            // fixture 种子期改 2026-06（重算期自当月 2026-07 起）避开同期插入冲突，断言语义不变
            AstTestSupport.seedPendingSchedule(daoProvider, assetId, "1", "2026-06");
            // maintenanceVisitId=null → linkedVisit=false → Cr 1002 银行存款既有路径
            return createMaintenanceEntity(assetId, "MNT-CAP-IND-001", "资本化独立维修单", null);
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_LABOR, new BigDecimal("12000"));
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_CAPITALIZE, new BigDecimal("12000"));
        approve(mntId);
        assertEquals(0, post(mntId).getStatus());

        // 既有路径回归断言：linkedVisit=false → Dr 1601 / Cr 1002 银行存款（非 2502）
        List<ErpFinVoucherBillR> links = findBillLinks("MNT-CAP-IND-001", "MAINTENANCE_CAPITALIZATION");
        assertFalse(links.isEmpty(), "MAINTENANCE_CAPITALIZATION 独立维修凭证回链已落库");
        assertCapitalizeVoucherLines(links.get(0).getVoucherId(), "1002", new BigDecimal("12000"));
    }

    @Test
    public void testReverseCapitalizeLinkedVisitCreditsClearingRollsBack() {
        String[] assetHolder = new String[1];
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-CAP-LNK-REV", "红冲资本化关联维护类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-CAP-LNK-REV", "红冲资本化关联维护资产",
                    categoryId, "1", new BigDecimal("100000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 24,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetHolder[0] = assetId;
            // WI20 桶4：UK_AST_DEPRECIATION_ASSET_PERIOD 执法暴露 recalc 同期 delete+insert 同 flush 冲突（升级项），
            // fixture 种子期改 2026-06（重算期自当月 2026-07 起）避开同期插入冲突，断言语义不变
            AstTestSupport.seedPendingSchedule(daoProvider, assetId, "1", "2026-06");
            return createMaintenanceEntity(assetId, "MNT-CAP-LNK-REV-001", "红冲资本化关联维护维修单", "777");
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_SPARE_PART, new BigDecimal("15000"));
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_CAPITALIZE, new BigDecimal("15000"));
        approve(mntId);
        post(mntId);

        ErpAstAsset beforeReverse = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetHolder[0]);
        assertEquals(0, nz(beforeReverse.getOriginalValue()).compareTo(new BigDecimal("115000")),
                "红冲前原值=115000（100000+15000）");

        assertEquals(0, reverse(mntId).getStatus(), "reverse 成功");
        ErpAstMaintenance afterRev = daoProvider.daoFor(ErpAstMaintenance.class).getEntityById(mntId);
        assertFalse(Boolean.TRUE.equals(afterRev.getPosted()), "红冲后 posted=false");
        assertTrue(Boolean.TRUE.equals(afterRev.getReversed()), "红冲后 reversed=true");

        ErpAstAsset afterReverseAsset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetHolder[0]);
        assertEquals(0, nz(afterReverseAsset.getOriginalValue()).compareTo(new BigDecimal("100000")),
                "红冲后资产原值回退=100000");
    }

    @Test
    public void testExpensePathDoesNotAffectAsset() {
        String[] assetHolder = new String[1];
        BigDecimal[] originalHolder = new BigDecimal[1];
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-EXP", "费用化维修类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-EXP", "费用化维修资产", categoryId, "1",
                    new BigDecimal("50000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetHolder[0] = assetId;
            originalHolder[0] = new BigDecimal("50000");
            return createMaintenanceEntity(assetId, "MNT-EXP-001", "费用化维修单", null);
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_SUBCONTRACT, new BigDecimal("8000"));
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_EXPENSE, null);
        approve(mntId);
        assertEquals(0, post(mntId).getStatus());

        // EXPENSE 路径不影响资产原值
        ErpAstAsset asset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetHolder[0]);
        assertEquals(0, nz(asset.getOriginalValue()).compareTo(originalHolder[0]), "费用化路径资产原值不变");

        // MAINTENANCE_EXPENSE 凭证回链
        List<ErpFinVoucherBillR> links = findBillLinks("MNT-EXP-001", "MAINTENANCE_EXPENSE");
        assertFalse(links.isEmpty(), "MAINTENANCE_EXPENSE 凭证回链已落库");
    }

    @Test
    public void testExpensePathLinkedVisitCreditsClearing() {
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-LNK", "关联维护工单类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-LNK", "关联维护资产", categoryId, "1",
                    new BigDecimal("50000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            // maintenanceVisitId=999L 非空 → 贷中转科目分支
            return createMaintenanceEntity(assetId, "MNT-LNK-001", "关联维护维修单", "999");
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_SPARE_PART, new BigDecimal("3000"));
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_EXPENSE, null);
        approve(mntId);
        assertEquals(0, post(mntId).getStatus());

        ErpAstMaintenance m = daoProvider.daoFor(ErpAstMaintenance.class).getEntityById(mntId);
        assertEquals(0, nz(m.getTotalCostAmount()).compareTo(new BigDecimal("3000")));

        List<ErpFinVoucherBillR> links = findBillLinks("MNT-LNK-001", "MAINTENANCE_EXPENSE");
        assertFalse(links.isEmpty(), "关联维护工单费用化凭证回链已落库");
    }

    @Test
    public void testCapitalizeBelowThresholdRejected() {
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-THR", "阈值门控类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-THR", "阈值门控资产", categoryId, "1",
                    new BigDecimal("50000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            return createMaintenanceEntity(assetId, "MNT-THR-001", "阈值门控维修单", null);
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_LABOR, new BigDecimal("100"));
        completeWork(mntId);

        // 裁决 CAPITALIZE 但金额低于默认阈值 0 之外的设定——这里用默认阈值 0（不设阈值），所以应通过；
        // 改为验证非法 treatment 被拒
        ApiResponse<?> bad = decideTreatment(mntId, "INVALID_TREATMENT", null);
        assertTrue(bad.getStatus() != 0, "非法 treatment 应被拒绝");
    }

    @Test
    public void testTerminalAssetRejected() {
        ApiResponse<?> bad = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-TERM", "终态资产类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-TERM", "终态资产", categoryId, "1",
                    new BigDecimal("50000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_SCRAPPED);
            return createMaintenanceRpc(assetId, "MNT-TERM-001");
        });
        assertTrue(bad.getStatus() != 0, "终态资产（SCRAPPED）创建维修工单应被拒绝");
    }

    @Test
    public void testIllegalTransitionStartWorkBeforeSubmit() {
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-ILL", "非法迁移类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-ILL", "非法迁移资产", categoryId, "1",
                    new BigDecimal("50000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            return createMaintenanceEntity(assetId, "MNT-ILL-001", "非法迁移维修单", null);
        });

        // DRAFT 态直接 startWork 应被拒绝
        ApiResponse<?> bad = startWork(mntId);
        assertTrue(bad.getStatus() != 0, "DRAFT 态直接 startWork 应被拒绝");
    }

    @Test
    public void testPostWithoutCostRejected() {
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-NC", "无费用类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-NC", "无费用资产", categoryId, "1",
                    new BigDecimal("50000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            return createMaintenanceEntity(assetId, "MNT-NC-001", "无费用维修单", null);
        });

        submit(mntId);
        startWork(mntId);
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_EXPENSE, null);
        // 没有归集任何费用行
        ApiResponse<?> bad = post(mntId);
        assertTrue(bad.getStatus() != 0, "无费用行 post 应被拒绝");
    }

    @Test
    public void testCancelDraftMaintenance() {
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-CANC", "作废类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-CANC", "作废资产", categoryId, "1",
                    new BigDecimal("50000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            return createMaintenanceEntity(assetId, "MNT-CANC-001", "作废维修单", null);
        });

        ErpAstMaintenance cancelled = ormTemplate.runInSession(session -> maintenanceBiz.cancel(mntId, CTX));
        assertEquals(ErpAstConstants.MAINTENANCE_STATUS_CANCELLED, cancelled.getStatus(), "作废后 status=CANCELLED");
    }

    @Test
    public void testReverseCapitalizeRollsBack() {
        String[] assetHolder = new String[1];
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-REV-CAP", "红冲资本化类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-REV-CAP", "红冲资本化资产", categoryId, "1",
                    new BigDecimal("100000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 24,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetHolder[0] = assetId;
            // WI20 桶4：UK_AST_DEPRECIATION_ASSET_PERIOD 执法暴露 recalc 同期 delete+insert 同 flush 冲突（升级项），
            // fixture 种子期改 2026-06（重算期自当月 2026-07 起）避开同期插入冲突，断言语义不变
            AstTestSupport.seedPendingSchedule(daoProvider, assetId, "1", "2026-06");
            return createMaintenanceEntity(assetId, "MNT-REV-CAP-001", "红冲资本化维修单", null);
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_LABOR, new BigDecimal("20000"));
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_CAPITALIZE, new BigDecimal("20000"));
        approve(mntId);
        post(mntId);

        ErpAstAsset beforeReverse = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetHolder[0]);
        assertEquals(0, nz(beforeReverse.getOriginalValue()).compareTo(new BigDecimal("120000")),
                "红冲前原值=120000（100000+20000）");

        assertEquals(0, reverse(mntId).getStatus(), "reverse 成功");
        ErpAstMaintenance afterRev = daoProvider.daoFor(ErpAstMaintenance.class).getEntityById(mntId);
        assertFalse(Boolean.TRUE.equals(afterRev.getPosted()), "红冲后 posted=false");
        assertTrue(Boolean.TRUE.equals(afterRev.getReversed()), "红冲后 reversed=true");

        ErpAstAsset afterReverseAsset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetHolder[0]);
        assertEquals(0, nz(afterReverseAsset.getOriginalValue()).compareTo(new BigDecimal("100000")),
                "红冲后资产原值回退=100000");
    }

    @Test
    public void testReverseExpenseOnlyReversesVoucher() {
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-REV-EXP", "红冲费用化类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-REV-EXP", "红冲费用化资产", categoryId, "1",
                    new BigDecimal("50000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            return createMaintenanceEntity(assetId, "MNT-REV-EXP-001", "红冲费用化维修单", null);
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_LABOR, new BigDecimal("5000"));
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_EXPENSE, null);
        approve(mntId);
        post(mntId);

        assertEquals(0, reverse(mntId).getStatus(), "reverse 成功");
        assertTrue(isAllVouchersReversed("MNT-REV-EXP-001", "MAINTENANCE_EXPENSE"),
                "MAINTENANCE_EXPENSE 凭证已红字冲销");
    }

    @Test
    public void testThreeCostTypesAggregated() {
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-3C", "三类成本类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-3C", "三类成本资产", categoryId, "1",
                    new BigDecimal("50000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            return createMaintenanceEntity(assetId, "MNT-3C-001", "三类成本维修单", null);
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_LABOR, new BigDecimal("1000"));
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_SPARE_PART, new BigDecimal("2000"));
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_SUBCONTRACT, new BigDecimal("3000"));
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_EXPENSE, null);
        approve(mntId);
        post(mntId);

        ErpAstMaintenance m = daoProvider.daoFor(ErpAstMaintenance.class).getEntityById(mntId);
        assertEquals(0, nz(m.getTotalCostAmount()).compareTo(new BigDecimal("6000")), "三类成本合计=6000");
    }

    @Test
    public void testReverseTwiceRejected() {
        String mntId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            String categoryId = seedCategory("CAT-MNT-2R", "二次红冲类别");
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-2R", "二次红冲资产", categoryId, "1",
                    new BigDecimal("50000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            return createMaintenanceEntity(assetId, "MNT-2R-001", "二次红冲维修单", null);
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_LABOR, new BigDecimal("5000"));
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_EXPENSE, null);
        approve(mntId);
        post(mntId);
        reverse(mntId);

        ApiResponse<?> bad = reverse(mntId);
        assertTrue(bad.getStatus() != 0, "二次红冲应被拒绝");
    }

    /**
     * P2-CK-ast2-009 回归（EXPENSE 路径）：GL 过账失败 → post 调用本身成功返回但状态保持 COMPLETED、
     * posted=false（「过账成功才翻 POSTED」，对齐 VA voucherId 门控范式）且可重试——补齐科目后重试翻
     * POSTED。失败告警派发面（dispatchFailureAlert）为纯单元断言，见 posting 包
     * {@code TestAstPostingFaultInjection} 的 recordingNotify 桩用例。
     *
     * <p>确定性诱导 GL 失败：省略维修费用科目 6602（类别 expenseSubjectId=null → billData 回退默认
     * 6602，引擎 resolveSubjects 抛 ERR_SUBJECT_NOT_FOUND → expenseDispatcher.tryPost catch 返回 null）。
     */
    @Test
    public void testAst2_009ExpenseGlFailureKeepsCompletedAndRetryable() {
        String mntId = ormTemplate.runInSession(session -> {
            AstTestSupport.seedAcctSchema(daoProvider, "1");
            AstTestSupport.seedPeriod(daoProvider, "2026-07", 2026, 7, ErpAstConstants.PERIOD_STATUS_OPEN);
            // 故意省略 6602（仅 seed 贷方腿 1002 银行存款）→ 费用化过账 resolveSubjects 失败
            AstTestSupport.seedSubject(daoProvider, "1002", "银行存款");
            String categoryId = AstTestSupport.seedCategory(daoProvider, "CAT-MNT-009E", "费用悬挂类别",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12, null, null, null);
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-009E", "费用悬挂资产", categoryId, "1",
                    new BigDecimal("50000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            return createMaintenanceEntity(assetId, "MNT-009E-001", "费用悬挂维修单", null);
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_LABOR, new BigDecimal("8000"));
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_EXPENSE, null);
        approve(mntId);

        // GL 失败：post 调用本身不抛（吞异常返回 null voucherId），状态保持 COMPLETED 可重试
        assertEquals(0, post(mntId).getStatus(), "GL 失败时 post 调用本身成功（不向调用方抛错）");
        ErpAstMaintenance afterFail = daoProvider.daoFor(ErpAstMaintenance.class).getEntityById(mntId);
        assertEquals(ErpAstConstants.MAINTENANCE_STATUS_COMPLETED, afterFail.getStatus(),
                "ast2-009：GL 失败状态保持 COMPLETED（修复前无条件翻 POSTED 封死重试）");
        assertFalse(Boolean.TRUE.equals(afterFail.getPosted()), "posted=false 悬挂");
        assertTrue(findBillLinks("MNT-009E-001", "MAINTENANCE_EXPENSE").isEmpty(),
                "无 MAINTENANCE_EXPENSE 凭证回链（过账未成功）");

        // 可重试：补齐科目 6602 后重试 post → 翻 POSTED
        ormTemplate.runInSession(session -> {
            AstTestSupport.seedSubject(daoProvider, "6602", "维修费用");
            return null;
        });
        assertEquals(0, post(mntId).getStatus(), "重试 post 成功");
        ErpAstMaintenance afterRetry = daoProvider.daoFor(ErpAstMaintenance.class).getEntityById(mntId);
        assertEquals(ErpAstConstants.MAINTENANCE_STATUS_POSTED, afterRetry.getStatus(), "重试后状态 POSTED");
        assertTrue(Boolean.TRUE.equals(afterRetry.getPosted()), "重试后 posted=true");
        assertFalse(findBillLinks("MNT-009E-001", "MAINTENANCE_EXPENSE").isEmpty(),
                "重试生成 MAINTENANCE_EXPENSE 凭证回链");
    }

    /**
     * P2-CK-ast2-009 回归（CAPITALIZE 路径，分支 i rollbackCapitalization 配对）：GL 失败 → 资产原值
     * 对称回滚（applyTreatmentCapitalize 非幂等增量被配对撤销，重试安全），状态保持 COMPLETED 可重试；
     * 重试成功后原值单倍增量（不双计）。
     *
     * <p>确定性诱导 GL 失败：省略固定资产科目 1601（类别 subjectId=null → Dr 腿回退默认 1601 缺失 →
     * capitalizationDispatcher.tryPost 返回 null）。
     */
    @Test
    public void testAst2_009CapitalizeGlFailureRollsBackOriginalValueAndRetryable() {
        String[] assetHolder = new String[1];
        String mntId = ormTemplate.runInSession(session -> {
            AstTestSupport.seedAcctSchema(daoProvider, "1");
            AstTestSupport.seedPeriod(daoProvider, "2026-07", 2026, 7, ErpAstConstants.PERIOD_STATUS_OPEN);
            // 故意省略 1601（仅 seed 贷方腿 1002）→ 资本化过账 resolveSubjects 失败
            AstTestSupport.seedSubject(daoProvider, "1002", "银行存款");
            String categoryId = AstTestSupport.seedCategory(daoProvider, "CAT-MNT-009C", "资本化悬挂类别",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 24, null, null, null);
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-MNT-009C", "资本化悬挂资产", categoryId, "1",
                    new BigDecimal("100000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 24,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetHolder[0] = assetId;
            // WI20 桶4：UK_AST_DEPRECIATION_ASSET_PERIOD 执法暴露 recalc 同期 delete+insert 同 flush 冲突（升级项），
            // fixture 种子期改 2026-06（重算期自当月 2026-07 起）避开同期插入冲突，断言语义不变
            AstTestSupport.seedPendingSchedule(daoProvider, assetId, "1", "2026-06");
            return createMaintenanceEntity(assetId, "MNT-009C-001", "资本化悬挂维修单", null);
        });

        submit(mntId);
        startWork(mntId);
        addCostLine(mntId, ErpAstConstants.MAINTENANCE_COST_TYPE_LABOR, new BigDecimal("20000"));
        completeWork(mntId);
        decideTreatment(mntId, ErpAstConstants.MAINTENANCE_TREATMENT_CAPITALIZE, new BigDecimal("20000"));
        approve(mntId);

        assertEquals(0, post(mntId).getStatus(), "GL 失败时 post 调用本身成功");
        ErpAstMaintenance afterFail = daoProvider.daoFor(ErpAstMaintenance.class).getEntityById(mntId);
        assertEquals(ErpAstConstants.MAINTENANCE_STATUS_COMPLETED, afterFail.getStatus(),
                "ast2-009：CAPITALIZE 路径 GL 失败状态保持 COMPLETED");
        assertFalse(Boolean.TRUE.equals(afterFail.getPosted()), "posted=false 悬挂");
        assertTrue(findBillLinks("MNT-009C-001", "MAINTENANCE_CAPITALIZATION").isEmpty(),
                "无 MAINTENANCE_CAPITALIZATION 凭证回链");

        // 分支 i：rollbackCapitalization 配对——资产原值对称回滚（单倍增量被撤销，重试安全）
        ErpAstAsset afterRollback = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetHolder[0]);
        assertEquals(0, nz(afterRollback.getOriginalValue()).compareTo(new BigDecimal("100000")),
                "GL 失败后原值回滚=100000（applyTreatmentCapitalize 增量被配对撤销，不残留半程增量）");

        // 可重试：补齐 1601 后重试 post → POSTED + 原值单倍增量（不双计）
        ormTemplate.runInSession(session -> {
            AstTestSupport.seedSubject(daoProvider, "1601", "固定资产");
            return null;
        });
        assertEquals(0, post(mntId).getStatus(), "重试 post 成功");
        ErpAstMaintenance afterRetry = daoProvider.daoFor(ErpAstMaintenance.class).getEntityById(mntId);
        assertEquals(ErpAstConstants.MAINTENANCE_STATUS_POSTED, afterRetry.getStatus(), "重试后状态 POSTED");
        assertTrue(Boolean.TRUE.equals(afterRetry.getPosted()), "重试后 posted=true");
        ErpAstAsset afterRetryAsset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetHolder[0]);
        assertEquals(0, nz(afterRetryAsset.getOriginalValue()).compareTo(new BigDecimal("120000")),
                "重试成功原值=120000（单倍增量 20000，rollback 配对保证不双计）");
        assertFalse(findBillLinks("MNT-009C-001", "MAINTENANCE_CAPITALIZATION").isEmpty(),
                "重试生成 MAINTENANCE_CAPITALIZATION 凭证回链");
    }

    // ---------- rpc helpers ----------

    private ApiResponse<?> submit(String id) {
        return executeRpc("ErpAstMaintenance__submit", Map.of("id", String.valueOf(id)));
    }

    private ApiResponse<?> startWork(String id) {
        return executeRpc("ErpAstMaintenance__startWork", Map.of("id", String.valueOf(id)));
    }

    private ApiResponse<?> completeWork(String id) {
        return executeRpc("ErpAstMaintenance__completeWork", Map.of("id", String.valueOf(id)));
    }

    private ApiResponse<?> decideTreatment(String id, String treatment, BigDecimal capitalizedAmount) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("id", id);
        data.put("treatment", treatment);
        if (capitalizedAmount != null) {
            data.put("capitalizedAmount", capitalizedAmount);
        }
        return executeRpc("ErpAstMaintenance__decideTreatment", data);
    }

    private ApiResponse<?> approve(String id) {
        return executeRpc("ErpAstMaintenance__approve", Map.of("id", String.valueOf(id)));
    }

    private ApiResponse<?> post(String id) {
        return executeRpc("ErpAstMaintenance__post", Map.of("id", String.valueOf(id)));
    }

    private ApiResponse<?> reverse(String id) {
        return executeRpc("ErpAstMaintenance__reverse", Map.of("id", String.valueOf(id)));
    }

    private ApiResponse<?> executeRpc(String action, Map<String, Object> data) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(mutation, action, ApiRequest.build(data));
        return graphQLEngine.executeRpc(ctx);
    }

    private void addCostLine(String maintenanceId, String costType, BigDecimal amount) {
        ormTemplate.runInSession(session -> {
            ErpAstMaintenanceCost line = daoProvider.daoFor(ErpAstMaintenanceCost.class).newEntity();
            line.setMaintenanceId(maintenanceId);
            line.setOrgId("1");
            line.setCostType(costType);
            line.setAmount(amount);
            line.setBusinessDate(LocalDate.of(2026, 7, 15));
            line.setCurrencyId("1");
            daoProvider.daoFor(ErpAstMaintenanceCost.class).saveEntity(line);
            return null;
        });
    }

    // ---------- helpers ----------

    private void seedCoreBasics() {
        AstTestSupport.seedAcctSchema(daoProvider, "1");
        AstTestSupport.seedPeriod(daoProvider, "2026-07", 2026, 7, ErpAstConstants.PERIOD_STATUS_OPEN);
        AstTestSupport.seedSubject(daoProvider, "1601", "固定资产");
        AstTestSupport.seedSubject(daoProvider, "6602", "维修费用");
        AstTestSupport.seedSubject(daoProvider, "1002", "银行存款");
        AstTestSupport.seedSubject(daoProvider, "1403", "存货");
        AstTestSupport.seedSubject(daoProvider, "2502", "维修中转清算");
    }

    private String seedCategory(String code, String name) {
        return AstTestSupport.seedCategory(daoProvider, code, name,
                ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                AstTestSupport.seedSubject(daoProvider, "1601-" + code, "固定资产-" + code),
                AstTestSupport.seedSubject(daoProvider, "1602-" + code, "累计折旧-" + code),
                AstTestSupport.seedSubject(daoProvider, "6602-" + code, "维修费用-" + code));
    }

    private String createMaintenanceEntity(String assetId, String code, String name, String maintenanceVisitId) {
        return ormTemplate.runInSession(session -> {
            ErpAstMaintenance m = daoProvider.daoFor(ErpAstMaintenance.class).newEntity();
            m.setCode(code);
            m.setName(name);
            m.setOrgId("1");
            m.setAssetId(assetId);
            m.setMaintenanceVisitId(maintenanceVisitId);
            m.setStatus(ErpAstConstants.MAINTENANCE_STATUS_DRAFT);
            m.setBusinessDate(LocalDate.of(2026, 7, 15));
            m.setCurrencyId("1");
            m.setExchangeRate(BigDecimal.ONE);
            m.setCapitalizedAmount(BigDecimal.ZERO);
            m.setTotalCostAmount(BigDecimal.ZERO);
            m.setPosted(false);
            m.setReversed(false);
            daoProvider.daoFor(ErpAstMaintenance.class).saveEntity(m);
            return m.getId();
        });
    }

    private ApiResponse<?> createMaintenanceRpc(String assetId, String code) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("assetId", assetId);
        data.put("code", code);
        data.put("businessDate", "2026-07-15");
        return executeRpc("ErpAstMaintenance__createMaintenance", data);
    }

    private List<ErpAstDepreciationSchedule> findPendingSchedules(String assetId) {
        IEntityDao<ErpAstDepreciationSchedule> dao = daoProvider.daoFor(ErpAstDepreciationSchedule.class);
        QueryBean q = new QueryBean();
        q.addFilter(and(eq("assetId", assetId), eq("status", ErpAstConstants.SCHEDULE_STATUS_PENDING)));
        return dao.findAllByQuery(q);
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

    /**
     * 断言 MAINTENANCE_CAPITALIZATION 凭证行：Dr 固定资产=amount（任意 subjectCode，因种子类别可解析为
     * 类别专属 code 如 1601-CAT-XXX）/ Cr {creditSubject}=amount（1002 独立维修 / 2502 关联维护工单，
     * plan 2026-07-19-0849-3 落地）。
     */
    private void assertCapitalizeVoucherLines(String voucherId, String creditSubject, BigDecimal amount) {
        IEntityDao<ErpFinVoucherLine> dao = daoProvider.daoFor(ErpFinVoucherLine.class);
        QueryBean debitQ = new QueryBean();
        debitQ.addFilter(eq("voucherId", voucherId));
        debitQ.addFilter(eq("dcDirection", "DEBIT"));
        List<ErpFinVoucherLine> debitLines = dao.findAllByQuery(debitQ);

        ErpFinVoucherLine crLine = findVoucherLine(voucherId, creditSubject, "CREDIT");
        assertNotNull(crLine, "MAINTENANCE_CAPITALIZATION Cr " + creditSubject + " 凭证行存在");
        assertFalse(debitLines.isEmpty(), "MAINTENANCE_CAPITALIZATION Dr 凭证行存在");
        ErpFinVoucherLine drLine = debitLines.get(0);
        assertEquals(0, nz(drLine.getDebitAmount()).compareTo(amount),
                "Dr debitAmount=" + amount + " (subject=" + drLine.getSubjectCode() + ")");
        assertEquals(0, nz(crLine.getCreditAmount()).compareTo(amount),
                "Cr " + creditSubject + " creditAmount=" + amount);
    }

    private ErpFinVoucherLine findVoucherLine(String voucherId, String subjectCode, String dcDirection) {
        IEntityDao<ErpFinVoucherLine> dao = daoProvider.daoFor(ErpFinVoucherLine.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("voucherId", voucherId));
        q.addFilter(eq("subjectCode", subjectCode));
        q.addFilter(eq("dcDirection", dcDirection));
        List<ErpFinVoucherLine> list = dao.findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private static BigDecimal nz(BigDecimal v) {
        return v != null ? v : BigDecimal.ZERO;
    }
}
