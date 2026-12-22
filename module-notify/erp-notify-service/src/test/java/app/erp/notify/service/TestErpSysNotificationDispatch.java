package app.erp.notify.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.notify.dao.entity.ErpSysNotification;
import app.erp.notify.dao.entity.ErpSysNotificationTemplate;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.time.CoreMetrics;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.graphql.core.IGraphQLExecutionContext;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.sql.Timestamp;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.graphql.core.ast.GraphQLOperationType.mutation;
import static io.nop.graphql.core.ast.GraphQLOperationType.query;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Phase 3 测试：通知派发引擎 notify 入口 + 频控合并 + 站内消息 + 已读状态。
 *
 * <p>覆盖 `docs/architecture/notification-strategy.md` 三类通知频控规则与
 * `docs/plans/2026-07-06-0504-1-notification-dispatch-subsystem.md` Phase 3 Exit Criteria。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-NOTIFY-0004")
@Feature("NOTIFY-NOTIFICATION-001")
public class TestErpSysNotificationDispatch extends JunitAutoTestCase {

    static final String USER_1 = "notify-test-user-1";
    static final String USER_2 = "notify-test-user-2";

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;
    @Inject
    app.erp.notify.service.dispatch.NotificationDispatcher dispatcher;

    @Test
    public void testNotifyPersistsInAppAndRendered() {
        seedTemplate(7001L, "sla-overdue", "SLA超期预警: ${customerName} 工单 ${ticketCode}",
                "客户 ${customerName} 的工单 ${ticketCode} 已超期，请处理",
                ErpNotifyConstants.RESOLVER_USER_LIST,
                "{\"userIds\":[\"" + USER_1 + "\"]}",
                ErpNotifyConstants.CHANNEL_IN_APP, ErpNotifyConstants.MERGE_NONE, 0);

        ApiResponse<?> resp = notify("sla-overdue", Map.of("customerName", "ACME", "ticketCode", "T-100"));
        assertEquals(0, resp.getStatus(), "notify 应成功: " + resp);

        ErpSysNotification n = findNotification(USER_1, "sla-overdue");
        assertNotNull(n, "站内消息应落库");
        assertEquals(ErpNotifyConstants.STATUS_SENT, n.getStatus());
        assertEquals(ErpNotifyConstants.CHANNEL_IN_APP, n.getChannel());
        assertEquals(USER_1, n.getRecipientUserId());
        assertEquals("SLA超期预警: ACME 工单 T-100", n.getSubject(), "subject 模板应渲染");
        assertTrue(n.getBody().contains("ACME") && n.getBody().contains("T-100"), "body 模板应渲染: " + n.getBody());
        assertNotNull(n.getPayloadJson(), "payloadJson 应记录 context");

        List<ErpSysNotification> unread = findUnread(USER_1);
        assertEquals(1, unread.size(), "findUnread 应返回该实例");
    }

    @Test
    public void testMergeWithinWindowMerges() {
        seedTemplate(7002L, "posting-alert", "过账异常",
                "过账异常发生",
                ErpNotifyConstants.RESOLVER_USER_LIST,
                "{\"userIds\":[\"" + USER_2 + "\"]}",
                ErpNotifyConstants.CHANNEL_IN_APP, ErpNotifyConstants.MERGE_BY_USER_TYPE, 3600);

        notify("posting-alert", Map.of());
        notify("posting-alert", Map.of());

        List<ErpSysNotification> list = notificationsOf(USER_2, "posting-alert");
        assertEquals(1, list.size(), "频控窗口内二次 notify 应合并为 1 行: " + list.size());
        ErpSysNotification n = list.get(0);
        assertTrue(n.getMergeCount() >= 2, "mergeCount 应递增到 >=2: " + n.getMergeCount());
        assertTrue(n.getBody().contains("[merged"), "合并 body 应含合并标记: " + n.getBody());
    }

    @Test
    public void testMergeOutsideWindowCreatesNew() {
        seedTemplate(7003L, "outside-win", "窗口外测试",
                "窗口外实例",
                ErpNotifyConstants.RESOLVER_USER_LIST,
                "{\"userIds\":[\"" + USER_1 + "\"]}",
                ErpNotifyConstants.CHANNEL_IN_APP, ErpNotifyConstants.MERGE_BY_USER_TYPE, 3600);

        notify("outside-win", Map.of());
        // 将首条 createTime 推到 2 小时前，使第二次 notify 落在窗口外
        ErpSysNotification first = findNotification(USER_1, "outside-win");
        assertNotNull(first);
        ormTemplate.runInSession(() -> {
            ErpSysNotification attached = daoProvider.daoFor(ErpSysNotification.class).getEntityById(first.getId());
            attached.setCreateTime(Timestamp.valueOf(CoreMetrics.currentDateTime().minusHours(2)));
            daoProvider.daoFor(ErpSysNotification.class).updateEntity(attached);
        });

        notify("outside-win", Map.of());

        List<ErpSysNotification> list = notificationsOf(USER_1, "outside-win");
        assertEquals(2, list.size(), "窗口外应新建第 2 行: " + list.size());
    }

    @Test
    public void testMergeSkipsReadNotifications() {
        // perf-ux plan 0835-1 B5 守护：窗口内候选若全部已读，findMergeable 不命中 → 新建第二行
        // （已读成员判定语义在 isRead 批量化前后必须逐位一致）
        seedTemplate(7005L, "merge-skip-read", "已读跳过合并",
                "已读跳过合并实例",
                ErpNotifyConstants.RESOLVER_USER_LIST,
                "{\"userIds\":[\"" + USER_1 + "\"]}",
                ErpNotifyConstants.CHANNEL_IN_APP, ErpNotifyConstants.MERGE_BY_USER_TYPE, 3600);

        notify("merge-skip-read", Map.of());
        ErpSysNotification first = findNotification(USER_1, "merge-skip-read");
        assertNotNull(first);
        markRead(first.getId());

        notify("merge-skip-read", Map.of());

        List<ErpSysNotification> list = notificationsOf(USER_1, "merge-skip-read");
        assertEquals(2, list.size(), "窗口内候选全部已读时应新建而非合并: " + list.size());
        for (ErpSysNotification n : list) {
            if (n.getId().equals(first.getId())) {
                assertEquals(1, n.getMergeCount() == null ? 1 : n.getMergeCount(),
                        "已读首条不应被合并: " + n.getMergeCount());
            }
        }
    }

    @Test
    public void testEmailChannelConfigGatedSkipsAndMarkRead() {
        // channelSet 含 EMAIL，但 bootstrap 默认 email-enabled=false → 跳过派发仅 WARN，不抛错、不阻断
        seedTemplate(7004L, "credit-over", "信用超额度",
                "客户信用超额度",
                ErpNotifyConstants.RESOLVER_USER_LIST,
                "{\"userIds\":[\"" + USER_1 + "\"]}",
                ErpNotifyConstants.CHANNEL_IN_APP + "," + ErpNotifyConstants.CHANNEL_EMAIL,
                ErpNotifyConstants.MERGE_NONE, 0);

        ApiResponse<?> resp = notify("credit-over", Map.of());
        assertEquals(0, resp.getStatus(), "邮件 config-gated 跳过不应抛错: " + resp);

        ErpSysNotification n = findNotification(USER_1, "credit-over");
        assertNotNull(n, "站内消息仍应落库（IN_APP 永落）");

        assertEquals(1, countUnread(USER_1), "标记前应 1 条未读");
        markRead(n.getId());
        assertEquals(0, countUnread(USER_1), "markRead 后 countUnread 应归零");
        assertNull(findUnread(USER_1).stream().filter(x -> x.getId().equals(n.getId())).findFirst().orElse(null),
                "已标记已读的通知不应出现在 findUnread");
    }

    @Test
    public void testNoActiveTemplateSilentSkip() {
        // 无 ACTIVE 模板 → config-gated 静默跳过，不阻断调用方
        ApiResponse<?> resp = notify("non-existent-event", Map.of());
        assertEquals(0, resp.getStatus(), "无 ACTIVE 模板应静默跳过，不抛错: " + resp);
    }

    // ---------- helpers ----------

    private ApiResponse<?> notify(String eventType, Map<String, Object> context) {
        return rpc(mutation, "ErpSysNotification__notify",
                Map.of("eventType", eventType, "context", context));
    }

    private void markRead(String notificationId) {
        // P2-CK-notify-010-r3 身份校验：调用方 ctx 用户须与通知接收人（USER_1）一致
        io.nop.api.core.context.ContextProvider.getOrCreateContext().setUserId(USER_1);
        io.nop.api.core.context.ContextProvider.getOrCreateContext().setUserName(USER_1);
        ApiResponse<?> resp = rpc(mutation, "ErpSysNotification__markRead",
                Map.of("notificationId", notificationId));
        assertEquals(0, resp.getStatus(), "markRead 应成功: " + resp);
    }

    private int countUnread(String userId) {
        ApiResponse<?> resp = rpc(query, "ErpSysNotification__countUnread", Map.of("userId", userId));
        assertEquals(0, resp.getStatus(), "countUnread 应成功: " + resp);
        Object data = resp.getData();
        if (data == null) return 0;
        return ((Number) data).intValue();
    }

    @SuppressWarnings("unchecked")
    private List<ErpSysNotification> findUnread(String userId) {
        ApiResponse<?> resp = rpc(query, "ErpSysNotification__findUnread",
                Map.of("userId", userId));
        assertEquals(0, resp.getStatus(), "findUnread 应成功: " + resp);
        return (List<ErpSysNotification>) resp.getData();
    }

    private ApiResponse<?> rpc(io.nop.graphql.core.ast.GraphQLOperationType op, String action, Map<String, Object> args) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(op, action, ApiRequest.build(args));
        return graphQLEngine.executeRpc(ctx);
    }

    private ErpSysNotification findNotification(String userId, String eventType) {
        List<ErpSysNotification> list = notificationsOf(userId, eventType);
        return list.isEmpty() ? null : list.get(0);
    }

    private List<ErpSysNotification> notificationsOf(String userId, String eventType) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("recipientUserId", userId));
        q.addFilter(eq("notificationType", eventType));
        q.addOrderField("createTime", true);
        return daoProvider.daoFor(ErpSysNotification.class).findAllByQuery(q);
    }

    // ===================== P1-CK-notify-001（plan 2026-09-12-0400-1 Phase 6） =====================

    @Test
    public void testPrepareDoesNotDispatchExternal() {
        // prepare() 仅构建+合并（不外发）；dispatchExternal() 单独外发——
        // 时序契约 = 调用方持久化后外发（修复前 dispatch 内 id==null 即外发，先于落库）
        seedTemplate(7002L, "p1-notify-email", "邮件主题 ${orderCode}", "邮件正文 ${orderCode}",
                ErpNotifyConstants.RESOLVER_USER_LIST,
                "{\"userIds\":[\"" + USER_2 + "\"]}",
                "EMAIL", ErpNotifyConstants.MERGE_NONE, 0);

        ErpSysNotificationTemplate template = findTemplate("p1-notify-email");
        List<ErpSysNotification> prepared = dispatcher.prepare(template, Map.of("orderCode", "PO-1"));

        assertEquals(1, prepared.size(), "prepare 应构建 1 条通知");
        // prepare 阶段：实例尚未持久化（id==null）且外发未发生（EMAIL 默认 Noop，但外发循环也未进入）
        org.junit.jupiter.api.Assertions.assertNull(prepared.get(0).getId(),
                "prepare 不落库——持久化义务在调用方（persist→dispatchExternal 时序契约）");
    }

    private ErpSysNotificationTemplate findTemplate(String eventType) {
        io.nop.api.core.beans.query.QueryBean q = new io.nop.api.core.beans.query.QueryBean();
        q.addFilter(io.nop.api.core.beans.FilterBeans.eq("notificationType", eventType));
        return daoProvider.daoFor(ErpSysNotificationTemplate.class).findAllByQuery(q).stream()
                .findFirst().orElse(null);
    }

    private void seedTemplate(Long id, String notificationType, String subjectTpl, String bodyTpl,
                              String resolver, String recipientConfig, String channelSet,
                              String mergeStrategy, int mergeWindowSeconds) {
        ormTemplate.runInSession(() -> {
            IEntityDao<ErpSysNotificationTemplate> dao = daoProvider.daoFor(ErpSysNotificationTemplate.class);
            ErpSysNotificationTemplate t = new ErpSysNotificationTemplate();
            t.orm_propValueByName("id", String.valueOf(id));
            t.setNotificationType(notificationType);
            t.setName("TPL-" + notificationType);
            t.setChannelSet(channelSet);
            t.setSubjectTpl(subjectTpl);
            t.setBodyTpl(bodyTpl);
            t.setRecipientResolver(resolver);
            t.setRecipientConfig(recipientConfig);
            t.setMergeWindowSeconds(mergeWindowSeconds);
            t.setMergeStrategy(mergeStrategy);
            t.setStatus(ErpNotifyConstants.TEMPLATE_ACTIVE);
            dao.saveEntity(t);
        });
    }
}
