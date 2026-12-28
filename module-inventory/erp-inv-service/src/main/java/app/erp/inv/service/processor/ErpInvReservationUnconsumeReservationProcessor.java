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
 * 库存预留红冲回退 per-mutation Processor（WI5，roadmap M4–M6 §F.2 拆分；PROC-01 复议推翻 D4 裁决）。
 * unconsumeReservation（consumeReservation 逆操作，P1-CK-mfg-003 红冲闭环）：
 * consumedQuantity −= 实回退 / 库存余额.预留量 += 实回退（乐观锁 + 重试），
 * 实回退 = min(请求量, 已消耗量)——不超过已消耗，不产生负消耗；
 * no-op：查无预留 / 已取消 / 无行 / 无消耗行 → 静默返回。
 */
public class ErpInvReservationUnconsumeReservationProcessor extends AbstractErpInvReservationWriteProcessor {

    public ErpInvReservation unconsumeReservation(ReservationConsumeRequest request, IServiceContext context) {
        if (request == null) {
            return null;
        }
        // no-op 语义（MINOR-4）：查无预留记录 → 静默返回 null（零异常零写入）
        ErpInvReservation header = findHeader(request.getSourceBillType(), request.getSourceBillCode());
        if (header == null) {
            return null;
        }
        // 已取消/已过期预留不再恢复（防御：正常流程不会走到）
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
        boolean anyRestored = false;
        for (ReservationConsumeLine consume : consumeLines) {
            if (consume == null || consume.getMaterialId() == null) {
                continue;
            }
            BigDecimal restored = restoreFromLines(header.getOrgId(), lines, consume);
            anyRestored = anyRestored || restored.signum() > 0;
        }
        if (anyRestored) {
            header.setStatus(resolveConsumeStatus(lines));
            reservationDao().updateEntity(header);
        }
        return header;
    }
}
