package app.erp.ast.service;

import app.erp.ast.dao.entity.ErpAstAsset;
import app.erp.ast.dao.entity.ErpAstAssetCategory;
import app.erp.ast.dao.entity.ErpAstDepreciationSchedule;
import app.erp.fin.dao.entity.ErpFinAccountingPeriod;
import app.erp.md.dao.entity.ErpMdAcctSchema;
import app.erp.md.dao.entity.ErpMdSubject;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * 资产折旧/处置端到端测试共享种子助手（程序化建数据，对齐 TestErpFinExpenseClaimPosting 范式）。
 */
final class AstTestSupport {

    private AstTestSupport() {
    }

    static String seedSubject(IDaoProvider daoProvider, String code, String name) {
        IEntityDao<ErpMdSubject> dao = daoProvider.daoFor(ErpMdSubject.class);
        // UK_MD_SUBJECT_CODE 首次物化后与 init-data 种子可能同码；幂等查找避免重复插入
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

    static void seedAcctSchema(IDaoProvider daoProvider, String orgId) {
        IEntityDao<ErpMdAcctSchema> dao = daoProvider.daoFor(ErpMdAcctSchema.class);
        // UK_MD_ACCT_SCHEMA_CODE_ORG 首次物化后幂等查找避免重复插入
        java.util.List<ErpMdAcctSchema> existing = dao.findAllByQuery(new io.nop.api.core.beans.query.QueryBean()
                .addFilter(io.nop.api.core.beans.FilterBeans.eq("code", "AS-" + orgId)));
        if (!existing.isEmpty())
            return;
        ErpMdAcctSchema schema = new ErpMdAcctSchema();
        schema.setCode("AS-" + orgId);
        schema.setName("账套-" + orgId);
        schema.setOrgId(orgId);
        schema.setNature("FINANCIAL");
        schema.setFunctionalCurrencyId("1");
        schema.setStatus("ACTIVE");
        dao.saveEntity(schema);
    }

    static void seedPeriod(IDaoProvider daoProvider, String code, int year, int month, String status) {
        IEntityDao<ErpFinAccountingPeriod> dao = daoProvider.daoFor(ErpFinAccountingPeriod.class);
        // UK_FIN_ACCOUNTING_PERIOD_CODE_ORG 首次物化后幂等查找避免重复插入
        dao.flushSession();
        java.util.List<ErpFinAccountingPeriod> existing = dao.findAllByQuery(new io.nop.api.core.beans.query.QueryBean()
                .addFilter(io.nop.api.core.beans.FilterBeans.eq("code", code))
                .addFilter(io.nop.api.core.beans.FilterBeans.eq("orgId", "1")));
        if (!existing.isEmpty())
            return;
        ErpFinAccountingPeriod period = new ErpFinAccountingPeriod();
        period.setCode(code);
        period.setName(code);
        period.setOrgId("1");
        period.setYear(year);
        period.setMonth(month);
        period.setStartDate(LocalDate.of(year, month, 1));
        period.setEndDate(LocalDate.of(year, month, 1).withDayOfMonth(
                LocalDate.of(year, month, 1).lengthOfMonth()));
        period.setStatus(status);
        dao.saveEntity(period);
    }

    static String seedCategory(IDaoProvider daoProvider, String code, String name, String method, int months,
                              String subjectId, String depreciationSubjectId, String expenseSubjectId) {
        IEntityDao<ErpAstAssetCategory> dao = daoProvider.daoFor(ErpAstAssetCategory.class);
        ErpAstAssetCategory category = new ErpAstAssetCategory();
        category.setCode(code);
        category.setName(name);
        category.setDepreciationMethod(method);
        category.setUsefulLifeMonths(months);
        category.setSubjectId(subjectId);
        category.setDepreciationSubjectId(depreciationSubjectId);
        category.setExpenseSubjectId(expenseSubjectId);
        dao.saveEntity(category);
        return category.getId();
    }

    static String seedAsset(IDaoProvider daoProvider, String code, String name, String categoryId, String orgId,
                            BigDecimal originalValue, BigDecimal residualValue, String method, int months,
                            String status) {
        IEntityDao<ErpAstAsset> dao = daoProvider.daoFor(ErpAstAsset.class);
        ErpAstAsset asset = new ErpAstAsset();
        asset.setCode(code);
        asset.setName(name);
        asset.setOrgId(orgId);
        asset.setCategoryId(categoryId);
        asset.setAcquisitionDate(LocalDate.of(2026, 6, 1));
        asset.setCurrencyId("1");
        asset.setOriginalValue(originalValue);
        asset.setCurrentValue(originalValue);
        asset.setResidualValue(residualValue);
        asset.setDepreciationMethod(method);
        asset.setUsefulLifeMonths(months);
        asset.setAccumulatedDepreciation(BigDecimal.ZERO);
        asset.setNetBookValue(originalValue);
        asset.setStatus(status);
        dao.saveEntity(asset);
        return asset.getId();
    }

    static void seedPendingSchedule(IDaoProvider daoProvider, String assetId, String orgId, String period) {
        IEntityDao<ErpAstDepreciationSchedule> dao = daoProvider.daoFor(ErpAstDepreciationSchedule.class);
        // UK_AST_DEPRECIATION_ASSET_PERIOD 首次物化后幂等查找避免重复插入
        dao.flushSession();
        java.util.List<ErpAstDepreciationSchedule> existing = dao.findAllByQuery(new io.nop.api.core.beans.query.QueryBean()
                .addFilter(io.nop.api.core.beans.FilterBeans.eq("assetId", assetId))
                .addFilter(io.nop.api.core.beans.FilterBeans.eq("period", period)));
        if (!existing.isEmpty())
            return;
        ErpAstDepreciationSchedule s = new ErpAstDepreciationSchedule();
        s.setAssetId(assetId);
        s.setOrgId(orgId);
        s.setPeriod(period);
        s.setPlannedAmount(BigDecimal.ZERO);
        s.setStatus(ErpAstConstants.SCHEDULE_STATUS_PENDING);
        dao.saveEntity(s);
    }

    /**
     * 种子一条已执行且 posted=true 的折旧计划（用于批量折旧错误隔离测试：构造悬挂/孤儿态使重执行触发
     * 红冲硬前置抛 ERR_REVERSE_SOURCE_NOT_FOUND，验证 executeBatchDepreciation try/catch 隔离）。
     */
    static String seedExecutedPostedSchedule(IDaoProvider daoProvider, String assetId, String orgId, String period,
                                             BigDecimal actualAmount, BigDecimal accumDep, BigDecimal nbv) {
        IEntityDao<ErpAstDepreciationSchedule> dao = daoProvider.daoFor(ErpAstDepreciationSchedule.class);
        ErpAstDepreciationSchedule s = new ErpAstDepreciationSchedule();
        s.setAssetId(assetId);
        s.setOrgId(orgId);
        s.setPeriod(period);
        s.setPlannedAmount(actualAmount);
        s.setActualAmount(actualAmount);
        s.setAccumulatedDepreciation(accumDep);
        s.setNetBookValue(nbv);
        s.setBusinessDate(java.time.YearMonth.parse(period).atDay(1));
        s.setStatus(ErpAstConstants.SCHEDULE_STATUS_EXECUTED);
        s.setPosted(true);
        s.setVoucherId("999000");
        dao.saveEntity(s);
        return s.getId();
    }
}
