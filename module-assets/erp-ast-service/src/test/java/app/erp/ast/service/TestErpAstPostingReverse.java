package app.erp.ast.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.ast.biz.IErpAstDepreciationScheduleBiz;
import app.erp.ast.dao.entity.ErpAstAsset;
import app.erp.ast.dao.entity.ErpAstAssetCapitalization;
import app.erp.ast.dao.entity.ErpAstAssetCategory;
import app.erp.ast.dao.entity.ErpAstDepreciationSchedule;
import app.erp.ast.dao.entity.ErpAstDisposal;
import app.erp.fin.dao.entity.ErpFinVoucher;
import app.erp.fin.dao.entity.ErpFinVoucherBillR;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.context.ContextProvider;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.core.context.IServiceContext;
import io.nop.core.context.ServiceContextImpl;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.graphql.core.IGraphQLExecutionContext;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.BeforeEach;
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
 * 红字冲减（资本化/折旧/处置）回滚正确性单测（plan Phase 4）。验证已过账单据 reverseApprove/reverseDepreciation：
 * 红字冲销凭证（原凭证 isReversed=true）+ 资产卡片/状态回滚 + posted=false。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-AST-0037")
@Feature("AST-DEPRECIATION-001")
@Feature("AST-STATE-004")
public class TestErpAstPostingReverse extends JunitAutoTestCase {

    private static final IServiceContext CTX = new ServiceContextImpl();

    // WORKFLOW 模式下资产处置 submit 会启动 wf 实例，wf 引擎校验 caller 需 resolved 用户。
    // 用 SYS（id=0）：submit 步骤 owner 解析为 SYS，caller=0 匹配跳过委托校验，避免 NopAuthUser 查询。
    @BeforeEach
    public void setUpWfUser() {
        ContextProvider.getOrCreateContext().setUserId("0");
        ContextProvider.getOrCreateContext().setUserName("SYS");
    }

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IErpAstDepreciationScheduleBiz scheduleBiz;
    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testCapitalizationReverseApproveRollsBack() {
        String capId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            AstTestSupport.seedPeriod(daoProvider, "2026-06", 2026, 6, ErpAstConstants.PERIOD_STATUS_OPEN);
            String fixedAssetSubjectId = AstTestSupport.seedSubject(daoProvider, "1601", "固定资产");
            String categoryId = AstTestSupport.seedCategory(daoProvider, "CAT-REV-CAP", "资本化冲销类别",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12, fixedAssetSubjectId, null, null);
            return seedCapitalization("CAP-REV-001", categoryId,
                    ErpAstConstants.SOURCE_TYPE_DIRECT_PURCHASE, new BigDecimal("12000"),
                    LocalDate.of(2026, 6, 15), "AST-CAP-REV-001");
        });

        submitCap(capId);
        approveCap(capId);
        ErpAstAsset assetBefore = findAsset("AST-CAP-REV-001");
        assertEquals(ErpAstConstants.ASSET_STATUS_IN_SERVICE, assetBefore.getStatus());

        assertEquals(0, reverseApproveCap(capId).getStatus(), "资本化反审核成功");
        ErpAstAssetCapitalization cap = daoProvider.daoFor(ErpAstAssetCapitalization.class).getEntityById(capId);
        assertFalse(Boolean.TRUE.equals(cap.getPosted()), "反审核后 posted=false");
        assertEquals(ErpAstConstants.APPROVE_STATUS_REJECTED, cap.getApproveStatus());

        ErpAstAsset assetAfter = findAsset("AST-CAP-REV-001");
        assertEquals(ErpAstConstants.ASSET_STATUS_DRAFT, assetAfter.getStatus(), "资产状态回滚 DRAFT");
        assertEquals(0, nz(assetAfter.getAccumulatedDepreciation()).compareTo(BigDecimal.ZERO), "累计折旧回滚 0");

        // 折旧计划全部 CANCELLED
        List<ErpAstDepreciationSchedule> schedules = findSchedulesByAsset(assetAfter.getId());
        assertFalse(schedules.isEmpty());
        for (ErpAstDepreciationSchedule s : schedules) {
            assertEquals(ErpAstConstants.SCHEDULE_STATUS_CANCELLED, s.getStatus());
        }
        // CAPITALIZATION 凭证已红冲
        assertTrue(isAllVouchersReversed("CAP-REV-001", "CAPITALIZATION"), "资本化凭证已红字冲销");
    }

    /**
     * G1 posted=false 窗口 reverseApprove 不对称（plan 2026-07-31-0744-2-r2-12 P1-MA4-014(a) / P1-MA2-060）。
     *
     * <p>owner-doc {@code depreciation-and-posting.md §7.2} 标注的 reverseApprove 不对称：posted=false 悬挂窗口
     * （过账失败）下 reverseApprove 仅置业务单据 REJECTED+CANCELLED，资产保持终态 IN_SERVICE、折旧计划保持 PENDING
     * （不回滚、不红冲、不取消计划）——运营须先触发 sweep 重试或手工 reverse 凭证再 reverseApprove。
     *
     * <p>确定性诱导资本化过账 posted=false：seed OPEN 期间 + 信用科目（1002）但省略固定资产科目 1601，
     * 引擎 resolveSubjects 抛 ERR_SUBJECT_NOT_FOUND → CapitalizationPostingDispatcher.tryPost catch → posted=false。
     * 本测试按实际运行时行为断言并锁定为回归基线（不对称是 owner-doc 既定语义，非缺陷）。
     */
    @Test
    public void testCapitalizationReverseApproveOnSuspendedPostedFalseKeepsAssetInService() {
        String capId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            AstTestSupport.seedPeriod(daoProvider, "2026-06", 2026, 6, ErpAstConstants.PERIOD_STATUS_OPEN);
            // 故意省略固定资产科目 1601（仅 seed 信用科目 1002 由 seedCoreBasics 提供），
            // 使资本化过账 resolveSubjects 失败 → posted=false 悬挂。category.subjectId=null → 派发器回退默认 1601 仍缺失。
            String categoryId = AstTestSupport.seedCategory(daoProvider, "CAT-SUSP-CAP", "悬挂资本化类别",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12, null, null, null);
            return seedCapitalization("CAP-SUSP-001", categoryId,
                    ErpAstConstants.SOURCE_TYPE_DIRECT_PURCHASE, new BigDecimal("12000"),
                    LocalDate.of(2026, 6, 15), "AST-CAP-SUSP-001");
        });

        submitCap(capId);
        approveCap(capId);

        // 审核通过建卡（IN_SERVICE），但过账失败 → posted=false 悬挂态
        ErpAstAsset assetBefore = findAsset("AST-CAP-SUSP-001");
        assertEquals(ErpAstConstants.ASSET_STATUS_IN_SERVICE, assetBefore.getStatus(), "审核建卡 IN_SERVICE");
        ErpAstAssetCapitalization capSuspended = daoProvider.daoFor(ErpAstAssetCapitalization.class).getEntityById(capId);
        assertFalse(Boolean.TRUE.equals(capSuspended.getPosted()),
                "过账失败保持 posted=false（悬挂态）");
        assertEquals(ErpAstConstants.APPROVE_STATUS_APPROVED, capSuspended.getApproveStatus());

        // 反审核：posted=false 窗口 → executeReverseApprove 跳过 if(posted) 块，仅置 REJECTED+CANCELLED
        assertEquals(0, reverseApproveCap(capId).getStatus(), "反审核调用本身成功（状态迁移）");
        ErpAstAssetCapitalization cap = daoProvider.daoFor(ErpAstAssetCapitalization.class).getEntityById(capId);
        assertEquals(ErpAstConstants.APPROVE_STATUS_REJECTED, cap.getApproveStatus(), "单据置 REJECTED");
        assertEquals(ErpAstConstants.DOC_STATUS_CANCELLED, cap.getDocStatus(), "单据置 CANCELLED");
        assertFalse(Boolean.TRUE.equals(cap.getPosted()), "posted 仍 false（无凭证可红冲/清除）");

        // 不对称：资产保持终态 IN_SERVICE，未回滚到 DRAFT；累计折旧/净值不变
        ErpAstAsset assetAfter = findAsset("AST-CAP-SUSP-001");
        assertEquals(ErpAstConstants.ASSET_STATUS_IN_SERVICE, assetAfter.getStatus(),
                "不对称：悬挂态 reverseApprove 不回滚资产状态（保持 IN_SERVICE，非 DRAFT）");
        assertEquals(0, nz(assetAfter.getAccumulatedDepreciation()).compareTo(BigDecimal.ZERO),
                "资产累计折旧不变（未回滚）");
        assertEquals(0, nz(assetAfter.getNetBookValue()).compareTo(new BigDecimal("12000")),
                "资产净值不变=原值（未回滚）");

        // 不对称：折旧计划保持 PENDING，未被取消（posted=false 路径不调 cancelSchedules）
        List<ErpAstDepreciationSchedule> schedules = findSchedulesByAsset(assetAfter.getId());
        assertFalse(schedules.isEmpty(), "审核期已生成折旧计划");
        for (ErpAstDepreciationSchedule s : schedules) {
            assertEquals(ErpAstConstants.SCHEDULE_STATUS_PENDING, s.getStatus(),
                    "不对称：悬挂态 reverseApprove 不取消折旧计划（保持 PENDING，非 CANCELLED）");
        }
        // 无凭证可红冲：悬挂态本就 posted=false，不产生 CAPITALIZATION 业财回链
        assertTrue(findBillLinks("CAP-SUSP-001", "CAPITALIZATION").isEmpty(),
                "悬挂态无过账凭证/业财回链");
    }

    @Test
    public void testDepreciationReverseRollsBackAssetCard() {
        String assetId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            AstTestSupport.seedPeriod(daoProvider, "2026-07", 2026, 7, ErpAstConstants.PERIOD_STATUS_OPEN);
            String categoryId = AstTestSupport.seedCategory(daoProvider, "CAT-REV-DEP", "折旧冲销类别",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12, null,
                    AstTestSupport.seedSubject(daoProvider, "1602", "累计折旧"),
                    AstTestSupport.seedSubject(daoProvider, "6602", "管理费用"));
            return AstTestSupport.seedAsset(daoProvider, "AST-REV-DEP", "折旧冲销资产", categoryId, "1",
                    new BigDecimal("12000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
        });

        ormTemplate.runInSession(() -> scheduleBiz.executeDepreciation(assetId, "2026-07", CTX));
        ErpAstAsset afterExec = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetId);
        assertEquals(0, nz(afterExec.getAccumulatedDepreciation()).compareTo(new BigDecimal("1000")), "执行后累计=1000");

        ErpAstDepreciationSchedule reversed = ormTemplate.runInSession(session -> scheduleBiz.reverseDepreciation(assetId, "2026-07", CTX));
        assertEquals(ErpAstConstants.SCHEDULE_STATUS_REVERSED, reversed.getStatus(), "计划条目 REVERSED");
        assertFalse(Boolean.TRUE.equals(reversed.getPosted()), "posted=false");

        ErpAstAsset afterReverse = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetId);
        assertEquals(0, nz(afterReverse.getAccumulatedDepreciation()).compareTo(BigDecimal.ZERO), "回滚后累计折旧=0");
        assertEquals(0, nz(afterReverse.getNetBookValue()).compareTo(new BigDecimal("12000")), "回滚后净值=原值");
        assertTrue(isAllVouchersReversed("AST-REV-DEP#2026-07", "DEPRECIATION"), "折旧凭证已红字冲销");
    }

    @Test
    public void testDisposalReverseApproveRestoresAsset() {
        String[] assetIdHolder = new String[1];
        String disposalId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            AstTestSupport.seedPeriod(daoProvider, "2026-07", 2026, 7, ErpAstConstants.PERIOD_STATUS_OPEN);
            String gainLossSubjectId = AstTestSupport.seedSubject(daoProvider, "6711", "营业外支出");
            String categoryId = AstTestSupport.seedCategory(daoProvider, "CAT-REV-DISP", "处置冲销类别",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    AstTestSupport.seedSubject(daoProvider, "1601", "固定资产"),
                    AstTestSupport.seedSubject(daoProvider, "1602", "累计折旧"),
                    AstTestSupport.seedSubject(daoProvider, "6602", "管理费用"));
            daoProvider.daoFor(ErpAstAssetCategory.class).getEntityById(categoryId)
                    .setDisposalGainLossSubjectId(gainLossSubjectId);
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-REV-DISP", "处置冲销资产", categoryId, "1",
                    new BigDecimal("12000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetIdHolder[0] = assetId;
            AstTestSupport.seedPendingSchedule(daoProvider, assetId, "1", "2026-08");
            return seedDisposal("DISP-REV-001", assetId, ErpAstConstants.DISPOSAL_TYPE_SCRAPPED,
                    BigDecimal.ZERO, LocalDate.of(2026, 7, 15));
        });

        submitDisposal(disposalId);
        approveDisposal(disposalId);
        ErpAstAsset scrapped = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
        assertEquals(ErpAstConstants.ASSET_STATUS_SCRAPPED, scrapped.getStatus());

        assertEquals(0, reverseApproveDisposal(disposalId).getStatus(), "处置反审核成功");
        ErpAstDisposal disposal = daoProvider.daoFor(ErpAstDisposal.class).getEntityById(disposalId);
        assertFalse(Boolean.TRUE.equals(disposal.getPosted()), "处置反审核后 posted=false");
        assertEquals(ErpAstConstants.APPROVE_STATUS_REJECTED, disposal.getApproveStatus());

        ErpAstAsset restored = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
        assertEquals(ErpAstConstants.ASSET_STATUS_IN_SERVICE, restored.getStatus(), "资产状态恢复 IN_SERVICE");
        // CANCELLED 折旧计划恢复 PENDING
        List<ErpAstDepreciationSchedule> schedules = findSchedulesByAsset(assetIdHolder[0]);
        for (ErpAstDepreciationSchedule s : schedules) {
            assertEquals(ErpAstConstants.SCHEDULE_STATUS_PENDING, s.getStatus(), "折旧计划恢复 PENDING");
        }
        assertTrue(isAllVouchersReversed("DISP-REV-001", "DISPOSAL"), "处置凭证已红字冲销");
    }

    /**
     * P2-CK-ast-008 回归（资本化链）：不可逆态资产（SCRAPPED）下 reverseApprove——资产状态守卫必须先于
     * GL 红冲（postingDispatcher.reverse REQUIRES_NEW）执行。修复前 reverse 先提交红冲而单据侧守卫回滚，
     * GL 凭证孤儿；修复后守卫失败时凭证不被红冲、单据 posted 保持 true、资产终态不被触碰。
     */
    @Test
    public void testAst008CapReverseGuardPrecedesGlReversal() {
        String[] capAssetHolder = new String[1];
        String capId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            AstTestSupport.seedPeriod(daoProvider, "2026-06", 2026, 6, ErpAstConstants.PERIOD_STATUS_OPEN);
            AstTestSupport.seedPeriod(daoProvider, "2026-07", 2026, 7, ErpAstConstants.PERIOD_STATUS_OPEN);
            String gainLossSubjectId = AstTestSupport.seedSubject(daoProvider, "6711", "营业外支出");
            String categoryId = AstTestSupport.seedCategory(daoProvider, "CAT-AST008-CAP", "反审核守卫类别",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    AstTestSupport.seedSubject(daoProvider, "1601", "固定资产"),
                    AstTestSupport.seedSubject(daoProvider, "1602", "累计折旧"),
                    AstTestSupport.seedSubject(daoProvider, "6602", "管理费用"));
            daoProvider.daoFor(ErpAstAssetCategory.class).getEntityById(categoryId)
                    .setDisposalGainLossSubjectId(gainLossSubjectId);
            return seedCapitalization("CAP-AST008-001", categoryId,
                    ErpAstConstants.SOURCE_TYPE_DIRECT_PURCHASE, new BigDecimal("12000"),
                    LocalDate.of(2026, 6, 15), "AST-AST008-001");
        });

        submitCap(capId);
        approveCap(capId);
        ErpAstAsset capAsset = findAsset("AST-AST008-001");
        capAssetHolder[0] = capAsset.getId();
        assertEquals(ErpAstConstants.ASSET_STATUS_IN_SERVICE, capAsset.getStatus(), "资本化建卡 IN_SERVICE");

        // 资产经独立处置链进入不可逆终态 SCRAPPED（资本化单保持 posted=true 不受影响）
        String disposalId = ormTemplate.runInSession(session -> seedDisposal("DISP-AST008-001", capAsset.getId(),
                ErpAstConstants.DISPOSAL_TYPE_SCRAPPED, BigDecimal.ZERO, LocalDate.of(2026, 7, 15)));
        submitDisposal(disposalId);
        approveDisposal(disposalId);
        assertEquals(ErpAstConstants.ASSET_STATUS_SCRAPPED,
                daoProvider.daoFor(ErpAstAsset.class).getEntityById(capAsset.getId()).getStatus(),
                "处置链资产已 SCRAPPED（不可逆态）");
        assertTrue(Boolean.TRUE.equals(
                daoProvider.daoFor(ErpAstAssetCapitalization.class).getEntityById(capId).getPosted()),
                "资本化单仍 posted=true");

        // 反审核资本化：SCRAPPED 不满足 assertCanReverseCapitalize（须 IN_SERVICE）→ 守卫先于 GL 红冲抛出
        ApiResponse<?> bad = reverseApproveCap(capId);
        assertNotEquals(0, bad.getStatus(), "不可逆态资产反审核应被拒绝");
        assertEquals(ErpAstErrors.ERR_AST_ASSET_ILLEGAL_STATUS_TRANSITION.getErrorCode(), bad.getCode(),
                "资产状态守卫领域码（修复前先红冲 GL 凭证产生孤儿）");

        // GL 凭证不被红冲 + 单据/资产状态未被触碰
        assertTrue(Boolean.TRUE.equals(
                daoProvider.daoFor(ErpAstAssetCapitalization.class).getEntityById(capId).getPosted()),
                "守卫失败资本化单 posted 保持 true（单据侧未被回滚改写）");
        assertFalse(findBillLinks("CAP-AST008-001", "CAPITALIZATION").isEmpty(), "资本化凭证回链存在");
        assertFalse(isAllVouchersReversed("CAP-AST008-001", "CAPITALIZATION"),
                "GL 资本化凭证未被红冲（守卫先于 reverse）");
        assertEquals(ErpAstConstants.ASSET_STATUS_SCRAPPED,
                daoProvider.daoFor(ErpAstAsset.class).getEntityById(capAssetHolder[0]).getStatus(),
                "资产终态 SCRAPPED 未被守卫失败路径触碰");
    }

    /**
     * P2-CK-ast-008 回归（处置链）：处置单 posted 后资产状态漂移出可逆集（SCRAPPED/SOLD——模拟场外数据
     * 修正回 IN_SERVICE，SCRAPPED 终态域内无出边）时 reverseApprove——assertCanReverseDispose 守卫必须
     * 先于 GL 红冲抛出，处置凭证不被红冲、单据 posted 保持 true。
     */
    @Test
    public void testAst008DisposalReverseGuardPrecedesGlReversal() {
        String[] assetIdHolder = new String[1];
        String disposalId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            AstTestSupport.seedPeriod(daoProvider, "2026-07", 2026, 7, ErpAstConstants.PERIOD_STATUS_OPEN);
            String gainLossSubjectId = AstTestSupport.seedSubject(daoProvider, "6711", "营业外支出");
            String categoryId = AstTestSupport.seedCategory(daoProvider, "CAT-AST008-DISP", "处置守卫类别",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    AstTestSupport.seedSubject(daoProvider, "1601", "固定资产"),
                    AstTestSupport.seedSubject(daoProvider, "1602", "累计折旧"),
                    AstTestSupport.seedSubject(daoProvider, "6602", "管理费用"));
            daoProvider.daoFor(ErpAstAssetCategory.class).getEntityById(categoryId)
                    .setDisposalGainLossSubjectId(gainLossSubjectId);
            String assetId = AstTestSupport.seedAsset(daoProvider, "AST-AST008-D", "处置守卫资产", categoryId, "1",
                    new BigDecimal("12000"), BigDecimal.ZERO,
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12,
                    ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            assetIdHolder[0] = assetId;
            AstTestSupport.seedPendingSchedule(daoProvider, assetId, "1", "2026-08");
            return seedDisposal("DISP-AST008-002", assetId, ErpAstConstants.DISPOSAL_TYPE_SCRAPPED,
                    BigDecimal.ZERO, LocalDate.of(2026, 7, 15));
        });

        submitDisposal(disposalId);
        approveDisposal(disposalId);
        assertEquals(ErpAstConstants.ASSET_STATUS_SCRAPPED,
                daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]).getStatus(),
                "处置审核资产 SCRAPPED");

        // 场外漂移：资产状态被修正回 IN_SERVICE（不在 assertCanReverseDispose 可逆集 SCRAPPED/SOLD 内）
        ormTemplate.runInSession(session -> {
            ErpAstAsset drifted = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
            drifted.setStatus(ErpAstConstants.ASSET_STATUS_IN_SERVICE);
            daoProvider.daoFor(ErpAstAsset.class).saveOrUpdateEntity(drifted);
            return null;
        });

        ApiResponse<?> bad = reverseApproveDisposal(disposalId);
        assertNotEquals(0, bad.getStatus(), "资产漂移出可逆集后处置反审核应被拒绝");
        assertEquals(ErpAstErrors.ERR_AST_ASSET_ILLEGAL_STATUS_TRANSITION.getErrorCode(), bad.getCode(),
                "资产状态守卫领域码（修复前先红冲 GL 处置凭证）");

        ErpAstDisposal disposal = daoProvider.daoFor(ErpAstDisposal.class).getEntityById(disposalId);
        assertTrue(Boolean.TRUE.equals(disposal.getPosted()), "守卫失败处置单 posted 保持 true");
        assertFalse(findBillLinks("DISP-AST008-002", "DISPOSAL").isEmpty(), "处置凭证回链存在");
        assertFalse(isAllVouchersReversed("DISP-AST008-002", "DISPOSAL"),
                "GL 处置凭证未被红冲（守卫先于 reverse）");
    }

    // ---------- rpc helpers ----------

    private ApiResponse<?> submitCap(String id) {
        return executeRpc("ErpAstAssetCapitalization__submitForApproval", Map.of("id", id));
    }

    private ApiResponse<?> approveCap(String id) {
        return executeRpc("ErpAstAssetCapitalization__approve", Map.of("id", id));
    }

    private ApiResponse<?> reverseApproveCap(String id) {
        return executeRpc("ErpAstAssetCapitalization__reverseApprove", Map.of("id", id));
    }

    private ApiResponse<?> submitDisposal(String id) {
        return executeRpc("ErpAstDisposal__submitForApproval", Map.of("id", id));
    }

    private ApiResponse<?> approveDisposal(String id) {
        return executeRpc("ErpAstDisposal__approve", Map.of("id", id));
    }

    private ApiResponse<?> reverseApproveDisposal(String id) {
        return executeRpc("ErpAstDisposal__reverseApprove", Map.of("id", id));
    }

    private ApiResponse<?> executeRpc(String action, Map<String, Object> data) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(mutation, action, ApiRequest.build(data));
        return graphQLEngine.executeRpc(ctx);
    }

    // ---------- helpers ----------

    private void seedCoreBasics() {
        AstTestSupport.seedAcctSchema(daoProvider, "1");
        AstTestSupport.seedSubject(daoProvider, "1002", "银行存款");
        // RC-R1.53：处置凭证 1606 固定资产清理中间科目腿（两步流 Provider 引用，缺失则过账 ERR_SUBJECT_NOT_FOUND）
        AstTestSupport.seedSubject(daoProvider, "1606", "固定资产清理");
    }

    @Test
    public void testEndToEndCapitalizationDepreciationDisposal() {
        // 端到端：资本化 → 多期折旧 → 处置，全程状态与汇总一致（plan Phase 4 端到端退出标准）
        String[] assetIdHolder = new String[1];
        String capId = ormTemplate.runInSession(session -> {
            seedCoreBasics();
            AstTestSupport.seedPeriod(daoProvider, "2026-06", 2026, 6, ErpAstConstants.PERIOD_STATUS_OPEN);
            AstTestSupport.seedPeriod(daoProvider, "2026-07", 2026, 7, ErpAstConstants.PERIOD_STATUS_OPEN);
            AstTestSupport.seedPeriod(daoProvider, "2026-08", 2026, 8, ErpAstConstants.PERIOD_STATUS_OPEN);
            String fixedAssetSubjectId = AstTestSupport.seedSubject(daoProvider, "1601", "固定资产");
            String accumDepSubjectId = AstTestSupport.seedSubject(daoProvider, "1602", "累计折旧");
            String expenseSubjectId = AstTestSupport.seedSubject(daoProvider, "6602", "管理费用");
            String gainLossSubjectId = AstTestSupport.seedSubject(daoProvider, "6711", "营业外支出");
            String categoryId = AstTestSupport.seedCategory(daoProvider, "CAT-E2E", "端到端类别",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12, fixedAssetSubjectId,
                    accumDepSubjectId, expenseSubjectId);
            daoProvider.daoFor(ErpAstAssetCategory.class).getEntityById(categoryId)
                    .setDisposalGainLossSubjectId(gainLossSubjectId);
            return seedCapitalization("CAP-E2E-001", categoryId,
                    ErpAstConstants.SOURCE_TYPE_DIRECT_PURCHASE, new BigDecimal("12000"),
                    LocalDate.of(2026, 6, 15), "AST-E2E-001");
        });

        // 1. 资本化建卡
        submitCap(capId);
        approveCap(capId);
        ErpAstAsset asset = findAsset("AST-E2E-001");
        assetIdHolder[0] = asset.getId();
        assertEquals(ErpAstConstants.ASSET_STATUS_IN_SERVICE, asset.getStatus());
        assertTrue(Boolean.TRUE.equals(
                daoProvider.daoFor(ErpAstAssetCapitalization.class).getEntityById(capId).getPosted()));

        // 2. 两期折旧（每期 1000）
        ormTemplate.runInSession(() -> scheduleBiz.executeDepreciation(assetIdHolder[0], "2026-07", CTX));
        ormTemplate.runInSession(() -> scheduleBiz.executeDepreciation(assetIdHolder[0], "2026-08", CTX));
        asset = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
        assertEquals(0, nz(asset.getAccumulatedDepreciation()).compareTo(new BigDecimal("2000")), "两期累计折旧=2000");
        assertEquals(0, nz(asset.getNetBookValue()).compareTo(new BigDecimal("10000")), "净值=10000");

        // 3. 处置（账面净值 10000，报废收入 0 → 损失 -10000）
        String disposalId = ormTemplate.runInSession(session -> seedDisposal("DISP-E2E-001", assetIdHolder[0],
                ErpAstConstants.DISPOSAL_TYPE_SCRAPPED, BigDecimal.ZERO, LocalDate.of(2026, 8, 20)));
        submitDisposal(disposalId);
        approveDisposal(disposalId);
        ErpAstDisposal disposal = daoProvider.daoFor(ErpAstDisposal.class).getEntityById(disposalId);
        assertTrue(Boolean.TRUE.equals(disposal.getPosted()), "端到端处置过账成功");
        assertEquals(0, disposal.getGainLoss().compareTo(new BigDecimal("-10000")), "报废损失=-10000");

        ErpAstAsset terminal = daoProvider.daoFor(ErpAstAsset.class).getEntityById(assetIdHolder[0]);
        assertEquals(ErpAstConstants.ASSET_STATUS_SCRAPPED, terminal.getStatus(), "端到端资产终态=SCRAPPED");
    }

    private QueryBean singleCodeQuery(String code) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("code", code));
        return q;
    }

    private String seedCapitalization(String code, String categoryId, String sourceType, BigDecimal originalValue,
                                    LocalDate capitalizationDate, String assetCode) {
        IEntityDao<ErpAstAssetCapitalization> dao = daoProvider.daoFor(ErpAstAssetCapitalization.class);
        ErpAstAssetCapitalization cap = new ErpAstAssetCapitalization();
        cap.setCode(code);
        cap.setOrgId("1");
        cap.setAssetCode(assetCode);
        cap.setAssetName("资产-" + code);
        cap.setCategoryId(categoryId);
        cap.setCurrencyId("1");
        cap.setCapitalizationDate(capitalizationDate);
        cap.setOriginalValue(originalValue);
        cap.setSourceType(sourceType);
        cap.setExchangeRate(BigDecimal.ONE);
        cap.setDocStatus(ErpAstConstants.DOC_STATUS_DRAFT);
        cap.setApproveStatus(ErpAstConstants.APPROVE_STATUS_UNSUBMITTED);
        dao.saveEntity(cap);
        return cap.getId();
    }

    private String seedDisposal(String code, String assetId, String disposalType, BigDecimal disposalAmount,
                              LocalDate businessDate) {
        IEntityDao<ErpAstDisposal> dao = daoProvider.daoFor(ErpAstDisposal.class);
        ErpAstDisposal disposal = new ErpAstDisposal();
        disposal.setCode(code);
        disposal.setOrgId("1");
        disposal.setAssetId(assetId);
        disposal.setDisposalType(disposalType);
        disposal.setDisposalAmount(disposalAmount);
        disposal.setCurrencyId("1");
        disposal.setExchangeRate(BigDecimal.ONE);
        disposal.setBusinessDate(businessDate);
        disposal.setDocStatus(ErpAstConstants.DOC_STATUS_DRAFT);
        disposal.setApproveStatus(ErpAstConstants.APPROVE_STATUS_UNSUBMITTED);
        dao.saveEntity(disposal);
        return disposal.getId();
    }

    private ErpAstAsset findAsset(String code) {
        IEntityDao<ErpAstAsset> dao = daoProvider.daoFor(ErpAstAsset.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("code", code));
        List<ErpAstAsset> list = dao.findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    private List<ErpAstDepreciationSchedule> findSchedulesByAsset(String assetId) {
        IEntityDao<ErpAstDepreciationSchedule> dao = daoProvider.daoFor(ErpAstDepreciationSchedule.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("assetId", assetId));
        return dao.findAllByQuery(q);
    }

    private boolean isAllVouchersReversed(String billCode, String businessType) {
        IEntityDao<ErpFinVoucherBillR> linkDao = daoProvider.daoFor(ErpFinVoucherBillR.class);
        QueryBean q = new QueryBean();
        q.addFilter(and(eq("billCode", billCode), eq("businessType", businessType)));
        List<ErpFinVoucherBillR> links = linkDao.findAllByQuery(q);
        if (links.isEmpty()) {
            return false;
        }
        IEntityDao<ErpFinVoucher> voucherDao = daoProvider.daoFor(ErpFinVoucher.class);
        for (ErpFinVoucherBillR link : links) {
            ErpFinVoucher v = voucherDao.getEntityById(link.getVoucherId());
            // 正常凭证（非红字 REVERSAL）须 isReversed=true；红字凭证自身 isReversed=true
            if (v != null && !Boolean.TRUE.equals(v.getIsReversed())
                    && (v.getPostingType() == null || "NORMAL".equals(v.getPostingType()))) {
                return false;
            }
        }
        return true;
    }

    private List<ErpFinVoucherBillR> findBillLinks(String billCode, String businessType) {
        IEntityDao<ErpFinVoucherBillR> linkDao = daoProvider.daoFor(ErpFinVoucherBillR.class);
        QueryBean q = new QueryBean();
        q.addFilter(and(eq("billCode", billCode), eq("businessType", businessType)));
        return linkDao.findAllByQuery(q);
    }

    private static BigDecimal nz(BigDecimal v) {
        return v != null ? v : BigDecimal.ZERO;
    }
}
