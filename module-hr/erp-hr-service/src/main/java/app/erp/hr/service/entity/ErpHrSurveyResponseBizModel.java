
package app.erp.hr.service.entity;

import io.nop.api.core.annotations.biz.BizModel;
import io.nop.api.core.annotations.biz.BizMutation;
import io.nop.api.core.annotations.core.Name;
import io.nop.core.context.IServiceContext;

import app.erp.common.service.AbstractErpCrudBizModel;
import app.erp.hr.biz.IErpHrSurveyResponseBiz;
import app.erp.hr.dao.entity.ErpHrSurveyResponse;
import app.erp.hr.service.processor.ErpHrSurveyResponseSubmitResponseProcessor;
import jakarta.inject.Inject;

import java.util.List;
import java.util.Map;

/**
 * 答卷 BizModel（UC-HR-11 基本流程 6-7，RC-R1.9 P1-RC-016）。
 *
 * <p>submitResponse 编排（OPEN 守卫 / 匿名哈希 / 重复提交查重 / 答案行组装 / totalResponses 反写）
 * 已下沉 {@link ErpHrSurveyResponseSubmitResponseProcessor}。
 */
@BizModel("ErpHrSurveyResponse")
public class ErpHrSurveyResponseBizModel extends AbstractErpCrudBizModel<ErpHrSurveyResponse> implements IErpHrSurveyResponseBiz {

    @Inject
    ErpHrSurveyResponseSubmitResponseProcessor submitResponseProcessor;

    public ErpHrSurveyResponseBizModel() {
        setEntityName(ErpHrSurveyResponse.class.getName());
    }

    @Override
    @BizMutation
    public ErpHrSurveyResponse submitResponse(@Name("surveyId") String surveyId,
                                              @Name("employeeId") String employeeId,
                                              @Name("answers") List<Map<String, Object>> answers,
                                              IServiceContext context) {
        return submitResponseProcessor.submitResponse(surveyId, employeeId, answers, context);
    }
}
