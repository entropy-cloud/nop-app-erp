
package app.erp.sal.service.entity;

import app.erp.md.biz.IErpMdMaterialSkuBiz;
import app.erp.md.biz.IErpMdPartnerBiz;
import app.erp.sal.biz.BatchOperationResult;
import app.erp.sal.biz.IErpSalOrderBiz;
import app.erp.sal.dao.entity.ErpSalOrder;
import app.erp.sal.dao.entity.ErpSalOrderLine;
import app.erp.sal.dao.entity.ErpSalQuotation;
import app.erp.sal.dao.entity.ErpSalQuotationLine;
import app.erp.sal.service.ErpSalConstants;
import app.erp.sal.service.processor.ErpSalOrderApproveProcessor;
import app.erp.sal.service.processor.ErpSalOrderApplyPricingRulesProcessor;
import app.erp.sal.service.processor.ErpSalOrderCancelProcessor;
import app.erp.sal.service.support.ErpSalCtDiscountApplier;
import io.nop.api.core.annotations.biz.BizAction;
import io.nop.api.core.annotations.biz.BizModel;
import io.nop.api.core.annotations.biz.BizMutation;
import io.nop.api.core.annotations.core.Name;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.exceptions.NopException;
import io.nop.biz.crud.CrudBizModel;
import app.erp.common.service.AbstractErpCrudBizModel;
import io.nop.biz.crud.EntityData;
import io.nop.commons.util.StringHelper;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Objects;

import static io.nop.api.core.beans.FilterBeans.eq;

/**
 * 销售订单 BizModel（聚合根 Facade）。标准审批动作（submitForApproval/approve/reject/reverseApprove/
 * withdrawApproval）由平台 {@code approval-support.xbiz} 标准 source 提供，业务联动经 xbiz
 * {@code <source x:override="replace">} 注入 {@link ErpSalOrderProcessor#onSubmit}/{@link ErpSalOrderProcessor#onApproved}；
 * 跨聚合写契约（报价→订单转化、发货进度回写、防重查询）留 Facade。
 */
@BizModel("ErpSalOrder")
public class ErpSalOrderBizModel extends AbstractErpCrudBizModel<ErpSalOrder> implements IErpSalOrderBiz {

    private static final Logger LOG = LoggerFactory.getLogger(ErpSalOrderBizModel.class);

    @Inject
    QuotationToOrderConverter quotationToOrderConverter;

    @Inject
    ErpSalOrderCancelProcessor cancelProcessor;

    @Inject
    ErpSalOrderApproveProcessor approveProcessor;

    @Inject
    IErpMdPartnerBiz mdPartnerBiz;

    @Inject
    IErpMdMaterialSkuBiz mdMaterialSkuBiz;

    @Inject
    ErpSalCtDiscountApplier ctDiscountApplier;

    @Inject
    ErpSalOrderApplyPricingRulesProcessor applyPricingRulesProcessor;

    public ErpSalOrderBizModel() {
        setEntityName(ErpSalOrder.class.getName());
    }

    /**
     * RC-R1.79：订单保存/更新时对嵌套订单行（to-many insertable/updatable 子表路径）应用合同量折扣。
     * 行级直接 CRUD 路径由 {@code ErpSalOrderLineBizModel} 同构钩子覆盖。
     */
    @Override
    protected void defaultPrepareSave(EntityData<ErpSalOrder> entityData, IServiceContext context) {
        super.defaultPrepareSave(entityData, context);
        applyCtDiscountToLines(entityData.getEntity().getLines(), context);
    }

    @Override
    protected void defaultPrepareUpdate(EntityData<ErpSalOrder> entityData, IServiceContext context) {
        super.defaultPrepareUpdate(entityData, context);
        applyCtDiscountToLines(entityData.getEntity().getLines(), context);
    }

    private void applyCtDiscountToLines(Collection<ErpSalOrderLine> lines, IServiceContext context) {
        if (lines == null) {
            return;
        }
        for (ErpSalOrderLine line : lines) {
            ctDiscountApplier.applyToLine(line, context);
        }
    }

    @Override
    @BizMutation
    public ErpSalOrder cancel(@Name("orderId") String orderId, IServiceContext context) {
        return cancelProcessor.cancel(orderId, context);
    }

    /**
     * F11 批量审批（plan 2026-07-22-0444-2 Phase 1）。逐行调 {@link ErpSalOrderApproveProcessor#approve}；
     * 行级失败（状态非 SUBMITTED / 业务规则不满足）记入 {@link BatchOperationResult#getFailures()}，不阻塞其他行。
     */
    @Override
    @BizMutation
    public BatchOperationResult batchApprove(@Name("ids") Collection<String> ids, IServiceContext context) {
        BatchOperationResult result = BatchOperationResult.forTotal(ids == null ? 0 : ids.size());
        if (ids == null || ids.isEmpty()) {
            return result;
        }
        for (String id : ids) {
            try {
                approveProcessor.approve(id, context);
                result.recordSuccess();
            } catch (NopException e) {
                result.recordFailure(id, e.getErrorCode(), e.getDescription());
            }
        }
        return result;
    }

    // ---------- UC-SAL-11 促销规则应用 ----------

    @Override
    @BizMutation
    public void applyPricingRules(@Name("orderId") String orderId, IServiceContext context) {
        applyPricingRulesProcessor.applyPricingRules(orderId, context);
    }


    // ---------- 跨聚合写契约（报价→订单转化、发货进度回写） ----------

    @Override
    @BizAction
    public ErpSalOrder createFromQuotation(@Name("quotation") ErpSalQuotation quotation,
                                           @Name("lines") List<ErpSalQuotationLine> lines,
                                           IServiceContext context) {
        ErpSalOrder order = quotationToOrderConverter.build(quotation, lines);
        if (order.getCode() == null) {
            order.setCode("SO-FROM-Q-" + StringHelper.generateUUID());
        }
        saveEntity(order, null, context);
        IEntityDao<ErpSalOrderLine> lineDao = daoFor(ErpSalOrderLine.class);
        for (ErpSalOrderLine line : order.getLines() == null ? new ArrayList<ErpSalOrderLine>() : order.getLines()) {
            line.setOrderId(order.getId());
            lineDao.saveEntity(line);
        }
        return order;
    }

    /**
     * P2-CK-sal-016：累计已转订单数量（头 quotationId 关联非 CANCELLED 订单，逐单 Σ 行 quantity）。
     * Decision（plan Phase 8）：报价总数量 = Σ 报价行 quantity、已转数量 = 本方法；行级映射
     * （quotationLineId）需模型变更，混合 UoM 头级 Σ 为近似口径（Deferred 登记计划）。
     */
    @Override
    @BizAction
    public java.math.BigDecimal sumConvertedQuantityByQuotation(@Name("quotationId") String quotationId,
                                                                IServiceContext context) {
        if (quotationId == null) {
            return java.math.BigDecimal.ZERO;
        }
        // docStatus 的 xmeta 仅允许 eq/in 过滤，管道查后内存剔除已作废单（existsActiveByQuotation 同范式）。
        QueryBean q = new QueryBean();
        q.addFilter(eq("quotationId", quotationId));
        List<String> activeOrderIds = new ArrayList<>();
        for (ErpSalOrder order : findList(q, null, context)) {
            if (!Objects.equals(ErpSalConstants.DOC_STATUS_CANCELLED, order.getDocStatus())) {
                activeOrderIds.add(order.getId());
            }
        }
        if (activeOrderIds.isEmpty()) {
            return java.math.BigDecimal.ZERO;
        }
        IEntityDao<ErpSalOrderLine> lineDao = daoFor(ErpSalOrderLine.class);
        QueryBean lq = new QueryBean();
        lq.addFilter(io.nop.api.core.beans.FilterBeans.in("orderId", activeOrderIds));
        java.math.BigDecimal total = java.math.BigDecimal.ZERO;
        for (ErpSalOrderLine line : lineDao.findAllByQuery(lq)) {
            if (line.getQuantity() != null) {
                total = total.add(line.getQuantity());
            }
        }
        return total;
    }

    @Override
    @BizAction
    public boolean existsActiveByQuotation(@Name("quotationId") String quotationId, IServiceContext context) {
        if (quotationId == null) {
            return false;
        }
        // docStatus 的 xmeta 仅允许 eq/in 过滤（不支持 ne），故按 quotationId 经管道 findList 后于内存剔除已作废单。
        QueryBean q = new QueryBean();
        q.addFilter(eq("quotationId", quotationId));
        for (ErpSalOrder order : findList(q, null, context)) {
            if (!Objects.equals(ErpSalConstants.DOC_STATUS_CANCELLED, order.getDocStatus())) {
                return true;
            }
        }
        return false;
    }

    @Override
    @BizAction
    public void updateDeliveryStatus(@Name("orderId") String orderId,
                                     @Name("deliveryStatus") String deliveryStatus,
                                     IServiceContext context) {
        if (orderId == null) {
            return;
        }
        ErpSalOrder order = get(orderId, true, context);
        if (order == null) {
            return;
        }
        order.setDeliveryStatus(deliveryStatus);
        updateEntity(order, null, context);
    }

    // 经 orm().batchLoadProps 一次性批量加载 to-one 关系（DataLoader 机制），再读取名称。

}
