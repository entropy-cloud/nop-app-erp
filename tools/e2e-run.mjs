#!/usr/bin/env node
// e2e-run.mjs — flux-test 结果契约包装器（薄包装，不复制 flux-test 语义）。
//
// Spec: docs/architecture/e2e-evidence.md（结果契约唯一表述）
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-22-0800-1-wi10-flux-test-evidence-contract.md
//       （Decision 1 薄包装 / Decision 2 RUN 目录与 manifest / Decision 3 unregistered 显式清单 / Decision 5 退出码）
// ID 规范: docs/context/id-namespaces.md（RUN 族 grammar 的唯一书写处；本工具经 parseSpecDoc 复用，不内嵌第二份 RUN 正则）
//
// Usage:
//   node tools/e2e-run.mjs --spec <path> [--video[=keep-failure|keep-all]] [透传 run-flux-test.sh 参数]
//   node tools/e2e-run.mjs --dir <dir>   [透传 run-flux-test.sh 参数]
//   node tools/e2e-run.mjs --spec <path> --dry-run     # 组装参数 + manifest 预览，不落盘
//   node tools/e2e-run.mjs --check [runsRoot]          # 离线校验 RUN 目录（check:e2e-evidence）
//   node tools/e2e-run.mjs --self-test                 # 故障注入自检（fixture 驱动，不跑真实测试）
//
// 组装：`bash scripts/run-flux-test.sh <用户参数> --reporter json=<runDir>/results.json,junit=<runDir>/junit.xml`
// （--reporter 是追加参数，不改动脚本既有参数；Decision 1）。产物落 docs/testing/e2e-runs/<RUN-ID>/。
//
// Exit codes（Decision 5）：flux-test 退出码透传（非 0 原样返回）；包装器自身错误 exit 2；
// 成功 exit 0（打印 RUN-ID 与 unregistered 计数）。--check：结构违规 exit 1，无 RUN 目录 exit 0（报告 0 runs），工具/IO 错 exit 2。
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs（经 tools/lib/registry.mjs）。

import { spawn } from 'child_process';
import { existsSync, statSync, readdirSync, mkdirSync, writeFileSync, readFileSync, unlinkSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseSpecDoc } from './check-id-lifecycle.mjs';
import { parseRegistry } from './lib/registry.mjs';
import { parseFluxHeader } from './gen-test-index.mjs';
import { archiveRun } from './e2e-archive.mjs';
import { generateReportFiles, collectReportData, collectCaseDocs } from './e2e-report.mjs';
import { createHash } from 'crypto';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

const RUN_SCRIPT = 'scripts/run-flux-test.sh';
const RUNS_ROOT = 'docs/testing/e2e-runs';
const SPEC_DOC = 'docs/context/id-namespaces.md';
const TEST_CASES = 'docs/testing/test-cases.yaml';
const MANIFEST_REQUIRED = ['runId', 'startedAt', 'commit', 'dirty', 'baseUrl', 'toolVersions', 'specMap', 'unregistered', 'artifacts', 'shard', 'retry', 'artifactHashes'];
const DEFAULT_BASE_URL = 'http://127.0.0.1:8011';

// ---------------- 输入加载（登记表 / RUN grammar，均复用既有实现） ----------------

function loadRunGrammar() {
  const text = readTextOrThrow(path.join(rootDir, SPEC_DOC), SPEC_DOC);
  const spec = parseSpecDoc(text);
  if (spec.errors.length) throw new Error(`${SPEC_DOC} 解析失败: ${spec.errors[0]}`);
  const run = spec.families.get('RUN');
  if (!run || !run.re) throw new Error(`${SPEC_DOC} 缺 RUN 族 grammar`);
  return run.re;
}

function loadRegistry() {
  const file = path.join(rootDir, TEST_CASES);
  const text = readTextOrThrow(file, TEST_CASES);
  const reg = parseRegistry(text, { kind: 'test-case-registry', file: TEST_CASES });
  const byId = new Map();
  for (const tc of Array.isArray(reg.doc.testCases) ? reg.doc.testCases : []) {
    if (tc && typeof tc.id === 'string') byId.set(tc.id, tc);
  }
  return byId;
}

function readTextOrThrow(file, label) {
  try { return readFileSync(file, 'utf8'); }
  catch (e) { throw new Error(`${label || file} 不可读: ${e.message}`); }
}

// ---------------- spec 头解析 → specMap / unregistered（Decision 3） ----------------

export function buildSpecContext(specFiles, { readFile = readFileSync, fileExists = existsSync } = {}) {
  const specMap = [];
  const unregistered = [];
  const errors = [];
  const seenTc = new Map();
  for (const rel of specFiles) {
    const abs = path.resolve(rootDir, rel);
    if (!fileExists(abs)) { errors.push(`spec 文件缺失: ${rel}`); continue; }
    let text;
    try { text = readFile(abs, 'utf8'); }
    catch (e) { errors.push(`spec 不可读: ${rel}: ${e.message}`); continue; }
    const h = parseFluxHeader(text);
    if (h.absent) { unregistered.push({ spec: rel, reason: 'no-header' }); continue; }
    if (h.dupKeys.length) { errors.push(`spec 头重复键: ${rel}: ${h.dupKeys.join(', ')}`); continue; }
    if (!h.tc || !Array.isArray(h.feat) || h.feat.length === 0) {
      errors.push(`spec 头不齐备（tc/feat 必须齐备）: ${rel}`);
      continue;
    }
    if (seenTc.has(h.tc)) { errors.push(`TC 在多个 spec 中重复: ${h.tc}（${seenTc.get(h.tc)} / ${rel}`); continue; }
    seenTc.set(h.tc, rel);
    specMap.push({ spec: rel, tc: h.tc, feat: h.feat.slice().sort() });
  }
  return { specMap, unregistered, errors };
}

// 纯校验：tc 已登记且 feat 与登记表集合相等（Decision 3）；违规返回 violation 列表。
export function validateSpecMap(specMap, registryById) {
  const violations = [];
  for (const m of specMap) {
    const entry = registryById.get(m.tc);
    if (!entry) { violations.push(`tc 未登记: ${m.tc}（${m.spec}）`); continue; }
    const regFeat = (Array.isArray(entry.features) ? entry.features : []).slice().sort();
    const a = m.feat.join(','), b = regFeat.join(',');
    if (a !== b) violations.push(`feat 漂移: ${m.tc}（spec: [${a}] / 登记表: [${b}]）`);
  }
  return violations;
}

// ---------------- RUN 目录离线校验（--check；self-test fixture 复用） ----------------

export function checkRunDir(input, { runIdRe, registryById, fileExists = existsSync } = {}) {
  const violations = [];
  const dirName = input.dirName;
  if (!runIdRe.test(dirName)) violations.push(`RUN-ID 语法坏（不符合 id-namespaces.md RUN grammar）: ${dirName}`);
  let results = null;
  if (input.resultsText === undefined || input.resultsText === null) {
    violations.push(`results.json 缺失: ${dirName}`);
  } else {
    try { results = JSON.parse(input.resultsText); }
    catch (e) { violations.push(`results.json 坏 JSON: ${dirName}: ${e.message}`); }
  }
  if (results !== null && typeof results !== 'object') violations.push(`results.json 顶层不是对象: ${dirName}`);
  if (!input.junitExists) violations.push(`junit.xml 缺失: ${dirName}`);
  const manifest = input.manifest;
  if (!manifest || typeof manifest !== 'object') {
    violations.push(`manifest.json 缺失或不是对象: ${dirName}`);
  } else {
    for (const f of MANIFEST_REQUIRED) if (manifest[f] === undefined) violations.push(`manifest 缺字段 ${f}: ${dirName}`);
    if (typeof manifest.runId === 'string' && manifest.runId !== dirName) violations.push(`manifest.runId 与目录名不一致: ${manifest.runId} != ${dirName}`);
    if (manifest.runId !== undefined && typeof manifest.runId === 'string' && !runIdRe.test(manifest.runId)) violations.push(`manifest.runId 语法坏: ${manifest.runId}`);
    if (manifest.specMap !== undefined) {
      if (!Array.isArray(manifest.specMap)) violations.push(`manifest.specMap 不是数组: ${dirName}`);
      else {
        const seen = new Set();
        for (const m of manifest.specMap) {
          if (!m || typeof m.spec !== 'string' || typeof m.tc !== 'string' || !Array.isArray(m.feat)) {
            violations.push(`manifest.specMap 条目形状错（需 {spec,tc,feat[]}）: ${dirName}`);
            continue;
          }
          if (seen.has(m.tc)) violations.push(`manifest.specMap TC 重复: ${m.tc}（${dirName}）`);
          seen.add(m.tc);
          if (!fileExists(path.resolve(rootDir, m.spec))) violations.push(`spec 文件缺失: ${m.spec}（${dirName}）`);
          for (const v of validateSpecMap([m], registryById)) violations.push(`${v}（${dirName}）`);
        }
      }
    }
    if (manifest.unregistered !== undefined && !Array.isArray(manifest.unregistered)) violations.push(`manifest.unregistered 不是数组: ${dirName}`);
  }
  const unreg = input.unregistered;
  if (unreg !== undefined) {
    if (!Array.isArray(unreg)) violations.push(`unregistered.json 不是数组: ${dirName}`);
    else {
      for (const u of unreg) {
        if (!u || typeof u.spec !== 'string' || typeof u.reason !== 'string') violations.push(`unregistered 条目形状错（需 {spec,reason}）: ${dirName}`);
      }
    }
  }
  return violations;
}

export function checkRunsRoot(runsRoot, { runIdRe, registryById, readFile = readFileSync, fileExists = existsSync } = {}) {
  if (!fileExists(runsRoot) || !statSync(runsRoot).isDirectory()) return { runs: 0, violations: [], ioErrors: [] };
  const ioErrors = [];
  const violations = [];
  let runs = 0;
  for (const name of readdirSync(runsRoot).sort()) {
    const dir = path.join(runsRoot, name);
    if (!statSync(dir).isDirectory()) continue;
    runs++;
    const read = (f) => { try { return readFile(path.join(dir, f), 'utf8'); } catch { return null; } };
    const manifestRaw = read('manifest.json');
    let manifest = null;
    if (manifestRaw !== null) { try { manifest = JSON.parse(manifestRaw); } catch { manifest = null; } }
    let unreg;
    const unregRaw = read('unregistered.json');
    if (unregRaw !== null) { try { unreg = JSON.parse(unregRaw); } catch { unreg = 'unparseable'; } }
    violations.push(...checkRunDir({
      dirName: name,
      resultsText: read('results.json'),
      junitExists: fileExists(path.join(dir, 'junit.xml')),
      manifest: manifest ?? (manifestRaw === null ? undefined : manifest),
      unregistered: unregRaw === null ? undefined : unreg,
    }, { runIdRe, registryById, fileExists }));
  }
  return { runs, violations, ioErrors };
}

// ---------------- 参数组装与 manifest（Decision 1/2） ----------------

export function buildReporterArgs(runDir) {
  return ['--reporter', `json=${path.join(runDir, 'results.json')},junit=${path.join(runDir, 'junit.xml')}`];
}

export function makeRunId(now = new Date(), slug) {
  const p = (n, w) => String(n).padStart(w, '0');
  const stamp = `${p(now.getUTCFullYear(), 4)}${p(now.getUTCMonth() + 1, 2)}${p(now.getUTCDate(), 2)}T${p(now.getUTCHours(), 2)}${p(now.getUTCMinutes(), 2)}${p(now.getUTCSeconds(), 2)}Z`;
  return slug ? `RUN-${stamp}-${slug}` : `RUN-${stamp}`;
}

export function slugify(name) {
  const s = String(name).replace(/\.flux-spec\.ts$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return s || null;
}

function gitInfo() {
  const run = (args) => {
    try {
      return execSyncShim(`git ${args}`, { cwd: rootDir, encoding: 'utf8' }).trim();
    } catch { return null; }
  };
  return { commit: run('rev-parse HEAD'), dirty: (run('status --porcelain') ?? '').length > 0 };
}
import { execSync as execSyncShim } from 'child_process';

// WI12：shard/retry 从 CLI 透传参数提取（--shard=… / --retries=…），无则 null；results.json 侧提示在后处理合并。
export function extractShardRetry(args) {
  let shard = null;
  let retry = null;
  for (const a of args) {
    let m = /^--shard=(.+)$/.exec(a);
    if (m) { shard = m[1]; continue; }
    m = /^--re(?:tries|try)=(.+)$/.exec(a);
    if (m) { const n = Number(m[1]); retry = Number.isFinite(n) ? { attempt: null, of: n } : m[1]; }
  }
  return { shard, retry };
}

// WI12：artifactHashes = results/junit 的 SHA-256 + videos 汇总（archive.json 存在时引用其条目，不重复计算）。
export function buildArtifactHashes(runDirAbs, { readFile = readFileSync, fileExists = existsSync } = {}) {
  const sha = (f) => {
    try { return { sha256: createHash('sha256').update(readFile(f)).digest('hex') }; } catch { return null; }
  };
  const out = {};
  for (const name of ['results.json', 'junit.xml']) out[name] = sha(path.join(runDirAbs, name));
  const archivePath = path.join(runDirAbs, 'videos', 'archive.json');
  if (fileExists(archivePath)) {
    try {
      const doc = JSON.parse(readFile(archivePath, 'utf8'));
      const files = [];
      for (const spec of Array.isArray(doc.specs) ? doc.specs : []) {
        for (const f of Array.isArray(spec.files) ? spec.files : []) {
          if (f && typeof f.path === 'string' && typeof f.sha256 === 'string') files.push({ path: f.path, sha256: f.sha256 });
        }
      }
      out.videos = { source: 'videos/archive.json', archive: sha(archivePath), files };
    } catch { out.videos = { source: 'videos/archive.json', error: 'archive.json 不可解析' }; }
  } else {
    out.videos = null;
  }
  return out;
}

function buildManifest({ runId, startedAt, specMap, unregistered, runDir, video = { enabled: false, keep: null } }) {
  const git = gitInfo();
  return {
    runId,
    startedAt,
    commit: git.commit,
    dirty: git.dirty,
    baseUrl: process.env.BASE_URL || DEFAULT_BASE_URL,
    toolVersions: {
      node: process.version,
      fluxTestSupport: 'nop-flux-test-support 2.0.0-SNAPSHOT（经 scripts/run-flux-test.sh 解包调用）',
      wrapper: 'tools/e2e-run.mjs (WI10)',
    },
    specMap,
    unregistered,
    artifacts: [
      { name: 'results.json', path: path.join(runDir, 'results.json') },
      { name: 'junit.xml', path: path.join(runDir, 'junit.xml') },
    ],
    video,
  };
}

// WI11：--video 透传（bare --video → CLI 开录屏；keep 策略是本仓归档器参数，不透传）。
// CLI 在 --video 开启时对所有 spec 落 video.json（artifacts.js）；keep=failure 由归档器
// 依据 results.json verdict 丢弃成功 spec 产物（review note 4："不落帧文件"按"不归档"执行）。
export function parseVideoFlag(args) {
  let video = null;
  const rest = [];
  for (const a of args) {
    if (a === '--video') { video = 'failure'; continue; }
    const m = /^--video=(keep-failure|keep-all)$/.exec(a);
    if (m) { video = m[1] === 'keep-all' ? 'all' : 'failure'; continue; }
    rest.push(a);
  }
  return { video, rest };
}

// ---------------- 真实执行（可注入 spawnFn 供自检透传用例） ----------------

export function runFluxTest(args, { spawnFn = spawn, cwd = rootDir } = {}) {
  return new Promise((resolve) => {
    const child = spawnFn('bash', [path.join(cwd, RUN_SCRIPT), ...args], { cwd, stdio: 'inherit' });
    child.on('error', (e) => resolve({ code: 2, error: e.message }));
    child.on('close', (code) => resolve({ code: code ?? 1 }));
  });
}

// ---------------- 主流程 ----------------

function usage() {
  console.error(`Usage:
  node tools/e2e-run.mjs --spec <path> [--dry-run] [--video[=keep-failure|keep-all]] [透传参数]
  node tools/e2e-run.mjs --dir <dir> [--dry-run] [--video[=keep-failure|keep-all]] [透传参数]
  node tools/e2e-run.mjs --check [runsRoot]
  node tools/e2e-run.mjs --self-test`);
}

function parseArgs(argv) {
  const out = { spec: null, dir: null, dryRun: false, selfTest: false, check: null, video: null, passThrough: [] };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--spec') out.spec = argv[++i];
    else if (a === '--dir') out.dir = argv[++i];
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--self-test') out.selfTest = true;
    else if (a === '--check') out.check = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : RUNS_ROOT;
    else rest.push(a);
  }
  const pv = parseVideoFlag(rest);
  out.video = pv.video;
  out.passThrough = pv.rest;
  return out;
}

function collectSpecFiles(opts) {
  if (opts.spec && opts.dir) return { error: '--spec 与 --dir 互斥' };
  if (opts.spec) {
    const rel = opts.spec.replace(/^\.\//, '');
    if (!existsSync(path.resolve(rootDir, rel))) return { error: `spec 文件不存在: ${rel}` };
    return { files: [rel] };
  }
  if (opts.dir) {
    const base = path.resolve(rootDir, opts.dir.replace(/^\.\//, ''));
    if (!existsSync(base)) return { error: `目录不存在: ${opts.dir}` };
    const files = [];
    const walk = (d) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) walk(path.join(d, e.name));
        else if (e.name.endsWith('.flux-spec.ts')) files.push(path.relative(rootDir, path.join(d, e.name)));
      }
    };
    walk(base);
    files.sort();
    return { files };
  }
  return { error: '必须提供 --spec 或 --dir' };
}

async function runWrapper(opts) {
  // 输入面（登记表 / grammar）——失败属包装器自身错误
  let runIdRe, registryById;
  try {
    runIdRe = loadRunGrammar();
    registryById = loadRegistry();
  } catch (e) {
    console.error(`[e2e-run] ${e.message}`);
    return 2;
  }

  const picked = collectSpecFiles(opts);
  if (picked.error) { console.error(`[e2e-run] ${picked.error}`); return 2; }

  const ctx = buildSpecContext(picked.files);
  if (ctx.errors.length) {
    for (const e of ctx.errors) console.error(`[e2e-run] ${e}`);
    return 2;
  }
  const specViolations = validateSpecMap(ctx.specMap, registryById);
  if (specViolations.length) {
    for (const v of specViolations) console.error(`[e2e-run] 结构违规: ${v}`);
    return 1;
  }

  const slug = opts.spec ? slugify(path.basename(opts.spec)) : slugify(path.basename(opts.dir.replace(/\/$/, '')));
  const runId = makeRunId(new Date(), slug);
  const runDir = path.join(rootDir, RUNS_ROOT, runId);
  const scriptArgs = [...opts.passThrough, ...(opts.video ? ['--video'] : []), ...(opts.spec ? ['--spec', opts.spec] : ['--dir', opts.dir]), ...buildReporterArgs(path.join(RUNS_ROOT, runId))];

  const manifest = buildManifest({ runId, startedAt: new Date().toISOString(), specMap: ctx.specMap, unregistered: ctx.unregistered, runDir: path.join(RUNS_ROOT, runId), video: { enabled: !!opts.video, keep: opts.video ?? null } });

  if (opts.dryRun) {
    console.log('[e2e-run] dry-run（不落盘）');
    console.log(`RUN-ID: ${runId}`);
    console.log(`run dir（将创建）: ${RUNS_ROOT}/${runId}/`);
    console.log(`command: bash ${RUN_SCRIPT} ${scriptArgs.join(' ')}`);
    console.log(`specMap（${ctx.specMap.length}）: ${JSON.stringify(ctx.specMap)}`);
    console.log(`unregistered（${ctx.unregistered.length}）: ${JSON.stringify(ctx.unregistered)}`);
  console.log(`video: ${JSON.stringify(manifest.video)}`);
    console.log(`manifest 预览: ${JSON.stringify(manifest, null, 2)}`);
    return 0;
  }

  const created = (() => { try { mkdirSync(runDir, { recursive: true }); return true; } catch (e) { console.error(`[e2e-run] RUN 目录创建失败: ${runDir}: ${e.message}`); return false; } })();
  if (!created) return 2;

  console.log(`[e2e-run] RUN-ID ${runId}`);
  const { code, error } = await runFluxTest(scriptArgs);
  if (error) { console.error(`[e2e-run] 启动失败: ${error}`); return 2; }
  if (code !== 0) {
    console.error(`[e2e-run] flux-test 退出码 ${code}（透传）`);
    // WI13：失败也是证据——results.json 已落盘时仍写 manifest/unregistered/report，
    // 如实记录失败 RUN（不掩盖透传退出码；证据落盘失败不改变退出码语义，仅告警）。
    try {
      finalizeEvidence({ runId, runDir, manifest, ctx, opts });
      console.error(`[e2e-run] 失败 RUN 的 manifest/unregistered/report 已落盘（如实记录失败证据）`);
    } catch (e) {
      console.error(`[e2e-run] 失败 RUN 证据落盘失败: ${e.message}`);
    }
    return code;
  }

  // 成功：消费 results.json，写 manifest + unregistered + report
  const collected = finalizeEvidence({ runId, runDir, manifest, ctx, opts });
  if (collected.violations.length) {
    for (const v of collected.violations) console.error(`[e2e-run] report 结构违规: ${v}`);
    return 1;
  }
  console.log(`[e2e-run] RUN ${runId} 完成: specMap ${ctx.specMap.length} · unregistered ${ctx.unregistered.length}`);

  // WI11：--video 开启时运行后自动归档（Decision 1：归档器只移动+校验+索引）
  if (opts.video) {
    const fromDir = process.env.FLUX_ARTIFACTS_DIR ? path.resolve(process.env.FLUX_ARTIFACTS_DIR) : runDir;
    const ar = archiveRun({ runDir, fromDir, keep: opts.video });
    if (ar.error) {
      console.error(`[e2e-run] 自动归档${ar.code === 1 ? '结构违规' : '失败'}: ${ar.error}`);
      return ar.code;
    }
    console.log(`[e2e-run] 自动归档完成: ${ar.archived} spec 归档, ${ar.discarded ?? 0} spec 丢弃（keep=${opts.video}）；索引 docs/generated/e2e-recordings/index.html`);
  }

  console.log(`[e2e-run] report.json/report.md 已生成（TC ${collected.data.summary.total} · failed ${collected.data.summary.failed}）`);
  return 0;
}

// 消费 results.json → 写 manifest/unregistered → 生成确定性 report（成功与失败 RUN 共用；WI13）。
// 抛错 = results.json 缺失/坏 JSON 等 IO 语义问题；report 结构违规通过返回值 .violations 上送。
function finalizeEvidence({ runId, runDir, manifest, ctx, opts }) {
  const resultsPath = path.join(runDir, 'results.json');
  if (!existsSync(resultsPath)) throw new Error('results.json 未产生（CLI reporter 未落盘）');
  const resultsDoc = JSON.parse(readFileSync(resultsPath, 'utf8'));
  // WI12：shard/retry 后处理合并（results.json 提示优先于 CLI 提取，均无则 null）+ artifactHashes
  const cliShardRetry = extractShardRetry(opts.passThrough);
  manifest.shard = resultsDoc && resultsDoc.shard !== undefined ? resultsDoc.shard : cliShardRetry.shard;
  manifest.retry = resultsDoc && (resultsDoc.retry ?? resultsDoc.retries) !== undefined ? (resultsDoc.retry ?? resultsDoc.retries) : cliShardRetry.retry;
  manifest.artifactHashes = buildArtifactHashes(runDir);
  writeFileSync(path.join(runDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(path.join(runDir, 'unregistered.json'), JSON.stringify(ctx.unregistered, null, 2) + '\n');
  const runDirRel = path.join(RUNS_ROOT, runId);
  const collected = collectReportData({
    runDirName: runId,
    runDirRel,
    manifestText: readFileSync(path.join(runDir, 'manifest.json'), 'utf8'),
    resultsText: readFileSync(resultsPath, 'utf8'),
    unregisteredText: readFileSync(path.join(runDir, 'unregistered.json'), 'utf8'),
    archiveText: (() => { try { return readFileSync(path.join(runDir, 'videos', 'archive.json'), 'utf8'); } catch { return null; } })(),
    tcRegistryText: readFileSync(path.join(rootDir, TEST_CASES), 'utf8'),
    caseDocs: collectCaseDocs({ readOpt: (f) => { try { return readFileSync(f, 'utf8'); } catch { return null; } }, fileExists: existsSync }),
  });
  if (!collected.violations.length) generateReportFiles(runDir, runDirRel, collected);
  return collected;
}

function runCheck(opts) {
  const runsRoot = path.isAbsolute(opts.check) ? opts.check : path.join(rootDir, opts.check);
  let runIdRe, registryById;
  try {
    runIdRe = loadRunGrammar();
    registryById = loadRegistry();
  } catch (e) {
    console.error(`[e2e-evidence] ${e.message}`);
    return 2;
  }
  let out;
  try { out = checkRunsRoot(runsRoot, { runIdRe, registryById }); }
  catch (e) { console.error(`[e2e-evidence] IO 错误: ${e.message}`); return 2; }
  if (out.runs === 0) { console.log(`[e2e-evidence] 0 runs（${opts.check} 不存在或为空）— 合法，未产生 RUN 证据`); return 0; }
  if (out.violations.length) {
    for (const v of out.violations) console.error(`[e2e-evidence] 结构违规: ${v}`);
    console.error(`[e2e-evidence] FAIL: ${out.runs} runs, ${out.violations.length} 违规`);
    return 1;
  }
  console.log(`[e2e-evidence] OK: ${out.runs} runs 全部通过契约校验`);
  return 0;
}

// ---------------- 自检（fixture 驱动，不跑真实测试、不写仓库文件） ----------------

function selfTest() {
  const runIdRe = /^RUN-\d{8}T\d{6}Z(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?$/;
  const reg = new Map([
    ['TC-SAL-0001', { id: 'TC-SAL-0001', features: ['SAL-RETURN-005'] }],
    ['TC-FIN-0002', { id: 'TC-FIN-0002', features: ['FIN-RECON-003'] }],
  ]);
  const greenSpec = (tc, feat) => `// feat: [${feat.join(', ')}]\n// tc: ${tc}\nimport { test } from 'x';\n`;
  const existsSet = new Set();
  const readFileFake = (f) => {
    const key = String(f);
    if (!existsSet.has(key)) throw new Error('not found');
    return existsSet.get(key);
  };
  existsSet.add('/g/a.flux-spec.ts'); // placeholder; existence via key only
  const resultsJson = JSON.stringify({ runId: 'RUN-20261222T090000Z-sal-return', startedAt: '2026-12-22T09:00:00Z', passed: 1, failed: 0, total: 1, exitCode: 0, results: [] });
  const greenManifest = {
    runId: 'RUN-20261222T090000Z-sal-return', startedAt: '2026-12-22T09:00:00Z', commit: 'abc', dirty: false,
    baseUrl: DEFAULT_BASE_URL, toolVersions: { node: 'v22' }, specMap: [{ spec: 'tests/e2e/flux/sal-return.action.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-RETURN-005'] }],
    unregistered: [], artifacts: [], shard: null, retry: null, artifactHashes: { 'results.json': { sha256: 'x' }, 'junit.xml': null, videos: null },
  };
  existsSet.add('spec:tests/e2e/flux/sal-return.action.flux-spec.ts');
  const fe = (f) => String(f).endsWith('sal-return.action.flux-spec.ts');
  const green = checkRunDir({
    dirName: 'RUN-20261222T090000Z-sal-return',
    resultsText: resultsJson,
    junitExists: true,
    manifest: greenManifest,
    unregistered: [],
  }, { runIdRe, registryById: reg, fileExists: fe });
  const cases = [];
  const expect = (label, violations, mustContain) => {
    const caught = violations.length > 0 && (!mustContain || violations.some((v) => v.includes(mustContain)));
    cases.push({ label, caught, violations });
  };

  cases.push({ label: '绿色 fixture 零误报', caught: green.length === 0, violations: green });

  const badJson = checkRunDir({ dirName: 'RUN-20261222T090000Z', resultsText: '{oops', junitExists: true, manifest: greenManifest }, { runIdRe, registryById: reg, fileExists: fe });
  expect('results.json 坏 JSON', badJson, '坏 JSON');

  const noResults = checkRunDir({ dirName: 'RUN-20261222T090000Z', resultsText: undefined, junitExists: true, manifest: greenManifest }, { runIdRe, registryById: reg, fileExists: fe });
  expect('results.json 缺失', noResults, 'results.json 缺失');

  const missingField = checkRunDir({ dirName: 'RUN-20261222T090000Z-sal-return', resultsText: resultsJson, junitExists: true, manifest: { ...greenManifest, commit: undefined } }, { runIdRe, registryById: reg, fileExists: fe });
  expect('manifest 缺字段', missingField, 'manifest 缺字段 commit');

  const badRunId = checkRunDir({ dirName: 'RUN-bad', resultsText: resultsJson, junitExists: true, manifest: greenManifest }, { runIdRe, registryById: reg, fileExists: fe });
  expect('RUN-ID 语法坏', badRunId, 'RUN-ID 语法坏');

  const tcUnreg = checkRunDir({ dirName: 'RUN-20261222T090000Z-sal-return', resultsText: resultsJson, junitExists: true, manifest: { ...greenManifest, specMap: [{ spec: 'tests/e2e/flux/sal-return.action.flux-spec.ts', tc: 'TC-XXX-9999', feat: ['SAL-RETURN-005'] }] } }, { runIdRe, registryById: reg, fileExists: fe });
  expect('tc 未登记', tcUnreg, 'tc 未登记');

  const featDrift = checkRunDir({ dirName: 'RUN-20261222T090000Z-sal-return', resultsText: resultsJson, junitExists: true, manifest: { ...greenManifest, specMap: [{ spec: 'tests/e2e/flux/sal-return.action.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-RETURN-001'] }] } }, { runIdRe, registryById: reg, fileExists: fe });
  expect('feat 漂移', featDrift, 'feat 漂移');

  const specMissing = checkRunDir({ dirName: 'RUN-20261222T090000Z-sal-return', resultsText: resultsJson, junitExists: true, manifest: { ...greenManifest, specMap: [{ spec: 'tests/e2e/flux/gone.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-RETURN-005'] }] } }, { runIdRe, registryById: reg, fileExists: fe });
  expect('spec 文件缺失', specMissing, 'spec 文件缺失');

  const unregType = checkRunDir({ dirName: 'RUN-20261222T090000Z-sal-return', resultsText: resultsJson, junitExists: true, manifest: greenManifest, unregistered: 'nope' }, { runIdRe, registryById: reg, fileExists: fe });
  expect('unregistered 类型错', unregType, 'unregistered.json 不是数组');

  const dupTc = checkRunDir({ dirName: 'RUN-20261222T090000Z-sal-return', resultsText: resultsJson, junitExists: true, manifest: { ...greenManifest, specMap: [greenManifest.specMap[0], greenManifest.specMap[0]] } }, { runIdRe, registryById: reg, fileExists: fe });
  expect('重复 RUN 内 TC', dupTc, 'TC 重复');

  const runIdMismatch = checkRunDir({ dirName: 'RUN-20261222T090000Z-sal-return', resultsText: resultsJson, junitExists: true, manifest: { ...greenManifest, runId: 'RUN-20261222T090001Z-other' } }, { runIdRe, registryById: reg, fileExists: fe });
  expect('runId 与目录名不一致（重复 RUN-ID 类）', runIdMismatch, '与目录名不一致');

  const noJunit = checkRunDir({ dirName: 'RUN-20261222T090000Z-sal-return', resultsText: resultsJson, junitExists: false, manifest: greenManifest }, { runIdRe, registryById: reg, fileExists: fe });
  expect('junit.xml 缺失', noJunit, 'junit.xml 缺失');

  // 12) 目录创建失败（真实文件系统：父路径是文件）
  const tmp = path.join(rootDir, '_tmp', 'e2e-run-self-test-blocker');
  try { mkdirSync(path.dirname(tmp), { recursive: true }); writeFileSync(tmp, 'x'); } catch { /* pre-existing */ }
  let mkdirCaught = false;
  try { mkdirSync(path.join(tmp, 'RUN-x'), { recursive: true }); }
  catch { mkdirCaught = true; }
  cases.push({ label: '目录创建失败', caught: mkdirCaught });
  try { unlinkSync(tmp); } catch { /* keep */ }

  // 13) 退出码透传（注入 spawnFn 返回 3）
  const fakeSpawn = () => {
    const c = { on: (ev, fn) => { if (ev === 'close') setImmediate(() => fn(3)); } };
    return c;
  };
  const passthroughPromise = runFluxTest(['--self-test-fake'], { spawnFn: fakeSpawn }).then((r) => r.code === 3);

  // 14) specMap 头解析：无头 spec 入 unregistered（Decision 3）
  const ctx = buildSpecContext(['tests/e2e/flux/no-header.flux-spec.ts', 'tests/e2e/flux/headed.flux-spec.ts'], {
    fileExists: () => true,
    readFile: (f) => String(f).includes('headed') ? greenSpec('TC-SAL-0001', ['SAL-RETURN-005']) : 'import { test } from "x";\n',
  });
  const unregOk = ctx.unregistered.length === 1 && ctx.unregistered[0].reason === 'no-header' && ctx.specMap.length === 1;
  cases.push({ label: '无头 spec 显式列 unregistered', caught: unregOk });

  // 15) WI11 --video 透传组装（parseVideoFlag 纯函数）
  const pv1 = parseVideoFlag(['--headful', '--video', '--spec', 'x']);
  const pv2 = parseVideoFlag(['--video=keep-all']);
  const pv3 = parseVideoFlag(['--video=keep-failure']);
  const pv4 = parseVideoFlag(['--no-video']);
  cases.push({ label: '--video 裸旗提取为 keep=failure 且其余透传', caught: pv1.video === 'failure' && JSON.stringify(pv1.rest) === JSON.stringify(['--headful', '--spec', 'x']) });
  cases.push({ label: '--video=keep-all → keep=all', caught: pv2.video === 'all' && pv2.rest.length === 0 });
  cases.push({ label: '--video=keep-failure → keep=failure', caught: pv3.video === 'failure' });
  cases.push({ label: '非 --video 旗不动', caught: pv4.video === null && pv4.rest[0] === '--no-video' });

  // 16) WI12 shard/retry CLI 提取与缺省 null
  const sr1 = extractShardRetry(['--shard=2/4', '--retries=3']);
  const sr2 = extractShardRetry(['--headful']);
  cases.push({ label: 'WI12 --shard/--retries 提取', caught: sr1.shard === '2/4' && sr1.retry && sr1.retry.of === 3 });
  cases.push({ label: 'WI12 shard/retry 缺省 null', caught: sr2.shard === null && sr2.retry === null });

  // 17) WI12 artifactHashes：results 存在得 sha256，videos 缺失为 null（真实文件系统 _tmp fixture）
  {
    const tmpHashDir = path.join(rootDir, '_tmp', 'e2e-run-self-test-hashes');
    mkdirSync(tmpHashDir, { recursive: true });
    writeFileSync(path.join(tmpHashDir, 'results.json'), '{}');
    const hashes = buildArtifactHashes(tmpHashDir);
    cases.push({ label: 'WI12 artifactHashes results sha256 + videos null', caught: !!hashes['results.json'] && /^([a-f0-9]{64})$/.test(hashes['results.json'].sha256) && hashes['junit.xml'] === null && hashes.videos === null });
  }

  // 同步项先判（含透传的异步项在下一轮判定）
  let failed = 0;
  const report = () => {
    for (const c of cases) {
      const okNow = typeof c.caught === 'boolean' ? c.caught : false;
      if (!okNow) { failed++; console.error(`[self-test] FAIL: ${c.label}`, c.violations || ''); }
      else if (c.violations) console.log(`[self-test] ok: ${c.label}`);
    }
  };
  report();
  return { failed, passthroughPromise };
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const opts = parseArgs(process.argv.slice(2));
  let p;
  if (opts.selfTest) p = Promise.resolve(selfTest()).then(async ({ failed, passthroughPromise }) => {
    const ok = await passthroughPromise;
    if (!ok) { failed++; console.error('[self-test] FAIL: 退出码透传（3→3）'); }
    else console.log('[self-test] ok: 退出码透传（3→3）');
    if (failed) { console.error(`[self-test] FAIL: ${failed} 项未通过`); process.exit(1); }
    console.log('[self-test] OK：绿色 fixture 零误报 + 故障注入逐类精确抓出');
    process.exit(0);
  });
  else if (opts.check) p = Promise.resolve(runCheck(opts));
  else if (opts.spec || opts.dir || opts.dryRun) p = runWrapper(opts);
  else { usage(); p = Promise.resolve(2); }
  p.then((code) => process.exit(code)).catch((e) => { console.error(`[e2e-run] 工具错误: ${e.message}`); process.exit(2); });
}
