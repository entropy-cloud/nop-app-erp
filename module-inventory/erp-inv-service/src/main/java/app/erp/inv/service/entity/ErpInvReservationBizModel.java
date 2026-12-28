
package app.erp.inv.service.entity;

import app.erp.inv.biz.IErpInvReservationBiz;
import app.erp.inv.biz.ReservationConsumeRequest;
import app.erp.inv.biz.ReservationCreateRequest;
import app.erp.inv.dao.entity.ErpInvReservation;
import app.erp.inv.service.processor.ErpInvReservationConsumeReservationProcessor;
import app.erp.inv.service.processor.ErpInvReservationCreateReservationProcessor;
import app.erp.inv.service.processor.ErpInvReservationReleaseReservationProcessor;
import app.erp.inv.service.processor.ErpInvReservationUnconsumeReservationProcessor;
import app.erp.common.service.AbstractErpCrudBizModel;
import io.nop.api.core.annotations.biz.BizModel;
import io.nop.api.core.annotations.biz.BizMutation;
import io.nop.api.core.annotations.core.Name;
import io.nop.core.context.IServiceContext;
import jakarta.inject.Inject;

// 族 A/U20 豁免登记：本类为BizModel；daoFor 目标（ErpInvReservation、ErpInvReservationLine、ErpInvStockBalance）=同域实体批量聚合，只读批量聚合，逐条 I*Biz 管道不适用批量场景。
/**
 * 库存预留单 BizModel（Facade + 实现）。除标准 CRUD 外，跨域物料预留写路径三方法
 * （{@code IErpInvReservationBiz} purpose-built 契约，mfg 工单审核/取消/完工/领料消费侧调用）
 * 委托 per-mutation Processor 编排（WI5，roadmap M4–M6 §F.2 拆分，方案 A shared-helper 先例
 * plan {@code 2026-07-25-1057-2} BudgetScenario；共享 helper 承载于
 * {@code AbstractErpInvReservationWriteProcessor}）：
 *
 * <ul>
 *   <li>{@link #createReservation} → {@link ErpInvReservationCreateReservationProcessor}：
 *       建头（status=OPEN）+ 行（reservedQuantity = min(需求, 可用量)），余额经乐观锁重试写入。</li>
 *   <li>{@link #releaseReservation} → {@link ErpInvReservationReleaseReservationProcessor}：
 *       释放未消耗部分 + 余额预留量 -=，头 status 按 D2 裁决映射。</li>
 *   <li>{@link #consumeReservation} → {@link ErpInvReservationConsumeReservationProcessor}：
 *       领料消耗（min 封顶语义，超预留警告由 mfg 侧按 D1 裁决）。</li>
 *   <li>{@link #unconsumeReservation} → {@link ErpInvReservationUnconsumeReservationProcessor}：
 *       红冲回退（P1-CK-mfg-003）。</li>
 * </ul>
 *
 * <p>裁决沿革（D4）：原「不拆 per-mutation Processor、直接 BizModel 实现」裁决
 * <b>已经 PROC-01 复议推翻（2026-12-28，双独立裁决共识）</b>——四写路径已转 per-mutation Processor
 * （见 {@code app.erp.inv.service.processor} 下 4 个 {@code ErpInvReservation*Processor}）。
 * 本类仅保留 Facade 入口/事务边界（@BizMutation 自动包装），签名与 {@code IErpInvReservationBiz} 契约零变更
 * （mfg 调用链经 biz 接口不受影响）。
 */
@BizModel("ErpInvReservation")
public class ErpInvReservationBizModel extends AbstractErpCrudBizModel<ErpInvReservation> implements IErpInvReservationBiz{

    @Inject
    ErpInvReservationCreateReservationProcessor createReservationProcessor;

    @Inject
    ErpInvReservationConsumeReservationProcessor consumeReservationProcessor;

    @Inject
    ErpInvReservationReleaseReservationProcessor releaseReservationProcessor;

    @Inject
    ErpInvReservationUnconsumeReservationProcessor unconsumeReservationProcessor;

    public ErpInvReservationBizModel(){
        setEntityName(ErpInvReservation.class.getName());
    }

    @Override
    @BizMutation
    public ErpInvReservation createReservation(@Name("request") ReservationCreateRequest request,
                                               IServiceContext context) {
        return createReservationProcessor.createReservation(request, context);
    }

    @Override
    @BizMutation
    public ErpInvReservation releaseReservation(@Name("sourceBillType") String sourceBillType,
                                                @Name("sourceBillCode") String sourceBillCode,
                                                @Name("reason") String reason,
                                                IServiceContext context) {
        return releaseReservationProcessor.releaseReservation(sourceBillType, sourceBillCode, reason, context);
    }

    @Override
    @BizMutation
    public ErpInvReservation consumeReservation(@Name("request") ReservationConsumeRequest request,
                                                IServiceContext context) {
        return consumeReservationProcessor.consumeReservation(request, context);
    }

    /**
     * 红冲回退领料消耗（consumeReservation 逆操作，P1-CK-mfg-003）。
     * 行维度回退 consumedQuantity −= 实回退、库存余额预留量 += 实回退（min 封顶于已消耗）。
     *
     * @return 回退后的预留头；查无预留记录返回 null（no-op，零写入）
     */
    @BizMutation
    public ErpInvReservation unconsumeReservation(@Name("request") ReservationConsumeRequest request,
                                                  IServiceContext context) {
        return unconsumeReservationProcessor.unconsumeReservation(request, context);
    }
}
