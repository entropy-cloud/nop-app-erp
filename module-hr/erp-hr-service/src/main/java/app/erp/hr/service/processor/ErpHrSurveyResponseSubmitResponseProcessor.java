package app.erp.hr.service.processor;

import app.erp.hr.biz.IErpHrSurveyBiz;
import app.erp.hr.biz.IErpHrSurveyQuestionBiz;
import app.erp.hr.dao.entity.ErpHrSurvey;
import app.erp.hr.dao.entity.ErpHrSurveyAnswer;
import app.erp.hr.dao.entity.ErpHrSurveyQuestion;
import app.erp.hr.dao.entity.ErpHrSurveyResponse;
import app.erp.hr.service.ErpHrConstants;
import app.erp.hr.service.ErpHrErrors;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.convert.ConvertHelper;
import io.nop.api.core.exceptions.NopException;
import io.nop.api.core.time.CoreMetrics;
import io.nop.commons.crypto.HashHelper;
import io.nop.commons.util.StringHelper;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;

import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import static io.nop.api.core.beans.FilterBeans.eq;

// 族 A/U20 豁免登记：本类为非 BizModel 服务组件（processor-extension-pattern 惯例）；daoFor 目标（ErpHrSurveyResponse/ErpHrSurveyAnswer）=同域实体创建与查重，逐条 I*Biz 管道不适用内部直写场景。
/**
 * ErpHrSurveyResponse submitResponse per-mutation Processor（R6.7，
 * {@code processor-extension-pattern.md} 每 mutation 一 Processor）。自包含答卷提交编排：
 * OPEN 守卫 + 匿名哈希 + 重复提交查重 + 逐题答案行组装 + 落库 + survey.totalResponses 反写
 * （UC-HR-11 基本流程 6-7，RC-R1.9 P1-RC-016）。
 *
 * <p>submitResponse 支持匿名/非匿名双路径：匿名模式（isAnonymous=true）下 employeeId 不落库，
 * 仅写 respondentHash = SHA-256(employeeId + ":" + surveyId)（稳定可复算，见 Plan Decision），
 * 同人重复提交经 (surveyId, respondentHash) / (surveyId, employeeId) 查询校验拦截（无 DB UK，
 * check-then-insert 单请求并发窗口与 A4.2.144 TOCTOU 同型 watch-only，见 Deferred But Adjudicated）。
 * 下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpHrSurveyResponseSubmitResponseProcessor {

    @Inject
    IDaoProvider daoProvider;

    @Inject
    IErpHrSurveyBiz surveyBiz;

    @Inject
    IErpHrSurveyQuestionBiz surveyQuestionBiz;

    public ErpHrSurveyResponse submitResponse(String surveyId, String employeeId,
                                              List<Map<String, Object>> answers, IServiceContext context) {
        ErpHrSurvey survey = surveyBiz.requireEntity(String.valueOf(surveyId), null, context);
        if (!Objects.equals(survey.getStatus(), ErpHrConstants.SURVEY_STATUS_OPEN)) {
            throw new NopException(ErpHrErrors.ERR_HR_SURVEY_NOT_OPEN)
                    .param(ErpHrErrors.ARG_SURVEY_ID, surveyId)
                    .param(ErpHrErrors.ARG_CURRENT_STATUS, survey.getStatus());
        }
        boolean anonymous = Boolean.TRUE.equals(survey.getIsAnonymous());
        String respondentHash = anonymous ? respondentHashOf(employeeId, surveyId) : null;

        QueryBean dup = new QueryBean();
        dup.addFilter(eq("surveyId", surveyId));
        dup.addFilter(anonymous ? eq("respondentHash", respondentHash) : eq("employeeId", employeeId));
        dup.setLimit(1);
        if (!responseDao().findAllByQuery(dup).isEmpty()) {
            throw new NopException(ErpHrErrors.ERR_HR_SURVEY_ALREADY_SUBMITTED)
                    .param(ErpHrErrors.ARG_SURVEY_ID, surveyId);
        }

        Set<String> questionIds = loadSurveyQuestionIds(surveyId, context);

        ErpHrSurveyResponse response = responseDao().newEntity();
        response.setSurveyId(surveyId);
        response.setSubmittedAt(CoreMetrics.currentTimestamp());
        response.setIsComplete(true);
        response.setOrgId(survey.getOrgId());
        if (anonymous) {
            response.setRespondentHash(respondentHash);
        } else {
            response.setEmployeeId(employeeId);
        }
        if (answers != null) {
            for (Map<String, Object> ans : answers) {
                if (ans == null) {
                    continue;
                }
                String questionId = StringHelper.toString(ans.get("questionId"), null);
                if (questionId == null || !questionIds.contains(questionId)) {
                    throw new NopException(ErpHrErrors.ERR_HR_SURVEY_INVALID_QUESTION)
                            .param(ErpHrErrors.ARG_SURVEY_ID, surveyId)
                            .param(ErpHrErrors.ARG_QUESTION_ID, questionId);
                }
                ErpHrSurveyAnswer answer = answerDao().newEntity();
                answer.setQuestionId(questionId);
                answer.setRatingValue(ConvertHelper.toInteger(ans.get("ratingValue"), null));
                answer.setSelectedOption(StringHelper.toString(ans.get("selectedOption"), null));
                answer.setOpenText(StringHelper.toString(ans.get("openText"), null));
                response.getAnswers().add(answer);
            }
        }
        responseDao().saveEntity(response);

        int current = survey.getTotalResponses() == null ? 0 : survey.getTotalResponses();
        survey.setTotalResponses(current + 1);
        surveyBiz.updateEntity(survey, null, context);
        return response;
    }

    // ---------- helpers ----------

    protected IEntityDao<ErpHrSurveyResponse> responseDao() {
        return daoProvider.daoFor(ErpHrSurveyResponse.class);
    }

    protected IEntityDao<ErpHrSurveyAnswer> answerDao() {
        return daoProvider.daoFor(ErpHrSurveyAnswer.class);
    }

    protected Set<String> loadSurveyQuestionIds(String surveyId, IServiceContext context) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("surveyId", surveyId));
        List<ErpHrSurveyQuestion> questions = surveyQuestionBiz.findList(q, null, context);
        Set<String> ids = new HashSet<>();
        for (ErpHrSurveyQuestion question : questions) {
            ids.add(question.getId());
        }
        return ids;
    }

    /** 稳定可复算的匿名应答者哈希：SHA-256(employeeId + ":" + surveyId) 十六进制（Plan Decision 选项 A）。 */
    protected static String respondentHashOf(String employeeId, String surveyId) {
        String input = employeeId + ":" + surveyId;
        byte[] hash = HashHelper.sha256(input.getBytes(StandardCharsets.UTF_8), null);
        return StringHelper.bytesToHex(hash);
    }
}
