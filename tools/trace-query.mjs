#!/usr/bin/env node
// trace-query.mjs — WI16 统一查询：按 ID 查邻域 + 五个跨族固定查询（只读投影消费者）。
//
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-22-1340-1-wi16-trace-query-gate.md（Decision 1/2/3）
// Spec: docs/roadmaps/knowledge-evidence-traceability-roadmap.md §M5 WI16 · docs/context/id-namespaces.md（族语法唯一表述）
// Related: docs/architecture/feature-coverage.md（owner）· docs/architecture/issue-linkage.md §3/§4 · docs/registries/issues/README.md
//
// Usage:
//   node tools/trace-query.mjs --id <ID>            # 按 ID 查邻域（FEAT/TC/ISSUE/RUN/DOC/UC/US）
//   node tools/trace-query.mjs --gaps               # 覆盖缺口清单（feature-coverage.json none/impl-only/test-only；report-only）
//   node tools/trace-query.mjs --orphans            # 已引用未登记 id（跨族；结构违规）
//   node tools/trace-query.mjs --stale              # 过期豁免 + baseline 与登记面漂移（结构违规）
//   node tools/trace-query.mjs --retired            # 墓碑/retired 条目清单 + retired 仍被引用（结构违规）
//   node tools/trace-query.mjs --issue-without-regression  # resolved/closed 无合法回归 = exit 1；open 无定向 TC = report-only
//   node tools/trace-query.mjs ... --json           # 机器可读（可与其他查询组合）
//   node tools/trace-query.mjs --self-test          # 12 类故障注入 + 绿色零误报（内嵌 fixture，不落盘）
//
// Decision 1：只读投影消费者，不重复单族校验——解析复用 tools/lib/registry.mjs 与
// check-id-lifecycle.mjs 导出的 parseSpecDoc/parsePrefixes/parseLedgerText；exit 1 只对跨族结构违规。
// Exit codes: 0 = pass（查询结果 / 覆盖缺口 report-only）, 1 = 跨族结构违规 / 自检失败, 2 = 用法错 / IO 或解析失败。
//
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs。

import { readFile, readdir } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseRegistry } from './lib/registry.mjs';
import { parseSpecDoc, parseLedgerText, parsePrefixes } from './check-id-lifecycle.mjs';
import { load as yamlLoad } from './vendor/js-yaml.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

const SPEC_DOC = 'docs/context/id-namespaces.md';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const LEDGER_DOC = 'docs/context/id-ledger.json';
const FEATURES_DIR = 'docs/requirements/features';
const TEST_CASES = 'docs/testing/test-cases.yaml';
const ISSUES_DIR = 'docs/registries/issues';
const DOC_REGISTRY = 'docs/context/doc-registry.yaml';
const RUN_REGISTRY = 'docs/testing/e2e-runs/registry.yaml';
const CROSSWALK = 'docs/testing/use-case-crosswalk.yaml';
const EXEMPTIONS = 'docs/testing/test-exemptions.yaml';
const COVERAGE = 'docs/testing/feature-coverage.json';
const BASELINE = 'docs/testing/e2e-baseline.json';
const TEST_INDEX = 'docs/testing/test-index.json';

// 查询识别的族（邻域投影面）。族语法来自 SPEC_DOC 的 parseSpecDoc，不在本工具内嵌第二份族正则。
const QUERY_FAMILIES = ['FEAT', 'TC', 'ISSUE', 'RUN', 'DOC', 'UC', 'US'];

class InputError extends Error {}

// ---------------- 读取与解析（失败 = 用法/IO 错，exit 2） ----------------

function parseYamlOrThrow(text, file) {
  let doc;
  try { doc = yamlLoad(text); } catch (e) { throw new InputError(`${file}: YAML 不可解析: ${String(e.message).split('\n')[0]}`); }
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) throw new InputError(`${file}: YAML 顶层必须是映射`);
  return doc;
}

function parseJsonOrThrow(text, file) {
  try { return JSON.parse(text); } catch (e) { throw new InputError(`${file}: JSON 不可解析: ${e.message}`); }
}

export async function collectData({ readFileFn = readFile, existsFn = existsSync } = {}) {
  const read = async (rel) => readFileFn(path.join(rootDir, rel), 'utf8');

  // 族语法：SSOT = id-namespaces.md（复用 check-id-lifecycle 的解析器）
  const spec = parseSpecDoc(await read(SPEC_DOC));
  if (spec.errors.length) throw new InputError(`${SPEC_DOC}: 族表解析失败: ${spec.errors[0]}`);
  const familyRes = new Map();
  for (const fam of QUERY_FAMILIES) {
    const def = spec.families.get(fam);
    if (!def || !def.re) throw new InputError(`${SPEC_DOC}: 族 ${fam} 语法不可用`);
    familyRes.set(fam, def);
  }
  const prefixes = parsePrefixes(await read(PREFIX_DOC));
  if (!prefixes.size) throw new InputError(`${PREFIX_DOC}: 前缀表为空`);

  // FEAT 登记面（20 表）
  const features = new Map(); // id -> row + file
  const featureFiles = [];
  let featureNames = [];
  try { featureNames = (await readdir(path.join(rootDir, FEATURES_DIR))).filter((f) => f.endsWith('.features.yaml')).sort(); } catch (e) { throw new InputError(`${FEATURES_DIR}: 目录不可读: ${e.message}`); }
  for (const name of featureNames) {
    const rel = `${FEATURES_DIR}/${name}`;
    const reg = parseRegistry(await read(rel), { kind: 'feature-registry', file: rel });
    featureFiles.push(rel);
    for (const row of reg.payload.features || []) features.set(row.id, { ...row, _file: rel, _module: reg.payload.module });
  }

  // TC 登记面
  const tcReg = parseRegistry(await read(TEST_CASES), { kind: 'test-case-registry', file: TEST_CASES });
  const tcs = new Map();
  for (const row of tcReg.payload.testCases || []) tcs.set(row.id, { ...row, _file: TEST_CASES });

  // ISSUE 登记面（docs/registries/issues/<mod>.issues.yaml）
  const issues = new Map();
  let issueNames = [];
  try { issueNames = (await readdir(path.join(rootDir, ISSUES_DIR))).filter((f) => f.endsWith('.issues.yaml')).sort(); } catch (e) { throw new InputError(`${ISSUES_DIR}: 目录不可读: ${e.message}`); }
  for (const name of issueNames) {
    const rel = `${ISSUES_DIR}/${name}`;
    const reg = parseRegistry(await read(rel), { kind: 'issue-registry', file: rel });
    for (const row of reg.payload.issues || []) issues.set(row.id, { ...row, _file: rel });
  }

  // DOC / RUN / crosswalk / exemptions
  const docReg = parseRegistry(await read(DOC_REGISTRY), { kind: 'doc-registry', file: DOC_REGISTRY });
  const docs = new Map();
  for (const row of docReg.payload.documents || []) docs.set(row.id, { ...row, _file: DOC_REGISTRY });
  const runReg = parseRegistry(await read(RUN_REGISTRY), { kind: 'run-registry', file: RUN_REGISTRY });
  const runs = new Map();
  for (const row of runReg.payload.runs || []) runs.set(row.id, { ...row, _file: RUN_REGISTRY });
  const cwReg = parseRegistry(await read(CROSSWALK), { kind: 'use-case-crosswalk', file: CROSSWALK });
  const crosswalk = { useCases: cwReg.payload.useCases || [], userStories: cwReg.payload.userStories || [], tombstones: cwReg.tombstones, aliases: cwReg.aliases };

  // 账本（历史记录面）
  const { ledger } = parseLedgerText(await read(LEDGER_DOC));

  // 生成物投影面（只读消费）
  const coverage = parseJsonOrThrow(await read(COVERAGE), COVERAGE);
  const baseline = parseJsonOrThrow(await read(BASELINE), BASELINE);
  const testIndex = parseJsonOrThrow(await read(TEST_INDEX), TEST_INDEX);
  const exemptions = parseYamlOrThrow(await read(EXEMPTIONS), EXEMPTIONS).exemptions || [];

  return {
    rootDir, spec, prefixes, familyRes,
    features, featureFiles, tcs, issues, docs, runs, crosswalk, ledger, exemptions,
    coverage, baseline, testIndex,
    existsFn,
  };
}

function recognizeFamily(data, id) {
  for (const fam of QUERY_FAMILIES) { const def = data.familyRes.get(fam); if (def?.re?.test?.(id)) return fam; }
  return null;
}

function globToRe(pattern) {
  const esc = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*');
  return new RegExp(`^${esc}$`);
}

function ledgerMembers(data, fam) {
  const f = data.ledger.families.get(fam);
  return f ? f.issued : new Set();
}

function registryTombstonesOf(data) {
  // 墓碑投影：登记表 tombstones 区 + crosswalk/ledger 墓碑（历史记录），key = `<family>:<id>`（UC/US 用 id 本身）。
  const out = [];
  for (const t of data.crosswalk.tombstones || []) out.push({ family: t.family || 'UC', key: t.key, state: t.state, source: CROSSWALK });
  for (const [fam, val] of data.ledger.families.entries()) {
    for (const key of val.tombstones.keys() || []) out.push({ family: fam, key, state: 'retired', source: LEDGER_DOC });
  }
  return out;
}

function retiredActiveIds(data) {
  // 各登记表内 status=retired 的活条目（TC 等允许条目级 retired）
  const out = [];
  for (const [id, row] of data.tcs.entries()) if (row.status === 'retired') out.push({ family: 'TC', key: id, state: 'retired', source: TEST_CASES });
  return out;
}

// ---------------- --id 邻域投影 ----------------

export function neighborhood(data, id) {
  const fam = recognizeFamily(data, id);
  if (!fam) return { id, family: null, error: `unrecognized-id` };
  const out = { id, family: fam, definition: [], references: [], ledger: ledgerMembers(data, fam).has(id) ? 'issued' : 'not-issued' };
  const ref = (surface, detail) => out.references.push({ surface, detail });

  if (fam === 'FEAT') {
    const row = data.features.get(id);
    if (row) out.definition.push({ surface: 'feature-registry', file: row._file, title: row.title, status: row.status, 'owner-doc': row['owner-doc'] });
    for (const [tcId, tc] of data.tcs.entries()) if ((tc.features || []).includes(id)) ref('test-case-registry', { tc: tcId, issue: tc.issue || [] });
    for (const [issId, iss] of data.issues.entries()) if ((iss.affectedFeatures || []).includes(id)) ref('issue-registry', { issue: issId, status: iss.status });
    for (const [docId, doc] of data.docs.entries()) if ((doc.features || []).includes(id)) ref('doc-registry', { doc: docId, path: doc.path });
    for (const uc of data.crosswalk.useCases) if ((uc.features || []).includes(id)) ref('use-case-crosswalk', { uc: uc.id });
    const cov = coverageRow(data, id);
    if (cov) out.coverage = cov;
  } else if (fam === 'TC') {
    const row = data.tcs.get(id);
    if (row) out.definition.push({ surface: 'test-case-registry', file: row._file, features: row.features, type: row.type, automation: row.automation, issue: row.issue, status: row.status });
    for (const spec of data.testIndex.fluxSpecs || []) if (spec.tc === id) ref('test-index', { spec: spec.file, feat: spec.feat, issue: spec.issue });
    for (const [issId, iss] of data.issues.entries()) if ((iss.links || []).includes(id)) ref('issue-links', { issue: issId, status: iss.status });
    for (const entry of data.baseline.specs || []) if (entry.registered === id) ref('e2e-baseline', { spec: entry.spec, lastResult: entry.lastResult });
  } else if (fam === 'ISSUE') {
    const row = data.issues.get(id);
    if (row) {
      out.definition.push({ surface: 'issue-registry', file: row._file, kind: row.kind, status: row.status, severity: row.severity, owner: row.owner, affectedFeatures: row.affectedFeatures, foundBy: row.foundBy, links: row.links, regression: row.regression ?? null, resolution: row.resolution ?? null });
      // TC.issue 权威反向投影（issue-linkage §3/§4）
      out.targetedTcs = [...data.tcs.entries()].filter(([, tc]) => (tc.issue || []).includes(id)).map(([tcId]) => tcId).sort();
    }
    for (const entry of data.baseline.specs || []) if (entry.registered && row && out.targetedTcs.includes(entry.registered)) ref('e2e-baseline', { spec: entry.spec, lastResult: entry.lastResult });
  } else if (fam === 'RUN') {
    const row = data.runs.get(id);
    if (row) {
      out.definition.push({ surface: 'run-registry', file: row._file, status: row.status, reportPath: row.reportPath, summary: row.summary });
      const abs = path.join(rootDir, row.reportPath || '');
      out.manifest = { exists: data.existsFn(abs), reportPathExists: data.existsFn(abs) };
    }
    if ((data.baseline.source || {}).latestRun === id) ref('e2e-baseline', { role: 'latestRun' });
    for (const [issId, iss] of data.issues.entries()) if (String(iss.foundBy || '').includes(id)) ref('issue-foundBy', { issue: issId, status: iss.status });
  } else if (fam === 'DOC') {
    const row = data.docs.get(id);
    if (row) out.definition.push({ surface: 'doc-registry', file: row._file, path: row.path, status: row.status, owner: row.owner, features: row.features });
    for (const [featId, featRow] of data.features.entries()) if (featRow['owner-doc'] && row && featRow['owner-doc'] === row.path) ref('feature-owner-doc', { feat: featId });
  } else if (fam === 'UC' || fam === 'US') {
    const list = fam === 'UC' ? data.crosswalk.useCases : data.crosswalk.userStories;
    const row = list.find((r) => r.id === id);
    if (row) out.definition.push({ surface: 'use-case-crosswalk', file: CROSSWALK, domain: row.domain, features: row.features, tcs: row.tcs, status: row.status });
  }
  return out;
}

function coverageRow(data, featId) {
  for (const mod of Object.values(data.coverage.modules || {})) {
    const hit = (mod.features || []).find((f) => f.id === featId);
    if (hit) return { coverage: hit.coverage, status: hit.status, impl: (hit.impl || []).length, tests: hit.tests };
  }
  return null;
}

// ---------------- 固定查询 ----------------

// --gaps：覆盖缺口（report-only，永远不产生结构违规 — Decision 2）
export function queryGaps(data) {
  const items = [];
  for (const [mod, body] of Object.entries(data.coverage.modules || {})) {
    for (const f of body.features || []) if (['none', 'impl-only', 'test-only'].includes(f.coverage)) items.push({ feat: f.id, module: mod, coverage: f.coverage });
  }
  items.sort((a, b) => (a.feat < b.feat ? -1 : a.feat > b.feat ? 1 : 0));
  return { items, violations: [] };
}

// --orphans：已引用未登记 id（跨族结构违规）。引用面 = 本工具消费的登记边（TC.features/issue、
// ISSUE.affectedFeatures/links、crosswalk.features/tcs、doc-registry.features、feature-coverage tests）。
export function queryOrphans(data) {
  const violations = [];
  const check = (id, where, expectFam) => {
    const fam = recognizeFamily(data, id);
    if (!fam) { violations.push(`${where}: 引用 id 语法不属任何已登记族: ${id}`); return; }
    if (expectFam && fam !== expectFam) { violations.push(`${where}: 跨族 ID 不一致（期望 ${expectFam}，实为 ${fam}）: ${id}`); return; }
    const registered =
      (fam === 'FEAT' && data.features.has(id)) ||
      (fam === 'TC' && data.tcs.has(id)) ||
      (fam === 'ISSUE' && data.issues.has(id)) ||
      (fam === 'RUN' && data.runs.has(id)) ||
      (fam === 'DOC' && data.docs.has(id));
    if (!registered) violations.push(`${where}: 孤儿引用（${fam} 未登记）: ${id}`);
  };
  for (const [tcId, tc] of data.tcs.entries()) {
    for (const f of tc.features || []) check(f, `${TEST_CASES}/${tcId}.features`, 'FEAT');
    for (const i of tc.issue || []) check(i, `${TEST_CASES}/${tcId}.issue`, 'ISSUE');
  }
  for (const [issId, iss] of data.issues.entries()) {
    for (const f of iss.affectedFeatures || []) check(f, `${iss._file}/${issId}.affectedFeatures`, 'FEAT');
    for (const l of iss.links || []) if (recognizeFamily(data, l) === 'TC') check(l, `${iss._file}/${issId}.links`, 'TC');
    const m = String(iss.foundBy || '').match(/RUN-\d{8}T\d{6}Z(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?/);
    if (m && !data.runs.has(m[0])) violations.push(`${iss._file}/${issId}.foundBy: 孤儿引用（RUN 未登记）: ${m[0]}`);
  }
  for (const uc of data.crosswalk.useCases) {
    for (const f of uc.features || []) check(f, `${CROSSWALK}/${uc.id}.features`, 'FEAT');
    for (const t of uc.tcs || []) check(t, `${CROSSWALK}/${uc.id}.tcs`, 'TC');
  }
  for (const us of data.crosswalk.userStories) for (const f of us.features || []) check(f, `${CROSSWALK}/${us.id}.features`, 'FEAT');
  for (const [docId, doc] of data.docs.entries()) for (const f of doc.features || []) check(f, `${DOC_REGISTRY}/${docId}.features`, 'FEAT');
  for (const [mod, body] of Object.entries(data.coverage.modules || {})) for (const f of body.features || []) for (const t of f.tests || []) check(t, `${COVERAGE}/${mod}/${f.id}.tests`, 'TC');
  return { items: [], violations };
}

// --stale：过期豁免 + baseline 与登记面漂移（结构违规）
export function queryStale(data, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const items = [];
  const violations = [];
  for (const e of data.exemptions) {
    if (e.expires && String(e.expires) < today) {
      const item = { kind: 'expired-exemption', pattern: e.pattern, expires: e.expires, owner: e.owner };
      items.push(item);
      violations.push(`${EXEMPTIONS}: 豁免已过期（${e.expires}）: ${e.pattern}`);
    }
  }
  // 豁免 glob 预编译（一次）
  const exemptionRes = data.exemptions.map((e) => ({ e, re: globToRe(e.pattern) }));
  const matchExemption = (specPath) => exemptionRes.find(({ re }) => re.test(specPath));
  for (const entry of data.baseline.specs || []) {
    if (entry.registered && !data.tcs.has(entry.registered)) violations.push(`${BASELINE}: baseline 登记的 TC 不在登记表: ${entry.registered}（${entry.spec}）`);
    if (entry.exempt && !matchExemption(entry.spec)) violations.push(`${BASELINE}: baseline 标记 exempt 但不匹配任何豁免 pattern: ${entry.spec}`);
    if (!entry.exempt && entry.registered) {
      const hit = matchExemption(entry.spec);
      if (hit) violations.push(`${BASELINE}: baseline 未标记 exempt 但命中豁免 pattern（漂移）: ${entry.spec} ↔ ${hit.e.pattern}`);
    }
  }
  const specCount = (data.baseline.specs || []).length;
  if (typeof data.baseline.source?.fluxSpecs === 'number' && data.baseline.source.fluxSpecs !== specCount) {
    violations.push(`${BASELINE}: source.fluxSpecs=${data.baseline.source.fluxSpecs} 与 specs 行数 ${specCount} 漂移`);
  }
  return { items, violations };
}

// --retired：墓碑/retired 条目清单（report-only）+ retired 仍被引用（结构违规）
export function queryRetired(data) {
  const items = [...registryTombstonesOf(data), ...retiredActiveIds(data)];
  items.sort((a, b) => (`${a.family}:${a.key}` < `${b.family}:${b.key}` ? -1 : 1));
  const tombstoned = new Map(items.map((t) => [`${t.family}:${t.key}`, t]));
  const violations = [];
  const check = (id, fam, where) => {
    const t = tombstoned.get(`${fam}:${id}`);
    if (t) violations.push(`${where}: retired/墓碑条目仍被引用: ${fam}:${id}（${t.source}）`);
  };
  for (const [tcId, tc] of data.tcs.entries()) for (const f of tc.features || []) check(f, 'FEAT', `${TEST_CASES}/${tcId}.features`);
  for (const [issId, iss] of data.issues.entries()) {
    for (const f of iss.affectedFeatures || []) check(f, 'FEAT', `${iss._file}/${issId}.affectedFeatures`);
    for (const l of iss.links || []) if (recognizeFamily(data, l) === 'TC') check(l, 'TC', `${iss._file}/${issId}.links`);
  }
  for (const uc of data.crosswalk.useCases) for (const f of uc.features || []) check(f, 'FEAT', `${CROSSWALK}/${uc.id}.features`);
  for (const [docId, doc] of data.docs.entries()) for (const f of doc.features || []) check(f, 'FEAT', `${DOC_REGISTRY}/${docId}.features`);
  return { items, violations };
}

// --issue-without-regression（Decision 3）：resolved/closed 无合法回归 = 结构违规；
// open/in-progress 无定向 TC = report-only 列表（定向 TC = TC.issue 权威反向投影）。
export function queryIssueRegression(data) {
  const reportOnly = [];
  const violations = [];
  for (const [issId, iss] of data.issues.entries()) {
    const targeted = [...data.tcs.entries()].filter(([, tc]) => (tc.issue || []).includes(issId)).map(([tcId]) => tcId).sort();
    if (iss.status === 'resolved' || iss.status === 'closed') {
      const reg = iss.regression;
      if (!reg && !iss.regressionExempt) violations.push(`${iss._file}/${issId}: ${iss.status} 但缺 regression（TC id 或 exempt + resolution）`);
      else if (reg === 'exempt') {
        if (!iss.resolution) violations.push(`${iss._file}/${issId}: regression=exempt 但缺 resolution`);
      } else if (reg && !data.tcs.has(reg)) violations.push(`${iss._file}/${issId}: regression TC 悬空: ${reg}`);
      else if (reg && !(data.tcs.get(reg).issue || []).includes(issId)) violations.push(`${iss._file}/${issId}: regression TC ${reg} 的 issue 反向投影不含本 ISSUE（双向不一致）`);
    } else if (iss.status === 'open' || iss.status === 'in-progress') {
      if (!targeted.length) reportOnly.push({ issue: issId, status: iss.status, owner: iss.owner });
    }
  }
  reportOnly.sort((a, b) => (a.issue < b.issue ? -1 : 1));
  return { reportOnly, violations };
}

export function runQueries(data, queries) {
  const out = { queries, gaps: null, orphans: null, stale: null, retired: null, issueWithoutRegression: null, neighborhoods: [] };
  const violations = [];
  if (queries.id) out.neighborhoods.push(neighborhood(data, queries.id));
  if (queries.gaps) { out.gaps = queryGaps(data); }
  if (queries.orphans) { out.orphans = queryOrphans(data); violations.push(...out.orphans.violations); }
  if (queries.stale) { out.stale = queryStale(data); violations.push(...out.stale.violations); }
  if (queries.retired) { out.retired = queryRetired(data); violations.push(...out.retired.violations); }
  if (queries.issueRegression) { out.issueWithoutRegression = queryIssueRegression(data); violations.push(...out.issueWithoutRegression.violations); }
  out.violations = violations;
  return out;
}

// ---------------- 人读输出 ----------------

function printHuman(out) {
  for (const nb of out.neighborhoods) {
    if (nb.error) { console.log(`--id ${nb.id}: 无法识别族（允许族: ${QUERY_FAMILIES.join('/ ')}）`); continue; }
    console.log(`# ${nb.id}（族 ${nb.family}；账本: ${nb.ledger}）`);
    for (const d of nb.definition) console.log(`  定义 ${JSON.stringify(d)}`);
    if (nb.coverage) console.log(`  覆盖 ${JSON.stringify(nb.coverage)}`);
    if (nb.manifest) console.log(`  manifest 存在: ${nb.manifest.exists}`);
    if (Array.isArray(nb.targetedTcs)) console.log(`  定向TC ${JSON.stringify(nb.targetedTcs)}`);
    for (const r of nb.references) console.log(`  引用 ${r.surface}: ${JSON.stringify(r.detail)}`);
    if (!nb.definition.length) console.log('  （定义面未登记）');
    if (!nb.references.length) console.log('  （无引用投影）');
  }
  if (out.gaps) { console.log(`# gaps（覆盖缺口，report-only）：${out.gaps.items.length} 条`); for (const g of out.gaps.items) console.log(`  ${g.feat} [${g.module}] ${g.coverage}`); }
  if (out.orphans) { console.log(`# orphans：结构违规 ${out.orphans.violations.length} 条`); for (const v of out.orphans.violations) console.log(`  ${v}`); }
  if (out.stale) { console.log(`# stale：过期豁免 ${out.stale.items.length} 条；结构违规 ${out.stale.violations.length} 条`); for (const v of out.stale.violations) console.log(`  ${v}`); }
  if (out.retired) { console.log(`# retired：条目 ${out.retired.items.length} 条；retired 仍被引用（结构违规）${out.retired.violations.length} 条`); for (const t of out.retired.items) console.log(`  ${t.family}:${t.key}（${t.source}）`); for (const v of out.retired.violations) console.log(`  ${v}`); }
  if (out.issueWithoutRegression) {
    console.log(`# issue-without-regression：open 无定向TC（report-only）${out.issueWithoutRegression.reportOnly.length} 条；结构违规 ${out.issueWithoutRegression.violations.length} 条`);
    for (const r of out.issueWithoutRegression.reportOnly) console.log(`  ${r.issue} [${r.status}] owner=${r.owner}`);
    for (const v of out.issueWithoutRegression.violations) console.log(`  ${v}`);
  }
  if (out.violations.length) console.log(`# 结果：结构违规合计 ${out.violations.length} 条 → exit 1`);
  else console.log('# 结果：无结构违规（覆盖缺口/查询结果为 report-only）→ exit 0');
}

// ---------------- 自检（12 类故障注入 + 绿色零误报，内嵌 fixture，不落盘） ----------------

export function fixtureData(overrides = {}) {
  const families = new Map(Object.entries({
    FEAT: { re: /^[A-Z]+-[A-Z]+-\d{3}$/ }, TC: { re: /^TC-[A-Z]+-\d{4}$/ }, ISSUE: { re: /^ISSUE-[A-Z]+-\d{4}$/ },
    RUN: { re: /^RUN-\d{8}T\d{6}Z/ }, DOC: { re: /^DOC-\d{4}$/ }, UC: { re: /^UC-[A-Z]+-\d{2,3}$/ }, US: { re: /^US-[A-Z]+-\d{2}$/ },
  }));
  const row = (id, extra = {}) => ({ id, ...extra });
  const base = {
    rootDir: '/fixture',
    prefixes: new Set(['sal']),
    familyRes: families,
    features: new Map([['SAL-ORDER-002', row('SAL-ORDER-002', { title: '销售订单', status: 'accepted', 'owner-doc': 'docs/design/sales.md', _file: 'sal.features.yaml', _module: 'sal' })]]),
    featureFiles: ['sal.features.yaml'],
    tcs: new Map([['TC-SAL-0001', row('TC-SAL-0001', { features: ['SAL-ORDER-002'], issue: ['ISSUE-SAL-0001'], status: 'active', type: 'e2e', automation: 'automated', _file: 'test-cases.yaml' })]]),
    issues: new Map([['ISSUE-SAL-0001', row('ISSUE-SAL-0001', { kind: 'defect', status: 'open', severity: 'major', owner: 'sal', affectedFeatures: ['SAL-ORDER-002'], links: ['TC-SAL-0001'], foundBy: 'e2e-run:RUN-20261222T035614Z-flux（failed）— x.flux-spec.ts', _file: 'sal.issues.yaml' })]]),
    docs: new Map([['DOC-0001', row('DOC-0001', { path: 'docs/design/sales.md', status: 'active', owner: 'sal', features: ['SAL-ORDER-002'], _file: 'doc-registry.yaml' })]]),
    runs: new Map([['RUN-20261222T035614Z-flux', row('RUN-20261222T035614Z-flux', { status: 'recorded', reportPath: 'docs/testing/e2e-runs/RUN/report.json', summary: {}, _file: 'registry.yaml' })]]),
    crosswalk: { useCases: [row('UC-SAL-01', { domain: 'sal', features: [], tcs: [], status: 'active' })], userStories: [], tombstones: [], aliases: [] },
    ledger: { families: new Map([['FEAT', { issued: new Set(['SAL-ORDER-002']), tombstones: new Map(), aliases: new Map() }]]) },
    exemptions: [],
    coverage: { modules: { sal: { features: [row('SAL-ORDER-002', { status: 'accepted', impl: ['a.xbiz'], tests: ['TC-SAL-0001'], coverage: 'full' })] } } },
    baseline: { specs: [row('x', { spec: 'tests/e2e/flux/sal.order.flux-spec.ts', registered: 'TC-SAL-0001', exempt: false, lastResult: 'pass' })], source: { fluxSpecs: 1 } },
    testIndex: { fluxSpecs: [row('x', { file: 'tests/e2e/flux/sal.order.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-ORDER-002'], issue: [] })] },
    existsFn: () => true,
  };
  return Object.assign(base, overrides);
}

export function selfTest() {
  const failures = [];
  const expect = (label, cond) => { if (!cond) failures.push(label); };
  const allViolations = (data) => [
    ...queryOrphans(data).violations, ...queryStale(data, { today: '2026-12-22' }).violations,
    ...queryRetired(data).violations, ...queryIssueRegression(data).violations,
  ];

  // 0 绿色零误报
  let v = allViolations(fixtureData());
  expect(`green-zero-false-positive（期望 0 违规，实得 ${v.length}）: ${v.join(' | ')}`, v.length === 0);

  // 1 孤儿引用：TC 引用未登记 FEAT
  v = queryOrphans(fixtureData({ tcs: new Map([['TC-SAL-0001', { id: 'TC-SAL-0001', features: ['SAL-GHOST-999'], issue: [], status: 'active', _file: 't.yaml' }]]) })).violations;
  expect(`orphan-ref（期望 1 条孤儿，实得 ${v.length}）: ${v.join(' | ')}`, v.length === 1 && /孤儿引用/.test(v[0]));

  // 2 跨族 ID 不一致：TC.issue 填了 FEAT 形态 id
  v = queryOrphans(fixtureData({ tcs: new Map([['TC-SAL-0001', { id: 'TC-SAL-0001', features: ['SAL-ORDER-002'], issue: ['SAL-ORDER-002'], status: 'active', _file: 't.yaml' }]]) })).violations;
  expect(`cross-family-mismatch（期望 1 条族不一致，实得 ${v.length}）: ${v.join(' | ')}`, v.length === 1 && /跨族 ID 不一致/.test(v[0]));

  // 3 retired 仍被引用：账本墓碑 FEAT 仍被 TC.features 引用
  const retiredData = fixtureData();
  retiredData.ledger.families.set('FEAT', { issued: new Set(['SAL-ORDER-002']), tombstones: new Map([['SAL-ORDER-002', { state: 'retired' }]]), aliases: new Map() });
  v = queryRetired(retiredData).violations;
  expect(`retired-still-referenced（期望 3 条引用面命中，实得 ${v.length}）: ${v.join(' | ')}`, v.length === 3 && v.every((x) => /仍被引用/.test(x)));

  // 4 registry/目录漂移：baseline 登记的 TC 不在登记表
  v = queryStale(fixtureData({ baseline: { specs: [{ spec: 's.ts', registered: 'TC-SAL-9999', exempt: false, lastResult: 'pass' }], source: { fluxSpecs: 1 } } }), { today: '2026-12-22' }).violations;
  expect(`registry-drift（期望 1 条 TC 漂移，实得 ${v.length}）: ${v.join(' | ')}`, v.length === 1 && /不在登记表/.test(v[0]));

  // 5 links 越投影：ISSUE.links 挂了 issue 反向投影不含它的 TC
  v = queryOrphans(fixtureData({ issues: new Map([['ISSUE-SAL-0001', { id: 'ISSUE-SAL-0001', status: 'open', affectedFeatures: [], links: ['TC-SAL-0001'], foundBy: 'RUN-20261222T035614Z-flux', _file: 'i.yaml' }]]) })).violations;
  // TC-SAL-0001.issue 为空 → links 指向已登记 TC（orphan 不报）；越投影归 check-issues 硬校验，此处验证 orphan 面不误报
  expect(`links-projection-subset（orphan 面不重复校验投影，期望 0，实得 ${v.length}）: ${v.join(' | ')}`, v.length === 0);
  // 双向不一致在 regression 面：resolved 的 regression TC 反向投影不含本 ISSUE
  v = queryIssueRegression(fixtureData({
    issues: new Map([['ISSUE-SAL-0001', { id: 'ISSUE-SAL-0001', status: 'resolved', regression: 'TC-SAL-0001', resolution: 'ok', _file: 'i.yaml' }]]),
    tcs: new Map([['TC-SAL-0001', { id: 'TC-SAL-0001', features: [], issue: [], status: 'active', _file: 't.yaml' }]]),
  })).violations;
  expect(`regression-inverse-mismatch（期望 1 条双向不一致，实得 ${v.length}）: ${v.join(' | ')}`, v.length === 1 && /双向不一致/.test(v[0]));

  // 6 stale exempt 过期
  v = queryStale(fixtureData({ exemptions: [{ pattern: 'tmp/**', reason: 'r', owner: 'o', 'closing-condition': 'c', expires: '2020-01-01' }] }), { today: '2026-12-22' }).violations;
  expect(`stale-expired-exemption（期望 1 条过期，实得 ${v.length}）: ${v.join(' | ')}`, v.length === 1 && /豁免已过期/.test(v[0]));

  // 7 gaps 口径：none/impl-only/test-only 全入清单，full 不入
  const gaps = queryGaps(fixtureData({ coverage: { modules: { sal: { features: [
    { id: 'A', coverage: 'none' }, { id: 'B', coverage: 'impl-only' }, { id: 'C', coverage: 'test-only' }, { id: 'D', coverage: 'full' },
  ] } } } }));
  expect(`gaps-semantics（期望 3 条 none/impl-only/test-only，实得 ${gaps.items.length}）`, gaps.items.length === 3 && !gaps.items.some((g) => g.feat === 'D') && gaps.violations.length === 0);

  // 8 bad json：JSON 不可解析 → InputError（exit 2 面）
  let threw = null;
  try { parseJsonOrThrow('{oops', 'fixture.json'); } catch (e) { threw = e; }
  expect(`bad-json（期望 InputError）`, threw instanceof InputError);

  // 9 unknown family：不属任何族的 id → 邻域投影报 unrecognized（用法错，exit 2 面）
  const nb = neighborhood(fixtureData(), 'XYZ-001');
  expect(`unknown-family（期望 family=null）`, nb.family === null && nb.error === 'unrecognized-id');

  // 10 resolved 无 regression（硬义务缺失）
  v = queryIssueRegression(fixtureData({ issues: new Map([['ISSUE-SAL-0001', { id: 'ISSUE-SAL-0001', status: 'closed', _file: 'i.yaml' }]]) })).violations;
  expect(`resolved-without-regression（期望 1 条，实得 ${v.length}）: ${v.join(' | ')}`, v.length === 1 && /缺 regression/.test(v[0]));

  // 11 open 无定向 TC = report-only（不产生结构违规）
  const r = queryIssueRegression(fixtureData({ issues: new Map([['ISSUE-SAL-0002', { id: 'ISSUE-SAL-0002', status: 'open', _file: 'i.yaml' }]]) }));
  expect(`open-without-targeted-tc（期望 report-only 1 条、违规 0）`, r.reportOnly.length === 1 && r.violations.length === 0);

  // 12 baseline exempt 标记漂移：标 exempt 但不匹配任何豁免 pattern
  v = queryStale(fixtureData({ baseline: { specs: [{ spec: 'ghost.ts', registered: null, exempt: true, lastResult: 'pass' }], source: { fluxSpecs: 1 } } }), { today: '2026-12-22' }).violations;
  expect(`baseline-exempt-drift（期望 1 条，实得 ${v.length}）: ${v.join(' | ')}`, v.length === 1 && /不匹配任何豁免/.test(v[0]));

  // 13 邻域投影健全：绿色 fixture 上 FEAT/TC/ISSUE 邻域可投影且引用面非空
  const data = fixtureData();
  expect(`neighborhood-feat（定义+引用面）`, neighborhood(data, 'SAL-ORDER-002').definition.length === 1 && neighborhood(data, 'SAL-ORDER-002').references.length >= 3);
  expect(`neighborhood-tc（定义+投影）`, neighborhood(data, 'TC-SAL-0001').references.length >= 2);
  expect(`neighborhood-issue（定向TC 反向投影）`, JSON.stringify(neighborhood(data, 'ISSUE-SAL-0001').targetedTcs) === '["TC-SAL-0001"]');
  expect(`neighborhood-feat-coverage（覆盖投影）`, neighborhood(data, 'SAL-ORDER-002').coverage.coverage === 'full');
  expect(`neighborhood-run（foundBy 投影）`, neighborhood(data, 'RUN-20261222T035614Z-flux').references.some((r) => r.surface === 'issue-foundBy'));
  expect(`neighborhood-doc（owner-doc 反查）`, neighborhood(data, 'DOC-0001').references.some((r) => r.surface === 'feature-owner-doc'));
  expect(`neighborhood-uc（crosswalk）`, neighborhood(data, 'UC-SAL-01').definition.length === 1);

  if (failures.length) {
    console.error(`[trace-query self-test] FAIL ${failures.length} 项:`);
    for (const f of failures) console.error(`  - ${f}`);
    return 1;
  }
  console.log('[trace-query self-test] pass：13 组断言（12 类故障注入 + 绿色零误报）全部符合预期');
  return 0;
}

// ---------------- 入口 ----------------

function usage() {
  console.error(`用法: node tools/trace-query.mjs --id <ID> | --gaps | --orphans | --stale | --retired | --issue-without-regression [--json] | --self-test
退出码: 0 = pass（查询结果/覆盖缺口 report-only）, 1 = 跨族结构违规/自检失败, 2 = 用法错/IO 或解析失败`);
}

async function main(args) {
  if (args.includes('--self-test')) {
    const rest = args.filter((a) => a !== '--self-test');
    if (rest.length) { usage(); return 2; }
    return selfTest();
  }
  const queries = { id: null, gaps: false, orphans: false, stale: false, retired: false, issueRegression: false, json: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--id') { queries.id = args[++i]; if (!queries.id) { usage(); return 2; } }
    else if (a === '--gaps') queries.gaps = true;
    else if (a === '--orphans') queries.orphans = true;
    else if (a === '--stale') queries.stale = true;
    else if (a === '--retired') queries.retired = true;
    else if (a === '--issue-without-regression') queries.issueRegression = true;
    else if (a === '--json') queries.json = true;
    else { console.error(`未知参数: ${a}`); usage(); return 2; }
  }
  if (!queries.id && !queries.gaps && !queries.orphans && !queries.stale && !queries.retired && !queries.issueRegression) { usage(); return 2; }

  try {
    const data = await collectData();
    const out = runQueries(data, queries);
    if (queries.json) console.log(JSON.stringify(out, null, 2));
    else printHuman(out);
    if (out.neighborhoods.some((nb) => nb.error)) return 2; // 用法错：id 不属任何已登记族
    return out.violations.length ? 1 : 0;
  } catch (e) {
    if (e instanceof InputError) { console.error(`[trace-query] 输入错误: ${e.message}`); return 2; }
    console.error(`[trace-query] 操作性失败: ${e.message}`);
    return 2;
  }
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((e) => { console.error(`[trace-query] operational failure: ${e.message}`); process.exitCode = 2; });
}
