package app.erp.inv.service.processor;

import app.erp.inv.biz.ReservationConsumeLine;
import app.erp.inv.biz.ReservationLineRequest;
import app.erp.inv.dao.ErpInvDaoConstants;
import app.erp.inv.service.ErpInvConstants;
import app.erp.inv.dao.entity.ErpInvReservation;
import app.erp.inv.dao.entity.ErpInvReservationLine;
import app.erp.inv.dao.entity.ErpInvStockBalance;
import app.erp.inv.service.stock.StockMoveBookkeeper;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.api.core.beans.FilterBeans.isNull;

/**
 * 库存预留写路径 per-mutation Processor 共享基类（WI5，roadmap M4–M6 §F.2 拆分；
 * 方案 A shared-helper 先例：plan {@code 2026-07-25-1057-2} BudgetScenario）。
 * 承载 {@code ErpInvReservationBizModel} 四个写 mutation（create/consume/release/unconsume）
 * 原样搬移的共享 helper：头/行定位、余额查找与新建候选、行匹配、消耗/回退/释放编排原语、状态映射。
 * 纯代码搬移：乐观锁重试经 {@link StockMoveBookkeeper#updateBalanceWithRetry} 与 BigDecimal min 语义保持不变。
 *
 * <p>族 A/U20 豁免登记沿用：daoFor 目标（ErpInvReservation、ErpInvReservationLine、ErpInvStockBalance）
 * =同域实体只读批量聚合，逐条 I*Biz 管道不适用批量场景。
 */
public abstract class AbstractErpInvReservationWriteProcessor {

    protected static final Logger LOG = LoggerFactory.getLogger(AbstractErpInvReservationWriteProcessor.class);

    @Inject
    IDaoProvider daoProvider;

    @Inject
    IOrmTemplate ormTemplate;

    @Inject
    StockMoveBookkeeper bookkeeper;

    // ---------- 头/行定位 ----------

    protected ErpInvReservation findHeader(String sourceBillType, String sourceBillCode) {
        if (sourceBillType == null || sourceBillCode == null) {
            return null;
        }
        QueryBean q = new QueryBean();
        q.addFilter(eq("sourceBillType", sourceBillType));
        q.addFilter(eq("sourceBillCode", sourceBillCode));
        q.addOrderField("id", false);
        List<ErpInvReservation> list = reservationDao().findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    protected List<ErpInvReservationLine> loadLines(String reservationId) {
        IEntityDao<ErpInvReservationLine> dao = reservationLineDao();
        QueryBean q = new QueryBean();
        q.addFilter(eq("reservationId", reservationId));
        q.addOrderField("lineNo", false);
        return new ArrayList<>(dao.findAllByQuery(q));
    }

    // ---------- 消耗/回退编排 ----------

    /**
     * 按消耗行匹配预留行（materialId + warehouseId 精确优先，warehouseId 缺失/不匹配时回退 materialId-only），
     * 逐行消耗：consumedQuantity += 实耗、库存余额预留量 −= 实耗。
     * 实耗 = min(请求量, 该物料预留未消耗量=reservedQuantity−consumedQuantity)（超出封顶，D1）。
     * 行 reservedQuantity 保持初始预留量不变（L1 UC-MFG-08「释放未领料的预留(reservedQty − pickedQty)」语义载体）。
     *
     * @return 实际消耗量
     */
    protected BigDecimal consumeFromLines(String orgId, List<ErpInvReservationLine> lines,
                                          ReservationConsumeLine consume, BigDecimal requested) {
        List<ErpInvReservationLine> matched = matchLines(lines, consume);
        if (matched.isEmpty()) {
            return BigDecimal.ZERO;
        }
        BigDecimal remainingToConsume = requested;
        BigDecimal totalConsumed = BigDecimal.ZERO;
        for (ErpInvReservationLine line : matched) {
            if (remainingToConsume.signum() <= 0) {
                break;
            }
            BigDecimal lineRemaining = nz(line.getReservedQuantity()).subtract(nz(line.getConsumedQuantity()));
            if (lineRemaining.signum() <= 0) {
                continue;
            }
            BigDecimal take = remainingToConsume.min(lineRemaining);
            line.setConsumedQuantity(nz(line.getConsumedQuantity()).add(take));
            reservationLineDao().updateEntity(line);
            consumeBalance(orgId, line, take);
            totalConsumed = totalConsumed.add(take);
            remainingToConsume = remainingToConsume.subtract(take);
        }
        return totalConsumed;
    }

    protected List<ErpInvReservationLine> matchLines(List<ErpInvReservationLine> lines,
                                                     ReservationConsumeLine consume) {
        if (consume.getWarehouseId() != null) {
            List<ErpInvReservationLine> exact = new ArrayList<>();
            for (ErpInvReservationLine line : lines) {
                if (Objects.equals(line.getMaterialId(), consume.getMaterialId())
                        && Objects.equals(line.getWarehouseId(), consume.getWarehouseId())) {
                    exact.add(line);
                }
            }
            if (!exact.isEmpty()) {
                return exact;
            }
        }
        List<ErpInvReservationLine> fallback = new ArrayList<>();
        for (ErpInvReservationLine line : lines) {
            if (Objects.equals(line.getMaterialId(), consume.getMaterialId())) {
                fallback.add(line);
            }
        }
        return fallback;
    }

    /** 余额预留量 -= 实耗（乐观锁 + 重试）。余额行不存在则跳过（防御，不阻断消耗）。 */
    protected void consumeBalance(String orgId, ErpInvReservationLine line, BigDecimal qty) {
        ErpInvStockBalance balance = findBalance(orgId, line.getMaterialId(), line.getSkuId(),
                line.getWarehouseId(), line.getLocationId(), line.getBatchNo());
        if (balance == null) {
            LOG.warn("consumeReservation balance line not found, skipping balance consumption: materialId={}, warehouseId={}",
                    line.getMaterialId(), line.getWarehouseId());
            return;
        }
        final BigDecimal delta = qty;
        bookkeeper.updateBalanceWithRetry(balance, b -> {
            b.setReservedQuantity(nz(b.getReservedQuantity()).subtract(delta));
            bookkeeper.recomputeAvailable(b);
        });
    }

    /**
     * 按消耗行匹配预留行（与 {@link #consumeFromLines} 同匹配语义），逐行回退：
     * consumedQuantity −= 实回退、库存余额预留量 += 实回退。
     * 实回退 = min(请求量, 该行已消耗量 consumedQuantity)——不超过已消耗，不产生负消耗。
     *
     * @return 实际回退量
     */
    protected BigDecimal restoreFromLines(String orgId, List<ErpInvReservationLine> lines,
                                          ReservationConsumeLine consume) {
        List<ErpInvReservationLine> matched = matchLines(lines, consume);
        if (matched.isEmpty()) {
            return BigDecimal.ZERO;
        }
        BigDecimal remainingToRestore = nz(consume.getQuantity());
        BigDecimal totalRestored = BigDecimal.ZERO;
        for (ErpInvReservationLine line : matched) {
            if (remainingToRestore.signum() <= 0) {
                break;
            }
            BigDecimal lineConsumed = nz(line.getConsumedQuantity());
            if (lineConsumed.signum() <= 0) {
                continue;
            }
            BigDecimal take = remainingToRestore.min(lineConsumed);
            line.setConsumedQuantity(lineConsumed.subtract(take));
            reservationLineDao().updateEntity(line);
            restoreBalance(orgId, line, take);
            totalRestored = totalRestored.add(take);
            remainingToRestore = remainingToRestore.subtract(take);
        }
        return totalRestored;
    }

    /** 余额预留量 += 实回退（乐观锁 + 重试）。余额行不存在则跳过（防御，不阻断回退）。 */
    protected void restoreBalance(String orgId, ErpInvReservationLine line, BigDecimal qty) {
        ErpInvStockBalance balance = findBalance(orgId, line.getMaterialId(), line.getSkuId(),
                line.getWarehouseId(), line.getLocationId(), line.getBatchNo());
        if (balance == null) {
            LOG.warn("unconsumeReservation balance line not found, skipping balance restore: materialId={}, warehouseId={}",
                    line.getMaterialId(), line.getWarehouseId());
            return;
        }
        final BigDecimal delta = qty;
        bookkeeper.updateBalanceWithRetry(balance, b -> {
            b.setReservedQuantity(nz(b.getReservedQuantity()).add(delta));
            bookkeeper.recomputeAvailable(b);
        });
    }

    // ---------- 释放编排 ----------

    /** 余额预留量 -= 释放量（乐观锁 + 重试）。余额行不存在则跳过（防御，不阻断释放）。 */
    protected void releaseBalance(String orgId, ErpInvReservationLine line, BigDecimal qty) {
        ErpInvStockBalance balance = findBalance(orgId, line.getMaterialId(), line.getSkuId(),
                line.getWarehouseId(), line.getLocationId(), line.getBatchNo());
        if (balance == null) {
            LOG.warn("releaseReservation balance line not found, skipping balance release: materialId={}, warehouseId={}",
                    line.getMaterialId(), line.getWarehouseId());
            return;
        }
        final BigDecimal delta = qty;
        bookkeeper.updateBalanceWithRetry(balance, b -> {
            b.setReservedQuantity(nz(b.getReservedQuantity()).subtract(delta));
            bookkeeper.recomputeAvailable(b);
        });
    }

    /**
     * 释放语义状态映射（D2 裁决）：CANCELLED（取消全释放）→ CANCELLED；
     * COMPLETED（完工释放未领料）→ 剩余=0 已全领则 CONSUMED，有剩余释放则 PARTIALLY_CONSUMED。
     */
    protected String resolveReleaseStatus(String reason, BigDecimal remainingTotal) {
        if (ErpInvDaoConstants.RESERVATION_STATUS_CANCELLED.equals(reason)) {
            return ErpInvDaoConstants.RESERVATION_STATUS_CANCELLED;
        }
        if (remainingTotal.signum() == 0) {
            return ErpInvDaoConstants.RESERVATION_STATUS_CONSUMED;
        }
        return ErpInvDaoConstants.RESERVATION_STATUS_PARTIALLY_CONSUMED;
    }

    /** 消耗后头状态映射（D2）：全部行已领完（consumed == reserved）→ CONSUMED；部分 → PARTIALLY_CONSUMED；
     *  零消耗保持 OPEN。 */
    protected String resolveConsumeStatus(List<ErpInvReservationLine> lines) {
        boolean anyConsumed = false;
        boolean allConsumed = true;
        for (ErpInvReservationLine line : lines) {
            BigDecimal consumed = nz(line.getConsumedQuantity());
            if (consumed.signum() > 0) {
                anyConsumed = true;
            }
            if (consumed.compareTo(nz(line.getReservedQuantity())) != 0) {
                allConsumed = false;
            }
        }
        if (!anyConsumed) {
            return ErpInvDaoConstants.RESERVATION_STATUS_OPEN;
        }
        return allConsumed ? ErpInvDaoConstants.RESERVATION_STATUS_CONSUMED
                : ErpInvDaoConstants.RESERVATION_STATUS_PARTIALLY_CONSUMED;
    }

    // ---------- 余额定位 ----------

    /**
     * 按自然键查询余额（镜像 {@link StockMoveBookkeeper#findBalance} 语义：locationId/batchNo 非空才过滤，
     *  owner 维度仅 ownership-tracking-enabled 时入键——与库存移动单路径查询口径一致）。
     */
    protected ErpInvStockBalance findBalance(String orgId, String materialId, String skuId, String warehouseId,
                                             String locationId, String batchNo) {
        // P1-CK-inv-002：镜像 StockMoveBookkeeper.findBalance 自然键精确匹配（skuId 过滤 + nullable IS NULL）
        IEntityDao<ErpInvStockBalance> dao = balanceDao();
        QueryBean q = new QueryBean();
        q.addFilter(eq("orgId", orgId));
        q.addFilter(eq("materialId", materialId));
        if (skuId != null) {
            q.addFilter(eq("skuId", skuId));
        } else {
            q.addFilter(isNull("skuId"));
        }
        q.addFilter(eq("warehouseId", warehouseId));
        if (locationId != null) {
            q.addFilter(eq("locationId", locationId));
        } else {
            q.addFilter(isNull("locationId"));
        }
        if (batchNo != null) {
            q.addFilter(eq("batchNo", batchNo));
        } else {
            q.addFilter(isNull("batchNo"));
        }
        if (bookkeeper.isOwnershipTrackingEnabled()) {
            q.addFilter(isNull("ownerId"));
        }
        List<ErpInvStockBalance> list = dao.findAllByQuery(q);
        return list.isEmpty() ? null : list.get(0);
    }

    /**
     * 按预留行维度查找余额（镜像 {@link StockMoveBookkeeper#upsertBalance} 的 findBalance 语义：
     * skuId 不参与过滤，locationId/batchNo 非空才过滤，owner 维度仅 ownership-tracking-enabled 时入键），
     * 不存在则新建候选（TRANSIENT，交由 updateBalanceWithRetry 的 INSERT 路径 + UK 冲突重试落盘）。
     * 查询前 flush 使同事务内已 queue 的余额/预留量可见。
     */
    protected ErpInvStockBalance findOrNewBalance(String orgId, ReservationLineRequest lineReq) {
        ormTemplate.flushSession();
        ErpInvStockBalance balance = findBalance(orgId, lineReq.getMaterialId(), lineReq.getSkuId(),
                lineReq.getWarehouseId(), lineReq.getLocationId(), lineReq.getBatchNo());
        if (balance != null) {
            return balance;
        }
        IEntityDao<ErpInvStockBalance> dao = balanceDao();
        ErpInvStockBalance fresh = dao.newEntity();
        fresh.setOrgId(orgId);
        fresh.setMaterialId(lineReq.getMaterialId());
        fresh.setSkuId(lineReq.getSkuId());
        fresh.setWarehouseId(lineReq.getWarehouseId());
        fresh.setLocationId(lineReq.getLocationId());
        fresh.setBatchNo(lineReq.getBatchNo());
        fresh.setTotalQuantity(BigDecimal.ZERO);
        fresh.setReservedQuantity(BigDecimal.ZERO);
        fresh.setLockedQuantity(BigDecimal.ZERO);
        fresh.setAvailableQuantity(BigDecimal.ZERO);
        fresh.setCostMethod(ErpInvConstants.COST_METHOD_MOVING_AVERAGE);
        fresh.setAvgCost(BigDecimal.ZERO);
        fresh.setTotalCost(BigDecimal.ZERO);
        fresh.setOwnershipType(ErpInvConstants.OWNERSHIP_TYPE_OWNED);
        if (bookkeeper.isOwnershipTrackingEnabled()) {
            fresh.setOwnerId(null);
        }
        return fresh;
    }

    // ---------- dao ----------

    protected IEntityDao<ErpInvReservation> reservationDao() {
        return daoProvider.daoFor(ErpInvReservation.class);
    }

    protected IEntityDao<ErpInvReservationLine> reservationLineDao() {
        return daoProvider.daoFor(ErpInvReservationLine.class);
    }

    protected IEntityDao<ErpInvStockBalance> balanceDao() {
        return daoProvider.daoFor(ErpInvStockBalance.class);
    }

    static BigDecimal nz(BigDecimal v) {
        return v != null ? v : BigDecimal.ZERO;
    }
}
