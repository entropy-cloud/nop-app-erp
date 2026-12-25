package app.erp.common.test.annotation;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Repeatable;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 声明测试类覆盖的特性 id（`<MOD>-<FEATURE>-<NNN>`），可重复：
 * {@code @Feature("SAL-ORDER-002") @Feature("SAL-RETURN-005")}。
 *
 * <p>集合必须等于登记表 {@code docs/testing/test-cases.yaml} 中该 TC 的 {@code features}（双向一致，
 * 与 flux spec 头 {@code feat:} 同规则）；各 id 的 MOD 必须等于 {@code @TestCase} 的 MOD。
 *
 * <p>协议（owner doc {@code docs/architecture/test-metadata.md}）：值只接受字符串字面量；容器注解
 * {@link Feature.List} 由编译器在重复时自动合成。
 *
 * <p>保留策略 {@link RetentionPolicy#SOURCE}：纯元数据，不进入字节码与运行时。
 */
@Documented
@Retention(RetentionPolicy.SOURCE)
@Target(ElementType.TYPE)
@Repeatable(Feature.List.class)
public @interface Feature {

    /** 已登记的特性 id，如 {@code SAL-ORDER-002}。 */
    String value();

    /** 重复 {@code @Feature} 的容器；不手写，由编译器合成。 */
    @Documented
    @Retention(RetentionPolicy.SOURCE)
    @Target(ElementType.TYPE)
    @interface List {

        Feature[] value();
    }
}
