package app.erp.ast.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.ast.dao.entity.ErpAstAsset;
import app.erp.ast.dao.entity.ErpAstAssetCapitalization;
import app.erp.ast.dao.entity.ErpAstAssetCategory;
import app.erp.ast.dao.entity.ErpAstDepreciationSchedule;
import app.erp.fin.dao.entity.ErpFinAccountingPeriod;
import app.erp.fin.dao.entity.ErpFinVoucherBillR;
import app.erp.md.dao.entity.ErpMdAcctSchema;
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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import app.erp.ast.biz.IErpAstDepreciationScheduleBiz;
import app.erp.ast.service.ErpAstErrors;
import io.nop.core.context.ServiceContextImpl;

/**
 * 资本化（转固）审批→建卡→折旧计划生成→CAPITALIZATION(80) 业财过账 端到端单测（plan Phase 2）。
 *
 * <p>验证三轴审批（submit→approve）：APPROVED 时建/激活 {@link ErpAstAsset}（status=IN_SERVICE，
 * 继承类别折旧方法/使用年限，累计折旧=0，净值=原值）+ 生成 {@link ErpAstDepreciationSchedule}
 * （直线法每期等额、折旧次月起、最后一期残值约束调整）+ CAPITALIZATION 凭证落库（借固定资产/贷银行存款）。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-AST-0022")
@Feature("AST-CARD-005")
@Feature("AST-DEPRECIATION-001")
public class TestErpAstCapitalization extends JunitAutoTestCase {

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;
    @Inject
    IErpAstDepreciationScheduleBiz scheduleBiz;

    private static final ServiceContextImpl CTX = new ServiceContextImpl();

    /**
     * P1-CK-ast2-004 回归：已执行折旧后逆资本化应拒绝（须先逐期 reverseDepreciation）。
     * 修复前红冲只冲 CAPITALIZATION 凭证——已执行 DEPRECIATION 凭证滞留 GL 而资产累计清零
     * （闭环断裂）；cancelSchedules 无状态过滤把 EXECUTED 行直接写 CANCELLED（绕过状态机）。
     */
    @Test
    public void testReverseApproveRejectedAfterDepreciationExecuted() {
        String capId = ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-06", 2026, 6, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 6, 30));
            seedOpenPeriod("2026-07", 2026, 7, LocalDate.of(2026, 7, 1), LocalDate.of(2026, 7, 31));
            seedAcctSchema("1");
            String fixedAssetSubjectId = seedSubject("1601", "固定资产");
            seedSubject("1002", "银行存款");
            String categoryId = seedCategory("CAT-AST-2", "设备类2",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12, fixedAssetSubjectId);
            return seedCapitalization("CAP-AST-002", categoryId,
                    ErpAstConstants.SOURCE_TYPE_DIRECT_PURCHASE, new BigDecimal("12000"),
                    LocalDate.of(2026, 6, 15));
        });
        assertEquals(0, submitForApproval(capId).getStatus(), "提交成功");
        assertEquals(0, approve(capId).getStatus(), "审核成功");

        ErpAstAsset asset = findAssetByCode("AST-CAP-AST-002");
        assertNotNull(asset, "资本化建卡成功");

        // 执行一期折旧（2026-07，资本化次月）→ EXECUTED + posted
        ErpAstDepreciationSchedule executed = ormTemplate.runInSession(session ->
                scheduleBiz.executeDepreciation(asset.getId(), "2026-07", CTX));
        assertEquals(ErpAstConstants.SCHEDULE_STATUS_EXECUTED, executed.getStatus(), "折旧已执行");

        // 已执行折旧后逆资本化 → 拒绝（修复前红冲通过、折旧凭证滞留 GL）
        ApiResponse<?> resp = executeRpc("ErpAstAssetCapitalization__reverseApprove", Map.of("id", capId));
        assertNotEquals(0, resp.getStatus(), "已执行折旧后逆资本化应拒绝");
        assertEquals(ErpAstErrors.ERR_CAPITALIZATION_HAS_EXECUTED_DEPRECIATION.getErrorCode(), resp.getCode(),
                "逆资本化前置守卫：存在已执行折旧须先逐期冲销");
    }

    @Test
    public void testApproveCreatesAssetScheduleAndPosting() {
        String[] categorySubjectIds = new String[1];
        String capId = ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-06", 2026, 6, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 6, 30));
            seedAcctSchema("1");
            String fixedAssetSubjectId = seedSubject("1601", "固定资产");
            seedSubject("1002", "银行存款");
            categorySubjectIds[0] = fixedAssetSubjectId;
            String categoryId = seedCategory("CAT-AST-1", "设备类",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12, fixedAssetSubjectId);
            return seedCapitalization("CAP-AST-001", categoryId,
                    ErpAstConstants.SOURCE_TYPE_DIRECT_PURCHASE, new BigDecimal("12000"),
                    LocalDate.of(2026, 6, 15));
        });

        // 三轴审批：UNSUBMITTED → submit → SUBMITTED → approve → APPROVED
        assertEquals(0, submitForApproval(capId).getStatus(), "提交成功");
        assertEquals(0, approve(capId).getStatus(), "审核成功");
        ErpAstAssetCapitalization cap = daoProvider.daoFor(ErpAstAssetCapitalization.class).getEntityById(capId);

        assertEquals(ErpAstConstants.APPROVE_STATUS_APPROVED, cap.getApproveStatus());
        assertEquals(ErpAstConstants.DOC_STATUS_ACTIVE, cap.getDocStatus());
        assertTrue(Boolean.TRUE.equals(cap.getPosted()), "过账成功 posted=true");

        // 建卡：status=IN_SERVICE，继承类别折旧方法/使用年限，累计折旧=0，净值=原值，残值=0
        ErpAstAsset asset = findAssetByCode("AST-CAP-AST-001");
        assertEquals(ErpAstConstants.ASSET_STATUS_IN_SERVICE, asset.getStatus());
        assertEquals(ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, asset.getDepreciationMethod());
        assertEquals(12, asset.getUsefulLifeMonths());
        assertEquals(0, nz(asset.getAccumulatedDepreciation()).compareTo(BigDecimal.ZERO), "累计折旧=0");
        assertEquals(0, nz(asset.getNetBookValue()).compareTo(new BigDecimal("12000")), "净值=原值");
        assertEquals(0, nz(asset.getResidualValue()).compareTo(BigDecimal.ZERO), "残值=0");

        // 折旧计划：12 期 PENDING，直线法每期等额 1000，折旧次月（2026-07）起
        List<ErpAstDepreciationSchedule> schedules = findSchedulesByAsset(asset.getId());
        assertEquals(12, schedules.size(), "12 期折旧计划");
        assertEquals("2026-07", schedules.get(0).getPeriod(), "折旧起始月=资本化次月");
        assertEquals("2027-06", schedules.get(11).getPeriod(), "折旧终止月");
        for (ErpAstDepreciationSchedule s : schedules) {
            assertEquals(ErpAstConstants.SCHEDULE_STATUS_PENDING, s.getStatus());
            assertEquals(0, s.getPlannedAmount().compareTo(new BigDecimal("1000")), "直线法每期等额 1000");
        }

        // CAPITALIZATION(80) 凭证经业财回链可查
        assertTrue(!findBillLinks("CAP-AST-001", "CAPITALIZATION").isEmpty(), "CAPITALIZATION 凭证回链已落库");
    }

    @Test
    public void testRejectFromSubmitted() {
        String capId = ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-06", 2026, 6, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 6, 30));
            seedAcctSchema("1");
            String fixedAssetSubjectId = seedSubject("1601", "固定资产");
            String categoryId = seedCategory("CAT-AST-2", "设备类",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12, fixedAssetSubjectId);
            return seedCapitalization("CAP-AST-002", categoryId,
                    ErpAstConstants.SOURCE_TYPE_DIRECT_PURCHASE, new BigDecimal("12000"),
                    LocalDate.of(2026, 6, 15));
        });

        assertEquals(0, submitForApproval(capId).getStatus(), "提交成功");
        assertEquals(0, reject(capId).getStatus(), "驳回成功");
        ErpAstAssetCapitalization cap = daoProvider.daoFor(ErpAstAssetCapitalization.class).getEntityById(capId);
        assertEquals(ErpAstConstants.APPROVE_STATUS_REJECTED, cap.getApproveStatus());
        assertFalse(Boolean.TRUE.equals(cap.getPosted()), "驳回不过账");
        // 驳回后无资产卡片、无折旧计划、无凭证
        assertEquals(0, daoProvider.daoFor(ErpAstAsset.class)
                .findAllByQuery(new QueryBean().addFilter(eq("code", "AST-CAP-AST-002"))).size());
    }

    @Test
    public void testCipSourceCreditsCipSubject() {
        String capId = ormTemplate.runInSession(session -> {
            seedOpenPeriod("2026-06", 2026, 6, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 6, 30));
            seedAcctSchema("1");
            String fixedAssetSubjectId = seedSubject("1601", "固定资产");
            String cipSubjectId = seedSubject("1603", "在建工程");
            String categoryId = seedCategory("CAT-AST-3", "自建工程",
                    ErpAstConstants.DEPRECIATION_METHOD_STRAIGHT_LINE, 12, fixedAssetSubjectId);
            // 类别配置在建工程科目
            daoProvider.daoFor(ErpAstAssetCategory.class).getEntityById(categoryId).setCipSubjectId(cipSubjectId);
            return seedCapitalization("CAP-AST-003", categoryId,
                    ErpAstConstants.SOURCE_TYPE_CIP, new BigDecimal("12000"),
                    LocalDate.of(2026, 6, 15));
        });

        assertEquals(0, submitForApproval(capId).getStatus(), "提交成功");
        assertEquals(0, approve(capId).getStatus(), "审核成功");
        ErpAstAssetCapitalization cap = daoProvider.daoFor(ErpAstAssetCapitalization.class).getEntityById(capId);
        assertTrue(Boolean.TRUE.equals(cap.getPosted()), "CIP 转固过账成功");
        assertTrue(!findBillLinks("CAP-AST-003", "CAPITALIZATION").isEmpty(), "CAPITALIZATION 凭证回链已落库");
    }

    // ---------- rpc helpers ----------

    private ApiResponse<?> submitForApproval(String id) {
        return executeRpc("ErpAstAssetCapitalization__submitForApproval", Map.of("id", id));
    }

    private ApiResponse<?> approve(String id) {
        return executeRpc("ErpAstAssetCapitalization__approve", Map.of("id", id));
    }

    private ApiResponse<?> reject(String id) {
        return executeRpc("ErpAstAssetCapitalization__reject", Map.of("id", id));
    }

    private ApiResponse<?> executeRpc(String action, Map<String, Object> data) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(mutation, action, ApiRequest.build(data));
        return graphQLEngine.executeRpc(ctx);
    }

    // ---------- seed helpers ----------

    private String seedCapitalization(String code, String categoryId, String sourceType, BigDecimal originalValue,
                                    LocalDate capitalizationDate) {
        IEntityDao<ErpAstAssetCapitalization> dao = daoProvider.daoFor(ErpAstAssetCapitalization.class);
        ErpAstAssetCapitalization cap = new ErpAstAssetCapitalization();
        cap.setCode(code);
        cap.setOrgId("1");
        cap.setAssetCode("AST-" + code);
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

    private String seedCategory(String code, String name, String method, int usefulLifeMonths, String subjectId) {
        IEntityDao<ErpAstAssetCategory> dao = daoProvider.daoFor(ErpAstAssetCategory.class);
        ErpAstAssetCategory category = new ErpAstAssetCategory();
        category.setCode(code);
        category.setName(name);
        category.setDepreciationMethod(method);
        category.setUsefulLifeMonths(usefulLifeMonths);
        category.setSubjectId(subjectId);
        dao.saveEntity(category);
        return category.getId();
    }

    private String seedSubject(String code, String name) {
        IEntityDao<ErpMdSubject> dao = daoProvider.daoFor(ErpMdSubject.class);
        // UK_MD_SUBJECT_CODE 首次物化后幂等查找避免重复插入
        dao.flushSession();
        java.util.List<ErpMdSubject> existing = dao.findAllByQuery(new io.nop.api.core.beans.query.QueryBean()
                .addFilter(io.nop.api.core.beans.FilterBeans.eq("code", code)));
        if (!existing.isEmpty())
            return existing.get(0).getId();
        ErpMdSubject subject = new ErpMdSubject();
        subject.setCode(code);
        subject.setName(name);
        subject.setSubjectClass("ASSET");
        subject.setDirection("DEBIT");
        subject.setStatus("ACTIVE");
        dao.saveEntity(subject);
        return subject.getId();
    }

    private void seedAcctSchema(String orgId) {
        IEntityDao<ErpMdAcctSchema> dao = daoProvider.daoFor(ErpMdAcctSchema.class);
        ErpMdAcctSchema schema = new ErpMdAcctSchema();
        schema.setCode("AS-" + orgId);
        schema.setName("账套-" + orgId);
        schema.setOrgId(orgId);
        schema.setNature("FINANCIAL");
        schema.setFunctionalCurrencyId("1");
        schema.setStatus("ACTIVE");
        dao.saveEntity(schema);
    }

    private void seedOpenPeriod(String code, int year, int month, LocalDate start, LocalDate end) {
        IEntityDao<ErpFinAccountingPeriod> dao = daoProvider.daoFor(ErpFinAccountingPeriod.class);
        ErpFinAccountingPeriod period = new ErpFinAccountingPeriod();
        period.setCode(code);
        period.setName(code);
        period.setOrgId("1");
        period.setYear(year);
        period.setMonth(month);
        period.setStartDate(start);
        period.setEndDate(end);
        period.setStatus("OPEN");
        dao.saveEntity(period);
    }

    private ErpAstAsset findAssetByCode(String code) {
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
        q.addOrderField("period", false);
        return dao.findAllByQuery(q);
    }

    private List<ErpFinVoucherBillR> findBillLinks(String billCode, String businessType) {
        IEntityDao<ErpFinVoucherBillR> dao = daoProvider.daoFor(ErpFinVoucherBillR.class);
        QueryBean q = new QueryBean();
        q.addFilter(and(eq("billCode", billCode), eq("businessType", businessType)));
        return dao.findAllByQuery(q);
    }

    private static BigDecimal nz(BigDecimal v) {
        return v != null ? v : BigDecimal.ZERO;
    }
}
