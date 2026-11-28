package app.erp.common.test;

import io.nop.api.core.config.AppConfig;
import io.nop.core.initialize.CoreInitialization;
import io.nop.core.resource.component.ResourceComponentManager;

/**
 * nop-ib worker 的每类重置钩子：避免同一 JVM 中前一个测试类遗留的 Nop 全局状态
 * 让下一类的 @NopTestProperty / VFS delta 层失效（CoreInitialization.initialize()
 * 在平台已初始化时会提前返回）。
 *
 * <p>由仓库根 nop-ib.config.json 的 test.resetters 配置，nop-ib 以反射调用
 * resetBefore/resetAfter；不依赖 nop-ib 类型。
 */
public class ErpNopIbResetter {
    public static void resetBefore(String testClass) {
        if (CoreInitialization.isInitialized()) {
            CoreInitialization.destroy();
        }
        AppConfig.getConfigProvider().reset();
        ResourceComponentManager.instance().clearAllCache();
        // VfsConfigLoader / ModuleManager 的静态状态已自登记到 CoreInitialization
        // 的 cleanup 表，destroy() 时对称失效，无需在此直接操作平台静态字段。
    }

    public static void resetAfter(String testClass) {
        // 测试类自身的 NopJunitExtension.afterAll 已做 destroy/reset
    }
}
