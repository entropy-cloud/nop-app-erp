# 特性登记表（机器可读 SSOT）

> Last Reviewed: 2026-12-21
> 本目录存放每模块特性登记表 `<mod>.features.yaml`——特性编号的**唯一真相源**（SSOT）。机器可读；人工编辑必须通过校验器 `node tools/check-feature-registry.mjs`。
> 前缀唯一规范：`docs/context/feature-module-prefixes.md`；roadmap：`docs/roadmaps/feature-traceability-model-governance-roadmap.md`（WI-F1）。
> 信封：本目录登记表采用 `docs/architecture/registry-schema.md` 的统一信封（`schema` / `tombstones` / `aliases` 三个保留顶层键 + payload 键）。

## 1. 特性 ID 格式

```
<MOD>-<FEATURE>-<NNN>     例：SAL-ORDER-001
```

- `MOD`：模块前缀，**必须**在 `docs/context/feature-module-prefixes.md` 前缀表内（20 个：md/inv/pur/sal/fin/ast/prj/mfg/qa/mnt/crm/cs/hr/aps/ct/drp/log/b2b/notify/common）。
- `FEATURE`：大写蛇形段，`[A-Z][A-Z0-9_]*`，允许 1–2 段（如 `ORDER`、`ORDER_POST`）。
- `NNN`：三位数字，零填充（`001`–`999`），模块内连续分配，不复用已废弃编号。

正例：`SAL-ORDER-001`、`FIN-VOUCHER_POST-002`。
反例：`sal-ORDER-001`（小写 MOD）、`SAL-ORDER-01`（两位 NNN）、`XYZ-FOO-001`（前缀未登记）。

### append-only 规则

- 已发布的 ID **永不改语义**：不得改 `MOD`/`FEATURE` 段，不得复用给别的特性。
- 废弃特性置 `status: deprecated` **保留原行**，不删除；`deprecated` 不是墓碑，原行仍可解析、仍被工具读取。
- 只有**从登记面移除**的条目才进登记表 `tombstones` 区（记录 `family/key/state/reason/successor/date/owner`，见 `docs/architecture/registry-schema.md` §3）。`status: deprecated` 与墓碑**不互换**：前者保留条目，后者是移除后的永久记录。

## 2. 登记表 YAML schema

每模块一个文件 `<mod>.features.yaml`，顶层 = 信封三键（`schema` / `tombstones` / `aliases`）+ payload 键（`module` / `features`）：

```yaml
# 机器可读 SSOT，人工编辑须过校验器：node tools/check-feature-registry.mjs
schema: feature-registry/v1   # 信封 schema id，见 docs/architecture/registry-schema.md
module: sal                 # 必须等于文件名中的 <mod>，且在前缀表内
features:
  - id: SAL-ORDER-001       # 格式见上；MOD 必须等于 module
    title: 销售订单管理       # 标题原文（单行）
    status: accepted        # proposed | accepted | deprecated
    owner-doc: docs/design/sales/sales-order.md   # 仓库内真实存在的文件（相对仓库根）
    acceptance: 验收标准单行文本   # 或受限多行块（见下）
tombstones: []              # 墓碑区：从登记面移除的条目（不是 deprecated）
aliases: []                 # 别名区：legacy id → canonical/successor id
```

- 必填字段：`id` / `title` / `status` / `owner-doc` / `acceptance`；顶层不得出现信封与 payload 之外的键。
- `acceptance` 可为单行字符串，或 `|` 受限块（每行缩进 6 空格起）：

```yaml
    acceptance: |
      第一条验收标准
      第二条验收标准
```

## 3. status 枚举

| 值 | 含义 |
|---|---|
| `proposed` | 候选确认中（尚未经人工确认生效） |
| `accepted` | 已确认生效 |
| `deprecated` | 废弃保留（append-only，不改语义） |

## 4. 工具

- `node tools/extract-features.mjs [--module=<mod>] [--out=<path>]`——从 `docs/requirements/**/*.md`、`docs/design/**/*.md`、`docs/context/**/*.md`（路径优先映射 common）标题抽取候选清单到 `docs/requirements/features/_candidates.md`（生成物，禁止手编辑；人工确认结果写入 `<mod>.features.yaml`）。
- `node tools/check-feature-registry.mjs [--adjudication] [--self-test]`——校验全部登记表（ID 格式 / 全局唯一 / owner-doc 存在 / status 枚举 / 前缀在表内 / schema 完整）；`--adjudication` 追加候选↔账本↔登记表三方对账（§5）；`--self-test` 故障注入自检。
- `node tools/ingest-features-kms.mjs [--dry-run] [--help]`——KMS 摄入入口（同一 SSOT，见 §6）。

## 6. KMS 摄入入口（同一 SSOT）

`tools/ingest-features-kms.mjs` 把本目录（`FEATURES_DIR`，与 `check-feature-registry.mjs` 同一路径常量）摄入 nop-app-kms 知识对象库。摄入流程固定三步：

1. **校验先行**：先运行 `node tools/check-feature-registry.mjs`；校验不过即拒绝摄入（退出码 1）。登记表内容解析只发生在既有校验器与 KMS `ingest-lifecycle` 两处实现里，本脚本无副本、无第二解析器。
2. **摄入**：校验通过后 exec KMS `ingest-lifecycle --source feature-registry --path <本目录>`，写入 KMS 持久 store（每条 feature 一个 `type=requirement` 对象，`requirementKey = erp:<ID>`；对象一律落 `draft`——registry `status` 不派生到对象）。
3. **治理 accept**：对 registry `status: accepted` 的行，经 KMS `governance-cli transition --id <koId> --to accepted --reason ...` 逐条设置（脚本化批量，显式 `--db`）；`proposed`/`deprecated` 行保持 `draft`。

KMS 侧定位：`KMS_TOOLS_DIR`（缺省 `../worktrees/nop-app-kms-erp-practice-absorption/tools`，与 `check:proof-kernel-sync`/`check:traceability` 的 `KMS_TOOLS_DIR` 惯例一致）；`KMS_DB`/`KMS_BLOB_ROOT` 可覆盖默认 store 路径。`--dry-run` 只跑校验门并打印将执行的摄入命令。

## 5. 候选与裁决账本（`_adjudication.yaml`）

`_candidates.md` 是从文档标题抽取的**候选**清单（生成物）。每个候选是否成为登记特性，由人工/AI 逐条裁决并记录在 `docs/requirements/features/_adjudication.yaml`（`schema: feature-adjudication/v1`，顶层 `modules: {<mod>: [条目]}`）。**`_adjudication.yaml` 才是拒绝/待定的承载面**：`_candidates.md` 头部那句「拒绝条目在下方逐条标注」只是历史文案，生成物不可手写，拒绝与待定一律记在账本里。

### 5.1 条目 schema

| 字段 | 必填 | 说明 |
|---|---|---|
| `candidate` | 是 | `_candidates.md` 的候选 id（全局唯一）；或 `registry:<feature-id>`（见 §5.3） |
| `title` / `source` | 否 | 候选标题与来源 `文件:行`（从 `_candidates.md` 回填，便于人读） |
| `decision` | 是 | `accepted \| existing \| deprecated \| rejected \| pending`（§5.2） |
| `feature` | accepted/existing/deprecated 必填 | 目标登记行 id（可跨模块） |
| `rationale` | rejected/pending 必填 | 裁决理由；accepted 建议写 |
| `evidence` | accepted 必填（≥1） | 真实锚点（xbiz 方法 / view 页面 / processor / UC 定义 / TC / 实体） |
| `owner` / `reopen` / `blocker` | pending 必填 | 后继负责人/WI、重开触发、当前缺什么证据 |
| `history` | 否 | 改判记录 `{date, decision, feature?, rationale}`；只增，非空时当前裁决必须等于最后一条 |

### 5.2 决策枚举

| 值 | 含义 |
|---|---|
| `accepted` | 本 WI 新增登记行（该 feature 由本 WI 新建） |
| `existing` | 映射到既有 `accepted`/`proposed` 行 |
| `deprecated` | 映射到既有 `deprecated` 行（与 existing 按目标行 status 互斥） |
| `rejected` | 非业务能力 / 重复面 / 无实现证据（必带 rationale，永久保留可复查） |
| `pending` | 证据不足，无法裁决（必带 rationale/owner/reopen/blocker；每域上限 `max(1, ceil(5% × 候选数))`） |

### 5.3 粒度与映射规则

- **粒度 = 业务能力**，不是标题、章节或实体：一个登记特性 = 一个可独立验收的业务能力（有明确业务结果，可被至少一个 UC/xbiz 方法/测试锚定）。章节编号/子标题并入所属能力；同一能力在 README/UC/状态机/页面文档中的多个候选合并。
- **合并编码（多对一）**：多个候选描述同一能力时，它们共享同一个 `feature`，且都记 `accepted`（新行）或都记 `existing`/`deprecated`（既有行）。同一 feature **不得**同时被 `accepted` 与 `existing`/`deprecated` 认领。
- **优先级**：已被任何模块登记的能力 → `existing`/`deprecated`；未登记、属本模块且有真实锚点 → `accepted`；未登记、锚点属本 WI 之外的模块 → 该模块已有行则 `existing`，否则 `pending`（owner = 该模块的 WI）；非能力标题/无锚点 → `rejected` 或 `pending`。
- **零锚点不得 accepted**：`owner-doc` 必须是真实存在且确实拥有该能力的设计文档；`acceptance` 必须是可观察结果而不是标题复述。
- **ID 分配**：`NNN` = 模块现存全部行（含 deprecated）最大编号 + 1，同一模块内按候选 id 升序依次分配；`FEATURE` 段为能力名归一的大写蛇形（1–2 段）。不重编号、不补空洞、不复用 deprecated 编号；新行一律 `status: accepted`，写后经 `node tools/lib/registry.mjs --normalize feature-registry <文件>` 保持 id 有序。
- **无候选的既有行**：对账范围内的既有登记行若没有任何候选描述它，补一条 `candidate: registry:<feature-id>`、`decision: existing`（deprecated 行为 `deprecated`）、`rationale: no candidate describes this row`，保证每行都被账本认领。
- **对账范围**：只对账本 `modules` 中**已出现**的模块执行候选全覆盖与登记行认领；未出现的模块 report-only（尚未裁决）。历史候选条目（`_candidates.md` 再生成后已不存在）保留但不参与当前覆盖检查。
