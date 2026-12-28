
package app.erp.hr.service.entity;

import io.nop.api.core.annotations.biz.BizModel;
import io.nop.api.core.annotations.biz.BizMutation;
import io.nop.api.core.annotations.biz.BizQuery;
import io.nop.api.core.annotations.core.Name;
import io.nop.api.core.beans.query.QueryBean;
import app.erp.common.service.AbstractErpCrudBizModel;
import io.nop.core.context.IServiceContext;

import app.erp.hr.biz.IErpHrDepartmentBiz;
import app.erp.hr.biz.IErpHrSurveyBiz;
import app.erp.hr.biz.IErpHrSurveyResultBiz;
import app.erp.hr.dao.entity.ErpHrDepartment;
import app.erp.hr.dao.entity.ErpHrSurvey;
import app.erp.hr.dao.entity.ErpHrSurveyResult;
import app.erp.hr.service.processor.ErpHrSurveyResultAggregateResultProcessor;
import jakarta.inject.Inject;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.eq;

/**
 * 调研结果聚合 BizModel（UC-HR-11 基本流程 8-9，RC-R1.9 P1-RC-016）。
 *
 * <p>aggregateResult 由 close() 触发，聚合编排（5 路 I*Biz 聚合读 + 逐部门 upsert + survey 反写）
 * 已下沉 {@link ErpHrSurveyResultAggregateResultProcessor}。
 */
@BizModel("ErpHrSurveyResult")
public class ErpHrSurveyResultBizModel extends AbstractErpCrudBizModel<ErpHrSurveyResult> implements IErpHrSurveyResultBiz {

    @Inject
    IErpHrSurveyBiz surveyBiz;

    @Inject
    IErpHrDepartmentBiz departmentBiz;

    @Inject
    ErpHrSurveyResultAggregateResultProcessor aggregateResultProcessor;

    public ErpHrSurveyResultBizModel() {
        setEntityName(ErpHrSurveyResult.class.getName());
    }

    @Override
    @BizMutation
    public ErpHrSurveyResult aggregateResult(@Name("surveyId") String surveyId, IServiceContext context) {
        return aggregateResultProcessor.aggregateResult(surveyId, context);
    }

    @Override
    @BizQuery
    public Map<String, Object> getSurveyDashboard(@Name("surveyId") String surveyId, IServiceContext context) {
        ErpHrSurvey survey = surveyBiz.requireEntity(surveyId, null, context);
        QueryBean q = new QueryBean();
        q.addFilter(eq("surveyId", surveyId));
        List<ErpHrSurveyResult> rows = findList(q, null, context);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("surveyId", surveyId);
        result.put("title", survey.getTitle());
        result.put("surveyType", survey.getSurveyType());
        result.put("status", survey.getStatus());
        result.put("totalResponses", survey.getTotalResponses());
        result.put("completionRate", survey.getCompletionRate());

        Map<String, Object> overall = null;
        List<Map<String, Object>> departments = new ArrayList<>();
        for (ErpHrSurveyResult row : rows) {
            Map<String, Object> m = resultRowMap(row);
            if (row.getDepartmentId() == null) {
                overall = m;
            } else {
                ErpHrDepartment department = departmentBiz.get(row.getDepartmentId(), false, context);
                m.put("departmentName", department == null ? null : department.getName());
                departments.add(m);
            }
        }
        result.put("overall", overall);
        result.put("departments", departments);
        return result;
    }

    // ---------- helpers ----------

    private Map<String, Object> resultRowMap(ErpHrSurveyResult row) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("departmentId", row.getDepartmentId());
        m.put("totalResponses", row.getTotalResponses());
        m.put("avgScore", row.getAvgScore());
        m.put("eNpsScore", row.getENpsScore());
        m.put("driverScores", row.getDriverScores());
        m.put("questionBreakdown", row.getQuestionBreakdown());
        m.put("trendData", row.getTrendData());
        m.put("lastCalculatedAt", row.getLastCalculatedAt());
        return m;
    }
}
