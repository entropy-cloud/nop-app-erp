#!/usr/bin/env node
// check-feature-coverage.mjs — WI-F4 特性覆盖三向对账（登记表 ↔ 实现 featId ↔ 测试标注）。
//
// Plan: docs/plans/2026-12-20-4-wi-f4-feature-coverage.md Phase 2
// Spec: docs/architecture/feature-coverage.md
// Usage:
//   node tools/check-feature-coverage.mjs                    # 校验 + 生成/覆写 docs/generated/feature-coverage.json + 人读报告
//   node tools/check-feature-coverage.mjs --check            # 重算 + 与磁盘 diff（手编辑检测）
//   node tools/check-feature-coverage.mjs --self-test        # 9 类故障注入自检（内嵌 fixture，不落盘）
//
// 三侧输入面（成文于 docs/architecture/feature-coverage.md §1）：
//   登记表侧：docs/requirements/features/*.features.yaml（20 表全解析，id/status；schema 越界 = 不可解析输入）
//   实现侧：手维护 xbiz feat:featId csv 自扫（扫描面与 check-feat-annotations.mjs 一致，仅 src/main/resources，
//           排除 _ 前缀生成文件；target/ 镜像天然不在 src/main 扫描面）
//   测试侧：消费生成物 docs/generated/test-index.json（unitTests[].tc + fluxSpecs[].tc/feat），不重扫测试源——
//           新鲜度由既有 npm run check:test-index 门禁保证；缺失/不可解析 → 报错非零退出。
// 集合运算：per 模块 per 特性四级分类 full/impl-only/test-only/none + 孤儿集合（impl/test 各一面，含 id 格式兜底）
//           + 模块 × 特性 × 测试数矩阵（specCount = 归属本模块的 TC 数）。
// 退出码：结构性违规（孤儿 / id 格式坏 / 输入不可解析）= 1；纯覆盖缺口 report-only = 0；操作性失败 = 2。
// 零新增依赖（node 内置；xbiz 标注提取复用 check-feat-annotations.mjs；登记表只做 id/status 受限解析）。

import { readFile, readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { extractAnnotations, MODULE_DIRS } from './check-feat-annotations.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');
const FEATURES_DIR = 'docs/requirements/features';
const TEST_INDEX_REL = 'docs/generated/test-index.json';
const OUT_REL = 'docs/generated/feature-coverage.json';
const ID_RE = /^([A-Z0-9]+)-([A-Z][A-Z0-9_]*(?:_[A-Z][A-Z0-9_]*)?)-(\d{3})$/;
const TC_RE = /^TC-([A-Z0-9]+)-\d{4}$/;
const GENERATED_HEADER = 'DO NOT EDIT — 生成物，手编辑将被 --check 拒绝。再生成：node tools/check-feature-coverage.mjs（spec 见 docs/architecture/feature-coverage.md）';
const REG_ID_RE = /^[A-Z0-9]+-[A-Z][A-Z0-9_]*(?:_[A-Z][A-Z0-9_]*)*-\d{3}$/;

// ---------------- 输入面读取 ----------------

class YamlError extends Error {}
class InputError extends Error {}   // 输入面坏（登记表 schema 越界 / test-index 缺失或坏 JSON）→ 结构性违规 exit 1

// 登记表受限解析（只取 id/status 两字段；schema 越界 = 不可解析输入抛错，exit 1）。
// 不复用 check-feature-registry.mjs —— 该脚本 import 即执行 scan()（无 invokedDirectly 守卫），
// 且其全量 schema 校验属 WI-F1 门禁，本工具只在集合运算层消费其结论。
export function parseRegistries(texts) {
  const out = {};
  for (const [mod, text] of Object.entries(texts)) {
    const ids = new Map();
    let cur = null;
    let sawModule = false;
    const file = `${FEATURES_DIR}/${mod}.features.yaml`;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const lineNo = i + 1;
      const noComment = lines[i].replace(/(^|\s)#.*$/, (m, p1) => (p1 ? ' ' : ''));
      if (!noComment.trim() || /^\s*#/.test(noComment)) continue;
      let m;
      if ((m = noComment.match(/^module:\s*(\S+)\s*$/))) { sawModule = true; continue; }
      if (/^(schema|tombstones|aliases):/.test(noComment)) continue; // 信封保留键（docs/architecture/registry-schema.md）；本工具只消费 id/status
      if (/^features:\s*$/.test(noComment)) continue;
      if ((m = noComment.match(/^ {2}- id:\s*(\S+)\s*$/))) {
        if (!REG_ID_RE.test(m[1])) throw new YamlError(`${file}:${lineNo} id "${m[1]}" 不符合 <MOD>-<FEATURE>-<NNN> 格式`);
        cur = m[1];
        ids.set(cur, null);
        continue;
      }
      if ((m = noComment.match(/^ {4}status:\s*(\S+)\s*$/))) {
        if (!cur) throw new YamlError(`${file}:${lineNo} status 出现在 feature 之外`);
        ids.set(cur, m[1]);
        continue;
      }
      if (/^ {4}[\w-]+:\s*(.*\S)?\s*$/.test(noComment) || /^ {6,}\S/.test(noComment)) continue; // title/owner-doc/acceptance/块等不在对账面
      throw new YamlError(`${file}:${lineNo} 无法解析的行: ${lines[i].trim()}`);
    }
    if (!sawModule) throw new YamlError(`${file}: 缺少顶层 module 键`);
    out[mod] = ids;
  }
  return out;
}

// 实现侧 xbiz 扫描面（与 check-feat-annotations.mjs MODULE_DIRS 同口径，排除 _ 前缀文件）。
async function listXbiz(relModelDir) {
  const out = [];
  let entities;
  try { entities = await readdir(path.join(rootDir, relModelDir)); }
  catch { return out; }
  for (const ent of entities.sort()) {
    let files;
    try { files = await readdir(path.join(rootDir, relModelDir, ent)); }
    catch { continue; }
    for (const f of files.filter((x) => x.endsWith('.xbiz')).sort()) {
      if (!f.startsWith('_')) out.push(`${relModelDir}/${ent}/${f}`);
    }
  }
  return out;
}

// 实现侧标注：id → 锚点文件集合（仅统计手维护面）。
export async function scanImplAnnotations(mod) {
  const relModelDir = MODULE_DIRS[mod];
  const map = new Map(); // id -> Set<relFile>
  const errors = [];
  for (const rel of await listXbiz(relModelDir)) {
    let text;
    try { text = await readFile(path.join(rootDir, rel), 'utf8'); }
    catch { errors.push(`${rel} 文件不可读`); continue; }
    const { errors: fileErrors, anns } = extractAnnotations(text, rel);
    for (const e of fileErrors) errors.push(`[impl-scan] ${e}`);
    for (const a of anns) {
      if (!map.has(a.id)) map.set(a.id, new Set());
      map.get(a.id).add(rel);
    }
  }
  return { map, errors };
}

// 测试侧输入面：解析 test-index.json → { byId: Map<id, Set<TC>>, tcMod: (tc)=>mod|null, fluxSpecs, unitTests }。
// 缺失 / 不可解析 JSON → 抛错（exit 1，依赖生成物先行）。
export function parseTestIndex(rawText) {
  if (rawText == null) throw new Error(`${TEST_INDEX_REL} 缺失——先运行 node tools/gen-test-index.mjs 生成测试索引`);
  let doc;
  try { doc = JSON.parse(rawText); }
  catch (e) { throw new Error(`${TEST_INDEX_REL} 不可解析 JSON: ${e.message}`); }
  if (!doc || !Array.isArray(doc.fluxSpecs) || !Array.isArray(doc.unitTests)) {
    throw new Error(`${TEST_INDEX_REL} schema 非法（缺 fluxSpecs/unitTests 数组）`);
  }
  const byId = new Map();
  const add = (id, tc) => { if (!byId.has(id)) byId.set(id, new Set()); byId.get(id).add(tc); };
  for (const s of doc.fluxSpecs) for (const f of s.feat || []) add(f, s.tc);
  for (const u of doc.unitTests) for (const f of u.feat || []) add(f, u.tc);
  const flux = doc.fluxSpecs.map((s) => ({ tc: s.tc, feat: s.feat || [] }));
  const unit = doc.unitTests.map((u) => ({ tc: u.tc, feat: u.feat || [] }));
  return { byId, flux, unit, fluxCount: doc.fluxSpecs.length, unitCount: doc.unitTests.length };
}

// TC 归属模块：TC-<MOD>-<NNNN> 前缀小写化；非法 TC 格式返回 null。
export function tcMod(tc) {
  const m = String(tc).match(TC_RE);
  return m ? m[1].toLowerCase() : null;
}

// ---------------- 三向集合运算（纯函数，self-test 注入面） ----------------

// registries: { mod: Map<id,status> }; impl: { mod: Map<id,Set<file>> }; tests: { byId: Map<id,Set<TC>> }
export function reconcile(registries, impl, tests) {
  const violations = [];
  const modules = {};
  const gaps = [];
  const coverage = { 'full': 0, 'impl-only': 0, 'test-only': 0, 'none': 0 };
  let featCount = 0;
  const orphanImplTotal = { count: 0 };
  const orphanTestTotal = { count: 0 };

  // 报告投影面保持 impl 四模块（MODULE_DIRS，不改变 WI-F4 范围）；孤儿判定对全登记表面
  // （WI7 协议：测试可引用任何已登记特性）。
  const mods = Object.keys(MODULE_DIRS).sort();
  // 全局 id → 模块登记索引（登记 id 全局唯一由 WI-F1 校验器保证；此处按登记模块归属）
  const registeredMods = new Map();
  for (const mod of Object.keys(registries).sort()) for (const id of registries[mod].keys()) registeredMods.set(id, mod);

  for (const mod of mods) {
    const reg = registries[mod] || new Map(); // fixture/self-test 可能只装部分模块
    const implMap = impl[mod] || new Map();
    const orphanImplIds = [];
    const orphanTestIds = [];
    const features = [];

    // 孤儿与格式兜底：实现侧引用
    for (const id of [...implMap.keys()].sort()) {
      if (!ID_RE.test(id)) { violations.push(`实现侧 id "${id}" 不符合 <MOD>-<FEATURE>-<NNN> 格式（${[...implMap.get(id)].join(', ')}）`); continue; }
      if (!registeredMods.has(id)) { orphanImplIds.push(id); violations.push(`实现侧引用 id "${id}" 不存在于登记表（孤儿 impl id）`); }
    }
    // 孤儿与格式兜底：测试侧引用
    for (const id of [...tests.byId.keys()].sort()) {
      if (!ID_RE.test(id)) { violations.push(`测试侧 feat id "${id}" 不符合 <MOD>-<FEATURE>-<NNN> 格式`); continue; }
      if (!registeredMods.has(id)) { orphanTestIds.push(id); violations.push(`测试侧引用 id "${id}" 不存在于登记表（孤儿 test id）`); }
    }

    // 登记特性对账（deprecated 豁免：append-only 保留，不产生缺口）
    for (const [id, status] of [...reg.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1)) {
      if (status === 'deprecated') continue;
      featCount++;
      const implFiles = [...(implMap.get(id) || [])].sort();
      const testTcs = [...(tests.byId.get(id) || [])].sort();
      const hasImpl = implFiles.length > 0;
      const hasTest = testTcs.length > 0;
      const cov = hasImpl && hasTest ? 'full' : hasImpl ? 'impl-only' : hasTest ? 'test-only' : 'none';
      coverage[cov]++;
      if (cov === 'none') gaps.push(id);
      features.push({ id, status, impl: implFiles, tests: testTcs, coverage: cov });
    }

    // 矩阵：归属本模块的 spec 数（fluxSpecs + unitTests 各 1 条 spec，TC-<MOD> 前缀归属；
    // 一条 spec 标注多个 feat id 时仍计 1 —— 对齐 roadmap 验收口径 SAL 9 / INV 12 / FIN 24 = 45 flux specs）
    let specCount = 0;
    for (const s of tests.flux) if (tcMod(s.tc) === mod) specCount++;
    for (const u of tests.unit) if (tcMod(u.tc) === mod) specCount++;
    modules[mod] = {
      features,
      orphanImplIds: orphanImplIds.sort(),
      orphanTestIds: orphanTestIds.sort(),
      specCount,
    };
    orphanImplTotal.count += orphanImplIds.length;
    orphanTestTotal.count += orphanTestIds.length;
  }

  gaps.sort();
  return {
    report: {
      _generated: GENERATED_HEADER,
      modules,
      gaps,
      summary: {
        modules: mods.length,
        features: featCount,
        coverage,
        orphanImpl: orphanImplTotal.count,
        orphanTest: orphanTestTotal.count,
        fluxSpecs: tests.fluxCount,
        unitTests: tests.unitCount,
      },
    },
    violations,
  };
}

export function renderJson(report) {
  return JSON.stringify(report, null, 2) + '\n';
}

// --check 核心：重算文本与磁盘文本精确 diff；返回差异描述列表（空 = 一致）。
export function diffDisk(computedText, diskText) {
  if (diskText == null) return [`${OUT_REL} 不存在（先运行缺省模式生成）`];
  if (computedText === diskText) return [];
  const a = computedText.split('\n');
  const b = diskText.split('\n');
  const diffs = [];
  for (let i = 0; i < Math.max(a.length, b.length) && diffs.length < 20; i++) {
    if (a[i] !== b[i]) diffs.push(`DRIFT 行 ${i + 1}: 磁盘 "${b[i] ?? ''}" ≠ 重算 "${a[i] ?? ''}"`);
  }
  return diffs;
}

// ---------------- 模式入口 ----------------

async function loadInputs() {
  const { readdir } = await import('fs/promises');
  // 登记表侧读取全部 *.features.yaml（WI7 协议允许测试引用任何已登记特性；
  // impl 扫描面仍只覆盖 MODULE_DIRS 四模块，不改变 WI-F1/F2 范围）。
  const texts = {};
  for (const name of (await readdir(path.join(rootDir, FEATURES_DIR))).filter((n) => n.endsWith('.features.yaml')).sort()) {
    texts[name.replace(/\.features\.yaml$/, '')] = await readFile(path.join(rootDir, FEATURES_DIR, name), 'utf8');
  }
  let registries;
  try { registries = parseRegistries(texts); }
  catch (e) { throw new InputError(e.message); }
  const impl = {};
  const implErrors = [];
  for (const mod of Object.keys(MODULE_DIRS)) {
    const { map, errors } = await scanImplAnnotations(mod);
    impl[mod] = map;
    implErrors.push(...errors);
  }
  let testRaw;
  try { testRaw = await readFile(path.join(rootDir, TEST_INDEX_REL), 'utf8'); }
  catch { testRaw = null; }
  let tests;
  try { tests = parseTestIndex(testRaw); }
  catch (e) { throw new InputError(e.message); } // 缺失/不可解析 → 结构性违规 exit 1（依赖生成物先行）
  return { registries, impl, tests, implErrors };
}

function printHumanReport(report) {
  console.log('缺口清单（coverage: none，移交业务排期）：');
  if (report.gaps.length === 0) console.log('  （无）');
  for (const id of report.gaps) console.log(`  - ${id}`);
  console.log('覆盖率矩阵（模块 × 特性 × 测试数）：');
  for (const [mod, m] of Object.entries(report.modules)) {
    const byCov = { full: 0, 'impl-only': 0, 'test-only': 0, none: 0 };
    for (const f of m.features) byCov[f.coverage]++;
    console.log(`  ${mod}: features=${m.features.length} full=${byCov.full} impl-only=${byCov['impl-only']} test-only=${byCov['test-only']} none=${byCov.none} specCount=${m.specCount} orphanImpl=${m.orphanImplIds.length} orphanTest=${m.orphanTestIds.length}`);
  }
  console.log(`summary: ${JSON.stringify(report.summary)}`);
}

async function runDefault() {
  let inputs;
  try { inputs = await loadInputs(); }
  catch (e) { if (e instanceof InputError) { console.error(e.message); process.exit(1); } throw e; }
  const { registries, impl, tests, implErrors } = inputs;
  if (implErrors.length) { for (const e of implErrors) console.error(e); process.exit(1); }
  const { report, violations } = reconcile(registries, impl, tests);
  if (violations.length) { for (const v of violations) console.error(v); process.exit(1); }
  const text = renderJson(report);
  await writeFile(path.join(rootDir, OUT_REL), text);
  printHumanReport(report);
  console.log(`[check-feature-coverage] OK（缺口 report-only，已写入 ${OUT_REL}）`);
}

async function runCheck() {
  let inputs;
  try { inputs = await loadInputs(); }
  catch (e) { if (e instanceof InputError) { console.error(e.message); process.exit(1); } throw e; }
  const { registries, impl, tests, implErrors } = inputs;
  if (implErrors.length) { for (const e of implErrors) console.error(e); process.exit(1); }
  const { report, violations } = reconcile(registries, impl, tests);
  if (violations.length) { for (const v of violations) console.error(v); process.exit(1); }
  let diskText;
  try { diskText = await readFile(path.join(rootDir, OUT_REL), 'utf8'); }
  catch { diskText = null; }
  const diffs = diffDisk(renderJson(report), diskText);
  if (diffs.length) { for (const d of diffs) console.error(d); process.exit(1); }
  console.log(`[check-feature-coverage] OK：与磁盘 ${OUT_REL} 逐字节一致`);
}

async function writeFile(abs, text) {
  const { writeFile: wf } = await import('fs/promises');
  await wf(abs, text, 'utf8');
}

// ---------------- --self-test（9 类故障注入，内嵌 fixture，不落盘） ----------------

export async function selfTest() {
  const assert = (cond, msg) => { if (!cond) { console.error(`[self-test] FAIL ${msg}`); process.exitCode = 1; } };
  const regText = (mod, rows) => `module: ${mod}\nfeatures:\n${rows.map((r) => `  - id: ${r.id}\n    title: t\n    status: ${r.status}\n    owner-doc: d\n    acceptance: a\n`).join('')}`;
  const mkReg = (rows) => parseRegistries({ sal: regText('sal', rows) });
  const mkImpl = (entries) => ({ sal: new Map(entries.map(([id, files]) => [id, new Set(files)])) });
  const mkTests = (pairs, specs) => {
    const t = { byId: new Map(pairs.map(([id, tcs]) => [id, new Set(tcs)])), flux: [], unit: [], fluxCount: 0, unitCount: 0 };
    for (const s of specs || pairs.flatMap(([id, tcs]) => tcs.map((tc) => ({ tc, feat: [id] })))) { t.flux.push(s); t.fluxCount++; }
    return t;
  };

  const GREEN_REG = [{ id: 'SAL-ORDER-002', status: 'proposed' }, { id: 'SAL-STATE-006', status: 'accepted' }, { id: 'SAL-DEP-099', status: 'deprecated' }];
  const GREEN_IMPL = [['SAL-ORDER-002', ['x/ErpSalOrder.xbiz']], ['SAL-STATE-006', ['x/ErpSalOrder.xbiz']]];
  const GREEN_TESTS = [['SAL-ORDER-002', ['TC-SAL-0001']], ['SAL-STATE-006', ['TC-SAL-0002']]];

  // 绿色 fixture：零误报 + deprecated 豁免（SAL-DEP-099 不在 features / gaps）
  {
    const { report, violations } = reconcile(mkReg(GREEN_REG), mkImpl(GREEN_IMPL), mkTests(GREEN_TESTS));
    assert(violations.length === 0, '绿色 fixture 应零违规: ' + JSON.stringify(violations));
    assert(report.modules.sal.features.length === 2, 'deprecated 行应豁免（features 应 2 行）');
    assert(!report.gaps.includes('SAL-DEP-099'), 'deprecated 行不应入 gaps');
    assert(report.summary.coverage.full === 2, `full 应 2: ${JSON.stringify(report.summary.coverage)}`);
  }

  // (1) 实现侧孤儿 id
  {
    const { violations } = reconcile(mkReg(GREEN_REG), mkImpl([...GREEN_IMPL, ['SAL-GHOST-999', ['x/ErpGhost.xbiz']]]), mkTests(GREEN_TESTS));
    assert(violations.some((v) => v.includes('孤儿 impl id') && v.includes('SAL-GHOST-999')), '(1) 实现孤儿应被抓: ' + JSON.stringify(violations));
  }
  // (2) 测试侧孤儿 feat id
  {
    const { violations } = reconcile(mkReg(GREEN_REG), mkImpl(GREEN_IMPL), mkTests([...GREEN_TESTS, ['SAL-PHANTOM-998', ['TC-SAL-0009']]]));
    assert(violations.some((v) => v.includes('孤儿 test id') && v.includes('SAL-PHANTOM-998')), '(2) 测试孤儿应被抓: ' + JSON.stringify(violations));
  }
  // (3) 实现 id 格式坏（小写）
  {
    const { violations } = reconcile(mkReg(GREEN_REG), mkImpl([...GREEN_IMPL, ['sal-order-002', ['x/ErpSalOrder.xbiz']]]), mkTests(GREEN_TESTS));
    assert(violations.some((v) => v.includes('不符合 <MOD>-<FEATURE>-<NNN> 格式') && v.includes('sal-order-002')), '(3) 实现坏格式应被抓: ' + JSON.stringify(violations));
  }
  // (4) 测试 feat id 格式坏（段数错）
  {
    const { violations } = reconcile(mkReg(GREEN_REG), mkImpl(GREEN_IMPL), mkTests([...GREEN_TESTS, ['SAL-BAD', ['TC-SAL-0008']]]));
    assert(violations.some((v) => v.includes('不符合 <MOD>-<FEATURE>-<NNN> 格式') && v.includes('SAL-BAD')), '(4) 测试坏格式应被抓: ' + JSON.stringify(violations));
  }
  // (5) 双缺 → none 入 gaps
  {
    const reg = mkReg([{ id: 'SAL-NONE-007', status: 'proposed' }, ...GREEN_REG]);
    const { report } = reconcile(reg, mkImpl(GREEN_IMPL), mkTests(GREEN_TESTS));
    assert(report.gaps.includes('SAL-NONE-007'), '(5) 双缺应入 gaps: ' + JSON.stringify(report.gaps));
    const f = report.modules.sal.features.find((x) => x.id === 'SAL-NONE-007');
    assert(f && f.coverage === 'none', '(5) 分类应为 none');
  }
  // (6) deprecated 豁免不产生缺口（已并入绿色 fixture 断言，此处再单断 impl/test 双缺的 deprecated 不入 gaps）
  {
    const { report, violations } = reconcile(mkReg([{ id: 'SAL-DEP-098', status: 'deprecated' }]), mkImpl([]), mkTests([]));
    assert(violations.length === 0 && report.gaps.length === 0 && report.modules.sal.features.length === 0, '(6) deprecated 双缺不应产生缺口');
  }
  // (7) --check 检出手编辑 diff（diffDisk 注入，不落盘）
  {
    const { report } = reconcile(mkReg(GREEN_REG), mkImpl(GREEN_IMPL), mkTests(GREEN_TESTS));
    const computed = renderJson(report);
    const edited = computed.replace('"SAL-ORDER-002"', '"SAL-ORDER-003"');
    assert(diffDisk(computed, computed).length === 0, '(7) 一致文本不应报 diff');
    const diffs = diffDisk(computed, edited);
    assert(diffs.length > 0 && diffs[0].startsWith('DRIFT'), '(7) 手编辑应被 diff 检出: ' + JSON.stringify(diffs));
    assert(diffDisk(computed, null).some((d) => d.includes('不存在')), '(7) 产出物缺失应被检出');
  }
  // (8) 矩阵计数断言（模块 specCount 按 spec 计：TC-<MOD> 前缀归属；一 spec 多 feat 仍计 1）
  {
    const reg = mkReg(GREEN_REG);
    const impl = mkImpl(GREEN_IMPL);
    const tests = mkTests(
      [['SAL-ORDER-002', ['TC-SAL-0001', 'TC-SAL-0003', 'TC-INV-0001']], ['SAL-STATE-006', ['TC-SAL-0002']]],
      [
        { tc: 'TC-SAL-0001', feat: ['SAL-ORDER-002'] },
        { tc: 'TC-SAL-0002', feat: ['SAL-STATE-006'] },
        { tc: 'TC-SAL-0003', feat: ['SAL-ORDER-002', 'SAL-STATE-006'] },
        { tc: 'TC-INV-0001', feat: ['SAL-ORDER-002'] },
      ],
    );
    const { report } = reconcile(reg, impl, tests);
    assert(report.modules.sal.specCount === 3, `(8) specCount 应 3（3 条 TC-SAL spec，TC-INV-0001 不归属 sal，多 feat spec 计 1）: ${report.modules.sal.specCount}`);
    const f = report.modules.sal.features.find((x) => x.id === 'SAL-ORDER-002');
    assert(f.tests.length === 3, `(8) TC 映射应 3: ${f.tests.length}`);
    assert(report.summary.fluxSpecs === 4, `(8) fluxSpecs 总数应 4: ${report.summary.fluxSpecs}`);
  }
  // (9) 测试侧输入面坏：test-index 缺失 / 不可解析 → 报错
  {
    let threw = null;
    try { parseTestIndex(null); } catch (e) { threw = e; }
    assert(threw && threw.message.includes('缺失'), '(9) 缺失应报错: ' + (threw && threw.message));
    threw = null;
    try { parseTestIndex('{ not json'); } catch (e) { threw = e; }
    assert(threw && threw.message.includes('不可解析'), '(9) 坏 JSON 应报错: ' + (threw && threw.message));
    threw = null;
    try { parseTestIndex('{"fluxSpecs": 3}'); } catch (e) { threw = e; }
    assert(threw && threw.message.includes('schema 非法'), '(9) schema 越界应报错');
  }

  if (process.exitCode) process.exit(process.exitCode);
  console.log('[check-feature-coverage] self-test OK (9 fault classes)');
}

// ---------------- main ----------------

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) return selfTest();
  if (args.includes('--check')) return runCheck();
  if (args.length) { console.error(`未知参数: ${args.join(' ')}（允许 --check / --self-test）`); process.exit(2); }
  return runDefault();
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main().catch((e) => { console.error(`[check-feature-coverage] operational failure: ${e.message}`); process.exit(2); });
