package app.erp.mnt.service.job;
import app.erp.common.test.annotation.TestCase;
import app.erp.common.test.annotation.Feature;

import io.nop.api.core.annotations.autotest.NopTestConfig;
import io.nop.api.core.annotations.core.OptionalBoolean;
import io.nop.autotest.junit.JunitAutoTestCase;
import io.nop.core.context.IServiceContext;
import io.nop.core.context.ServiceContextImpl;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 定时到期访问生成 Job Bean 测试（plan 2026-07-05-0306-1 Phase 3）。
 *
 * <p>覆盖：cron 空值跳过、cron 非空委托到 generateDueVisits、execute() 为 public 无参方法。
 */
@NopTestConfig(localDb = true,
        initDatabaseSchema = OptionalBoolean.TRUE,
        enableActionAuth = OptionalBoolean.FALSE)
@TestCase("TC-MNT-0042")
@Feature("MNT-EQUIPMENT-001")
public class TestErpMntDueVisitJob extends JunitAutoTestCase {
    private static final IServiceContext CTX = new ServiceContextImpl();

    @Test
    public void testCronEmptySkipsExecution() {
        CountingJob job = new CountingJob("");
        job.execute();
        assertEquals(0, job.delegateCalls, "cron 空值应跳过到期访问生成委托");
    }

    @Test
    public void testCronConfiguredTriggersDelegation() {
        CountingJob job = new CountingJob("0 0 1 * * ?");
        job.execute();
        assertEquals(1, job.delegateCalls, "cron 非空应委托 generateDueVisits 1 次");
    }

    @Test
    public void testExecuteIsNoArgPublicMethod() throws NoSuchMethodException {
        Method m = ErpMntDueVisitJob.class.getMethod("execute");
        assertEquals(0, m.getParameterCount(), "execute() 必须无参以适配 BeanMethodJobInvoker");
        assertTrue(Modifier.isPublic(m.getModifiers()), "execute() 必须为 public");
    }

    private static class CountingJob extends ErpMntDueVisitJob {
        private final String cron;
        int delegateCalls;

        CountingJob(String cron) {
            this.cron = cron;
        }

        @Override
        protected String resolveCronConfig() {
            return cron;
        }

        @Override
        protected Integer runGenerateDueVisits(LocalDate asOfDate, IServiceContext ctx) {
            delegateCalls++;
            return 0;
        }
    }
}
