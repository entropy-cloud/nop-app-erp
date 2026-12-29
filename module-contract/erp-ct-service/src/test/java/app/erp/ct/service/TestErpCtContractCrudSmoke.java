package app.erp.ct.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.graphql.core.IGraphQLExecutionContext;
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
 * Phase 4 CRUD 冒烟测试（contract 域）。
 *
 * <p>抽样实体（Phase 1 实体抽样规则）：主实体 ErpCtContract（覆盖新建/查询筛选/编辑保存/逻辑删除），
 * 头-行对 ErpCtContract(头) → ErpCtContractLine(行)，行实体 contractId 外键引用头实体主键，覆盖关系导航。
 *
 * <p>沿用 Phase 1 样板（-service 模块、JunitAutoTestCase、@NopTestConfig schema bootstrap、
 * _cases/ 快照）。多步 ID 在 Java 内传递；删除用例 DEL_VERSION 列以通配符 * 屏蔽时钟型非确定性。
 * 本域测试模块 test-scope 依赖 master-data-service 以注册跨域业务对象（ErpMd*），
 * 使 save 的跨域引用校验(validateRefValue)可在 H2 内存库通过；前置主数据由 createPrereqs() 自建。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-CT-0013")
@Feature("CT-LIFECYCLE-003")
public class TestErpCtContractCrudSmoke extends JunitAutoTestCase {

    @Inject
    IGraphQLEngine graphQLEngine;

    @Test
    public void testCreateHead() {
        Map<String, String> pre = createPrereqs();
        Map<String, Object> headData = new LinkedHashMap<>();
        headData.put("code", "SMOKE-CT");
        headData.put("contractName", "冒烟合同");
        headData.put("contractType", "PURCHASE");
        headData.put("contractDirection", "INBOUND");
        headData.put("partnerId", pre.get("partner"));
        headData.put("startDate", "2026-07-01");
        headData.put("endDate", "2027-07-01");
        headData.put("status", "DRAFT");
        ApiResponse<?> result = executeRpc(GraphQLOperationType.mutation, "ErpCtContract__save",
                ApiRequest.build(Map.of("data", headData)));

        assertEquals(0, result.getStatus());
        assertNotNull(fieldOf(result, "id"), "新建应返回非空 ID");
        output("response.json5", result);
    }

    @Test
    public void testQueryHead() {
        Map<String, String> pre = createPrereqs();
        Map<String, Object> headData = new LinkedHashMap<>();
        headData.put("code", "SMOKE-CT");
        headData.put("contractName", "冒烟合同");
        headData.put("contractType", "PURCHASE");
        headData.put("contractDirection", "INBOUND");
        headData.put("partnerId", pre.get("partner"));
        headData.put("startDate", "2026-07-01");
        headData.put("endDate", "2027-07-01");
        headData.put("status", "DRAFT");
        ApiResponse<?> created = executeRpc(GraphQLOperationType.mutation, "ErpCtContract__save",
                ApiRequest.build(Map.of("data", headData)));
        output("1_save_response.json5", created);

        ApiResponse<?> page = executeRpc(GraphQLOperationType.query, "ErpCtContract__findPage",
                ApiRequest.build(Map.of("limit", 10)));
        assertEquals(0, page.getStatus());
        assertTrue(((Number) fieldOf(page, "total")).intValue() >= 1, "查询应至少返回 1 条");
        output("response.json5", page);
    }

    @Test
    public void testUpdateHead() {
        Map<String, String> pre = createPrereqs();
        Map<String, Object> headData = new LinkedHashMap<>();
        headData.put("code", "SMOKE-CT");
        headData.put("contractName", "冒烟合同");
        headData.put("contractType", "PURCHASE");
        headData.put("contractDirection", "INBOUND");
        headData.put("partnerId", pre.get("partner"));
        headData.put("startDate", "2026-07-01");
        headData.put("endDate", "2027-07-01");
        headData.put("status", "DRAFT");
        ApiResponse<?> created = executeRpc(GraphQLOperationType.mutation, "ErpCtContract__save",
                ApiRequest.build(Map.of("data", headData)));
        output("1_save_response.json5", created);
        String id = String.valueOf(fieldOf(created, "id"));

        Map<String, Object> upd = new LinkedHashMap<>();
        upd.put("id", id);
        upd.put("remark", "冒烟-已修改");
        ApiResponse<?> updated = executeRpc(GraphQLOperationType.mutation, "ErpCtContract__update",
                ApiRequest.build(Map.of("data", upd)));
        assertEquals(0, updated.getStatus());
        assertEquals("冒烟-已修改", fieldOf(updated, "remark"), "编辑保存后字段应与输入一致");
        output("2_update_response.json5", updated);
    }

    @Test
    public void testDeleteHead() {
        Map<String, String> pre = createPrereqs();
        Map<String, Object> headData = new LinkedHashMap<>();
        headData.put("code", "SMOKE-CT");
        headData.put("contractName", "冒烟合同");
        headData.put("contractType", "PURCHASE");
        headData.put("contractDirection", "INBOUND");
        headData.put("partnerId", pre.get("partner"));
        headData.put("startDate", "2026-07-01");
        headData.put("endDate", "2027-07-01");
        headData.put("status", "DRAFT");
        ApiResponse<?> created = executeRpc(GraphQLOperationType.mutation, "ErpCtContract__save",
                ApiRequest.build(Map.of("data", headData)));
        output("1_save_response.json5", created);
        String id = String.valueOf(fieldOf(created, "id"));

        ApiResponse<?> deleted = executeRpc(GraphQLOperationType.mutation, "ErpCtContract__delete",
                ApiRequest.build(Map.of("id", id)));
        assertEquals(0, deleted.getStatus());

        ApiResponse<?> page = executeRpc(GraphQLOperationType.query, "ErpCtContract__findPage",
                ApiRequest.build(Map.of("limit", 10)));
        assertEquals(0, page.getStatus());
        assertEquals(0, ((Number) fieldOf(page, "total")).intValue(), "逻辑删除后查询应返回 0 条");
        output("response.json5", page);
    }

    @Test
    public void testLineRelation() {
        Map<String, String> pre = createPrereqs();
        Map<String, Object> headData = new LinkedHashMap<>();
        headData.put("code", "SMOKE-CT");
        headData.put("contractName", "冒烟合同");
        headData.put("contractType", "PURCHASE");
        headData.put("contractDirection", "INBOUND");
        headData.put("partnerId", pre.get("partner"));
        headData.put("startDate", "2026-07-01");
        headData.put("endDate", "2027-07-01");
        headData.put("status", "DRAFT");
        ApiResponse<?> head = executeRpc(GraphQLOperationType.mutation, "ErpCtContract__save",
                ApiRequest.build(Map.of("data", headData)));
        output("1_saveHead_response.json5", head);
        String headId = String.valueOf(fieldOf(head, "id"));

        Map<String, Object> lineData = new LinkedHashMap<>();
        lineData.put("lineNo", 1);
        lineData.put("contractId", headId);
        ApiResponse<?> line = executeRpc(GraphQLOperationType.mutation, "ErpCtContractLine__save",
                ApiRequest.build(Map.of("data", lineData)));
        assertEquals(0, line.getStatus());
        output("2_saveLine_response.json5", line);

        Map<String, Object> q = new LinkedHashMap<>();
        q.put("filter_contractId", headId);
        q.put("limit", 10);
        ApiResponse<?> page = executeRpc(GraphQLOperationType.query, "ErpCtContractLine__findPage",
                ApiRequest.build(q));
        assertEquals(0, page.getStatus());
        assertTrue(((Number) fieldOf(page, "total")).intValue() >= 1, "按外键查询应至少返回 1 行");
        output("response.json5", page);
    }

    // 方案 A 收敛：本文件 ApiResponse 字段读取统一经此单点访问器（多步链数据流经 _cases request 文件
    // + @var:/addVar 传递；ERP seq-default id 不被快照框架自动注册为 @var，见基类 M0.2 记录）。
    private static Object fieldOf(ApiResponse<?> response, String field) {
        return ((Map<?, ?>) response.getData()).get(field);
    }
    private Map<String, String> createPrereqs() {
        Map<String, String> ids = new LinkedHashMap<>();
Map<String, Object> d_partner = new LinkedHashMap<>();
        d_partner.put("code", "SMOKE-PARTNER");
        d_partner.put("name", "冒烟客户");
        d_partner.put("partnerType", "CUSTOMER");
        d_partner.put("status", "ACTIVE");
        ids.put("partner", String.valueOf(fieldOf(executeRpc(GraphQLOperationType.mutation, "ErpMdPartner__save", ApiRequest.build(Map.of("data", d_partner))), "id")));
        return ids;
    }

    private ApiResponse<?> executeRpc(GraphQLOperationType opType, String action, ApiRequest<?> request) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(opType, action, request);
        return graphQLEngine.executeRpc(ctx);
    }
}
