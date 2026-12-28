package app.erp.inv.service.processor;

import app.erp.inv.dao.ErpInvDaoConstants;
import app.erp.inv.dao.entity.ErpInvReservation;
import app.erp.inv.dao.entity.ErpInvReservationLine;
import io.nop.core.context.IServiceContext;

import java.math.BigDecimal;
import java.util.List;

/**
 * 库存预留释放 per-mutation Processor（WI5，roadmap M4–M6 §F.2 拆分；PROC-01 复议推翻 D4 裁决）。
 * 释放未消耗部分 + 库存余额 {@code reservedQuantity -=}，头 status 按 D2 裁决映射
 * （CANCELLED / CONSUMED / PARTIALLY_CONSUMED）；no-op：查无预留 → 静默返回 null（零异常零写入，MINOR-4）。
 */
public class ErpInvReservationReleaseReservationProcessor extends AbstractErpInvReservationWriteProcessor {

    public ErpInvReservation releaseReservation(String sourceBillType, String sourceBillCode, String reason,
                                                IServiceContext context) {
        // no-op 语义（MINOR-4）：查无预留记录 → 静默返回 null（零异常零写入）
        ErpInvReservation header = findHeader(sourceBillType, sourceBillCode);
        if (header == null) {
            return null;
        }
        List<ErpInvReservationLine> lines = loadLines(header.getId());
        BigDecimal remainingTotal = BigDecimal.ZERO;
        for (ErpInvReservationLine line : lines) {
            BigDecimal remaining = nz(line.getReservedQuantity()).subtract(nz(line.getConsumedQuantity()));
            remainingTotal = remainingTotal.add(remaining);
            if (remaining.signum() <= 0) {
                continue;
            }
            releaseBalance(header.getOrgId(), line, remaining);
            // 释放未消耗部分：reservedQuantity 归位至 consumedQuantity（行释放语义，L1 ⑦）
            line.setReservedQuantity(nz(line.getConsumedQuantity()));
            reservationLineDao().updateEntity(line);
        }
        header.setStatus(resolveReleaseStatus(reason, remainingTotal));
        reservationDao().updateEntity(header);
        return header;
    }
}
