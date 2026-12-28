package app.erp.crm.biz;

import io.nop.api.core.annotations.data.DataBean;

import java.math.BigDecimal;

/**
 * CPQ 报价定价上下文入参（{@code IErpCrmProductConfiguratorBiz.generateQuote} 的
 * {@code priceRuleContext}）。
 *
 * <p>字段名 = 原 raw Map 键名（行为等价重构，plan 2026-12-28-2230-biz-param-contract-refactor-plan）。
 * bundlePricing 路径仅消费 currencyId；price-rule 路径消费全部五键。null 字段 = 未提供。
 */
@DataBean
public class PriceRuleContextInput {

    private String currencyId;
    private String productId;
    private String customerId;
    private BigDecimal quantity;
    private BigDecimal basePrice;

    public String getCurrencyId() {
        return currencyId;
    }

    public void setCurrencyId(String currencyId) {
        this.currencyId = currencyId;
    }

    public String getProductId() {
        return productId;
    }

    public void setProductId(String productId) {
        this.productId = productId;
    }

    public String getCustomerId() {
        return customerId;
    }

    public void setCustomerId(String customerId) {
        this.customerId = customerId;
    }

    public BigDecimal getQuantity() {
        return quantity;
    }

    public void setQuantity(BigDecimal quantity) {
        this.quantity = quantity;
    }

    public BigDecimal getBasePrice() {
        return basePrice;
    }

    public void setBasePrice(BigDecimal basePrice) {
        this.basePrice = basePrice;
    }
}
