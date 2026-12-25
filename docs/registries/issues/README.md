# ISSUE 登记表契约（`docs/registries/issues/`）

> Owner doc：本文件是 `ISSUE-<MOD>-<NNNN>` 族契约的唯一表述。ID 族 grammar、生命周期族表与跨仓全限定规则见 `docs/context/id-namespaces.md` §2/§4；登记表信封见 `docs/architecture/registry-schema.md`；校验器 `tools/check-issues.mjs`（`npm run check:issues`）。
> 交付：WI14（`docs/plans/knowledge-evidence-traceability/2026-12-22-1100-1-wi14-issue-registry.md`）。

## 1. 登记面

- 载体：`docs/registries/issues/<mod>.issues.yaml`，每 MOD 一份；`<mod>` 为 `docs/context/feature-module-prefixes.md` 的前缀 token（小写），含 `common`。kind = `issue-registry/v1`（信封三键 `schema` / `tombstones` / `aliases` + payload `issues`，严格模式校验）。
- id 语法：`^ISSUE-<MOD>-\d{4}$`（grammar 唯一书写处在 `id-namespaces.md` §2，工具经 `parseSpecDoc` 复用，不内嵌第二份正则）。MOD canonical 大写；条目按 id code-unit 升序；编号顺序分配不复用。
- 条目的 id MOD 段必须与载体文件 token 一致；id 全局唯一（跨文件判重）。

## 2. 条目字段（字段集合外禁止额外键）

| 字段 | 必填 | 规则 |
|---|---|---|
| `id` | 是 | §1 语法；MOD ∈ 前缀表且与文件一致 |
| `kind` | 是 | `defect`（活缺陷）· `gap`（能力缺口）· `risk`（风险）· `question`（待澄清） |
| `status` | 是 | `open` → `in-progress` → `resolved` → `closed`；`retired` 为墓碑终态（走信封 `tombstones` 区，不在 active 面） |
| `severity` | 是（`question` 可省略，默认 `low`） | `critical`（资金/过账正确性）· `major`（数据/状态错误）· `minor`（超时/渲染性能）· `low`（瑕疵/澄清类） |
| `owner` | 是 | 前缀表 token（小写），即域负责人口径 |
| `affectedFeatures` | 是 | FEAT id 列表，须已在 `docs/requirements/features/*.features.yaml` 登记；仅 `common` 条目允许空列表（豁免 spec 无 `feat:` 归属） |
| `foundBy` | 是 | 非空文本，必须含来源指针（`e2e-run:<RUN>`、审计、bug note 路径等） |
| `links` | 否 | 指针列表（TC id、run、审计等）；TC 形态的 link 必须指向已登记 TC |
| `regression` | `resolved`/`closed` 必填 | 回归义务：TC id 或 `exempt` + 关闭理由（写在 `resolution`）；TC 必须已登记，且该 TC 的 `issue` 列表必须含本 ISSUE（双向一致，WI15）。**注意**：`regression` ≠ 定向 TC——open 已知失败 ISSUE 的复测载体经 TC.issue 反向投影（`targetedTcs`）呈现，不填本字段；规则唯一表述见 `docs/architecture/issue-linkage.md` |
| `legacyAliases` | 否 | legacy 标识列表，见 §3 |
| `resolution` | `resolved`/`closed` 必填 | 关闭文本 |

## 3. legacy alias 规则

- 承载：写在对应 ISSUE 条目的 `legacyAliases` 列表。合法形态仅两种：
  - bug note 文件名：`docs/bugs/YYYY-MM-DD-*.md`，文件必须存在；
  - KMS GAP：跨仓全限定 `kms:GAP-<kebab>`（external 族，C6 只读边界；本仓不复制 kms 登记表）。
- 一个 legacy 标识只能指向一个 ISSUE（全局唯一）；不得同时是 §4 吸收清单条目（互斥）。
- 审计 finding id（`P<n>-MA<n>-<NNN>`）**不写入** alias：映射规则见 §5。
- KMS GAP 现状（4 个）：`kms:GAP-retrieval`、`kms:GAP-model-package-retrieval`、`kms:GAP-model-package-retrieval-orm`、`kms:GAP-dangling-dict-refs`。均为 nop-app-kms 摄取能力缺口，与本仓 32 条种子缺陷无同一根因证据，**不 alias**；登记表在 kms `docs/reports/model-knowledge-ingestion/gap-registry.json`。若后续某 GAP 被证实对应一条种子缺陷，再以 `kms:GAP-*` 形式写入该 ISSUE 的 `legacyAliases`。

## 4. 已吸收-无需 ISSUE（`docs/registries/issues/legacy-map.yaml`）

- 历史回归 note 绝大多数是已修复记录（笔记即关闭记录），不虚构活缺陷。已修复且无回归义务缺口者记入 `legacy-map.yaml`（`schema: issue-legacy-map/v1`，`absorbed` 列表：`file` + 一句 `reason`）。
- 覆盖判据：`docs/bugs/*.md`（50 份日期命名 note）= ISSUE `legacyAliases` ∪ legacy-map `absorbed`，且两者互斥。覆盖缺口为 report-only（exit 0，如实打印）；互斥/存在性违规为结构违规（exit 1）。

## 5. 审计 finding-id 映射规则

- 存量 343+ 个审计 finding id（散在 `docs/audits/`、`docs/plans/`）不批量映射（历史裁决面）。
- **新审计 finding**：发现活缺陷时开 ISSUE，并在审计文档的 finding 行以「issue: ISSUE-<MOD>-<NNNN>」指针关联；该 ISSUE 的 `foundBy` 引用审计文档路径。被再次引用的存量 finding 按需补 `legacyAliases`（形态定为 finding id 原文）。

## 6. TC 关联与校验挂载点（Decision 5 记录）

- TC 登记表（`docs/testing/test-cases.yaml`）的 `issue` 字段 → ISSUE 存在性校验**挂在本工具** `check-issues.mjs`（不在 `check-test-registry.mjs`，后者保持只校验语法）：存在性真相源是 ISSUE 登记表，由本工具拥有。
- 反向（ISSUE → 回归 TC 的义务规则与补齐）已由 WI15 落地：规则唯一表述见 `docs/architecture/issue-linkage.md`。`status: open` 的种子条目 `regression` 留空合法；转 `resolved`/`closed` 时必填且须双向一致（regression TC 的 `issue` 含本 ISSUE）；open 已知失败 ISSUE 的定向 TC 经 TC.issue 填写并在 `e2e-report` issueLinkage 段呈现（无定向 TC 为 report-only）。

## 7. 分配流程

1. 确认 MOD：缺陷归属域（E2E 缺陷取 spec `feat:` 头的 MOD；豁免 spec 归 `common`）。
2. 取号：该 MOD 文件内当前最大 NNNN 顺延，不复用废弃编号。
3. 写条目：§2 全部必填字段 + kind/severity 判据（severity 见 §2 词表；E2E known-fail 判据：断言失败 = major、timeout = minor、资金/过账正确性 = critical）。
4. `node tools/check-issues.mjs` 过门禁；跨文件排序、信封、引用面由工具把关。

## 8. 退出码

| 码 | 语义 |
|---|---|
| 0 | 通过（legacy 覆盖缺口 report-only 如实打印） |
| 1 | 结构违规：语法/枚举/唯一性/引用悬空/alias 冲突或不存在/互斥/关闭无回归义务/信封违规 |
| 2 | 用法错 / IO 或解析失败 |
