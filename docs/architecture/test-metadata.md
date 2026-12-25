# 测试元数据协议与扫描器（@TestCase / @Feature / @CoversIssue / flux `issue:`）

> Last Reviewed: 2026-12-21
> 权威：本文件是 WI7 测试元数据**注解协议**的 owner doc：注解形状与放置、源码提取协议、逐文件三态口径、豁免登记表政策、扫描器 `tools/check-test-metadata.mjs` 的用法与退出码、批次回溯方法，以及与 WI13/WI23–WI25 的边界。
> 相关：`docs/architecture/test-annotation.md`（TC 身份模型与登记表）· `docs/context/id-namespaces.md`（TC/FEAT/ISSUE 族 grammar 的唯一规范面）· `docs/testing/test-cases.yaml`（TC 唯一分配面）· `docs/testing/test-exemptions.yaml`（豁免面）· `docs/architecture/registry-schema.md`（登记表信封/kind 表）
> 来源：`docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M3 WI7；计划 `docs/plans/knowledge-evidence-traceability/2026-12-21-2228-1-wi7-test-metadata-protocol.md`
> 边界：存量回溯不在本协议交付内——flux 归 WI13，Java 归 WI23–WI25。本协议只定义「怎么写、怎么扫、怎么证明」。

## 1. 范围与身份模型

- **身份只在登记表分配**：`docs/testing/test-cases.yaml` 是 TC 的唯一分配面（新编号先 `node tools/alloc-test-case.mjs`）。`@TestCase`、`@Feature`、`@CoversIssue` 与 flux 头 `tc:`/`feat:`/`issue:` 只承载**引用**，不得自造 id（`docs/architecture/test-annotation.md` §2）。
- 简单测试（单元/集成类、flux spec）在代码内注解即可；需要外部视角与人反复测的复杂用例文档归 WI8。
- 注解是纯元数据：Java 侧 `@Retention(SOURCE)`，flux 侧纯注释，对运行时零语义影响。
- 本协议**不**要求存量测试已注解；未注解的测试是合法状态，只是被扫描器如实计入 `uncovered`（C5）。

## 2. Java 注解（5 个类型）

定义位置：`module-common-test/src/main/java/app/erp/common/test/annotation/`（`module-common-test` 的 main，测试模块运行时依赖）。

| 注解 | 形状 | 语义 |
|---|---|---|
| `@TestCase` | `@TestCase("TC-<MOD>-<NNNN>")`，单值 | 该测试类实现的 TC；每个含测试方法的顶层测试类**恰一个** |
| `@Feature` | `@Feature("<MOD>-<FEATURE>-<NNN>")`，可重复 | 覆盖的特性；至少一个，集合必须等于登记表该 TC 的 `features` |
| `@Feature.List` | 容器 | 编译器合成，不手写 |
| `@CoversIssue` | `@CoversIssue("ISSUE-<MOD>-<NNNN>")`，可重复 | 可选；针对的 issue，可跨模块 |
| `@CoversIssue.List` | 容器 | 编译器合成，不手写 |

全部 `@Retention(SOURCE)`、`@Target(TYPE)`。示例：

```java
@TestCase("TC-SAL-0001")
@Feature("SAL-ORDER-002")
@Feature("SAL-RETURN-005")
@CoversIssue("ISSUE-SAL-0001")
public class OrderSubmitTest { ... }
```

放置规则：

- 只标**顶层测试类**。`@Nested` 内部类不单独要求注解（继承外层 TC）；内部类上出现元数据注解即结构违规。
- `@Feature` 各 id 的 MOD 必须 = `@TestCase` 的 MOD；`@CoversIssue` 的 MOD 只需在前缀表内（issue 天然跨模块）。
- MOD 一律取 `docs/context/feature-module-prefixes.md` 的 20 项前缀。

## 3. 源码提取协议（机器可读规则）

`tools/gen-test-index.mjs` 的 `extractJavaAnnotations()` 是唯一 Java 解析器（扫描器直接 import，不写第二份）：

- **只接受字符串字面量**：注解值必须是 `"..."` 字面量（或字面量数组 `{"...", "..."}` / `value = "..."` / `.List` 容器）。常量、方法调用、字符串拼接、表达式一律结构错误。
- **`className` = 源文件 package + 顶层类名**（如 `app.erp.sal.service.OrderSubmitTest`）。理由：简单类名跨模块/包必然重名（本仓 854 个测试文件里大量 `TestErp*`），包限定名唯一、与 JUnit 自身身份一致；`_TC_` legacy 条目保持历史投影（简单文件名）不变，只有 `@TestCase` 新协议用包限定名。
- **一文件一 TC**：一个文件出现多个 `@TestCase`（多个顶层类或单类多值）= 结构违规。
- **`_TC_` 类名是 legacy 载体**：`@TestCase` 是新工作的必需协议；只有 `_TC_` 类名的测试类保持 legacy 合法（不报结构违规），但计入 `uncovered` 并标注 `legacy (_TC_ only)`，在回溯批次里补齐。两者并存时必须一致（不一致 = 结构违规）。
- **两者都没有但有测试方法** = `uncovered`（不是违规）。
- **同一 TC 不得跨文件重复**（Java 内部、flux 内部、Java↔flux 之间都算）。
- **`@Feature` 集合 = 登记表 features**：与 flux `feat:` 同规则（双向一致）；登记表存在性、feature 存在性、前缀一致性由扫描器对账。
- **测试方法判定**：`@Test`、`@ParameterizedTest`、`@Property`（jqwik）、`@Nested`、`@RepeatedTest`、`@TestFactory`、`@TestTemplate`。另解析 `extends` 链：子类无自有测试方法但继承本仓扫描面内基类的测试方法时仍是测试类（外部基类不反射，作为已记录局限）。
- **非测试类**：抽象类、接口、枚举、record、无有效测试方法的 helper（`*Extension`、`*Harness`、`*Stubs`、mock、codegen 等）。它们不需要注解；带元数据注解 = 结构违规。

## 4. flux 文件头：`issue:` 键

文件第 1 行起、首个 `import` 之前的注释块（沿用 `docs/architecture/test-annotation.md` §4）：

- `feat: [...]` 与 `tc: ...`：必填（有任一键时）。
- `issue: [ISSUE-<MOD>-<NNNN>, ...]`：**可选、多值、csv 方括号**；MOD 必须在前缀表内，但**不要求等于 tc 的 MOD**（issue 可跨模块）。
- 重复键（`tc`/`feat`/`issue` 各一次为限）违规；无头 = 未登记（合法）。

```ts
// feat: [SAL-RETURN-005]
// tc: TC-SAL-0001
// issue: [ISSUE-SAL-0001]
import { test } from './_helper';
```

ISSUE 登记表由 WI14 交付；在此之前 `issue:` 与 `@CoversIssue` 只校验**语法**（存在性校验在 WI14 落地后接入，见 §9）。

## 5. 逐文件三态口径

扫描面：`module-*/**/src/test/java/**/*.java` + `app-erp-all/src/test/java/**/*.java` + `tests/e2e/flux/**/*.flux-spec.ts`。

| 状态 | 含义 |
|---|---|
| `annotated` | 有合法注解/头（`@TestCase`+`@Feature`，或 flux `tc:`+`feat:`） |
| `exempt` | 未注解但命中有效豁免条目 |
| `non-test` | Java 无有效测试方法（抽象类、接口、helper 等），不需要 TC |
| `uncovered` | 其余（有测试方法但未注解、`_TC_` only、豁免已过期等） |

- `non-test` 只对 Java 有意义（flux spec 全部是测试）。
- 结构违规（任何模式 exit 1）：坏注解、未登记 TC、MOD 前缀不一致、`@Feature` 集合漂移、重复 TC、豁免与注解冲突、同文件多豁免命中、豁免条目 schema 坏。
- `uncovered` 是覆盖缺口（C4 report-only）：缺省模式只报告，`--strict` 才 exit 1。

## 6. 豁免登记表

`docs/testing/test-exemptions.yaml`（`schema: test-exemption-registry/v1`）：以**仓库根相对路径/glob 为键**，不引入 `EXEMPT-*` ID 族（`docs/architecture/registry-schema.md` kind 表登记为 `excluded`）。

| 字段 | 必填 | 规则 |
|---|---|---|
| `pattern` | 是 | 仓库根相对 glob（`*` 不跨 `/`，`**` 跨目录）；不得绝对路径或含 `..` |
| `reason` | 是 | 为什么暂不能注解（可验证事实） |
| `owner` | 是 | 关闭责任人（前缀 token / 工作项 / executor 名） |
| `closing-condition` | 是 | 可验证的关闭条件；**禁止「历史遗留」式借口**（C9） |
| `expires` | 否 | `YYYY-MM-DD`；过期后条目不再豁免，文件回到 `uncovered` 并 report-only 提示 |

- 空列表合法（当前无豁免）。
- 命中已注解文件 = 冲突（exit 1）；同一文件命中多条 = 结构违规（每文件一个 owner）。
- 命中非测试文件 = report-only（该豁免无意义，可删除）。
- 未命中的条目只报告计数（不阻塞）。
- 豁免是**待办**而非基线：每条都有 owner 与关闭条件（C7/C9）。

## 7. 扫描器：`tools/check-test-metadata.mjs`

```bash
node tools/check-test-metadata.mjs                       # report-only：三态计数 + 结构违规
node tools/check-test-metadata.mjs --strict              # 零缺口证明：uncovered > 0 → exit 1
node tools/check-test-metadata.mjs --paths 'module-finance/**' 'app-erp-all/**'
node tools/check-test-metadata.mjs --json
node tools/check-test-metadata.mjs --self-test
npm run check:test-metadata            # report
npm run check:test-metadata:strict     # strict（不接入共享聚合）
npm run check:test-metadata:self-test  # 自检
```

`--paths <glob...>` 语义：

- 参数为空格分隔的多个 glob（可重复 `--paths`），相对仓库根匹配；只保留匹配的文件参与**全部**判定。
- 计数、豁免展开与冲突、结构违规、`--strict` 缺口都只针对过滤后的集合（批次证明：`--strict --paths '<批>'` 证明该批零缺口）。
- 不过滤时扫描全量。豁免条目本身的 schema 校验始终对整张登记表进行。

退出码：`0` = 通过（report-only 计数如实打印）；`1` = 结构违规，或 `--strict` 下存在 uncovered；`2` = 用法错 / IO 或解析失败。

report 与 self-test 接入共享聚合 `npm run check:traceability`；**strict 不接入**（它存在的意义是在存在缺口时红，不是门禁）。

## 8. 批次回溯方法（WI13 / WI23–WI25）

1. 选定批次路径（如 `--paths 'module-finance/**'`），先跑 `--strict --paths` 记录基线缺口。
2. 逐测试类：分配/复用 TC（`alloc-test-case.mjs`）→ 写 `@TestCase` + `@Feature`（或登记豁免）→ `node tools/gen-test-index.mjs` 更新投影。
3. 批末复跑 `--strict --paths '<批>'` 必须 exit 0；全量 `--strict` 是 WI25 的收口证明。
4. 豁免只用于确实无法注解的文件，且必须带 owner + 可验证关闭条件 + 可选到期日。

## 9. 边界、非目标与延后项

- **不做**存量回溯（WI13 flux / WI23–WI25 Java）、不执行测试、不建 E2E 运行/录屏/报告（WI10–WI13）、不建 ISSUE 登记表（WI14）。
- `issue:`/`@CoversIssue` 的**存在性**校验延后到 WI14 登记表落地（当前只校验语法与前缀）。
- 外部基类（依赖 jar 内的测试基类）不被反射：继承解析只在扫描面内进行；本仓当前无「具体类仅靠外部基类提供测试方法」的情况。
- 覆盖缺口是 report-only：本协议不把「未注解」变成门禁红灯（C4/C5）。

## 10. 决策记录

| 决策 | 选择 | 理由 / 被否备选 |
|---|---|---|
| `className` 约定 | `@TestCase` 用包限定名；`_TC_` legacy 保持简单文件名 | 包限定名唯一且与 JUnit 身份一致；legacy 投影不改，避免无谓迁移 |
| `_TC_` 与 `@TestCase` | `@TestCase` 是新工作的必需协议；`_TC_` only 保持 legacy 合法（计入 uncovered 并报告），不报结构违规；并存必须一致 | Decision 2 的「每测试类必须有 @TestCase」与 test-annotation §3 的「`_TC_` 合法载体」并不矛盾：前者约束新工作，后者是不回溯的历史事实 |
| 测试方法集合 | 含 jqwik `@Property`、`@Nested`、`@RepeatedTest` 等；并解析本仓 `extends` 链 | 只认 `@Test` 会把 3 个 jqwik 属性测试类误判为非测试；继承基类的方法同样证明测试类 |
| `--paths` | 过滤扫描面并作用于计数/豁免/违规/strict 全部判定 | 批次证明需要「只看这批」的口径；只过滤计数会让豁免冲突检查失去意义 |
| `expires` | 过期即不再豁免：文件回 `uncovered` + report-only 提示，strict 视为缺口 | 过期豁免是必须关闭的待办（C9）；静默继续豁免等于永久豁免 |
| 非测试文件豁免 | report-only 提示删除 | 不影响覆盖证明，但登记表应保持诚实 |
| 结构违规 vs 覆盖缺口 | 坏引用/冲突/重复 = exit 1；未注解 = report-only | C4：覆盖缺口 report-only，结构违规才阻塞 |
