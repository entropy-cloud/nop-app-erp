package app.erp.log.service.processor;

import app.erp.log.biz.IErpLogDeliveryWindowBiz;
import app.erp.log.dao.entity.ErpLogDeliveryBooking;
import app.erp.log.dao.entity.ErpLogDeliveryWindow;
import app.erp.log.service.ErpLogConstants;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.convert.ConvertHelper;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;

import java.util.List;

import static io.nop.api.core.beans.FilterBeans.eq;

// 族 A/U20 豁免登记：本类为非 BizModel 服务组件（processor-extension-pattern 惯例）；daoFor 目标（ErpLogDeliveryBooking）
// =同域实体查询/写入（active 预约检索 + 取消写回），逐条 I*Biz 管道不适用（同实体 self-inject 循环依赖）。
/**
 * ErpLogDeliveryBooking releaseForShipment per-mutation Processor（R6.7，{@code processor-extension-pattern.md}
 * 每 mutation 一 Processor）。
 *
 * <p>发运单 CANCELLED/DELIVERED 迁移点后置释放（{@code GatewayDispatcher} 联动，失败隔离不阻断主状态迁移）
 * + {@code currentBooked -= 1} 下限 0 守卫；无有效预约幂等 no-op。
 *
 * <p><b>no-throw/no-op 语义保持</b>：本方法经 {@code GatewayDispatcher} 失败隔离调用，编排体保持与原 BizModel
 * 内联实现逐行等价——无有效预约静默 return、window/currentBooked 空值与下限 0 守卫内联短路，
 * 不引入新异常路径。下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpLogDeliveryBookingReleaseForShipmentProcessor {

    @Inject
    IErpLogDeliveryWindowBiz deliveryWindowBiz;

    @Inject
    IDaoProvider daoProvider;

    public void releaseForShipment(String shipmentId, IServiceContext context) {
        ErpLogDeliveryBooking booking = findActiveByShipment(shipmentId);
        if (booking == null) {
            return;
        }
        booking.setStatus(ErpLogConstants.BOOKING_STATUS_CANCELLED);
        dao().updateEntity(booking);

        ErpLogDeliveryWindow window = deliveryWindowBiz.get(booking.getWindowId(), false, context);
        if (window != null && window.getCurrentBooked() != null && window.getCurrentBooked() > 0) {
            window.setCurrentBooked(window.getCurrentBooked() - 1);
            deliveryWindowBiz.updateEntity(window, null, context);
        }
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

    protected IEntityDao<ErpLogDeliveryBooking> dao() {
        return daoProvider.daoFor(ErpLogDeliveryBooking.class);
    }
}