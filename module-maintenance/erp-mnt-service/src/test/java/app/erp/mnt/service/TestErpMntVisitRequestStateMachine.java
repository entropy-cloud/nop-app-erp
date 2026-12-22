package app.erp.mnt.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.mnt.dao.ErpMntDaoConstants;
import app.erp.mnt.dao.entity.ErpMntEquipment;
import app.erp.mnt.dao.entity.ErpMntRequest;
import app.erp.mnt.dao.entity.ErpMntVisit;
import app.erp.mnt.service.support.EquipmentStatusLinker;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.ApiRequest;
import io.nop.api.core.beans.ApiResponse;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.core.context.IServiceContext;
import io.nop.core.context.ServiceContextImpl;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.graphql.core.IGraphQLExecutionContext;
import io.nop.graphql.core.ast.GraphQLOperationType;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

import java.time.LocalDate;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.graphql.core.ast.GraphQLOperationType.mutation;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Phase 1 服务层集成测试：维护访问 5 态状态机 + 设备状态联动 + 维护请求 6 态状态机（受理生成访问）。
 *
 * <p>经 {@link IGraphQLEngine} 调 {@code ErpMntVisit__schedule/start/complete/cancel} 与
 * {@code ErpMntRequest__accept/startRepair/complete/rejectRequest/cancel}，引擎建 session/事务/管道。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-MNT-0040")
@Feature("MNT-STATE-002")
public class TestErpMntVisitRequestStateMachine extends JunitAutoTestCase {

    @RegisterExtension
    static MntFrozenClockExtension frozenClock = new MntFrozenClockExtension();

    static final String EQUIPMENT_ID = "101";
    static final String OTHER_EQUIPMENT_ID = "102";
    static final Long ASSIGNEE_ID = 201L;
    static final Long OTHER_ASSIGNEE_ID = 202L;

    private static final IServiceContext CTX = new ServiceContextImpl();

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IGraphQLEngine graphQLEngine;
    @Inject
    EquipmentStatusLinker equipmentStatusLinker;

    private final AtomicLong idSeq = new AtomicLong(100000L);

    private String nextId() {
        return String.valueOf(idSeq.incrementAndGet());
    }

    @Test
    public void testVisitHappyPathWithEquipmentLink() {
        String visitId = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedVisit(visitId, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-HAPPY-001");
            return null;
        });

        assertEquals(0, schedule(visitId).getStatus(), "DRAFT→SCHEDULED");
        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING, equipmentStatus(),
                "排程阶段设备状态不变");

        assertEquals(0, start(visitId).getStatus(), "SCHEDULED→IN_PROGRESS");
        assertEquals(ErpMntDaoConstants.VISIT_STATUS_IN_PROGRESS, visitStatus(visitId));
        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_UNDER_MAINTENANCE, equipmentStatus(),
                "执行中设备置 UNDER_MAINTENANCE");

        assertEquals(0, complete(visitId).getStatus(), "IN_PROGRESS→COMPLETED");
        ErpMntVisit completed = loadVisit(visitId);
        assertEquals(ErpMntDaoConstants.VISIT_STATUS_COMPLETED, completed.getStatus());
        assertNotNull(completed.getCompletedAt(), "completedAt 已设置");
        assertNotNull(completed.getTotalMinutes(), "totalMinutes 已计算");
        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING, equipmentStatus(),
                "完成恢复设备 RUNNING");
    }

    @Test
    public void testVisitCompleteFromIdleEquipmentRestoresIdle() {
        String visitId = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_IDLE);
            seedVisit(visitId, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-IDLE-001");
            return null;
        });

        assertEquals(0, schedule(visitId).getStatus(), "DRAFT→SCHEDULED");
        assertEquals(0, start(visitId).getStatus(), "SCHEDULED→IN_PROGRESS");
        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_UNDER_MAINTENANCE, equipmentStatus(),
                "执行中设备置 UNDER_MAINTENANCE");

        assertEquals(0, complete(visitId).getStatus(), "IN_PROGRESS→COMPLETED");
        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_IDLE, equipmentStatus(),
                "IDLE 设备 complete 后恢复 IDLE（P2-RC-061 双分支实现：start 捕获前态 IDLE → restore 恢复 IDLE；A4.2.148 原断言 RUNNING 反转）");
    }

    @Test
    public void testVisitCancelFromIdleEquipmentRestoresIdle() {
        String visitId = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_IDLE);
            seedVisit(visitId, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-IDLE-CNL-001");
            return null;
        });

        assertEquals(0, schedule(visitId).getStatus(), "DRAFT→SCHEDULED");
        assertEquals(0, start(visitId).getStatus(), "SCHEDULED→IN_PROGRESS");
        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_UNDER_MAINTENANCE, equipmentStatus());

        assertEquals(0, cancel(visitId).getStatus(), "IN_PROGRESS→CANCELLED");
        assertEquals(ErpMntDaoConstants.VISIT_STATUS_CANCELLED, visitStatus(visitId));
        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_IDLE, equipmentStatus(),
                "IDLE 设备 cancel 后恢复 IDLE（恢复语义经 cancel 同样成立）");
    }

    @Test
    public void testVisitCompleteFromDownEquipmentRestoresRunning() {
        String visitId = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_DOWN);
            seedVisit(visitId, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-DOWN-001");
            return null;
        });

        assertEquals(0, schedule(visitId).getStatus(), "DRAFT→SCHEDULED");
        assertEquals(0, start(visitId).getStatus(), "SCHEDULED→IN_PROGRESS");
        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_UNDER_MAINTENANCE, equipmentStatus());

        assertEquals(0, complete(visitId).getStatus(), "IN_PROGRESS→COMPLETED");
        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING, equipmentStatus(),
                "DOWN 来源设备 complete 后恢复 RUNNING（capturePriorStatus 仅捕获 IDLE，DOWN 非缓存态 → restore 回退 RUNNING）");
    }

    @Test
    public void testRestoreWithoutPriorLinkFallsBackToRunning() {
        // P1-CK-mnt-003：修复后行为——设备当前 ∈ {UNDER_MAINTENANCE, DOWN} 才恢复，否则 no-op
        // （owner doc equipment-integration.md §3.3「不变（或恢复）」二选一现实现为「不变」分支）。
        // 修复前无条件恢复——取消从未启动 visit 强改设备 RUNNING（缓存缺失回退 RUNNING 是已观察缺陷）。
        // 现回归断言：IDLE 设备无前置 linkTo* 时 restore 不应改变状态。
        ormTemplate.runInSession(session -> {
            seedEquipment(OTHER_EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_IDLE);
            return null;
        });

        ormTemplate.runInSession(session -> {
            equipmentStatusLinker.restoreToRunning(OTHER_EQUIPMENT_ID, CTX);
            return null;
        });

        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_IDLE,
                daoProvider.daoFor(ErpMntEquipment.class).getEntityById(OTHER_EQUIPMENT_ID).getStatus(),
                "缓存缺失 + 设备 IDLE 时 restoreToRunning 应 no-op 保持 IDLE（不变分支，P1-CK-mnt-003）");
    }

    @Test
    public void testVisitScheduleConflict() {
        String existing = nextId();
        String conflict = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedVisit(existing, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_SCHEDULED, "VST-CONFLICT-001");
            seedVisit(conflict, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-CONFLICT-002");
            return null;
        });

        ApiResponse<?> resp = schedule(conflict);
        assertNotEquals(0, resp.getStatus(), "同设备同日排程冲突应拒绝");
        assertEquals(ErpMntErrors.ERR_VISIT_SCHEDULE_CONFLICT.getErrorCode(), resp.getCode());
    }

    @Test
    public void testVisitScheduleConflictPersonnelDimension() {
        String existing = nextId();
        String conflict = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedEquipment(OTHER_EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedVisit(existing, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_SCHEDULED, "VST-PERS-CONF-001", ASSIGNEE_ID);
            seedVisit(conflict, OTHER_EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-PERS-CONF-002", ASSIGNEE_ID);
            return null;
        });

        ApiResponse<?> resp = schedule(conflict);
        assertNotEquals(0, resp.getStatus(), "同执行人同日（不同设备）排程冲突应拒绝");
        assertEquals(ErpMntErrors.ERR_VISIT_SCHEDULE_CONFLICT.getErrorCode(), resp.getCode());
        assertNotNull(resp.getMsg(), "错误消息非空");
        assertTrue(resp.getMsg().contains("VST-PERS-CONF-001"), "错误消息含被冲突 visit code: " + resp.getMsg());
    }

    @Test
    public void testVisitScheduleConflictEquipmentDimensionIndependentOfPersonnel() {
        String existing = nextId();
        String conflict = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedVisit(existing, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_SCHEDULED, "VST-EQ-CONF-001", ASSIGNEE_ID);
            seedVisit(conflict, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-EQ-CONF-002", OTHER_ASSIGNEE_ID);
            return null;
        });

        ApiResponse<?> resp = schedule(conflict);
        assertNotEquals(0, resp.getStatus(), "同设备同日（不同执行人）排程冲突应拒绝");
        assertEquals(ErpMntErrors.ERR_VISIT_SCHEDULE_CONFLICT.getErrorCode(), resp.getCode());
    }

    @Test
    public void testVisitScheduleSamePersonDifferentDateAllowed() {
        String existing = nextId();
        String newVisit = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedEquipment(OTHER_EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedVisit(existing, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_SCHEDULED, "VST-PERS-OK-001", ASSIGNEE_ID);
            seedVisit(newVisit, OTHER_EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-PERS-OK-002", ASSIGNEE_ID,
                    LocalDate.of(2026, 7, 2));
            return null;
        });

        assertEquals(0, schedule(newVisit).getStatus(), "同执行人不同日应放行");
        assertEquals(ErpMntDaoConstants.VISIT_STATUS_SCHEDULED, visitStatus(newVisit));
    }

    @Test
    public void testVisitScheduleCancelledPeerDoesNotBlock() {
        String cancelled = nextId();
        String newVisit = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedEquipment(OTHER_EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedVisit(cancelled, OTHER_EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_CANCELLED, "VST-PERS-CNL-001", ASSIGNEE_ID);
            seedVisit(newVisit, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-PERS-CNL-002", ASSIGNEE_ID);
            return null;
        });

        assertEquals(0, schedule(newVisit).getStatus(), "同执行人同日 CANCELLED 不计入冲突，应放行");
    }

    @Test
    public void testVisitScheduleDraftPeerDoesNotBlockThenBlocksWhenScheduled() {
        String first = nextId();
        String second = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedEquipment(OTHER_EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedVisit(first, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-PERS-DRAFT-001", ASSIGNEE_ID);
            seedVisit(second, OTHER_EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-PERS-DRAFT-002", ASSIGNEE_ID);
            return null;
        });

        assertEquals(0, schedule(first).getStatus(), "同执行人同日 DRAFT 同伴不计冲突，首个排程放行");
        ApiResponse<?> resp = schedule(second);
        assertNotEquals(0, resp.getStatus(), "首个已 SCHEDULED 后，同执行人同日第二排程冲突");
        assertEquals(ErpMntErrors.ERR_VISIT_SCHEDULE_CONFLICT.getErrorCode(), resp.getCode());
    }

    @Test
    public void testVisitCancelRestoresEquipment() {
        String visitId = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedVisit(visitId, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_SCHEDULED, "VST-CANCEL-001");
            return null;
        });

        start(visitId);
        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_UNDER_MAINTENANCE, equipmentStatus());

        assertEquals(0, cancel(visitId).getStatus(), "SCHEDULED→CANCELLED");
        assertEquals(ErpMntDaoConstants.VISIT_STATUS_CANCELLED, visitStatus(visitId));
        assertEquals(ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING, equipmentStatus(),
                "取消恢复设备 RUNNING");
    }

    @Test
    public void testVisitTerminalCannotTransition() {
        String visitId = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedVisit(visitId, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_COMPLETED, "VST-TERM-001");
            return null;
        });

        ApiResponse<?> bad = cancel(visitId);
        assertNotEquals(0, bad.getStatus(), "终态不可再迁移");
        assertEquals(ErpMntErrors.ERR_INVALID_VISIT_STATUS_TRANSITION.getErrorCode(), bad.getCode());

        ApiResponse<?> badStart = start(visitId);
        assertNotEquals(0, badStart.getStatus(), "终态不可 start");
    }

    @Test
    public void testVisitIllegalTransition() {
        String visitId = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedVisit(visitId, EQUIPMENT_ID, ErpMntDaoConstants.VISIT_STATUS_DRAFT, "VST-ILL-001");
            return null;
        });

        ApiResponse<?> bad = start(visitId);
        assertNotEquals(0, bad.getStatus(), "DRAFT 不可直接 start（须先 schedule）");
        assertEquals(ErpMntErrors.ERR_INVALID_VISIT_STATUS_TRANSITION.getErrorCode(), bad.getCode());
    }

    @Test
    public void testRequestAcceptGeneratesResponsiveVisit() {
        String requestId = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedRequest(requestId, EQUIPMENT_ID, ErpMntDaoConstants.REQUEST_STATUS_OPEN, "REQ-ACCEPT-001");
            return null;
        });

        assertEquals(0, accept(requestId).getStatus(), "OPEN→ACCEPTED");
        assertEquals(ErpMntDaoConstants.REQUEST_STATUS_ACCEPTED, requestStatus(requestId));

        ErpMntVisit visit = findVisitByCode("VST-REQ-" + requestId);
        assertNotNull(visit, "受理应生成维护访问");
        assertEquals(ErpMntDaoConstants.VISIT_TYPE_RESPONSIVE, visit.getVisitType(), "生成访问 visitType=RESPONSIVE");
        assertEquals(ErpMntDaoConstants.VISIT_STATUS_DRAFT, visit.getStatus(), "生成访问 DRAFT");
        assertEquals(EQUIPMENT_ID, visit.getEquipmentId());
    }

    @Test
    public void testRequestRejectAndCancel() {
        String rejectId = nextId();
        String cancelId = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedRequest(rejectId, EQUIPMENT_ID, ErpMntDaoConstants.REQUEST_STATUS_OPEN, "REQ-REJ-001");
            seedRequest(cancelId, EQUIPMENT_ID, ErpMntDaoConstants.REQUEST_STATUS_OPEN, "REQ-CNL-001");
            return null;
        });

        assertEquals(0, reject(rejectId).getStatus(), "OPEN→REJECTED");
        assertEquals(ErpMntDaoConstants.REQUEST_STATUS_REJECTED, requestStatus(rejectId));

        assertEquals(0, cancelRequest(cancelId).getStatus(), "OPEN→CANCELLED");
        assertEquals(ErpMntDaoConstants.REQUEST_STATUS_CANCELLED, requestStatus(cancelId));
    }

    @Test
    public void testRequestFullFlow() {
        String requestId = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedRequest(requestId, EQUIPMENT_ID, ErpMntDaoConstants.REQUEST_STATUS_OPEN, "REQ-FULL-001");
            return null;
        });

        assertEquals(0, accept(requestId).getStatus());
        assertEquals(0, startRepair(requestId).getStatus(), "ACCEPTED→IN_PROGRESS");
        assertEquals(ErpMntDaoConstants.REQUEST_STATUS_IN_PROGRESS, requestStatus(requestId));

        assertEquals(0, completeRequest(requestId).getStatus(), "IN_PROGRESS→COMPLETED");
        assertEquals(ErpMntDaoConstants.REQUEST_STATUS_COMPLETED, requestStatus(requestId));
    }

    @Test
    public void testRequestIllegalTransition() {
        String requestId = nextId();
        ormTemplate.runInSession(session -> {
            seedEquipment(EQUIPMENT_ID, ErpMntDaoConstants.EQUIPMENT_STATUS_RUNNING);
            seedRequest(requestId, EQUIPMENT_ID, ErpMntDaoConstants.REQUEST_STATUS_OPEN, "REQ-ILL-001");
            return null;
        });

        ApiResponse<?> bad = startRepair(requestId);
        assertNotEquals(0, bad.getStatus(), "OPEN 不可直接 startRepair（须先 accept）");
        assertEquals(ErpMntErrors.ERR_INVALID_REQUEST_STATUS_TRANSITION.getErrorCode(), bad.getCode());
    }

    // ---------- rpc helpers ----------

    private ApiResponse<?> schedule(String visitId) {
        return executeRpc(mutation, "ErpMntVisit__schedule", ApiRequest.build(Map.of("visitId", visitId)));
    }

    private ApiResponse<?> start(String visitId) {
        return executeRpc(mutation, "ErpMntVisit__start", ApiRequest.build(Map.of("visitId", visitId)));
    }

    private ApiResponse<?> complete(String visitId) {
        return executeRpc(mutation, "ErpMntVisit__complete", ApiRequest.build(Map.of("visitId", visitId)));
    }

    private ApiResponse<?> cancel(String visitId) {
        return executeRpc(mutation, "ErpMntVisit__cancel", ApiRequest.build(Map.of("visitId", visitId)));
    }

    private ApiResponse<?> accept(String requestId) {
        return executeRpc(mutation, "ErpMntRequest__accept", ApiRequest.build(Map.of("requestId", requestId)));
    }

    private ApiResponse<?> startRepair(String requestId) {
        return executeRpc(mutation, "ErpMntRequest__startRepair", ApiRequest.build(Map.of("requestId", requestId)));
    }

    private ApiResponse<?> reject(String requestId) {
        return executeRpc(mutation, "ErpMntRequest__rejectRequest", ApiRequest.build(Map.of("requestId", requestId)));
    }

    private ApiResponse<?> completeRequest(String requestId) {
        return executeRpc(mutation, "ErpMntRequest__complete", ApiRequest.build(Map.of("requestId", requestId)));
    }

    private ApiResponse<?> cancelRequest(String requestId) {
        return executeRpc(mutation, "ErpMntRequest__cancel", ApiRequest.build(Map.of("requestId", requestId)));
    }

    private ApiResponse<?> executeRpc(GraphQLOperationType opType, String action, ApiRequest<?> request) {
        IGraphQLExecutionContext ctx = graphQLEngine.newRpcContext(opType, action, request);
        return graphQLEngine.executeRpc(ctx);
    }

    // ---------- seed helpers ----------

    private void seedEquipment(String id, String status) {
        IEntityDao<ErpMntEquipment> dao = daoProvider.daoFor(ErpMntEquipment.class);
        ErpMntEquipment equipment = new ErpMntEquipment();
        equipment.setId(id);
        equipment.setCode("EQ-" + id);
        equipment.setName("设备" + id);
        equipment.setStatus(status);
        dao.saveEntity(equipment);
    }

    private void seedVisit(String id, String equipmentId, String status, String code) {
        seedVisit(id, equipmentId, status, code, ASSIGNEE_ID);
    }

    private void seedVisit(String id, String equipmentId, String status, String code, Long assignedTo) {
        seedVisit(id, equipmentId, status, code, assignedTo, LocalDate.of(2026, 7, 1));
    }

    private void seedVisit(String id, String equipmentId, String status, String code, Long assignedTo,
                           LocalDate visitDate) {
        IEntityDao<ErpMntVisit> dao = daoProvider.daoFor(ErpMntVisit.class);
        ErpMntVisit visit = new ErpMntVisit();
        visit.setId(id);
        visit.setCode(code);
        visit.setEquipmentId(equipmentId);
        visit.setVisitDate(visitDate);
        visit.setStatus(status);
        visit.setVisitType(ErpMntDaoConstants.VISIT_TYPE_PLANNED);
        visit.setAssignedTo(assignedTo);
        dao.saveEntity(visit);
    }

    private void seedRequest(String id, String equipmentId, String status, String code) {
        IEntityDao<ErpMntRequest> dao = daoProvider.daoFor(ErpMntRequest.class);
        ErpMntRequest request = new ErpMntRequest();
        request.setId(id);
        request.setCode(code);
        request.setEquipmentId(equipmentId);
        request.setRequestDate(LocalDate.of(2026, 7, 1));
        request.setDescription("报修" + code);
        request.setPriority(ErpMntDaoConstants.PRIORITY_NORMAL);
        request.setStatus(status);
        request.setRequestedBy(ASSIGNEE_ID);
        request.setAssignedTo(ASSIGNEE_ID);
        dao.saveEntity(request);
    }

    // ---------- query helpers ----------

    private ErpMntVisit loadVisit(String visitId) {
        return daoProvider.daoFor(ErpMntVisit.class).getEntityById(visitId);
    }

    private String visitStatus(String visitId) {
        return loadVisit(visitId).getStatus();
    }

    private String requestStatus(String requestId) {
        return daoProvider.daoFor(ErpMntRequest.class).getEntityById(requestId).getStatus();
    }

    private String equipmentStatus() {
        return daoProvider.daoFor(ErpMntEquipment.class).getEntityById(EQUIPMENT_ID).getStatus();
    }

    private ErpMntVisit findVisitByCode(String code) {
        IEntityDao<ErpMntVisit> dao = daoProvider.daoFor(ErpMntVisit.class);
        QueryBean q = new QueryBean();
        q.addFilter(eq("code", code));
        return dao.findAllByQuery(q).stream().findFirst().orElse(null);
    }
}
