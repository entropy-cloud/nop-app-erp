package app.erp.hr.service;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import app.erp.hr.biz.IErpHrShiftAssignmentBiz;
import app.erp.hr.biz.IErpHrShiftBiz;
import app.erp.hr.biz.IErpHrShiftRotationPatternBiz;
import app.erp.hr.biz.IErpHrShiftSwapRequestBiz;
import app.erp.hr.dao.entity.ErpHrAttendance;
import app.erp.hr.dao.entity.ErpHrEmployee;
import app.erp.hr.dao.entity.ErpHrLeaveRequest;
import app.erp.hr.dao.entity.ErpHrShift;
import app.erp.hr.dao.entity.ErpHrShiftAssignment;
import app.erp.hr.dao.entity.ErpHrShiftRotationPattern;
import app.erp.hr.dao.entity.ErpHrShiftSwapRequest;
import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.context.ContextProvider;
import io.nop.api.core.exceptions.NopException;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.core.context.IServiceContext;
import io.nop.core.context.ServiceContextImpl;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmTemplate;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static io.nop.api.core.beans.FilterBeans.eq;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 排班管理端到端行为测试（shift-scheduling.md §2.2/§3.3/§4.1/§4.2/§5/§6）。覆盖：
 * <ul>
 *   <li>一人一天一排班唯一约束（ERR_SHIFT_DUPLICATE_ASSIGNMENT）。</li>
 *   <li>批量分配、复制上期、轮换生成（含 staggerDays 错峰）。</li>
 *   <li>迟到/早退/缺勤计算 + 跨天夜班 clockOut 次日基准。</li>
 *   <li>调换审批 APPROVED 双方 assignment 互换且可追溯。</li>
 *   <li>休假联动 APPROVED 标记缺席、CANCELLED 解除。</li>
 *   <li>轮换 pattern 非法序列抛 ERR_SHIFT_ROTATION_PATTERN_INVALID。</li>
 * </ul>
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-HR-0033")
@Feature("HR-SHIFT-010")
public class TestErpHrShiftScheduling extends JunitAutoTestCase {

    private static final IServiceContext CTX = new ServiceContextImpl();

    @Inject
    IDaoProvider daoProvider;
    @Inject
    IOrmTemplate ormTemplate;
    @Inject
    IErpHrShiftBiz shiftBiz;
    @Inject
    IErpHrShiftAssignmentBiz assignmentBiz;
    @Inject
    IErpHrShiftRotationPatternBiz rotationBiz;
    @Inject
    IErpHrShiftSwapRequestBiz swapBiz;

    @Test
    public void testAssignSingleEnforcesOneEmployeeOneDayOneShift() {
        String[] ids = ormTemplate.runInSession(session -> {
            String empId = seedEmployee("EMP-UNIQUE");
            String shiftId = seedShift("MORNING", "08:00", "17:00", true);
            return new String[]{empId, shiftId};
        });
        String empId = ids[0];
        String shiftId = ids[1];
        LocalDate date = LocalDate.of(2026, 7, 1);

        ErpHrShiftAssignment a1 = ormTemplate.runInSession(session -> assignmentBiz.assignSingle(empId, shiftId, date, CTX));
        assertNotNull(a1.getId());
        assertEquals(ErpHrConstants.ASSIGNMENT_STATUS_SCHEDULED, a1.getStatus());

        // 同员工同日再次分配 → 冲突
        NopException ex = assertThrows(NopException.class,
                () -> ormTemplate.runInSession(session -> assignmentBiz.assignSingle(empId, shiftId, date, CTX)));
        assertEquals(ErpHrErrors.ERR_SHIFT_DUPLICATE_ASSIGNMENT.getErrorCode(), ex.getErrorCode());
    }

    /**
     * 并发首次排班 UK 兜底（plan 2026-07-30-0841-2 R1.28 P1-MA2-091）：2 线程同时为同员工同日同班次排班，
     * UK_HR_SHIFT_ASSIGNMENT_NATURAL 保证仅 1 条 active 排班（无重复实体行）；冲突方抛友好错误码。
     */
    @Test
    public void testConcurrentAssignSameEmployeeDayNoDuplicate() throws Exception {
        String[] ids = ormTemplate.runInSession(session -> {
            String empId = seedEmployee("EMP-UK091");
            String shiftId = seedShift("MORNING-UK091", "08:00", "17:00", true);
            return new String[]{empId, shiftId};
        });
        String empId = ids[0];
        String shiftId = ids[1];
        LocalDate date = LocalDate.of(2026, 7, 15);

        int threads = 2;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch startGate = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(threads);
        AtomicReference<Throwable> firstError = new AtomicReference<>();
        AtomicReference<ErpHrShiftAssignment> survivor = new AtomicReference<>();
        try {
            for (int i = 0; i < threads; i++) {
                pool.submit(() -> {
                    ContextProvider.newContext();
                    try {
                        startGate.await();
                        ErpHrShiftAssignment a = ormTemplate.runInSession(
                                s -> assignmentBiz.assignSingle(empId, shiftId, date, CTX));
                        survivor.compareAndSet(null, a);
                    } catch (Throwable t) {
                        firstError.compareAndSet(null, t);
                    } finally {
                        ContextProvider.instance().detachContext();
                        doneLatch.countDown();
                    }
                });
            }
            startGate.countDown();
            assertTrue(doneLatch.await(60, TimeUnit.SECONDS), "全部 worker 应在 60s 内完成");
        } finally {
            pool.shutdownNow();
        }

        // 存活行 id 非确定（两线程均于 save 时消费 seq，flush 竞争决定存亡；M3.3 seq-default 后语义），
        // 快照按 @var 引用存活行 id（data 校验按 id 取行）
        assertNotNull(survivor.get(), "并发排班应恰有 1 条成功（存活行）");
        setVar("ErpHrShiftAssignment@id", survivor.get().getId());

        // 数据完整性：UK 兜底保证仅 1 条 active 排班（无重复实体行）
        QueryBean q = new QueryBean();
        q.addFilter(eq("employeeId", empId));
        q.addFilter(eq("assignmentDate", date));
        long count = daoProvider.daoFor(ErpHrShiftAssignment.class).findAllByQuery(q).size();
        assertEquals(1L, count, "并发排班 UK 兜底：仅 1 条排班（无重复）");
        // 若有线程抛错，应为友好错误码（非 ERR_ORM_DATA_EXCEPTION）。
        // 并发非确定性：失败方经同步预检命中 ERR_SHIFT_DUPLICATE_ASSIGNMENT（线程序列化），
        // 或经 UK 兜底命中 ERR_HR_SHIFT_ASSIGNMENT_DUPLICATE（真并发 TOCTOU），取决于调度，两者均为友好码。
        if (firstError.get() != null) {
            Throwable c = firstError.get();
            if (c instanceof NopException) {
                String code = ((NopException) c).getErrorCode();
                assertTrue(
                        ErpHrErrors.ERR_HR_SHIFT_ASSIGNMENT_DUPLICATE.getErrorCode().equals(code)
                                || ErpHrErrors.ERR_SHIFT_DUPLICATE_ASSIGNMENT.getErrorCode().equals(code),
                        "并发冲突应抛友好错误码（同步预检或 UK 兜底），实际: " + c);
            }
        }
    }

    @Test
    public void testAssignBatchCreatesForEveryEmployeeEveryDay() {
        String[] ids = ormTemplate.runInSession(session -> {
            String empA = seedEmployee("EMP-BATCH-A");
            String empB = seedEmployee("EMP-BATCH-B");
            String shiftId = seedShift("MORNING", "08:00", "17:00", true);
            return new String[]{empA, empB, shiftId};
        });
        String empA = ids[0];
        String empB = ids[1];
        String shiftId = ids[2];

        List<ErpHrShiftAssignment> created = ormTemplate.runInSession(session -> assignmentBiz.assignBatch(
                Arrays.asList(empA, empB), shiftId,
                LocalDate.of(2026, 7, 1), LocalDate.of(2026, 7, 3), CTX));
        // 2 员工 × 3 天 = 6 条
        assertEquals(6, created.size());
        assertNotNull(ormTemplate.runInSession(session -> assignmentBiz.findByEmployeeAndDate(empA, LocalDate.of(2026, 7, 2), CTX)));
        assertNotNull(ormTemplate.runInSession(session -> assignmentBiz.findByEmployeeAndDate(empB, LocalDate.of(2026, 7, 3), CTX)));
    }

    @Test
    public void testCopyFromPeriodAlignsByDayOffset() {
        String[] ids = ormTemplate.runInSession(session -> {
            String empId = seedEmployee("EMP-COPY");
            String shiftId = seedShift("MORNING", "08:00", "17:00", true);
            return new String[]{empId, shiftId};
        });
        String empId = ids[0];
        String shiftId = ids[1];

        ormTemplate.runInSession(() -> assignmentBiz.assignSingle(empId, shiftId, LocalDate.of(2026, 6, 1), CTX));
        ormTemplate.runInSession(() -> assignmentBiz.assignSingle(empId, shiftId, LocalDate.of(2026, 6, 2), CTX));

        List<ErpHrShiftAssignment> copied = ormTemplate.runInSession(session -> assignmentBiz.copyFromPeriod(
                LocalDate.of(2026, 6, 1), LocalDate.of(2026, 6, 2),
                LocalDate.of(2026, 7, 1), CTX));
        assertEquals(2, copied.size());
        assertNotNull(ormTemplate.runInSession(session -> assignmentBiz.findByEmployeeAndDate(empId, LocalDate.of(2026, 7, 1), CTX)));
        assertNotNull(ormTemplate.runInSession(session -> assignmentBiz.findByEmployeeAndDate(empId, LocalDate.of(2026, 7, 2), CTX)));
    }

    @Test
    public void testRotationGenerateStaggerAndRegenerate() {
        Object[] seeded = ormTemplate.runInSession(session -> {
            String empA = seedEmployee("EMP-ROT-A");
            String empB = seedEmployee("EMP-ROT-B");
            String morningId = seedShift("MORNING", "08:00", "17:00", true);
            String afternoonId = seedShift("AFTERNOON", "14:00", "23:00", true);
            String patternId = seedRotationPattern("ROT-2CYCLE",
                    "[\"MORNING\",\"AFTERNOON\"]");
            return new Object[]{empA, empB, morningId, afternoonId, patternId};
        });
        String empA = (String) seeded[0];
        String empB = (String) seeded[1];
        String patternId = (String) seeded[4];

        // 2 成员 × staggerDays=1 × 范围 2026-07-01~2026-07-04
        List<ErpHrShiftAssignment> generated = ormTemplate.runInSession(session -> rotationBiz.generateRotation(
                patternId, Arrays.asList(empA, empB), 1,
                LocalDate.of(2026, 7, 1), LocalDate.of(2026, 7, 4),
                false, CTX));
        assertFalse(generated.isEmpty(), "轮换应生成至少 1 条排班");
        // empA 起始日有班
        assertNotNull(ormTemplate.runInSession(session -> assignmentBiz.findByEmployeeAndDate(empA, LocalDate.of(2026, 7, 1), CTX)));
        // empB 错峰 1 天 → 7-1 无班，7-2 有班
        assertNull(ormTemplate.runInSession(session -> assignmentBiz.findByEmployeeAndDate(empB, LocalDate.of(2026, 7, 1), CTX)));
        assertNotNull(ormTemplate.runInSession(session -> assignmentBiz.findByEmployeeAndDate(empB, LocalDate.of(2026, 7, 2), CTX)));

        // regenerate 同范围：旧 SCHEDULED 逻辑删除（delVersion 自增）后重新生成
        long countBefore = countAssignments(empA, LocalDate.of(2026, 7, 1), LocalDate.of(2026, 7, 4));
        List<ErpHrShiftAssignment> regenerated = ormTemplate.runInSession(session -> rotationBiz.generateRotation(patternId, Arrays.asList(empA, empB), 1,
                LocalDate.of(2026, 7, 1), LocalDate.of(2026, 7, 4),
                true, CTX));
        // regenerate 不增加有效排班数（同范围同成员）
        long countAfter = countAssignments(empA, LocalDate.of(2026, 7, 1), LocalDate.of(2026, 7, 4));
        assertEquals(countBefore, countAfter,
                "regenerate 应清旧重生成，有效排班数不变 (regenerated=" + regenerated.size()
                        + ", before=" + countBefore + ", after=" + countAfter + ")");
    }

    @Test
    public void testRotationInvalidPatternThrows() {
        String empId = ormTemplate.runInSession(session ->
                seedEmployee("EMP-INVALID-ROT"));
        String patternId = ormTemplate.runInSession(session ->
                seedRotationPattern("ROT-EMPTY", "[]"));
        NopException ex = assertThrows(NopException.class, () ->
                ormTemplate.runInSession(session -> rotationBiz.generateRotation(patternId, Arrays.asList(empId), 0,
                        LocalDate.of(2026, 7, 1), LocalDate.of(2026, 7, 2),
                        false, CTX)));
        assertEquals(ErpHrErrors.ERR_SHIFT_ROTATION_PATTERN_INVALID.getErrorCode(), ex.getErrorCode());
    }

    @Test
    public void testCalcAttendanceOnTimeNoLateNoEarlyLeave() {
        Object[] seeded = ormTemplate.runInSession(session -> {
            String empId = seedEmployee("EMP-ONTIME");
            String shiftId = seedShift("MORNING", "08:00", "17:00", true);
            return new Object[]{empId, shiftId};
        });
        String empId = (String) seeded[0];
        String shiftId = (String) seeded[1];
        LocalDate date = LocalDate.of(2026, 7, 1);

        ormTemplate.runInSession(() -> assignmentBiz.assignSingle(empId, shiftId, date, CTX));
        seedAttendance(empId, date,
                LocalDateTime.of(2026, 7, 1, 8, 5),
                LocalDateTime.of(2026, 7, 1, 17, 5));

        ErpHrAttendance result = ormTemplate.runInSession(session -> shiftBiz.calcAttendance(empId, date, CTX));
        assertNotNull(result);
        assertEquals(0, result.getLateMinutes().intValue(), "8:05 在 grace 15 内不算迟到");
        assertEquals(0, result.getEarlyLeaveMinutes().intValue(), "17:05 晚于 17:00 不算早退");
        assertFalse(result.getIsAbsent());
    }

    @Test
    public void testCalcAttendanceLateAndEarlyLeave() {
        Object[] seeded = ormTemplate.runInSession(session -> {
            String empId = seedEmployee("EMP-LATE");
            String shiftId = seedShift("MORNING", "08:00", "17:00", true);
            return new Object[]{empId, shiftId};
        });
        String empId = (String) seeded[0];
        String shiftId = (String) seeded[1];
        LocalDate date = LocalDate.of(2026, 7, 1);

        ormTemplate.runInSession(() -> assignmentBiz.assignSingle(empId, shiftId, date, CTX));
        // 08:30 签到（迟到 30 分钟，超出 grace 15 → lateMinutes=30）
        // 16:00 签退（早退 60 分钟，超出 grace 15 → earlyLeaveMinutes=60）
        seedAttendance(empId, date,
                LocalDateTime.of(2026, 7, 1, 8, 30),
                LocalDateTime.of(2026, 7, 1, 16, 0));

        ErpHrAttendance result = ormTemplate.runInSession(session -> shiftBiz.calcAttendance(empId, date, CTX));
        assertEquals(30, result.getLateMinutes().intValue(), "08:30 - 08:00 = 30 分钟迟到");
        assertEquals(60, result.getEarlyLeaveMinutes().intValue(), "17:00 - 16:00 = 60 分钟早退");
    }

    @Test
    public void testCalcAttendanceCrossDayNightShift() {
        Object[] seeded = ormTemplate.runInSession(session -> {
            String empId = seedEmployee("EMP-NIGHT");
            // 夜班 23:00→08:00 跨天
            String shiftId = seedShift("NIGHT", "23:00", "08:00", true);
            return new Object[]{empId, shiftId};
        });
        String empId = (String) seeded[0];
        String shiftId = (String) seeded[1];
        LocalDate date = LocalDate.of(2026, 7, 1);

        ormTemplate.runInSession(() -> assignmentBiz.assignSingle(empId, shiftId, date, CTX));
        // 签到 23:00 当日（准时）+ 签退 08:00 次日（准时）
        seedAttendance(empId, date,
                LocalDateTime.of(2026, 7, 1, 23, 0),
                LocalDateTime.of(2026, 7, 2, 8, 0));

        ErpHrAttendance result = ormTemplate.runInSession(session -> shiftBiz.calcAttendance(empId, date, CTX));
        assertNotNull(result);
        assertEquals(0, result.getLateMinutes().intValue(), "23:00 准时");
        assertEquals(0, result.getEarlyLeaveMinutes().intValue(), "次日 08:00 准时（跨天基准）");
    }

    @Test
    public void testCalcAttendanceCrossDayNightShiftEarlyLeave() {
        Object[] seeded = ormTemplate.runInSession(session -> {
            String empId = seedEmployee("EMP-NIGHT-EARLY");
            String shiftId = seedShift("NIGHT", "23:00", "08:00", true);
            return new Object[]{empId, shiftId};
        });
        String empId = (String) seeded[0];
        String shiftId = (String) seeded[1];
        LocalDate date = LocalDate.of(2026, 7, 1);

        ormTemplate.runInSession(() -> assignmentBiz.assignSingle(empId, shiftId, date, CTX));
        // 签退 06:00 次日 → 早退 120 分钟（08:00 - 06:00，超 grace 15）
        seedAttendance(empId, date,
                LocalDateTime.of(2026, 7, 1, 23, 0),
                LocalDateTime.of(2026, 7, 2, 6, 0));

        ErpHrAttendance result = ormTemplate.runInSession(session -> shiftBiz.calcAttendance(empId, date, CTX));
        assertEquals(120, result.getEarlyLeaveMinutes().intValue(), "次日 08:00 - 06:00 = 120 分钟早退");
    }

    @Test
    public void testCalcAttendanceAbsentByNoClockIn() {
        Object[] seeded = ormTemplate.runInSession(session -> {
            String empId = seedEmployee("EMP-ABSENT");
            String shiftId = seedShift("MORNING", "08:00", "17:00", true);
            return new Object[]{empId, shiftId};
        });
        String empId = (String) seeded[0];
        String shiftId = (String) seeded[1];
        LocalDate date = LocalDate.of(2026, 7, 1);

        ErpHrShiftAssignment assignment = ormTemplate.runInSession(session -> assignmentBiz.assignSingle(empId, shiftId, date, CTX));
        // 无 attendance 记录 → 缺勤
        ErpHrAttendance result = ormTemplate.runInSession(session -> shiftBiz.calcAttendance(empId, date, CTX));
        assertNotNull(result);
        assertTrue(result.getIsAbsent(), "requireClockIn=true 且无打卡 → 缺勤");

        // assignment 应已置为 ABSENT（calcAttendance 调 updateAssignmentStatus）
        ErpHrShiftAssignment updated = daoProvider.daoFor(ErpHrShiftAssignment.class)
                .getEntityById(assignment.getId());
        assertEquals(ErpHrConstants.ASSIGNMENT_STATUS_ABSENT, updated.getStatus());
        assertTrue(updated.getIsAbsent());
        assertEquals(ErpHrConstants.ABSENCE_REASON_LATE_NOT_CLOCKED, updated.getAbsenceReason());
    }

    @Test
    public void testSwapApproveSwapsShiftsBetweenAssignments() {
        Object[] seeded = ormTemplate.runInSession(session -> {
            String empA = seedEmployee("EMP-SWAP-A");
            String empB = seedEmployee("EMP-SWAP-B");
            String morningId = seedShift("MORNING", "08:00", "17:00", true);
            String afternoonId = seedShift("AFTERNOON", "14:00", "23:00", true);
            return new Object[]{empA, empB, morningId, afternoonId};
        });
        String empA = (String) seeded[0];
        String empB = (String) seeded[1];
        String morningId = (String) seeded[2];
        String afternoonId = (String) seeded[3];
        LocalDate date = LocalDate.of(2026, 7, 1);

        ErpHrShiftAssignment src = ormTemplate.runInSession(session -> assignmentBiz.assignSingle(empA, morningId, date, CTX));
        ErpHrShiftAssignment tgt = ormTemplate.runInSession(session -> assignmentBiz.assignSingle(empB, afternoonId, date, CTX));

        ErpHrShiftSwapRequest req = ormTemplate.runInSession(session -> swapBiz.submit(src.getId(), tgt.getId(), "测试调换", CTX));
        assertEquals(ErpHrConstants.SWAP_STATUS_PENDING, req.getStatus());

        ErpHrShiftSwapRequest approved = ormTemplate.runInSession(session -> swapBiz.approve(req.getId(), CTX));
        assertEquals(ErpHrConstants.SWAP_STATUS_APPROVED, approved.getStatus());

        // 双方班次应已互换
        ErpHrShiftAssignment srcAfter = daoProvider.daoFor(ErpHrShiftAssignment.class).getEntityById(src.getId());
        ErpHrShiftAssignment tgtAfter = daoProvider.daoFor(ErpHrShiftAssignment.class).getEntityById(tgt.getId());
        assertEquals(afternoonId, srcAfter.getShiftId(), "源 assignment 现在上中班");
        assertEquals(morningId, tgtAfter.getShiftId(), "目标 assignment 现在上早班");
        assertEquals(approved.getId(), srcAfter.getSwapRequestId());
        assertEquals(approved.getId(), tgtAfter.getSwapRequestId());
    }

    @Test
    public void testSwapIllegalTransitionRejects() {
        Object[] seeded = ormTemplate.runInSession(session -> {
            String empA = seedEmployee("EMP-SWAP-ILLEGAL-A");
            String empB = seedEmployee("EMP-SWAP-ILLEGAL-B");
            String morningId = seedShift("MORNING-X", "08:00", "17:00", true);
            String afternoonId = seedShift("AFTERNOON-X", "14:00", "23:00", true);
            return new Object[]{empA, empB, morningId, afternoonId};
        });
        String empA = (String) seeded[0];
        String empB = (String) seeded[1];
        String morningId = (String) seeded[2];
        String afternoonId = (String) seeded[3];
        LocalDate date = LocalDate.of(2026, 7, 1);

        ErpHrShiftAssignment src = ormTemplate.runInSession(session -> assignmentBiz.assignSingle(empA, morningId, date, CTX));
        ErpHrShiftAssignment tgt = ormTemplate.runInSession(session -> assignmentBiz.assignSingle(empB, afternoonId, date, CTX));
        ErpHrShiftSwapRequest req = ormTemplate.runInSession(session -> swapBiz.submit(src.getId(), tgt.getId(), "测试", CTX));
        ormTemplate.runInSession(() -> swapBiz.reject(req.getId(), CTX));
        // REJECTED 后再 approve → 非法
        NopException ex = assertThrows(NopException.class,
                () -> ormTemplate.runInSession(session -> swapBiz.approve(req.getId(), CTX)));
        assertEquals(ErpHrErrors.ERR_SHIFT_SWAP_ILLEGAL_STATUS_TRANSITION.getErrorCode(), ex.getErrorCode());
    }

    @Test
    public void testLeaveApprovedMarksAbsentAndCancelReverts() {
        Object[] seeded = ormTemplate.runInSession(session -> {
            String empId = seedEmployee("EMP-LEAVE");
            String shiftId = seedShift("MORNING", "08:00", "17:00", true);
            return new Object[]{empId, shiftId};
        });
        String empId = (String) seeded[0];
        String shiftId = (String) seeded[1];

        // 排班 7-1 ~ 7-3
        ormTemplate.runInSession(() -> assignmentBiz.assignSingle(empId, shiftId, LocalDate.of(2026, 7, 1), CTX));
        ormTemplate.runInSession(() -> assignmentBiz.assignSingle(empId, shiftId, LocalDate.of(2026, 7, 2), CTX));
        ormTemplate.runInSession(() -> assignmentBiz.assignSingle(empId, shiftId, LocalDate.of(2026, 7, 3), CTX));
        // 休假 7-2 ~ 7-3
        String leaveId = seedLeaveRequest(empId, LocalDate.of(2026, 7, 2), LocalDate.of(2026, 7, 3));

        ormTemplate.runInSession(() -> shiftBiz.onLeaveApproved(leaveId, CTX));

        // 7-1 仍 SCHEDULED，7-2/7-3 ABSENT
        ErpHrShiftAssignment a1 = daoProvider.daoFor(ErpHrShiftAssignment.class)
                .findAllByQuery(buildEmployeeDateQuery(empId, LocalDate.of(2026, 7, 1))).get(0);
        ErpHrShiftAssignment a2 = daoProvider.daoFor(ErpHrShiftAssignment.class)
                .findAllByQuery(buildEmployeeDateQuery(empId, LocalDate.of(2026, 7, 2))).get(0);
        assertEquals(ErpHrConstants.ASSIGNMENT_STATUS_SCHEDULED, a1.getStatus());
        assertEquals(ErpHrConstants.ASSIGNMENT_STATUS_ABSENT, a2.getStatus());
        assertTrue(a2.getIsAbsent());
        assertEquals(ErpHrConstants.ABSENCE_REASON_LEAVE, a2.getAbsenceReason());
        assertEquals(leaveId, a2.getLeaveRequestId());

        // 取消休假 → 解除标记
        ormTemplate.runInSession(() -> shiftBiz.onLeaveCancelled(leaveId, CTX));
        ErpHrShiftAssignment a2After = daoProvider.daoFor(ErpHrShiftAssignment.class)
                .findAllByQuery(buildEmployeeDateQuery(empId, LocalDate.of(2026, 7, 2))).get(0);
        assertEquals(ErpHrConstants.ASSIGNMENT_STATUS_SCHEDULED, a2After.getStatus());
        assertFalse(a2After.getIsAbsent());
        assertNull(a2After.getLeaveRequestId());
    }

    // ---------- helpers ----------

    private io.nop.api.core.beans.query.QueryBean buildEmployeeDateQuery(String empId, LocalDate date) {
        io.nop.api.core.beans.query.QueryBean q = new io.nop.api.core.beans.query.QueryBean();
        q.addFilter(io.nop.api.core.beans.FilterBeans.and(
                io.nop.api.core.beans.FilterBeans.eq("employeeId", empId),
                io.nop.api.core.beans.FilterBeans.eq("assignmentDate", date)));
        return q;
    }

    private long countAssignments(String empId, LocalDate from, LocalDate to) {
        io.nop.api.core.beans.query.QueryBean q = new io.nop.api.core.beans.query.QueryBean();
        q.addFilter(io.nop.api.core.beans.FilterBeans.and(
                io.nop.api.core.beans.FilterBeans.eq("employeeId", empId),
                io.nop.api.core.beans.FilterBeans.dateBetween("assignmentDate", from, to),
                io.nop.api.core.beans.FilterBeans.in("status", Arrays.asList(
                        ErpHrConstants.ASSIGNMENT_STATUS_SCHEDULED,
                        ErpHrConstants.ASSIGNMENT_STATUS_PRESENT,
                        ErpHrConstants.ASSIGNMENT_STATUS_ABSENT))));
        return ormTemplate.runInSession(session -> assignmentBiz.findCount(q, CTX));
    }

    private String seedEmployee(String code) {
        IEntityDao<ErpHrEmployee> dao = daoProvider.daoFor(ErpHrEmployee.class);
        ErpHrEmployee emp = new ErpHrEmployee();
        emp.setCode(code);
        emp.setFirstName("测");
        emp.setLastName("试");
        emp.setFullName("测试员工");
        emp.setGender("MALE");
        emp.setHireDate(LocalDate.of(2025, 1, 1));
        emp.setEmploymentStatus(ErpHrConstants.EMPLOYMENT_ACTIVE);
        emp.setEmployeeType("FULL_TIME");
        dao.saveEntity(emp);
        return emp.getId();
    }

    private String seedShift(String code, String startTime, String endTime, boolean requireClockIn) {
        IEntityDao<ErpHrShift> dao = daoProvider.daoFor(ErpHrShift.class);
        ErpHrShift s = new ErpHrShift();
        s.setCode(code);
        s.setName(code);
        s.setShiftType("FIXED");
        s.setStartTime(startTime);
        s.setEndTime(endTime);
        s.setGraceLateMinutes(15);
        s.setGraceEarlyLeaveMinutes(15);
        s.setRequireClockIn(requireClockIn);
        s.setRequireClockOut(true);
        dao.saveEntity(s);
        return s.getId();
    }

    private String seedRotationPattern(String code, String patternData) {
        IEntityDao<ErpHrShiftRotationPattern> dao = daoProvider.daoFor(ErpHrShiftRotationPattern.class);
        ErpHrShiftRotationPattern p = new ErpHrShiftRotationPattern();
        p.setCode(code);
        p.setName(code);
        p.setPatternType(ErpHrConstants.PATTERN_TYPE_CYCLE_DAYS);
        p.setPatternData(patternData);
        p.setRotateInterval(1);
        p.setStartDate(LocalDate.of(2026, 7, 1));
        dao.saveEntity(p);
        return p.getId();
    }

    private void seedAttendance(String employeeId, LocalDate date,
                                LocalDateTime clockIn, LocalDateTime clockOut) {
        IEntityDao<ErpHrAttendance> dao = daoProvider.daoFor(ErpHrAttendance.class);
        ErpHrAttendance a = new ErpHrAttendance();
        a.setBusinessDate(java.time.LocalDate.of(2026, 7, 1));
        a.setBusinessDate(java.time.LocalDate.of(2026, 7, 1));
        a.setEmployeeId(employeeId);
        a.setDate(date);
        a.setClockIn(clockIn != null ? Timestamp.valueOf(clockIn) : null);
        a.setClockOut(clockOut != null ? Timestamp.valueOf(clockOut) : null);
        a.setIsAbsent(false);
        a.setLateMinutes(0);
        a.setEarlyLeaveMinutes(0);
        dao.saveEntity(a);
    }

    private String seedLeaveRequest(String employeeId, LocalDate startDate, LocalDate endDate) {
        IEntityDao<ErpHrLeaveRequest> dao = daoProvider.daoFor(ErpHrLeaveRequest.class);
        ErpHrLeaveRequest l = new ErpHrLeaveRequest();
        l.setBusinessDate(java.time.LocalDate.of(2026, 7, 1));
        l.setBusinessDate(java.time.LocalDate.of(2026, 7, 1));
        l.setCode("LV-" + employeeId + "-" + startDate.toString());
        l.setEmployeeId(employeeId);
        l.setLeaveType("ANNUAL");
        l.setStartDate(startDate);
        l.setEndDate(endDate);
        l.setStatus(ErpHrConstants.LEAVE_STATUS_APPROVED);
        dao.saveEntity(l);
        return l.getId();
    }
}
