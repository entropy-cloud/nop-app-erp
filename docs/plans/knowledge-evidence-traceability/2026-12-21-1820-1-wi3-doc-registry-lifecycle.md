---
status: active
mission: knowledge-evidence-traceability
work-item: M1-WI3
verify: [doc-registry, doc-registry-self-test, id-check, traceability, plan-status]
---

# 2026-12-21-1820-1 WI3 文档登记表与文档生命周期

> Source: `docs/roadmaps/knowledge-evidence-traceability-roadmap.md` §M1 WI3（为规范性文档建立可变路径、不变编号的身份，登记 status/owner/关联特性；文档正文不塞机器块）
> Related: `docs/age-guides/doc-organization.md`（owner）· `docs/context/id-namespaces.md`（ID 族权威，WI1）· `docs/architecture/registry-schema.md`（登记表信封，WI2）· `docs/references/document-naming-and-timeliness.md` · `docs/context/source-of-truth-and-precedence.md`

## Current Baseline

以 2026-12-21 实仓扫描为准：

- **文档身份依赖路径**：`docs/age-guides/doc-organization.md` 只按目录区分 normative/timeliness 并规定稳定名/日期名，没有任何文档编号、登记表或生命周期；移动文件 = 身份消失，旧链接只能靠 `tools/check-doc-references.mjs` 事后发现。
- **规范性文档面（实测计数，命令可复跑）**：`docs/architecture` 55 · `docs/design` 215 · `docs/context` 8 · `docs/age-guides` 22 · `docs/skills` 50 · `docs/requirements`（非日期名）7 · `docs/references` 5 · `docs/process` 2 · `docs/errors` 1，加 `AGENTS.md` / `docs/index.md` / `docs/roadmaps/README.md` = **368 份**。timeliness 面（plans 991、audits 314、analysis 178、logs、bugs 50、testing 9、discussions 10、lessons 29 等）不在本登记表范围。
- **ID 族表无 DOC 族**：`docs/context/id-namespaces.md` §2 恰好十族（FEAT/TC/ISSUE/RUN/ANN/UC/US/WI/MC/GAP），`tools/check-id-lifecycle.mjs:39` 的 `EXPECTED_FAMILIES` 与之硬配对；`docs/context/id-ledger.json` 无 DOC 区。WI18 的导出目标却包含 DOC。
- **既有文档检查器（四个，当前非全绿）**：`tools/check-doc-timeliness.mjs`（语法/日期模式）、`tools/check-doc-references.mjs`（链接与路径存在性）、`tools/check-active-doc-code-anchors.mjs`（代码锚点）、`tools/check-docs-garbled.mjs`（编码诊断）。实测现状：timeliness / references / anchors 均有存量 findings（exit 1），garbled exit 0；本计划只要求不新增违规，清零或逐条豁免归 WI17。它们都不拥有身份、生命周期或所有权。
- **登记表信封已就绪（WI2，commit `fdb616156`）**：`tools/lib/registry.mjs` 提供 parse/validate/sort/serialize、墓碑与别名不变量、保注释 `--normalize`、`--self-test`；features/annotations 已采纳 `schema`/`tombstones`/`aliases` 三键。
- **无 doc-registry**：`docs/context/doc-registry.yaml` 与 `tools/check-doc-registry.mjs` 均不存在（`ls` 实测）。

## Goals

- 在 `id-namespaces.md` 登记 **DOC** 族（第 11 族）：语法 `DOC-<NNNN>`、无模块段的全局 scope、分配者、登记表 `docs/context/doc-registry.yaml`、消费方、生命周期与墓碑规则；同步 `check-id-lifecycle.mjs` 的族集合与 `id-ledger.json` 的 DOC 区。
- 建立 `docs/context/doc-registry.yaml`（信封 `doc-registry/v1`）：368 份规范性文档全部登记，每条含 `id`/`path`/`status`/`owner`/`features`，支持 `moved-from`（路径可变、编号不变）、`successor`（被取代）、`note`。
- 建立 `tools/check-doc-registry.mjs`：结构校验（id/路径/状态/owner/特性引用/重复/墓碑/别名/排序）+ 覆盖校验（规范性根下每份 md 必登记，登记路径不得越界）+ 生命周期命令（`--register`/`--move`）+ `--self-test` 故障注入。
- `docs/age-guides/doc-organization.md` 增加 doc registry 契约章节（规范性文档必须有编号；正文不塞机器块；路径移动必须走 `--move` 留 `moved-from`）。
- 接入 `package.json`（`check:doc-registry`、`check:doc-registry:self-test`）与既有聚合 `check:traceability`。

### Decision 1 — DOC 编号扁平全局，不编码目录或领域

`DOC-<NNNN>`（4 位，全局顺序分配，不要求连续，不复用）。理由：文档目录（design/architecture/context…）与模块都是可变的元数据，编进 id 必然漂移（同 TC 不做特性段编码的先例）；登记表 id→path 已承担全部映射。备选 `DOC-<AREA>-<NNN>` 被否：会引入第二套 area token 表（与 MOD 前缀表漂移）。

### Decision 2 — 登记表覆盖全部规范性文档，timeliness 不入表

覆盖判据 = `doc-organization.md` 的两分类：normative 根（architecture/design/context/guides/skills/requirements 非日期名/references/process/errors）+ `AGENTS.md` + `docs/index.md` + `docs/roadmaps/README.md`；timeliness 文档（plans/audits/logs/bugs/analysis/lessons/testing/discussions/retrospectives/input/examples 与日期名文件）不入表，因为它们是带日期的一次性记录，已有自己的命名身份。备选"全部 md 都登记"被否：会把 990+ 计划与日志塞进身份表，且与计划的 frontmatter 身份双写。

### Decision 3 — `features` 是文档侧的反向/关联索引，由一致性不变式守护

`features:` 记录该文档关联的 FEAT id。种子 = 特性登记表 `owner-doc` 的反向映射；校验器强制 `features ⊇ reverse(owner-doc)`（允许额外关联，不允许遗漏）。理由：反向索引对 trace-query/KMS 导出有独立价值，且反向不变量让"两次写入"变成机器一致而不是漂移源；纯空的 `features: []` 会交付一个空洞字段。备选"只做纯派生投影、不入登记表"被否：WI3 明确要求登记关联特性，且 KMS 导出需要稳定地址；备选"精确等于"被否：会禁止合法的多特性关联。

### Decision 4 — 路径可变、编号不变：`moved-from` 是唯一路径历史

条目 `path` 指向当前位置；任何移动必须经 `--move <id> <new-path>`：先验证 new-path 存在且 old-path 已不存在，再把 old-path 追加进 `moved-from`（append-only）并更新 `path`。校验器拒绝：当前 path 不存在、moved-from 路径仍存在（歧义）、同一路径出现在多处、moved-from 非最旧→最新序。归档移动 = `--move DOC-xxxx docs/archive/<原相对路径>` + `status: archived`。备选"允许 redirect stub 文件"被否：会在 normative 面制造非文档文件，污染覆盖扫描。

### Decision 5 — status 生命周期：active → deprecated → superseded → archived

`active | deprecated | superseded | archived`；`deprecated` 仍可解析、仍可引用（同 §4.1 语义）；`superseded` 必须带 `successor: DOC-xxxx`（不得自指，链尾必须可解析）；`archived` 是终态（path 在 `docs/archive/` 下）。条目永不删除：真正退场只转状态；只有登记错误需要撤销时才移入 `tombstones`（信封记录 `family/key/state/reason/date/owner`）。

上面的链只是阅读顺序：状态图实际是 DAG（`active → {deprecated, superseded, archived}`、`deprecated → {superseded, archived}`、`superseded → {archived}`、`archived` 终态），Phase 3 的转移表是权威。非法转移只能由写命令（`--set-status` / `--move`）拒绝——静态登记表快照没有历史，无法事后推断一个条目是如何到达当前状态的。

## Non-Goals

- 不做文档内容规范化、合并、废弃裁决与生成式 doc-index（WI17），不补 owner 指针或改文档正文。
- 不改任何文档正文以加机器块（本 WI 的核心禁令）；不改 timeliness 文档的命名或去留。
- 不重编号或重建既有任何 id；不动 features/annotations 登记表内容（只读）。
- 不改 kms 仓（MC/GAP 外部登记表），不接 E2E 证据（WI10+），不建 trace-query（WI16）。
- 不把 `docs/generated/` 生成物登记进文档表（生成物不是规范性文档）。

## Task Route

- Type: `implementation-only change`（文档登记表 + 校验工具 + 一项 ID 族登记；不改运行时行为、契约、模型）
- Owner Docs: `docs/age-guides/doc-organization.md` · `docs/context/id-namespaces.md` · `docs/architecture/registry-schema.md` · `docs/references/document-naming-and-timeliness.md`
- Skill Selection Basis: 本会话 skill 目录（computer-use / dsh-doc / dsh-upgrade-plugin / git / grillme / office / official-plugins / personalized-pages）无文档登记或工具库方法；`grillme` 的输入是已细化的 WI3 行。实现阶段 `Skill: none`；交付提交阶段 `Skill: git`。

## Infrastructure And Config Prereqs

- 仅 Node.js + `tools/vendor/js-yaml.mjs`；零新依赖、无服务/端口/数据库。
- 回滚：`git checkout -- docs/context/id-namespaces.md tools/check-id-lifecycle.mjs docs/context/id-ledger.json docs/age-guides/doc-organization.md docs/architecture/registry-schema.md tools/lib/registry.mjs package.json` 并删除 `docs/context/doc-registry.yaml`、`tools/check-doc-registry.mjs`（登记表与校验器同交付原子）。

## Phase 1 — DOC 族登记（id-namespaces + 校验器族集合 + 账本）

Targets: `docs/context/id-namespaces.md`, `tools/check-id-lifecycle.mjs`, `docs/context/id-ledger.json`
Skill: none

- [x] Add: `id-namespaces.md` §2 族表增加 DOC 行（Family DOC；Grammar `^DOC-\d{4}$`；Scope 无模块段（全局）；Allocator 文档登记表维护者/`check-doc-registry --register`；Registry `docs/context/doc-registry.yaml`；Lifecycle `active → deprecated → superseded → archived`（见 Phase 3 转移表）；Tombstone 登记表 `tombstones` 区优先、账本为历史；Enforcement `declared`（Phase 3 登记表落地后改 `enforced`）；Consumers `check-doc-registry.mjs`、WI17 doc-index、WI18 KMS 导出、WI16 trace-query）。同步：§1 身份不变量/Timeliness 处分（:12 附近）、§2 表后说明（:33 附近）、§5.1 账本键表加 DOC 行、§5.3 退出码表（:165 附近）、§6 增 DOC 证据条目、§7（:203 附近）的"十族"措辞改为"各族（当前 11）"；§3 legacy 表记 DOC 无 legacy。
- [x] Fix: `tools/check-id-lifecycle.mjs`：`EXPECTED_FAMILIES` 增加 `DOC`（:39）；新增 DOC 输入加载器（经 `tools/lib/registry.mjs` 读 `doc-registry.yaml` 的 documents 与 tombstones；登记表不存在时按空集处理，族为 `declared` 不报错）；`REF_SCAN` 增加 DOC 引用语法；自检 fixture 增加 DOC 绿色样例与坏语法样例。
- [x] Proof: 本计划裁定 DOC 族在 Phase 1 保持 `declared`（登记表 Phase 2 才落地），Phase 3 登记表落地并 `--update` 后改 `enforced`；Phase 1 结束时族表、工具集合与账本键表一致。
- [x] Proof: `npm run check:id-lifecycle` 与 `npm run check:id-lifecycle:self-test` exit 0（DOC 为 declared、登记表缺失时不产生红线）。

Exit Criteria:

- [x] DOC 族在族表/账本键表/工具集合三处一致；`check-id-lifecycle` 与其自检 exit 0。
- [x] 族表/账本键表/工具集合三处含 DOC；登记表缺失时 `check-id-lifecycle` 仍 exit 0（declared），`families.DOC` 此时可缺失或为空（Phase 3 `--update` 后必须为 368）。
- [x] 无任何文档正文被改动。

## Phase 2 — 文档登记表契约与 368 份登记

Targets: `docs/age-guides/doc-organization.md`, `docs/architecture/registry-schema.md`, `tools/lib/registry.mjs`, `docs/context/doc-registry.yaml`
Skill: none

- [x] Add: `doc-organization.md` 新章节"文档登记表（doc registry）"：规范性文档必须有 `DOC-<NNNN>` 编号；登记表是身份 SSOT，正文不塞机器块；`moved-from` 是唯一路径历史、移动必须 `--move`；status 生命周期与墓碑规则；owner ∈ 20 MOD token（`common` 为跨模块）；features 反向不变式；与 timeliness 文档的边界。
- [x] Add: `doc-organization.md` 内的 **design 目录 → owner MOD 映射表**（21 行，机器可读 markdown 表格，由校验器解析）：aps→aps、assets→ast、b2b→b2b、contract→ct、crm→crm、customer-service→cs、drp→drp、finance→fin、human-resource→hr、inventory→inv、l10n→common、logistics→log、maintenance→mnt、manufacturing→mfg、master-data→md、notify→notify、portal→common、projects→prj、purchase→pur、quality→qa、sales→sal；非 `docs/design/<dir>/` 路径一律 `common`。该校验器强制"路径 → owner"与表一致，owner 不在 20 token 或映射不符均 exit 1。
- [x] Fix: `docs/architecture/registry-schema.md` 的 kind 表与 `tools/lib/registry.mjs` 的 `KINDS` 中 doc-registry 元数据从"未来登记表"改为"本 roadmap 内落地"（family 字段填 DOC，status 说明与 WI3 一致）。
- [x] Add: 生成 `docs/context/doc-registry.yaml`（信封三键 + `documents`）：368 份规范性文档，按 path 排序分配 `DOC-0001`…`DOC-0368`；`owner` 按路径机械推导（`docs/design/<domain>/` → 该域 MOD，其余 → `common`）；`features` 从特性登记表 `owner-doc` 反向映射填充；`status: active`；`moved-from` 省略。
- [x] Add: 登记表条目字段与顺序：`id`, `path`, `status`, `owner`, `features`，可选 `moved-from`, `successor`, `note`；顶层键序按 `registry-schema.md`。
- [x] Proof: 用以下独立枚举命令（不读登记表）生成 normative 集合，再与登记表 path 集合做集合比较（无遗漏、无越界）：

  ```bash
  node -e '
  const fs=require("fs"),path=require("path");
  const roots=["docs/architecture","docs/design","docs/context","docs/age-guides","docs/skills","docs/requirements","docs/references","docs/process","docs/errors"];
  const out=[];
  const walk=(d)=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.posix.join(d,e.name);if(e.isDirectory())walk(p);else if(e.name.endsWith(".md")&&!/^\d{4}-\d{2}-\d{2}/.test(e.name))out.push(p)}};
  for(const r of roots) if(fs.existsSync(r)) walk(r);
  out.push("AGENTS.md","docs/index.md","docs/roadmaps/README.md");
  console.log(out.sort().join("\n"));
  ' > /tmp/normative-docs.txt
  node -e '
  const fs=require("fs"),{load}=require("./tools/vendor/js-yaml.mjs");
  const reg=load(fs.readFileSync("docs/context/doc-registry.yaml","utf8"));
  const mine=reg.documents.map(d=>d.path).sort();
  const want=fs.readFileSync("/tmp/normative-docs.txt","utf8").trim().split("\n").sort();
  const miss=want.filter(p=>!mine.includes(p)), extra=mine.filter(p=>!want.includes(p));
  if(miss.length||extra.length){console.error({miss,extra});process.exit(1)}
  console.log(`coverage OK: ${mine.length} docs`);
  '
  ```

Exit Criteria:

- [x] 登记表恰好覆盖 368 份规范性 md（逐目录计数与基线一致），无重复 path/id。
- [x] 每条 owner ∈ 前缀表 20 token；每条 features 引用均能在特性登记表解析。
- [x] `doc-organization.md` 契约章节完成；timeliness 文档零登记。
- [x] 未改任何文档正文。

## Phase 3 — 校验器、生命周期命令、自检与门禁接入

Targets: `tools/check-doc-registry.mjs`, `package.json`, `docs/context/id-namespaces.md`
Skill: none

- [x] Add: `tools/check-doc-registry.mjs`（消费 `tools/lib/registry.mjs`，kind `doc-registry`）：
  - 信封与条目 schema：三键、id 语法、字段集合、必填字段；
  - 结构：id 唯一、path 唯一且存在、path 为 `.md`、owner ∈ 前缀表、status 枚举；
  - 生命周期：按转移表（active→{deprecated,superseded,archived}，deprecated→{superseded,archived}，superseded→{archived}，archived 为终态）拒绝非法转移；successor 仅 superseded 必填（由 superseded 进入 archived 时保留）且可解析不自指；archived 的 path 在 `docs/archive/` 下且必须有 `note` 记录人工批准引用（AGENTS.md 规则 14）；墓碑 id 不得 active；
  - 路径历史：moved-from 路径不得仍存在、不得与任何当前 path 或其它 moved-from 重复、同一路径不得跨条目出现；
  - 覆盖：normative 根枚举 = 登记 path 集合（archived 条目允许 archive 路径），逐条列出遗漏/越界；
  - owner 映射：`docs/design/<dir>/` 的 owner 必须等于 `doc-organization.md` 映射表（21 行，校验器解析），非 design 路径必须为 `common`；
  - 特性反向：features ⊇ reverse(owner-doc)，逐条列出遗漏；
  - 退出码 0/1/2、`--json`、report-only 计数（owner/features 的非阻塞提示）。
- [x] Add: 四个写命令（经登记表序列化写回，全部拒绝非法输入）：`--register <path>`（owner 由映射表推导，`common` 非 design 路径；分配下一个 DOC 编号并追加）、`--move <id> <new-path>`（Decision 4；进入 `docs/archive/` 必须带 `--approval <人工批准引用>`）、`--set-status <id> <status> [--successor DOC-xxxx] [--approval <ref>]`（按转移表；archived 必须带 `--approval`）、`--retire <id> --reason <text> [--successor DOC-xxxx]`（登记错误时移入 tombstones）。
- [x] Add: `--self-test` 故障注入 ≥12 类：缺信封键、id 语法坏、重复 id、重复 path、path 不存在、path 越界 normative、owner 非法、status 非法、superseded 缺 successor、successor 悬空/自指、moved-from 仍存在、moved-from 重复、墓碑与 active 重叠、features 悬空、反向映射遗漏、未排序、非法状态转移、archived 无 --approval、owner 与映射表不符；故障注入全部使用内嵌 fixture（不落盘），绿色 fixture 零误报；对真实登记表的绿色运行另用真 features 登记表验证反向不变式。
- [x] Add: `package.json` 增 `check:doc-registry`、`check:doc-registry:self-test` 并接入 `check:traceability`；`id-namespaces.md` DOC 行 enforcement 从 `declared` 改 `enforced`；运行 `node tools/check-id-lifecycle.mjs --update` 把 368 个 DOC id 写入账本。
- [x] Proof: `npm run check:doc-registry`、`npm run check:doc-registry:self-test`、`npm run check:id-lifecycle`、`npm run check:id-lifecycle:self-test` 全绿；账本 DOC 数 = 登记表 documents 数 = 368。

Exit Criteria:

- [x] 校验器对实仓 exit 0；自检全类通过。
- [x] `--register`/`--move` 在临时副本上可证明：新增编号不复用、移动后 moved-from 记录且旧路径不再存在；非法输入 exit 1。
- [x] 文档正文零机器块（本 WI 只改登记表与 owner guide）。

## Phase 4 — 全量门禁、跨工具一致性与收口证据

Targets: `docs/logs/2026/12-21.md`
Skill: git

- [x] Proof: `npm run check:traceability` 全量聚合 exit 0；单跑 `npm run check:feature-registry`、`npm run check:ai-annotations`、`npm run check:id-lifecycle`、`npm run check:test-index`、`npm run check:doc-registry` 留证据。
- [x] Proof: 既有文档检查器**不新增违规**（不是清零）：执行开始时先记录四个检查器的基线计数（`node tools/check-doc-timeliness.mjs`、`node tools/check-doc-references.mjs`、`node tools/check-active-doc-code-anchors.mjs`、`node tools/check-docs-garbled.mjs`），交付后复跑并断言计数不增加；清零/逐条豁免归 WI17。基线计数写入 `## Verification` 的旁注或计划 Phase 4 记录。
- [x] Proof: 跨工具一致：`check-id-lifecycle` 的 DOC 账本条目数 = 登记表 documents 数 = 368；`check-doc-registry` 覆盖率 100%。
- [x] Add: 每日开发日志 `docs/logs/2026/12-21.md` 顶部（倒序）收口条目：DOC 族、登记表 368 条、校验器与生命周期命令、验证状态。
- [x] Follow-up: `## Deferred But Adjudicated` 每条带 owner WI 与重开触发条件。

Exit Criteria:

- [x] `npm run check:traceability` exit 0（全量）。
- [x] 四个既有文档检查器无新增违规（基线计数在案；存量红灯登记为 WI17 范围），新校验器全绿。
- [x] `docs/logs/2026/12-21.md` 有条目；`node tools/plan-status.mjs --check <本计划>` 通过。

## Execution

- Executor: wi3-executor

## Draft Review Record

- dispatch review #review-20261221T1830-2026-12-21-1820-1-wi3-doc-registry-lifecycle-1-b1e6f093 to wi3-reviewer
- 2026-12-21：iteration 1，共识 reject #review-20261221T1830-2026-12-21-1820-1-wi3-doc-registry-lifecycle-1-b1e6f093
  - 账本面不可执行且自相矛盾：:79 要求 `--update` 生成空 DOC 区、:84 要求 `families.DOC` 存在、:135 要求 DOC 账本条目 = 登记表 documents = 368。但 `tools/check-id-lifecycle.mjs:710` 的 `loadInputs` 不读 `docs/context/doc-registry.yaml`，:510-518 的 `updateLedger` 只并集 `activeByFamily`，而 :604-631 只为 FEAT/ANN/UC/US/WI/TC 建 active 集。因此 `--update` 不会创建 DOC 区；若手写 368 条，`checkIdentity`（:543-560）会因 DOC active 集为空把每条判成“账本 id 不可解析”。同时 :78 把 enforcement 改 `enforced`，但 `id-namespaces.md` §5.1 的 enforced 定义是“登记表已存在且本工具校验”，而本工具既无 DOC 装载也无 DOC 引用扫描（REF_SCAN :399-404 仅 ISSUE/RUN/MC/GAP）。需二选一并写进计划：给 check-id-lifecycle 加 DOC 装载（含 fixture grammar）并保留 368 等式；或把 DOC 账本模式定为 no 并删除该等式。
  - Phase 4 文档门禁不可达且越界 WI17：:134 只承诺两个检查器“不回归”，:142 却要求“四个既有文档检查器与新校验器同绿或被逐条登记豁免”。实测当前 `node tools/check-doc-timeliness.mjs` exit 1（101 条）、`node tools/check-doc-references.mjs` exit 1（1587 条）、`node tools/check-active-doc-code-anchors.mjs` exit 1，只有 `check-docs-garbled.mjs` exit 0。对约 1700 条逐条豁免或全绿不是 WI3 规模，且 roadmap WI17 明列“三个文档检查器零发现或逐条豁免登记”才是其交付。另 :20 只列三个检查器，:142 说“四个”，集合未定义。请改为记录基线计数并证明“WI3 变更不新增违规”（或限定到本 WI 触及文件），全绿归 WI17。
  - owner 推导不是机械的：:93 的规则是 `docs/design/<domain>/ → 该域 MOD`，但实际目录是长名（finance/inventory/sales/master-data/customer-service/human-resource…），MOD token 是短名（fin/inv/sal/md/cs/hr…），且 `docs/design/l10n/`（1 份）与 `docs/design/portal/`（2 份）没有对应 MOD。`docs/context/feature-module-prefixes.md` 只给 MOD token，不给 design 目录映射；校验器只查 `owner ∈ 20 token`，错映射不会报红。请在计划或工具里给出显式目录→MOD 表（含 l10n/portal 与 design 根 29 份 → common）。
  - owner-doc 同步清单不完整（非阻塞但需修）：:76 说改 `id-namespaces.md` §1/§6 的“十族”措辞；实际出现处是 §1 :12、§2 注 :33（“恰好十行”）、§5.3 :165、§7 :203，而 §6 没有该措辞（它是逐族证据列表，需新增 DOC 证据行）。§5.1 enforcement 表也需加 DOC 行；:195-197 规定新增族必须“先改本文件，再改工具 EXPECTED_FAMILIES，一次变更”。另 `docs/architecture/registry-schema.md:92` 仍把文档登记表标 `planned`、`tools/lib/registry.mjs:34` 仍 `family: null, status: 'planned'`，WI3 交付后应转 adopted 并声明 DOC 族（或说明为何不）。
  - 生命周期语义与写路径未闭合（非阻塞）：:50 的 `active → deprecated → superseded → archived` 未说明是否线性（active 可否直接 archived、superseded 可否再 archived）、archived 是否可带 successor，也未与 `id-namespaces.md` §4.1“retired 是全族统一墓碑终态”对齐。工具只有 `--register`/`--move`，没有改 status/successor/墓碑的命令，而 `registry-schema.md` §7 要求登记表由所属工具写。另 `AGENTS.md` 规则 14 要求移入 `docs/archive/` 须人工批准，计划未提。
  - Proof 项尚不可执行（非阻塞）：:95 说“把枚举命令写进计划”，即当前计划没有该命令；:118 的 features 反向自检未说明特性登记表输入是 fixture 还是实仓，冷启动会话无法复核。

- dispatch review #review-20261221T1845-2026-12-21-1820-1-wi3-doc-registry-lifecycle-2-6f2a9d14 to wi3-reviewer
- 2026-12-21：iteration 2，共识 pass #review-20261221T1845-2026-12-21-1820-1-wi3-doc-registry-lifecycle-2-6f2a9d14

## Verification

- payload fb930652ff96481be1e1bc667e0de77338287832df5b538fae9fe6518e90b756 base=fdb6161560f7f692c363d9d1c68e64bca3a1ce92 paths=["docs/context/doc-registry.yaml","docs/context/id-ledger.json","docs/context/id-namespaces.md","docs/age-guides/doc-organization.md","docs/architecture/registry-schema.md","docs/logs/2026/12-21.md","docs/plans/knowledge-evidence-traceability/2026-12-21-1820-1-wi3-doc-registry-lifecycle.md","docs/roadmaps/knowledge-evidence-traceability-roadmap.md","package.json","tools/check-doc-registry.mjs","tools/check-id-lifecycle.mjs","tools/lib/registry.mjs"]
- pass doc-registry 20261221T1859 exit=0 payload=fb930652ff96481be1e1bc667e0de77338287832df5b538fae9fe6518e90b756
- pass doc-registry-self-test 20261221T1859 exit=0 payload=fb930652ff96481be1e1bc667e0de77338287832df5b538fae9fe6518e90b756
- pass id-check 20261221T1859 exit=0 payload=fb930652ff96481be1e1bc667e0de77338287832df5b538fae9fe6518e90b756
- pass traceability 20261221T1859 exit=0 payload=fb930652ff96481be1e1bc667e0de77338287832df5b538fae9fe6518e90b756
- pass plan-status 20261221T1859 exit=0 payload=fb930652ff96481be1e1bc667e0de77338287832df5b538fae9fe6518e90b756

## Closure

- dispatch audit #audit-20261221T1910-2026-12-21-1820-1-wi3-doc-registry-lifecycle-1-2c8e5b70 to wi3-auditor
- accepted #audit-20261221T1910-2026-12-21-1820-1-wi3-doc-registry-lifecycle-1-2c8e5b70: closure verified end-to-end; coverage 368/368 exact, owner map 21 rows consistent, ledger append-only DOC=368, adversarial write-path probes rejected/accepted as specified, doc-checker counts unchanged (timeliness 101 / references 1586 / anchors 51 / garbled exit 0), snapshot reproduced; residual risk: DOC malformed-reference reports stay report-only with a stale "登记表未交付" label payload=fb930652ff96481be1e1bc667e0de77338287832df5b538fae9fe6518e90b756 ownership=whole-files

## Deferred But Adjudicated

### 文档所有权、特性关联与合并/废弃裁决

- Classification: `watch-only residual`
- Why Not Blocking Closure: WI3 交付身份、登记表与校验器；368 份文档的 owner 为机械推导、features 为反向映射种子，逐条裁决与合并/废弃是 WI17 的交付范围（roadmap WI17 明列"登记所有权与关联特性，合并重复、废弃过期"）。
- Successor Required: `yes`（WI17）
- Reopen Trigger: WI17 启动时；任何 owner/features 裁决改变时重跑 `check:doc-registry`。

### 日期命名的规范性文档（`docs/requirements/2026-09-22-erp-user-stories.md` 等）

- Classification: `watch-only residual`
- Why Not Blocking Closure: 日期名文件按 Decision 2 视为 timeliness 不入表，但该文件承载 US 定义表，实质是规范性内容；是否改名/纳表属 WI17 的统一 rubric 裁决（改日期文件名会改变既有引用）。
- Successor Required: `yes`（WI17）
- Reopen Trigger: WI17 规范化该文件时。

### docs/generated 生成物

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 生成物不是规范性文档（C2），不登记；其索引由 WI17 的 `docs/generated/doc-index.md` 承担。
- Successor Required: `yes`（WI17）
- Reopen Trigger: WI17 产出 doc-index 时。
