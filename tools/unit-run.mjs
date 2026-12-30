#!/usr/bin/env node
// unit-run.mjs — surefire 单测结果契约包装器（薄包装 mvn test -pl app-erp-all，纪律对齐 e2e-run.mjs）。
//
// Plan: docs/plans/erp-test-evidence-production/2026-12-30-1000-wi6-unit-run-pipeline-plan.md
// RUN 目录与登记形态复用 e2e-run.mjs 先例（manifest 12 键 / RUN grammar / registry.yaml run-registry/v1）；
// className→tc 映射唯一来源 docs/generated/test-index.json unitTests（1:1），映射不到 = unmapped，不虚构 tc。
//
// Usage:
//   node tools/unit-run.mjs --tests <Class[,Class...]>   # mvn test -pl app-erp-all -Dtest=…
//   node tools/unit-run.mjs --all                        # mvn test -pl app-erp-all（全量）
//   node tools/unit-run.mjs --modules <m1[,m2...]>       # mvn test -pl <模块路径清单>（逐模块聚合单 RUN）
//   node tools/unit-run.mjs --tests … --dry-run          # 组装 + manifest 预览，不落盘不执行
//
// --modules 语义：模块路径形如 module-notify/erp-notify-service（连字符开放），逗号清单直通
// `mvn test -pl <list>`；surefire XML 逐模块取 `<module>/target/surefire-reports/`（mtime ≥
// 运行开始，同既有过滤），聚合为一次调用一个 RUN。manifest 12 键封闭不变，模块清单记录于
// shard 键（subset 语义）；分类 helper moduleOf(file) 用 regex
// `^(module-[a-z0-9-]+/erp-[a-z0-9-]+-service)/`（app-erp-all 不命中）。
//
// 互斥纪律：live E2E 运行期间禁跑（共享 H2 文件库 app-erp-all/db/erp.mv.db）；运行前
// `lsof -i :8011` / `:8080` 必须为空，否则 exit 2。
// 退出码：0 = RUN 证据落盘（测试失败也如实入 tcResults，不掩盖）；2 = 包装器/环境错误（端口占用、mvn 不可用、无 surefire 报告）。
// 零新增依赖：node 内置 + tools/lib/registry.mjs（js-yaml vendor）。

import { spawn, execFileSync } from 'child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';
import { parseSpecDoc } from './check-id-lifecycle.mjs';
import { parseRegistry } from './lib/registry.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');
const RUNS_ROOT = 'docs/testing/e2e-runs';
const SPEC_DOC = 'docs/context/id-namespaces.md';
const TEST_INDEX = 'docs/generated/test-index.json';
const REGISTRY = path.join(rootDir, RUNS_ROOT, 'registry.yaml');
const SUREFIRE_DIR = 'app-erp-all/target/surefire-reports';
const MODULE_RE = /^(module-[a-z0-9-]+\/erp-[a-z0-9-]+-service)\//;
const MVN_MODULE = 'app-erp-all';
const MANIFEST_REQUIRED = ['runId', 'startedAt', 'commit', 'dirty', 'baseUrl', 'toolVersions', 'specMap', 'unregistered', 'artifacts', 'shard', 'retry', 'artifactHashes'];
const MUTEX_PORTS = [8011, 8080];

// ---------------- grammar / registry（复用既有实现） ----------------

export function loadRunGrammar() {
  const text = readFileSync(path.join(rootDir, SPEC_DOC), 'utf8');
  const spec = parseSpecDoc(text);
  if (spec.errors.length) throw new Error(`${SPEC_DOC} 解析失败: ${spec.errors[0]}`);
  const run = spec.families.get('RUN');
  if (!run || !run.re) throw new Error(`${SPEC_DOC} 缺 RUN 族 grammar`);
  return run.re;
}

export function makeRunId(now = new Date()) {
  const p = (n, w) => String(n).padStart(w, '0');
  const stamp = `${p(now.getUTCFullYear(), 4)}${p(now.getUTCMonth() + 1, 2)}${p(now.getUTCDate(), 2)}T${p(now.getUTCHours(), 2)}${p(now.getUTCMinutes(), 2)}${p(now.getUTCSeconds(), 2)}Z`;
  return `RUN-${stamp}-unit`;
}

// ---------------- className→tc 映射（唯一来源 test-index unitTests；1:1） ----------------

// 模块路径推导：`module-<域>/erp-<缩写>-service/...` → 模块 id；其余（含 app-erp-all）→ null。
export function moduleOf(file) {
  const m = MODULE_RE.exec(String(file ?? '').replace(/\\/g, '/'));
  return m ? m[1] : null;
}

// --modules 形态：逐模块收集 surefire 报告（聚合单 RUN）。返回报告附 module 与各自 dirAbs。
export function collectModuleReports(rootAbs, modules, { notBeforeMs = 0 } = {}) {
  const out = [];
  for (const m of modules) {
    const dirAbs = path.join(rootAbs, m, 'target', 'surefire-reports');
    for (const rep of readSurefireReports(dirAbs, { notBeforeMs })) {
      out.push({ ...rep, module: moduleOf(`${m}/${rep.fileName}`) ?? m, dirAbs });
    }
  }
  return out;
}

// full className 精确命中优先；退化用 simple name（最后段）唯一命中；其余 unmapped，不猜。
export function buildUnitMap(testIndex) {
  const full = new Map();
  const simple = new Map();
  for (const u of testIndex.unitTests || []) {
    if (!u || typeof u.className !== 'string' || typeof u.tc !== 'string') continue;
    full.set(u.className, u);
    const s = u.className.split('.').pop();
    if (!simple.has(s)) simple.set(s, u);
  }
  return { full, simple };
}

export function mapClassToUnit(className, unitMap) {
  if (unitMap.full.has(className)) return { tc: unitMap.full.get(className).tc, how: 'className' };
  const s = String(className).split('.').pop();
  const hit = unitMap.simple.get(s);
  if (hit) return { tc: hit.tc, how: 'simpleName' };
  return { tc: null, how: 'no-match' };
}

export function buildTcResults(surefireReports, unitMap) {
  const tcResults = [];
  const unmapped = [];
  for (const rep of surefireReports) {
    const m = mapClassToUnit(rep.className, unitMap);
    for (const t of rep.tests) {
      if (m.tc) {
        tcResults.push({ tc: m.tc, className: rep.className, test: t.name, status: t.status });
      }
    }
    if (!m.tc) unmapped.push({ className: rep.className, how: m.how, tests: rep.tests.length });
  }
  return { tcResults, unmapped };
}

// ---------------- surefire XML 解析（TEST-*.xml；零依赖正则/标签扫描） ----------------

function decodeXmlEntities(s) {
  return String(s ?? '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&');
}

function attr(tag, name) {
  const m = new RegExp(`${name}="([^"]*)"`).exec(tag);
  return m ? decodeXmlEntities(m[1]) : undefined;
}

// 状态判定：failure/error 子元素或 failures/errors 属性 > 0 → failed；skipped 属性/skipped 子元素 → skipped；否则 passed。
export function parseSurefireXml(text, fileName) {
  const tsMatch = /<testsuite\b[^>]*>/.exec(text);
  if (!tsMatch) throw new Error(`surefire XML 无 testsuite: ${fileName}`);
  const tsTag = tsMatch[0];
  const className = attr(tsTag, 'name');
  if (!className) throw new Error(`surefire XML testsuite 缺 name: ${fileName}`);
  const tests = [];
  // 逐个 testcase 块扫描：按 <testcase 出现位置切分，自闭合与带子元素两种形态均覆盖
  const starts = [...text.matchAll(/<testcase\b/g)].map((m) => m.index);
  for (let i = 0; i < starts.length; i++) {
    const chunk = text.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : text.length);
    const openEnd = chunk.indexOf('>');
    const attrs = chunk.slice('<testcase'.length, openEnd);
    const selfClose = attrs.endsWith('/');
    const body = selfClose ? '' : chunk.slice(openEnd + 1);
    const nameM = /(?:^|\s)name="([^"]*)"/.exec(attrs);
    const name = nameM ? decodeXmlEntities(nameM[1]) : null;
    let status = 'passed';
    if (/<failure\b/.test(body) || /<error\b/.test(body)) status = 'failed';
    else {
      const sk = /skipped="([^"]*)"/.exec(attrs);
      if ((sk && Number(sk[1]) > 0) || /<skipped\b/.test(body)) status = 'skipped';
    }
    tests.push({ name: name ?? '', status });
  }
  return { className, tests, fileName };
}

// 只取本次运行刷新的报告（mtime >= notBeforeMs）：surefire 目录含历史全量 XML（不清理），
// 按运行开始时刻过滤，避免把上一次运行的陈旧结果当作本次证据。
export function readSurefireReports(dirAbs, { notBeforeMs = 0 } = {}) {
  const out = [];
  if (!existsSync(dirAbs)) return out;
  for (const f of readdirSync(dirAbs).sort()) {
    if (!/^TEST-.*\.xml$/.test(f)) continue;
    const p = path.join(dirAbs, f);
    if (notBeforeMs && statSync(p).mtimeMs < notBeforeMs) continue;
    out.push(parseSurefireXml(readFileSync(p, 'utf8'), f));
  }
  return out;
}

// junit.xml = 转存：全部 TEST-*.xml 的 testsuite 根包进 <testsuites>（确定性顺序）。
// system-out/system-err 大块剥离（全量运行可达 GB 级，超 V8 单串上限；testcase/结果属性保留）。
export function transposeJunit(reports) {
  const bodies = reports.map((r) => {
    const text = readFileSync(path.join(r.dirAbs, r.fileName), 'utf8');
    const m = /(<testsuite\b[\s\S]*<\/testsuite>|<testsuite\b[^>]*\/>)/.exec(text);
    return m ? m[1].replace(/<system-out\b[\s\S]*?<\/system-out>/g, '<system-out/>').replace(/<system-err\b[\s\S]*?<\/system-err>/g, '<system-err/>') : '';
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites>\n${bodies.join('\n')}\n</testsuites>\n`;
}

// ---------------- manifest / 登记 ----------------

export function buildManifest({ runId, startedAt, commit, dirtyCount, toolVersions, runDirRel, artifacts }) {
  return {
    runId,
    startedAt,
    commit,
    dirty: dirtyCount,
    baseUrl: null,
    toolVersions,
    specMap: [],
    unregistered: [],
    artifacts,
    shard: null,
    retry: null,
    artifactHashes: artifacts,
  };
}

export function sha256buf(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

// 确定性插入：按 id 字典序插入 runs: 列表（entrySortKey=id），重复 id 不再追加（幂等）。
export function registerRunRow(registryText, row) {
  const lines = registryText.split('\n');
  const runsIdx = lines.findIndex((l) => l === 'runs:');
  if (runsIdx < 0) throw new Error('registry.yaml 缺 runs: 键');
  const rowText = serializeRow(row);
  // 已存在同 id 行则幂等返回原文
  if (new RegExp(`^  - id: ${row.id}$`, 'm').test(registryText)) return registryText;
  // 找插入点：第一个 id 字典序大于本行的行首（`  - id: `）
  let insertAt = lines.length;
  for (let i = runsIdx + 1; i < lines.length; i++) {
    const m = /^  - id: (.+)$/.exec(lines[i]);
    if (!m) { if (lines[i].startsWith('  - id:') || (!lines[i].startsWith(' ') && lines[i].trim() !== '')) { insertAt = i; break; } continue; }
    if (m[1] > row.id) { insertAt = i; break; }
  }
  lines.splice(insertAt, 0, ...rowText);
  return lines.join('\n');
}

// 行文本形态镜像存量行（id/commit/startedAt/status/reportPath/summary 映射）。
function serializeRow(row) {
  const q = (s) => `'${s}'`;
  const out = [
    `  - id: ${row.id}`,
    `    commit: ${row.commit}`,
    `    startedAt: ${q(row.startedAt)}`,
    `    status: ${row.status}`,
    `    reportPath: ${row.reportPath}`,
    `    summary:`,
    `      total: ${row.summary.total}`,
      `      passed: ${row.summary.passed}`,
      `      failed: ${row.summary.failed}`,
      `      skipped: ${row.summary.skipped}`,
      `      mode: unit-run`,
  ];
  return out;
}

// ---------------- 互斥守卫 ----------------

export function portInUse(port, { runLsof = (p) => { try { return execFileSync('lsof', ['-i', `:${p}`], { encoding: 'utf8' }); } catch (e) { return e.status === 1 ? '' : null; } } } = {}) {
  const out = runLsof(port);
  if (out === null) return null; // lsof 不可用
  return out.trim().length > 0;
}

// ---------------- git / 工具版本 ----------------

function gitInfo() {
  const run = (args) => {
    try { return execFileSync('git', args, { cwd: rootDir, encoding: 'utf8' }); } catch { return null; }
  };
  const commit = run(['rev-parse', 'HEAD']);
  const dirty = run(['status', '--porcelain']);
  return { commit: commit ? commit.trim() : null, dirtyCount: dirty === null ? null : dirty.split('\n').filter((l) => l.trim()).length };
}

function toolVersions() {
  const v = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8' }).trim().split('\n')[0]; } catch { return null; } };
  return {
    mvn: v('mvn', ['--version']),
    java: v('java', ['-version']),
    node: process.version,
  };
}

// ---------------- 主流程 ----------------

function usage() {
  console.error(`Usage:
  node tools/unit-run.mjs --tests <Class[,Class...]> [--dry-run]
  node tools/unit-run.mjs --all [--dry-run]
  node tools/unit-run.mjs --modules <module/path[,module/path...]> [--dry-run]`);
}

function parseArgs(argv) {
  const out = { tests: null, all: false, modules: null, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--tests') out.tests = argv[++i];
    else if (a === '--all') out.all = true;
    else if (a === '--modules') out.modules = argv[++i];
    else if (a === '--dry-run') out.dryRun = true;
    else { console.error(`未知参数: ${a}`); usage(); process.exit(2); }
  }
  if (out.modules !== null) {
    const list = out.modules.split(',').map((s) => s.trim()).filter(Boolean);
    if (!list.length) { console.error('--modules 需要非空模块清单'); process.exit(2); }
    for (const m of list) {
      if (!/^module-[a-z0-9-]+\/erp-[a-z0-9-]+-service$/.test(m)) { console.error(`--modules 非法模块路径: ${m}`); process.exit(2); }
    }
  }
  const picked = [out.all, out.tests !== null, out.modules !== null].filter(Boolean).length;
  if (picked === 0) { usage(); process.exit(2); }
  if (picked > 1) { console.error('--tests / --all / --modules 互斥'); process.exit(2); }
  return out;
}

function mvnArgs(opts) {
  const args = ['test', '-pl', MVN_MODULE];
  if (opts.tests) args.push('-Dtest=' + opts.tests.split(',').map((s) => s.trim()).filter(Boolean).join(','));
  if (opts.modules) args[2] = opts.modules.split(',').map((s) => s.trim()).filter(Boolean).join(',');
  return args;
}

async function runMvn(args, { spawnFn = spawn } = {}) {
  return new Promise((resolve) => {
    const child = spawnFn('mvn', args, { cwd: rootDir, stdio: 'inherit' });
    child.on('error', (e) => resolve({ code: 2, error: e.message }));
    child.on('close', (code) => resolve({ code: code ?? 1 }));
  });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  let runIdRe;
  try { runIdRe = loadRunGrammar(); } catch (e) { console.error(`[unit-run] ${e.message}`); return 2; }
  let testIndex;
  try { testIndex = JSON.parse(readFileSync(path.join(rootDir, TEST_INDEX), 'utf8')); } catch (e) { console.error(`[unit-run] ${TEST_INDEX} 不可读: ${e.message}`); return 2; }
  const unitMap = buildUnitMap(testIndex);

  // 互斥守卫（--dry-run 也检查装配前置一致性，但 dry-run 不强制）
  if (!opts.dryRun) {
    for (const port of MUTEX_PORTS) {
      const inUse = portInUse(port);
      if (inUse === null) { console.error(`[unit-run] lsof 不可用，无法验证 :${port} 互斥（live E2E 共享 H2 文件库）`); return 2; }
      if (inUse) { console.error(`[unit-run] 端口 :${port} 被占用（live E2E 可能运行中）— 与 unit 运行互斥，中止。先停 live E2E 再跑。`); return 2; }
    }
  }

  const runId = makeRunId();
  const runDirRel = path.join(RUNS_ROOT, runId);
  const runDirAbs = path.join(rootDir, runDirRel);
  const mvnCommandLine = `mvn ${mvnArgs(opts).join(' ')}`;

  if (opts.dryRun) {
    console.log('[unit-run] dry-run（不落盘不执行）');
    console.log(`RUN-ID: ${runId}`);
    console.log(`run dir（将创建）: ${runDirRel}/`);
    console.log(`command: ${mvnCommandLine}`);
    if (opts.modules) console.log(`modules: ${opts.modules}`);
    console.log(`mapping 来源: ${TEST_INDEX} unitTests（${(testIndex.unitTests || []).length} 条 1:1）`);
    return 0;
  }

  console.log(`[unit-run] RUN-ID ${runId}`);
  console.log(`[unit-run] ${mvnCommandLine}`);
  const startedAtMs = Date.now();
  const { code, error } = await runMvn(mvnArgs(opts));
  if (error) { console.error(`[unit-run] mvn 启动失败: ${error}`); return 2; }

  const surefireAbs = path.join(rootDir, SUREFIRE_DIR);
  const moduleList = opts.modules ? opts.modules.split(',').map((s) => s.trim()).filter(Boolean) : null;
  let reports;
  if (moduleList) {
    try { reports = collectModuleReports(rootDir, moduleList, { notBeforeMs: startedAtMs - 5000 }); }
    catch (e) { console.error(`[unit-run] surefire XML 解析失败: ${e.message}`); return 2; }
  } else {
    try { reports = readSurefireReports(surefireAbs, { notBeforeMs: startedAtMs - 5000 }); }
    catch (e) { console.error(`[unit-run] surefire XML 解析失败: ${e.message}`); return 2; }
  }
  if (!reports.length) { console.error(`[unit-run] 无 surefire 报告（${moduleList ? '各模块 target/surefire-reports' : SUREFIRE_DIR}/TEST-*.xml 为空）— mvn 退出码 ${code}`); return 2; }

  const { tcResults, unmapped } = buildTcResults(reports, unitMap);
  const git = gitInfo();
  const now = new Date().toISOString();

  mkdirSync(path.join(runDirAbs, 'artifacts'), { recursive: true });
  // results.json
  writeFileSync(path.join(runDirAbs, 'results.json'), JSON.stringify({ tcResults, unmapped }, null, 2) + '\n');
  // junit.xml 转存 + artifacts/ 原样
  const reportsWithDir = reports.map((r) => ({ ...r, dirAbs: r.dirAbs ?? surefireAbs }));
  writeFileSync(path.join(runDirAbs, 'junit.xml'), transposeJunit(reportsWithDir));
  const artifacts = {};
  const put = (name, buf) => { artifacts[name] = { sha256: sha256buf(buf) }; return buf; };
  put('results.json', readFileSync(path.join(runDirAbs, 'results.json')));
  put('junit.xml', readFileSync(path.join(runDirAbs, 'junit.xml')));
  for (const r of reports) {
    const buf = readFileSync(path.join(r.dirAbs ?? surefireAbs, r.fileName));
    // 跨模块同名防撞：同名文件按模块路径前缀存放
    const key = r.module && reports.some((o) => o !== r && o.fileName === r.fileName)
      ? `artifacts/${r.module}/${r.fileName}` : `artifacts/${r.fileName}`;
    writeFileSync(path.join(runDirAbs, key), buf);
    put(key, buf);
  }
  // manifest（12 键封闭）
  const manifest = buildManifest({
    runId,
    startedAt: now,
    commit: git.commit,
    dirtyCount: git.dirtyCount,
    toolVersions: toolVersions(),
    runDirRel,
    artifacts,
  });
  // manifest 12 键封闭不变；模块清单记录于 shard 键（subset 语义）
  if (moduleList) manifest.shard = moduleList.join(',');
  for (const f of MANIFEST_REQUIRED) if (manifest[f] === undefined) { console.error(`[unit-run] manifest 内部错误缺 ${f}`); return 2; }
  if (!runIdRe.test(manifest.runId) || manifest.runId !== runId) { console.error('[unit-run] runId 与 grammar/目录名不一致'); return 2; }
  writeFileSync(path.join(runDirAbs, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  // 登记（确定性插入 + 幂等）
  const summary = {
    total: tcResults.length + unmapped.reduce((a, u) => a + u.tests, 0),
    passed: tcResults.filter((r) => r.status === 'passed').length + unmapped.reduce((a, u) => a + 0, 0),
    failed: tcResults.filter((r) => r.status === 'failed').length,
    skipped: tcResults.filter((r) => r.status === 'skipped').length,
  };
  const row = {
    id: runId,
    commit: git.commit,
    startedAt: now,
    status: 'recorded',
    reportPath: `${runDirRel}/results.json`,
    summary,
  };
  const regText = readFileSync(REGISTRY, 'utf8');
  writeFileSync(REGISTRY, registerRunRow(regText, row));

  const coveredTc = new Set(tcResults.map((r) => r.tc));
  console.log(`[unit-run] RUN ${runId} 完成: tcResults ${tcResults.length}（distinct tc ${coveredTc.size}）· unmapped 类 ${unmapped.length} · mvn 退出码 ${code}`);
  if (unmapped.length) console.log(`[unit-run] unmapped（不虚构 tc）: ${JSON.stringify(unmapped)}`);
  console.log(`[unit-run] 状态: passed ${summary.passed} / failed ${summary.failed} / skipped ${summary.skipped}（如实记录）`);
  return 0;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().then((c) => process.exit(c)).catch((e) => { console.error(`[unit-run] 工具错误: ${e.message}`); process.exit(2); });
}
