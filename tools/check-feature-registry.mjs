#!/usr/bin/env node
// check-feature-registry.mjs — WI-F1 登记表校验器（ID 格式 / 全局唯一 / owner-doc / status / 前缀 / schema）。
//
// Plan: docs/plans/2026-12-20-1-wi-f1-feature-registry.md Phase 3
// Envelope: docs/architecture/registry-schema.md（结构校验归 tools/lib/registry.mjs；本工具只保特性语义）
// Usage:
//   node tools/check-feature-registry.mjs              # 校验 docs/requirements/features/*.features.yaml
//   node tools/check-feature-registry.mjs --adjudication
//                                                     # + 候选↔账本↔登记表三方对账（_adjudication.yaml）
//   node tools/check-feature-registry.mjs --self-test  # 故障注入自检（内嵌 fixture，不落盘）
//
// YAML 读取/信封结构由共享库承载（tools/lib/registry.mjs，kind feature-registry）；本工具不再自带 YAML 解析器。
// Exit codes: 0 = pass, 1 = violations / self-test failure, 2 = operational failure。

import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseRegistry, validateRegistry, RegistryError } from './lib/registry.mjs';
import { load as yamlLoad } from './vendor/js-yaml.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');
const FEATURES_DIR = 'docs/requirements/features';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const CANDIDATES_DOC = 'docs/requirements/features/_candidates.md';
const ADJUDICATION_DOC = 'docs/requirements/features/_adjudication.yaml';
const KIND = 'feature-registry';
const STRICT = true; // WI2 Phase 4：23 份登记表已迁移，严格模式生效（docs/architecture/registry-schema.md §5）。
const STATUSES = new Set(['proposed', 'accepted', 'deprecated']);
const REQUIRED_FIELDS = ['id', 'title', 'status', 'owner-doc', 'acceptance'];
// WI4 裁决账本（schema 归 docs/requirements/features/README.md §5；非 ID 登记表，不套信封）
const ADJ_SCHEMA = 'feature-adjudication/v1';
const ADJ_DECISIONS = new Set(['accepted', 'existing', 'deprecated', 'rejected', 'pending']);
const ADJ_CLAIMING = new Set(['accepted', 'existing', 'deprecated']);
const FEAT_ID_RE = /^[A-Z][A-Z0-9]*-(?:[A-Z][A-Z0-9]*)(?:_[A-Z][A-Z0-9]*)?-\d{3}$/;
const REGISTRY_CANDIDATE_PREFIX = 'registry:';

// 从 docs/context/feature-module-prefixes.md 表格解析前缀集（SSOT：该文档）
export async function loadPrefixes() {
  const text = await readFile(path.join(rootDir, PREFIX_DOC), 'utf8');
  const prefixes = new Set();
  for (const line of text.split('\n')) {
    const m = line.match(/^\|\s*([a-z0-9]+)\s*\|[^|]+\|\s*(`module-[a-z0-9-]+\/`|`（无物理目录）`)\s*\|/);
    if (m) prefixes.add(m[1]);
  }
  return prefixes;
}

export function checkDoc(doc, file, prefixes, seenIds) {
  const errors = [];
  const rel = file.startsWith(rootDir) ? file.slice(rootDir.length + 1) : file;
  const mod = path.basename(file).replace(/\.features\.yaml$/, '');
  const err = (msg) => errors.push(`${rel}: ${msg}`);

  if (!prefixes.has(mod)) err(`模块前缀 "${mod}" 不在前缀表 ${PREFIX_DOC} 内`);
  if (doc.module === undefined) err('缺少顶层 module 键');
  else if (typeof doc.module !== 'string') err('module 必须为字符串');
  else if (doc.module !== mod) err(`module "${doc.module}" 与文件名 "${mod}" 不一致`);
  else if (!prefixes.has(doc.module)) err(`module 前缀 "${doc.module}" 不在前缀表内`);

  for (const f of Array.isArray(doc.features) ? doc.features : []) {
    if (!f || typeof f !== 'object' || Array.isArray(f)) { err('feature 条目必须是映射'); continue; }
    for (const key of REQUIRED_FIELDS) {
      if (!(key in f)) { err(`缺少必填字段 ${key}`); continue; }
      if (typeof f[key] !== 'string') err(`字段 ${key} 必须为字符串（得到 ${typeof f[key]}）`);
    }
    if (typeof f.id !== 'string') continue;
    const id = f.id;
    const m = id.match(/^([A-Z0-9]+)-([A-Z][A-Z0-9_]*(?:_[A-Z][A-Z0-9_]*)?)-(\d{3})$/);
    if (!m) { err(`id "${id}" 不符合 <MOD>-<FEATURE>-<NNN> 格式`); continue; }
    if (m[1] !== mod.toUpperCase()) err(`id 前缀 "${m[1]}" 与文件模块 "${mod}" 不一致`);
    if (!prefixes.has(m[1].toLowerCase())) err(`id 前缀 "${m[1]}" 不在前缀表内`);
    if (seenIds.has(id)) {
      if (seenIds.get(id) !== rel) err(`id "${id}" 重复（先见于 ${seenIds.get(id)}）`);
    } else seenIds.set(id, rel);
    if (typeof f.status === 'string' && !STATUSES.has(f.status)) {
      err(`status "${f.status}" 非法（枚举: proposed|accepted|deprecated）`);
    }
  }
  return errors;
}

// owner-doc 必须指向仓库内真实存在的文件（相对仓库根解析）
export async function checkOwnerDocs(doc, relFile) {
  const errors = [];
  for (const f of Array.isArray(doc.features) ? doc.features : []) {
    if (!f || typeof f['owner-doc'] !== 'string') continue;
    try { await readFile(path.join(rootDir, f['owner-doc'])); }
    catch { errors.push(`${relFile}: owner-doc "${f['owner-doc']}" 指向不存在的文件`); }
  }
  return errors;
}

// 从 _candidates.md（生成物）读取当前候选集合：模块 → [candidate id]。
export async function loadCandidates() {
  const text = await readFile(path.join(rootDir, CANDIDATES_DOC), 'utf8');
  const byMod = new Map();
  let cur = null;
  for (const line of text.split('\n')) {
    const hm = line.match(/^## ([A-Z0-9]+)$/);
    if (hm) { cur = hm[1].toLowerCase(); if (!byMod.has(cur)) byMod.set(cur, []); continue; }
    const cm = line.match(/^- `([A-Z0-9]+-[A-Z0-9_]+-\d{3})` /);
    if (cm && cur) byMod.get(cur).push(cm[1]);
  }
  return byMod;
}

// 三方对账（--adjudication）：候选 ↔ 账本 ↔ 登记表。纯函数，self-test 复用。
// rows: Map<featureId, { status, module }>；candidates: Map<mod, [candidateId]>。
export function checkAdjudication(ledger, { candidates, rows, prefixes, file = ADJUDICATION_DOC }) {
  const errors = [];
  const err = (msg) => errors.push(`${file}: ${msg}`);
  if (!ledger || typeof ledger !== 'object' || Array.isArray(ledger)) { err('顶层必须是映射'); return errors; }
  for (const k of Object.keys(ledger)) if (!['schema', 'modules'].includes(k)) err(`未知顶层键 "${k}"`);
  if (ledger.schema !== ADJ_SCHEMA) err(`schema 必须为 "${ADJ_SCHEMA}"（得到 ${JSON.stringify(ledger.schema)}）`);
  const modules = ledger.modules;
  if (!modules || typeof modules !== 'object' || Array.isArray(modules)) { err('modules 必须是映射'); return errors; }

  const seen = new Set();
  const claims = [];
  const pendingByMod = new Map();
  for (const [mod, entries] of Object.entries(modules)) {
    if (!prefixes.has(mod)) err(`模块 "${mod}" 不在前缀表内`);
    if (!Array.isArray(entries)) { err(`modules.${mod} 必须是列表`); continue; }
    for (const e of entries) {
      if (!e || typeof e !== 'object' || Array.isArray(e)) { err(`${mod}: 条目必须是映射`); continue; }
      const c = e.candidate;
      if (typeof c !== 'string' || !c.trim()) { err(`${mod}: candidate 必填且为非空字符串`); continue; }
      if (seen.has(c)) err(`candidate "${c}" 重复（candidate 全局唯一）`);
      seen.add(c);
      const isRegistry = c.startsWith(REGISTRY_CANDIDATE_PREFIX);
      if (!isRegistry) {
        const m = c.match(/^([A-Z0-9]+)-/);
        if (!m) err(`candidate "${c}" 不符合 <MOD>-<FEATURE>-<NNN> 形态`);
        else if (m[1].toLowerCase() !== mod) err(`candidate "${c}" 的模块前缀与所在模块 "${mod}" 不一致`);
      }
      if (e.source !== undefined && typeof e.source !== 'string') err(`${c}: source 必须为字符串`);
      const d = e.decision;
      if (!ADJ_DECISIONS.has(d)) { err(`${c}: decision "${d}" 非法（枚举: accepted|existing|deprecated|rejected|pending）`); continue; }
      if (ADJ_CLAIMING.has(d)) {
        if (typeof e.feature !== 'string' || !FEAT_ID_RE.test(e.feature)) err(`${c}: ${d} 必须有合法 feature id`);
        else {
          const row = rows.get(e.feature);
          if (!row) err(`${c}: feature "${e.feature}" 不在登记表`);
          else if (d === 'existing' && row.status === 'deprecated') err(`${c}: existing 不得指向 deprecated 行 "${e.feature}"`);
          else if (d === 'deprecated' && row.status !== 'deprecated') err(`${c}: deprecated 必须指向 deprecated 行 "${e.feature}"`);
          claims.push({ candidate: c, feature: e.feature, decision: d });
        }
        if (d === 'accepted' && !(Array.isArray(e.evidence) && e.evidence.length)) {
          err(`${c}: accepted 必须有至少 1 条 evidence 锚点（零锚点只能 rejected/pending）`);
        }
      }
      if (d === 'rejected' && !(typeof e.rationale === 'string' && e.rationale.trim())) err(`${c}: rejected 必须有 rationale`);
      if (d === 'pending') {
        pendingByMod.set(mod, (pendingByMod.get(mod) || 0) + 1);
        for (const f of ['rationale', 'owner', 'reopen', 'blocker']) {
          if (!(typeof e[f] === 'string' && e[f].trim())) err(`${c}: pending 必须有 ${f}`);
        }
      }
      if (isRegistry) {
        const suffix = c.slice(REGISTRY_CANDIDATE_PREFIX.length);
        if (e.feature !== suffix) err(`${c}: registry 条目的 feature 必须等于后缀 "${suffix}"`);
        if (!['existing', 'deprecated'].includes(d)) err(`${c}: registry 条目的 decision 必须为 existing 或 deprecated`);
      }
      if (e.history !== undefined) {
        if (!Array.isArray(e.history)) err(`${c}: history 必须是列表`);
        else if (e.history.length) {
          const last = e.history[e.history.length - 1];
          if (!last || last.decision !== d || (last.feature ?? null) !== (e.feature ?? null)) {
            err(`${c}: history 非空时当前裁决必须等于最后一条 history 的 decision/feature`);
          }
        }
      }
    }
  }

  // 当前候选集合 ⊆ 账本（只对账本中已出现的模块；未出现模块 report-only = 尚未裁决）
  for (const [mod, list] of candidates) {
    if (!(mod in modules)) continue;
    for (const id of list) if (!seen.has(id)) err(`候选 "${id}" 未被账本覆盖（模块 ${mod}）`);
  }

  // 每个 in-scope 登记行至少被一个 claiming 条目认领；同一 feature 不得同时 accepted 与 existing/deprecated
  const claimed = new Map();
  for (const c of claims) {
    if (!claimed.has(c.feature)) claimed.set(c.feature, new Set());
    claimed.get(c.feature).add(c.decision);
  }
  for (const [id, row] of rows) {
    if (!(row.module in modules)) continue;
    if (!claimed.has(id)) err(`登记行 "${id}" 未被任何 accepted/existing/deprecated 条目认领（无候选时用 registry:<id> 条目）`);
    else if (claimed.get(id).has('accepted') && (claimed.get(id).has('existing') || claimed.get(id).has('deprecated'))) {
      err(`feature "${id}" 同时被 accepted 与 existing/deprecated 认领`);
    }
  }

  // pending 上限：每域 max(1, ceil(5% × 该域候选数))
  for (const [mod, n] of pendingByMod) {
    const count = (candidates.get(mod) || []).length;
    const cap = Math.max(1, Math.ceil(0.05 * count));
    if (n > cap) err(`模块 ${mod} pending ${n} 条超过上限 ${cap}（max(1, ceil(5% × ${count}))）`);
  }
  return errors;
}

// 校验全部登记表；返回 { rows: Map<id,{status,module}>, files, failed }。
async function scan() {
  const { readdir } = await import('fs/promises');
  let files;
  try {
    files = (await readdir(path.join(rootDir, FEATURES_DIR)))
      .filter((f) => f.endsWith('.features.yaml')).sort();
  } catch {
    console.error(`[check-feature-registry] cannot read ${FEATURES_DIR}`);
    process.exit(2);
  }
  const prefixes = await loadPrefixes();
  if (!prefixes.size) { console.error(`[check-feature-registry] cannot parse prefix table ${PREFIX_DOC}`); process.exit(2); }
  const seenIds = new Map();
  const rows = new Map();
  let failed = false;
  for (const f of files) {
    const full = path.join(rootDir, FEATURES_DIR, f);
    const rel = `${FEATURES_DIR}/${f}`;
    const mod = f.replace(/\.features\.yaml$/, '');
    let reg;
    try {
      reg = parseRegistry(await readFile(full, 'utf8'), { kind: KIND, file: rel });
    } catch (e) {
      console.error(`${rel} 文件不可解析: ${e.message}`);
      failed = true;
      continue;
    }
    const env = validateRegistry(reg, { kind: KIND, file: rel, strict: STRICT });
    for (const w of env.warnings) console.log(w);
    for (const e of env.violations) { console.error(e); failed = true; }
    for (const e of checkDoc(reg.doc, full, prefixes, seenIds)) { console.error(e); failed = true; }
    for (const e of await checkOwnerDocs(reg.doc, rel)) { console.error(e); failed = true; }
    for (const feat of Array.isArray(reg.doc.features) ? reg.doc.features : []) {
      if (feat && typeof feat.id === 'string') rows.set(feat.id, { status: feat.status, module: mod });
    }
  }
  return { rows, files, failed };
}

// --adjudication：候选 ↔ 账本 ↔ 登记表三方对账（范围 = 账本 modules 中出现的模块）。
async function adjudicate(rows) {
  let ledgerText;
  try { ledgerText = await readFile(path.join(rootDir, ADJUDICATION_DOC), 'utf8'); }
  catch { console.error(`[check-feature-registry] cannot read ${ADJUDICATION_DOC}`); process.exit(2); }
  let ledger;
  try { ledger = yamlLoad(ledgerText); }
  catch (e) { console.error(`${ADJUDICATION_DOC} 不可解析: ${e.message}`); process.exit(1); }
  const [candidates, prefixes] = await Promise.all([loadCandidates(), loadPrefixes()]);
  const errors = checkAdjudication(ledger, { candidates, rows, prefixes });
  for (const e of errors) console.error(e);
  if (errors.length) { console.error('[check-feature-registry] adjudication FAIL'); process.exit(1); }
  const entries = Object.values(ledger.modules || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0);
  console.log(`[check-feature-registry] adjudication OK (${Object.keys(ledger.modules || {}).length} module(s), ${entries} entries)`);
}

// ---------------- --self-test 故障注入 ----------------
export async function selfTest(prefixes) {
  const assert = (cond, msg) => { if (!cond) { console.error(`[self-test] FAIL ${msg}`); process.exitCode = 1; } };
  assert(prefixes.has('common'), '前缀表应加载 common 前缀（跨模块共享特性，前缀表行须为反引号物理目录单元）');
  const GREEN = `# 机器可读 SSOT
schema: feature-registry/v1
module: sal
features:
  - id: SAL-ORDER-001
    title: 销售订单管理
    status: accepted
    owner-doc: docs/design/sales/sales-order.md
    acceptance: |
      第一条
      第二条
  - id: SAL-RETURN-002
    title: 销售退货
    status: deprecated
    owner-doc: docs/design/sales/returns.md
    acceptance: 单行验收
tombstones: []
aliases: []
`;
  const parse = (text) => parseRegistry(text, { kind: KIND, file: 'x.features.yaml' });
  const envErrors = (text) => validateRegistry(parse(text), { kind: KIND, file: 'x.features.yaml', strict: STRICT }).violations;
  const g = checkDoc(parse(GREEN).doc, path.join(rootDir, 'docs/requirements/features/sal.features.yaml'), prefixes, new Map());
  assert(g.length === 0, '绿色 fixture 应全过: ' + JSON.stringify(g));

  const one = (body, needle, label) => {
    const doc = parse(body).doc;
    const errs = [...envErrors(body), ...checkDoc(doc, path.join(rootDir, 'docs/requirements/features/x.features.yaml'), prefixes, new Map())];
    assert(errs.some((e) => e.includes(needle)), `${label}: 未抓出（得到 ${JSON.stringify(errs)}）`);
  };
  const dupIds = new Map();
  checkDoc(parse(GREEN).doc, '/r/a.features.yaml', prefixes, dupIds);
  const d2 = checkDoc(parse(GREEN).doc, '/r/b.features.yaml', prefixes, dupIds);
  assert(d2.some((e) => e.includes('重复')), '跨文件重复 id 应被抓');

  const base = (id, extra = '') => `schema: feature-registry/v1
module: x
features:
  - id: ${id}
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a
tombstones: []
aliases: []
${extra}`;

  one(`schema: feature-registry/v1
module: x
features:
  - id: sal-ORDER-001
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a
tombstones: []
aliases: []`, '不符合', '坏 ID（小写 mod）');
  one(base('SAL-ORDER-01'), '不符合', '坏 ID（两位 NNN）');
  one(base('INV-ORDER-001'), '与文件模块 "x" 不一致', 'id 前缀 ≠ 文件模块');
  {
    const odErrs = await checkOwnerDocs(parse(`schema: feature-registry/v1
module: x
features:
  - id: X-ORDER-001
    title: t
    status: proposed
    owner-doc: docs/no-such-file.md
    acceptance: a
tombstones: []
aliases: []`).doc, 'docs/requirements/features/x.features.yaml');
    assert(odErrs.some((e) => e.includes('指向不存在的文件')), 'owner-doc 指向不存在文件应被抓: ' + JSON.stringify(odErrs));
  }
  one(base('X-ORDER-001').replace('status: proposed', 'status: approved'), '非法', '非法 status');
  one(base('ZZZ-ORDER-001'), '不在前缀表内', '前缀不在前缀表内');
  one(`schema: feature-registry/v1
module: y
features:
  - id: Y-ORDER-001
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a
tombstones: []
aliases: []`, '与文件名 "x" 不一致', 'module 键与文件名不一致');
  one(`schema: feature-registry/v1
module: x
extra-top: 1
features: []
tombstones: []
aliases: []`, '未知顶层键', '未知顶层键');

  try {
    parse(`module: x
features:
  - id: X-ORDER-001
    title [unclosed`);
    assert(false, 'malformed YAML 应抛 RegistryError');
  } catch (e) {
    assert(e instanceof RegistryError, 'malformed YAML 应报 RegistryError 而非崩溃栈');
  }

  const NUM_TEXT = `schema: feature-registry/v1
module: x
features:
  - id: 123
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a
tombstones: []
aliases: []`;
  const numErrs = [...envErrors(NUM_TEXT), ...checkDoc(parse(NUM_TEXT).doc, '/r/x.features.yaml', prefixes, new Map())];
  assert(numErrs.some((e) => e.includes('必须为字符串')), 'id 非字符串应报类型违规而非 .match 崩溃');

  // ---- --adjudication 故障类（账本 fixture，不落盘）----
  const adjCandidates = new Map([['sal', ['SAL-DOC-001', 'SAL-DOC-002']]]);
  const adjRows = new Map([
    ['SAL-ORDER-001', { status: 'accepted', module: 'sal' }],
    ['SAL-OLD-002', { status: 'deprecated', module: 'sal' }],
    ['SAL-NEW-003', { status: 'accepted', module: 'sal' }],
  ]);
  const greenLedger = () => yamlLoad(`schema: feature-adjudication/v1
modules:
  sal:
    - candidate: SAL-DOC-001
      decision: accepted
      feature: SAL-NEW-003
      evidence: [xbiz: SAL-NEW-003]
    - candidate: SAL-DOC-002
      decision: existing
      feature: SAL-ORDER-001
    - candidate: registry:SAL-OLD-002
      decision: deprecated
      feature: SAL-OLD-002
`);
  const adjErrs = (mutate = () => {}, opts = {}) => {
    const ledger = greenLedger();
    mutate(ledger);
    return checkAdjudication(ledger, { candidates: adjCandidates, rows: adjRows, prefixes, ...opts });
  };
  const adjOne = (mutate, needle, label, opts = {}) => {
    const errs = adjErrs(mutate, opts);
    assert(errs.some((e) => e.includes(needle)), `${label}: 未抓出（得到 ${JSON.stringify(errs)}）`);
  };
  assert(adjErrs().length === 0, '绿色账本 fixture 应全过: ' + JSON.stringify(adjErrs()));

  adjOne((l) => { l.schema = 'feature-registry/v1'; }, 'schema 必须为', '账本坏 schema id');
  adjOne((l) => { l.extra = 1; }, '未知顶层键', '账本未知顶层键');
  adjOne((l) => { l.modules.sal[0].decision = 'maybe'; }, 'decision', '非法 decision 枚举');
  adjOne((l) => { l.modules.sal.push({ ...l.modules.sal[1] }); }, '重复', '重复 candidate');
  adjOne((l) => { l.modules.sal.splice(1, 1); }, '未被账本覆盖', '当前候选未覆盖');
  adjOne((l) => { delete l.modules.sal[0].feature; }, '必须有合法 feature', 'accepted 缺 feature');
  adjOne((l) => { l.modules.sal[0].feature = 'SAL-NEW-009'; }, '不在登记表', 'feature 不在登记表');
  adjOne((l) => { l.modules.sal.push({ candidate: 'SAL-DOC-003', decision: 'existing', feature: 'SAL-NEW-003' }); }, '同时被 accepted 与 existing', '同一 feature 混用 accepted/existing');
  adjOne((l) => { l.modules.sal.push({ candidate: 'SAL-DOC-004', decision: 'rejected' }); }, '必须有 rationale', 'rejected 缺 rationale');
  adjOne((l) => { l.modules.sal.push({ candidate: 'SAL-DOC-005', decision: 'pending', rationale: 'x' }); }, 'pending 必须有 owner', 'pending 缺 owner/reopen/blocker');
  adjOne((l) => {
    l.modules.sal.push({ candidate: 'SAL-DOC-005', decision: 'pending', rationale: 'x', owner: 'o', reopen: 'r', blocker: 'b' });
    l.modules.sal.push({ candidate: 'SAL-DOC-006', decision: 'pending', rationale: 'x', owner: 'o', reopen: 'r', blocker: 'b' });
  }, '超过上限', 'pending 超 5% 上限');
  adjOne((l) => { l.modules.sal[0].history = [{ date: '2026-12-21', decision: 'rejected', rationale: 'x' }]; }, 'history', 'history 末条与当前裁决不一致');
  adjOne((l) => { l.modules.sal[0].evidence = []; }, 'evidence', 'accepted 缺 evidence');
  adjOne(() => {}, '未被任何 accepted/existing/deprecated 条目认领', '登记行无认领', { rows: new Map([...adjRows, ['SAL-UNCLAIMED-004', { status: 'accepted', module: 'sal' }]]) });
  adjOne((l) => { l.modules.sal[1].feature = 'SAL-OLD-002'; }, 'existing 不得指向 deprecated', 'existing 指向 deprecated 行');
  adjOne((l) => { l.modules.sal[2].candidate = 'registry:SAL-OLD-003'; }, 'feature 必须等于后缀', 'registry 条目后缀不一致');

  if (!process.exitCode) console.log('[check-feature-registry] self-test: OK');
}

// ---------------- CLI ----------------
const args = process.argv.slice(2);
if (args.includes('--self-test')) {
  const prefixes = await loadPrefixes();
  if (!prefixes.size) { console.error(`[check-feature-registry] cannot parse prefix table ${PREFIX_DOC}`); process.exit(2); }
  await selfTest(prefixes);
  process.exit(process.exitCode ?? 0);
}
const { rows, files, failed } = await scan();
if (failed) { console.error('[check-feature-registry] FAIL'); process.exit(1); }
console.log(`[check-feature-registry] OK (${files.length} registry file(s))`);
if (args.includes('--adjudication')) await adjudicate(rows);
