#!/usr/bin/env node
// alloc-test-case.mjs — TC 编号分配器：登记表 docs/testing/test-cases.yaml 的唯一新编号写入口。
//
// Spec: docs/architecture/test-annotation.md（§8 分配器）
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-21-2135-1-wi6-test-case-registry.md Phase 2
// ID 规范: docs/context/id-namespaces.md（TC 族 grammar 的唯一书写处；本工具不内嵌第二份 TC 正则）
//
// Usage:
//   node tools/alloc-test-case.mjs --mod <mod> --features <csv> [--type e2e|unit|integration]
//                                  [--automation automated|manual] [--issue <csv>]
//                                  [--rationale <text>] [--dry-run]
//   node tools/alloc-test-case.mjs --self-test
//
// 分配规则（只增不改，docs/context/id-namespaces.md §4.5）：
//   NNNN = 该模块登记表全部条目（含 deprecated/retired）与信封 aliases 中该模块 canonical/别名 id
//   的最大 4 位编号 + 1；4 位零填充；不重用、不补空洞、不因删除回退；跨 9999 拒绝。
//
// 写后必须运行 `node tools/check-id-lifecycle.mjs --update` 入账（本工具不自写账本）。
// Exit codes: 0 = 分配成功（--dry-run 只打印），1 = 校验违规 / 登记表红，2 = 用法错 / IO 失败。
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs（经 tools/lib/registry.mjs）。

import { readFile, writeFile, rename, readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import { parseRegistry, validateRegistry, sortRegistry, serializeRegistry } from './lib/registry.mjs';
import { parseSpecDoc, parsePrefixes } from './check-id-lifecycle.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

const TEST_CASES = 'docs/testing/test-cases.yaml';
const SPEC_DOC = 'docs/context/id-namespaces.md';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const FEATURES_DIR = 'docs/requirements/features';

const ENTRY_FIELDS = ['id', 'features', 'type', 'automation', 'owner', 'issue', 'status', 'rationale'];
const TYPES = new Set(['e2e', 'unit', 'integration']);
const AUTOMATIONS = new Set(['automated', 'manual']);
const TC_ID_RE = /^TC-([A-Z][A-Z0-9]*)-(\d{4})$/;

class InputError extends Error {}

// ---------------- 纯函数：参数、编号、校验、写回 ----------------

export function parseCsv(value) {
  return String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

export function parseArgs(argv) {
  const req = { mod: null, features: [], type: 'e2e', automation: 'automated', issue: [], rationale: null, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') { req.dryRun = true; continue; }
    if (!arg.startsWith('--')) throw new InputError(`未知参数: ${arg}`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new InputError(`${arg} 需要值`);
    i++;
    if (arg === '--mod') req.mod = value;
    else if (arg === '--features') req.features = parseCsv(value);
    else if (arg === '--type') req.type = value;
    else if (arg === '--automation') req.automation = value;
    else if (arg === '--issue') req.issue = parseCsv(value);
    else if (arg === '--rationale') req.rationale = value;
    else throw new InputError(`未知参数: ${arg}`);
  }
  if (!req.mod) throw new InputError('缺少 --mod <mod>');
  if (!req.features.length) throw new InputError('缺少 --features <csv>（至少一个 FEAT id）');
  return req;
}

// 模块内最大编号 + 1：条目（含 retired/deprecated）与信封 aliases 的 from/to 都参与；跨模块互不影响。
export function nextTcNumber({ entries = [], aliases = [], mod }) {
  const modUp = String(mod).toUpperCase();
  let max = 0;
  const consider = (id) => {
    const m = String(id ?? '').match(TC_ID_RE);
    if (!m || m[1].toUpperCase() !== modUp) return;
    max = Math.max(max, Number(m[2]));
  };
  for (const e of entries) consider(e && e.id);
  for (const a of aliases) { consider(a && a.from); consider(a && a.to); }
  const next = max + 1;
  if (next > 9999) return { next: null, error: `${modUp} 模块编号已用尽（max=${max}），跨 9999 拒绝分配` };
  return { next, max };
}

export function validateRequest({ request, families, prefixes, featureIds }) {
  const violations = [];
  const mod = String(request.mod ?? '').toLowerCase();
  if (!/^[a-z][a-z0-9]*$/.test(mod)) violations.push(`MOD 非法: ${JSON.stringify(request.mod)}（须为前缀表 token）`);
  else if (!prefixes.has(mod)) violations.push(`MOD "${request.mod}" 不在前缀表（${PREFIX_DOC}）`);
  const tcRe = families.get('TC')?.re;
  const featRe = families.get('FEAT')?.re;
  const issueRe = families.get('ISSUE')?.re;
  if (!tcRe || !featRe || !issueRe) violations.push(`${SPEC_DOC}: 族表缺 TC/FEAT/ISSUE grammar`);
  const seen = new Set();
  for (const id of request.features) {
    if (seen.has(id)) violations.push(`feature 重复: ${id}`);
    seen.add(id);
    if (featRe && !featRe.test(id)) { violations.push(`feature id 语法坏: ${id}`); continue; }
    const featureMod = String(id).split('-')[0].toLowerCase();
    if (featureMod !== mod) violations.push(`feature ${id} 的模块 ${featureMod.toUpperCase()} ≠ --mod ${mod.toUpperCase()}（同模块归属）`);
    if (!featureIds.has(id)) violations.push(`feature 未登记: ${id}（docs/requirements/features/*.features.yaml）`);
  }
  if (!TYPES.has(request.type)) violations.push(`--type 非法: ${JSON.stringify(request.type)}（允许 e2e|unit|integration）`);
  if (!AUTOMATIONS.has(request.automation)) violations.push(`--automation 非法: ${JSON.stringify(request.automation)}（允许 automated|manual）`);
  if (request.automation === 'manual' && !String(request.rationale ?? '').trim()) violations.push('--automation manual 必须带 --rationale <为什么不能自动化>');
  for (const id of request.issue) if (issueRe && !issueRe.test(id)) violations.push(`issue id 语法坏: ${id}（ISSUE 登记表未交付，只校验语法）`);
  return violations;
}

export function buildEntry(request, id) {
  const entry = {
    id,
    features: [...request.features].sort(),
    type: request.type,
    automation: request.automation,
    owner: String(request.mod).toLowerCase(),
    issue: [...request.issue],
    status: 'active',
  };
  if (request.rationale != null) entry.rationale = request.rationale;
  return entry;
}

// 校验登记表与请求 → 计算下一个编号 → 返回排序后的新文本（不写盘）。
export function planAllocation({ registryText, request, families, prefixes, featureIds }) {
  const violations = [];
  let reg;
  try { reg = parseRegistry(registryText, { kind: 'test-case-registry', file: TEST_CASES }); }
  catch (e) { return { violations: [`${TEST_CASES}: 登记表不可解析: ${e.message}`], id: null, nextText: null }; }
  violations.push(...validateRegistry(reg, { kind: 'test-case-registry', file: TEST_CASES, strict: true }).violations);
  violations.push(...validateRequest({ request, families, prefixes, featureIds }));
  if (violations.length) return { violations, id: null, nextText: null };
  const entries = Array.isArray(reg.doc.testCases) ? reg.doc.testCases : [];
  const { next, error } = nextTcNumber({ entries, aliases: reg.aliases, mod: request.mod });
  if (error) return { violations: [error], id: null, nextText: null };
  const id = `TC-${String(request.mod).toUpperCase()}-${String(next).padStart(4, '0')}`;
  const doc = structuredClone(reg.doc);
  doc.testCases = [...entries, buildEntry(request, id)];
  const sorted = sortRegistry({ kind: 'test-case-registry', doc });
  return { violations: [], id, nextText: serializeRegistry(sorted, { format: 'yaml' }) };
}

// 写盘只由显式调用触发；--dry-run 绝不写。
export function persistAllocation(plan, { dryRun = false, write } = {}) {
  if (!plan || !plan.id || plan.nextText == null) throw new InputError('planAllocation 未产出可写结果');
  if (dryRun) return { written: false };
  if (typeof write !== 'function') throw new InputError('persistAllocation 需要 write 函数');
  write(plan.nextText);
  return { written: true };
}

// ---------------- 磁盘装载与 CLI ----------------

async function loadFeatureIds() {
  const ids = new Set();
  const dir = path.join(rootDir, FEATURES_DIR);
  const names = await readdir(dir);
  for (const name of names.filter((n) => n.endsWith('.features.yaml')).sort()) {
    const reg = parseRegistry(await readFile(path.join(dir, name), 'utf8'), { kind: 'feature-registry', file: `${FEATURES_DIR}/${name}` });
    const list = Array.isArray(reg.doc.features) ? reg.doc.features : [];
    for (const f of list) if (f && typeof f.id === 'string') ids.add(f.id);
  }
  return ids;
}

async function loadFamilies() {
  const spec = parseSpecDoc(await readFile(path.join(rootDir, SPEC_DOC), 'utf8'));
  if (spec.errors.length) throw new InputError(`${SPEC_DOC}: ${spec.errors.join('; ')}`);
  return spec.families;
}

async function loadPrefixes() {
  const prefixes = parsePrefixes(await readFile(path.join(rootDir, PREFIX_DOC), 'utf8'));
  if (!prefixes.size) throw new InputError(`无法从前缀表解析 token: ${PREFIX_DOC}`);
  return prefixes;
}

async function atomicWrite(rel, text) {
  const abs = path.join(rootDir, rel);
  const tmp = `${abs}.tmp-${process.pid}`;
  await writeFile(tmp, text, 'utf8');
  await rename(tmp, abs);
}

async function runAllocate(argv) {
  const request = parseArgs(argv);
  const families = await loadFamilies();
  const prefixes = await loadPrefixes();
  const featureIds = await loadFeatureIds();
  const abs = path.join(rootDir, TEST_CASES);
  if (!existsSync(abs)) throw new InputError(`${TEST_CASES} 不存在：登记表是分配面，先建立登记表`);
  const plan = planAllocation({ registryText: await readFile(abs, 'utf8'), request, families, prefixes, featureIds });
  if (plan.violations.length) {
    console.error(`[alloc-test-case] 拒绝分配（${plan.violations.length} 项）：`);
    for (const v of plan.violations) console.error(`  - ${v}`);
    return 1;
  }
  console.log(`[alloc-test-case] 分配 ${plan.id}（${request.features.join(', ')} · type=${request.type} · automation=${request.automation} · owner=${String(request.mod).toLowerCase()}）`);
  if (request.dryRun) { console.log('[alloc-test-case] --dry-run：未写盘'); return 0; }
  await atomicWrite(TEST_CASES, plan.nextText);
  console.log(`[alloc-test-case] 已写回 ${TEST_CASES}（按 id 排序，原子写）`);
  console.log(`[alloc-test-case] 下一步：node tools/check-id-lifecycle.mjs --update  （把新编号入账）`);
  return 0;
}

// ---------------- --self-test（内嵌 fixture，不落盘） ----------------

export function selfTest() {
  const fails = [];
  const ok = (cond, label) => { if (!cond) fails.push(label); };
  const has = (arr, needle, label) => ok(Array.isArray(arr) && arr.some((v) => String(v).includes(needle)), `${label}: 未抓出（得到 ${JSON.stringify(arr)}）`);
  const spec = parseSpecDoc(FIXTURE_SPEC);
  const families = spec.families;
  const prefixes = new Set(['sal', 'fin', 'inv']);
  const featureIds = new Set(['SAL-ORDER-002', 'SAL-RETURN-005', 'FIN-VOUCHER-001']);
  const base = { families, prefixes, featureIds };
  const GREEN = [
    'schema: test-case-registry/v1',
    'testCases:',
    '  - id: TC-FIN-0003',
    '    features:',
    '      - FIN-VOUCHER-001',
    '    type: e2e',
    '    automation: automated',
    '    owner: fin',
    '    issue: []',
    '    status: active',
    '  - id: TC-SAL-0002',
    '    features:',
    '      - SAL-ORDER-002',
    '    type: e2e',
    '    automation: automated',
    '    owner: sal',
    '    issue: []',
    '    status: active',
    '  - id: TC-SAL-0005',
    '    features:',
    '      - SAL-RETURN-005',
    '    type: e2e',
    '    automation: automated',
    '    owner: sal',
    '    issue: []',
    '    status: retired',
    'tombstones: []',
    'aliases:',
    '  - from: TC-SAL-0099',
    '    to: TC-SAL-0005',
    '',
  ].join('\n');
  const request = { mod: 'sal', features: ['SAL-ORDER-002'], type: 'e2e', automation: 'automated', issue: [], rationale: null, dryRun: false };
  const plan = (regText, req = request) => planAllocation({ registryText: regText, request: req, ...base });

  // 绿色：max(含 retired 0005 与别名 0099)+1 = 0100；跨模块独立（fin 0003 → 0004）
  {
    const p = plan(GREEN);
    ok(p.violations.length === 0, `绿色 fixture 应零违规: ${JSON.stringify(p.violations)}`);
    ok(p.id === 'TC-SAL-0100', `sal 下一个编号应为 TC-SAL-0100（含 retired 与别名），得到 ${p.id}`);
    ok(plan(GREEN, { ...request, mod: 'fin', features: ['FIN-VOUCHER-001'] }).id === 'TC-FIN-0004', 'fin 编号应独立（TC-FIN-0004）');
    ok(/id: TC-SAL-0100/.test(p.nextText) && p.nextText.includes('status: active'), '写回文本应含新条目');
  }
  // 注入 (1) 非法 MOD
  has(plan(GREEN, { ...request, mod: 'zz' }).violations, '不在前缀表', '(1) 非法 MOD');
  // 注入 (2) feature 未登记
  has(plan(GREEN, { ...request, features: ['SAL-GHOST-001'] }).violations, '未登记', '(2) feature 未登记');
  // 注入 (3) feature 语法坏
  has(plan(GREEN, { ...request, features: ['sal-order-002'] }).violations, '语法坏', '(3) feature 语法坏');
  // 注入 (4) 跨模块 feature
  has(plan(GREEN, { ...request, features: ['FIN-VOUCHER-001'] }).violations, '同模块归属', '(4) 跨模块 feature');
  // 注入 (5) type 枚举
  has(plan(GREEN, { ...request, type: 'smoke' }).violations, '--type 非法', '(5) type 枚举');
  // 注入 (6) automation 枚举
  has(plan(GREEN, { ...request, automation: 'robot' }).violations, '--automation 非法', '(6) automation 枚举');
  // 注入 (7) manual 缺 rationale
  has(plan(GREEN, { ...request, automation: 'manual' }).violations, '必须带 --rationale', '(7) manual 缺 rationale');
  ok(plan(GREEN, { ...request, automation: 'manual', rationale: '人工验收 UI' }).violations.length === 0, 'manual + rationale 应通过');
  // 注入 (8) issue 语法
  has(plan(GREEN, { ...request, issue: ['ISSUE-1'] }).violations, 'issue id 语法坏', '(8) issue 语法');
  // 注入 (9) 跨 9999
  {
    const p = nextTcNumber({ entries: [{ id: 'TC-SAL-9999' }], aliases: [], mod: 'sal' });
    ok(p.next === null && /9999/.test(p.error), '(9) 跨 9999 拒绝');
  }
  // 注入 (10) 登记表信封坏（缺三键 + 未知顶层键，严格模式）
  has(plan('schema: test-case-registry/v1\ntestCases: []\nextra: 1\n').violations, '未知顶层键', '(10) 登记表信封坏');
  // 注入 (11) 登记表不可解析
  has(plan('testCases: [unclosed\n').violations, '不可解析', '(11) 登记表不可解析');
  // 注入 (12) --dry-run 不写盘 / 显式写盘一次
  {
    const writes = [];
    const p = plan(GREEN);
    const dry = persistAllocation(p, { dryRun: true, write: (t) => writes.push(t) });
    ok(dry.written === false && writes.length === 0, '(12a) --dry-run 必须不写盘');
    const wet = persistAllocation(p, { dryRun: false, write: (t) => writes.push(t) });
    ok(wet.written === true && writes.length === 1 && writes[0] === p.nextText, '(12b) 非 dry-run 只写一次且内容为计划文本');
  }

  if (fails.length) {
    for (const f of fails) console.error(`[alloc-test-case] self-test FAIL: ${f}`);
    console.error(`[alloc-test-case] self-test FAIL (${fails.length})`);
    return 1;
  }
  console.log('[alloc-test-case] self-test OK（max+1 含 retired/别名 · 跨模块独立 · MOD/feature/枚举/归属拒绝 · 跨 9999 · dry-run 不写盘）');
  return 0;
}

const FIXTURE_SPEC = [
  '| Family | Grammar | Scope | Allocator | Registry | Lifecycle | Tombstone | Enforcement | Consumers |',
  '|---|---|---|---|---|---|---|---|---|',
  '| FEAT | `^[A-Z][A-Z0-9]*-(?:[A-Z][A-Z0-9]*)(?:_[A-Z][A-Z0-9]*)?-\\d{3}$` | s | a | r | l | t | enforced | c |',
  '| TC | `^TC-[A-Z][A-Z0-9]*-\\d{4}$` | s | a | r | l | t | enforced | c |',
  '| ISSUE | `^ISSUE-[A-Z][A-Z0-9]*-\\d{4}$` | s | a | r | l | t | declared | c |',
  '| RUN | `^RUN-\\d{8}T\\d{6}Z$` | s | a | r | l | t | declared | c |',
  '| ANN | `^ANN-[A-Z][A-Z0-9]*-\\d{3}$` | s | a | r | l | t | enforced | c |',
  '| UC | `^UC-[A-Z][A-Z0-9]*-\\d{2,3}$` | s | a | r | l | t | enforced | c |',
  '| US | `^US-[A-Z][A-Z0-9]*-\\d{2}$` | s | a | r | l | t | enforced | c |',
  '| WI | `^(?:WI\\d+|WI-[A-Z][A-Z0-9]*)$` | s | a | r | l | t | enforced | c |',
  '| MC | `^MC-\\d{2}$` | s | a | r | l | t | external | c |',
  '| GAP | `^GAP-[a-z0-9][a-z0-9-]*$` | s | a | r | l | t | external | c |',
  '| DOC | `^DOC-\\d{4}$` | s | a | r | l | t | enforced | c |',
].join('\n');

// ---------------- main ----------------

async function main() {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--self-test')) {
      if (args.length > 1) { console.error('--self-test 不接受其他参数'); return 2; }
      return selfTest();
    }
    return await runAllocate(args);
  } catch (e) {
    if (e instanceof InputError) { console.error(`[alloc-test-case] 输入错误: ${e.message}`); return 2; }
    console.error(`[alloc-test-case] 操作性失败: ${e.message}`);
    return 2;
  }
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(`[alloc-test-case] operational failure: ${e.message}`); process.exitCode = 2; });
}
