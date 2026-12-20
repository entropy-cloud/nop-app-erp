#!/usr/bin/env node
// gen-test-index.mjs — WI-F3 标注即登记生成器：从测试标注提取生成 docs/testing/test-index.json。
//
// Plan: docs/plans/2026-12-20-3-wi-f3-test-annotation-index.md Phase 2
// Spec: docs/guides/test-annotation.md
// Usage:
//   node tools/gen-test-index.mjs            # 生成/覆写 docs/testing/test-index.json（确定性输出）
//   node tools/gen-test-index.mjs --check    # 重算 + 与磁盘精确 diff，不一致非零退出（手编辑检测）
//   node tools/gen-test-index.mjs --self-test# 8 类故障注入自检（内嵌 fixture，不落盘）
//
// 扫描面（成文于 docs/guides/test-annotation.md §4）：
//   源 A：全仓 module-*/**/src/test/java/**/*.java 文件名——仅校验含 `_TC_` 标记者；
//     还原 canonical `TC-<MOD>-<NNNN>`；无标记文件 = 未登记合法状态，不入索引不校验。
//   源 B：tests/e2e/flux/**/*.flux-spec.ts（295 spec；根级 helper .ts 与各目录 _helper.ts 非
//     spec，glob 天然排除；tests/e2e/ 根下 AMIS 遗留 spec 与共享设施冻结副本 tests/e2e/pages/ 不入扫描面）
//     ——文件第 1 行起、首个 import 之前的注释块，逐行 `feat: [<ID>, ...]`（csv 多值，方括号）
//     与 `tc: TC-<MOD>-<NNNN>`（单值）。无头文件 = 未登记合法状态；带头则 tc/feat 均必填且逐键校验。
//
// 校验（格式层，WI-F3 边界内；登记表存在性与覆盖率属 WI-F4 check-feature-coverage.mjs）：
//   TC id：`TC-<MOD>-<NNNN>`，MOD ∈ docs/context/feature-module-prefixes.md 前缀表 20 项
//     （含 common 语法前缀；本工具只做语法校验、不做目录映射），NNNN 恰 4 位数字；
//   flux feat id：`<MOD>-<FEATURE>-<NNN>` 语法 + feat 各 id 前缀 = 该用例 tc 的 MOD；
//   同文件重复 `tc:` / `feat:` 键违规；有任一键则两键齐备（缺一违规）。
// 不做：登记表存在性校验、孤儿/覆盖率统计（WI-F4 范围）。
//
// 确定性：条目按文件路径排序、无时间戳——连续两次生成逐字节一致，支撑 --check 精确 diff。
// 生成物文件头 `_generated` 携带 DO NOT EDIT 声明；--check 双重门禁（头声明 + 内容 diff）。
// Exit codes: 0 = pass, 1 = violations / drift / self-test failure, 2 = operational failure。
// 零新增依赖（node 内置）。

import { readFile, writeFile, readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');
const OUT_REL = 'docs/testing/test-index.json';

// 前缀表 SSOT：docs/context/feature-module-prefixes.md（20 项；common 为语法前缀，无物理目录）
export const PREFIXES = [
  'md', 'inv', 'pur', 'sal', 'fin', 'ast', 'prj', 'mfg', 'qa', 'mnt',
  'crm', 'cs', 'hr', 'aps', 'ct', 'drp', 'log', 'b2b', 'notify', 'common',
];
const PREFIX_SET = new Set(PREFIXES.map((p) => p.toUpperCase()));

const TC_RE = /^TC-([A-Z]+)-(\d{4})$/;                                   // canonical flux 形式
const FEAT_ID_RE = /^([A-Z0-9]+)-([A-Z][A-Z0-9_]*(?:_[A-Z][A-Z0-9_]*)?)-(\d{3})$/;
// 文件名中的 _TC_ 标记：`_TC_<MOD>[_<FreeDesc>]_<NNNN>`（描述段自由、不进索引）
const UNIT_MARK_RE = /_TC_([A-Za-z][A-Za-z0-9]*)(?:_([A-Za-z0-9]*))?_(\d{4})(?![0-9])/;

// ---------------- 提取（纯函数，供 --self-test 复用） ----------------

// 从 Java 文件名还原 canonical TC id；无 `_TC_` 标记返回 null（合法未登记）；
// 有标记但无法还原合法 canonical id 时返回 { error }。
export function parseUnitName(fileName) {
  const idx = fileName.indexOf('_TC_');
  if (idx < 0) return { tc: null };
  const m = fileName.match(UNIT_MARK_RE);
  if (!m) return { tc: null, error: `含 _TC_ 标记但无法还原 canonical id（约定 <Desc>Test_TC_<MOD>[_<FreeDesc>]_<NNNN>）` };
  const mod = m[1].toUpperCase();
  const tc = `TC-${mod}-${m[3]}`;
  if (!PREFIX_SET.has(mod)) return { tc: null, error: `TC MOD "${mod}" 不在前缀表（20 项）` };
  return { tc };
}

// 解析文件头注释块（首个 import 之前）中的 feat:/tc: 键。
// 返回 { tc, feat, dupKeys, errors:[{line, lineNo}] }；无任何键 = 未登记（tc/feat 均空）。
export function parseFluxHeader(text) {
  const lines = text.split('\n');
  const out = { tc: null, feat: null, dupKeys: [], errors: [] };
  let tcCount = 0;
  let featCount = 0;
  let header = true;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!header) break;
    if (/^\s*import\b/.test(raw)) { header = false; break; }
    const strip = raw.replace(/^\s*(?:\/\/+|\/\*+|\*+)\s?/, '').replace(/\*+\/\s*$/, '').trim();
    if (!strip) continue;
    const tcM = strip.match(/^tc:\s*(\S+)\s*$/);
    if (tcM) { tcCount++; out.tc = tcM[1]; continue; }
    const featM = strip.match(/^feat:\s*\[([^\]]*)\]\s*$/);
    if (featM) {
      featCount++;
      out.feat = featM[1].split(',').map((s) => s.trim()).filter(Boolean);
      continue;
    }
  }
  if (tcCount > 1) out.dupKeys.push('tc');
  if (featCount > 1) out.dupKeys.push('feat');
  if (!tcCount && !featCount) { out.absent = true; }
  return out;
}

export function validateTc(tc) {
  const m = String(tc).match(TC_RE);
  if (!m) return `tc "${tc}" 不满足 TC-<MOD>-<NNNN>（NNNN 恰 4 位数字）`;
  if (!PREFIX_SET.has(m[1])) return `tc "${tc}" MOD "${m[1]}" 不在前缀表（20 项）`;
  return null;
}

export function validateFeatId(id, tcMod) {
  const m = String(id).match(FEAT_ID_RE);
  if (!m) return `feat id "${id}" 不满足 <MOD>-<FEATURE>-<NNN> 语法`;
  if (m[1] !== tcMod) return `feat id "${id}" 前缀 ${m[1]} ≠ tc 模块 ${tcMod}`;
  return null;
}

// ---------------- 扫描（fs 侧） ----------------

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

async function scanUnitTests() {
  const files = await walk(rootDir, (p, name) =>
    p.includes(`${path.sep}src${path.sep}test${path.sep}java${path.sep}`) && p.includes(`${path.sep}module-`) && name.endsWith('.java'));
  const entries = [];
  const violations = [];
  for (const abs of files.sort()) {
    const rel = path.relative(rootDir, abs).split(path.sep).join('/');
    const parsed = parseUnitName(path.basename(abs));
    if (!parsed.tc && !parsed.error) continue; // 无标记 = 合法未登记
    if (parsed.error) { violations.push(`${rel}: ${parsed.error}`); continue; }
    entries.push({ file: rel, className: path.basename(abs, '.java'), tc: parsed.tc });
  }
  return { entries, violations };
}

async function scanFluxSpecs() {
  const dir = path.join(rootDir, 'tests/e2e/flux');
  const files = await walk(dir, (_p, name) => name.endsWith('.flux-spec.ts'));
  const entries = [];
  const violations = [];
  for (const abs of files.sort()) {
    const rel = path.relative(rootDir, abs).split(path.sep).join('/');
    const text = await readFile(abs, 'utf8');
    const h = parseFluxHeader(text);
    const lineOf = (key) => {
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (/^\s*import\b/.test(lines[i])) break;
        if (new RegExp(`^\\s*(?:\\/\\/+|\\/\\*+|\\*+)\\s?${key}:`).test(lines[i])) return i + 1;
      }
      return 1;
    };
    if (h.dupKeys.length) {
      for (const k of h.dupKeys) violations.push(`${rel}:${lineOf(k)}: 重复的 ${k}: 键`);
      continue;
    }
    if (h.absent) continue; // 无头 = 合法未登记
    if (!h.tc) { violations.push(`${rel}:${lineOf('feat')}: 有 feat 头但缺 tc 键`); continue; }
    if (!h.feat || !h.feat.length) { violations.push(`${rel}:${lineOf('tc')}: 有 tc 头但缺 feat 键`); continue; }
    const tcErr = validateTc(h.tc);
    if (tcErr) { violations.push(`${rel}:${lineOf('tc')}: ${tcErr}`); continue; }
    const tcMod = h.tc.match(TC_RE)[1];
    let ok = true;
    for (const id of h.feat) {
      const err = validateFeatId(id, tcMod);
      if (err) { violations.push(`${rel}:${lineOf('feat')}: ${err}`); ok = false; }
    }
    if (!ok) continue;
    entries.push({ file: rel, tc: h.tc, feat: h.feat.slice().sort() });
  }
  return { entries, violations };
}

// ---------------- 生成 / --check ----------------

export function renderIndex(unitTests, fluxSpecs) {
  const sorted = (arr, key) => arr.slice().sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0));
  const doc = {
    _generated: 'DO NOT EDIT — 生成物，手编辑将被 --check 拒绝。再生成：node tools/gen-test-index.mjs（spec 见 docs/guides/test-annotation.md）',
    unitTests: sorted(unitTests, 'file'),
    fluxSpecs: sorted(fluxSpecs, 'file'),
  };
  return JSON.stringify(doc, null, 2) + '\n';
}

function diffLines(a, b) {
  const al = a.split('\n');
  const bl = b.split('\n');
  const out = [];
  for (let i = 0; i < Math.max(al.length, bl.length); i++) {
    if (al[i] !== bl[i]) out.push(`  L${i + 1}: 磁盘=${JSON.stringify(al[i] ?? '<EOF>')} 重算=${JSON.stringify(bl[i] ?? '<EOF>')}`);
    if (out.length >= 20) { out.push('  …（仅列前 20 行差异）'); break; }
  }
  return out;
}

async function checkAgainst(diskText, computedText) {
  if (diskText === computedText) return null;
  const head = JSON.parse(diskText)._generated;
  const want = JSON.parse(computedText)._generated;
  const notes = [];
  if (head !== want) notes.push('  文件头 _generated DO NOT EDIT 声明被改动');
  notes.push(...diffLines(diskText, computedText));
  return notes;
}

async function main() {
  const mode = process.argv[2] || '';
  if (mode === '--self-test') { process.exit(runSelfTest()); }
  if (mode && mode !== '--check') {
    console.error(`未知参数 ${mode}；用法见脚本头注释`);
    process.exit(2);
  }
  const unit = await scanUnitTests();
  const flux = await scanFluxSpecs();
  const violations = [...unit.violations, ...flux.violations];
  if (violations.length) {
    console.error(`[gen-test-index] ${violations.length} 处格式违规：`);
    for (const v of violations) console.error(`  ${v}`);
    process.exit(1);
  }
  const rendered = renderIndex(unit.entries, flux.entries);
  if (mode === '--check') {
    let disk;
    try { disk = await readFile(path.join(rootDir, OUT_REL), 'utf8'); }
    catch { console.error(`[check:test-index] ${OUT_REL} 不存在——先运行 node tools/gen-test-index.mjs 生成`); process.exit(2); }
    const notes = await checkAgainst(disk, rendered);
    if (notes) {
      console.error(`[check:test-index] DRIFT：${OUT_REL} 与重算结果不一致（手编辑检测命中）：`);
      for (const n of notes) console.error(n);
      process.exit(1);
    }
    console.log(`[check:test-index] OK：unitTests=${unit.entries.length} fluxSpecs=${flux.entries.length}，与磁盘逐字节一致`);
    process.exit(0);
  }
  const outAbs = path.join(rootDir, OUT_REL);
  await writeFile(outAbs, rendered);
  console.log(`[gen-test-index] 已写入 ${OUT_REL}：unitTests=${unit.entries.length} fluxSpecs=${flux.entries.length}（确定性输出，重算 diff 为零）`);
  process.exit(0);
}

// ---------------- --self-test：8 类故障注入（内嵌 fixture，不落盘） ----------------

export function runSelfTest() {
  let failed = 0;
  const ok = (name, cond) => {
    if (!cond) { console.error(`[self-test] FAIL: ${name}`); failed++; }
  };
  const greenFlux = (tc, feat) => `// feat: [${feat}]\n// tc: ${tc}\nimport { test } from './_helper';\n`;

  // 绿色用例：零误报
  const g1 = parseUnitName('OrderSubmitTest_TC_SAL_ORDER_0001.java');
  ok('green unit TC_SAL_ORDER_0001 → TC-SAL-0001', g1.tc === 'TC-SAL-0001' && !g1.error);
  const g2 = parseUnitName('SomeTest_TC_FIN_0002.java');
  ok('green unit 无描述段', g2.tc === 'TC-FIN-0002');
  const g3 = parseUnitName('NoMarkerTest.java');
  ok('green unit 无标记 = 未登记', g3.tc === null && !g3.error);
  const g4 = parseFluxHeader(greenFlux('TC-SAL-0001', 'SAL-ORDER-002'));
  ok('green flux 头解析', g4.tc === 'TC-SAL-0001' && g4.feat.length === 1 && !g4.dupKeys.length && !g4.absent);
  const g5 = parseFluxHeader('import x;\n');
  ok('green flux 无头 = 未登记', g5.absent === true);
  const g6 = validateFeatId('SAL-ORDER-002', 'SAL') === null && validateFeatId('SAL-USECASE-007', 'SAL') === null;
  ok('green feat id（含双段 FEATURE）', g6);
  ok('green render 确定性', renderIndex([{ file: 'b', tc: 'TC-SAL-0001' }], []) === renderIndex([{ file: 'b', tc: 'TC-SAL-0001' }], [])
    && renderIndex([{ file: 'a', tc: 'TC-SAL-0002' }, { file: 'b', tc: 'TC-SAL-0001' }], []).includes('"file": "a"'));
  const g7 = checkAgainstSync(renderIndex([], []), renderIndex([], []));
  ok('green --check 无漂移', g7 === null);

  // 注入 (1) TC MOD 不在前缀表
  ok('inject1 flux TC-XXX-0001 MOD 非法', validateTc('TC-XXX-0001') !== null);
  const i1 = parseUnitName('FooTest_TC_XX_0001.java');
  ok('inject1 unit MOD 不在前缀表', i1.error !== undefined && i1.tc === null);

  // 注入 (2) NNNN 非 4 位数字
  ok('inject2 TC-FIN-12 非 4 位', validateTc('TC-FIN-12') !== null);
  ok('inject2 TC-FIN-00123 超 4 位', validateTc('TC-FIN-00123') !== null);

  // 注入 (3) flux 头有 feat 无 tc
  const i3 = parseFluxHeader('// feat: [SAL-ORDER-002]\nimport x;\n');
  ok('inject3 有 feat 无 tc', !i3.absent && i3.tc === null && !i3.dupKeys.length);

  // 注入 (4) feat id 前缀 ≠ tc 模块
  ok('inject4 INV-xxx 与 TC-SAL 前缀不一致', validateFeatId('INV-MOVE-001', 'SAL') !== null);

  // 注入 (5) feat id 格式坏（小写 / 段数错）
  ok('inject5a 小写 feat id', validateFeatId('sal-order-002', 'SAL') !== null);
  ok('inject5b 段数错 feat id', validateFeatId('SAL-ORDER', 'SAL') !== null);

  // 注入 (6) 同文件重复 tc: 键
  const i6 = parseFluxHeader('// tc: TC-SAL-0001\n// tc: TC-SAL-0002\n// feat: [SAL-ORDER-002]\nimport x;\n');
  ok('inject6 重复 tc: 键', i6.dupKeys.includes('tc'));

  // 注入 (7) --check 检出手编辑 diff
  const rendered = renderIndex([], [{ file: 'a.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-ORDER-002'] }]);
  const tampered = rendered.replace('"TC-SAL-0001"', '"TC-SAL-9999"');
  ok('inject7 手编辑 diff 命中', checkAgainstSync(tampered, rendered) !== null);

  // 注入 (8) 单元测试名含 _TC_ 但无法还原 canonical id
  ok('inject8a 数字段非 4 位', parseUnitName('FooTest_TC_SAL_ORDER_12.java').error !== undefined);
  ok('inject8b _TC_ 后无合法段', parseUnitName('FooTest_TC_.java').error !== undefined);

  if (failed) { console.error(`[self-test] FAIL：${failed} 项断言未通过`); return 1; }
  console.log('[self-test] OK：绿色用例零误报 + 8 类注入全抓出');
  return 0;
}

function checkAgainstSync(diskText, computedText) {
  if (diskText === computedText) return null;
  return ['drift'];
}

main().catch((e) => { console.error('[gen-test-index] 操作失败：', e.message); process.exit(2); });
