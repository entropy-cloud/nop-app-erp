package app.erp.common.test.annotation;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 声明测试类对应的 TC 编号（`TC-<MOD>-<NNNN>`），形如 {@code @TestCase("TC-SAL-0001")}。
 *
 * <p>只承载<b>引用</b>：TC 身份由 {@code docs/testing/test-cases.yaml} 唯一分配（新编号先经
 * {@code tools/alloc-test-case.mjs} 分配），注解不得自造 id。
 *
 * <p>协议（owner doc {@code docs/architecture/test-metadata.md}）：每个含测试方法的顶层测试类恰有一个
 * {@code @TestCase}；值只接受字符串字面量；{@code @Feature} 的 MOD 必须与 {@code @TestCase} 的 MOD 一致。
 *
 * <p>保留策略 {@link RetentionPolicy#SOURCE}：纯元数据，不进入字节码与运行时。
 */
@Documented
@Retention(RetentionPolicy.SOURCE)
@Target(ElementType.TYPE)
public @interface TestCase {

    /** canonical TC id，如 {@code TC-SAL-0001}。 */
    String value();
}
