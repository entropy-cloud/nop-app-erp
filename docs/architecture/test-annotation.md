# 测试用例编号与标注规范（TC id / 登记后引用）

> Last Reviewed: 2026-12-21
> 用途：规定测试用例 ID `TC-<MOD>-<NNNN>` 的身份模型（登记表唯一分配、标注只引用）、承载方式（单元测试类名约定 / `@TestCase` 注解、E2E flux 文件头标注）、扫描面、"未标注 = 未登记（合法）"口径、编号分配规则，以及登记表校验器 `tools/check-test-registry.mjs`、分配器 `tools/alloc-test-case.mjs` 与索引生成器 `tools/gen-test-index.mjs` 的用法与边界。注解协议（`@Feature`/`@CoversIssue`、源码提取规则、三态、豁免）见 `docs/architecture/test-metadata.md`。
> 来源：`docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M3 WI6；计划 `docs/plans/knowledge-evidence-traceability/2026-12-21-2135-1-wi6-test-case-registry.md`。
> **取代**：本文件旧版（WI-F3）的"标注即登记 / 不建手工测试登记表"裁定。该裁定由 WI6 明确取代；取代的是"标注与登记双写"，不是身份不变量本身。ID 族、生命周期、墓碑与别名的唯一规范面仍是 `docs/context/id-namespaces.md`，登记表信封见 `docs/architecture/registry-schema.md`。

## 1. TC ID 格式

- canonical 形式：`TC-<MOD>-<NNNN>`——`MOD` 取 `docs/context/feature-module-prefixes.md` 前缀表（20 项，含语法前缀 `common`；物理目录映射与生成器无关）；`NNNN` 恰 4 位数字，模块内顺序分配。
- **不做特性段编码**：特性归属由登记表 `features` 字段与 spec 头 `feat:` 引用承载；把特性段编进 TC id 是双编码，必然漂移（roadmap §0 防双写初衷）。
- **自由描述段**：下划线承载的名中允许一个自由描述段（如 `_TC_SAL_ORDER_0001` 中的 `ORDER`），但 canonical id 只由 `<MOD>` + 末段 4 位数字构成（`TC_SAL_ORDER_0001` → `TC-SAL-0001`）；描述段不进索引、不参与唯一性。
- 4 位对齐 roadmap `TC-SAL-0001` 示例；roadmap 单元测试示例中的 3 位 `101` 视为宽松示例，规范统一为 4 位。
- 宽度固定为 4 位：legacy 宽度只作别名解析，**不重新补零**（`docs/context/id-namespaces.md` §4.5）。

## 2. 身份模型：登记表唯一分配，标注只引用

`docs/testing/test-cases.yaml`（信封 `test-case-registry/v1`）是 TC 身份的**唯一分配面与权威登记表**。spec 文件头 `tc:` / `feat:` / `issue:`、Java `@TestCase` / `@Feature` / `@CoversIssue` 注解与 Java `_TC_` 类名只是**引用**：它们不得自造 id，必须解析到登记表条目。

条目字段（字段集合之外禁止额外键；信封保留键除外）：

| 字段 | 必填 | 语义/权威 |
|---|---|---|
| `id` | 是 | `TC-<MOD>-<NNNN>`，模块内只增不改 |
| `features` | 是 | 关联 FEAT id 列表（≥1）；有 spec 实现该条目时必须等于该 spec 的 `feat` 集合（顺序不敏感） |
| `type` | 是 | `e2e \| unit \| integration` |
| `automation` | 是 | `automated \| manual`（`manual` 必须有 `rationale`） |
| `owner` | 是 | MOD token（= TC 的 MOD 段；前缀表 20 token） |
| `issue` | 是（可为空列表） | ISSUE id 列表；**TC.issue 是关联的权威写入面**（反向投影源）；何时必须关联/定向 TC 语义见 `docs/architecture/issue-linkage.md` |
| `status` | 是 | `active \| deprecated \| retired` |
| `rationale` | `manual` 时必填 | 为什么不能自动化 |

关键口径：

- **未标注仍是合法未登记状态（C5）**：无 `_TC_` 标记的 Java 测试、无头的 flux spec 不入索引、不报结构违规；覆盖报告会如实列出它们。未登记不是违规。
- **违规的是坏引用**：spec 标注了不存在或已 `retired` 的 TC（`retired` → exit 1；`deprecated` → report-only），或登记表字段自相矛盾。
- **`features` 与 spec `feat` 不是双写漂移**：登记表是身份与关联的写入面；spec 头的 `feat:` 是实现侧锚点，由校验器强制与登记表集合相等（双向一致）。这与 `test-index.json` 是生成投影同理：一处写入、一处投影、一处对账。
- **别名**：id 级别名只承载于登记表信封 `aliases` 区（`from → to`，单向、无环、源不得 active、目标可解析）。条目内不设别名字段。`docs/context/id-ledger.json` 的别名是历史记录：账本别名 ⊆ 登记表别名。
- **retired 可解析**：`active` / `deprecated` / `retired` 条目一律可解析（账本、历史引用、文档）；只有 **spec 标注**要求条目为 `active`。retired 条目保留在 `testCases` 内，不物理删除，也不进信封 `tombstones`（墓碑区只用于撤销错误登记）。

## 3. 承载方式 A：单元测试（类名约定 legacy + `@TestCase` 注解）

**新工作**（WI7 起）用注解承载：`@TestCase("TC-<MOD>-<NNNN>")` + `@Feature(...)`（可重复，至少一个）[+ 可选 `@CoversIssue(...)`]，定义在 `module-common-test` 的 `app.erp.common.test.annotation`。协议、源码提取规则与扫描器见 `docs/architecture/test-metadata.md`。

**legacy** 类名约定：`<Description>Test_TC_<MOD>[_<FreeDesc>]_<NNNN>`（方法名可复用同约定，可选）。

```java
// 正例（新协议）：canonical TC-SAL-0001
@TestCase("TC-SAL-0001")
@Feature("SAL-ORDER-002")
public class OrderSubmitTest { ... }
// 正例（legacy 类名，仍合法）：canonical TC-FIN-0002
public class PeriodCloseTest_TC_FIN_0002 { ... }
```

```java
// 反例（校验违规）：含 _TC_ 标记但数字段非 4 位 → 无法还原 canonical id
public class OrderTest_TC_SAL_ORDER_101 { ... }   // ✗ 3 位
// 反例（校验违规）：MOD 不在前缀表
public class FooTest_TC_XX_0001 { ... }           // ✗ XX 非法
```

**`_TC_` 政策（WI7 裁定）**：`@TestCase` 是新工作的必需协议；只有 `_TC_` 类名的测试类保持 **legacy 合法**（不报结构违规），但被扫描器计入 `uncovered` 并标注 legacy，由 Java 回溯批次（WI23–WI25）补齐；两者并存时必须一致。无任何标记 = 合法未登记状态，缺口清单如实列出，不构成违规。

> **立场反转（WI7）**：本文件旧版 §3 写「仅新测试采用，零存量改造」。该立场已被 WI7 的 roadmap 拆分推翻：存量回溯现在**在范围内**，flux 归 WI13、Java 归 WI23–WI25；反转理由是「未注解测试」不能作为长期基线（C7/C9），且注解协议落地后回溯是可机械执行的批次工作。`_TC_` 仍作为 legacy 载体被接受，不再扩展。

## 4. 承载方式 B：E2E flux 文件头标注

TS 无 frontmatter 机制，用**文件头注释块 YAML 语义**承载：文件第 1 行起、首个 `import` 之前的块注释或行注释，逐行两个必填键 + 一个可选键：

- `feat: [<MOD>-<FEATURE>-<NNN>, ...]`——csv 多值、方括号承载；id 语法对齐 `docs/architecture/feature-annotation.md`，**各 id 前缀必须 = `tc` 的 MOD**（跨模块用例引用他模块特性的场景不适用于单 TC 归属；引用 id 的登记表存在性由 `check-test-registry.mjs` 校验）。
- `tc: TC-<MOD>-<NNNN>`——单值；一个文件 = 一个用例编号。
- `issue: [ISSUE-<MOD>-<NNNN>, ...]`（可选，WI7）——csv 多值；MOD 必须在前缀表内，但**不要求等于 `tc` 的 MOD**（issue 天然跨模块）。spec 头 issue 集合必须 ⊆ 该 TC 登记条目的 `issue` 集合（子集语义，登记表权威）；规则唯一表述见 `docs/architecture/issue-linkage.md`。

```ts
// 正例（某 flux spec 首行起）
// feat: [SAL-RETURN-005]
// tc: TC-SAL-0001
// issue: [ISSUE-SAL-0001]

import { test, expect } from './_helper';
```

反例：

```ts
// ✗ 有 feat 无 tc（带头即须两键齐备）
// feat: [SAL-RETURN-005]
import ...

// ✗ feat 前缀 ≠ tc 模块
// feat: [INV-MOVE-001]
// tc: TC-SAL-0001

// ✗ feat id 格式坏（小写 / 段数错 / NNN 非 3 位）
// feat: [sal-order-002]
// tc: TC-SAL-0001

// ✗ 重复键
// tc: TC-SAL-0001
// tc: TC-SAL-0002

// ✗ issue 语法坏（MOD 不在前缀表 / NNNN 非 4 位）
// issue: [ISSUE-XX-0001]
// tc: TC-SAL-0001
// feat: [SAL-RETURN-005]
```

标注为纯注释，对测试运行时零语义影响。未标注 spec 是合法未登记状态，由覆盖报告与 `tools/check-test-metadata.mjs` 列出，并由 WI13 存量回溯逐个补 `feat:`/`tc:`（或登记豁免）。

## 5. 扫描面

| 源 | 范围 | 规则 |
| --- | --- | --- |
| A 单元测试 | 全仓 `module-*/**/src/test/java/**/*.java` + `app-erp-all/src/test/java/**/*.java` | `@TestCase`+`@Feature` 注解（WI7）或含 `_TC_` 类名标记者入索引/校验；无载体 = 未登记（合法） |
| B E2E flux | `tests/e2e/flux/**/*.flux-spec.ts` | 文件头注释块 `feat:`/`tc:`/可选 `issue:`；无头 = 未登记（合法）；带头则 tc/feat 齐备且逐键校验 |
| C 登记表 | `docs/testing/test-cases.yaml` | 唯一分配面；条目字段、唯一性、别名与生命周期见 §2 |

不入扫描面：根级 helper `.ts`（compat/navigation/pages 等）与各目录 `_helper.ts`（非 `.flux-spec.ts`，glob 天然排除）；`tests/e2e/` 根下 AMIS 遗留 `*.spec.ts`；共享设施冻结副本 `tests/e2e/pages/`。

## 6. 登记表、投影与索引

- **登记表**：`docs/testing/test-cases.yaml`（手可读 YAML，条目按 id 排序，信封三键 `schema` / `tombstones` / `aliases` 显式写全）。
- **投影**：`node tools/gen-test-index.mjs` 仍从 §5 的双源标注提取，生成 `docs/testing/test-index.json`（顶层 `{ _generated, unitTests: [{file, className, tc, feat}], fluxSpecs: [{file, tc, feat, issue}] }`；`className` 为 package 限定名，`issue` 恒为数组）。它是**生成投影**，不是身份来源；确定性输出（按文件路径排序、无时间戳），连续两次生成逐字节一致，支撑 `--check` 精确 diff。`_generated` 头携带 DO NOT EDIT 声明，**禁止手编辑**。
- **对账**：`check-test-registry.mjs` 交叉校验登记表 ↔ 投影（见 §7）；`check-test-metadata.mjs` 校验注解协议与三态（见 `docs/architecture/test-metadata.md`）。

## 7. 校验器：`tools/check-test-registry.mjs`

```bash
node tools/check-test-registry.mjs              # 校验（exit 0/1/2）
node tools/check-test-registry.mjs --json       # 机器可读摘要
node tools/check-test-registry.mjs --self-test  # 故障注入自检（内嵌 fixture，不落盘）
npm run check:test-registry
npm run check:test-registry:self-test
```

校验内容：

- 信封与条目 schema（§2 字段表；`tools/lib/registry.mjs` 的 `test-case-registry` kind，严格模式）；
- id 语法（族 grammar 来自 `docs/context/id-namespaces.md` §2，本工具不内嵌第二份正则）与 MOD ∈ 前缀表；
- id 与别名唯一性；`owner` = TC 的 MOD；`features` 可解析且每个 feature 的 MOD = `owner`；`issue` 语法；
- `status` 枚举与解析规则（§2）；
- 与 `test-index.json` 的交叉一致性：spec 引用的 TC 必须已登记且为 `active`（`retired` 红、`deprecated` report-only）；有 spec 的条目 `features` 集合 = spec `feat` 集合；无 spec 的 `active` 条目计入 report-only 覆盖缺口（已登记未实现）；无 spec 的 `deprecated`/`retired` 条目只计入生命周期计数；
- 账本别名 ⊆ 登记表别名（登记表是唯一分配面，账本只能落后）。
- 用例文档（`docs/testing/cases/*.test-cases.md`，目录不存在或 0 文档合法）：条目 TC 必须已登记且 `active`、全局唯一；元数据表恰好 8 行且字段名/顺序固定；复测频率/评审状态为受控词表（`approved` 必须带 reviewer/date）；自动化指针与登记表 `automation` 一致（`manual` ↔ `manual`，`automated` ↔ test-index 中该 TC 的真实 flux spec 路径）；录屏指针在 WI11 前只能是 `pending:WI11`；WI14 前关联 issue 必须为空。语法权威：`docs/design/test-case-authoring-guide.md`。

退出码：0 = 通过（report-only 计数如实打印）；1 = 结构性违规；2 = 用法错或操作性失败。

> UC↔TC 关系的登记面是 `docs/testing/use-case-crosswalk.yaml`（WI9，信封 `use-case-crosswalk/v1`）：`TC`→`UC` 不反向写进本登记表（本表 schema 无 UC 字段）；crosswalk 侧出现的 TC 必须已在本表登记且 `active`，由 `node tools/check-use-case-refs.mjs` 单向核对（Decision 4，见 WI9 计划）。

## 8. 分配器：`tools/alloc-test-case.mjs`

新编号的**唯一写入口**：

```bash
node tools/alloc-test-case.mjs --mod sal --features SAL-ORDER-002,SAL-RETURN-005
node tools/alloc-test-case.mjs --mod sal --features SAL-ORDER-002 --type e2e --automation automated --issue ISSUE-SAL-0001 --dry-run
node tools/alloc-test-case.mjs --self-test
npm run alloc-test-case:self-test
```

- 参数：`--mod <mod> --features <csv> [--type e2e|unit|integration] [--automation automated|manual] [--issue <csv>] [--rationale <text>] [--dry-run]`。
- 分配规则（只增不改）：`NNNN` = 该模块登记表中全部条目（含 `deprecated`/`retired`）与信封 `aliases` 中该模块 canonical/别名 id 的最大 4 位编号 + 1；4 位零填充；跨 9999 拒绝。不重用、不补空洞、不因删除条目回退。
- 写入前校验 MOD/feature 存在性、字段枚举、feature 与 TC 同模块；写回按 id 排序并原子写。
- 成功后提示运行 `node tools/check-id-lifecycle.mjs --update` 入账（分配器不自写账本）。
- `--dry-run` 只打印将分配的 id，不写盘。
- 45 条存量迁移是登记表建立时的一次性动作，不经分配器（已由计划证明等价）。

## 9. 生命周期与退役

- 生命周期：`annotated → registered → retired`（`retired` 为墓碑终态）。`deprecated` 不是墓碑：条目保留、仍可解析、仍可被引用。
- **退役 TC**：把登记表条目 `status` 改为 `retired`（并移除/停用其 spec 标注）。**不写账本墓碑、不跑 `--retire`**：id 仍是已分配身份，经登记表装载可解析；对仍在登记表内的 TC 使用 `--retire` 会造成"墓碑与 active 重叠"（工具会拒绝）。
- 终态不复活：`retired` 后重新启用 = 新 id。

## 10. 边界声明

- 本规范、生成器与登记表工具只做**格式校验与登记一致性**：TC id 格式、MOD ∈ 前缀表、feat id 语法 + 前缀与 tc 模块一致性、issue 语法、重复键、登记表字段与交叉一致性。
- **不做**覆盖率统计与缺口清单——属 `tools/check-feature-coverage.mjs`（三向对账）与 `tools/check-test-metadata.mjs`（注解三态）范围。
- **不做**存量测试回溯、E2E 运行/录屏/报告、ISSUE 登记表与 issue 关联：存量回溯归 WI13（flux）/WI23–WI25（Java），运行为 WI10–WI13，issue 为 WI14/WI15。WI7 已交付注解协议与扫描器（`docs/architecture/test-metadata.md`）。
- 未标注（无注解、无 `_TC_` 标记、flux 无头）= 合法未登记状态，不是违规；已标注但引用不存在/已退役的 TC 才是违规。
