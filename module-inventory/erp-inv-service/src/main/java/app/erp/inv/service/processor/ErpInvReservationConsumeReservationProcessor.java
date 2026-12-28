package app.erp.inv.service.processor;

import app.erp.inv.biz.ReservationConsumeLine;
import app.erp.inv.biz.ReservationConsumeRequest;
import app.erp.inv.dao.ErpInvDaoConstants;
import app.erp.inv.dao.entity.ErpInvReservation;
import app.erp.inv.dao.entity.ErpInvReservationLine;
import io.nop.core.context.IServiceContext;

import java.math.BigDecimal;

import java.util.List;
import java.util.Objects;

/**
 * 库存预留领料消耗 per-mutation Processor（WI5，roadmap M4–M6 §F.2 拆分；PROC-01 复议推翻 D4 裁决）。
 * 消耗编排：consumedQuantity += 实耗 / reservedQuantity -= / 库存余额.预留量 -=，
 * 超出未消耗量部分按 min 语义封顶（超预留警告由 mfg 侧按 D1 裁决）；
 * no-op：查无预留 / 已取消 / 无行 / 无消耗行 → 静默返回。
 */
public class ErpInvReservationConsumeReservationProcessor extends AbstractErpInvReservationWriteProcessor {

    public ErpInvReservation consumeReservation(ReservationConsumeRequest request, IServiceContext context) {
        if (request == null) {
            return null;
        }
        // no-op 语义（MINOR-4）：查无预留记录 → 静默返回 null（零异常零写入）
        ErpInvReservation header = findHeader(request.getSourceBillType(), request.getSourceBillCode());
        if (header == null) {
            return null;
        }
        // 已取消/已过期预留不再消耗（防御：正常流程不会走到）
        if (Objects.equals(header.getStatus(), ErpInvDaoConstants.RESERVATION_STATUS_CANCELLED)) {
            return header;
        }
        List<ErpInvReservationLine> lines = loadLines(header.getId());
        if (lines.isEmpty()) {
            return header;
        }
        List<ReservationConsumeLine> consumeLines = request.getLines();
        if (consumeLines == null) {
            return header;
        }
        boolean anyConsumed = false;
        for (ReservationConsumeLine consume : consumeLines) {
            if (consume == null || consume.getMaterialId() == null) {
                continue;
            }
            BigDecimal requested = nz(consume.getQuantity());
            if (requested.signum() <= 0) {
                continue;
            }
            BigDecimal consumed = consumeFromLines(header.getOrgId(), lines, consume, requested);
            anyConsumed = anyConsumed || consumed.signum() > 0;
        }
        if (anyConsumed) {
            header.setStatus(resolveConsumeStatus(lines));
            reservationDao().updateEntity(header);
        }
        return header;
    }
}
