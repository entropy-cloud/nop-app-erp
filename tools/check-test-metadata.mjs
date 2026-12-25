#!/usr/bin/env node
// check-test-metadata.mjs — WI7 测试元数据扫描器：Java 注解 / flux 文件头 → annotated | exempt | non-test | uncovered。
//
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-21-2228-1-wi7-test-metadata-protocol.md Phase 2
// Spec: docs/architecture/test-metadata.md（协议 owner doc）· docs/architecture/test-annotation.md（TC 身份模型）
// ID 规范: docs/context/id-namespaces.md（族 grammar 的唯一书写处；本工具经 parseSpecDoc/parsePrefixes 复用）
// 登记表: docs/testing/test-cases.yaml（TC 唯一分配面）· docs/testing/test-exemptions.yaml（豁免面）
//
// Usage:
//   node tools/check-test-metadata.mjs                    # report-only（= --report）：三态计数 + 结构违规
//   node tools/check-test-metadata.mjs --strict           # 零缺口证明：uncovered > 0 时 exit 1
//   node tools/check-test-metadata.mjs --paths <glob...>  # 把扫描面缩到匹配路径（批次证明；可重复）
//   node tools/check-test-metadata.mjs --json             # 机器可读摘要
//   node tools/check-test-metadata.mjs --self-test        # 内嵌 fixture 自检（不落盘）
//
// 扫描面：module-*/**/src/test/java/**/*.java + app-erp-all/src/test/java/**/*.java
//        + tests/e2e/flux/**/*.flux-spec.ts。
// 逐文件分类：annotated（合法 @TestCase+@Feature / flux 头）· exempt（命中豁免登记表）·
//   non-test（Java 无有效测试方法：抽象类/接口/枚举/helper）· uncovered（其余）。
// 结构违规（任何模式 exit 1）：坏注解（非字面量值、多 TC、@Feature 缺 @TestCase、内部类单独注解、注解在非测试类上）、
//   未登记 TC、MOD 前缀不一致、@Feature 集合 ≠ 登记表 features、重复 TC（跨文件）、
//   豁免与注解冲突、同文件多个豁免命中、豁免条目 schema 坏 / closing-condition 为「历史遗留」式。
// 退出码：0 = 通过（report-only 计数如实打印）；1 = 结构违规，或 --strict 下存在 uncovered；2 = 用法错 / IO 或解析失败。
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs。

import { readFile, readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { load as yamlLoad } from './vendor/js-yaml.mjs';
import { parseRegistry } from './lib/registry.mjs';
import { parseSpecDoc, parsePrefixes } from './check-id-lifecycle.mjs';
import { parseFluxHeader, parseUnitName, extractJavaAnnotations } from './gen-test-index.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

const TEST_CASES = 'docs/testing/test-cases.yaml';
const FEATURES_DIR = 'docs/requirements/features';
const SPEC_DOC = 'docs/context/id-namespaces.md';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const EXEMPTIONS = 'docs/testing/test-exemptions.yaml';
const EXEMPTION_SCHEMA = 'test-exemption-registry/v1';
const EXEMPTION_FIELDS = ['pattern', 'reason', 'owner', 'closing-condition', 'expires'];
const EXEMPTION_REQUIRED = ['pattern', 'reason', 'owner', 'closing-condition'];
// C9：豁免关闭条件不得是「历史遗留」式借口（不可验证的永久豁免）。
const C9_FORBIDDEN = /(历史遗留|遗留问题|存量债务|已知问题|长期存在|\bTODO\b|N\/A|^无$|^none$)/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

class InputError extends Error {}

// ---------------- glob（--paths 与豁免 pattern 共用；相对仓库根的 POSIX 路径） ----------------

export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

const compileGlobs = (globs) => globs.map((g) => ({ glob: g, re: globToRegExp(g) }));
const matchesAny = (compiled, rel) => compiled.some(({ re }) => re.test(rel));

// ---------------- 豁免登记表 ----------------

// 解析并校验 docs/testing/test-exemptions.yaml。
// 返回 { entries: [{pattern, reason, owner, closingCondition, expires, expired, re}], violations }。
export function parseExemptions(text, today) {
  const violations = [];
  let doc;
  try { doc = yamlLoad(text); }
  catch (e) { throw new InputError(`${EXEMPTIONS}: YAML 不可解析: ${e.message}`); }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return { entries: [], violations: ['豁免登记表顶层必须是映射'] };
  }
  for (const k of Object.keys(doc)) if (!['schema', 'exemptions'].includes(k)) violations.push(`未知顶层键: ${k}`);
  if (doc.schema !== EXEMPTION_SCHEMA) violations.push(`schema 必须是 ${EXEMPTION_SCHEMA}，得到 ${JSON.stringify(doc.schema)}`);
  if (!Array.isArray(doc.exemptions)) {
    violations.push('exemptions 必须是列表（可为空）');
    return { entries: [], violations };
  }
  const entries = [];
  doc.exemptions.forEach((raw, idx) => {
    const where = `exemptions[${idx}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { violations.push(`${where}: 条目必须是映射`); return; }
    for (const k of Object.keys(raw)) if (!EXEMPTION_FIELDS.includes(k)) violations.push(`${where}: 未知字段 ${k}（允许 ${EXEMPTION_FIELDS.join('|')}）`);
    for (const k of EXEMPTION_REQUIRED) if (typeof raw[k] !== 'string' || !raw[k].trim()) violations.push(`${where}: 缺必填字段 ${k}`);
    const pattern = typeof raw.pattern === 'string' ? raw.pattern.trim() : '';
    if (pattern && (pattern.startsWith('/') || pattern.split('/').includes('..'))) violations.push(`${where}: pattern 必须是仓库根的相对 glob: ${pattern}`);
    const cc = typeof raw['closing-condition'] === 'string' ? raw['closing-condition'].trim() : '';
    if (cc && C9_FORBIDDEN.test(cc)) violations.push(`${where}: closing-condition 不得为「历史遗留」式（C9）：${JSON.stringify(cc)}`);
    let expires = null;
    if ('expires' in raw) {
      // 未加引号的 YYYY-MM-DD 会被 YAML 解析为 Date；两者都归一为日期字符串。
      const value = raw.expires instanceof Date ? raw.expires.toISOString().slice(0, 10) : raw.expires;
      if (typeof value !== 'string' || !DATE_RE.test(value) || Number.isNaN(Date.parse(value)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
        violations.push(`${where}: expires 必须是合法的 YYYY-MM-DD 日期，得到 ${JSON.stringify(raw.expires)}`);
      } else expires = value;
    }
    if (!pattern) return;
    entries.push({
      pattern,
      reason: raw.reason,
      owner: raw.owner,
      closingCondition: raw['closing-condition'],
      expires,
      expired: !!(expires && today && expires < today),
      re: globToRegExp(pattern),
    });
  });
  return { entries, violations };
}

// ---------------- Java 继承解析 ----------------

// 在全部扫描源上解析 extends 链，给每个类型补 effectiveTestMethods（自有或继承）。
// 只在扫描面内解析：外部基类（如 nop-autotest-junit 的 JunitAutoTestCase）不反射。
export function analyzeJava(sources) {
  const files = sources.map(({ file, text }) => ({ file, ...extractJavaAnnotations(text) }));
  const bySimple = new Map();
  for (const f of files) for (const t of f.types) {
    if (!bySimple.has(t.simpleName)) bySimple.set(t.simpleName, []);
    bySimple.get(t.simpleName).push(t);
  }
  const cache = new Map();
  const effective = (t, seen) => {
    if (cache.has(t)) return cache.get(t);
    if (seen.has(t)) return false;
    seen.add(t);
    let v = t.hasTestMethods;
    if (!v && t.extendsName) {
      for (const cand of bySimple.get(t.extendsName) || []) {
        if (effective(cand, new Set(seen))) { v = true; break; }
      }
    }
    cache.set(t, v);
    return v;
  };
  for (const f of files) for (const t of f.types) t.effectiveTestMethods = effective(t, new Set());
  return files;
}

// ---------------- 分类与对账（纯函数） ----------------

const groupOf = (file) => {
  const m = file.match(/^(module-[^/]+)\//);
  if (m) return m[1];
  if (file.startsWith('app-erp-all/')) return 'app-erp-all';
  const fm = file.match(/^tests\/e2e\/flux\/([^/]+)\//);
  return fm ? `flux:${fm[1]}` : 'other';
};

const emptyCounts = () => ({ total: 0, annotated: 0, exempt: 0, nonTest: 0, uncovered: 0 });

// inputs: { javaSources, fluxSources, testCasesText, featureFiles, specText, prefixText, exemptionsText, today }
// opts: { paths: string[], strict: boolean }
export function classifyMetadata(inputs, opts = {}) {
  const violations = [];
  const reportOnly = [];
  const spec = parseSpecDoc(inputs.specText);
  if (spec.errors.length) throw new InputError(`${SPEC_DOC}: ${spec.errors.join('; ')}`);
  const prefixes = parsePrefixes(inputs.prefixText);
  if (!prefixes.size) throw new InputError(`无法从前缀表解析 token: ${PREFIX_DOC}`);
  const tcRe = spec.families.get('TC')?.re;
  const featRe = spec.families.get('FEAT')?.re;
  const issueRe = spec.families.get('ISSUE')?.re;
  if (!tcRe || !featRe || !issueRe) throw new InputError(`${SPEC_DOC}: 族表缺 TC/FEAT/ISSUE grammar`);

  let reg;
  try { reg = parseRegistry(inputs.testCasesText, { kind: 'test-case-registry', file: TEST_CASES }); }
  catch (e) { throw new InputError(`${TEST_CASES}: 登记表不可解析: ${e.message}`); }
  const entryById = new Map();
  for (const raw of Array.isArray(reg.doc.testCases) ? reg.doc.testCases : []) {
    if (raw && typeof raw.id === 'string') entryById.set(raw.id, raw);
  }

  const featureIds = new Set();
  for (const { name, text } of inputs.featureFiles) {
    let freg;
    try { freg = parseRegistry(text, { kind: 'feature-registry', file: name }); }
    catch (e) { throw new InputError(`${name}: 特性登记表不可解析: ${e.message}`); }
    for (const f of Array.isArray(freg.doc.features) ? freg.doc.features : []) if (f && typeof f.id === 'string') featureIds.add(f.id);
  }

  const exemption = parseExemptions(inputs.exemptionsText, inputs.today);
  violations.push(...exemption.violations);
  const compiledPaths = compileGlobs(opts.paths || []);
  const inScope = (file) => compiledPaths.length === 0 || matchesAny(compiledPaths, file);

  const counts = { java: emptyCounts(), flux: emptyCounts() };
  const byModule = new Map();
  const files = [];
  const tcSeen = new Map();
  const exemptionHits = new Map();

  const modOf = (id, family) => (family === 'FEAT' ? id.split('-')[0] : id.split('-')[1]);
  const modOk = (id, family) => prefixes.has(String(modOf(id, family)).toLowerCase());

  // 所有已注解 TC 的登记表对账（存在性 / 生命周期 / features 集合 / 前缀一致）。
  const checkRefs = (where, label, tc, feats, issues) => {
    const entry = entryById.get(tc);
    if (!entry) violations.push(`${where}: ${label} 引用了未登记 TC: ${tc}（先登记再引用）`);
    else {
      if (entry.status === 'retired') violations.push(`${where}: ${label} 引用了 retired TC: ${tc}（终态不复活）`);
      else if (entry.status === 'deprecated') reportOnly.push(`${where}: ${label} 引用 deprecated TC: ${tc}（report-only）`);
      const regFeat = new Set(Array.isArray(entry.features) ? entry.features : []);
      const annFeat = new Set(feats);
      const missing = [...annFeat].filter((f) => !regFeat.has(f)).sort();
      const extra = [...regFeat].filter((f) => !annFeat.has(f)).sort();
      if (missing.length || extra.length) {
        violations.push(`${where}: ${label} 特性集合 ≠ 登记表 ${tc} features [${[...regFeat].sort().join(',')}]（注解多: ${missing.join(',') || '无'}；登记表多: ${extra.join(',') || '无'}）`);
      }
    }
    for (const f of feats) {
      if (!featureIds.has(f)) violations.push(`${where}: ${label} 特性未登记: ${f}（${FEATURES_DIR}/*.features.yaml）`);
      const mod = modOf(f, 'FEAT');
      if (String(mod).toUpperCase() !== tc.split('-')[1]) violations.push(`${where}: ${label} 特性 ${f} 的模块 ${mod} ≠ TC 模块 ${tc.split('-')[1]}`);
    }
    for (const i of issues) {
      if (!issueRe.test(i)) violations.push(`${where}: ${label} issue id 语法坏: ${i}（ISSUE 登记表未交付，只校验语法）`);
      else if (!modOk(i, 'ISSUE')) violations.push(`${where}: ${label} issue id ${i} MOD ${modOf(i, 'ISSUE')} 不在前缀表`);
    }
  };

  const registerTc = (where, tc) => {
    if (tcSeen.has(tc)) violations.push(`${where}: TC ${tc} 已在 ${tcSeen.get(tc)} 出现（同一 TC 不得跨文件重复）`);
    else tcSeen.set(tc, where);
  };

  const applyExemption = (file, state) => {
    const matched = exemption.entries.filter((e) => e.re.test(file));
    for (const e of matched) exemptionHits.set(e.pattern, (exemptionHits.get(e.pattern) || 0) + 1);
    if (!matched.length) return state;
    if (state === 'annotated') {
      violations.push(`${file}: 豁免与注解冲突（命中 ${matched.map((e) => e.pattern).join(', ')}）`);
      return state;
    }
    if (matched.length > 1) {
      violations.push(`${file}: 多个豁免条目命中（${matched.map((e) => e.pattern).join(', ')}）——每文件一个 owner`);
      return state;
    }
    if (state === 'non-test') {
      reportOnly.push(`${file}: 豁免命中非测试文件（无测试方法）— 可删除该条 ${matched[0].pattern}`);
      return state;
    }
    const e = matched[0];
    if (e.expired) {
      reportOnly.push(`${file}: 豁免已过期（expires ${e.expires}，owner ${e.owner}，关闭条件：${e.closingCondition}）`);
      return state;
    }
    return 'exempt';
  };

  // ---- Java ----
  const javaFiles = analyzeJava(inputs.javaSources);
  for (const f of javaFiles) {
    if (!inScope(f.file)) continue;
    counts.java.total++;
    const top = f.types.filter((t) => t.depth === 0);
    const testClasses = top.filter((t) => t.kind === 'class' && !t.abstract && t.effectiveTestMethods);
    const anyAnn = top.some((t) => t.testCase.length || t.feature.length || t.coversIssue.length);
    for (const t of f.types) {
      if (t.depth > 0 && (t.testCase.length || t.feature.length || t.coversIssue.length)) violations.push(`${f.file}: 内部类 ${t.simpleName} 不得单独注解（@Nested 内部类继承外层 TC）`);
    }
    for (const ann of f.unclaimedAnnotations) violations.push(`${f.file}: @${ann} 不在类型声明上（@Target(TYPE)）`);

    let state = 'uncovered';
    let reason = null;
    let tc = null;
    if (!testClasses.length) {
      if (anyAnn) violations.push(`${f.file}: 元数据注解在非测试类上（无测试方法或抽象类）`);
      state = 'non-test';
    } else {
      if (testClasses.length > 1) violations.push(`${f.file}: 同一文件 ${testClasses.length} 个含测试方法的顶层测试类（协议：一文件一 TC）`);
      const cls = testClasses[0];
      for (const e of cls.errors) violations.push(`${f.file}: ${cls.simpleName}: ${e}`);
      const legacy = parseUnitName(path.basename(f.file));
      if (legacy.error) violations.push(`${f.file}: ${legacy.error}`);
      const feats = [];
      const issues = [];
      if (cls.testCase.length > 1) {
        violations.push(`${f.file}: ${cls.simpleName}: 多个 @TestCase（每个测试类恰一个）`);
        reason = 'multiple @TestCase';
      } else if (cls.testCase.length === 0) {
        if (cls.feature.length || cls.coversIssue.length) violations.push(`${f.file}: ${cls.simpleName}: 有 @Feature/@CoversIssue 但缺 @TestCase`);
        if (legacy.tc) { tc = legacy.tc; reason = 'legacy (_TC_ only)'; }
      } else {
        tc = cls.testCase[0];
        feats.push(...cls.feature);
        issues.push(...cls.coversIssue);
        let refsOk = true;
        if (!tcRe.test(tc)) { violations.push(`${f.file}: @TestCase id 语法坏: ${tc}`); refsOk = false; }
        else if (!modOk(tc, 'TC')) { violations.push(`${f.file}: @TestCase MOD ${modOf(tc, 'TC')} 不在前缀表`); refsOk = false; }
        if (!feats.length) { violations.push(`${f.file}: ${cls.simpleName}: @TestCase 缺 @Feature（至少一个）`); refsOk = false; }
        for (const fid of feats) {
          if (!featRe.test(fid)) { violations.push(`${f.file}: @Feature id 语法坏: ${fid}`); refsOk = false; }
          else if (!modOk(fid, 'FEAT')) { violations.push(`${f.file}: @Feature MOD ${modOf(fid, 'FEAT')} 不在前缀表`); refsOk = false; }
        }
        if (legacy.tc && legacy.tc !== tc) violations.push(`${f.file}: @TestCase ${tc} 与 _TC_ 类名 ${legacy.tc} 不一致`);
        if (refsOk) { checkRefs(f.file, '@TestCase', tc, feats, issues); state = 'annotated'; }
        else reason = 'invalid annotation';
      }
    }
    if (tc) registerTc(f.file, tc);
    state = applyExemption(f.file, state);
    counts.java[state === 'non-test' ? 'nonTest' : state]++;
    files.push({ file: f.file, source: 'java', state, tc, reason });
  }

  // ---- flux ----
  for (const s of inputs.fluxSources) {
    if (!inScope(s.file)) continue;
    counts.flux.total++;
    const h = parseFluxHeader(s.text);
    let state = 'uncovered';
    let reason = null;
    let tc = null;
    if (h.dupKeys.length) {
      violations.push(`${s.file}: 重复的 ${h.dupKeys.join('/')} 键`);
      reason = 'duplicate header keys';
    } else if (!h.absent) {
      const feats = h.feat || [];
      const issues = h.issue || [];
      let refsOk = true;
      if (!h.tc) { violations.push(`${s.file}: 有头但缺 tc 键`); refsOk = false; }
      if (!feats.length) { violations.push(`${s.file}: 有 tc 头但缺 feat 键`); refsOk = false; }
      if (h.tc) {
        tc = h.tc;
        if (!tcRe.test(tc)) { violations.push(`${s.file}: tc id 语法坏: ${tc}`); refsOk = false; }
        else if (!modOk(tc, 'TC')) { violations.push(`${s.file}: tc MOD ${modOf(tc, 'TC')} 不在前缀表`); refsOk = false; }
      }
      for (const fid of feats) {
        if (!featRe.test(fid)) { violations.push(`${s.file}: feat id 语法坏: ${fid}`); refsOk = false; }
        else if (!modOk(fid, 'FEAT')) { violations.push(`${s.file}: feat MOD ${modOf(fid, 'FEAT')} 不在前缀表`); refsOk = false; }
        else if (tc && modOf(fid, 'FEAT').toUpperCase() !== tc.split('-')[1]) { violations.push(`${s.file}: feat ${fid} 前缀 ≠ tc 模块 ${tc.split('-')[1]}`); refsOk = false; }
      }
      if (refsOk) { checkRefs(s.file, 'flux 头', tc, feats, issues); state = 'annotated'; }
      else reason = 'invalid header';
    }
    if (tc) registerTc(s.file, tc);
    state = applyExemption(s.file, state);
    counts.flux[state]++;
    files.push({ file: s.file, source: 'flux', state, tc, reason });
  }

  // ---- 汇总 ----
  for (const r of files) {
    const g = groupOf(r.file);
    if (!byModule.has(g)) byModule.set(g, { annotated: 0, exempt: 0, nonTest: 0, uncovered: 0 });
    const b = byModule.get(g);
    b[r.state === 'non-test' ? 'nonTest' : r.state]++;
  }
  const matchedPatterns = new Set([...exemptionHits.keys()]);
  const exemptionStats = {
    entries: exemption.entries.length,
    matched: matchedPatterns.size,
    expired: exemption.entries.filter((e) => e.expired).length,
    unused: exemption.entries.filter((e) => !matchedPatterns.has(e.pattern)).length,
  };
  const uncoveredTotal = counts.java.uncovered + counts.flux.uncovered;
  return {
    violations,
    reportOnly,
    counts,
    byModule: Object.fromEntries([...byModule.entries()].sort(([a], [b]) => (a < b ? -1 : 1))),
    exemptions: exemptionStats,
    files,
    paths: opts.paths || [],
    strict: !!opts.strict,
    strictGap: uncoveredTotal,
  };
}

// ---------------- 输出 ----------------

export function toJson(result) {
  return {
    ok: result.violations.length === 0 && (!result.strict || result.strictGap === 0),
    strict: result.strict,
    paths: result.paths,
    counts: result.counts,
    byModule: result.byModule,
    exemptions: result.exemptions,
    violations: result.violations,
    reportOnly: result.reportOnly,
    uncovered: result.files.filter((f) => f.state === 'uncovered').map((f) => ({ file: f.file, source: f.source, tc: f.tc, reason: f.reason })),
  };
}

function fmt(c) {
  return `annotated ${c.annotated} · exempt ${c.exempt} · non-test ${c.nonTest} · uncovered ${c.uncovered}`;
}

function printHuman(result) {
  console.log('[check-test-metadata] 测试元数据扫描（report-only：uncovered 不阻塞；结构违规阻塞）');
  console.log(`  路径过滤: ${result.paths.length ? result.paths.join(' ') : '（无，全扫描面）'}`);
  console.log(`  Java: ${result.counts.java.total} 文件 → ${fmt(result.counts.java)}`);
  console.log(`  flux: ${result.counts.flux.total} 文件 → ${fmt(result.counts.flux)}`);
  console.log(`  豁免: 登记 ${result.exemptions.entries} 条 · 命中 ${result.exemptions.matched} · 过期 ${result.exemptions.expired} · 未命中 ${result.exemptions.unused}`);
  const mods = Object.entries(result.byModule);
  if (mods.length) console.log(`  按路径组: ${mods.map(([g, b]) => `${g}(uncovered=${b.uncovered}/${b.annotated + b.exempt + b.nonTest + b.uncovered})`).join(' · ')}`);
  for (const r of result.reportOnly) console.log(`  report-only: ${r}`);
  if (result.violations.length) {
    console.error(`[check-test-metadata] 结构违规 ${result.violations.length} 项:`);
    for (const v of result.violations) console.error(`  - ${v}`);
    console.error('[check-test-metadata] FAIL（结构违规）');
    return;
  }
  if (result.strict && result.strictGap > 0) {
    console.error(`[check-test-metadata] STRICT FAIL：${result.strictGap} 个 uncovered 文件（零缺口证明未达成）`);
    for (const f of result.files.filter((x) => x.state === 'uncovered')) console.error(`  - ${f.file}${f.reason ? `（${f.reason}）` : ''}`);
    return;
  }
  console.log('[check-test-metadata] OK（report-only：uncovered 不阻塞；--strict 用于零缺口证明）');
}

// ---------------- 磁盘装载 ----------------

async function walk(dir, filter, acc = []) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return acc; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, filter, acc);
    else if (filter(p, e.name)) acc.push(p);
  }
  return acc;
}

const relOf = (abs) => path.relative(rootDir, abs).split(path.sep).join('/');

function localToday() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function loadInputs() {
  const read = async (rel) => {
    try { return await readFile(path.join(rootDir, rel), 'utf8'); }
    catch { throw new InputError(`输入缺失或不可读: ${rel}`); }
  };
  const javaAbs = await walk(rootDir, (p, name) =>
    p.includes(`${path.sep}src${path.sep}test${path.sep}java${path.sep}`)
    && (p.includes(`${path.sep}module-`) || p.startsWith(path.join(rootDir, 'app-erp-all') + path.sep))
    && name.endsWith('.java'));
  const fluxAbs = await walk(path.join(rootDir, 'tests/e2e/flux'), (_p, name) => name.endsWith('.flux-spec.ts'));
  const readAll = async (absList) => Promise.all(absList.sort().map(async (abs) => ({ file: relOf(abs), text: await readFile(abs, 'utf8') })));
  const featureFiles = [];
  for (const name of (await readdir(path.join(rootDir, FEATURES_DIR))).filter((n) => n.endsWith('.features.yaml')).sort()) {
    featureFiles.push({ name: `${FEATURES_DIR}/${name}`, text: await read(`${FEATURES_DIR}/${name}`) });
  }
  return {
    javaSources: await readAll(javaAbs),
    fluxSources: await readAll(fluxAbs),
    testCasesText: await read(TEST_CASES),
    featureFiles,
    specText: await read(SPEC_DOC),
    prefixText: await read(PREFIX_DOC),
    exemptionsText: await read(EXEMPTIONS),
    today: localToday(),
  };
}

// ---------------- 参数 ----------------

export function parseArgs(argv) {
  const opts = { strict: false, json: false, selfTest: false, paths: [], error: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--strict') opts.strict = true;
    else if (a === '--report') { /* 缺省模式，显式接受 */ }
    else if (a === '--json') opts.json = true;
    else if (a === '--self-test') opts.selfTest = true;
    else if (a === '--paths') {
      while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) opts.paths.push(argv[++i]);
    } else if (a.startsWith('--paths=')) opts.paths.push(a.slice('--paths='.length));
    else { opts.error = `未知参数: ${a}`; break; }
  }
  if (!opts.error && opts.selfTest && (opts.strict || opts.json || opts.paths.length)) opts.error = '--self-test 不接受其他参数';
  if (!opts.error && opts.paths.some((p) => !p.trim())) opts.error = '--paths 需要非空 glob';
  return opts;
}

// ---------------- --self-test（内嵌 fixture，不落盘；≥10 类故障注入 + 绿色 fixture） ----------------

export async function runSelfTest() {
  const fails = [];
  const ok = (cond, label) => { if (!cond) fails.push(label); };
  const has = (res, needle, label) => ok(res.violations.some((v) => String(v).includes(needle)), `${label}: 未抓出（${JSON.stringify(res.violations.slice(0, 6))}）`);
  const clean = (res, label) => ok(res.violations.length === 0, `${label}: 应零违规（${JSON.stringify(res.violations.slice(0, 6))}）`);

  const { fixtureSpecText } = await import('./check-id-lifecycle.mjs');
  const SPEC_TEXT = fixtureSpecText();
  const PREFIX_TEXT = ['md', 'sal', 'fin', 'inv', 'mfg', 'pur', 'hr', 'ct', 'log', 'b2b', 'notify', 'mnt'].map((p) => `| ${p} | x |`).join('\n');
  const TC_REG = [
    'schema: test-case-registry/v1',
    'testCases:',
    '  - id: TC-SAL-0001',
    '    features: [SAL-ORDER-002]',
    '    status: active',
    '  - id: TC-SAL-0002',
    '    features: [SAL-RETURN-005]',
    '    status: active',
    'tombstones: []',
    'aliases: []',
    '',
  ].join('\n');
  const FEATURES = [{ name: 'sal.features.yaml', text: 'schema: feature-registry/v1\nmodule: sal\nfeatures:\n  - id: SAL-ORDER-002\n    status: accepted\n  - id: SAL-RETURN-005\n    status: accepted\ntombstones: []\naliases: []\n' }];
  const EMPTY_EX = `schema: ${EXEMPTION_SCHEMA}\nexemptions: []\n`;
  const exDoc = (entries) => `schema: ${EXEMPTION_SCHEMA}\nexemptions:\n${entries.map((e) => `  - pattern: ${e.pattern}\n    reason: ${e.reason || 'fixture reason'}\n    owner: ${e.owner || 'wi7-executor'}\n    closing-condition: ${e.cc || 'WI23 回溯时补 @TestCase/@Feature'}\n${e.expires ? `    expires: ${e.expires}\n` : ''}`).join('')}`;

  const javaFile = (cls, anns, body = '    @Test\n    public void a() {}\n', pkg = 'app.erp.sal.service') =>
    `package ${pkg};\n\nimport org.junit.jupiter.api.Test;\n\n${anns}${anns ? '\n' : ''}public class ${cls} {\n${body}}\n`;
  const goodJava = (file, cls = 'OrderTest', tc = 'TC-SAL-0001', feat = 'SAL-ORDER-002') =>
    ({ file, text: javaFile(cls, `@TestCase("${tc}")\n@Feature("${feat}")`) });
  const fluxFile = (file, tc = 'TC-SAL-0002', feat = 'SAL-RETURN-005', issue = null) =>
    ({ file, text: `// feat: [${feat}]\n// tc: ${tc}\n${issue ? `// issue: [${issue}]\n` : ''}\nimport { test } from './_helper';\n` });

  const run = (over = {}, opts = {}) => classifyMetadata({
    javaSources: [], fluxSources: [], testCasesText: TC_REG, featureFiles: FEATURES,
    specText: SPEC_TEXT, prefixText: PREFIX_TEXT, exemptionsText: EMPTY_EX,
    today: '2026-12-21', ...over,
  }, opts);

  // 绿色 fixture：Java 注解 + flux 头零误报
  {
    const res = run({ javaSources: [goodJava('module-sal/erp-sal-service/src/test/java/app/erp/sal/service/OrderTest.java')], fluxSources: [fluxFile('tests/e2e/flux/a.flux-spec.ts', 'TC-SAL-0002', 'SAL-RETURN-005', 'ISSUE-FIN-0001')] });
    clean(res, '绿色 fixture');
    ok(res.counts.java.annotated === 1 && res.counts.flux.annotated === 1, `绿色 fixture 计数: ${JSON.stringify(res.counts)}`);
    ok(res.counts.java.nonTest === 0 && res.counts.java.uncovered === 0, '绿色 fixture 无 non-test/uncovered');
  }
  // (1) @Feature 集合 ≠ 登记表 features
  {
    const res = run({ javaSources: [goodJava('module-sal/x/OrderTest.java', 'OrderTest', 'TC-SAL-0001', 'SAL-RETURN-005')] });
    has(res, '≠ 登记表', '(1) @Feature 集合漂移');
  }
  // (2) 未登记 TC
  has(run({ javaSources: [goodJava('module-sal/x/OrderTest.java', 'OrderTest', 'TC-SAL-0099')] }), '未登记 TC', '(2) 未登记 TC');
  // (3) retired TC 被引用 → 红；deprecated → report-only 不红
  {
    const retired = TC_REG.replace('  - id: TC-SAL-0001\n    features: [SAL-ORDER-002]\n    status: active', '  - id: TC-SAL-0001\n    features: [SAL-ORDER-002]\n    status: retired');
    has(run({ testCasesText: retired, javaSources: [goodJava('module-sal/x/OrderTest.java')] }), 'retired TC', '(3) retired TC');
    const deprecated = retired.replace('status: retired', 'status: deprecated');
    const res = run({ testCasesText: deprecated, javaSources: [goodJava('module-sal/x/OrderTest.java')] });
    clean(res, '(3) deprecated 不该红');
    ok(res.reportOnly.some((r) => r.includes('deprecated')), '(3) deprecated 应进 report-only');
  }
  // (4) 同一 TC 跨文件重复
  has(run({ javaSources: [goodJava('module-sal/x/OrderTest.java'), goodJava('module-sal/y/OrderTest2.java', 'OrderTest2')] }), '不得跨文件重复', '(4) 跨文件重复 TC');
  // (5) 注解值不是字符串字面量
  {
    const res = run({ javaSources: [{ file: 'module-sal/x/OrderTest.java', text: javaFile('OrderTest', '@TestCase(TC_CONST)\n@Feature("SAL-ORDER-002")') }] });
    has(res, '必须是字符串字面量', '(5) 常量注解值');
  }
  // (6) 多个 @TestCase
  has(run({ javaSources: [{ file: 'module-sal/x/OrderTest.java', text: javaFile('OrderTest', '@TestCase("TC-SAL-0001")\n@TestCase("TC-SAL-0002")\n@Feature("SAL-ORDER-002")') }] }), '多个 @TestCase', '(6) 多个 @TestCase');
  // (7) @Feature 缺 @TestCase
  has(run({ javaSources: [{ file: 'module-sal/x/OrderTest.java', text: javaFile('OrderTest', '@Feature("SAL-ORDER-002")') }] }), '缺 @TestCase', '(7) @Feature 缺 @TestCase');
  // (8) feat 前缀 ≠ TC 模块
  has(run({ javaSources: [{ file: 'module-sal/x/OrderTest.java', text: javaFile('OrderTest', '@TestCase("TC-SAL-0001")\n@Feature("INV-MOVE-001")') }] }), '≠ TC 模块', '(8) 前缀不一致');
  // (9) _TC_ only = legacy 合法：不红、计入 uncovered/legacy
  {
    const res = run({ javaSources: [{ file: 'module-sal/x/OrderTest_TC_SAL_0002.java', text: javaFile('OrderTest', '') }] });
    clean(res, '(9) _TC_ only 不该红');
    ok(res.counts.java.uncovered === 1 && res.files[0].reason === 'legacy (_TC_ only)', '(9) _TC_ only 应记 legacy');
  }
  // (10) 非测试 helper（无测试方法）→ non-test，不算 uncovered
  {
    const res = run({ javaSources: [{ file: 'module-sal/x/Helper.java', text: javaFile('Helper', '', '    public int add(int a, int b) { return a + b; }\n') }] });
    clean(res, '(10) helper 不该红');
    ok(res.counts.java.nonTest === 1 && res.counts.java.uncovered === 0, '(10) helper 应计 non-test');
  }
  // (11) 继承的测试方法：子类无自有 @Test 但 extends 测试基类 → 仍是测试类
  {
    const base = { file: 'module-sal/x/BaseCase.java', text: javaFile('BaseCase', '') };
    const child = { file: 'module-sal/x/ChildTest.java', text: javaFile('ChildTest', '', '', 'app.erp.sal.service').replace('public class ChildTest {', 'public class ChildTest extends BaseCase {') };
    const res = run({ javaSources: [base, child] });
    ok(res.counts.java.nonTest === 0 && res.counts.java.uncovered === 2, `(11) 继承测试方法应计测试类: ${JSON.stringify(res.counts.java)}`);
  }
  // (12) 豁免命中 uncovered → exempt
  {
    const res = run({ javaSources: [{ file: 'module-sal/x/OrderTest.java', text: javaFile('OrderTest', '') }], exemptionsText: exDoc([{ pattern: 'module-sal/**' }]) });
    clean(res, '(12) 豁免合法不该红');
    ok(res.counts.java.exempt === 1 && res.counts.java.uncovered === 0 && res.exemptions.matched === 1, '(12) 豁免应命中');
  }
  // (13) 豁免命中已注解文件 → 冲突
  has(run({ javaSources: [goodJava('module-sal/x/OrderTest.java')], exemptionsText: exDoc([{ pattern: 'module-sal/**' }]) }), '豁免与注解冲突', '(13) 豁免/注解冲突');
  // (14) 过期豁免 → 不再豁免，进 report-only，strict 仍视作缺口
  {
    const res = run({ javaSources: [{ file: 'module-sal/x/OrderTest.java', text: javaFile('OrderTest', '') }], exemptionsText: exDoc([{ pattern: 'module-sal/**', expires: '2026-01-01' }]) }, { strict: true });
    clean(res, '(14) 过期豁免不该结构红');
    ok(res.counts.java.uncovered === 1 && res.exemptions.expired === 1 && res.strictGap === 1, '(14) 过期豁免应计 uncovered/expired');
    ok(res.reportOnly.some((r) => r.includes('豁免已过期')), '(14) 过期应 report-only');
  }
  // (15) closing-condition 为「历史遗留」式 → 结构违规
  has(run({ exemptionsText: exDoc([{ pattern: 'module-sal/**', cc: '历史遗留' }]) }), 'C9', '(15) 历史遗留 closing-condition');
  // (16) 多个豁免命中同一文件 → 结构违规
  has(run({ javaSources: [{ file: 'module-sal/x/OrderTest.java', text: javaFile('OrderTest', '') }], exemptionsText: exDoc([{ pattern: 'module-sal/**' }, { pattern: 'module-sal/x/**' }]) }), '多个豁免条目命中', '(16) 重叠豁免');
  // (17) flux 重复 issue: 键
  has(run({ fluxSources: [{ file: 'tests/e2e/flux/a.flux-spec.ts', text: '// feat: [SAL-RETURN-005]\n// tc: TC-SAL-0002\n// issue: [ISSUE-SAL-0001]\n// issue: [ISSUE-SAL-0002]\nimport x;\n' }] }), '重复的 issue', '(17) 重复 issue 键');
  // (18) flux issue 语法坏
  has(run({ fluxSources: [fluxFile('tests/e2e/flux/a.flux-spec.ts', 'TC-SAL-0002', 'SAL-RETURN-005', 'ISSUE-1')] }), 'issue id 语法坏', '(18) issue 语法');
  // (19) flux 引用未登记 TC
  has(run({ fluxSources: [fluxFile('tests/e2e/flux/a.flux-spec.ts', 'TC-SAL-0099', 'SAL-RETURN-005')] }), '未登记 TC', '(19) flux 未登记 TC');
  // (20) flux feat 集合 ≠ 登记表
  has(run({ fluxSources: [fluxFile('tests/e2e/flux/a.flux-spec.ts', 'TC-SAL-0002', 'SAL-ORDER-002')] }), '≠ 登记表', '(20) flux 特性集合漂移');
  // (21) --paths 缩小证明面
  {
    const res = run({ javaSources: [goodJava('module-sal/x/OrderTest.java'), goodJava('module-fin/y/VoucherTest.java', 'VoucherTest', 'TC-FIN-0001')] }, { paths: ['module-sal/**'] });
    ok(res.counts.java.total === 1 && res.counts.java.annotated === 1, `(21) --paths 应只扫 1 文件: ${JSON.stringify(res.counts.java)}`);
    ok(res.paths.length === 1, '(21) paths 应回显');
  }
  // (22) 豁免登记表空列表合法
  {
    const res = run();
    clean(res, '(22) 空豁免表');
    ok(res.exemptions.entries === 0, '(22) 空豁免表计数');
  }
  // (23) 豁免命中非测试文件 → report-only，不红
  {
    const res = run({ javaSources: [{ file: 'module-sal/x/Helper.java', text: javaFile('Helper', '', '') }], exemptionsText: exDoc([{ pattern: 'module-sal/**' }]) });
    clean(res, '(23) 非测试文件豁免不该红');
    ok(res.reportOnly.some((r) => r.includes('非测试文件')), '(23) 非测试文件豁免应 report-only');
  }

  if (fails.length) {
    for (const f of fails) console.error(`[check-test-metadata] self-test FAIL: ${f}`);
    console.error(`[check-test-metadata] self-test FAIL (${fails.length})`);
    return 1;
  }
  console.log('[check-test-metadata] self-test OK（绿色 fixture + 23 类故障注入：注解形状/集合/登记/前缀/重复/豁免/过期/冲突/issue/paths）');
  return 0;
}

// ---------------- main ----------------

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.error) { console.error(`[check-test-metadata] ${opts.error}`); return 2; }
  if (opts.selfTest) return runSelfTest();
  try {
    const inputs = await loadInputs();
    const result = classifyMetadata(inputs, { paths: opts.paths, strict: opts.strict });
    if (opts.json) console.log(JSON.stringify(toJson(result), null, 2));
    else printHuman(result);
    if (result.violations.length) return 1;
    if (opts.strict && result.strictGap > 0) return 1;
    return 0;
  } catch (e) {
    if (e instanceof InputError) { console.error(`[check-test-metadata] 输入错误: ${e.message}`); return 2; }
    console.error(`[check-test-metadata] 操作性失败: ${e.message}`);
    return 2;
  }
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(`[check-test-metadata] operational failure: ${e.message}`); process.exitCode = 2; });
