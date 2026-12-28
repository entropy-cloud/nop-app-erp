
package app.erp.log.service.entity;

import app.erp.log.biz.IErpLogDeliveryBookingBiz;
import app.erp.log.dao.entity.ErpLogDeliveryBooking;
import app.erp.log.service.processor.ErpLogDeliveryBookingBookProcessor;
import app.erp.log.service.processor.ErpLogDeliveryBookingReleaseForShipmentProcessor;
import app.erp.log.service.ErpLogConstants;
import app.erp.log.service.ErpLogErrors;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.config.AppConfig;
import io.nop.api.core.exceptions.NopException;
import io.nop.api.core.annotations.biz.BizAction;
import io.nop.api.core.annotations.biz.BizModel;
import io.nop.api.core.annotations.biz.BizMutation;
import io.nop.api.core.annotations.core.Name;
import io.nop.api.core.convert.ConvertHelper;
import io.nop.biz.crud.CrudBizModel;
import app.erp.common.service.AbstractErpCrudBizModel;
import io.nop.core.context.IServiceContext;
import jakarta.inject.Inject;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static io.nop.api.core.beans.FilterBeans.eq;

/**
 * 配送时段预约容量引擎（RC-R1.84 / P1-RC-086，UC-LOG-07，delivery-window.md 契约物化）。
 *
 * <p>{@link #book}：窗口有效期内（isActive + effectiveFrom/effectiveTo）+ 星期匹配 +
 * {@code currentBooked < maxCapacity} 容量守卫 → 创建 BOOKED 预约 + {@code currentBooked += 1}；
 * 同一发运单重复预约幂等拒绝（应用层守卫 + DB {@code UK_LOG_DELIVERY_BOOKING_SHIPMENT(shipmentId,delVersion)} 并发兜底）。
 *
 * <p>{@link #releaseForShipment}：发运单 CANCELLED/DELIVERED 迁移点后置释放（{@code GatewayDispatcher} 联动，
 * 失败隔离不阻断主状态迁移）+ {@code currentBooked -= 1} 下限 0 守卫；无有效预约幂等 no-op。
 *
 * <p>容器计数更新经 {@code ErpLogDeliveryWindow.version} 乐观锁防并发超卖（updateEntity 冲突时事务失败回滚，
 * 双读同值只有一笔提交成功）。{@link #markMissed} 爽约费读 {@code erp-log.booking-missed-fee} 系统参数
 * （L1「爽约费金额从系统参数配置读取」，默认 0）+ priorityScore 提升（优先重新预约权）。
 */
@BizModel("ErpLogDeliveryBooking")
public class ErpLogDeliveryBookingBizModel extends AbstractErpCrudBizModel<ErpLogDeliveryBooking> implements IErpLogDeliveryBookingBiz {

    @Inject
    ErpLogDeliveryBookingBookProcessor bookProcessor;
    @Inject
    ErpLogDeliveryBookingReleaseForShipmentProcessor releaseForShipmentProcessor;

    public ErpLogDeliveryBookingBizModel() {
        setEntityName(ErpLogDeliveryBooking.class.getName());
    }

    @Override
    @BizMutation
    public ErpLogDeliveryBooking book(@Name("shipmentId") String shipmentId,
                                      @Name("windowId") String windowId,
                                      @Name("bookedDate") LocalDate bookedDate,
                                      IServiceContext context) {
        return bookProcessor.book(shipmentId, windowId, bookedDate, context);
    }

    @Override
    @BizMutation
    public void releaseForShipment(@Name("shipmentId") String shipmentId, IServiceContext context) {
        releaseForShipmentProcessor.releaseForShipment(shipmentId, context);
    }

    @Override
    @BizMutation
    public ErpLogDeliveryBooking markArrived(@Name("shipmentId") String shipmentId, IServiceContext context) {
        ErpLogDeliveryBooking booking = requireActiveBooking(shipmentId, context);
        if (!ErpLogConstants.BOOKING_STATUS_BOOKED.equals(booking.getStatus())
                && !ErpLogConstants.BOOKING_STATUS_CONFIRMED.equals(booking.getStatus())) {
            throw new NopException(ErpLogErrors.ERR_LOG_BOOKING_ILLEGAL_STATUS)
                    .param(ErpLogErrors.ARG_CURRENT_STATUS, booking.getStatus())
                    .param(ErpLogErrors.ARG_EXPECTED_STATUS,
                            ErpLogConstants.BOOKING_STATUS_BOOKED + "/" + ErpLogConstants.BOOKING_STATUS_CONFIRMED);
        }
        booking.setStatus(ErpLogConstants.BOOKING_STATUS_ARRIVED);
        updateEntity(booking, null, context);
        return booking;
    }

    @Override
    @BizMutation
    public ErpLogDeliveryBooking markMissed(@Name("shipmentId") String shipmentId, IServiceContext context) {
        ErpLogDeliveryBooking booking = requireActiveBooking(shipmentId, context);
        if (!ErpLogConstants.BOOKING_STATUS_BOOKED.equals(booking.getStatus())
                && !ErpLogConstants.BOOKING_STATUS_CONFIRMED.equals(booking.getStatus())) {
            throw new NopException(ErpLogErrors.ERR_LOG_BOOKING_ILLEGAL_STATUS)
                    .param(ErpLogErrors.ARG_CURRENT_STATUS, booking.getStatus())
                    .param(ErpLogErrors.ARG_EXPECTED_STATUS,
                            ErpLogConstants.BOOKING_STATUS_BOOKED + "/" + ErpLogConstants.BOOKING_STATUS_CONFIRMED);
        }
        booking.setStatus(ErpLogConstants.BOOKING_STATUS_MISSED);
        // L1 UC-LOG-07：爽约费金额从系统参数配置读取（默认 0）
        BigDecimal missedFee = AppConfig.var(ErpLogConstants.CONFIG_BOOKING_MISSED_FEE, BigDecimal.ZERO);
        booking.setMissedFee(missedFee);
        // 爽约后 priorityScore 提升获得优先重新预约权
        int score = booking.getPriorityScore() == null ? 0 : booking.getPriorityScore();
        booking.setPriorityScore(score + ErpLogConstants.BOOKING_MISSED_PRIORITY_SCORE_STEP);
        updateEntity(booking, null, context);
        return booking;
    }

    @Override
    @BizAction
    public ErpLogDeliveryBooking findActiveByShipment(@Name("shipmentId") String shipmentId, IServiceContext context) {
        if (shipmentId == null) {
            return null;
        }
        QueryBean q = new QueryBean();
        q.addFilter(eq("shipmentId", shipmentId));
        // status 的 xmeta 过滤面不支持 ne，eq 检索后内存剔除 CANCELLED（参重复发运守卫范式）
        List<ErpLogDeliveryBooking> bookings = findList(q, null, context);
        ErpLogDeliveryBooking found = null;
        for (ErpLogDeliveryBooking booking : bookings) {
            if (ErpLogConstants.BOOKING_STATUS_CANCELLED.equals(booking.getStatus())) {
                continue;
            }
            if (found == null || idOrder(booking, found) > 0) {
                found = booking;
            }
        }
        return found;
    }

    // seq-string id 数值序比较（id 为 String 后保留取 id 最大者语义，contract idOrder 同型）
    private int idOrder(ErpLogDeliveryBooking booking, ErpLogDeliveryBooking found) {
        return Long.compare(ConvertHelper.toLong(booking.getId()), ConvertHelper.toLong(found.getId()));
    }

    private ErpLogDeliveryBooking requireActiveBooking(String shipmentId, IServiceContext context) {
        ErpLogDeliveryBooking booking = findActiveByShipment(shipmentId, context);
        if (booking == null) {
            throw new NopException(ErpLogErrors.ERR_LOG_BOOKING_NOT_FOUND)
                    .param(ErpLogErrors.ARG_SHIPMENT_ID, shipmentId);
        }
        return booking;
    }

}
