#!/usr/bin/env node
// e2e-gate.mjs — WI13 E2E 门禁与基线投影（Decision 3/5）。
//
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-22-1010-1-wi13-e2e-baseline-full-annotation.md Phase 1/5
// 聚合三段（Decision 5）：
//   1. flux-strict   — `check-test-metadata.mjs --paths 'tests/e2e/flux/**' --strict` exit 0（flux uncovered = 0）
//   2. legacy-coverage — tests/e2e/**/*.spec.ts（非 flux）全集 307/307 在 docs/testing/e2e-runs/legacy-specs.yaml 登记，缺失/多余 exit 1
//   3. baseline-consistency — docs/testing/e2e-baseline.json 与内存重算投影精确一致（确定性生成器 --check 语义）
// 退出码：0 = 全部通过；1 = 任一段红（如实打印精确计数）；2 = 用法错 / IO 失败。
// --flux-only 只跑段 1（接入 npm run check:traceability；Java uncovered 属 WI23–25，不进共享门禁）。
// --gen-baseline 落盘基线投影（确定性；两次生成逐字节一致；标 declared/executed 如实区分声明与实测）。
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs + 既有工具导出（parseFluxHeader / parseExemptions）。

import { readFile, writeFile, readdir } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { load as yamlLoad } from './vendor/js-yaml.mjs';
import { parseFluxHeader } from './gen-test-index.mjs';
import { parseExemptions } from './check-test-metadata.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

const FLUX_DIR = 'tests/e2e/flux';
const TEST_CASES = 'docs/testing/test-cases.yaml';
const EXEMPTIONS = 'docs/testing/test-exemptions.yaml';
const LEGACY_INVENTORY = 'docs/testing/e2e-runs/legacy-specs.yaml';
const BASELINE = 'docs/testing/e2e-baseline.json';
const RUNS_DIR = 'docs/testing/e2e-runs';
const REGISTRY = 'docs/testing/e2e-runs/registry.yaml';

class GateError extends Error {}

// ---------------- 扫描 ----------------

async function walkFluxSpecs() {
  const out = [];
  async function walk(rel) {
    const entries = await readdir(path.join(rootDir, rel), { withFileTypes: true });
    for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = `${rel}/${e.name}`;
      if (e.isDirectory()) await walk(p);
      else if (e.name.endsWith('.flux-spec.ts')) out.push(p);
    }
  }
  await walk(FLUX_DIR);
  return out.sort();
}

export async function walkLegacySpecs() {
  const out = [];
  async function walk(rel) {
    const entries = await readdir(path.join(rootDir, rel), { withFileTypes: true });
    for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name === 'flux') continue;
      const p = `${rel}/${e.name}`;
      if (e.isDirectory()) await walk(p);
      else if (e.name.endsWith('.spec.ts')) out.push(p);
    }
  }
  await walk('tests/e2e');
  return out.sort();
}

async function parseLegacyInventory() {
  const text = await readFile(path.join(rootDir, LEGACY_INVENTORY), 'utf8');
  const doc = yamlLoad(text);
  if (!doc || doc.schema !== 'legacy-spec-inventory/v1' || !Array.isArray(doc.specs)) {
    throw new GateError(`${LEGACY_INVENTORY}: 顶层须为 legacy-spec-inventory/v1 + specs 列表`);
  }
  return doc.specs;
}

// ---------------- 基线投影（Decision 3，纯函数可测） ----------------

// latestRun: null 或 { runId, resultsBySpec: Map<spec, 'pass'|'failed'|'skipped'|'unknown'> }
export function projectBaseline({ fluxSpecs, headers, tcIds, exemptFiles, latestRun }) {
  const specs = fluxSpecs.map((spec) => {
    const h = headers.get(spec) || { tc: null, feat: null };
    const exempt = exemptFiles.has(spec);
    const registered = h.tc && tcIds.has(h.tc) ? h.tc : null;
    let lastResult = 'never-run';
    let knownFailRef = null;
    if (latestRun && latestRun.resultsBySpec && latestRun.resultsBySpec.has(spec)) {
      const st = latestRun.resultsBySpec.get(spec);
      if (st === 'passed') lastResult = 'pass';
      else if (st === 'failed') { lastResult = 'known-fail'; knownFailRef = latestRun.runId; }
    }
    const row = { spec, registered, exempt, lastResult };
    if (knownFailRef) row.knownFailRef = knownFailRef;
    return row;
  });
  const executed = specs.some((s) => s.lastResult !== 'never-run');
  return {
    schema: 'e2e-baseline/v1',
    mode: executed ? 'executed' : 'declared',
    note: '声明态投影：不作覆盖证据，只作线索（C3 证据阶梯）；有真实 RUN 后由本工具从 registry + results.json 升级为 executed。',
    source: { fluxSpecs: fluxSpecs.length, latestRun: latestRun ? latestRun.runId : null },
    specs,
  };
}

export function baselineDiff(actualText, projected) {
  let actual;
  try { actual = JSON.parse(actualText); }
  catch (e) { return [`docs/testing/e2e-baseline.json 不是合法 JSON: ${e.message}`]; }
  const a = JSON.stringify(actual);
  const b = JSON.stringify(projected);
  if (a === b) return [];
  const pa = new Map((actual.specs || []).map((s) => [s.spec, s]));
  const diffs = [`顶层 mode/计数漂移: 文件 mode=${JSON.stringify(actual.mode)} 重算 mode=${JSON.stringify(projected.mode)}`];
  for (const row of projected.specs) {
    const old = pa.get(row.spec);
    if (!old) diffs.push(`基线缺 spec: ${row.spec}`);
    else if (JSON.stringify(old) !== JSON.stringify(row)) diffs.push(`基线漂移: ${row.spec}: 文件=${JSON.stringify(old)} 重算=${JSON.stringify(row)}`);
  }
  for (const spec of (actual.specs || []).map((s) => s.spec)) {
    if (!projected.specs.some((r) => r.spec === spec)) diffs.push(`基线多余 spec: ${spec}`);
  }
  return diffs;
}

// 容忍式 results.json 归一（与 e2e-archive 的 verdict 推导同精神：宽容字段名）。
export function normalizeResults(resultsJson) {
  const out = new Map();
  const arr = Array.isArray(resultsJson?.specs) ? resultsJson.specs
    : Array.isArray(resultsJson?.tests) ? resultsJson.tests
    : Array.isArray(resultsJson?.results) ? resultsJson.results
    : Array.isArray(resultsJson) ? resultsJson : [];
  const pick = (o, keys) => { for (const k of keys) if (o && typeof o[k] === 'string') return o[k]; return null; };
  for (const row of arr) {
    const spec = pick(row, ['spec', 'specName', 'file']);
    const status = pick(row, ['status', 'outcome', 'result']);
    if (!spec) continue;
    const ok = typeof row.ok === 'boolean' ? (row.ok ? 'passed' : 'failed') : null;
    const st = status === 'passed' || ok === 'passed' ? 'passed'
      : status === 'failed' || ok === 'failed' || status === 'timeout' || status === 'timedOut' ? 'failed'
      : status === 'skipped' ? 'skipped' : 'unknown';
    out.set(spec, !out.has(spec) ? st
      : out.get(spec) === st ? st
      : 'failed'); // 同基名多目录状态分歧 → 保守 failed（宁可低估 pass，不虚报覆盖）
  }
  return out;
}

// ---------------- 装载 ----------------

async function loadHeadersAndRegistries() {
  const fluxSpecs = await walkFluxSpecs();
  const headers = new Map();
  for (const spec of fluxSpecs) {
    const text = await readFile(path.join(rootDir, spec), 'utf8');
    headers.set(spec, parseFluxHeader(text));
  }
  const reg = yamlLoad(await readFile(path.join(rootDir, TEST_CASES), 'utf8'));
  const tcIds = new Set((reg?.testCases || []).map((t) => t && t.id).filter(Boolean));
  const ex = parseExemptions(await readFile(path.join(rootDir, EXEMPTIONS), 'utf8'), null);
  if (ex.violations.length) throw new GateError(`${EXEMPTIONS}: ${ex.violations.join('; ')}`);
  const exemptFiles = new Set();
  for (const spec of fluxSpecs) {
    const hits = ex.entries.filter((e) => e.re.test(spec));
    if (hits.length === 1) exemptFiles.add(spec);
    else if (hits.length > 1) throw new GateError(`${spec}: 命中 ${hits.length} 条豁免（每文件只能一条）`);
  }
  return { fluxSpecs, headers, tcIds, exemptFiles };
}

async function loadLatestRun() {
  if (!existsSync(path.join(rootDir, REGISTRY))) return null;
  const doc = yamlLoad(await readFile(path.join(rootDir, REGISTRY), 'utf8'));
  const runs = (doc && Array.isArray(doc.runs) ? doc.runs : [])
    .filter((r) => r && r.id && r.status !== 'retired')
    .sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
  if (!runs.length) return null;
  const latest = runs[runs.length - 1];
  const resultsPath = path.join(rootDir, RUNS_DIR, latest.id, 'results.json');
  if (!existsSync(resultsPath)) return { runId: latest.id, resultsBySpec: new Map() };
  let results;
  try { results = JSON.parse(await readFile(resultsPath, 'utf8')); }
  catch { return { runId: latest.id, resultsBySpec: new Map() }; }
  const raw = normalizeResults(results);
  // flux-test results.json 用 spec 基名；同基名多目录（如 crud/X.smoke 与 dashboards/X.smoke 共 10 对）
  // 时结果条目无路径区分：组内状态一致则整组赋值，不一致则保守取 failed（宁可低估 pass，不虚报覆盖）。
  const byBase = new Map();
  for (const spec of await walkFluxSpecs()) {
    const base = path.basename(spec);
    (byBase.get(base) || byBase.set(base, []).get(base)).push(spec);
  }
  const resultsBySpec = new Map();
  for (const [name, sts] of raw.entries()) {
    const group = byBase.get(name);
    if (!group) { resultsBySpec.set(name, sts); continue; }
    const settled = sts === 'unknown' && group.length > 1
      ? 'failed' // 组内状态分歧时 normalizeResults 已合并；此处不会到达
      : sts;
    for (const spec of group) resultsBySpec.set(spec, settled);
  }
  return { runId: latest.id, resultsBySpec };
}

async function computeBaseline() {
  const { fluxSpecs, headers, tcIds, exemptFiles } = await loadHeadersAndRegistries();
  const latestRun = await loadLatestRun();
  return projectBaseline({ fluxSpecs, headers, tcIds, exemptFiles, latestRun });
}

// ---------------- CLI ----------------

function printUsage() {
  console.log('Usage: node tools/e2e-gate.mjs [--flux-only] [--gen-baseline] [--self-test]');
}

async function main(argv) {
  const fluxOnly = argv.includes('--flux-only');
  const gen = argv.includes('--gen-baseline');
  const selfTest = argv.includes('--self-test');
  const unknown = argv.filter((a) => !['--flux-only', '--gen-baseline', '--self-test'].includes(a));
  if (unknown.length) { printUsage(); return 2; }

  if (selfTest) return selfTestRun();

  let projected;
  try { projected = await computeBaseline(); }
  catch (e) {
    console.error(`[e2e-gate] IO/解析失败: ${e.message}`);
    return 2;
  }

  if (gen) {
    const text = `${JSON.stringify(projected, null, 2)}\n`;
    const again = JSON.stringify(await computeBaseline());
    if (JSON.stringify(projected) !== again) { console.error('[e2e-gate] 生成器不确定（两次生成不一致）'); return 2; }
    const abs = path.join(rootDir, BASELINE);
    const prev = existsSync(abs) ? await readFile(abs, 'utf8') : '';
    await writeFile(abs, text, 'utf8');
    console.log(`[e2e-gate] 基线已写入 ${BASELINE}（mode=${projected.mode}, specs=${projected.specs.length}${prev && prev !== text ? '，内容有更新' : '，与既有内容一致（幂等）'}）`);
    return 0;
  }

  const reds = [];

  // 段 1：flux strict（以退出码为准；uncovered 计数如实打印）
  let out = '';
  let code = 0;
  try {
    out = execFileSync('node', ['tools/check-test-metadata.mjs', '--paths', `${FLUX_DIR}/**`, '--strict'], { encoding: 'utf8', cwd: rootDir });
  } catch (e) { code = typeof e.status === 'number' ? e.status : 1; out = String(e.stdout || '') + String(e.stderr || ''); }
  const fluxLine = (out.match(/flux: (\d+) 文件 → annotated (\d+) · exempt (\d+) · non-test \d+ · uncovered (\d+)/) || []);
  const fluxTotal = Number(fluxLine[1] || 0);
  const fluxUncovered = Number(fluxLine[4] || 0);
  if (code === 0 && fluxUncovered === 0) {
    console.log(`[e2e-gate] PASS flux-strict: flux ${fluxTotal}/${fluxTotal} 落位（uncovered=0）`);
  } else {
    reds.push(`flux-strict: uncovered=${fluxUncovered}/${fluxTotal}`);
    console.error(`[e2e-gate] FAIL flux-strict: uncovered=${fluxUncovered}/${fluxTotal}`);
  }

  if (!fluxOnly) {
    // 段 2：legacy 覆盖
    let inventory;
    try { inventory = await parseLegacyInventory(); }
    catch (e) { console.error(`[e2e-gate] FAIL legacy-coverage: ${e.message}`); return 1; }
    const onDisk = await walkLegacySpecs();
    const listed = new Set(inventory.map((s) => s.path));
    const missing = onDisk.filter((p) => !listed.has(p));
    const extra = inventory.map((s) => s.path).filter((p) => !existsSync(path.join(rootDir, p)));
    const dup = inventory.length - listed.size;
    const badDisp = inventory.filter((s) => !['superseded-by-flux', 'retained-nonflux', 'dead'].includes(s.disposition)).length;
    const noReason = inventory.filter((s) => !String(s.reason || '').trim() || !String(s.evidence || '').trim()).length;
    const fluxSet = new Set(await walkFluxSpecs());
    const fluxCollision = inventory.filter((s) => fluxSet.has(s.path)).length;
    if (!missing.length && !extra.length && !dup && !badDisp && !noReason && !fluxCollision) {
      console.log(`[e2e-gate] PASS legacy-coverage: ${onDisk.length}/${onDisk.length} 全登记（superseded-by-flux=${inventory.filter((s) => s.disposition === 'superseded-by-flux').length} dead=${inventory.filter((s) => s.disposition === 'dead').length} retained-nonflux=${inventory.filter((s) => s.disposition === 'retained-nonflux').length}）`);
    } else {
      const detail = [`legacy-coverage: 未登记=${missing.length} 多余=${extra.length} 重复=${dup} 非法disposition=${badDisp} 缺reason/evidence=${noReason} 误含flux路径=${fluxCollision}`];
      for (const m of missing.slice(0, 20)) detail.push(`  未登记: ${m}`);
      for (const m of extra.slice(0, 20)) detail.push(`  多余: ${m}`);
      reds.push(detail.join('\n'));
      console.error(`[e2e-gate] FAIL ${detail[0]}`);
    }

    // 段 3：基线一致性
    if (!existsSync(path.join(rootDir, BASELINE))) {
      reds.push('baseline-consistency: docs/testing/e2e-baseline.json 不存在（先 node tools/e2e-gate.mjs --gen-baseline）');
      console.error('[e2e-gate] FAIL baseline-consistency: 文件不存在');
    } else {
      const diffs = baselineDiff(await readFile(path.join(rootDir, BASELINE), 'utf8'), projected);
      if (!diffs.length) {
        console.log(`[e2e-gate] PASS baseline-consistency: ${projected.specs.length} specs（mode=${projected.mode}, lastResult pass=${projected.specs.filter((s) => s.lastResult === 'pass').length} known-fail=${projected.specs.filter((s) => s.lastResult === 'known-fail').length} never-run=${projected.specs.filter((s) => s.lastResult === 'never-run').length}）`);
      } else {
        reds.push(`baseline-consistency:\n${diffs.map((d) => `  ${d}`).join('\n')}`);
        console.error(`[e2e-gate] FAIL baseline-consistency: ${diffs.length} 处漂移`);
      }
    }
  }

  if (reds.length) {
    console.error(`[e2e-gate] RED（${reds.length} 段）`);
    return 1;
  }
  console.log('[e2e-gate] GREEN');
  return 0;
}

// ---------------- --self-test（内嵌 fixture，不落盘） ----------------

export function selfTestRun() {
  const fails = [];
  const ok = (cond, label) => { if (!cond) fails.push(label); };
  const mk = (spec, tc, feat) => [spec, { tc, feat: feat ? [feat] : null, issue: null, dupKeys: [], errors: [] }];
  const headers = new Map([
    mk('tests/e2e/flux/a.flux-spec.ts', 'TC-SAL-0001', 'SAL-ORDER-002'),
    mk('tests/e2e/flux/b.flux-spec.ts', 'TC-SAL-9999', 'SAL-ORDER-002'), // tc 未登记
    mk('tests/e2e/flux/c.flux-spec.ts', null, null), // 豁免
  ]);
  const tcIds = new Set(['TC-SAL-0001']);
  const exemptFiles = new Set(['tests/e2e/flux/c.flux-spec.ts']);
  const p1 = projectBaseline({ fluxSpecs: [...headers.keys()], headers, tcIds, exemptFiles, latestRun: null });
  ok(p1.mode === 'declared', '无 RUN → mode=declared');
  ok(p1.specs[0].registered === 'TC-SAL-0001' && p1.specs[0].lastResult === 'never-run', '登记 spec → never-run 主态');
  ok(p1.specs[1].registered === null && p1.specs[1].exempt === false, '未登记 tc → registered=null');
  ok(p1.specs[2].exempt === true, '豁免文件 → exempt=true');
  const latestRun = { runId: 'RUN-20261222T000000Z', resultsBySpec: new Map([['tests/e2e/flux/a.flux-spec.ts', 'passed'], ['tests/e2e/flux/b.flux-spec.ts', 'failed']]) };
  const p2 = projectBaseline({ fluxSpecs: [...headers.keys()], headers, tcIds, exemptFiles, latestRun });
  ok(p2.mode === 'executed', '有 RUN → mode=executed');
  ok(p2.specs[0].lastResult === 'pass', 'passed → pass');
  ok(p2.specs[1].lastResult === 'known-fail' && p2.specs[1].knownFailRef === 'RUN-20261222T000000Z', 'failed → known-fail+RUN 指针');
  ok(p2.specs[2].lastResult === 'never-run', 'RUN 外 spec 保持 never-run');
  // normalizeResults 容忍式字段
  const n1 = normalizeResults({ specs: [{ file: 'x', status: 'passed' }, { specName: 'y', outcome: 'failed' }, { spec: 'z', ok: true }, { spec: 'w' }] });
  ok(n1.get('x') === 'passed' && n1.get('y') === 'failed' && n1.get('z') === 'passed' && n1.get('w') === 'unknown', 'normalizeResults 容忍字段名/ok 布尔/未知');
  // baselineDiff
  ok(baselineDiff(JSON.stringify(p1), p1).length === 0, 'diff: 一致 → 空');
  const drifted = JSON.parse(JSON.stringify(p1)); drifted.specs[0].lastResult = 'pass';
  ok(baselineDiff(JSON.stringify(drifted), p1).some((d) => d.includes('基线漂移')), 'diff: 漂移被精确指出');
  ok(baselineDiff('{bad', p1).length === 1, 'diff: 坏 JSON → 1 项');
  const added = JSON.parse(JSON.stringify(p1)); added.specs.push({ spec: 'extra', registered: null, exempt: false, lastResult: 'never-run' });
  ok(baselineDiff(JSON.stringify(added), p1).some((d) => d.includes('基线多余')), 'diff: 多余 spec');
  if (fails.length) { console.error(`[e2e-gate] self-test FAIL（${fails.length}）:\n  - ${fails.join('\n  - ')}`); return 1; }
  console.log('[e2e-gate] self-test OK（project/normalize/diff 全绿）');
  return 0;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) process.exit(await main(process.argv.slice(2)));
