# 特性登记表（机器可读 SSOT）

> Last Reviewed: 2026-12-20
> 本目录存放每模块特性登记表 `<mod>.features.yaml`——特性编号的**唯一真相源**（SSOT）。机器可读；人工编辑必须通过校验器 `node tools/check-feature-registry.mjs`。
> 前缀唯一规范：`docs/context/feature-module-prefixes.md`；roadmap：`docs/roadmaps/feature-traceability-model-governance-roadmap.md`（WI-F1）。
> 信封：本目录登记表采用 `docs/guides/registry-schema.md` 的统一信封（`schema` / `tombstones` / `aliases` 三个保留顶层键 + payload 键）。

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
- 只有**从登记面移除**的条目才进登记表 `tombstones` 区（记录 `family/key/state/reason/successor/date/owner`，见 `docs/guides/registry-schema.md` §3）。`status: deprecated` 与墓碑**不互换**：前者保留条目，后者是移除后的永久记录。

## 2. 登记表 YAML schema

每模块一个文件 `<mod>.features.yaml`，顶层 = 信封三键（`schema` / `tombstones` / `aliases`）+ payload 键（`module` / `features`）：

```yaml
# 机器可读 SSOT，人工编辑须过校验器：node tools/check-feature-registry.mjs
schema: feature-registry/v1   # 信封 schema id，见 docs/guides/registry-schema.md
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

- `node tools/extract-features.mjs [--module=<mod>] [--out=<path>]`——从 `docs/requirements/**/*.md`、`docs/design/**/*.md` 标题抽取候选清单到 `docs/requirements/features/_candidates.md`（生成物，禁止手编辑；人工确认结果写入 `<mod>.features.yaml`）。
- `node tools/check-feature-registry.mjs [--self-test]`——校验全部登记表（ID 格式 / 全局唯一 / owner-doc 存在 / status 枚举 / 前缀在表内 / schema 完整）；`--self-test` 故障注入自检。
