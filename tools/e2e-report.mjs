#!/usr/bin/env node
// e2e-report.mjs — RUN 确定性报告与登记表（WI12）。
//
// Spec: docs/architecture/e2e-evidence.md §9（report/registry 契约唯一表述）
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-22-0850-1-wi12-run-manifest-report.md
//       （Decision 1 RUN 目录 SSOT = docs/testing/e2e-runs/ · Decision 2 registry.yaml append-only ·
//        Decision 3 report 是投影（输入只有 RUN 目录与登记表）· Decision 4 fixture 验收 · Decision 5 退出码）
//
// Usage:
//   node tools/e2e-report.mjs --run <runDir>                    # 生成 report.json + report.md（确定性）
//   node tools/e2e-report.mjs --check [runsRoot] [--registry <path>]
//   node tools/e2e-report.mjs --register <runDir> [--registry <path>]
//   node tools/e2e-report.mjs --retire <runId> --reason <text> [--registry <path>]
//   node tools/e2e-report.mjs --self-test                       # fixture 故障注入自检（≥10 类）
//
// 确定性：report 不含生成时间戳；唯一时间戳是 manifest.startedAt（透传，不参与内容生成）。
// 同输入两次生成逐字节一致；--check 内存再生成与存量精确 diff。
//
// Exit codes（Decision 5）：结构违规 exit 1；无 RUN / 成功 exit 0；用法错 / IO 错 exit 2。
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs（经 tools/lib/registry.mjs）。

import { existsSync, readdirSync, statSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';
import { parseRegistry, validateRegistry } from './lib/registry.mjs';
import { parseFluxHeader } from './gen-test-index.mjs';
import { dump as yamlDump } from './vendor/js-yaml.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

export const RUNS_ROOT = 'docs/testing/e2e-runs';
export const REGISTRY_PATH = 'docs/testing/e2e-runs/registry.yaml';
export const REPORT_SCHEMA = 'e2e-report/v1';
export const RUN_STATUSES = ['recorded', 'archived', 'retired'];
const TEST_CASES = 'docs/testing/test-cases.yaml';
const CASES_DIR = 'docs/testing/cases';
const ISSUES_DIR = 'docs/registries/issues';
const STATUS_RE = /^(pass|ok)/i;
const FAIL_RE = /^(fail|timeout|timedout)/i;
const SKIP_RE = /^(skip|pending)/i;
const UC_RE = /UC-[A-Z][A-Z0-9]*-\d{2,3}/g;

// ---------------- 输入装载 ----------------

function readOpt(file) {
  try { return readFileSync(file, 'utf8'); } catch { return null; }
}

function tryParseJson(text) {
  try { return { doc: JSON.parse(text) }; } catch (e) { return { error: e.message }; }
}

export function loadTcRegistry(text) {
  const reg = parseRegistry(text, { kind: 'test-case-registry', file: TEST_CASES });
  const byId = new Map();
  for (const tc of Array.isArray(reg.doc.testCases) ? reg.doc.testCases : []) {
    if (tc && typeof tc.id === 'string') byId.set(tc.id, tc);
  }
  return byId;
}

// UC 关联（Decision 3：cases 文档逐行提取，确定性排序；无引用输出空列表）
export function buildUcLinks(runTcs, caseDocs) {
  const out = new Map();
  for (const tc of runTcs) {
    const ucs = new Set();
    for (const { text } of caseDocs) {
      for (const line of text.split('\n')) {
        if (!line.includes(tc)) continue;
        for (const m of line.matchAll(UC_RE)) ucs.add(m[0]);
      }
    }
    out.set(tc, [...ucs].sort());
  }
  return out;
}

// ---------------- issueLinkage（WI15）：TC.issue 权威反向投影 → 每-ISSUE 定向 TC 与最近证据 ----------------

// 输入只有 TC 登记表与 ISSUE 登记表（不扫 spec，C2）；输出确定性（按 id 排序、无时钟）。
// verdict 语义：定向 TC 在本 RUN 的最坏结果（failed > unknown > skipped > passed）；无本 RUN 结果则 null。
export function buildIssueLinkage(tcById, issueDocs, runId, tcResults) {
  const violations = [];
  const byId = new Map();
  for (const { name, text } of issueDocs || []) {
    let reg = null;
    try { reg = parseRegistry(text, { kind: 'issue-registry', file: name }); }
    catch (e) { violations.push(`ISSUE 登记表不可解析: ${name}: ${e.message}`); continue; }
    for (const i of Array.isArray(reg.doc.issues) ? reg.doc.issues : []) {
      if (i && typeof i.id === 'string') byId.set(i.id, i);
    }
  }
  const projection = new Map();
  for (const [tcId, tc] of tcById) {
    if (Array.isArray(tc.issue)) for (const iid of tc.issue) {
      const s = String(iid);
      if (!projection.has(s)) projection.set(s, []);
      projection.get(s).push(tcId);
    }
  }
  for (const l of projection.values()) l.sort();
  const ids = [...new Set([...byId.keys(), ...projection.keys()])].sort();
  const rank = { failed: 0, unknown: 1, skipped: 2, passed: 3 };
  const statusByTc = new Map(tcResults.map((t) => [t.tc, t.status]));
  const issues = [];
  for (const id of ids) {
    const entry = byId.get(id) ?? null;
    const targetedTcs = projection.get(id) ?? [];
    const statuses = targetedTcs.map((t) => statusByTc.get(t)).filter((s) => s !== undefined);
    const verdict = statuses.length ? statuses.slice().sort((a, b) => rank[a] - rank[b])[0] : null;
    const regression = entry && typeof entry.regression === 'string' && entry.regression ? entry.regression : null;
    issues.push({
      id,
      status: entry ? entry.status ?? null : null,
      targetedTcs,
      lastEvidence: verdict ? { runId, verdict } : null,
      regressionTc: regression && regression !== 'exempt' ? regression : null,
      regressionExempt: regression === 'exempt' ? true : null,
    });
  }
  const openWithoutTargetedTc = issues.filter((i) => (i.status === 'open' || i.status === 'in-progress') && i.targetedTcs.length === 0).length;
  return { issues, openWithoutTargetedTc, violations };
}

// --issue-linkage 汇总面（run 无关）：ISSUE.links 中的 TC id ⊆ TC.issue 反向投影（与 check-issues 同一不变量的报告侧对账）
export function aggregateLinkageViolations(tcById, issueDocs) {
  const violations = [];
  const linkage = buildIssueLinkage(tcById, issueDocs, null, []);
  violations.push(...linkage.violations);
  for (const { name, text } of issueDocs || []) {
    let reg = null;
    try { reg = parseRegistry(text, { kind: 'issue-registry', file: name }); }
    catch { continue; } // 解析违规已在 buildIssueLinkage 报过
    for (const i of Array.isArray(reg.doc.issues) ? reg.doc.issues : []) {
      if (!i || typeof i.id !== 'string' || !Array.isArray(i.links)) continue;
      const targeted = new Set((linkage.issues.find((x) => x.id === i.id) || { targetedTcs: [] }).targetedTcs);
      for (const l of i.links) {
        if (typeof l === 'string' && l.startsWith('TC-') && !targeted.has(l)) violations.push(`${name}: ${i.id}: links 与 TC.issue 反向投影不一致: ${l}`);
      }
    }
  }
  return violations;
}

// ---------------- results.json 容忍式提取（不复制 flux-test 语义；只归一 status） ----------------

export function extractSpecResults(resultsDoc) {
  const list = Array.isArray(resultsDoc && (resultsDoc.results ?? resultsDoc.specs ?? resultsDoc.tests))
    ? (resultsDoc.results ?? resultsDoc.specs ?? resultsDoc.tests)
    : [];
  const out = [];
  for (const e of list) {
    if (!e || typeof e !== 'object') { out.push({ spec: null, status: 'unknown' }); continue; }
    const spec = [e.spec, e.specName, e.file].find((v) => typeof v === 'string' && v.trim()) ?? null;
    let status = 'unknown';
    const sv = [e.status, e.outcome, e.result].find((v) => typeof v === 'string');
    if (typeof sv === 'string') {
      if (FAIL_RE.test(sv)) status = 'failed';
      else if (SKIP_RE.test(sv)) status = 'skipped';
      else if (STATUS_RE.test(sv)) status = 'passed';
    } else if (e.ok === false || e.passed === false) status = 'failed';
    else if (e.ok === true || e.passed === true) status = 'passed';
    out.push({ spec, status });
  }
  return out;
}

// ---------------- 投影（Decision 3）：输入 → report 数据 ----------------

// io = { readOpt(file), fileExists(file) }，路径相对 repo 根（fixture 可注入）。
export function collectReportData({ runDirName, runDirRel, manifestText, resultsText, unregisteredText, archiveText, tcRegistryText, caseDocs, issueDocs }, io) {
  const violations = [];
  if (manifestText === null || manifestText === undefined) violations.push(`manifest.json 缺失: ${runDirName}`);
  if (resultsText === null || resultsText === undefined) violations.push(`results.json 缺失: ${runDirName}`);
  if (violations.length) return { violations, data: null };

  const manifest = tryParseJson(manifestText);
  if (manifest.error) { violations.push(`manifest.json 坏 JSON: ${runDirName}: ${manifest.error}`); return { violations, data: null }; }
  const results = tryParseJson(resultsText);
  if (results.error) { violations.push(`results.json 坏 JSON: ${runDirName}: ${results.error}`); return { violations, data: null }; }
  if (!manifest.doc || typeof manifest.doc !== 'object') { violations.push(`manifest.json 顶层不是对象: ${runDirName}`); return { violations, data: null }; }
  const man = manifest.doc;
  if (man.runId !== runDirName) violations.push(`manifest.runId 与目录名不一致: ${man.runId} != ${runDirName}`);

  // specMap × TC 登记表（特性矩阵与登记表对账）
  const tcById = tcRegistryText !== null ? loadTcRegistry(tcRegistryText) : null;
  const specMap = Array.isArray(man.specMap) ? man.specMap : [];
  const tcResults = [];
  const specStatus = new Map();
  for (const r of extractSpecResults(results.doc)) {
    if (r.spec !== null) specStatus.set(r.spec, r.status);
  }
  const featAgg = new Map();
  for (const m of specMap) {
    if (!m || typeof m.spec !== 'string' || typeof m.tc !== 'string' || !Array.isArray(m.feat)) continue;
    const status = specStatus.get(m.spec) ?? statusBySuffix(specStatus, m.spec) ?? 'unknown';
    tcResults.push({ tc: m.tc, spec: m.spec, status });
    const entry = tcById ? tcById.get(m.tc) : undefined;
    if (tcById && !entry) violations.push(`tc 未登记: ${m.tc}（${m.spec}）（${runDirName}）`);
    const regFeat = entry && Array.isArray(entry.features) ? entry.features.slice().sort() : null;
    const specFeat = m.feat.slice().sort();
    if (regFeat && regFeat.join(',') !== specFeat.join(',')) violations.push(`feat 漂移: ${m.tc}（spec: [${specFeat.join(',')}] / 登记表: [${regFeat.join(',')}]）（${runDirName}）`);
    const effFeat = regFeat ?? specFeat;
    for (const f of effFeat) {
      const agg = featAgg.get(f) || { feature: f, total: 0, passed: 0, failed: 0, skipped: 0, unknown: 0 };
      agg.total++; agg[status] = (agg[status] || 0) + 1;
      featAgg.set(f, agg);
    }
  }
  tcResults.sort((a, b) => (a.tc < b.tc ? -1 : a.tc > b.tc ? 1 : 0));
  const featureMatrix = [...featAgg.values()].sort((a, b) => (a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0));

  const summary = { total: tcResults.length, passed: 0, failed: 0, skipped: 0, unknown: 0 };
  for (const t of tcResults) summary[t.status === 'passed' ? 'passed' : t.status === 'failed' ? 'failed' : t.status === 'skipped' ? 'skipped' : 'unknown']++;

  // issue 关联（TC 登记表 issue 字段聚合；当前全空如实输出空区）
  const issues = [];
  for (const t of tcResults) {
    const entry = tcById ? tcById.get(t.tc) : null;
    const arr = entry && Array.isArray(entry.issue) ? entry.issue : [];
    for (const i of arr) issues.push({ tc: t.tc, issue: String(i) });
  }
  issues.sort((a, b) => (a.issue < b.issue ? -1 : a.issue > b.issue ? 1 : 0));

  const unregistered = Array.isArray(unregisteredText) ? unregisteredText : (() => {
    if (unregisteredText === null || unregisteredText === undefined) return [];
    const p = tryParseJson(unregisteredText);
    if (p.error || !Array.isArray(p.doc)) { violations.push(`unregistered.json 不是 JSON 数组: ${runDirName}`); return []; }
    return p.doc;
  })();

  const archive = null;
  let archiveInfo = { present: false, specs: 0 };
  if (archiveText !== null && archiveText !== undefined) {
    const p = tryParseJson(archiveText);
    if (p.error || !p.doc || typeof p.doc !== 'object') violations.push(`videos/archive.json 坏 JSON: ${runDirName}`);
    else archiveInfo = { present: true, specs: Array.isArray(p.doc.specs) ? p.doc.specs.length : 0 };
  }

  const runTcs = tcResults.map((t) => t.tc);
  const ucLinks = buildUcLinks(runTcs, caseDocs);
  const linkage = buildIssueLinkage(tcById || new Map(), issueDocs, man.runId ?? runDirName, tcResults);
  violations.push(...linkage.violations);

  const data = {
    schema: REPORT_SCHEMA,
    runId: man.runId ?? runDirName,
    commit: man.commit ?? null,
    dirty: !!man.dirty,
    baseUrl: man.baseUrl ?? null,
    startedAt: man.startedAt ?? null,
    shard: man.shard ?? null,
    retry: man.retry ?? null,
    toolVersions: man.toolVersions ?? {},
    specCount: specMap.length,
    tcResults,
    summary,
    featureMatrix,
    issues,
    issueLinkage: { issues: linkage.issues, openWithoutTargetedTc: linkage.openWithoutTargetedTc },
    unregistered,
    ucLinks: runTcs.map((tc) => ({ tc, ucs: ucLinks.get(tc) || [] })),
    artifacts: {
      reportPath: `${runDirRel}/report.json`,
      results: `${runDirRel}/results.json`,
      junit: `${runDirRel}/junit.xml`,
      artifactHashes: man.artifactHashes ?? null,
      videos: { dir: `${runDirRel}/videos/`, archive: archiveInfo.present ? `${runDirRel}/videos/archive.json` : null, specs: archiveInfo.specs },
    },
  };
  return { violations, data };
}

function statusBySuffix(specStatus, spec) {
  const base = path.basename(String(spec));
  for (const [k, v] of specStatus) if (path.basename(k) === base) return v;
  return null;
}

// ---------------- 渲染（纯函数，无时钟；同输入逐字节一致） ----------------

export function renderReportJson(data) {
  return JSON.stringify(data, null, 2) + '\n';
}

export function renderReportMd(data) {
  const L = [];
  const pad = (s, w) => String(s).padEnd(w);
  L.push(`# E2E Run Report ${data.runId}`);
  L.push('');
  L.push('- schema: ' + data.schema);
  L.push('- commit: ' + (data.commit ?? 'null'));
  L.push('- dirty: ' + data.dirty);
  L.push('- baseUrl: ' + (data.baseUrl ?? 'null'));
  L.push('- startedAt: ' + (data.startedAt ?? 'null'));
  L.push('- shard: ' + JSON.stringify(data.shard));
  L.push('- retry: ' + JSON.stringify(data.retry));
  L.push('');
  L.push('## TC 结果');
  L.push('');
  L.push(pad('tc', 16) + pad('status', 10) + 'spec');
  for (const t of data.tcResults) L.push(pad(t.tc, 16) + pad(t.status, 10) + t.spec);
  L.push('');
  L.push(`Summary: total=${data.summary.total} passed=${data.summary.passed} failed=${data.summary.failed} skipped=${data.summary.skipped} unknown=${data.summary.unknown}`);
  L.push('');
  L.push('## 特性矩阵');
  L.push('');
  L.push(pad('feature', 28) + pad('total', 6) + pad('passed', 7) + pad('failed', 7) + pad('skipped', 8) + 'unknown');
  for (const f of data.featureMatrix) {
    L.push(pad(f.feature, 28) + pad(f.total, 6) + pad(f.passed || 0, 7) + pad(f.failed || 0, 7) + pad(f.skipped || 0, 8) + (f.unknown || 0));
  }
  if (!data.featureMatrix.length) L.push('（无）');
  L.push('');
  L.push('## issue 关联');
  L.push('');
  if (!data.issues.length) L.push('（登记表 issue 字段全空，无关联）');
  for (const i of data.issues) L.push(`- ${i.issue} ← ${i.tc}`);
  L.push('');
  L.push('## ISSUE 定向关联（issueLinkage，WI15）');
  L.push('');
  L.push(`- open/in-progress 无定向 TC（report-only）: ${data.issueLinkage.openWithoutTargetedTc}`);
  for (const i of data.issueLinkage.issues) {
    const ev = i.lastEvidence ? `${i.lastEvidence.runId}/${i.lastEvidence.verdict}` : '（本 RUN 无定向证据）';
    const reg = i.regressionTc ? ` regression=${i.regressionTc}` : i.regressionExempt ? ' regression=exempt' : '';
    L.push(`- ${i.id}: status=${i.status ?? 'unregistered'} targetedTcs=[${i.targetedTcs.join(', ')}] lastEvidence=${ev}${reg}`);
  }
  if (!data.issueLinkage.issues.length) L.push('（无 ISSUE 关联）');
  L.push('');
  L.push('## UC 关联（cases 文档逐行提取）');
  L.push('');
  for (const u of data.ucLinks) L.push(`- ${u.tc}: ${u.ucs.length ? u.ucs.join(', ') : '（无引用）'}`);
  L.push('');
  L.push('## 未登记清单');
  L.push('');
  if (!data.unregistered.length) L.push('（无无头 spec）');
  for (const u of data.unregistered) L.push(`- ${u.spec}（${u.reason}）`);
  L.push('');
  L.push('## 录屏 / 归档指针');
  L.push('');
  L.push('- results: ' + data.artifacts.results);
  L.push('- junit: ' + data.artifacts.junit);
  L.push('- videos dir: ' + data.artifacts.videos.dir);
  L.push('- videos archive: ' + (data.artifacts.videos.archive ?? 'null') + `（specs=${data.artifacts.videos.specs}）`);
  L.push('- artifactHashes: ' + (data.artifacts.artifactHashes ? '见 report.json（manifest 透传）' : 'null'));
  L.push('');
  return L.join('\n');
}

export function generateReportFiles(runDirAbs, runDirRel, collected) {
  const json = renderReportJson(collected.data);
  const md = renderReportMd(collected.data);
  writeFileSync(path.join(runDirAbs, 'report.json'), json);
  writeFileSync(path.join(runDirAbs, 'report.md'), md);
  return { json, md };
}

// ---------------- 单 RUN 校验（report 一致性 + 确定性） ----------------

export function checkRunReport(input) {
  const violations = [];
  const collected = collectReportData(input, input.io || { readOpt: () => null, fileExists: () => false });
  violations.push(...collected.violations);
  if (!collected.data) return { violations, data: null };
  if (input.reportJsonText === null || input.reportJsonText === undefined) { violations.push(`report.json 缺失: ${input.runDirName}`); return { violations, data: collected.data }; }
  if (input.reportMdText === null || input.reportMdText === undefined) violations.push(`report.md 缺失: ${input.runDirName}`);
  const stored = tryParseJson(input.reportJsonText);
  if (stored.error) { violations.push(`report.json 坏 JSON: ${input.runDirName}: ${stored.error}`); return { violations, data: collected.data }; }
  if (stored.doc?.schema !== REPORT_SCHEMA) violations.push(`report.json schema 非法: ${JSON.stringify(stored.doc?.schema)}（期望 ${REPORT_SCHEMA}）`);
  const regenerated = renderReportJson(collected.data);
  if (regenerated !== input.reportJsonText) violations.push(`report.json 漂移（再生成 ≠ 存量，report 不确定性或手工编辑）: ${input.runDirName}`);
  const regeneratedMd = renderReportMd(collected.data);
  if (input.reportMdText !== null && input.reportMdText !== undefined && regeneratedMd !== input.reportMdText) violations.push(`report.md 漂移（再生成 ≠ 存量）: ${input.runDirName}`);
  // 时间戳泄漏：报告正文中 ISO 时间戳只允许出现 manifest.startedAt 一个
  const stamps = (String(input.reportJsonText).match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?/g) || []);
  const allowed = collected.data.startedAt ? [collected.data.startedAt] : [];
  for (const s of stamps) if (!allowed.includes(s)) violations.push(`report 时间戳泄漏（非 manifest.startedAt）: ${s}（${input.runDirName}）`);
  return { violations, data: collected.data };
}

// ---------------- registry.yaml（Decision 2） ----------------

export function loadRunRegistry(text, file = REGISTRY_PATH) {
  const reg = parseRegistry(text, { kind: 'run-registry', file });
  const runs = Array.isArray(reg.doc.runs) ? reg.doc.runs : [];
  const byId = new Map();
  for (const r of runs) if (r && typeof r.id === 'string') byId.set(r.id, r);
  return { reg, runs, byId };
}

export function serializeRunRegistry(doc) {
  const runs = (Array.isArray(doc.runs) ? doc.runs : []).slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return yamlDump({ schema: doc.schema ?? 'run-registry/v1', runs, tombstones: doc.tombstones ?? [], aliases: doc.aliases ?? [] }, { lineWidth: -1 });
}

function readRegistryText(registryPath) {
  if (path.isAbsolute(registryPath)) return readOpt(registryPath);
  return readOpt(path.join(rootDir, registryPath));
}

function resolveTarget(p) {
  return path.isAbsolute(p) ? p : path.join(rootDir, p);
}

// ---------------- --register / --retire（append-only：只增不改删；retire 只翻 status） ----------------

function summaryFromCollected(data) {
  return { total: data.summary.total, passed: data.summary.passed, failed: data.summary.failed, skipped: data.summary.skipped };
}

export function buildRegistryEntry(data, runDirRel) {
  return {
    id: data.runId,
    commit: data.commit,
    startedAt: data.startedAt,
    status: 'recorded',
    reportPath: `${runDirRel}/report.json`,
    summary: summaryFromCollected(data),
  };
}

export function applyRegister(doc, entry) {
  const runs = Array.isArray(doc.runs) ? doc.runs.slice() : [];
  const existing = runs.find((r) => r && r.id === entry.id);
  if (existing) {
    const same = JSON.stringify({ ...existing, status: existing.status }) === JSON.stringify({ ...entry, status: existing.status });
    if (!same) return { error: `registry 已有不同内容的条目（append-only，拒绝覆盖）: ${entry.id}` };
    return { doc, noop: true };
  }
  runs.push(entry);
  return { doc: { ...doc, runs } };
}

export function applyRetire(doc, runId, reason) {
  const runs = Array.isArray(doc.runs) ? doc.runs.slice() : [];
  const idx = runs.findIndex((r) => r && r.id === runId);
  if (idx < 0) return { error: `registry 无此 RUN 条目: ${runId}` };
  const cur = runs[idx];
  if (cur.status === 'retired') return { doc: { ...doc, runs }, noop: true };
  runs[idx] = { ...cur, status: 'retired' };
  return { doc: { ...doc, runs } };
}

// ---------------- --check：runsRoot 全量一致性 ----------------

export function collectCaseDocs(io) {
  const docs = [];
  const abs = path.join(rootDir, CASES_DIR);
  if (!io || !io.fileExists(abs) || !statSync(abs).isDirectory()) return docs;
  for (const name of readdirSync(abs).sort()) {
    if (name.endsWith('.test-cases.md')) docs.push({ name, text: readFileSync(path.join(abs, name), 'utf8') });
  }
  return docs;
}

export function collectIssueDocs(io) {
  const docs = [];
  const abs = path.join(rootDir, ISSUES_DIR);
  if (!io || !io.fileExists(abs) || !statSync(abs).isDirectory()) return docs;
  for (const name of readdirSync(abs).sort()) {
    if (name.endsWith('.issues.yaml')) docs.push({ name: `${ISSUES_DIR}/${name}`, text: readFileSync(path.join(abs, name), 'utf8') });
  }
  return docs;
}

export function checkRunsRoot(runsRootAbs, { registryPath = REGISTRY_PATH, registryText = undefined, tcRegistryText = readOpt(path.join(rootDir, TEST_CASES)), caseDocs = collectCaseDocs({ readOpt, fileExists: existsSync }), issueDocs = collectIssueDocs({ readOpt, fileExists: existsSync }) } = {}) {
  const violations = [];
  let runs = 0;
  const io = { readOpt, fileExists: existsSync };
  const dirNames = existsSync(runsRootAbs) && statSync(runsRootAbs).isDirectory()
    ? readdirSync(runsRootAbs).filter((n) => statSync(path.join(runsRootAbs, n)).isDirectory()).sort()
    : [];
  runs = dirNames.length;

  const dataById = new Map();
  for (const name of dirNames) {
    const dir = path.join(runsRootAbs, name);
    const runDirRel = path.relative(rootDir, dir);
    const res = checkRunReport({
      runDirName: name,
      runDirRel,
      manifestText: readOpt(path.join(dir, 'manifest.json')),
      resultsText: readOpt(path.join(dir, 'results.json')),
      unregisteredText: readOpt(path.join(dir, 'unregistered.json')),
      archiveText: readOpt(path.join(dir, 'videos', 'archive.json')),
      tcRegistryText,
      caseDocs,
      issueDocs,
      reportJsonText: readOpt(path.join(dir, 'report.json')),
      reportMdText: readOpt(path.join(dir, 'report.md')),
      io,
    });
    violations.push(...res.violations);
    if (res.data) dataById.set(name, res.data);
  }

  // registry ↔ 目录一致性（Decision 2）
  const regText = registryText !== undefined ? registryText : readRegistryText(registryPath);
  if (regText === null) {
    if (runs > 0) violations.push(`registry.yaml 缺失但有 ${runs} 个 RUN 目录: ${registryPath}`);
  } else {
    const loaded = loadRunRegistry(regText, registryPath);
    const reg = loaded.reg;
    const vr = validateRegistry(reg, { kind: 'run-registry', file: registryPath, strict: true });
    violations.push(...vr.violations);
    for (const [id, entry] of loaded.byId) {
      if (!RUN_STATUSES.includes(entry.status)) violations.push(`registry 条目 status 非法（${RUN_STATUSES.join('/')}）: ${id}: ${JSON.stringify(entry.status)}`);
      if (entry.status === 'retired') continue;
      const dirAbs = path.join(runsRootAbs, id);
      if (!existsSync(dirAbs)) violations.push(`registry 条目无对应 RUN 目录（未 --retire 即删目录）: ${id}`);
      const data = dataById.get(id);
      if (data) {
        if (entry.commit !== data.commit) violations.push(`registry commit 与 manifest 不一致: ${id}（registry ${entry.commit} / manifest ${data.commit}）`);
        if (entry.startedAt !== data.startedAt) violations.push(`registry startedAt 与 manifest 不一致: ${id}`);
        const expect = JSON.stringify(summaryFromCollected(data));
        const actual = JSON.stringify({ total: entry.summary?.total, passed: entry.summary?.passed, failed: entry.summary?.failed, skipped: entry.summary?.skipped });
        if (expect !== actual) violations.push(`registry summary 与 report 不一致: ${id}（registry ${actual} / report ${expect}）`);
        if (typeof entry.reportPath === 'string' && entry.reportPath !== data.artifacts.reportPath) violations.push(`registry reportPath 与 RUN 目录不一致: ${id}: ${entry.reportPath}`);
      }
    }
    for (const name of dirNames) {
      if (!loaded.byId.has(name)) violations.push(`RUN 目录未登记（append-only 登记面缺条目）: ${name}`);
    }
  }

  return { runs, violations, dataById };
}

// ---------------- --self-test（fixture 注入 ≥10 类，内嵌不落盘） ----------------

const FIX_RUN = 'RUN-20261222T090000Z-sal-return';
const FIX_MANIFEST = {
  runId: FIX_RUN,
  startedAt: '2026-12-22T09:00:00Z',
  commit: 'abc123',
  dirty: false,
  baseUrl: 'http://127.0.0.1:8011',
  toolVersions: { node: 'v22' },
  shard: null,
  retry: null,
  specMap: [
    { spec: 'tests/e2e/flux/sal-return.action.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-RETURN-005'] },
    { spec: 'tests/e2e/flux/sal-return-query.page.flux-spec.ts', tc: 'TC-SAL-0002', feat: ['SAL-RETURN-006'] },
  ],
  unregistered: [],
  artifacts: [{ name: 'results.json', path: `docs/testing/e2e-runs/${FIX_RUN}/results.json` }],
};
const FIX_RESULTS = JSON.stringify({
  results: [
    { spec: 'tests/e2e/flux/sal-return.action.flux-spec.ts', status: 'passed' },
    { spec: 'tests/e2e/flux/sal-return-query.page.flux-spec.ts', status: 'failed' },
  ],
});
const FIX_TC_REGISTRY = 'schema: test-case-registry/v1\ntestCases:\n  - id: TC-SAL-0001\n    features:\n      - SAL-RETURN-005\n    type: e2e\n    automation: automated\n    owner: sal\n    issue: []\n    status: active\n  - id: TC-SAL-0002\n    features:\n      - SAL-RETURN-006\n    type: e2e\n    automation: automated\n    owner: sal\n    issue: [ISSUE-SAL-0001]\n    status: active\ntombstones: []\naliases: []\n';
const FIX_ISSUE_DOC = 'schema: issue-registry/v1\nissues:\n  - id: ISSUE-SAL-0001\n    kind: defect\n    status: open\n    severity: major\n    owner: sal\n    affectedFeatures:\n      - SAL-RETURN-006\n    foundBy: e2e-run:RUN — spec sal-return-query\n    links:\n      - TC-SAL-0002\ntombstones: []\naliases: []\n';
const FIX_ENTRY = { id: FIX_RUN, commit: 'abc123', startedAt: '2026-12-22T09:00:00Z', status: 'recorded', reportPath: `docs/testing/e2e-runs/${FIX_RUN}/report.json`, summary: { total: 2, passed: 1, failed: 1, skipped: 0 } };
const FIX_REGISTRY = 'schema: run-registry/v1\nruns:\n  - id: ' + FIX_RUN + '\n    commit: abc123\n    startedAt: \'2026-12-22T09:00:00Z\'\n    status: recorded\n    reportPath: docs/testing/e2e-runs/' + FIX_RUN + '/report.json\n    summary:\n      total: 2\n      passed: 1\n      failed: 1\n      skipped: 0\ntombstones: []\naliases: []\n';

function fixtureInput(overrides = {}) {
  return {
    runDirName: FIX_RUN,
    runDirRel: `docs/testing/e2e-runs/${FIX_RUN}`,
    manifestText: JSON.stringify(FIX_MANIFEST, null, 2) + '\n',
    resultsText: FIX_RESULTS,
    unregisteredText: '[]\n',
    archiveText: null,
    tcRegistryText: FIX_TC_REGISTRY,
    caseDocs: [{ name: 'sales.test-cases.md', text: '## 退货\n见 TC-SAL-0001（UC-SAL-05）。\n' }],
    issueDocs: [{ name: 'docs/registries/issues/sal.issues.yaml', text: FIX_ISSUE_DOC }],
    reportJsonText: undefined,
    reportMdText: undefined,
    ...overrides,
  };
}

export function selfTest() {
  const fails = [];
  const assert = (cond, msg) => { if (!cond) fails.push(msg); };
  const has = (arr, needle, label) => assert(Array.isArray(arr) && arr.some((v) => String(v).includes(needle)), `${label}: 未抓出（得到 ${JSON.stringify(arr)}）`);

  // 绿色 fixture：投影 + 两次渲染逐字节一致（确定性）+ 零误报
  let green = collectReportData(fixtureInput());
  assert(green.violations.length === 0, `绿色 fixture 应零违规: ${JSON.stringify(green.violations)}`);
  const json1 = renderReportJson(green.data);
  const md1 = renderReportMd(green.data);
  const green2 = collectReportData(fixtureInput());
  assert(renderReportJson(green2.data) === json1 && renderReportMd(green2.data) === md1, '(D) 两次生成应逐字节一致');
  assert((json1.match(/\d{4}-\d{2}-\d{2}T/g) || []).every((s) => json1.includes('2026-12-22T09:00:00Z')), '(T0) report.json 唯一时间戳应为 manifest.startedAt');
  // 确定性不含生成时钟：直接以不同"now"语义不可注入，纯函数无时钟即证（上面两次生成已覆盖）

  const chkGreen = checkRunReport(fixtureInput({ reportJsonText: json1, reportMdText: md1 }));
  assert(chkGreen.violations.length === 0, `绿色 --check 应零违规: ${JSON.stringify(chkGreen.violations)}`);

  // registry 一致性（绿色）
  // registry 解析 + 条目无目录即红（未 retire 删目录在空 runsRoot 下的等价形态）
  const regGhost = checkRunsRoot('/nonexistent-runs-root', { registryText: FIX_REGISTRY, registryPath: 'x' });
  has(regGhost.violations, 'registry 条目无对应 RUN 目录', '(11b) 条目无目录（未 retire）');
  // 故障注入
  let v = collectReportData(fixtureInput({ resultsText: null })).violations;
  has(v, 'results.json 缺失', '(1) results.json 缺失');

  v = collectReportData(fixtureInput({ resultsText: '{oops' })).violations;
  has(v, 'results.json 坏 JSON', '(2) results.json 坏 JSON');

  v = collectReportData(fixtureInput({ manifestText: null })).violations;
  has(v, 'manifest.json 缺失', '(3) manifest.json 缺失');

  v = collectReportData(fixtureInput({ manifestText: 'nope' })).violations;
  has(v, 'manifest.json 坏 JSON', '(4) manifest.json 坏 JSON');

  v = collectReportData(fixtureInput({ runDirName: 'RUN-20261222T090001Z-other' })).violations;
  has(v, 'manifest.runId 与目录名不一致', '(5) runId 与目录不一致');

  {
    // (6) 时间戳泄漏：存量 report 被注入额外时间戳 → byte diff + 泄漏双抓
    const leaked = json1.replace('"schema"', '"generatedAt": "2030-01-01T00:00:00Z",\n  "schema"');
    const r = checkRunReport(fixtureInput({ reportJsonText: leaked, reportMdText: md1 }));
    has(r.violations, '漂移', '(6a) 注入时间戳致漂移');
    has(r.violations, '时间戳泄漏', '(6b) 时间戳泄漏');
  }

  {
    // (7) report 漂移（手工编辑一处 status）
    const tampered = json1.replace('"passed"', '"skipped"');
    const r = checkRunReport(fixtureInput({ reportJsonText: tampered, reportMdText: md1 }));
    has(r.violations, 'report.json 漂移', '(7) report 漂移');
  }

  v = checkRunReport(fixtureInput({ reportJsonText: null, reportMdText: md1 })).violations;
  has(v, 'report.json 缺失', '(8) report.json 缺失');

  v = collectReportData(fixtureInput({ tcRegistryText: FIX_TC_REGISTRY.replace('SAL-RETURN-005', 'SAL-RETURN-001') })).violations;
  has(v, 'feat 漂移', '(9) 特性矩阵与登记表不符（feat 漂移）');

  {
    const unregTc = FIX_TC_REGISTRY.replace('TC-SAL-0001', 'TC-SAL-0002');
    v = collectReportData(fixtureInput({ tcRegistryText: unregTc })).violations;
    has(v, 'tc 未登记', '(10) specMap tc 未登记');
  }

  {
    // (11') 目录存在但未登记（真实临时目录驱动）
    const tmpRoot = path.join(rootDir, '_tmp', 'e2e-report-self-test');
    const runDir = path.join(tmpRoot, FIX_RUN);
    mkdirSync(runDir, { recursive: true });
    writeFileSync(path.join(runDir, 'manifest.json'), JSON.stringify(FIX_MANIFEST, null, 2) + '\n');
    writeFileSync(path.join(runDir, 'results.json'), FIX_RESULTS + '\n');
    writeFileSync(path.join(runDir, 'unregistered.json'), '[]\n');
    const collected = collectReportData(fixtureInput());
    generateReportFiles(runDir, `_tmp/e2e-report-self-test/${FIX_RUN}`, collected);
    const r = checkRunsRoot(tmpRoot, { tcRegistryText: FIX_TC_REGISTRY, caseDocs: [], issueDocs: [{ name: "docs/registries/issues/sal.issues.yaml", text: FIX_ISSUE_DOC }], registryText: FIX_REGISTRY.replace(new RegExp(FIX_RUN, 'g'), 'RUN-20261222T090000Z-ghost'), registryPath: 'x' });
    has(r.violations, 'RUN 目录未登记', '(11) 目录存在但未登记');
    // (12) 未 retire 即删目录：条目指向存在过的 RUN，但目录名不同（ghost）→ 条目无目录
    const r2 = checkRunsRoot(tmpRoot, { tcRegistryText: FIX_TC_REGISTRY, caseDocs: [], issueDocs: [{ name: "docs/registries/issues/sal.issues.yaml", text: FIX_ISSUE_DOC }], registryText: FIX_REGISTRY.replace(new RegExp(FIX_RUN, 'g'), 'RUN-20261222T090000Z-ghost'), registryPath: 'x' });
    has(r2.violations, 'RUN 目录未登记', '(12) registry 条目无目录（未 retire）');
    // (13) registry summary 与 report 不符
    const tmpCollected = collectReportData(fixtureInput({ runDirRel: `_tmp/e2e-report-self-test/${FIX_RUN}`, caseDocs: [] }));
    writeFileSync(path.join(runDir, 'report.json'), renderReportJson(tmpCollected.data));
    writeFileSync(path.join(runDir, 'report.md'), renderReportMd(tmpCollected.data));
    const badSummary = FIX_REGISTRY.replace('failed: 1', 'failed: 0');
    const r3 = checkRunsRoot(tmpRoot, { tcRegistryText: FIX_TC_REGISTRY, caseDocs: [], issueDocs: [{ name: "docs/registries/issues/sal.issues.yaml", text: FIX_ISSUE_DOC }], registryText: badSummary, registryPath: 'x' });
    has(r3.violations, 'registry summary 与 report 不一致', '(13) registry summary 漂移');
    // (14) 绿色全流程：临时目录 + 一致 registry → 零违规
    const okReg = FIX_REGISTRY.replace('docs/testing/e2e-runs/', '_tmp/e2e-report-self-test/');
    const r4 = checkRunsRoot(tmpRoot, { tcRegistryText: FIX_TC_REGISTRY, caseDocs: [], issueDocs: [{ name: "docs/registries/issues/sal.issues.yaml", text: FIX_ISSUE_DOC }], registryText: okReg, registryPath: 'x' });
    assert(r4.violations.length === 0, `(14) 绿色全流程应零违规: ${JSON.stringify(r4.violations)}`);
    // (15) shard/retry 提取：null 缺省与显式值
    const withShard = collectReportData(fixtureInput({ manifestText: JSON.stringify({ ...FIX_MANIFEST, shard: '2/4', retry: { attempt: 2, of: 3 } }, null, 2) + '\n' }));
    assert(withShard.data.shard === '2/4' && withShard.data.retry.attempt === 2, '(15) shard/retry 透传');
    assert(green.data.shard === null && green.data.retry === null, '(15b) shard/retry 缺省 null');
    // (16) archive.json 指针
    const withArchive = collectReportData(fixtureInput({ archiveText: JSON.stringify({ schema: 'e2e-archive/v1', runId: FIX_RUN, keep: 'failure', specs: [{ specBase: 'a' }], discarded: [] }, null, 2) + '\n' }));
    assert(withArchive.data.artifacts.videos.archive !== null && withArchive.data.artifacts.videos.specs === 1, '(16) archive 指针与 specs 计数');
    // (17) unregistered 区
    const withUnreg = collectReportData(fixtureInput({ unregisteredText: JSON.stringify([{ spec: 'tests/e2e/flux/no-header.flux-spec.ts', reason: 'no-header' }]) + '\n' }));
    assert(withUnreg.data.unregistered.length === 1 && md1.indexOf('no-header') === -1, '(17) unregistered 投影');
    const withUnregMd = renderReportMd(withUnreg.data);
    assert(withUnregMd.includes('no-header.flux-spec.ts'), '(17b) unregistered 进 md');
  }

  {
    // (18) --register append-only：重复同内容 no-op；不同内容拒绝
    const green3 = collectReportData(fixtureInput());
    const entry = buildRegistryEntry(green3.data, `docs/testing/e2e-runs/${FIX_RUN}`);
    const parsed = loadRunRegistry(FIX_REGISTRY, 'fixture');
    const again = applyRegister(parsed.reg.doc, entry);
    assert(again.noop === true, '(18a) register 幂等 no-op');
    const diff = applyRegister(parsed.reg.doc, { ...entry, commit: 'other' });
    assert(!!diff.error, '(18b) register 拒绝覆盖不同内容');
    // (19) --retire 翻 status
    const ret = applyRetire(parsed.reg.doc, FIX_RUN, 'dir deleted');
    assert(ret.doc.runs.find((r) => r.id === FIX_RUN).status === 'retired', '(19) retire 翻 status');
    assert(applyRetire(parsed.reg.doc, 'RUN-20261222T000000Z-none').error, '(19b) retire 未知条目报错');
    // (20) 序列化确定性 + 信封三键
    const s1 = serializeRunRegistry(ret.doc);
    const s2 = serializeRunRegistry(ret.doc);
    assert(s1 === s2 && s1.includes('run-registry/v1') && s1.includes('tombstones: []') && s1.includes('aliases: []'), '(20) registry 序列化确定性与信封三键');
  }

  {
    // (21–27) issueLinkage（WI15）：定向 TC 反向投影 + 最近证据 + 确定性 + 故障注入
    const il = green.data.issueLinkage;
    assert(Array.isArray(il.issues) && il.issues.length === 1, `(21) linkage 应含 fixture ISSUE: ${JSON.stringify(il.issues)}`);
    const it = il.issues[0];
    assert(it.id === 'ISSUE-SAL-0001' && it.status === 'open' && JSON.stringify(it.targetedTcs) === '["TC-SAL-0002"]', `(21a) 定向 TC 反向投影: ${JSON.stringify(it)}`);
    assert(it.lastEvidence && it.lastEvidence.runId === FIX_RUN && it.lastEvidence.verdict === 'failed', `(21b) 最近证据取定向 TC 本 RUN 最坏结果: ${JSON.stringify(it.lastEvidence)}`);
    assert(it.regressionTc === null && it.regressionExempt === null, '(21c) open 态不携带 regression');
    assert(il.openWithoutTargetedTc === 0, `(21d) 绿色 fixture 无 open 缺定向计数: ${il.openWithoutTargetedTc}`);
    // (22) 定向 TC 全 pass → verdict=passed（非 failed）
    const passResults = JSON.stringify({ results: FIX_MANIFEST.specMap.map((m) => ({ spec: m.spec, status: 'passed' })) });
    const passed = collectReportData(fixtureInput({ resultsText: passResults }));
    assert(passed.data.issueLinkage.issues[0].lastEvidence.verdict === 'passed', '(22) verdict 随 results 变化');
    // (23) regressionTc / regressionExempt 投影
    const withReg = collectReportData(fixtureInput({ issueDocs: [{ name: 'docs/registries/issues/sal.issues.yaml', text: FIX_ISSUE_DOC.replace('status: open', 'status: resolved').replace('foundBy:', 'regression: TC-SAL-0002\n    resolution: 已修复\n    foundBy:') }] }));
    const wr = withReg.data.issueLinkage.issues[0];
    assert(wr.regressionTc === 'TC-SAL-0002' && wr.regressionExempt === null, '(23a) regression TC 投影');
    const withEx = collectReportData(fixtureInput({ issueDocs: [{ name: 'docs/registries/issues/sal.issues.yaml', text: FIX_ISSUE_DOC.replace('foundBy:', 'regression: exempt\n    resolution: 不适用\n    foundBy:') }] }));
    assert(withEx.data.issueLinkage.issues[0].regressionExempt === true && withEx.data.issueLinkage.issues[0].regressionTc === null, '(23b) exempt 投影');
    // (24) ISSUE 登记表坏 YAML → 结构违规
    has(collectReportData(fixtureInput({ issueDocs: [{ name: 'docs/registries/issues/sal.issues.yaml', text: 'schema: issue-registry/v1\nissues: [unclosed\ntombstones: []\naliases: []\n' }] })).violations, 'ISSUE 登记表不可解析', '(24) issue doc 坏 YAML');
    // (25) open 无定向 TC → report-only 计数（projection 清空）
    const emptyProj = collectReportData(fixtureInput({ tcRegistryText: FIX_TC_REGISTRY.replace('issue: [ISSUE-SAL-0001]', 'issue: []') }));
    assert(emptyProj.data.issueLinkage.issues[0].targetedTcs.length === 0 && emptyProj.data.issueLinkage.openWithoutTargetedTc === 1, '(25) open 无定向 TC report-only 计数');
    // (26) md 含 issueLinkage 区且确定
    const md2 = renderReportMd(green.data);
    assert(md2.includes('## ISSUE 定向关联') && md2.includes('ISSUE-SAL-0001'), '(26) md linkage 区');
    // (27) linkage 汇总校验（--issue-linkage 纯函数面）：links ⊆ 投影 正向；破坏投影 → 违规
    const agg = aggregateLinkageViolations(loadTcRegistry(FIX_TC_REGISTRY), [{ name: 'docs/registries/issues/sal.issues.yaml', text: FIX_ISSUE_DOC }]);
    assert(agg.length === 0, `(27a) links ⊆ 投影 正向零违规: ${JSON.stringify(agg)}`);
    const aggBad = aggregateLinkageViolations(loadTcRegistry(FIX_TC_REGISTRY.replace('issue: [ISSUE-SAL-0001]', 'issue: []')), [{ name: 'docs/registries/issues/sal.issues.yaml', text: FIX_ISSUE_DOC }]);
    has(aggBad, 'links 与 TC.issue 反向投影不一致', '(27b) links 投影不一致');
  }

  if (fails.length) {
    for (const f of fails) console.error(`[self-test] FAIL: ${f}`);
    console.error(`[e2e-report] self-test FAIL (${fails.length})`);
    return 1;
  }
  console.log('[e2e-report] self-test OK（绿色零误报 + 确定性双生成 + ≥20 类故障注入：缺 results/坏 JSON/缺 manifest/坏 manifest/runId 不一致/时间戳泄漏/report 漂移/report 缺失/feat 漂移/tc 未登记/目录未登记/条目无目录/registry summary 漂移/register 幂等与拒改/retire 语义/序列化确定性/issueLinkage 投影与 verdict/exempt/坏 issue doc/open 缺定向计数/links 投影不一致）');
  return 0;
}

// ---------------- main ----------------

function usage() {
  console.error(`Usage:
  node tools/e2e-report.mjs --run <runDir>
  node tools/e2e-report.mjs --check [runsRoot] [--registry <path>]
  node tools/e2e-report.mjs --issue-linkage                   # linkage 汇总校验（links ⊆ TC.issue 反向投影）
  node tools/e2e-report.mjs --register <runDir> [--registry <path>]
  node tools/e2e-report.mjs --retire <runId> --reason <text> [--registry <path>]
  node tools/e2e-report.mjs --self-test`);
}

function parseArgs(argv) {
  const out = { run: null, check: null, issueLinkage: false, register: null, retire: null, reason: null, registry: REGISTRY_PATH, selfTest: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--run') out.run = argv[++i];
    else if (a === '--check') out.check = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : RUNS_ROOT;
    else if (a === '--issue-linkage') out.issueLinkage = true;
    else if (a === '--register') out.register = argv[++i];
    else if (a === '--retire') out.retire = argv[++i];
    else if (a === '--reason') out.reason = argv[++i];
    else if (a === '--registry') out.registry = argv[++i];
    else if (a === '--self-test') out.selfTest = true;
    else { console.error(`未知参数: ${a}`); return null; }
  }
  return out;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts) { usage(); return 2; }
  if (opts.selfTest) return selfTest();

  try {
    const tcRegistryText = readOpt(path.join(rootDir, TEST_CASES));
    if (tcRegistryText === null) throw new Error(`${TEST_CASES} 不可读`);
    const caseDocs = collectCaseDocs({ readOpt, fileExists: existsSync });
    const issueDocs = collectIssueDocs({ readOpt, fileExists: existsSync });
    const registryAbs = resolveTarget(opts.registry);

    if (opts.issueLinkage) {
      const tcById = loadTcRegistry(tcRegistryText);
      const agg = aggregateLinkageViolations(tcById, issueDocs);
      const linkage = buildIssueLinkage(tcById, issueDocs, null, []);
      console.log(`[e2e-report] issueLinkage 汇总: ${linkage.issues.length} ISSUE · open/in-progress 无定向 TC ${linkage.openWithoutTargetedTc}（report-only）`);
      for (const i of linkage.issues) console.log(`  - ${i.id}: status=${i.status ?? 'unregistered'} targetedTcs=[${i.targetedTcs.join(', ')}]`);
      if (agg.length) {
        for (const v of agg) console.error(`[e2e-report] linkage 违规: ${v}`);
        console.error('[e2e-report] FAIL');
        return 1;
      }
      console.log('[e2e-report] issueLinkage OK（links ⊆ TC.issue 反向投影）');
      return 0;
    }

    if (opts.run) {
      const runDirAbs = resolveTarget(opts.run);
      const name = path.basename(runDirAbs);
      const collected = collectReportData({
        runDirName: name,
        runDirRel: opts.run.replace(/\/$/, ''),
        manifestText: readOpt(path.join(runDirAbs, 'manifest.json')),
        resultsText: readOpt(path.join(runDirAbs, 'results.json')),
        unregisteredText: readOpt(path.join(runDirAbs, 'unregistered.json')),
        archiveText: readOpt(path.join(runDirAbs, 'videos', 'archive.json')),
        tcRegistryText,
        caseDocs,
        issueDocs,
      });
      if (collected.violations.length) {
        for (const v of collected.violations) console.error(`[e2e-report] 结构违规: ${v}`);
        return 1;
      }
      generateReportFiles(runDirAbs, opts.run.replace(/\/$/, ''), collected);
      console.log(`[e2e-report] report.json/report.md 已生成: ${opts.run}（TC ${collected.data.summary.total} · failed ${collected.data.summary.failed} · unregistered ${collected.data.unregistered.length}）`);
      return 0;
    }

    if (opts.register) {
      const runDirAbs = resolveTarget(opts.register);
      const name = path.basename(runDirAbs);
      const runDirRel = opts.register.replace(/\/$/, '');
      const collected = collectReportData({
        runDirName: name,
        runDirRel,
        manifestText: readOpt(path.join(runDirAbs, 'manifest.json')),
        resultsText: readOpt(path.join(runDirAbs, 'results.json')),
        unregisteredText: readOpt(path.join(runDirAbs, 'unregistered.json')),
        archiveText: readOpt(path.join(runDirAbs, 'videos', 'archive.json')),
        tcRegistryText,
        caseDocs,
        issueDocs,
      });
      if (collected.violations.length) {
        for (const v of collected.violations) console.error(`[e2e-report] 结构违规: ${v}`);
        return 1;
      }
      const regText = readRegistryText(opts.registry);
      let doc;
      if (regText === null) doc = { schema: 'run-registry/v1', runs: [], tombstones: [], aliases: [] };
      else {
        const parsed = loadRunRegistry(regText, opts.registry);
        const vr = validateRegistry(parsed.reg, { kind: 'run-registry', file: opts.registry, strict: true });
        if (vr.violations.length) { for (const x of vr.violations) console.error(`[e2e-report] registry 违规: ${x}`); return 1; }
        doc = parsed.reg.doc;
      }
      const entry = buildRegistryEntry(collected.data, runDirRel);
      const applied = applyRegister(doc, entry);
      if (applied.error) { console.error(`[e2e-report] ${applied.error}`); return 1; }
      writeFileSync(registryAbs, serializeRunRegistry(applied.doc));
      console.log(applied.noop ? `[e2e-report] registry 已有同内容条目（no-op）: ${entry.id}` : `[e2e-report] 已登记: ${entry.id} → ${opts.registry}`);
      return 0;
    }

    if (opts.retire) {
      if (!opts.reason) { console.error('--retire 需要 --reason'); return 2; }
      const regText = readRegistryText(opts.registry);
      if (regText === null) { console.error(`[e2e-report] registry 不存在: ${opts.registry}`); return 2; }
      const parsed = loadRunRegistry(regText, opts.registry);
      const applied = applyRetire(parsed.reg.doc, opts.retire, opts.reason);
      if (applied.error) { console.error(`[e2e-report] ${applied.error}`); return 1; }
      if (applied.noop) { console.log(`[e2e-report] 已是 retired（no-op）: ${opts.retire}`); return 0; }
      writeFileSync(registryAbs, serializeRunRegistry(applied.doc));
      console.log(`[e2e-report] 已退役（status=retired，目录可删）: ${opts.retire}`);
      return 0;
    }

    if (opts.check) {
      const runsRootAbs = resolveTarget(opts.check);
      const out = checkRunsRoot(runsRootAbs, { registryPath: opts.registry });
      if (out.runs === 0) {
        const regText = readRegistryText(opts.registry);
        const regEntries = regText !== null ? loadRunRegistry(regText, opts.registry).runs.filter((r) => r && r.status !== 'retired').length : 0;
        if (regEntries === 0) { console.log(`[e2e-report] 0 runs（${opts.check} 无 RUN 目录且 registry 无 active 条目）— 合法`); return 0; }
      }
      if (out.violations.length) {
        for (const v of out.violations) console.error(`[e2e-report] 结构违规: ${v}`);
        console.error(`[e2e-report] FAIL: ${out.runs} runs, ${out.violations.length} 违规`);
        return 1;
      }
      console.log(`[e2e-report] OK: ${out.runs} runs（report 一致 + registry 一致 + 确定性）`);
      return 0;
    }

    usage();
    return 2;
  } catch (e) {
    console.error(`[e2e-report] 工具/IO 错误: ${e.message}`);
    return 2;
  }
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().then((code) => process.exit(code)).catch((e) => { console.error(`[e2e-report] 工具错误: ${e.message}`); process.exit(2); });
}
