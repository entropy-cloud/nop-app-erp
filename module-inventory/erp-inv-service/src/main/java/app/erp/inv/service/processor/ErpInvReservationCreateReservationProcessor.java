package app.erp.inv.service.processor;

import app.erp.inv.biz.ReservationCreateRequest;
import app.erp.inv.biz.ReservationLineRequest;
import app.erp.inv.dao.ErpInvDaoConstants;
import app.erp.inv.dao.entity.ErpInvReservation;
import app.erp.inv.dao.entity.ErpInvReservationLine;
import app.erp.inv.dao.entity.ErpInvStockBalance;
import io.nop.api.core.time.CoreMetrics;
import io.nop.commons.util.StringHelper;
import io.nop.core.context.IServiceContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.math.BigDecimal;
import io.nop.dao.api.IEntityDao;

import java.util.List;
import java.util.Objects;

/**
 * 库存预留创建 per-mutation Processor（WI5，roadmap M4–M6 §F.2 拆分；PROC-01 复议推翻 D4 裁决）。
 * 自包含建头（status=OPEN）+ 行编排：reservedQuantity = min(需求, 可用量)，
 * 行维度库存余额 {@code reservedQuantity += 实际预留量}（经
 * {@code StockMoveBookkeeper#updateBalanceWithRetry} 乐观锁 + 重试）。
 * 幂等：同 (sourceBillType, sourceBillCode) 已存在未取消预留 → 返回既有头。
 */
public class ErpInvReservationCreateReservationProcessor extends AbstractErpInvReservationWriteProcessor {

    private static final Logger LOG = LoggerFactory.getLogger(ErpInvReservationCreateReservationProcessor.class);

    private static final String CODE_PREFIX = "RSV-";

    public ErpInvReservation createReservation(ReservationCreateRequest request, IServiceContext context) {
        if (request == null) {
            return null;
        }
        // 幂等：同 (sourceBillType, sourceBillCode) 已存在未取消预留 → 返回既有头（不重复预留/占用）
        ErpInvReservation existing = findHeader(request.getSourceBillType(), request.getSourceBillCode());
        if (existing != null && !Objects.equals(existing.getStatus(), ErpInvDaoConstants.RESERVATION_STATUS_CANCELLED)) {
            LOG.info("createReservation idempotent hit: sourceBillType={}, sourceBillCode={}, reservationId={}",
                    request.getSourceBillType(), request.getSourceBillCode(), existing.getId());
            return existing;
        }

        IEntityDao<ErpInvReservation> dao = reservationDao();
        ErpInvReservation header = dao.newEntity();
        header.setCode(CODE_PREFIX + StringHelper.generateUUID());
        header.setOrgId(request.getOrgId());
        header.setBusinessDate(request.getBusinessDate() != null ? request.getBusinessDate() : CoreMetrics.today());
        header.setSourceBillType(request.getSourceBillType());
        header.setSourceBillCode(request.getSourceBillCode());
        header.setReservedForPartnerId(request.getReservedForPartnerId());
        header.setRemark(request.getRemark());
        header.setStatus(ErpInvDaoConstants.RESERVATION_STATUS_OPEN);
        dao.saveEntity(header);

        List<ReservationLineRequest> lineReqs = request.getLines();
        if (lineReqs != null) {
            int lineNo = 1;
            for (ReservationLineRequest lineReq : lineReqs) {
                createReservationLine(header, lineReq, lineNo++);
            }
        }
        return header;
    }

    /**
     * 创建单条预留行：reservedQuantity = min(requested, 可用量)，库存余额 reservedQuantity 同步增加。
     * 仓库缺失或需求非正 → 跳过该行 LOG.warn（不阻断创建）。
     */
    protected void createReservationLine(ErpInvReservation header, ReservationLineRequest lineReq, int lineNo) {
        if (lineReq == null || lineReq.getMaterialId() == null || lineReq.getWarehouseId() == null
                || lineReq.getUomId() == null) {
            LOG.warn("createReservation skip reservation line (materialId/warehouseId/uomId missing): sourceBillCode={}, lineNo={}",
                    header.getSourceBillCode(), lineNo);
            return;
        }
        BigDecimal requested = nz(lineReq.getRequestedQuantity());
        if (requested.signum() <= 0) {
            return;
        }
        ErpInvStockBalance balance = findOrNewBalance(header.getOrgId(), lineReq);
        BigDecimal available = nz(balance.getAvailableQuantity());
        BigDecimal reservedQty = requested.min(available.max(BigDecimal.ZERO));

        IEntityDao<ErpInvReservationLine> lineDao = reservationLineDao();
        ErpInvReservationLine line = lineDao.newEntity();
        line.setReservationId(header.getId());
        line.setLineNo(lineNo);
        line.setMaterialId(lineReq.getMaterialId());
        line.setSkuId(lineReq.getSkuId());
        line.setWarehouseId(lineReq.getWarehouseId());
        line.setLocationId(lineReq.getLocationId());
        line.setBatchNo(lineReq.getBatchNo());
        line.setReservedQuantity(reservedQty);
        line.setConsumedQuantity(BigDecimal.ZERO);
        line.setUomId(lineReq.getUomId());
        line.setSourceLineCode(lineReq.getSourceLineCode());
        lineDao.saveEntity(line);

        if (reservedQty.signum() > 0) {
            final BigDecimal delta = reservedQty;
            bookkeeper.updateBalanceWithRetry(balance, b -> {
                b.setReservedQuantity(nz(b.getReservedQuantity()).add(delta));
                bookkeeper.recomputeAvailable(b);
            });
        }
    }
}
