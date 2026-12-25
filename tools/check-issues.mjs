#!/usr/bin/env node
// check-issues.mjs — ISSUE 登记表校验器：信封/字段 schema、枚举、唯一性、affectedFeatures 引用、
// TC `issue` 引用存在性、legacy alias 消费方存在性、legacy-map 覆盖与互斥、墓碑不变量。
//
// Spec: docs/issues/README.md（契约唯一表述）
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-22-1100-1-wi14-issue-registry.md
// ID 规范: docs/context/id-namespaces.md（ISSUE 族 grammar 的唯一书写处；本工具经 parseSpecDoc 复用，不内嵌第二份 ISSUE 正则）
// 信封: docs/architecture/registry-schema.md / tools/lib/registry.mjs（issue-registry/v1，strict）
//
// Decision（TC 引用校验挂载点）：TC `issue` 字段 → ISSUE 存在性校验**挂在本工具**（不在 check-test-registry）——
// 存在性真相源是 ISSUE 登记表，由本工具拥有；check-test-registry 保持只校验语法。
//
// Usage:
//   node tools/check-issues.mjs            # 校验（exit 0/1/2）
//   node tools/check-issues.mjs --json     # 机器可读摘要
//   node tools/check-issues.mjs --self-test  # 故障注入自检（内嵌 fixture，不落盘）
//
// 输入面：docs/issues/<mod>.issues.yaml（登记表）· docs/issues/legacy-map.yaml（吸收清单）
//        · docs/requirements/features/*.features.yaml（特性存在性）· docs/testing/test-cases.yaml（TC issue 引用）
//        · docs/bugs/*.md（bug 文件名 alias 消费方）· docs/context/id-namespaces.md / feature-module-prefixes.md
// Exit codes: 0 = 通过（coverage 缺口 report-only 如实打印，Decision 5）, 1 = 结构性违规, 2 = 用法错 / IO 或解析失败。
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs（经 tools/lib/registry.mjs 与顶层 import）。

import { readFile, readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import { parseRegistry, validateRegistry } from './lib/registry.mjs';
import { load as yamlLoad } from './vendor/js-yaml.mjs';
import { parseSpecDoc, parsePrefixes, fixtureCfg } from './check-id-lifecycle.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

const ISSUES_DIR = 'docs/issues';
const LEGACY_MAP = 'docs/issues/legacy-map.yaml';
const FEATURES_DIR = 'docs/requirements/features';
const TEST_CASES = 'docs/testing/test-cases.yaml';
const BUGS_DIR = 'docs/bugs';
const SPEC_DOC = 'docs/context/id-namespaces.md';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const LEGACY_MAP_SCHEMA = 'issue-legacy-map/v1';

const ENTRY_FIELDS = ['id', 'kind', 'status', 'severity', 'owner', 'affectedFeatures', 'foundBy', 'links', 'regression', 'legacyAliases', 'resolution'];
const REQUIRED_FIELDS = ['id', 'kind', 'status', 'owner', 'affectedFeatures', 'foundBy'];
const ISSUE_KINDS = new Set(['defect', 'gap', 'risk', 'question']);
const ISSUE_STATUSES = new Set(['open', 'in-progress', 'resolved', 'closed', 'retired']);
const ISSUE_SEVERITIES = new Set(['critical', 'major', 'minor', 'low']);
const CLOSED_LIKE = new Set(['resolved', 'closed']);
const LEGACY_MAP_KEYS = ['schema', 'absorbed'];
const ABSORBED_FIELDS = ['file', 'reason'];
const BUG_FILE_RE = /^docs\/bugs\/\d{4}-[^/]+\.md$/;
const GAP_ALIAS_RE = /^kms:GAP-[a-z0-9][a-z0-9-]*$/;

class InputError extends Error {}

const modOfIssue = (id) => String(id).split('-')[1] || '';

// ---------------- 核心校验（纯函数，--self-test 复用） ----------------

export function checkIssues(inputs, cfg) {
  const violations = [];
  const reportOnly = [];
  const counts = { files: 0, issues: 0, byStatus: {}, bySeverity: { critical: 0, major: 0, minor: 0, low: 0 }, legacyAliases: 0, absorbed: 0, bugNotes: 0, coverage: 0, tcIssueRefs: 0 };
  const issueRe = cfg.families.get('ISSUE')?.re;
  const tcRe = cfg.families.get('TC')?.re;

  // 特性登记表：id 存在性唯一来源
  const featureIds = new Set();
  for (const { name: fname, text } of inputs.featureFiles || []) {
    let freg;
    try { freg = parseRegistry(text, { kind: 'feature-registry', file: fname }); }
    catch (e) { violations.push(`${fname}: 特性登记表不可解析: ${e.message}`); continue; }
    for (const f of Array.isArray(freg.doc.features) ? freg.doc.features : []) if (f && typeof f.id === 'string') featureIds.add(f.id);
  }

  // TC 登记表：TC 存在性 + TC `issue` 引用收集（Decision：存在性校验挂本工具）
  let tcReg = null;
  try { tcReg = parseRegistry(inputs.testCasesText, { kind: 'test-case-registry', file: TEST_CASES }); }
  catch (e) { violations.push(`${TEST_CASES}: TC 登记表不可解析: ${e.message}`); }
  const tcIds = new Set();
  const tcIssueRefs = [];
  const issueTargetedTcs = new Map(); // ISSUE id → Set(TC id)：TC.issue 反向投影（WI15 权威反向投影）
  if (tcReg) {
    for (const t of Array.isArray(tcReg.doc.testCases) ? tcReg.doc.testCases : []) {
      if (!t || typeof t.id !== 'string') continue;
      tcIds.add(t.id);
      if (Array.isArray(t.issue)) for (const iid of t.issue) if (typeof iid === 'string' && iid) {
        tcIssueRefs.push({ tc: t.id, issue: iid });
        if (!issueTargetedTcs.has(iid)) issueTargetedTcs.set(iid, new Set());
        issueTargetedTcs.get(iid).add(t.id);
      }
    }
  }
  counts.tcIssueRefs = tcIssueRefs.length;

  // bug note 文件面（legacy 覆盖判据的唯一来源）
  const bugNotes = new Set(Array.isArray(inputs.bugFiles) ? inputs.bugFiles : []);
  counts.bugNotes = bugNotes.size;

  // ISSUE 登记表：逐文件装载
  const issueById = new Map();
  const aliasOwner = new Map();
  const bugAliases = new Set();
  for (const { name, text } of inputs.issueFiles || []) {
    const m = /^docs\/issues\/([a-z][a-z0-9]*)\.issues\.yaml$/.exec(name);
    if (!m) { violations.push(`${name}: 文件名必须为 docs/issues/<mod>.issues.yaml（mod ∈ 前缀表）`); continue; }
    const mod = m[1];
    if (!cfg.prefixes.has(mod)) violations.push(`${name}: MOD ${mod} 不在前缀表`);
    counts.files++;
    let reg = null;
    try { reg = parseRegistry(text, { kind: 'issue-registry', file: name }); }
    catch (e) { violations.push(`${name}: 登记表不可解析: ${e.message}`); continue; }
    violations.push(...validateRegistry(reg, { kind: 'issue-registry', file: name, strict: true }).violations);
    if (!issueRe) violations.push(`${SPEC_DOC}: 族表缺 ISSUE grammar`);
    for (const raw of Array.isArray(reg.doc.issues) ? reg.doc.issues : []) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { violations.push(`${name}: 条目必须是映射`); continue; }
      const id = raw.id;
      if (typeof id !== 'string' || !id) continue; // 信封已报
      const at = (msg) => violations.push(`${name}: ${id}: ${msg}`);
      if (issueById.has(id)) violations.push(`${name}: ISSUE id 跨文件重复: ${id}（先见于 ${issueById.get(id)}）`);
      else issueById.set(id, name);
      counts.issues++;
      for (const key of Object.keys(raw)) if (!ENTRY_FIELDS.includes(key)) at(`未知字段 ${key}（允许 ${ENTRY_FIELDS.join('|')}）`);
      for (const key of REQUIRED_FIELDS) if (!(key in raw)) at(`缺字段 ${key}`);
      if (issueRe && !issueRe.test(id)) at('ISSUE id 语法坏');
      const imod = modOfIssue(id);
      if (imod && imod.toLowerCase() !== mod) at(`id MOD ${imod} ≠ 载体文件 <${mod}>.issues.yaml`);
      if ('kind' in raw && !ISSUE_KINDS.has(raw.kind)) at(`kind 非法: ${JSON.stringify(raw.kind)}（允许 defect|gap|risk|question）`);
      if ('status' in raw && !ISSUE_STATUSES.has(raw.status)) at(`status 非法: ${JSON.stringify(raw.status)}（允许 open|in-progress|resolved|closed|retired）`);
      // severity：question 可省略（默认 low）；其余必填
      let severity = raw.severity;
      if (!('severity' in raw)) {
        if (raw.kind === 'question') severity = 'low';
        else at('缺字段 severity（kind=question 可省略，默认 low）');
      } else if (!ISSUE_SEVERITIES.has(raw.severity)) {
        at(`severity 非法: ${JSON.stringify(raw.severity)}（允许 critical|major|minor|low）`);
      }
      if (severity && ISSUE_SEVERITIES.has(severity)) counts.bySeverity[severity]++;
      if ('status' in raw && ISSUE_STATUSES.has(raw.status)) counts.byStatus[raw.status] = (counts.byStatus[raw.status] || 0) + 1;
      if ('owner' in raw) {
        const owner = String(raw.owner ?? '').toLowerCase();
        if (!/^[a-z][a-z0-9]*$/.test(owner) || !cfg.prefixes.has(owner)) at(`owner ${JSON.stringify(raw.owner)} 不在前缀表`);
      }
      // affectedFeatures：须已登记；仅 common 允许为空（豁免 spec 无 feat 归属）
      if ('affectedFeatures' in raw) {
        if (!Array.isArray(raw.affectedFeatures)) at('affectedFeatures 必须是列表');
        else {
          const seenFeat = new Set();
          for (const fid of raw.affectedFeatures) {
            if (typeof fid !== 'string' || !fid) { at(`feature 必须是非空字符串: ${JSON.stringify(fid)}`); continue; }
            if (seenFeat.has(fid)) at(`feature 重复: ${fid}`);
            seenFeat.add(fid);
            if (!featureIds.has(fid)) at(`feature 未登记: ${fid}（${FEATURES_DIR}/*.features.yaml）`);
          }
          if (raw.affectedFeatures.length === 0 && mod !== 'common') at('affectedFeatures 不能为空（仅 MOD=common 的豁免面允许空列表）');
        }
      }
      if ('foundBy' in raw && (typeof raw.foundBy !== 'string' || raw.foundBy.trim() === '')) at('foundBy 必须为非空字符串（含来源指针）');
      if ('links' in raw) {
        if (!Array.isArray(raw.links)) at('links 必须是列表');
        else {
          const seenLink = new Set();
          for (const l of raw.links) {
            if (typeof l !== 'string' || !l) { at(`link 必须是非空字符串: ${JSON.stringify(l)}`); continue; }
            if (seenLink.has(l)) at(`link 重复: ${l}`);
            seenLink.add(l);
            if (tcRe && tcRe.test(l) && !tcIds.has(l)) at(`link 引用未登记 TC: ${l}`);
            // WI15 双向一致（ISSUE.links 是人读指针，TC.issue 是权威反向投影）：links 中的 TC id ⊆ 该 ISSUE 的反向投影
            else if (tcRe && tcRe.test(l) && !(issueTargetedTcs.get(id) || new Set()).has(l)) at(`links 与 TC.issue 反向投影不一致: ${l} 未出现在任何 TC 的 issue 列表中（${id}）`);
          }
        }
      }
      if ('regression' in raw && raw.regression != null) {
        if (typeof raw.regression !== 'string' || raw.regression.trim() === '') at('regression 必须为非空字符串或省略');
        else if (raw.regression !== 'exempt' && !(tcRe && tcRe.test(raw.regression))) at(`regression 须为 TC id 或 "exempt": ${JSON.stringify(raw.regression)}`);
        else if (raw.regression !== 'exempt' && !tcIds.has(raw.regression)) at(`regression 引用未登记 TC: ${raw.regression}`);
        // WI15 双向一致：regression TC 的登记条目 issue 必须含本 ISSUE（否则关闭时回归测试与本 ISSUE 脱钩）
        else if (raw.regression !== 'exempt' && !(issueTargetedTcs.get(id) || new Set()).has(raw.regression)) at(`regression 与 TC.issue 反向投影不一致: ${raw.regression} 的 issue 列表不含 ${id}`);
      }
      if (CLOSED_LIKE.has(raw.status)) {
        if (!('regression' in raw) || typeof raw.regression !== 'string' || raw.regression.trim() === '') at('status resolved/closed 必须带 regression（回归义务）');
        if (!('resolution' in raw) || typeof raw.resolution !== 'string' || raw.resolution.trim() === '') at('status resolved/closed 必须带 resolution');
      }
      // legacyAliases：全局唯一 + 消费方存在
      if ('legacyAliases' in raw) {
        if (!Array.isArray(raw.legacyAliases)) at('legacyAliases 必须是列表');
        else for (const a of raw.legacyAliases) {
          if (typeof a !== 'string' || !a) { at(`legacyAlias 必须是非空字符串: ${JSON.stringify(a)}`); continue; }
          counts.legacyAliases++;
          if (aliasOwner.has(a)) violations.push(`${name}: legacy alias 冲突（一个 legacy 标识只能指向一个 ISSUE）: ${a}（已指向 ${aliasOwner.get(a)}）`);
          else aliasOwner.set(a, id);
          if (a.startsWith('docs/bugs/')) {
            if (!BUG_FILE_RE.test(a)) at(`bug 文件 alias 形态坏（应为 docs/bugs/YYYY-MM-DD-*.md）: ${a}`);
            else if (!bugNotes.has(a)) at(`bug 文件 alias 指向不存在的笔记: ${a}`);
            bugAliases.add(a);
          } else if (a.startsWith('kms:')) {
            if (!GAP_ALIAS_RE.test(a)) at(`GAP alias 须为跨仓全限定 kms:GAP-<kebab>: ${a}`);
          } else {
            at(`legacy alias 形态非法（允许 docs/bugs/<file>.md 或 kms:GAP-*）: ${a}`);
          }
        }
      }
    }
  }

  // TC `issue` 引用 → 已登记 ISSUE
  for (const { tc, issue } of tcIssueRefs) {
    if (!issueById.has(issue)) violations.push(`${TEST_CASES}: ${tc} 的 issue 引用未登记 ISSUE: ${issue}`);
  }

  // legacy-map：schema / 字段 / 消费方存在 / 重复 / 互斥 / 覆盖（覆盖缺口 report-only，Decision 5）
  const absorbedFiles = [];
  if (inputs.legacyMapText != null) {
    let lm = null;
    try { lm = yamlLoad(inputs.legacyMapText); }
    catch (e) { violations.push(`${LEGACY_MAP}: YAML 不可解析: ${e.message}`); }
    if (lm != null) {
      if (!lm || typeof lm !== 'object' || Array.isArray(lm)) violations.push(`${LEGACY_MAP}: 顶层必须是映射`);
      else {
        for (const key of Object.keys(lm)) if (!LEGACY_MAP_KEYS.includes(key)) violations.push(`${LEGACY_MAP}: 未知顶层键 ${key}（允许 ${LEGACY_MAP_KEYS.join('|')}）`);
        if (!lm.schema || lm.schema !== LEGACY_MAP_SCHEMA) violations.push(`${LEGACY_MAP}: schema 必须为 ${LEGACY_MAP_SCHEMA}`);
        if (!Array.isArray(lm.absorbed)) violations.push(`${LEGACY_MAP}: absorbed 必须是列表`);
        else {
          const seen = new Set();
          for (const rec of lm.absorbed) {
            if (!rec || typeof rec !== 'object' || Array.isArray(rec)) { violations.push(`${LEGACY_MAP}: absorbed 条目必须是映射`); continue; }
            for (const key of Object.keys(rec)) if (!ABSORBED_FIELDS.includes(key)) violations.push(`${LEGACY_MAP}: absorbed 条目未知字段 ${key}（允许 ${ABSORBED_FIELDS.join('|')}）`);
            const file = rec.file;
            if (typeof file !== 'string' || !file) { violations.push(`${LEGACY_MAP}: absorbed 条目缺 file`); continue; }
            if (seen.has(file)) violations.push(`${LEGACY_MAP}: absorbed 文件重复: ${file}`);
            seen.add(file);
            if (!BUG_FILE_RE.test(file)) violations.push(`${LEGACY_MAP}: absorbed 文件形态坏（应为 docs/bugs/YYYY-MM-DD-*.md）: ${file}`);
            else if (!bugNotes.has(file)) violations.push(`${LEGACY_MAP}: absorbed 指向不存在的笔记: ${file}`);
            if (typeof rec.reason !== 'string' || rec.reason.trim() === '') violations.push(`${LEGACY_MAP}: ${file}: 缺 reason（一句裁决理由必填）`);
            else absorbedFiles.push(file);
            counts.absorbed++;
          }
        }
        // 互斥（Decision 3）：同一文件名不得同时出现在 ISSUE alias 与 legacy-map
        for (const a of bugAliases) {
          if (absorbedFiles.includes(a)) violations.push(`${LEGACY_MAP}: 互斥违规：${a} 同时是 ISSUE alias 与 absorbed 条目`);
        }
      }
    }
    // 覆盖判据：alias ∪ absorbed = 全部 bug note；缺口 report-only
    const covered = new Set([...bugAliases, ...absorbedFiles]);
    const missing = [...bugNotes].filter((f) => !covered.has(f)).sort();
    counts.coverage = covered.size;
    for (const f of missing) reportOnly.push(`${LEGACY_MAP}: 覆盖缺口（bug note 无下落）: ${f}`);
  }

  return { violations, reportOnly, counts };
}

// ---------------- 磁盘装载 ----------------

async function loadInputs() {
  const issuesPath = path.join(rootDir, ISSUES_DIR);
  const issueFiles = [];
  if (existsSync(issuesPath)) {
    for (const fname of (await readdir(issuesPath)).filter((n) => n.endsWith('.issues.yaml')).sort()) {
      issueFiles.push({ name: `${ISSUES_DIR}/${fname}`, text: await readFile(path.join(issuesPath, fname), 'utf8') });
    }
  }
  const legacyMapPath = path.join(rootDir, LEGACY_MAP);
  const legacyMapText = existsSync(legacyMapPath) ? await readFile(legacyMapPath, 'utf8') : null;
  const featureFiles = [];
  for (const fname of (await readdir(path.join(rootDir, FEATURES_DIR))).filter((n) => n.endsWith('.features.yaml')).sort()) {
    featureFiles.push({ name: `${FEATURES_DIR}/${fname}`, text: await readFile(path.join(rootDir, FEATURES_DIR, fname), 'utf8') });
  }
  const testCasesText = await readFile(path.join(rootDir, TEST_CASES), 'utf8');
  const bugFiles = existsSync(path.join(rootDir, BUGS_DIR))
    ? (await readdir(path.join(rootDir, BUGS_DIR))).filter((n) => /^\d{4}-.*\.md$/.test(n)).sort().map((n) => `${BUGS_DIR}/${n}`)
    : [];
  const spec = parseSpecDoc(await readFile(path.join(rootDir, SPEC_DOC), 'utf8'));
  if (spec.errors.length) throw new InputError(`${SPEC_DOC}: ${spec.errors.join('; ')}`);
  const prefixes = parsePrefixes(await readFile(path.join(rootDir, PREFIX_DOC), 'utf8'));
  if (!prefixes.size) throw new InputError(`无法从前缀表解析 token: ${PREFIX_DOC}`);
  return { inputs: { issueFiles, legacyMapText, featureFiles, testCasesText, bugFiles }, cfg: { families: spec.families, prefixes } };
}

// ---------------- 输出 ----------------

function printHuman(result) {
  const c = result.counts;
  console.log('[check-issues] ISSUE 登记表检查');
  console.log(`  登记表: ${c.files} 份 / ${c.issues} 条（status=${JSON.stringify(c.byStatus)} · severity=${JSON.stringify(c.bySeverity)}）`);
  console.log(`  legacy: ISSUE alias ${c.legacyAliases} · legacy-map absorbed ${c.absorbed} · bug note ${c.bugNotes}（覆盖 ${c.coverage}/${c.bugNotes}）`);
  console.log(`  TC issue 引用: ${c.tcIssueRefs}`);
  for (const r of result.reportOnly) console.log(`  report-only: ${r}`);
  if (result.violations.length) {
    console.error(`[check-issues] 结构违规 ${result.violations.length} 项:`);
    for (const v of result.violations) console.error(`  - ${v}`);
    console.error('[check-issues] FAIL');
  } else {
    console.log('[check-issues] OK');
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
    { name: 'sal.features.yaml', text: 'schema: feature-registry/v1\nmodule: sal\nfeatures:\n  - id: SAL-ORDER-002\n    status: accepted\ntombstones: []\naliases: []\n' },
  ];
  const TCS = 'schema: test-case-registry/v1\ntestCases:\n  - id: TC-SAL-0001\n    features:\n      - SAL-ORDER-002\n    type: e2e\n    automation: automated\n    owner: sal\n    issue: [ISSUE-SAL-0001]\n    status: active\ntombstones: []\naliases: []\n';
  const GREEN_ISSUE = [
    '# sal issues',
    'schema: issue-registry/v1',
    'issues:',
    '  - id: ISSUE-SAL-0001',
    '    kind: defect',
    '    status: open',
    '    severity: major',
    '    owner: sal',
    '    affectedFeatures:',
    '      - SAL-ORDER-002',
    '    foundBy: e2e-run:RUN-X — spec a',
    '    links:',
    '      - TC-SAL-0001',
    'tombstones: []',
    'aliases: []',
    '',
  ].join('\n');
  const GREEN_MAP = ['schema: issue-legacy-map/v1', 'absorbed:', '  - file: docs/bugs/2026-01-01-old-note.md', '    reason: 历史回归已修复，无回归义务缺口', ''];
  const GREEN = { issueFiles: [{ name: 'docs/issues/sal.issues.yaml', text: GREEN_ISSUE }], legacyMapText: GREEN_MAP.join('\n'), featureFiles: FEATURES, testCasesText: TCS, bugFiles: ['docs/bugs/2026-01-01-old-note.md'] };
  const run = (over = {}) => checkIssues({ ...GREEN, ...over }, cfg);
  const withIssue = (text, name = 'docs/issues/sal.issues.yaml') => run({ issueFiles: [{ name, text }] });

  // 绿色 fixture 零误报（含 question 缺 severity 默认 low 的正向形态）
  {
    const res = run();
    clean(res, '绿色 fixture');
    ok(res.counts.issues === 1 && res.counts.absorbed === 1 && res.counts.coverage === 1 && res.counts.bugNotes === 1, `绿色 fixture 计数: ${JSON.stringify(res.counts)}`);
    ok(res.reportOnly.length === 0, `绿色 fixture 覆盖应满: ${JSON.stringify(res.reportOnly)}`);
  }
  // (1) id 语法坏
  has(withIssue(GREEN_ISSUE.replace('ISSUE-SAL-0001', 'ISSUE-SAL-1')), 'id 语法坏', '(1) id 语法');
  // (2) id MOD ≠ 载体文件
  has(withIssue(GREEN_ISSUE, 'docs/issues/fin.issues.yaml'), '≠ 载体文件', '(2) MOD/文件不匹配');
  // (3) kind 枚举坏
  has(withIssue(GREEN_ISSUE.replace('kind: defect', 'kind: bug')), 'kind 非法', '(3) kind 枚举');
  // (4) status 枚举坏
  has(withIssue(GREEN_ISSUE.replace('status: open', 'status: fixing')), 'status 非法', '(4) status 枚举');
  // (5) severity 枚举坏
  has(withIssue(GREEN_ISSUE.replace('severity: major', 'severity: P0')), 'severity 非法', '(5) severity 枚举');
  // (6) 非 question 缺 severity
  has(withIssue(GREEN_ISSUE.replace('    severity: major\n', '')), '缺字段 severity', '(6) 非 question 缺 severity');
  // (7) 缺必填字段
  has(withIssue(GREEN_ISSUE.replace('    owner: sal\n', '')), '缺字段 owner', '(7) 缺必填字段');
  // (8) 未知字段
  has(withIssue(GREEN_ISSUE.replace('    status: open', '    status: open\n    assignee: x')), '未知字段', '(8) 未知字段');
  // (9) affectedFeature 悬空
  has(withIssue(GREEN_ISSUE.replace('      - SAL-ORDER-002', '      - SAL-GHOST-001')), 'feature 未登记', '(9) feature 悬空');
  // (10) 非 common 空 affectedFeatures
  has(withIssue(GREEN_ISSUE.replace('    affectedFeatures:\n      - SAL-ORDER-002', '    affectedFeatures: []')), '不能为空', '(10) 空 affectedFeatures');
  // (11) closed 无回归义务
  has(withIssue(GREEN_ISSUE.replace('status: open', 'status: closed').replace('severity: major', 'severity: major\n    resolution: 已修复')), '必须带 regression', '(11) closed 无 regression');
  // (12) resolved 无 resolution
  has(withIssue(GREEN_ISSUE.replace('status: open', 'status: resolved').replace('severity: major', 'severity: major\n    regression: TC-SAL-0001')), '必须带 resolution', '(12) resolved 无 resolution');
  // (13) regression 非 TC 非 exempt
  has(withIssue(GREEN_ISSUE.replace('status: open', 'status: resolved').replace('severity: major', 'severity: major\n    regression: 手测\n    resolution: r')), '须为 TC id 或 "exempt"', '(13) regression 形态');
  // (14) regression TC 悬空
  has(withIssue(GREEN_ISSUE.replace('status: open', 'status: resolved').replace('severity: major', 'severity: major\n    regression: TC-SAL-0099\n    resolution: r')), 'regression 引用未登记 TC', '(14) regression TC 悬空');
  // (15) link TC 悬空
  has(withIssue(GREEN_ISSUE.replace('      - TC-SAL-0001', '      - TC-SAL-0099')), 'link 引用未登记 TC', '(15) link TC 悬空');
  // (16) owner 不在前缀表
  has(withIssue(GREEN_ISSUE.replace('owner: sal', 'owner: zzz')), '不在前缀表', '(16) owner 非法');
  // (17) legacy alias 冲突（同文件重复 alias）
  {
    const dup = GREEN_ISSUE.replace('    links:', '    legacyAliases:\n      - docs/bugs/2026-01-01-old-note.md\n      - docs/bugs/2026-01-01-old-note.md\n    links:');
    has(withIssue(dup), 'legacy alias 冲突', '(17) alias 冲突');
  }
  // (18) bug 文件 alias 不存在
  has(withIssue(GREEN_ISSUE.replace('    links:', '    legacyAliases:\n      - docs/bugs/2026-01-01-ghost.md\n    links:')), '指向不存在的笔记', '(18) bug alias 不存在');
  // (19) GAP alias 形态坏
  has(withIssue(GREEN_ISSUE.replace('    links:', '    legacyAliases:\n      - kms:gap-x\n    links:')), 'kms:GAP-<kebab>', '(19) GAP alias 形态');
  // (20) alias 形态完全非法
  has(withIssue(GREEN_ISSUE.replace('    links:', '    legacyAliases:\n      - free-form\n    links:')), '形态非法', '(20) alias 非法形态');
  // (21) 信封缺键（严格）
  has(withIssue(GREEN_ISSUE.replace('tombstones: []\n', '')), '缺 tombstones', '(21) 信封缺键');
  // (22) 未排序（严格）
  {
    const two = GREEN_ISSUE.replace('issues:\n', 'issues:\n  - id: ISSUE-SAL-0002\n    kind: risk\n    status: open\n    severity: low\n    owner: sal\n    affectedFeatures:\n      - SAL-ORDER-002\n    foundBy: audit\n');
    has(withIssue(two), '未按 id 升序', '(22) 未排序');
  }
  // (23) 重复 id
  {
    const two = GREEN_ISSUE.replace('issues:\n', 'issues:\n  - id: ISSUE-SAL-0001\n    kind: risk\n    status: open\n    severity: low\n    owner: sal\n    affectedFeatures:\n      - SAL-ORDER-002\n    foundBy: audit\n');
    has(withIssue(two), '重复', '(23) 重复 id');
  }
  // (24) TC issue 引用悬空
  has(run({ testCasesText: TCS.replace('issue: [ISSUE-SAL-0001]', 'issue: [ISSUE-SAL-0099]') }), 'issue 引用未登记 ISSUE', '(24) TC issue 悬空');
  // (25) TC issue 引用命中（正向不误报，绿色 fixture 已含该引用）
  clean(run(), '(25) TC issue 命中');
  // (26) legacy-map 未知顶层键
  has(run({ legacyMapText: GREEN_MAP.join('\n').replace('schema:', 'extra: 1\nschema:') }), '未知顶层键', '(26) legacy-map 未知键');
  // (27) legacy-map schema 错
  has(run({ legacyMapText: GREEN_MAP.join('\n').replace('issue-legacy-map/v1', 'legacy-map/v2') }), 'schema 必须为 issue-legacy-map/v1', '(27) legacy-map schema');
  // (28) absorbed 缺 reason
  has(run({ legacyMapText: GREEN_MAP.join('\n').replace('    reason: 历史回归已修复，无回归义务缺口\n', '') }), '缺 reason', '(28) absorbed 缺 reason');
  // (29) absorbed 指向不存在的笔记
  has(run({ legacyMapText: GREEN_MAP.join('\n').replace('2026-01-01-old-note.md', '2026-01-01-ghost.md') }), '指向不存在的笔记', '(29) absorbed 不存在');
  // (30) 互斥违规
  has(run({ issueFiles: [{ name: 'docs/issues/sal.issues.yaml', text: GREEN_ISSUE.replace('    links:', '    legacyAliases:\n      - docs/bugs/2026-01-01-old-note.md\n    links:') }] }), '互斥违规', '(30) alias 与 absorbed 互斥');
  // (31) 覆盖缺口 report-only（不红）
  {
    const res = run({ bugFiles: ['docs/bugs/2026-01-01-old-note.md', 'docs/bugs/2026-01-02-uncovered.md'] });
    clean(res, '(31) 覆盖缺口不红');
    ok(res.reportOnly.some((r) => r.includes('2026-01-02-uncovered.md')) && res.counts.coverage === 1, '(31) 覆盖缺口应 report-only');
  }
  // (32) 坏 YAML
  has(withIssue('schema: issue-registry/v1\nissues: [unclosed\ntombstones: []\naliases: []\n'), '不可解析', '(32) 坏 YAML');
  // (33) 文件名形态坏
  has(run({ issueFiles: [{ name: 'docs/issues/sal.yaml', text: GREEN_ISSUE }] }), '文件名必须为 docs/issues/<mod>.issues.yaml', '(33) 文件名形态');
  // (34) mod 不在前缀表
  has(run({ issueFiles: [{ name: 'docs/issues/zzz.issues.yaml', text: GREEN_ISSUE.replace('ISSUE-SAL', 'ISSUE-ZZZ').replace('owner: sal', 'owner: zzz') }] }), '不在前缀表', '(34) mod 非前缀表 token');
  // (35) question 缺 severity 默认 low（正向不误报）
  {
    const q = GREEN_ISSUE.replace('kind: defect', 'kind: question').replace('    severity: major\n', '').replace('ISSUE-SAL-0001', 'ISSUE-SAL-0003');
    clean(run({ issueFiles: [{ name: 'docs/issues/sal.issues.yaml', text: q }], testCasesText: TCS.replace('issue: [ISSUE-SAL-0001]', 'issue: [ISSUE-SAL-0003]') }), '(35) question 默认 severity');
  }
  // (36) WI15 links 与 TC.issue 反向投影不一致（TC.issue 清空后 link 悬空于投影）
  has(run({ testCasesText: TCS.replace('issue: [ISSUE-SAL-0001]', 'issue: []') }), 'links 与 TC.issue 反向投影不一致', '(36) links 投影不一致');
  // (37) WI15 resolved regression TC 双向不一致（regression TC 的 issue 不含本 ISSUE）
  {
    const res = GREEN_ISSUE.replace('status: open', 'status: resolved').replace('severity: major', 'severity: major\n    resolution: 已修复\n    regression: TC-SAL-0001');
    has(run({ testCasesText: TCS.replace('issue: [ISSUE-SAL-0001]', 'issue: []'), issueFiles: [{ name: 'docs/issues/sal.issues.yaml', text: res }] }), 'regression 与 TC.issue 反向投影不一致', '(37) regression 双向不一致');
  }
  // (38) resolved regression 双向一致（正向不误报）
  {
    const res = GREEN_ISSUE.replace('status: open', 'status: resolved').replace('severity: major', 'severity: major\n    resolution: 已修复\n    regression: TC-SAL-0001');
    clean(run({ issueFiles: [{ name: 'docs/issues/sal.issues.yaml', text: res }] }), '(38) regression 双向一致正向');
  }

  if (fails.length) {
    for (const f of fails) console.error(`[check-issues] self-test FAIL: ${f}`);
    console.error(`[check-issues] self-test FAIL (${fails.length})`);
    return 1;
  }
  console.log('[check-issues] self-test OK（绿色 fixture + 38 类故障注入：id/枚举/字段/引用/回归义务/双向一致/alias/互斥/覆盖/信封/排序/TC 引用）');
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
    const result = checkIssues(inputs, cfg);
    if (args.includes('--json')) console.log(JSON.stringify(toJson(result), null, 2));
    else printHuman(result);
    return result.violations.length ? 1 : 0;
  } catch (e) {
    if (e instanceof InputError) { console.error(`[check-issues] 输入错误: ${e.message}`); return 2; }
    console.error(`[check-issues] 操作性失败: ${e.message}`);
    return 2;
  }
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(`[check-issues] operational failure: ${e.message}`); process.exitCode = 2; });
}
