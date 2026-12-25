# 知识导出信封（knowledge-export/v1）

> Last Reviewed: 2026-12-22
> Owner: 本文档是 `knowledge-export/v1` 信封 schema 的**唯一表述**：信封字段、canonical 序列化规则、anchors 语义、typed links 封闭词表、与 KMS `knowledge-report-v1` 四通道的映射与 adapter 声明。
> 来源：`docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M6 WI18（计划 `docs/plans/knowledge-evidence-traceability/2026-12-22-1120-1-wi18-kms-export-envelope.md`）。
> 工具承载：`tools/export-knowledge.mjs`（`node tools/export-knowledge.mjs{,--check,--self-test}`；`npm run export:knowledge{,:self-test}` · `npm run check:knowledge-export` 接入 `check:traceability`）。
> 相关：`docs/architecture/ai-annotation-protocol.md`（ANN 登记面 owner）· `docs/context/id-namespaces.md`（ID 族语法唯一表述）· `docs/architecture/registry-schema.md`（登记表信封与 C6 只读边界）· `../nop-app-kms/docs/design/knowledge-surface-epistemics.md` §4.3/§4.4（canonical 口径与具名 adapter 规则）。

## 1. 范围与裁定

本信封把 ERP 六族登记面（FEAT / TC / ISSUE / RUN / ANN / DOC）投影为自描述知识对象：每个对象携带 schema 版本、source commit、provenance、content hash、anchors 与 typed links，使 KMS 侧无需理解 ERP 登记表格式即可校验对象完整性。

- **导出物落本仓** `docs/generated/knowledge-export/`（六族 JSON + `manifest.json`）。C6 跨仓边界（`docs/architecture/registry-schema.md` §C6）：ERP 不写 KMS 仓；KMS 侧 `analyzed/erp-knowledge/` 的摄取由 WI19 在 KMS 仓落地。KMS 是只读消费方。
- **投影不改真相**：信封对象是登记面的只读投影；登记表仍是各族的唯一真相源。导出物是生成物（手编辑将被 `--check` 的 byte-drift 检查拒绝）。
- **dangling link 是结构违规**（exit 1）：typed link 的目标必须可解析（目标族已登记）；悬空引用不允许进入导出物。

## 2. 信封字段

每个知识对象（各族的列表元素）字段如下；字段序即生成序，序列化到文件时用 2 空格缩进 JSON：

| 字段 | 类型 | 语义 |
| --- | --- | --- |
| `id` | string | 登记面 id，语法归 `docs/context/id-namespaces.md` 各族 Grammar（本工具不内嵌第二份族正则） |
| `family` | string | `FEAT \| TC \| ISSUE \| RUN \| ANN \| DOC` |
| `schemaVersion` | string | 恒 `knowledge-export/v1`；对象、族文件顶层、manifest 三处必须一致 |
| `sourceCommit` | string | 生成时 `git rev-parse HEAD`，40 位小写 hex；同一次生成的全部对象与 manifest 一致 |
| `provenance` | object | 登记行来源：`registry`（登记表相对路径）+ `rowHash`（sha256 of canonicalJson(登记行) 的 hex16） |
| `anchors` | object | 定义面锚点（§3，逐族必填键见工具 `ANCHOR_REQUIRED`） |
| `typedLinks` | list | 跨族引用 `{type, target}`（§4 封闭词表；去重后按 (type, target) 字节序升序） |
| `payload` | object | 登记行语义字段的投影（title/status/features/foundBy/content 等；不复制登记行全文，provenance.rowHash 背书行内容） |
| `contentHash` | string | sha256(canonicalJson(本对象去除 contentHash 后的全部字段))，64 位小写 hex |

`manifest.json` 字段：`schemaVersion` · `sourceCommit` · `generator` · `canonicalRule` · `typedLinkVocabulary` · `families`（族 → 文件/条数）· `files`（族文件 → 字节级 sha256，按文件名升序）· `total`。

## 3. anchors（逐族）

锚点把知识对象钉回登记面定义行与其引用面（与 KMS anchorRegistries 的锚点思想同构：对象必须能指回"它来自哪一行/指向哪个面"）：

| Family | anchors 键 | 来源 |
| --- | --- | --- |
| FEAT | `registry`（`<mod>.features.yaml#<id>`）· `ownerDoc` | features 登记行 + `owner-doc` 字段 |
| TC | `registry`（`test-cases.yaml#<id>`）· `spec` | TC 登记行 + `docs/testing/test-index.json` 投影的 spec 路径（无登记 spec 为 null） |
| ISSUE | `registry`（`<mod>.issues.yaml#<id>`）· `foundBy` | issues 登记行 + `foundBy` 字段 |
| RUN | `registry`（`e2e-runs/registry.yaml` <!-- doc-ref: example reason="RUN id 为运行期分配，非仓库字面路径" -->）· `manifest` | RUN 登记行 + `reportPath` |
| ANN | `registry`（`<mod>.annotations.yaml#<id>`）· `featureId` · `entity` · `stateId` · `sourceFile` · `sourceAnchor` | 注解登记行 + 注解自身 `anchors` / `source`（缺省值为 null，不虚构） |
| DOC | `registry`（`doc-registry.yaml#<id>`）· `path` | doc-registry 登记行 + `path` |

## 4. typed links 封闭词表（8 型）

封闭词表：不在此表的 link type 是结构违规；每型有固定方向（from 族 → to 族），方向错也是违规。目标 id 语法复用 `docs/context/id-namespaces.md` 各族 Grammar。

| type | 方向 | 语义 | 派生源 |
| --- | --- | --- | --- |
| `covers` | FEAT → TC | 该特性被此测试覆盖 | TC `features` |
| `covered-by` | TC → FEAT | 该测试覆盖此特性 | TC `features`（covers 逆） |
| `tracks` | TC → ISSUE | 该测试定向此 issue | TC `issue`（权威承载，issue-linkage §3） |
| `tracked-by` | ISSUE → TC | 此 issue 被该测试定向 | TC `issue` 反投（tracks 逆） |
| `evidenced-by` | TC → RUN | 该测试有此 RUN 的执行证据 | RUN 报告 `tcResults` |
| `evidence-for` | RUN → TC | 此 RUN 为该测试提供证据 | RUN 报告 `tcResults`（evidenced-by 逆） |
| `annotates` | ANN → FEAT | 该注解锚定此特性 | ANN `anchors.featureId`（仅当存在；entity/stateId 锚点留在 anchors，entity/state 非 ID 族不作 link 目标） |
| `documented-in` | DOC → FEAT | 该文档登记覆盖此特性 | doc-registry `features` |

不变量：三对逆 link（covers↔covered-by、tracks↔tracked-by、evidenced-by↔evidence-for）必须成对存在；`--check` 校验对称性。

## 5. canonical 序列化与 hash（KMS epistemics §4.3 同口径）

- **canonicalJson**：对象键按 **UTF-8 字节序升序**排序（逐字节 `Buffer.compare`，不是 JS 字典序/`localeCompare` 近似——例如 `"A"(0x41) < "_b"(0x5f) < "a"(0x61)`）；无任何空白分隔符；字符串按 JSON 转义；数组保持声明顺序（typedLinks 已先按 (type,target) 字节序去重排序）。
- **contentHash** = `sha256(UTF-8(canonicalJson(对象去除 contentHash)))`，64 位小写 hex（sha256-hex64）。
- **provenance.rowHash** = `sha256(UTF-8(canonicalJson(登记行)))` 取前 16 位 hex（sha256-hex16），与 KMS `id = <prefix>-<hex16>` 同口径截断；用于背书登记行内容未被投影过程改写。
- **byte determinism**：不含时间戳等易变字段；同一登记面 + 同一 sourceCommit 下两次生成逐字节一致（`--check` 以 manifest.sourceCommit 重建比对，HEAD 演进不使历史导出物变红）。

## 6. 四通道映射与 adapter 声明

对齐 `nop-app-kms` `knowledge-report-v1` 四通道（facts / checks / signals / judgments）：

| 通道 | 本工具产出 | 说明 |
| --- | --- | --- |
| `facts` | FEAT / TC / ISSUE / RUN / DOC 五族对象 | 已登记的结构事实；五族对象进 facts 派生面 |
| `signals` | ANN 族对象 | AI 产出信号；人审状态（`review.status`）随 payload 原样投影，裁决归 KMS judgments 流程 |
| `checks` | 不产出 | 由 KMS 侧 check-report-v1 承载 |
| `judgments` | 不产出 | 由 KMS 人审流程承载 |

**adapter 声明**（epistemics §4.4 具名 adapter 规则）：

- `knowledge-export/v1` adapter 由本文档拥有（WI18 交付，工具 `tools/export-knowledge.mjs`）。
- KMS 侧 `model-check-ingestion` adapter（把 `knowledge-export/v1` 摄取为四通道对象）归 WI19 在 KMS 仓交付，本仓不代做。

## 7. 校验面与退出码

| 模式 | 行为 |
| --- | --- |
| 缺省 | 生成 `docs/generated/knowledge-export/`（六族 JSON + manifest） |
| `--check` | hash 重算一致 · typed links 封闭词表/方向/可解析（dangling = 违规）· 逆 link 对称 · byte determinism（两次序列化一致 + 落盘字节一致）· schemaVersion 三处一致 · sourceCommit 形状 |
| `--self-test` | 12 类故障注入（dangling link / 目标族错 / 未知 link type / contentHash 篡改 / 对象与 manifest schemaVersion 漂移 / sourceCommit 缺失 / 缺逆 link / 重复 id / anchors 缺必填键 / 落盘字节漂移 / canonical 键序性质）+ 绿色零误报；内嵌 fixture 不落盘 |

退出码：0 = pass · 1 = 结构违规/自检失败 · 2 = 用法错或 IO/解析失败。
