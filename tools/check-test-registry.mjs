#!/usr/bin/env node
// check-test-registry.mjs — TC 登记表校验器：信封/字段 schema、唯一性、owner/MOD、特性引用、
// issue 语法、status 解析规则、test-index 交叉一致性、账本别名子集、report-only 覆盖缺口。
//
// Spec: docs/architecture/test-annotation.md（§2 身份模型 / §7 校验器）
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-21-2135-1-wi6-test-case-registry.md Phase 2
// ID 规范: docs/context/id-namespaces.md（族 grammar 的唯一书写处；本工具经 parseSpecDoc 复用，不内嵌第二份 TC 正则）
// 信封: docs/architecture/registry-schema.md / tools/lib/registry.mjs
//
// Usage:
//   node tools/check-test-registry.mjs            # 校验（exit 0/1/2）
//   node tools/check-test-registry.mjs --json     # 机器可读摘要
//   node tools/check-test-registry.mjs --self-test# 故障注入自检（内嵌 fixture，不落盘）
//
// 输入面：docs/testing/test-cases.yaml（登记表，唯一分配面）· docs/testing/test-index.json（生成投影）
//        · docs/requirements/features/*.features.yaml（特性存在性与模块）· docs/context/id-ledger.json（别名历史）
// Exit codes: 0 = 通过（report-only 计数如实打印）, 1 = 结构性违规, 2 = 用法错 / IO 或解析失败。
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs（经 tools/lib/registry.mjs）。

import { readFile, readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import { parseRegistry, validateRegistry } from './lib/registry.mjs';
import { parseSpecDoc, parsePrefixes, fixtureCfg } from './check-id-lifecycle.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

const TEST_CASES = 'docs/testing/test-cases.yaml';
const TEST_INDEX = 'docs/testing/test-index.json';
const FEATURES_DIR = 'docs/requirements/features';
const CASE_DOCS_DIR = 'docs/testing/cases';
const SPEC_DOC = 'docs/context/id-namespaces.md';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const LEDGER_DOC = 'docs/context/id-ledger.json';

const ENTRY_FIELDS = ['id', 'features', 'type', 'automation', 'owner', 'issue', 'status', 'rationale'];
const REQUIRED_FIELDS = ['id', 'features', 'type', 'automation', 'owner', 'issue', 'status'];
const TYPES = new Set(['e2e', 'unit', 'integration']);
const AUTOMATIONS = new Set(['automated', 'manual']);
const STATUSES = new Set(['active', 'deprecated', 'retired']);

// 用例文档 grammar（唯一语法权威：docs/design/test-case-authoring-guide.md §3）
const CASE_META_FIELDS = ['角色', '前置数据', '入口', '复测频率', '自动化指针', '录屏指针', '关联 issue', '评审状态'];
const CASE_SECTIONS = ['步骤', '可观察期望', '清理'];
const CASE_FREQ_RE = /^(on-change|per-release|quarterly|monthly|ad-hoc)（([^|]+)）$/;
const CASE_REVIEW_APPROVED_RE = /^approved（reviewer: ([A-Za-z0-9][A-Za-z0-9._-]*), date: (\d{4})-(\d{2})-(\d{2})）$/;
const CASE_SCREENING_PENDING = 'pending:WI11';
const CASE_SPEC_PATH_RE = /^[A-Za-z0-9_./-]+\.flux-spec\.ts$/;
const CASE_ISSUE_LIST_RE = /^\[\]$|^\[ISSUE-[A-Z][A-Z0-9]*-\d{4}(?:, ISSUE-[A-Z][A-Z0-9]*-\d{4})*\]$/;

class InputError extends Error {}

const nonEmpty = (v) => typeof v === 'string' && v.trim() !== '';
const modOf = (id) => String(id).split('-')[0] || '';
const tcModOf = (id) => String(id).split('-')[1] || '';

// 按未转义的 `|` 切分表格行；`\|` 还原为值内的字面 `|`（指南 §3.2）。
function splitTableRow(line) {
  const s = String(line).trim();
  if (!s.startsWith('|') || !s.endsWith('|')) return null;
  const cells = [];
  let cur = '';
  for (let i = 1; i < s.length - 1; i++) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
    if (ch === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function isRealDate(y, m, d) {
  const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return dt.getUTCFullYear() === Number(y) && dt.getUTCMonth() === Number(m) - 1 && dt.getUTCDate() === Number(d);
}

// ---------------- 核心校验（纯函数，--self-test 复用） ----------------

export function checkRegistry(inputs, cfg) {
  const violations = [];
  const reportOnly = [];
  const counts = { entries: 0, active: 0, deprecated: 0, retired: 0, specs: 0, unitTests: 0, gaps: 0, aliases: 0, ledgerAliases: 0, caseDocs: 0, caseEntries: 0 };
  const name = TEST_CASES;
  const tcRe = cfg.families.get('TC')?.re;
  const featRe = cfg.families.get('FEAT')?.re;
  const issueRe = cfg.families.get('ISSUE')?.re;

  // 特性登记表：id → MOD（存在性与同模块归属的唯一来源）
  const featureIds = new Set();
  for (const { name: fname, text } of inputs.featureFiles || []) {
    let freg;
    try { freg = parseRegistry(text, { kind: 'feature-registry', file: fname }); }
    catch (e) { violations.push(`${fname}: 特性登记表不可解析: ${e.message}`); continue; }
    for (const f of Array.isArray(freg.doc.features) ? freg.doc.features : []) if (f && typeof f.id === 'string') featureIds.add(f.id);
  }

  // test-index 投影
  let index = null;
  try { index = JSON.parse(inputs.testIndexText); }
  catch (e) { violations.push(`${TEST_INDEX}: JSON 不可解析: ${e.message}`); }
  const specByTc = new Map();
  const unitByTc = new Map();
  if (index) {
    for (const s of Array.isArray(index.fluxSpecs) ? index.fluxSpecs : []) {
      if (!s || typeof s.tc !== 'string') { violations.push(`${TEST_INDEX}: fluxSpec 条目缺字符串 tc`); continue; }
      if (specByTc.has(s.tc)) violations.push(`${TEST_INDEX}: TC 在多个 spec 中重复: ${s.tc}（${specByTc.get(s.tc).file} / ${s.file}）`);
      else specByTc.set(s.tc, { file: s.file, feat: Array.isArray(s.feat) ? s.feat : [] });
    }
    for (const u of Array.isArray(index.unitTests) ? index.unitTests : []) {
      if (!u || typeof u.tc !== 'string') continue;
      if (unitByTc.has(u.tc)) violations.push(`${TEST_INDEX}: TC 在多个 unit test 中重复: ${u.tc}`);
      else unitByTc.set(u.tc, u.file);
    }
  }
  counts.specs = specByTc.size;
  counts.unitTests = unitByTc.size;

  // 登记表
  let reg = null;
  try { reg = parseRegistry(inputs.registryText, { kind: 'test-case-registry', file: name }); }
  catch (e) { violations.push(`${name}: 登记表不可解析: ${e.message}`); }
  const entries = [];
  const entryById = new Map();
  if (reg) {
    violations.push(...validateRegistry(reg, { kind: 'test-case-registry', file: name, strict: true }).violations);
    if (!tcRe) violations.push(`${SPEC_DOC}: 族表缺 TC grammar`);
    for (const raw of Array.isArray(reg.doc.testCases) ? reg.doc.testCases : []) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { violations.push(`${name}: 条目必须是映射`); continue; }
      const id = raw.id;
      if (typeof id !== 'string' || !id) continue; // 信封已报
      const at = (m) => violations.push(`${name}: ${id}: ${m}`);
      for (const key of Object.keys(raw)) if (!ENTRY_FIELDS.includes(key)) at(`未知字段 ${key}（允许 ${ENTRY_FIELDS.join('|')}）`);
      for (const key of REQUIRED_FIELDS) if (!(key in raw)) at(`缺字段 ${key}`);
      if (tcRe && !tcRe.test(id)) at('TC id 语法坏');
      const mod = tcModOf(id);
      if (mod && !cfg.prefixes.has(mod.toLowerCase())) at(`MOD ${mod} 不在前缀表`);
      if ('type' in raw && !TYPES.has(raw.type)) at(`type 非法: ${JSON.stringify(raw.type)}（允许 e2e|unit|integration）`);
      if ('automation' in raw && !AUTOMATIONS.has(raw.automation)) at(`automation 非法: ${JSON.stringify(raw.automation)}（允许 automated|manual）`);
      if (raw.automation === 'manual' && !nonEmpty(raw.rationale)) at('automation manual 必须带 rationale');
      if ('status' in raw && !STATUSES.has(raw.status)) at(`status 非法: ${JSON.stringify(raw.status)}（允许 active|deprecated|retired）`);
      if ('owner' in raw) {
        const owner = String(raw.owner ?? '').toLowerCase();
        if (!/^[a-z][a-z0-9]*$/.test(owner) || !cfg.prefixes.has(owner)) at(`owner ${JSON.stringify(raw.owner)} 不在前缀表`);
        if (mod && owner !== mod.toLowerCase()) at(`owner ${JSON.stringify(raw.owner)} ≠ TC MOD ${mod}`);
      }
      if ('features' in raw) {
        if (!Array.isArray(raw.features) || raw.features.length === 0) at('features 必须是非空列表');
        else {
          const seenFeat = new Set();
          for (const fid of raw.features) {
            if (typeof fid !== 'string' || !fid) { at(`feature 必须是非空字符串: ${JSON.stringify(fid)}`); continue; }
            if (seenFeat.has(fid)) at(`feature 重复: ${fid}`);
            seenFeat.add(fid);
            if (featRe && !featRe.test(fid)) { at(`feature id 语法坏: ${fid}`); continue; }
            if (!featureIds.has(fid)) at(`feature 未登记: ${fid}（${FEATURES_DIR}/*.features.yaml）`);
            if (mod && modOf(fid).toUpperCase() !== mod.toUpperCase()) at(`feature ${fid} 的模块 ${modOf(fid)} ≠ owner ${mod}`);
          }
        }
      }
      if ('issue' in raw) {
        if (!Array.isArray(raw.issue)) at('issue 必须是列表');
        else for (const iid of raw.issue) {
          if (typeof iid !== 'string' || (issueRe && !issueRe.test(iid))) at(`issue id 语法坏: ${JSON.stringify(iid)}（ISSUE 登记表未交付，只校验语法）`);
        }
      }
      entries.push(raw);
      if (!entryById.has(id)) entryById.set(id, raw);
    }
  }
  counts.entries = entries.length;
  for (const e of entries) if (STATUSES.has(e.status)) counts[e.status]++;

  // 别名唯一性（信封负责记录 schema / 单向 / 无环 / 目标可解析 / 源非 active）
  const aliasFrom = new Set();
  if (reg) for (const a of reg.aliases) {
    if (!a || typeof a.from !== 'string' || !a.from) continue;
    if (aliasFrom.has(a.from)) violations.push(`${name}: 别名源重复: ${a.from}`);
    aliasFrom.add(a.from);
  }
  counts.aliases = aliasFrom.size;

  // 交叉一致性（Decision 4）：spec/unit 引用 → 条目存在且 active；有 spec 的条目 features 集合相等。
  const checkReference = (tc, where) => {
    const entry = entryById.get(tc);
    if (!entry) { violations.push(`${TEST_INDEX}: ${where} 引用了未登记 TC: ${tc}（先登记再引用）`); return null; }
    if (entry.status === 'retired') violations.push(`${TEST_INDEX}: ${where} 引用了 retired TC: ${tc}（终态不复活）`);
    else if (entry.status === 'deprecated') reportOnly.push(`${TEST_INDEX}: ${where} 引用 deprecated TC: ${tc}（report-only）`);
    return entry;
  };
  for (const [tc, s] of specByTc) {
    const entry = checkReference(tc, `spec ${s.file}`);
    if (!entry) continue;
    const regFeat = new Set(Array.isArray(entry.features) ? entry.features : []);
    const specFeat = new Set(s.feat);
    const missing = [...specFeat].filter((f) => !regFeat.has(f)).sort();
    const extra = [...regFeat].filter((f) => !specFeat.has(f)).sort();
    if (missing.length || extra.length) {
      violations.push(`${TEST_INDEX}: ${tc} features 漂移：登记表 [${[...regFeat].sort().join(',')}] ≠ spec [${[...specFeat].sort().join(',')}]（spec 有登记表无: ${missing.join(',') || '无'}；登记表有 spec 无: ${extra.join(',') || '无'}）`);
    }
  }
  for (const [tc, file] of unitByTc) checkReference(tc, `unit test ${file}`);

  // report-only：无 spec/unit 的 active 条目 = 已登记未实现（覆盖缺口）；deprecated/retired 只计生命周期计数。
  for (const e of entries) {
    if (specByTc.has(e.id) || unitByTc.has(e.id)) continue;
    if (e.status === 'active') { counts.gaps++; reportOnly.push(`${name}: 已登记未实现（无 spec/unit 引用）: ${e.id}`); }
  }

  // 账本别名 ⊆ 登记表别名（登记表是唯一分配面，账本只能落后不能超前）
  let ledger = null;
  try { ledger = JSON.parse(inputs.ledgerText || '{}'); }
  catch (e) { violations.push(`${LEDGER_DOC}: JSON 不可解析: ${e.message}`); }
  const ledgerAliases = new Set();
  if (ledger && ledger.families && ledger.families.TC) {
    for (const a of Array.isArray(ledger.families.TC.aliases) ? ledger.families.TC.aliases : []) {
      if (a && typeof a.from === 'string') ledgerAliases.add(a.from);
    }
  }
  counts.ledgerAliases = ledgerAliases.size;
  for (const from of ledgerAliases) {
    if (!aliasFrom.has(from)) violations.push(`${LEDGER_DOC}: TC 别名不在登记表 aliases 区（账本不得超前于分配面）: ${from}`);
  }

  // 用例文档一致性（WI8）：身份、唯一性、8 行元数据表、受控词表、指针交叉核对。
  const caseResult = checkCaseDocs(inputs.caseDocs || [], { tcRe, entryById, specByTc });
  violations.push(...caseResult.violations);
  reportOnly.push(...caseResult.reportOnly);
  counts.caseDocs = caseResult.counts.docs;
  counts.caseEntries = caseResult.counts.entries;

  return { violations, reportOnly, counts };
}

// ---------------- 用例文档扫描（docs/testing/cases/*.test-cases.md） ----------------
// 语法权威：docs/design/test-case-authoring-guide.md §3；本函数逐字实现其结构规则。
// 语义类要求（步骤可执行、期望可查证）由人工评审，不在本函数伪装成机械检查。

export function checkCaseDocs(caseDocs, { tcRe, entryById, specByTc }) {
  const violations = [];
  const reportOnly = [];
  const counts = { docs: 0, entries: 0 };
  const seen = new Map(); // TC → 首次出现的文档

  for (const doc of Array.isArray(caseDocs) ? caseDocs : []) {
    const name = doc && typeof doc.name === 'string' ? doc.name : `${CASE_DOCS_DIR}/<unknown>`;
    counts.docs++;
    const lines = String(doc && doc.text != null ? doc.text : '').split(/\r?\n/);

    // 条目 = 以 `## <TC...>` 开头的二级标题；任何 `##` 标题结束上一条目（附录章节因此合法）。
    const starts = [];
    for (let i = 0; i < lines.length; i++) {
      const m = /^##\s+(TC-\S+)(?:\s+(.*))?$/.exec(lines[i]);
      if (m) starts.push({ i, id: m[1], title: (m[2] || '').trim() });
    }
    for (const st of starts) {
      let end = lines.length;
      for (let j = st.i + 1; j < lines.length; j++) if (/^##\s/.test(lines[j])) { end = j; break; }
      const block = lines.slice(st.i + 1, end);
      const at = (m) => violations.push(`${name}: ${st.id}: ${m}`);
      counts.entries++;

      if (!st.title) at('条目标题为空');
      if (tcRe && !tcRe.test(st.id)) at('TC id 语法坏');
      if (seen.has(st.id)) at(`TC 重复（另见 ${seen.get(st.id)}）`);
      else seen.set(st.id, name);

      const entry = entryById.get(st.id);
      if (!entry) at(`TC 未在登记表登记: ${st.id}`);
      else if (entry.status !== 'active') at(`TC 不是 active: ${st.id}（status=${entry.status}）`);

      // 收集元数据行与小节内容。
      const metaLines = [];
      const sections = [];
      let section = null;
      for (const line of block) {
        const t = line.trim();
        if (t === '') continue;
        if (t.startsWith('### ')) {
          section = { name: t.slice(4).trim(), lines: [] };
          sections.push(section);
          continue;
        }
        if (section) section.lines.push(line);
        else metaLines.push(t);
      }

      // 元数据表：表头 + 分隔行 + 恰好 8 行。
      if (metaLines[0] !== '| 字段 | 内容 |') at(`元数据表头必须逐字为 "| 字段 | 内容 |": ${JSON.stringify(metaLines[0] ?? '')}`);
      if (metaLines[1] !== '|---|---|') at(`元数据分隔行必须逐字为 "|---|---|": ${JSON.stringify(metaLines[1] ?? '')}`);
      const rows = metaLines.slice(2);
      if (rows.length !== CASE_META_FIELDS.length) at(`元数据表必须恰好 ${CASE_META_FIELDS.length} 行（得到 ${rows.length}）`);
      const parsed = [];
      for (const row of rows) {
        const cells = splitTableRow(row);
        if (!cells || cells.length !== 2) { at(`元数据行坏（应为 | 字段 | 内容 | 且值内 | 转义为 \\|）: ${row}`); continue; }
        parsed.push(cells);
      }
      const meta = new Map();
      for (const [field, value] of parsed) {
        if (meta.has(field)) at(`元数据字段重复: ${field}`);
        else meta.set(field, value);
      }
      parsed.forEach(([field], k) => {
        const expected = CASE_META_FIELDS[k];
        if (field !== expected) at(`元数据字段顺序错误（第 ${k + 1} 行应为 ${expected}，得到 ${field}）`);
      });
      for (const [field, value] of parsed) if (!value) at(`元数据字段 ${field} 内容为空`);

      const get = (f) => meta.get(f) ?? '';
      const freq = get('复测频率');
      if (freq && !CASE_FREQ_RE.test(freq)) at(`复测频率非法: ${JSON.stringify(freq)}（应为 <on-change|per-release|quarterly|monthly|ad-hoc>（<一句 rationale>））`);
      const review = get('评审状态');
      if (review && review !== 'pending') {
        const m = CASE_REVIEW_APPROVED_RE.exec(review);
        if (!m) at(`评审状态非法: ${JSON.stringify(review)}（允许 pending | approved（reviewer: <id>, date: YYYY-MM-DD））`);
        else if (!isRealDate(m[2], m[3], m[4])) at(`评审状态日期非法: ${review}`);
      }
      const screening = get('录屏指针');
      if (screening && screening !== CASE_SCREENING_PENDING) at(`录屏指针在 WI11 前必须为 ${CASE_SCREENING_PENDING}: ${JSON.stringify(screening)}`);
      const issue = get('关联 issue');
      if (issue) {
        if (!CASE_ISSUE_LIST_RE.test(issue)) at(`关联 issue 语法坏: ${JSON.stringify(issue)}（应为 [] 或 [ISSUE-<MOD>-<NNNN>, ...]）`);
        else if (issue !== '[]') at(`WI14 前关联 issue 必须为空列表: ${JSON.stringify(issue)}`);
      }
      const auto = get('自动化指针');
      if (auto && entry) {
        if (entry.automation === 'manual') {
          if (auto !== 'manual') at(`登记表 automation=manual，自动化指针必须为 manual: ${JSON.stringify(auto)}`);
        } else if (entry.automation === 'automated') {
          if (auto === 'manual') at('登记表 automation=automated，自动化指针不得为 manual');
          else if (!CASE_SPEC_PATH_RE.test(auto)) at(`自动化指针语法坏（应为 .flux-spec.ts 仓库相对路径）: ${JSON.stringify(auto)}`);
          else {
            const spec = specByTc.get(st.id);
            if (!spec) at(`TC 无 test-index flux spec，自动化指针不可解析: ${auto}`);
            else if (spec.file !== auto) at(`自动化指针 ≠ test-index spec: ${auto} ≠ ${spec.file}`);
          }
        }
      }

      // 三个小节：固定顺序、各至少一行内容。
      const got = sections.map((s) => s.name);
      for (let k = 0; k < Math.max(got.length, CASE_SECTIONS.length); k++) {
        if (got[k] !== CASE_SECTIONS[k]) at(`小节顺序/集合错误（第 ${k + 1} 节应为 ${CASE_SECTIONS[k] ?? '（无）'}，得到 ${got[k] ?? '（无）'}）`);
      }
      for (const s of sections) if (!s.lines.some((l) => l.trim() !== '')) at(`小节 ${s.name} 内容为空`);
    }
  }

  return { violations, reportOnly, counts };
}

// ---------------- 磁盘装载 ----------------

async function loadInputs() {
  const registryText = await readFile(path.join(rootDir, TEST_CASES), 'utf8');
  const testIndexText = await readFile(path.join(rootDir, TEST_INDEX), 'utf8');
  const featureFiles = [];
  for (const fname of (await readdir(path.join(rootDir, FEATURES_DIR))).filter((n) => n.endsWith('.features.yaml')).sort()) {
    featureFiles.push({ name: `${FEATURES_DIR}/${fname}`, text: await readFile(path.join(rootDir, FEATURES_DIR, fname), 'utf8') });
  }
  const ledgerPath = path.join(rootDir, LEDGER_DOC);
  const ledgerText = existsSync(ledgerPath) ? await readFile(ledgerPath, 'utf8') : '{}';
  const spec = parseSpecDoc(await readFile(path.join(rootDir, SPEC_DOC), 'utf8'));
  if (spec.errors.length) throw new InputError(`${SPEC_DOC}: ${spec.errors.join('; ')}`);
  const prefixes = parsePrefixes(await readFile(path.join(rootDir, PREFIX_DOC), 'utf8'));
  if (!prefixes.size) throw new InputError(`无法从前缀表解析 token: ${PREFIX_DOC}`);
  // 用例文档目录可以不存在（WI8 之前的状态合法）：0 文档。
  const caseDocs = [];
  const caseDir = path.join(rootDir, CASE_DOCS_DIR);
  if (existsSync(caseDir)) {
    for (const fname of (await readdir(caseDir)).filter((n) => n.endsWith('.test-cases.md')).sort()) {
      caseDocs.push({ name: `${CASE_DOCS_DIR}/${fname}`, text: await readFile(path.join(caseDir, fname), 'utf8') });
    }
  }
  return { inputs: { registryText, testIndexText, featureFiles, ledgerText, caseDocs }, cfg: { families: spec.families, prefixes } };
}

// ---------------- 输出 ----------------

function printHuman(result) {
  const c = result.counts;
  console.log('[check-test-registry] TC 登记表检查');
  console.log(`  条目: ${c.entries}（active=${c.active} · deprecated=${c.deprecated} · retired=${c.retired}）`);
  console.log(`  投影: fluxSpecs=${c.specs} · unitTests=${c.unitTests}`);
  console.log(`  别名: 登记表 ${c.aliases} · 账本 ${c.ledgerAliases}（账本 ⊆ 登记表）`);
  console.log(`  用例文档: ${c.caseDocs} 份 / ${c.caseEntries} 条`);
  console.log(`  覆盖缺口（report-only）: ${c.gaps}`);
  for (const r of result.reportOnly) console.log(`  report-only: ${r}`);
  if (result.violations.length) {
    console.error(`[check-test-registry] 结构违规 ${result.violations.length} 项:`);
    for (const v of result.violations) console.error(`  - ${v}`);
    console.error('[check-test-registry] FAIL');
  } else {
    console.log('[check-test-registry] OK');
  }
}

function toJson(result) {
  return { ok: result.violations.length === 0, counts: result.counts, violations: result.violations, reportOnly: result.reportOnly };
}

// ---------------- --self-test（故障注入，内嵌不落盘） ----------------

export function selfTest() {
  const fails = [];
  const ok = (cond, label) => { if (!cond) fails.push(label); };
  const has = (res, needle, label) => ok(res.violations.some((v) => String(v).includes(needle)), `${label}: 未抓出（得到 ${JSON.stringify(res.violations)}）`);
  const clean = (res, label) => ok(res.violations.length === 0, `${label}: 应零违规（得到 ${JSON.stringify(res.violations)}）`);

  const cfg = fixtureCfg();
  const FEATURES = [
    { name: 'sal.features.yaml', text: 'schema: feature-registry/v1\nmodule: sal\nfeatures:\n  - id: SAL-ORDER-002\n    status: accepted\n  - id: SAL-RETURN-005\n    status: accepted\ntombstones: []\naliases: []\n' },
    { name: 'fin.features.yaml', text: 'schema: feature-registry/v1\nmodule: fin\nfeatures:\n  - id: FIN-VOUCHER-001\n    status: accepted\ntombstones: []\naliases: []\n' },
  ];
  const GREEN_REG = [
    'schema: test-case-registry/v1',
    'testCases:',
    '  - id: TC-SAL-0001',
    '    features:',
    '      - SAL-ORDER-002',
    '    type: e2e',
    '    automation: automated',
    '    owner: sal',
    '    issue: []',
    '    status: active',
    'tombstones: []',
    'aliases: []',
    '',
  ].join('\n');
  const GREEN_INDEX = JSON.stringify({ fluxSpecs: [{ file: 'a.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-ORDER-002'] }], unitTests: [] });
  const GREEN_LEDGER = JSON.stringify({ schema: 'id-ledger/v1', families: { TC: { aliases: [], issued: ['TC-SAL-0001'], tombstones: [] } } });
  const GREEN_CASE = [
    '# SAL 复杂业务用例',
    '',
    '## TC-SAL-0001 销售退货审批',
    '',
    '| 字段 | 内容 |',
    '|---|---|',
    '| 角色 | 销售员、审核人 |',
    '| 前置数据 | O2C 链路已审批出库单 |',
    '| 入口 | 销售退货单页 |',
    '| 复测频率 | quarterly（每季复测） |',
    '| 自动化指针 | a.flux-spec.ts |',
    '| 录屏指针 | pending:WI11 |',
    '| 关联 issue | [] |',
    '| 评审状态 | pending |',
    '',
    '### 步骤',
    '',
    '1. 建退货单并提交。',
    '',
    '### 可观察期望',
    '',
    '- approveStatus = APPROVED。',
    '',
    '### 清理',
    '',
    '- 无需清理：共享库期初重置。',
    '',
  ].join('\n');
  const run = (over = {}) => checkRegistry({ registryText: GREEN_REG, testIndexText: GREEN_INDEX, featureFiles: FEATURES, ledgerText: GREEN_LEDGER, caseDocs: [], ...over }, cfg);
  const withCase = (text, over = {}) => run({ caseDocs: [{ name: 'docs/testing/cases/sal.test-cases.md', text }], ...over });
  const withReg = (text) => run({ registryText: text });

  // 绿色 fixture 零误报
  {
    const res = run();
    clean(res, '绿色 fixture');
    ok(res.reportOnly.length === 0 && res.counts.entries === 1 && res.counts.specs === 1 && res.counts.gaps === 0, `绿色 fixture 计数: ${JSON.stringify(res.counts)}`);
  }
  // (1) 未知顶层键
  has(withReg(GREEN_REG.replace('tombstones: []', 'extra: 1\ntombstones: []')), '未知顶层键', '(1) 未知顶层键');
  // (2) 缺 schema（严格）
  has(withReg(GREEN_REG.replace('schema: test-case-registry/v1\n', '')), '缺 schema', '(2) 缺 schema');
  // (3) 重复 id
  has(withReg(GREEN_REG.replace('tombstones: []', '  - id: TC-SAL-0001\n    features: [SAL-ORDER-002]\n    type: e2e\n    automation: automated\n    owner: sal\n    issue: []\n    status: active\ntombstones: []')), '重复', '(3) 重复 id');
  // (4) 条目未知字段（legacy-alias 不是条目字段）
  has(withReg(GREEN_REG.replace('    status: active', '    status: active\n    legacy-alias: TC-SAL-0101')), '未知字段', '(4) 条目未知字段');
  // (5) 缺必填字段
  has(withReg(GREEN_REG.replace('    owner: sal\n', '')), '缺字段 owner', '(5) 缺必填字段');
  // (6) type 枚举坏
  has(withReg(GREEN_REG.replace('type: e2e', 'type: smoke')), 'type 非法', '(6) type 枚举');
  // (7) manual 缺 rationale
  has(withReg(GREEN_REG.replace('automation: automated', 'automation: manual')), '必须带 rationale', '(7) manual 缺 rationale');
  // (8) status 枚举坏
  has(withReg(GREEN_REG.replace('status: active', 'status: zombie')), 'status 非法', '(8) status 枚举');
  // (9) owner ≠ TC MOD
  has(withReg(GREEN_REG.replace('owner: sal', 'owner: fin')), '≠ TC MOD', '(9) owner/MOD 不一致');
  // (10) feature 模块 ≠ owner
  has(withReg(GREEN_REG.replace('      - SAL-ORDER-002', '      - FIN-VOUCHER-001')), '≠ owner', '(10) feature MOD ≠ owner');
  // (11) feature 未登记
  has(withReg(GREEN_REG.replace('      - SAL-ORDER-002', '      - SAL-GHOST-001')), '未登记', '(11) feature 未登记');
  // (12) issue 语法坏
  has(withReg(GREEN_REG.replace('    issue: []', '    issue: [ISSUE-1]')), 'issue id 语法坏', '(12) issue 语法');
  // (13) spec 引用未登记 TC
  has(run({ testIndexText: JSON.stringify({ fluxSpecs: [{ file: 'a.flux-spec.ts', tc: 'TC-SAL-0099', feat: ['SAL-ORDER-002'] }], unitTests: [] }) }), '引用了未登记 TC', '(13) 引用未登记 TC');
  // (14) features 漂移（登记表 ≠ spec）
  has(run({ testIndexText: JSON.stringify({ fluxSpecs: [{ file: 'a.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-RETURN-005'] }], unitTests: [] }) }), 'features 漂移', '(14) features 漂移');
  // (15) retired 被 spec 引用 → 红
  has(withReg(GREEN_REG.replace('status: active', 'status: retired')), '引用了 retired TC', '(15) retired 被引用');
  // (16) deprecated 被 spec 引用 → report-only，不红
  {
    const res = withReg(GREEN_REG.replace('status: active', 'status: deprecated'));
    clean(res, '(16) deprecated 被引用不该红');
    ok(res.reportOnly.some((r) => r.includes('deprecated')), '(16) deprecated 应进 report-only');
  }
  // (17) 无 spec 的 active 条目 → 不误报，计覆盖缺口
  {
    const res = run({ testIndexText: JSON.stringify({ fluxSpecs: [], unitTests: [] }) });
    clean(res, '(17) 无 spec 条目不该红');
    ok(res.counts.gaps === 1 && res.reportOnly.some((r) => r.includes('已登记未实现')), '(17) 无 spec active 应计覆盖缺口');
  }
  // (18) 别名源重复
  {
    const aliases = 'aliases:\n  - from: TC-SAL-1098\n    to: TC-SAL-0001\n  - from: TC-SAL-1098\n    to: TC-SAL-0001\n';
    has(withReg(GREEN_REG.replace('aliases: []\n', aliases)), '别名源重复', '(18) 别名源重复');
  }
  // (19) 别名源 active（信封）
  has(withReg(GREEN_REG.replace('aliases: []\n', 'aliases:\n  - from: TC-SAL-0001\n    to: TC-SAL-0001\n')), '别名', '(19) 别名源 active/自指');
  // (20) 别名目标悬空（信封）
  has(withReg(GREEN_REG.replace('aliases: []\n', 'aliases:\n  - from: TC-SAL-1098\n    to: TC-SAL-9999\n')), '别名目标不可解析', '(20) 别名目标悬空');
  // (21) 别名成环（信封）
  has(withReg(GREEN_REG.replace('aliases: []\n', 'aliases:\n  - from: TC-SAL-1098\n    to: TC-SAL-1099\n  - from: TC-SAL-1099\n    to: TC-SAL-1098\n')), '别名成环', '(21) 别名成环');
  // (22) 账本别名 ⊆ 登记表别名：非空 fixture 的正向证明（不 vacuous）
  {
    const reg = GREEN_REG.replace('aliases: []\n', 'aliases:\n  - from: TC-SAL-1098\n    to: TC-SAL-0001\n');
    const ledger = JSON.stringify({ schema: 'id-ledger/v1', families: { TC: { aliases: [{ family: 'TC', from: 'TC-SAL-1098', to: 'TC-SAL-0001' }], issued: ['TC-SAL-0001'], tombstones: [] } } });
    const res = run({ registryText: reg, ledgerText: ledger });
    clean(res, '(22) 非空别名子集');
    ok(res.counts.aliases === 1 && res.counts.ledgerAliases === 1, '(22) 非空别名子集计数');
  }
  // (23) 账本别名超前于登记表 → 红
  {
    const ledger = JSON.stringify({ schema: 'id-ledger/v1', families: { TC: { aliases: [{ family: 'TC', from: 'TC-SAL-1097', to: 'TC-SAL-0001' }], issued: ['TC-SAL-0001'], tombstones: [] } } });
    has(run({ ledgerText: ledger }), '账本不得超前', '(23) 账本别名超前');
  }
  // (24) 条目未排序（严格）
  {
    const unsorted = GREEN_REG.replace('testCases:\n', 'testCases:\n  - id: TC-SAL-0002\n    features: [SAL-ORDER-002]\n    type: e2e\n    automation: automated\n    owner: sal\n    issue: []\n    status: active\n');
    has(withReg(unsorted), '未按 id 升序', '(24) 未排序');
  }
  // (25) test-index 内同一 TC 重复
  has(run({ testIndexText: JSON.stringify({ fluxSpecs: [{ file: 'a.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-ORDER-002'] }, { file: 'b.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-ORDER-002'] }], unitTests: [] }) }), '在多个 spec 中重复', '(25) test-index 重复 TC');
  // (26) unit test 引用未登记 TC
  has(run({ testIndexText: JSON.stringify({ fluxSpecs: [{ file: 'a.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-ORDER-002'] }], unitTests: [{ file: 'XTest_TC_SAL_0100.java', className: 'XTest_TC_SAL_0100', tc: 'TC-SAL-0100' }] }) }), '引用了未登记 TC', '(26) unit 引用未登记 TC');
  // (27) 用例文档绿色 fixture（8 行表 + 3 小节 + 受控词表 + 指针交叉）
  {
    const res = withCase(GREEN_CASE);
    clean(res, '(27) 用例文档绿色 fixture');
    ok(res.counts.caseDocs === 1 && res.counts.caseEntries === 1, `(27) 用例文档计数: ${JSON.stringify(res.counts)}`);
  }
  // (28) 用例文档目录缺失 → 合法 0 文档
  {
    const res = run({ caseDocs: [] });
    clean(res, '(28) 目录缺失应合法');
    ok(res.counts.caseDocs === 0 && res.counts.caseEntries === 0, '(28) 目录缺失应计 0 文档');
  }
  // (29) 同一 TC 跨文档重复
  has(run({ caseDocs: [{ name: 'docs/testing/cases/sal.test-cases.md', text: GREEN_CASE }, { name: 'docs/testing/cases/fin.test-cases.md', text: GREEN_CASE.replace('# SAL', '# FIN') }] }), 'TC 重复', '(29) 跨文档重复 TC');
  // (30) 未登记 TC
  has(withCase(GREEN_CASE.replace('## TC-SAL-0001', '## TC-SAL-0099')), '未在登记表登记', '(30) 未登记 TC');
  // (31) 缺字段（8 行表少一行）
  has(withCase(GREEN_CASE.replace('| 评审状态 | pending |\n', '')), '恰好 8 行', '(31) 缺字段');
  // (32) 字段乱序
  has(withCase(GREEN_CASE.replace('| 角色 | 销售员、审核人 |\n| 前置数据 | O2C 链路已审批出库单 |\n| 入口 | 销售退货单页 |', '| 入口 | 销售退货单页 |\n| 前置数据 | O2C 链路已审批出库单 |\n| 角色 | 销售员、审核人 |')), '顺序错误', '(32) 字段乱序');
  // (33) 非法评审状态
  has(withCase(GREEN_CASE.replace('| 评审状态 | pending |', '| 评审状态 | reviewed |')), '评审状态非法', '(33) 非法评审状态');
  // (34) approved 缺 reviewer/date
  has(withCase(GREEN_CASE.replace('| 评审状态 | pending |', '| 评审状态 | approved |')), '评审状态非法', '(34) approved 缺 reviewer/date');
  // (35) approved 日期非法
  has(withCase(GREEN_CASE.replace('| 评审状态 | pending |', '| 评审状态 | approved（reviewer: alice, date: 2026-02-31） |')), '日期非法', '(35) approved 日期非法');
  // (36) automated TC 的自动化指针写成 manual
  has(withCase(GREEN_CASE.replace('| 自动化指针 | a.flux-spec.ts |', '| 自动化指针 | manual |')), '不得为 manual', '(36) automation 与指针不一致（automated→manual）');
  // (37) 自动化指针 ≠ test-index spec
  has(withCase(GREEN_CASE.replace('| 自动化指针 | a.flux-spec.ts |', '| 自动化指针 | b.flux-spec.ts |')), '≠ test-index spec', '(37) 自动化指针漂移');
  // (38) manual TC 的自动化指针必须是 manual
  has(withCase(GREEN_CASE, { registryText: GREEN_REG.replace('automation: automated', 'automation: manual').replace('    status: active', '    rationale: 人工验收 UI\n    status: active') }), '必须为 manual', '(38) automation manual → 指针 manual');
  // (39) 录屏指针在 WI11 前必须 pending:WI11
  has(withCase(GREEN_CASE.replace('| 录屏指针 | pending:WI11 |', '| 录屏指针 | pending:WI12 |')), 'pending:WI11', '(39) 录屏指针非法');
  // (40) WI14 前关联 issue 必须为空
  has(withCase(GREEN_CASE.replace('| 关联 issue | [] |', '| 关联 issue | [ISSUE-SAL-0001] |')), '必须为空列表', '(40) 关联 issue 非空');
  // (41) 缺小节
  has(withCase(GREEN_CASE.replace('### 清理\n\n- 无需清理：共享库期初重置。\n', '')), '小节顺序/集合错误', '(41) 缺小节');
  // (42) 复测频率 token 非法
  has(withCase(GREEN_CASE.replace('| 复测频率 | quarterly（每季复测） |', '| 复测频率 | weekly（每周） |')), '复测频率非法', '(42) 复测频率非法');
  // (43) 未转义的 | 把一行切成三列
  has(withCase(GREEN_CASE.replace('| 角色 | 销售员、审核人 |', '| 角色 | 销售员 | 审核人 |')), '元数据行坏', '(43) 未转义 |');
  // (44) 字段重复
  has(withCase(GREEN_CASE.replace('| 入口 | 销售退货单页 |', '| 角色 | 销售员 |')), '元数据字段重复', '(44) 字段重复');
  // (45) TC 非 active（deprecated）
  has(run({ registryText: GREEN_REG.replace('status: active', 'status: deprecated'), caseDocs: [{ name: 'docs/testing/cases/sal.test-cases.md', text: GREEN_CASE }] }), '不是 active', '(45) deprecated TC 入用例文档');

  if (fails.length) {
    for (const f of fails) console.error(`[check-test-registry] self-test FAIL: ${f}`);
    console.error(`[check-test-registry] self-test FAIL (${fails.length})`);
    return 1;
  }
  console.log('[check-test-registry] self-test OK（绿色 fixture + 45 类故障注入：schema/字段/枚举/唯一性/owner/feature/issue/status/交叉一致性/别名子集/用例文档）');
  return 0;
}

// ---------------- main ----------------

async function main() {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--self-test')) {
      if (args.length > 1) { console.error('--self-test 不接受其他参数'); return 2; }
      return selfTest();
    }
    if (args.some((a) => !['--json'].includes(a))) { console.error(`未知参数: ${args.join(' ')}`); return 2; }
    const { inputs, cfg } = await loadInputs();
    const result = checkRegistry(inputs, cfg);
    if (args.includes('--json')) console.log(JSON.stringify(toJson(result), null, 2));
    else printHuman(result);
    return result.violations.length ? 1 : 0;
  } catch (e) {
    if (e instanceof InputError) { console.error(`[check-test-registry] 输入错误: ${e.message}`); return 2; }
    console.error(`[check-test-registry] 操作性失败: ${e.message}`);
    return 2;
  }
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(`[check-test-registry] operational failure: ${e.message}`); process.exitCode = 2; });
}
