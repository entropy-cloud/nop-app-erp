package app.erp.cs.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.cs.dao.entity.ErpCsCatalogCategory;
import app.erp.cs.dao.entity.ErpCsCatalogFulfillment;
import app.erp.cs.dao.entity.ErpCsEntitlement;
import app.erp.cs.dao.entity.ErpCsServiceCatalogItem;
import app.erp.cs.dao.entity.ErpCsTicket;
import app.erp.cs.dao.entity.ErpCsTicketAction;
import app.erp.cs.dao.entity.ErpCsTicketFulfillmentStep;
import app.erp.md.dao.entity.ErpMdPartner;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.graphql.core.IGraphQLExecutionContext;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.graphql.core.ast.GraphQLOperationType.mutation;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 服务目录 BizModel 集成测试（plan 2026-07-07-1430-1 §Phase 3）。覆盖：
 * <ul>
 *   <li>目录分类树校验：parentId 自环/成环/深度超限拒绝，有子节点禁删。</li>
 *   <li>目录项驱动建单 createFromCatalog：ticketType/slaPolicy 自动填充 + catalogItemId 回写 +
 *       表单字段映射（subject/description/urgency→priority）。</li>
 *   <li>履行链引擎实化断言（RC-R1.71）：CREATE_TICKET DONE + INVOKE_WORKFLOW SKIPPED（L1 未枚举边界）+
 *       ASSIGN_TEAM 无池 FAILED + 失败暂停后续 PENDING（步骤执行行 + TicketAction 审计双侧断言）。</li>
 * </ul>
 *
 * <p>冻结时钟（CsFrozenClockExtension 参考日 2026-07-17）：TK 编号/月序列行名 {@code cs_ticket_code_seq_{yyyyMM}}
 * 内嵌真实时钟月份，录制表快照会随月份漂移翻红（2026-10 跨月实证）——镜像 TestErpCsTicketCreateEnrichment
 * 的 nopSysCalendar→CoreMetrics 冻结链路对齐参考日。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-CS-0018")
@Feature("CS-CATALOG-008")
public class TestErpCsServiceCatalog extends JunitAutoTestCase {

    @RegisterExtension
    static CsFrozenClockExtension frozenClock = new CsFrozenClockExtension();

    static final String PARTNER_ID = "9301";
    static final String TICKET_TYPE_ID = "6301";
    static final String SLA_POLICY_ID = "7301";

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;

    // ---------- 目录分类树校验 ----------

    @Test
    public void testCategorySelfCycleRejected() {
        String rootId = seedCategory("5001", "技术支持", null);
        // 自环：parentId = self
        ApiResponse<?> resp = rpc(mutation, "ErpCsCatalogCategory__update",
                Map.of("data", Map.of("id", rootId, "parentId", rootId)));
        assertEquals(ErpCsErrors.ERR_CATALOG_CATEGORY_CYCLE.getErrorCode(), resp.getCode(),
                "parentId 自环应返回 ERR_CATALOG_CATEGORY_CYCLE");
    }

    @Test
    public void testCategoryChainCycleRejected() {
        String aId = seedCategory("5010", "A", null);
        String bId = seedCategory("5011", "B", aId);
        // B → A 已有；现把 A 的 parentId 设为 B → 形成环 A→B→A
        ApiResponse<?> resp = rpc(mutation, "ErpCsCatalogCategory__update",
                Map.of("data", Map.of("id", aId, "parentId", bId)));
        assertEquals(ErpCsErrors.ERR_CATALOG_CATEGORY_CYCLE.getErrorCode(), resp.getCode(),
                "parentId 链成环应返回 ERR_CATALOG_CATEGORY_CYCLE");
    }

    @Test
    public void testCategoryMaxDepthExceededRejected() {
        // 默认 maxDepth=3：建 4 层链应失败
        String l1 = seedCategory("5020", "L1", null);
        String l2 = seedCategory("5021", "L2", l1);
        String l3 = seedCategory("5022", "L3", l2);
        // 第 4 层（深度超 3）应拒绝
        ApiResponse<?> resp = rpc(mutation, "ErpCsCatalogCategory__save",
                Map.of("data", Map.of("code", "CAT-L4", "name", "L4", "parentId", l3)));
        assertEquals(ErpCsErrors.ERR_CATALOG_CATEGORY_MAX_DEPTH_EXCEEDED.getErrorCode(), resp.getCode(),
                "深度超 max-depth（默认 3）应返回 ERR_CATALOG_CATEGORY_MAX_DEPTH_EXCEEDED");
    }

    @Test
    public void testCategoryDepthWithinLimitAllowed() {
        // 默认 maxDepth=3：建 3 层链应成功
        String l1 = seedCategory("5030", "L1", null);
        String l2 = seedCategory("5031", "L2", l1);
        // 第 3 层（深度=3）应允许
        ApiResponse<?> resp = rpc(mutation, "ErpCsCatalogCategory__save",
                Map.of("data", Map.of("code", "CAT-L3", "name", "L3", "parentId", l2)));
        assertEquals(0, resp.getStatus(), "深度=3 应允许建子分类: " + resp);
    }

    @Test
    public void testCategoryDeleteWithChildrenRejected() {
        String parent = seedCategory("5040", "父分类", null);
        seedCategory("5041", "子分类", parent);
        ApiResponse<?> resp = rpc(mutation, "ErpCsCatalogCategory__delete",
                Map.of("id", parent));
        assertEquals(ErpCsErrors.ERR_CATALOG_CATEGORY_HAS_CHILDREN.getErrorCode(), resp.getCode(),
                "有子节点禁删应返回 ERR_CATALOG_CATEGORY_HAS_CHILDREN");
    }

    // ---------- 目录项驱动建单 ----------

    @Test
    public void testCreateFromCatalogFillsTicketFields() {
        seedCustomer(PARTNER_ID, "ACME");
        seedSlaPolicy(SLA_POLICY_ID, TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItem("6001", "设备维修", TICKET_TYPE_ID, SLA_POLICY_ID, true);

        Map<String, Object> formData = new HashMap<>();
        formData.put("subject", "打印机故障");
        formData.put("description", "无法开机");
        formData.put("customerId", PARTNER_ID);
        formData.put("urgency", ErpCsConstants.TICKET_PRIORITY_HIGH);

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(0, resp.getStatus(), "createFromCatalog 应成功: " + resp);

        Map<?, ?> ticketData = (Map<?, ?>) resp.getData();
        String ticketId = idStr(ticketData.get("id"));
        ErpCsTicket ticket = daoProvider.daoFor(ErpCsTicket.class).getEntityById(ticketId);
        assertEquals(TICKET_TYPE_ID, ticket.getTicketTypeId(), "ticketType 应从目录项自动填充");
        assertEquals(SLA_POLICY_ID, ticket.getSlaPolicyId(), "slaPolicy 应从目录项自动填充");
        assertEquals(catalogItemId, ticket.getCatalogItemId(), "catalogItemId 应回写");
        assertEquals("打印机故障", ticket.getSubject(), "subject 应从 formData 映射");
        assertEquals("无法开机", ticket.getDescription(), "description 应从 formData 映射");
        assertEquals(ErpCsConstants.TICKET_PRIORITY_HIGH, ticket.getPriority(),
                "urgency 应映射到 priority");
        assertEquals(ErpCsConstants.TICKET_STATUS_NEW, ticket.getStatus(), "新建工单状态应为 NEW");
    }

    @Test
    public void testCreateFromCatalogInactiveRejected() {
        seedCustomer(PARTNER_ID, "ACME");
        seedSlaPolicy(SLA_POLICY_ID, TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItem("6002", "已下架项", TICKET_TYPE_ID, SLA_POLICY_ID, false);

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", new HashMap<>()));
        assertEquals(ErpCsErrors.ERR_CATALOG_ITEM_INACTIVE.getErrorCode(), resp.getCode(),
                "未上架目录项应返回 ERR_CATALOG_ITEM_INACTIVE");
    }

    @Test
    public void testCreateFromCatalogSubjectFallbackToItemName() {
        seedCustomer(PARTNER_ID, "ACME");
        seedSlaPolicy(SLA_POLICY_ID, TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItem("6003", "网络咨询", TICKET_TYPE_ID, SLA_POLICY_ID, true);

        // formData 无 subject → 应回退为目录项 name
        Map<String, Object> formData = new HashMap<>();
        formData.put("customerId", PARTNER_ID);

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(0, resp.getStatus(), "createFromCatalog 应成功: " + resp);

        String ticketId = idStr(fieldOf(resp, "id"));
        ErpCsTicket ticket = daoProvider.daoFor(ErpCsTicket.class).getEntityById(ticketId);
        assertEquals("网络咨询", ticket.getSubject(), "subject 缺省应回退为目录项 name");
    }

    // ---------- 必填表单校验（RC-R1.28 / P1-RC-060，L1 UC-CS-10 异常①） ----------

    private static final String FORM_CONFIG_SUBJECT_DESC_REQUIRED =
            "{\"fields\":[{\"key\":\"subject\",\"label\":\"请求主题\",\"type\":\"text\",\"required\":true},"
                    + "{\"key\":\"description\",\"label\":\"问题描述\",\"type\":\"textarea\",\"required\":true}]}";
    private static final String FORM_CONFIG_SUBJECT_URGENCY_REQUIRED =
            "{\"fields\":[{\"key\":\"subject\",\"label\":\"请求主题\",\"type\":\"text\",\"required\":true},"
                    + "{\"key\":\"urgency\",\"label\":\"紧急程度\",\"type\":\"select\",\"required\":true}]}";
    private static final String FORM_CONFIG_SUBJECT_REQUIRED =
            "{\"fields\":[{\"key\":\"subject\",\"label\":\"请求主题\",\"type\":\"text\",\"required\":true}]}";
    private static final String FORM_CONFIG_SUBJECT_REQUIRED_PRODUCT_OPTIONAL =
            "{\"fields\":[{\"key\":\"subject\",\"label\":\"请求主题\",\"type\":\"text\",\"required\":true},"
                    + "{\"key\":\"productId\",\"label\":\"关联产品\",\"type\":\"ref\",\"required\":false}]}";

    @Test
    public void testCreateFromCatalogRequiredFieldMissingRejected() {
        seedCustomer(PARTNER_ID, "ACME");
        seedSlaPolicy(SLA_POLICY_ID, TICKET_TYPE_ID);
        // 活跃 PAY_PER_TICKET 权益：若校验未拦截，扣减会使 usedTickets 0 → 1（断言非平凡）
        seedEntitlement("8301", PARTNER_ID, ErpCsConstants.SERVICE_TYPE_PAY_PER_TICKET, 0, 10, 30);
        String catalogItemId = seedCatalogItemWithFormConfig("6004", "必填校验项", TICKET_TYPE_ID, SLA_POLICY_ID,
                true, FORM_CONFIG_SUBJECT_DESC_REQUIRED);

        Map<String, Object> formData = new HashMap<>();
        formData.put("subject", "打印机故障");
        formData.put("customerId", PARTNER_ID);
        // description 缺失 → 拒绝

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(ErpCsErrors.ERR_CATALOG_FORM_REQUIRED_MISSING.getErrorCode(), resp.getCode(),
                "schema 必填字段缺失应返回 ERR_CATALOG_FORM_REQUIRED_MISSING");

        assertEquals(0, countTickets(catalogItemId), "必填缺失拒绝后工单应零落库");
        ErpCsEntitlement entitlement = daoProvider.daoFor(ErpCsEntitlement.class).getEntityById(8301L);
        assertEquals(0, entitlement.getUsedTickets(), "必填缺失拒绝后权益应零扣减");
    }

    @Test
    public void testCreateFromCatalogRequiredFieldsSatisfiedAllowed() {
        seedCustomer(PARTNER_ID, "ACME");
        seedSlaPolicy(SLA_POLICY_ID, TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItemWithFormConfig("6005", "必填满足项", TICKET_TYPE_ID, SLA_POLICY_ID,
                true, FORM_CONFIG_SUBJECT_URGENCY_REQUIRED);

        Map<String, Object> formData = new HashMap<>();
        formData.put("subject", "打印机故障");
        formData.put("urgency", ErpCsConstants.TICKET_PRIORITY_HIGH);
        formData.put("customerId", PARTNER_ID);

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(0, resp.getStatus(), "必填全满足应放行: " + resp);

        String ticketId = idStr(fieldOf(resp, "id"));
        ErpCsTicket ticket = daoProvider.daoFor(ErpCsTicket.class).getEntityById(ticketId);
        assertEquals("打印机故障", ticket.getSubject(), "subject 应从 formData 映射");
        assertEquals(ErpCsConstants.TICKET_PRIORITY_HIGH, ticket.getPriority(),
                "必填 urgency 应映射到 priority");
    }

    @Test
    public void testCreateFromCatalogNoRequestFormConfigAllowed() {
        seedCustomer(PARTNER_ID, "ACME");
        seedSlaPolicy(SLA_POLICY_ID, TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItem("6006", "无表单配置项", TICKET_TYPE_ID, SLA_POLICY_ID, true);

        Map<String, Object> formData = new HashMap<>();
        formData.put("subject", "咨询");
        formData.put("customerId", PARTNER_ID);

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(0, resp.getStatus(), "requestFormConfig 为 null 应跳过校验放行: " + resp);
    }

    @Test
    public void testCreateFromCatalogInvalidJsonConfigAllowed() {
        seedCustomer(PARTNER_ID, "ACME");
        seedSlaPolicy(SLA_POLICY_ID, TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItemWithFormConfig("6007", "非法配置项", TICKET_TYPE_ID, SLA_POLICY_ID,
                true, "{invalid-json!!");

        Map<String, Object> formData = new HashMap<>();
        formData.put("subject", "咨询");
        formData.put("customerId", PARTNER_ID);

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(0, resp.getStatus(), "requestFormConfig 非法 JSON 应跳过校验放行: " + resp);
    }

    @Test
    public void testCreateFromCatalogBlankValueTreatedAsMissing() {
        seedCustomer(PARTNER_ID, "ACME");
        seedSlaPolicy(SLA_POLICY_ID, TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItemWithFormConfig("6008", "空白值项", TICKET_TYPE_ID, SLA_POLICY_ID,
                true, FORM_CONFIG_SUBJECT_REQUIRED);

        Map<String, Object> formData = new HashMap<>();
        formData.put("subject", "   ");

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(ErpCsErrors.ERR_CATALOG_FORM_REQUIRED_MISSING.getErrorCode(), resp.getCode(),
                "空白字符串应视为必填缺失拒绝");
    }

    @Test
    public void testCreateFromCatalogOptionalFieldMissingAllowed() {
        seedCustomer(PARTNER_ID, "ACME");
        seedSlaPolicy(SLA_POLICY_ID, TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItemWithFormConfig("6009", "可选字段项", TICKET_TYPE_ID, SLA_POLICY_ID,
                true, FORM_CONFIG_SUBJECT_REQUIRED_PRODUCT_OPTIONAL);

        Map<String, Object> formData = new HashMap<>();
        formData.put("subject", "咨询");
        formData.put("customerId", PARTNER_ID);

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(0, resp.getStatus(), "非必填字段缺失应放行: " + resp);
    }

    // ---------- 履行链引擎实化（RC-R1.71 弱断言改造：anyMatch 审计 → 步骤执行行强断言） ----------

    @Test
    public void testFulfillmentCreateTicketStepRegistered() {
        seedCustomer(PARTNER_ID, "ACME");
        seedSlaPolicy(SLA_POLICY_ID, TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItem("6101", "履行测试项", TICKET_TYPE_ID, SLA_POLICY_ID, true);
        // 履行链：CREATE_TICKET（DONE 审计）+ INVOKE_WORKFLOW（SKIPPED，L1 未枚举边界）+
        // ASSIGN_TEAM（本测试无团队成员池 → FAILED 触发失败暂停）+ NOTIFY_CUSTOMER（中断后保持 PENDING）
        seedFulfillmentStep("6201", catalogItemId, 1, ErpCsConstants.FULFILLMENT_ACTION_CREATE_TICKET);
        seedFulfillmentStep("6202", catalogItemId, 2, ErpCsConstants.FULFILLMENT_ACTION_INVOKE_WORKFLOW);
        seedFulfillmentStep("6203", catalogItemId, 3, ErpCsConstants.FULFILLMENT_ACTION_ASSIGN_TEAM);
        seedFulfillmentStep("6204", catalogItemId, 4, ErpCsConstants.FULFILLMENT_ACTION_NOTIFY_CUSTOMER);

        Map<String, Object> formData = new HashMap<>();
        formData.put("customerId", PARTNER_ID);
        formData.put("subject", "履行流程触发");

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(0, resp.getStatus(), "createFromCatalog 应成功: " + resp);

        String ticketId = idStr(fieldOf(resp, "id"));
        List<ErpCsTicketFulfillmentStep> steps = listFulfillmentSteps(ticketId);
        assertEquals(4, steps.size(), "物化步骤执行行数 = 模板数（4）");

        // 步骤执行行强断言（替代原 anyMatch 弱断言）
        assertEquals(ErpCsConstants.FULFILLMENT_STEP_DONE, stepStatus(steps, 1), "CREATE_TICKET 步骤 DONE（主单已建）");
        assertEquals(ErpCsConstants.FULFILLMENT_STEP_SKIPPED, stepStatus(steps, 2),
                "INVOKE_WORKFLOW 步骤 SKIPPED（L1 未枚举，nop-workflow successor）");
        assertEquals(ErpCsConstants.FULFILLMENT_STEP_FAILED, stepStatus(steps, 3),
                "ASSIGN_TEAM 无成员池 → FAILED（真实分配语义）");
        assertTrue(stepLastError(steps, 3) != null && stepLastError(steps, 3).contains("assign failed"),
                "FAILED 步骤 lastError 记录错误信息");
        assertEquals(ErpCsConstants.FULFILLMENT_STEP_PENDING, stepStatus(steps, 4),
                "失败暂停：后续 NOTIFY_CUSTOMER 保持 PENDING");

        // TicketAction 审计与执行状态一致
        List<ErpCsTicketAction> actions = listTicketActions(ticketId);
        assertFalse(actions.isEmpty(), "履行步骤应写入 TicketAction 审计");
        assertTrue(actions.stream().anyMatch(a ->
                        ErpCsConstants.FULFILLMENT_ACTION_CREATE_TICKET.equals(a.getActionType())
                                && a.getContent() != null && a.getContent().contains("DONE")),
                "CREATE_TICKET 审计含 DONE");
        assertTrue(actions.stream().anyMatch(a ->
                        ErpCsConstants.FULFILLMENT_ACTION_INVOKE_WORKFLOW.equals(a.getActionType())
                                && a.getContent() != null && a.getContent().contains("SKIPPED")),
                "INVOKE_WORKFLOW 审计含 SKIPPED");
        assertTrue(actions.stream().anyMatch(a ->
                        ErpCsConstants.FULFILLMENT_ACTION_ASSIGN_TEAM.equals(a.getActionType())
                                && a.getContent() != null && a.getContent().contains("FAILED")),
                "ASSIGN_TEAM 审计含 FAILED");
        assertTrue(actions.stream().noneMatch(a ->
                        ErpCsConstants.FULFILLMENT_ACTION_NOTIFY_CUSTOMER.equals(a.getActionType())),
                "链中断后 NOTIFY_CUSTOMER 未执行（无审计行）");
    }

    // ---------- helpers ----------

    // 方案 A 收敛：本文件 ApiResponse 字段读取统一经此单点访问器（多步链数据流经 _cases request 文件
    // + @var:/addVar 传递；ERP seq-default id 不被快照框架自动注册为 @var，见基类 M0.2 记录）。
    private static Object fieldOf(ApiResponse<?> response, String field) {
        return ((Map<?, ?>) response.getData()).get(field);
    }
    private List<ErpCsTicketAction> listTicketActions(String ticketId) {
        io.nop.api.core.beans.query.QueryBean q = new io.nop.api.core.beans.query.QueryBean();
        q.addFilter(eq("ticketId", ticketId));
        return daoProvider.daoFor(ErpCsTicketAction.class).findAllByQuery(q);
    }

    private List<ErpCsTicketFulfillmentStep> listFulfillmentSteps(String ticketId) {
        io.nop.api.core.beans.query.QueryBean q = new io.nop.api.core.beans.query.QueryBean();
        q.addFilter(eq("ticketId", ticketId));
        return daoProvider.daoFor(ErpCsTicketFulfillmentStep.class).findAllByQuery(q);
    }

    private static String stepStatus(List<ErpCsTicketFulfillmentStep> steps, int sequence) {
        for (ErpCsTicketFulfillmentStep s : steps) {
            if (s.getSequence() != null && s.getSequence() == sequence) {
                return s.getStatus();
            }
        }
        return null;
    }

    private static String stepLastError(List<ErpCsTicketFulfillmentStep> steps, int sequence) {
        for (ErpCsTicketFulfillmentStep s : steps) {
            if (s.getSequence() != null && s.getSequence() == sequence) {
                return s.getLastError();
            }
        }
        return null;
    }

    private void seedCustomer(String id, String name) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpMdPartner> dao = daoProvider.daoFor(ErpMdPartner.class);
            ErpMdPartner p = new ErpMdPartner();
            p.orm_propValueByName("id", id);
            p.setCode("CUS-" + id);
            p.setName(name);
            p.orm_propValueByName("partnerType", "CUSTOMER");
            p.orm_propValueByName("status", "ACTIVE");
            dao.saveEntity(p);
        });
    }

    // ===================== P1-CK-cs-003：目录建单 SLA 闭环（plan 2026-09-11-2350-1 Phase 7） =====================

    @Test
    public void testCatalogTicketComputesSlaDeadline() {
        // 目录项带 slaPolicyId → 建单时即按该策略计算 deadline（UC-CS-10 ④；修复前 enrichAfterCreate
        // 双空守卫被预填 slaPolicyId 跳过 → deadline 恒 null → 永不超时升级/resolve 恒达标）
        seedCustomer(PARTNER_ID, "ACME");
        seedSlaPolicy(SLA_POLICY_ID, TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItem("6006", "SLA 计时项", TICKET_TYPE_ID, SLA_POLICY_ID, true);

        Map<String, Object> formData = new HashMap<>();
        formData.put("subject", "SLA 计时");
        formData.put("customerId", PARTNER_ID);

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(0, resp.getStatus(), "createFromCatalog 应成功");
        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) resp.getData();
        String ticketId = String.valueOf(data.get("id"));
        ErpCsTicket ticket = daoProvider.daoFor(ErpCsTicket.class).getEntityById(ticketId);
        assertEquals(SLA_POLICY_ID, ticket.getSlaPolicyId(), "slaPolicyId = 目录项策略");
        if (ticket.getDeadlineDateTime() == null) {
            throw new AssertionError("目录工单应计算 SLA deadline（修复前恒 null）");
        }
        assertTrue(ticket.getDeadlineDateTime().toLocalDateTime()
                .isAfter(io.nop.api.core.time.CoreMetrics.currentDateTime().minusMinutes(1)), "deadline 在当前时间之后");
    }

    @Test
    public void testPayPerTicketEntitlementNotDoubleConsumedOnCatalog() {
        // 纯计次权益（无 slaPolicyId）+ 目录项无策略：目录路径已扣 1 次，enrichAfterCreate 的
        // matchAndAttachSla 不得再扣（修复前 usedTickets 0→2 双计；plan 以 catalogItemId 列守卫）
        seedCustomer(PARTNER_ID, "ACME");
        seedTicketType(TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItem("6007", "计次项无策略", TICKET_TYPE_ID, null, true);
        // 内联种子：slaPolicyId 显式 null（类 helper 硬编码 SLA_POLICY_ID，本测试无该策略行）
        ormTemplate.runInSession(() -> {
            ErpCsEntitlement e = daoProvider.daoFor(ErpCsEntitlement.class).newEntity();
            e.orm_propValueByName("id", "8302");
            e.setCode("ENT-PPD-8302");
            e.setPartnerId(PARTNER_ID);
            e.setServiceType(ErpCsConstants.SERVICE_TYPE_PAY_PER_TICKET);
            e.setStartDate(java.time.LocalDate.of(2026, 1, 1)); // 固定日期保快照确定性
            e.setEndDate(java.time.LocalDate.of(2026, 12, 31)); // 固定日期保快照确定性
            e.setMaxTickets(10);
            e.setUsedTickets(0);
            e.setIsActive(Boolean.TRUE);
            daoProvider.daoFor(ErpCsEntitlement.class).saveEntity(e);
        });

        Map<String, Object> formData = new HashMap<>();
        formData.put("subject", "计次建单");
        formData.put("customerId", PARTNER_ID);

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(0, resp.getStatus(), "createFromCatalog 应成功: " + resp);
        ErpCsEntitlement entitlement = daoProvider.daoFor(ErpCsEntitlement.class).getEntityById(8302L);
        assertEquals(1, entitlement.getUsedTickets(), "计次权益仅扣 1 次（修复前双计 2 次）");
    }

    @Test
    public void testCatalogTicketCodeFollowsCodeRule() {
        // 移除显式 "TK-"+millis 编号 → codeRule TK{YYYYMM}{SEQ4} 兜底（避免同毫秒 UK 碰撞 + 格式对齐 UC-CS-01 ⑥）
        seedCustomer(PARTNER_ID, "ACME");
        seedTicketType(TICKET_TYPE_ID);
        String catalogItemId = seedCatalogItem("6008", "编号规则项", TICKET_TYPE_ID, null, true);

        Map<String, Object> formData = new HashMap<>();
        formData.put("subject", "编号规则");
        formData.put("customerId", PARTNER_ID);

        ApiResponse<?> resp = rpc(mutation, "ErpCsServiceCatalogItem__createFromCatalog",
                Map.of("catalogItemId", catalogItemId, "formData", formData));
        assertEquals(0, resp.getStatus(), "createFromCatalog 应成功");
        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) resp.getData();
        String ticketId = String.valueOf(data.get("id"));
        ErpCsTicket ticket = daoProvider.daoFor(ErpCsTicket.class).getEntityById(ticketId);
        assertTrue(ticket.getCode().matches("TK\\d{10}"),
                "目录工单编号应遵循 TK{YYYYMM}{SEQ4} 规则，实际=" + ticket.getCode());
    }


    @org.junit.jupiter.api.BeforeEach
    public void seedCsTicketCodeRule() {
        seedCodeRule();
    }

    private void seedCodeRule() {
        ormTemplate.runInSession(() -> {
            IEntityDao<io.nop.sys.dao.entity.NopSysCodeRule> dao =
                    daoProvider.daoFor(io.nop.sys.dao.entity.NopSysCodeRule.class);
            io.nop.sys.dao.entity.NopSysCodeRule rule = new io.nop.sys.dao.entity.NopSysCodeRule();
            rule.setName("cs-ticket-code");
            rule.setDisplayName("客服工单TK编号规则");
            rule.setCodePattern("TK{@year}{@month}{@csTicketMonthSeq:4}");
            rule.setSeqName("default");
            rule.setCreatedBy("system");
            rule.setCreateTime(new java.sql.Timestamp(io.nop.api.core.time.CoreMetrics.currentTimeMillis()));
            rule.setUpdatedBy("system");
            rule.setUpdateTime(new java.sql.Timestamp(io.nop.api.core.time.CoreMetrics.currentTimeMillis()));
            dao.saveEntity(rule);
        });
    }

    private void seedSlaPolicy(String id, String ticketTypeId) {
        seedTicketType(ticketTypeId);
        ormTemplate.runInSession(() -> {
            IEntityDao<app.erp.cs.dao.entity.ErpCsSlaPolicy> dao =
                    daoProvider.daoFor(app.erp.cs.dao.entity.ErpCsSlaPolicy.class);
            app.erp.cs.dao.entity.ErpCsSlaPolicy p = new app.erp.cs.dao.entity.ErpCsSlaPolicy();
            p.orm_propValueByName("id", id);
            p.setCode("SLA-" + id);
            p.setName("测试 SLA");
            p.setTicketTypeId(ticketTypeId);
            p.setResolveHours(48);
            p.setIsWorkingDays(false);
            dao.saveEntity(p);
        });
    }

    private void seedTicketType(String id) {
        ormTemplate.runInSession(() -> {
            IEntityDao<app.erp.cs.dao.entity.ErpCsTicketType> dao =
                    daoProvider.daoFor(app.erp.cs.dao.entity.ErpCsTicketType.class);
            app.erp.cs.dao.entity.ErpCsTicketType t = new app.erp.cs.dao.entity.ErpCsTicketType();
            t.orm_propValueByName("id", id);
            t.setCode("TT-" + id);
            t.setName("工单类型-" + id);
            dao.saveEntity(t);
        });
    }

    private String seedCategory(String id, String name, String parentId) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpCsCatalogCategory> dao = daoProvider.daoFor(ErpCsCatalogCategory.class);
            ErpCsCatalogCategory c = new ErpCsCatalogCategory();
            c.orm_propValueByName("id", id);
            c.setCode("CAT-" + id);
            c.setName(name);
            c.setParentId(parentId);
            c.setIsActive(Boolean.TRUE);
            dao.saveEntity(c);
        });
        return id;
    }

    private String seedCatalogItem(String id, String name, String ticketTypeId, String slaPolicyId, boolean active) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpCsServiceCatalogItem> dao = daoProvider.daoFor(ErpCsServiceCatalogItem.class);
            ErpCsServiceCatalogItem item = new ErpCsServiceCatalogItem();
            item.orm_propValueByName("id", id);
            item.setCode("ITEM-" + id);
            item.setName(name);
            item.setTicketTypeId(ticketTypeId);
            item.setSlaPolicyId(slaPolicyId);
            item.setIsActive(active);
            item.setIsPublic(Boolean.TRUE);
            dao.saveEntity(item);
        });
        return id;
    }

    private String seedCatalogItemWithFormConfig(String id, String name, String ticketTypeId, String slaPolicyId,
                                               boolean active, String requestFormConfig) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpCsServiceCatalogItem> dao = daoProvider.daoFor(ErpCsServiceCatalogItem.class);
            ErpCsServiceCatalogItem item = new ErpCsServiceCatalogItem();
            item.orm_propValueByName("id", id);
            item.setCode("ITEM-" + id);
            item.setName(name);
            item.setTicketTypeId(ticketTypeId);
            item.setSlaPolicyId(slaPolicyId);
            item.setIsActive(active);
            item.setIsPublic(Boolean.TRUE);
            item.setRequestFormConfig(requestFormConfig);
            dao.saveEntity(item);
        });
        return id;
    }

    private void seedEntitlement(String id, String partnerId, String serviceType, int usedTickets,
                                 int maxTickets, int daysUntilEnd) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpCsEntitlement> dao = daoProvider.daoFor(ErpCsEntitlement.class);
            ErpCsEntitlement e = new ErpCsEntitlement();
            e.orm_propValueByName("id", id);
            e.setCode("ENT-" + id);
            e.setPartnerId(partnerId);
            e.setServiceType(serviceType);
            e.setStartDate(LocalDate.of(2026, 1, 1)); // 固定日期保快照确定性
            e.setEndDate(LocalDate.of(2026, 12, 31)); // 固定日期保快照确定性
            e.setMaxTickets(maxTickets);
            e.setUsedTickets(usedTickets);
            e.setIsActive(Boolean.TRUE);
            e.setSlaPolicyId(SLA_POLICY_ID);
            dao.saveEntity(e);
        });
    }

    private long countTickets(String catalogItemId) {
        io.nop.api.core.beans.query.QueryBean q = new io.nop.api.core.beans.query.QueryBean();
        q.addFilter(eq("catalogItemId", catalogItemId));
        return daoProvider.daoFor(ErpCsTicket.class).findAllByQuery(q).size();
    }

    private void seedFulfillmentStep(String id, String catalogItemId, int sequence, String actionType) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpCsCatalogFulfillment> dao = daoProvider.daoFor(ErpCsCatalogFulfillment.class);
            ErpCsCatalogFulfillment f = new ErpCsCatalogFulfillment();
            f.orm_propValueByName("id", id);
            f.setCode("FUL-" + id);
            f.setCatalogItemId(catalogItemId);
            f.setSequence(sequence);
            f.setActionType(actionType);
            f.setIsMandatory(false);
            dao.saveEntity(f);
        });
    }

    private static String idStr(Object v) {
        return v == null ? null : String.valueOf(v);
    }

    private ApiResponse<?> rpc(io.nop.graphql.core.ast.GraphQLOperationType op, String action,
                                Map<String, Object> args) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(op, action, ApiRequest.build(args));
        return graphQLEngine.executeRpc(ctx);
    }
}
