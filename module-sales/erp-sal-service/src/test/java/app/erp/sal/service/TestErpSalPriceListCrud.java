package app.erp.sal.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.graphql.core.ast.GraphQLOperationType;
import io.nop.graphql.core.engine.IGraphQLEngine;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * UC-SAL-11 价格清单 CRUD 冒烟测试（plan §Phase 3）。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-SAL-0034")
@Feature("SAL-PRICE-009")
public class TestErpSalPriceListCrud extends JunitAutoTestCase {

    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testCreateAndQuery() {
        Map<String, String> pre = createPrereqs();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("code", "PL-001");
        data.put("name", "VIP价格清单");
        data.put("currencyId", pre.get("currency"));
        data.put("customerGroupCode", "VIP");
        data.put("priority", 100);
        data.put("isActive", true);
        ApiResponse<?> created = executeRpc(GraphQLOperationType.mutation, "ErpSalPriceList__save",
                ApiRequest.build(Map.of("data", data)));
        assertEquals(0, created.getStatus());
        assertNotNull(fieldOf(created, "id"));

        ApiResponse<?> page = executeRpc(GraphQLOperationType.query, "ErpSalPriceList__findPage",
                ApiRequest.build(Map.of("limit", 10)));
        assertEquals(0, page.getStatus());
        assertTrue(((Number) fieldOf(page, "total")).intValue() >= 1);
    }

    @Test
    public void testPriceListLineRelation() {
        Map<String, String> pre = createPrereqs();
        Map<String, Object> headData = new LinkedHashMap<>();
        headData.put("code", "PL-002");
        headData.put("name", "清单-行测试");
        headData.put("currencyId", pre.get("currency"));
        headData.put("priority", 100);
        headData.put("isActive", true);
        ApiResponse<?> head = executeRpc(GraphQLOperationType.mutation, "ErpSalPriceList__save",
                ApiRequest.build(Map.of("data", headData)));
        String headId = String.valueOf(fieldOf(head, "id"));

        Map<String, Object> lineData = new LinkedHashMap<>();
        lineData.put("priceListId", headId);
        lineData.put("materialId", pre.get("material"));
        lineData.put("unitPrice", 88);
        lineData.put("minQuantity", 0);
        ApiResponse<?> line = executeRpc(GraphQLOperationType.mutation, "ErpSalPriceListLine__save",
                ApiRequest.build(Map.of("data", lineData)));
        assertEquals(0, line.getStatus());

        Map<String, Object> q = new LinkedHashMap<>();
        q.put("filter_priceListId", headId);
        q.put("limit", 10);
        ApiResponse<?> page = executeRpc(GraphQLOperationType.query, "ErpSalPriceListLine__findPage",
                ApiRequest.build(q));
        assertEquals(0, page.getStatus());
        assertTrue(((Number) fieldOf(page, "total")).intValue() >= 1);
    }

    // 方案 A 收敛：本文件 ApiResponse 字段读取统一经此单点访问器（多步链数据流经 _cases request 文件
    // + @var:/addVar 传递；ERP seq-default id 不被快照框架自动注册为 @var，见基类 M0.2 记录）。
    private static Object fieldOf(ApiResponse<?> response, String field) {
        return ((Map<?, ?>) response.getData()).get(field);
    }
    private Map<String, String> createPrereqs() {
        Map<String, String> ids = new LinkedHashMap<>();
        Map<String, Object> d_currency = new LinkedHashMap<>();
        d_currency.put("code", "CNY");
        d_currency.put("name", "元");
        ids.put("currency", String.valueOf(fieldOf(executeRpc(GraphQLOperationType.mutation, "ErpMdCurrency__save", ApiRequest.build(Map.of("data", d_currency))), "id")));
        Map<String, Object> d_uom = new LinkedHashMap<>();
        d_uom.put("code", "PCS");
        d_uom.put("name", "个");
        ids.put("uom", String.valueOf(fieldOf(executeRpc(GraphQLOperationType.mutation, "ErpMdUoM__save", ApiRequest.build(Map.of("data", d_uom))), "id")));
        Map<String, Object> d_material = new LinkedHashMap<>();
        d_material.put("code", "PL-MAT");
        d_material.put("name", "价格清单测试物料");
        d_material.put("materialType", "GOODS");
        d_material.put("uoMId", ids.get("uom"));
        d_material.put("status", "ACTIVE");
        ids.put("material", String.valueOf(fieldOf(executeRpc(GraphQLOperationType.mutation, "ErpMdMaterial__save", ApiRequest.build(Map.of("data", d_material))), "id")));
        return ids;
    }

    private ApiResponse<?> executeRpc(GraphQLOperationType opType, String action, ApiRequest<?> request) {
        return graphQLEngine.executeRpc(graphQLEngine.newRpcContext(opType, action, request));
    }
}
