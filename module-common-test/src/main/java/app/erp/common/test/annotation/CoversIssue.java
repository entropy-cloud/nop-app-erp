package app.erp.common.test.annotation;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Repeatable;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 声明测试类针对的 issue id（`ISSUE-<MOD>-<NNNN>`），可重复：
 * {@code @CoversIssue("ISSUE-SAL-0001")}。
 *
 * <p>可选注解；issue 可跨模块（不要求与 {@code @TestCase} 的 MOD 相同，但 MOD 必须在前缀表内）。
 * ISSUE 登记表由 WI14 交付，在此之前只校验语法（owner doc {@code docs/architecture/test-metadata.md}）。
 *
 * <p>保留策略 {@link RetentionPolicy#SOURCE}：纯元数据，不进入字节码与运行时。
 */
@Documented
@Retention(RetentionPolicy.SOURCE)
@Target(ElementType.TYPE)
@Repeatable(CoversIssue.List.class)
public @interface CoversIssue {

    /** ISSUE id，如 {@code ISSUE-SAL-0001}。 */
    String value();

    /** 重复 {@code @CoversIssue} 的容器；不手写，由编译器合成。 */
    @Documented
    @Retention(RetentionPolicy.SOURCE)
    @Target(ElementType.TYPE)
    @interface List {

        CoversIssue[] value();
    }
}
