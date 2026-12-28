package app.erp.hr.service.processor;

import app.erp.hr.biz.IErpHrSurveyResultBiz;
import app.erp.hr.dao.entity.ErpHrSurvey;
import app.erp.hr.service.ErpHrConstants;
import app.erp.hr.service.ErpHrErrors;
import io.nop.api.core.exceptions.NopException;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.dao.exceptions.UnknownEntityException;
import jakarta.inject.Inject;

import java.util.Objects;

// 族 A/U20 豁免登记：本类为非 BizModel 服务组件（processor-extension-pattern 惯例）；daoFor 目标（ErpHrSurvey）=同域实体状态迁移，逐条 I*Biz 管道不适用单实体内部直写场景。
/**
 * ErpHrSurvey close per-mutation Processor（R6.7，{@code processor-extension-pattern.md} 每 mutation 一 Processor）。
 * 自包含 OPEN→CLOSED 关卷编排：状态守卫 + 状态落库 + 触发调研结果聚合（UC-HR-11，RC-R1.9 P1-RC-016）。
 *
 * <p>下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpHrSurveyCloseProcessor {

    @Inject
    IDaoProvider daoProvider;

    @Inject
    IErpHrSurveyResultBiz surveyResultBiz;

    public ErpHrSurvey close(String surveyId, IServiceContext context) {
        ErpHrSurvey survey = requireSurvey(surveyId);
        requireTransition(surveyId, survey.getStatus(), ErpHrConstants.SURVEY_STATUS_OPEN);
        survey.setStatus(ErpHrConstants.SURVEY_STATUS_CLOSED);
        surveyDao().updateEntity(survey);
        surveyResultBiz.aggregateResult(surveyId, context);
        return survey;
    }

    // ---------- helpers ----------

    protected IEntityDao<ErpHrSurvey> surveyDao() {
        return daoProvider.daoFor(ErpHrSurvey.class);
    }

    protected ErpHrSurvey requireSurvey(String surveyId) {
        ErpHrSurvey survey = surveyDao().getEntityById(surveyId);
        if (survey == null || survey.orm_state().isMissing()) {
            throw new UnknownEntityException(surveyDao().getEntityName(), surveyId);
        }
        return survey;
    }

    protected void requireTransition(String surveyId, String currentStatus, String expectedStatus) {
        if (!Objects.equals(currentStatus, expectedStatus)) {
            throw new NopException(ErpHrErrors.ERR_HR_SURVEY_ILLEGAL_TRANSITION)
                    .param(ErpHrErrors.ARG_SURVEY_ID, surveyId)
                    .param(ErpHrErrors.ARG_CURRENT_STATUS, currentStatus)
                    .param(ErpHrErrors.ARG_EXPECTED_STATUS, expectedStatus);
        }
    }
}
