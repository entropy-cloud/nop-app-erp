package app.erp.log.service.processor;

import app.erp.log.biz.IErpLogDeliveryWindowBiz;
import app.erp.log.biz.IErpLogShipmentBiz;
import app.erp.log.dao.entity.ErpLogDeliveryBooking;
import app.erp.log.dao.entity.ErpLogDeliveryWindow;
import app.erp.log.dao.entity.ErpLogShipment;
import app.erp.log.service.ErpLogConstants;
import app.erp.log.service.ErpLogErrors;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.exceptions.NopException;
import io.nop.api.core.time.CoreMetrics;
import io.nop.api.core.convert.ConvertHelper;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;

import java.time.LocalDate;
import java.util.List;

import static io.nop.api.core.beans.FilterBeans.eq;

// 族 A/U20 豁免登记：本类为非 BizModel 服务组件（processor-extension-pattern 惯例）；daoFor 目标（ErpLogDeliveryBooking）
// =同域实体查询/写入（active 预约检索 + 预约落库），逐条 I*Biz 管道不适用（同实体 self-inject 循环依赖）。
/**
 * ErpLogDeliveryBooking book per-mutation Processor（R6.7，{@code processor-extension-pattern.md} 每 mutation 一 Processor）。
 *
 * <p>窗口有效期内（isActive + effectiveFrom/effectiveTo）+ 星期匹配 + {@code currentBooked < maxCapacity}
 * 容量守卫 → 创建 BOOKED 预约 + {@code currentBooked += 1}；同一发运单重复预约幂等拒绝
 * （应用层守卫 + DB {@code UK_LOG_DELIVERY_BOOKING_SHIPMENT(shipmentId,delVersion)} 并发兜底）。
 * 预约时机白名单（P3-CK-log-013-r3 修复面，owner doc delivery-window.md D2 裁决）随编排迁移：
 * 仅发运单 DRAFT/ADVISED 期可预约占窗。
 *
 * <p><b>超卖保护语义保持</b>：容器计数更新经 {@code ErpLogDeliveryWindow.version} 乐观锁防并发超卖
 * （{@code deliveryWindowBiz.updateEntity} 冲突时事务失败回滚，双读同值只有一笔提交成功），与原 BizModel
 * 内联编排逐行等价。原 BizModel 为单行委托，编排位置迁移，业务语义不变。下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpLogDeliveryBookingBookProcessor {

    @Inject
    IErpLogShipmentBiz shipmentBiz;

    @Inject
    IErpLogDeliveryWindowBiz deliveryWindowBiz;

    @Inject
    IDaoProvider daoProvider;

    public ErpLogDeliveryBooking book(String shipmentId, String windowId, LocalDate bookedDate, IServiceContext context) {
        ErpLogShipment shipment = shipmentBiz.requireEntity(shipmentId, null, context);
        // 预约时机白名单（P3-CK-log-013-r3 修复面，owner doc delivery-window.md D2 裁决）：
        // BOOKED = 预约创建态，仅发运单 DRAFT/ADVISED 期可预约占窗；DISPATCHED/IN_TRANSIT 在途运单
        // 不再放行（原仅拒 CANCELLED/DELIVERED 使在途单可预约新窗口侵占容量）。
        if (!ErpLogConstants.SHIPMENT_STATUS_DRAFT.equals(shipment.getStatus())
                && !ErpLogConstants.SHIPMENT_STATUS_ADVISED.equals(shipment.getStatus())) {
            throw new NopException(ErpLogErrors.ERR_LOG_SHIPMENT_ILLEGAL_TRANSITION)
                    .param(ErpLogErrors.ARG_SHIPMENT_CODE, shipment.getCode())
                    .param(ErpLogErrors.ARG_CURRENT_STATUS, shipment.getStatus())
                    .param(ErpLogErrors.ARG_EXPECTED_STATUS,
                            ErpLogConstants.SHIPMENT_STATUS_DRAFT + "/" + ErpLogConstants.SHIPMENT_STATUS_ADVISED);
        }
        if (findActiveByShipment(shipmentId) != null) {
            throw new NopException(ErpLogErrors.ERR_LOG_BOOKING_DUPLICATE)
                    .param(ErpLogErrors.ARG_SHIPMENT_ID, shipmentId);
        }

        ErpLogDeliveryWindow window = deliveryWindowBiz.get(windowId, false, context);
        if (window == null) {
            throw new NopException(ErpLogErrors.ERR_LOG_BOOKING_WINDOW_NOT_BOOKABLE)
                    .param(ErpLogErrors.ARG_WINDOW_ID, windowId)
                    .param(ErpLogErrors.ARG_BOOKED_DATE, bookedDate);
        }
        validateWindowBookable(window, bookedDate);

        Integer current = window.getCurrentBooked() == null ? 0 : window.getCurrentBooked();
        Integer max = window.getMaxCapacity() == null ? 0 : window.getMaxCapacity();
        if (current >= max) {
            throw new NopException(ErpLogErrors.ERR_LOG_BOOKING_CAPACITY_FULL)
                    .param(ErpLogErrors.ARG_WINDOW_ID, windowId)
                    .param(ErpLogErrors.ARG_CURRENT_BOOKED, current)
                    .param(ErpLogErrors.ARG_MAX_CAPACITY, max);
        }

        ErpLogDeliveryBooking booking = dao().newEntity();
        booking.setShipmentId(shipmentId);
        booking.setWindowId(windowId);
        booking.setOrgId(window.getOrgId());
        booking.setBookedDate(bookedDate);
        booking.setBookedTime(window.getStartTime());
        booking.setStatus(ErpLogConstants.BOOKING_STATUS_BOOKED);
        booking.setPriorityScore(0);
        dao().saveEntity(booking);

        window.setCurrentBooked(current + 1);
        deliveryWindowBiz.updateEntity(window, null, context);
        return booking;
    }

    // ---------- helpers ----------

    /** 同 BizModel {@code findActiveByShipment} 语义的 raw dao 等价（eq 检索后内存剔除 CANCELLED，取 id 数值序最大者）。 */
    protected ErpLogDeliveryBooking findActiveByShipment(String shipmentId) {
        if (shipmentId == null) {
            return null;
        }
        QueryBean q = new QueryBean();
        q.addFilter(eq("shipmentId", shipmentId));
        List<ErpLogDeliveryBooking> bookings = dao().findAllByQuery(q);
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

    /** 窗口可预约性：isActive + 预约日期在 [effectiveFrom, effectiveTo] 生效期内 + 星期匹配（L1 按星期过滤）。 */
    protected void validateWindowBookable(ErpLogDeliveryWindow window, LocalDate bookedDate) {
        LocalDate today = CoreMetrics.today();
        boolean active = !Boolean.FALSE.equals(window.getIsActive());
        LocalDate from = window.getEffectiveFrom();
        LocalDate to = window.getEffectiveTo();
        boolean inEffect = (from == null || !today.isBefore(from)) && (to == null || !today.isAfter(to));
        if (!active || !inEffect) {
            throw new NopException(ErpLogErrors.ERR_LOG_BOOKING_WINDOW_NOT_BOOKABLE)
                    .param(ErpLogErrors.ARG_WINDOW_ID, window.getId())
                    .param(ErpLogErrors.ARG_BOOKED_DATE, bookedDate);
        }
        if (bookedDate != null && window.getWeekday() != null
                && window.getWeekday() != bookedDate.getDayOfWeek().getValue()) {
            throw new NopException(ErpLogErrors.ERR_LOG_BOOKING_WEEKDAY_MISMATCH)
                    .param(ErpLogErrors.ARG_BOOKED_DATE, bookedDate)
                    .param(ErpLogErrors.ARG_WINDOW_ID, window.getId())
                    .param(ErpLogErrors.ARG_WEEKDAY, window.getWeekday());
        }
    }

    protected IEntityDao<ErpLogDeliveryBooking> dao() {
        return daoProvider.daoFor(ErpLogDeliveryBooking.class);
    }
}
