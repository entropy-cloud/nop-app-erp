package app.erp.common.test;

import io.nop.api.core.exceptions.ErrorCode;
import io.nop.api.core.exceptions.NopException;
import org.junit.jupiter.api.Assertions;

import java.io.IOException;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/**
 * WI12 动态穷举守卫表 harness（公共反射工具，main-scope 测试工具 jar）。
 *
 * <p>权威口径：nop-app-erp {@code docs/architecture/state-machine-proof-check.md §6}（D 动态守卫表）；
 * Bean 契约：{@code docs/architecture/entity-state-machine-bean.md §2/§4/§7}。
 *
 * <p>对每个登记的 StateMachine Bean 真实调用全部 public {@code assertCan*(String)} × (状态域 ∪ {null})，
 * outcome ∈ {allowed, denied}；denied 必带域 {@code Erp<Domain>Errors} 常量集内的 errorCode（机械断言）；
 * target 按 §6.4 配对规则生成（target-external 必带 reason）；断言 (b) records 精确全覆盖；
 * 结果 JSON 落盘（schema erp-state-machine-guard-table/1）。
 */
public final class StateMachineGuardTableHarness {

    public static final String SCHEMA = "erp-state-machine-guard-table/1";

    private StateMachineGuardTableHarness() {
    }

    /** 单 Bean 登记项：Bean 类 + 常量接口 + 轴前缀 + 域 Errors 接口（退化 Bean 可无 Errors）+ target-external 显式登记。 */
    public static final class BeanSpec {
        final Class<?> beanClass;
        final Class<?> constantsInterface;
        final String[] prefixes;
        final Class<?> errorsInterface;
        final Map<String, String> externalTargets;

        BeanSpec(Class<?> beanClass, Class<?> constantsInterface, String[] prefixes,
                 Class<?> errorsInterface, Map<String, String> externalTargets) {
            this.beanClass = beanClass;
            this.constantsInterface = constantsInterface;
            this.prefixes = prefixes;
            this.errorsInterface = errorsInterface;
            this.externalTargets = externalTargets;
        }
    }

    /** 模块登记：起点，链式登记本模块全部 Bean 后调用 {@link #run()}。 */
    public static final class ModuleSpec {
        private final String module;
        private final String outputPath;
        private final List<BeanSpec> beans = new ArrayList<>();

        ModuleSpec(String module, String outputPath) {
            this.module = module;
            this.outputPath = outputPath;
        }

        /** 登记 Bean；prefixes 为轴前缀（可多值，无参=不过滤）；errorsInterface 为 null 仅当 Bean 零 assertCan。 */
        public ModuleSpec bean(Class<?> beanClass, Class<?> constantsInterface, Class<?> errorsInterface,
                               String... prefixes) {
            return bean(beanClass, constantsInterface, errorsInterface, prefixes, null);
        }

        /** 同上，附显式 target-external 登记：action 名 → reason（data-dependent / no-target-method / multi-branch）。 */
        public ModuleSpec bean(Class<?> beanClass, Class<?> constantsInterface, Class<?> errorsInterface,
                               String[] prefixes, Map<String, String> externalTargets) {
            beans.add(new BeanSpec(beanClass, constantsInterface,
                    prefixes == null ? new String[0] : prefixes, errorsInterface, externalTargets));
            return this;
        }

        /** 枚举 + 断言 (b) + JSON 落盘。 */
        public void run() throws IOException {
            List<Map<String, Object>> beanOut = new ArrayList<>();
            for (BeanSpec spec : beans) {
                beanOut.add(enumBean(spec));
            }
            Map<String, Object> doc = new LinkedHashMap<>();
            doc.put("schema", SCHEMA);
            doc.put("module", module);
            doc.put("beans", beanOut);
            Path out = Paths.get(outputPath);
            Files.createDirectories(out.getParent());
            Files.write(out, toJson(doc).getBytes(StandardCharsets.UTF_8));
        }
    }

    public static ModuleSpec module(String module, String outputPath) {
        return new ModuleSpec(module, outputPath);
    }

    // ---------- 单 Bean 枚举 ----------

    private static Map<String, Object> enumBean(BeanSpec spec) {
        Object instance;
        try {
            instance = spec.beanClass.getDeclaredConstructor().newInstance();
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException("Bean 无法无参实例化（契约 §2 无状态纯 POJO）: " + spec.beanClass.getName(), e);
        }

        List<Method> actions = new ArrayList<>();
        for (Method m : spec.beanClass.getMethods()) {
            if (m.getName().startsWith("assertCan") && m.getParameterCount() == 1
                    && m.getParameterTypes()[0] == String.class) {
                actions.add(m);
            }
        }
        actions.sort(Comparator.comparing(Method::getName));
        if (spec.errorsInterface == null && !actions.isEmpty()) {
            Assertions.fail("Bean 带 assertCan* 但未登记域 Errors 接口: " + spec.beanClass.getName());
        }

        List<String> domain = statusDomain(spec.constantsInterface, spec.prefixes);
        List<String> fullDomain = new ArrayList<>(domain);
        fullDomain.add(null);

        Set<String> domainErrorCodes = new TreeSet<>();
        if (spec.errorsInterface != null) {
            for (Field f : spec.errorsInterface.getFields()) {
                if (f.getType() == ErrorCode.class) {
                    try {
                        domainErrorCodes.add(((ErrorCode) f.get(null)).getErrorCode());
                    } catch (IllegalAccessException e) {
                        throw new IllegalStateException(e);
                    }
                }
            }
            Assertions.assertFalse(domainErrorCodes.isEmpty(),
                    "域 Errors 接口无 ErrorCode 常量: " + spec.errorsInterface.getName());
        }

        List<Map<String, Object>> records = new ArrayList<>();
        int deniedCount = 0;
        for (Method action : actions) {
            for (String status : fullDomain) {
                Map<String, Object> record = new LinkedHashMap<>();
                record.put("status", status);
                record.put("action", actionName(action.getName()));
                try {
                    action.invoke(instance, (Object) status);
                    record.put("outcome", "allowed");
                } catch (java.lang.reflect.InvocationTargetException e) {
                    Throwable cause = e.getCause();
                    if (!(cause instanceof NopException)) {
                        throw new IllegalStateException("Bean 守卫抛出非 NopException（契约 §7）: "
                                + spec.beanClass.getName() + "#" + action.getName() + " status=" + status, cause);
                    }
                    NopException ne = (NopException) cause;
                    String errorCode = ne.getErrorCode();
                    Assertions.assertTrue(domainErrorCodes.contains(errorCode),
                            "denied errorCode 不在域 Errors 常量集内: " + errorCode
                                    + " @ " + spec.beanClass.getName() + "#" + action.getName() + " status=" + status);
                    record.put("outcome", "denied");
                    record.put("errorCode", errorCode);
                    Map<String, Object> params = new LinkedHashMap<>();
                    if (ne.getParams() != null) {
                        for (Map.Entry<String, Object> en : ne.getParams().entrySet()) {
                            params.put(en.getKey(), en.getValue() == null ? null : String.valueOf(en.getValue()));
                        }
                    }
                    record.put("errorCodeParams", params);
                    deniedCount++;
                } catch (ReflectiveOperationException e) {
                    throw new IllegalStateException(e);
                }
                records.add(record);
            }
        }

        // 断言 (b)：records 精确覆盖 全部 public assertCan* × 全域（含 null）
        Assertions.assertEquals(actions.size() * fullDomain.size(), records.size(),
                "records 覆盖数不等于 动作×全域: " + spec.beanClass.getName());

        List<Map<String, Object>> targets = buildTargets(spec, instance, actions);

        Map<String, Object> beanJson = new LinkedHashMap<>();
        beanJson.put("bean", spec.beanClass.getName());
        beanJson.put("axis", axisName(spec.prefixes));
        beanJson.put("statusDomainSource", spec.constantsInterface.getName());
        beanJson.put("statusDomainPrefix", String.join("|", spec.prefixes));
        beanJson.put("statusDomain", fullDomain);
        beanJson.put("records", records);
        beanJson.put("targets", targets);
        return beanJson;
    }

    /** 状态域 = 常量接口登记表（静态 String 字段）按轴前缀过滤，声明序（getFields 反射序稳定）。 */
    private static List<String> statusDomain(Class<?> constantsInterface, String[] prefixes) {
        List<String> values = new ArrayList<>();
        for (Field f : constantsInterface.getFields()) {
            if (f.getType() != String.class || !java.lang.reflect.Modifier.isStatic(f.getModifiers())) {
                continue;
            }
            if (prefixes.length > 0) {
                boolean match = false;
                for (String prefix : prefixes) {
                    if (f.getName().startsWith(prefix)) {
                        match = true;
                        break;
                    }
                }
                if (!match) {
                    continue;
                }
            }
            try {
                values.add((String) f.get(null));
            } catch (IllegalAccessException e) {
                throw new IllegalStateException(e);
            }
        }
        Assertions.assertFalse(values.isEmpty(),
                "常量接口按前缀过滤后状态域为空: " + constantsInterface.getName() + " prefixes=" + Arrays.toString(prefixes));
        Assertions.assertEquals(new TreeSet<>(values).size(), values.size(),
                "状态域存在重复值: " + constantsInterface.getName());
        return values;
    }

    // ---------- target 配对规则（owner doc §6.4） ----------

    private static List<Map<String, Object>> buildTargets(BeanSpec spec, Object instance, List<Method> actions) {
        // 无参 String 返回方法（TargetStatus 候选全集）
        Map<String, Method> targetMethods = new LinkedHashMap<>();
        for (Method m : spec.beanClass.getMethods()) {
            if (m.getParameterCount() == 0 && m.getReturnType() == String.class) {
                targetMethods.put(m.getName(), m);
            }
        }

        List<Map<String, Object>> out = new ArrayList<>();
        for (Method action : actions) {
            String name = actionName(action.getName());
            String lower = name.toLowerCase(java.util.Locale.ROOT);

            String explicitReason = spec.externalTargets == null ? null : spec.externalTargets.get(name);

            // base = 剥掉 TargetStatus 后缀
            Map<String, String> bases = new LinkedHashMap<>();
            for (String mn : targetMethods.keySet()) {
                String base = mn;
                if (base.toLowerCase(java.util.Locale.ROOT).endsWith("targetstatus")) {
                    base = base.substring(0, base.length() - "TargetStatus".length());
                }
                bases.put(mn, base);
            }

            // 1) 精确（大小写不敏感）匹配唯一
            List<String> exact = new ArrayList<>();
            for (Map.Entry<String, String> en : bases.entrySet()) {
                if (en.getValue().equalsIgnoreCase(name)) {
                    exact.add(en.getKey());
                }
            }
            // 2) 前缀匹配（base 以动作为前缀，或动作以 base 为前缀）
            List<String> prefixHit = new ArrayList<>();
            for (Map.Entry<String, String> en : bases.entrySet()) {
                String b = en.getValue().toLowerCase(java.util.Locale.ROOT);
                if (b.startsWith(lower) || lower.startsWith(b)) {
                    prefixHit.add(en.getKey());
                }
            }

            // 配对优先级：精确相等唯一 → 配对；否则显式登记优先（数据依赖兜底）；前缀唯一 → 配对；前缀多个 → multi-branch；零候选 → no-target-method
            String paired = null;
            String reason = null;
            if (exact.size() == 1) {
                paired = exact.get(0);
            } else if (explicitReason != null) {
                reason = explicitReason;
            } else if (prefixHit.size() == 1) {
                paired = prefixHit.get(0);
            } else if (prefixHit.size() > 1) {
                reason = "multi-branch";
            } else if (explicitReason != null) {
                reason = explicitReason;
            } else {
                reason = "no-target-method";
            }

            if (paired != null) {
                Method tm = targetMethods.get(paired);
                String value;
                try {
                    value = (String) tm.invoke(instance);
                } catch (ReflectiveOperationException e) {
                    throw new IllegalStateException(e);
                }
                Map<String, Object> t = new LinkedHashMap<>();
                t.put("action", name);
                t.put("target", value);
                out.add(t);
                continue;
            }

            Map<String, Object> t = new LinkedHashMap<>();
            t.put("action", name);
            t.put("targetExternal", true);
            t.put("reason", reason);
            out.add(t);
        }
        return out;
    }

    private static String actionName(String methodName) {
        return methodName.substring("assertCan".length(), "assertCan".length() + 1).toLowerCase(java.util.Locale.ROOT)
                + methodName.substring("assertCan".length() + 1);
    }

    private static String axisName(String[] prefixes) {
        if (prefixes.length != 1 || prefixes[0].isEmpty()) {
            return "status";
        }
        String p = prefixes[0].endsWith("_") ? prefixes[0].substring(0, prefixes[0].length() - 1) : prefixes[0];
        String[] parts = p.toLowerCase(java.util.Locale.ROOT).split("_");
        StringBuilder sb = new StringBuilder(parts[0]);
        for (int i = 1; i < parts.length; i++) {
            if (!parts[i].isEmpty()) {
                sb.append(Character.toUpperCase(parts[i].charAt(0))).append(parts[i].substring(1));
            }
        }
        return sb.toString();
    }

    // ---------- 最小 JSON 序列化（零第三方依赖） ----------

    @SuppressWarnings("unchecked")
    private static String toJson(Object value) {
        StringBuilder sb = new StringBuilder();
        writeJson(sb, value);
        return sb.toString();
    }

    private static void writeJson(StringBuilder sb, Object value) {
        if (value == null) {
            sb.append("null");
        } else if (value instanceof Map) {
            sb.append('{');
            boolean first = true;
            for (Map.Entry<?, ?> en : ((Map<?, ?>) value).entrySet()) {
                if (!first) {
                    sb.append(',');
                }
                first = false;
                writeJson(sb, String.valueOf(en.getKey()));
                sb.append(':');
                writeJson(sb, en.getValue());
            }
            sb.append('}');
        } else if (value instanceof List) {
            sb.append('[');
            boolean first = true;
            for (Object item : (List<?>) value) {
                if (!first) {
                    sb.append(',');
                }
                first = false;
                writeJson(sb, item);
            }
            sb.append(']');
        } else if (value instanceof Number || value instanceof Boolean) {
            sb.append(value);
        } else {
            writeString(sb, String.valueOf(value));
        }
    }

    private static void writeString(StringBuilder sb, String s) {
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"':
                    sb.append("\\\"");
                    break;
                case '\\':
                    sb.append("\\\\");
                    break;
                case '\n':
                    sb.append("\\n");
                    break;
                case '\r':
                    sb.append("\\r");
                    break;
                case '\t':
                    sb.append("\\t");
                    break;
                default:
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        sb.append('"');
    }
}
