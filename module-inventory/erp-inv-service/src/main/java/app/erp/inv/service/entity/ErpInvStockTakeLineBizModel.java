package app.erp.inv.service.entity;

import io.nop.api.core.annotations.biz.BizModel;
import io.nop.api.core.annotations.biz.BizMutation;
import io.nop.api.core.annotations.core.Name;
import io.nop.api.core.annotations.core.Optional;
import io.nop.biz.crud.CrudBizModel;
import io.nop.core.context.IServiceContext;
import app.erp.common.service.AbstractErpCrudBizModel;
import app.erp.inv.biz.IErpInvStockTakeLineBiz;
import app.erp.inv.dao.entity.ErpInvStockTakeLine;
import app.erp.inv.service.processor.ErpInvStockTakeLineScanSaveProcessor;

import java.math.BigDecimal;
import jakarta.inject.Inject;

/**
 * 盘点行 BizModel。{@code scanSave}（plan 2026-10-05-0400-2，UC-INV-05/US-IV-05 PDA 场景 5）
 * 编排已迁至 per-mutation Processor {@link ErpInvStockTakeLineScanSaveProcessor}
 * （R6.7，processor-extension-pattern 每 mutation 一 Processor）；本类仅保留薄委托。
 */
@BizModel("ErpInvStockTakeLine")
public class ErpInvStockTakeLineBizModel extends AbstractErpCrudBizModel<ErpInvStockTakeLine> implements IErpInvStockTakeLineBiz {

    @Inject
    ErpInvStockTakeLineScanSaveProcessor scanSaveProcessor;

    public ErpInvStockTakeLineBizModel(){
        setEntityName(ErpInvStockTakeLine.class.getName());
    }

    @BizMutation
    public ErpInvStockTakeLine scanSave(@Name("takeId") @Optional String takeId,
                                        @Name("takeCode") @Optional String takeCode,
                                        @Name("skuBarcode") String skuBarcode,
                                        @Name("locationCode") @Optional String locationCode,
                                        @Name("actualQuantity") BigDecimal actualQuantity,
                                        IServiceContext context) {
        return scanSaveProcessor.scanSave(takeId, takeCode, skuBarcode, locationCode, actualQuantity, context);
    }
}
