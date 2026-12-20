# 测试用例编号与标注规范（TC id / 标注即登记）

> Last Reviewed: 2026-12-20
> 用途：规定测试用例 ID 格式 `TC-<MOD>-<NNNN>` 的两种承载方式（单元测试类名约定、E2E flux 文件头标注）、扫描面、"未标注 = 未登记（合法）"口径，以及索引生成器 `tools/gen-test-index.mjs` 的用法与边界。来源 roadmap：`docs/roadmaps/feature-traceability-model-governance-roadmap.md` §1 WI-F3。配套工具：`node tools/gen-test-index.mjs`（生成 / `--check` / `--self-test`）。

## 1. TC ID 格式

- canonical 形式：`TC-<MOD>-<NNNN>`——`MOD` 取 `docs/context/feature-module-prefixes.md` 前缀表（20 项，含语法前缀 `common`；物理目录映射与生成器无关）；`NNNN` 恰 4 位数字，模块内顺序分配。
- **不做特性段编码**：特性归属由 `feat:` 引用承载；把特性段编进 TC id 是双编码，必然漂移（roadmap §0 防双写初衷）。
- **自由描述段**：下划线承载名中允许一个自由描述段（如 `_TC_SAL_ORDER_0001` 中的 `ORDER`），但 canonical id 只由 `<MOD>` + 末段 4 位数字构成（`TC_SAL_ORDER_0001` → `TC-SAL-0001`）；描述段不进索引、不参与唯一性。
- 4 位对齐 roadmap `TC-SAL-0001` 示例；roadmap 单元测试示例中的 3 位 `101` 视为宽松示例，规范统一为 4 位。

## 2. 承载方式 A：单元测试类名（仅新测试）

约定：`<Description>Test_TC_<MOD>[_<FreeDesc>]_<NNNN>`（方法名可复用同约定，可选）。

```java
// 正例：canonical TC-SAL-0001（ORDER 为自由描述段，不进索引）
public class OrderSubmitTest_TC_SAL_ORDER_0001 { ... }
// 正例：无描述段，canonical TC-FIN-0002
public class PeriodCloseTest_TC_FIN_0002 { ... }
```

```java
// 反例（校验违规）：含 _TC_ 标记但数字段非 4 位 → 无法还原 canonical id
public class OrderTest_TC_SAL_ORDER_101 { ... }   // ✗ 3 位
// 反例（校验违规）：MOD 不在前缀表
public class FooTest_TC_XX_0001 { ... }           // ✗ XX 非法
```

**仅新测试采用，零存量改造**：既有 836 个 `src/test` Java 文件不重命名、不加标记。校验器只校验**文件名含 `_TC_` 标记**的文件；无标记 = 合法未登记状态（WI-F4 缺口清单会如实列出，不构成 WI-F3 违规）。

## 3. 承载方式 B：E2E flux 文件头标注

TS 无 frontmatter 机制，用**文件头注释块 YAML 语义**承载：文件第 1 行起、首个 `import` 之前的块注释或行注释，逐行两个键：

- `feat: [<MOD>-<FEATURE>-<NNN>, ...]`——csv 多值、方括号承载；id 语法对齐 `docs/guides/feature-annotation.md`，**各 id 前缀必须 = `tc` 的 MOD**（跨模块用例引用他模块特性的场景不适用于单 TC 归属；引用 id 的登记表存在性校验属 WI-F4）。
- `tc: TC-<MOD>-<NNNN>`——单值；一个文件 = 一个用例编号。

```ts
// 正例（tests/e2e/flux/business-actions/sal-return.action.flux-spec.ts 首行起）
// feat: [SAL-RETURN-005]
// tc: TC-SAL-0001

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
```

标注为纯注释，对测试运行时零语义影响。**非 pilot 模块 spec 不标注**（roadmap §3：M1 仅试点 sal/inv/fin）。

## 4. 扫描面

| 源 | 范围 | 规则 |
| --- | --- | --- |
| A 单元测试 | 全仓 `module-*/**/src/test/java/**/*.java` 文件名 | 仅含 `_TC_` 标记者入索引/校验；无标记 = 未登记（合法） |
| B E2E flux | `tests/e2e/flux/**/*.flux-spec.ts`（295 spec） | 文件头注释块 `feat:`/`tc:`；无头 = 未登记（合法）；带头则两键齐备且逐键校验 |

不入扫描面：根级 helper `.ts`（compat/navigation/pages 等）与各目录 `_helper.ts`（非 `.flux-spec.ts`，glob 天然排除）；`tests/e2e/` 根下 AMIS 遗留 `*.spec.ts`；共享设施冻结副本 `tests/e2e/pages/`。seed 数据中的 `TC-<NNN>` 短格式字符串不在扫描面，不受影响。

## 5. 标注即登记：生成器与索引

不建手工测试登记表（roadmap Decision 禁止双写）。`node tools/gen-test-index.mjs` 从上述双源提取，生成 `docs/testing/test-index.json`：

- 顶层 `{ _generated, unitTests: [{file, className, tc}], fluxSpecs: [{file, tc, feat}] }`；
- **确定性输出**（条目按文件路径排序、无时间戳）——连续两次生成逐字节一致，支撑 `--check` 精确 diff；
- `_generated` 头携带 DO NOT EDIT 声明，**禁止手编辑**。

入口（root `package.json`）：

```bash
npm run gen:test-index            # 生成/覆写 docs/testing/test-index.json
npm run check:test-index          # 重算 + 与磁盘精确 diff；不一致非零退出（手编辑检测）
npm run check:test-index:self-test # 8 类故障注入自检（内嵌 fixture，不落盘）
```

违规输出 `文件:行` 并非零退出（exit 1）。

## 6. 边界声明

- 本规范与生成器只做**格式校验**：TC id 格式、MOD ∈ 前缀表、feat id 语法 + 前缀与 tc 模块一致性、重复键。
- **不做**登记表存在性校验、孤儿 ID 检测、覆盖率统计与缺口清单——均属 WI-F4 `tools/check-feature-coverage.mjs`（三向对账）范围。
- 未标注（无 `_TC_` 标记 / flux 无头）= 合法未登记状态，不是违规。
