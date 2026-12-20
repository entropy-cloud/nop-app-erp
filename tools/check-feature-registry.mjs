#!/usr/bin/env node
// check-feature-registry.mjs — WI-F1 登记表校验器（ID 格式 / 全局唯一 / owner-doc / status / 前缀 / schema）。
//
// Plan: docs/plans/2026-12-20-1-wi-f1-feature-registry.md Phase 3
// Usage:
//   node tools/check-feature-registry.mjs              # 校验 docs/requirements/features/*.features.yaml
//   node tools/check-feature-registry.mjs --self-test  # 故障注入自检（内嵌 fixture，不落盘）
//
// YAML 采用受限平面 schema（见 docs/requirements/features/README.md），手工逐行解析，不引入 yaml 依赖。
// Exit codes: 0 = pass, 1 = violations / self-test failure, 2 = operational failure。

import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');
const FEATURES_DIR = 'docs/requirements/features';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const STATUSES = new Set(['proposed', 'accepted', 'deprecated']);
const REQUIRED_FIELDS = ['id', 'title', 'status', 'owner-doc', 'acceptance'];

class YamlError extends Error {}

// 受限 YAML 子集解析：module 键 + features 列表（单行字符串值或 | 受限块）。
// 标量若为未引号数字则记录 type='number'（供 id 非字符串校验，不得在 .match 前崩溃）。
export function parseRegistry(text, file) {
  const lines = text.split('\n');
  const doc = { module: null, moduleLine: 0, features: [] };
  let cur = null;         // 当前 feature 及起始行
  let blockKey = null;    // | 块的目标字段
  let blockLines = null;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const lineNo = i + 1;
    const noComment = raw.replace(/(^|\s)#.*$/, (m, p1) => (p1 ? ' ' : ''));
    if (blockKey !== null) {
      if (/^ {6,}\S/.test(raw)) { blockLines.push(raw.trim()); continue; }
      cur[blockKey] = { value: blockLines.join('\n'), type: 'string', line: cur.__start };
      blockKey = null; blockLines = null;
    }
    if (!noComment.trim() || /^\s*#/.test(noComment)) continue;
    let m;
    if ((m = noComment.match(/^module:\s*(\S+)\s*$/))) {
      if (doc.module !== null) throw new YamlError(`${file}:${lineNo} 重复的顶层 module 键`);
      doc.module = { value: m[1], type: scalarType(m[1]), line: lineNo };
      continue;
    }
    if (/^features:\s*$/.test(noComment) || /^features:\s*\[\s*\]\s*$/.test(noComment)) continue;
    if (/^[A-Za-z][\w-]*:\s*(|\S.*)$/.test(noComment)) {
      throw new YamlError(`${file}:${lineNo} 未知顶层键（仅允许 module / features）`);
    }
    if ((m = noComment.match(/^ {2}- id:\s*(.*)$/))) {
      cur = { __start: lineNo };
      doc.features.push(cur);
      assign(cur, 'id', m[1], lineNo, file);
      continue;
    }
    if ((m = noComment.match(/^ {4}(\w[\w-]*):\s*(.*)$/))) {
      if (!cur) throw new YamlError(`${file}:${lineNo} 字段出现在 feature 之外`);
      const key = m[1], val = m[2].trim();
      if (val === '|' || val === '|-') { blockKey = key; blockLines = []; cur.__start = cur.__start || lineNo; continue; }
      assign(cur, key, val, lineNo, file);
      continue;
    }
    throw new YamlError(`${file}:${lineNo} 无法解析的行: ${raw.trim()}`);
  }
  return doc;
}

function scalarType(v) {
  if (/^-?\d+(\.\d+)?$/.test(v)) return 'number';
  if (/^(true|false|null)$/.test(v)) return v === 'null' ? 'null' : 'boolean';
  if (/^".*"$/.test(v) || /^'.*'$/.test(v)) return 'string';
  return 'string';
}

function assign(cur, key, val, lineNo, file) {
  const unquoted = val.replace(/^["']|["']$/g, '');
  cur[key] = { value: unquoted, type: scalarType(val), line: lineNo };
}

// 从 docs/context/feature-module-prefixes.md 表格解析前缀集（SSOT：该文档）
export async function loadPrefixes() {
  const text = await readFile(path.join(rootDir, PREFIX_DOC), 'utf8');
  const prefixes = new Set();
  for (const line of text.split('\n')) {
    const m = line.match(/^\|\s*([a-z0-9]+)\s*\|[^|]+\|\s*(`module-[a-z0-9-]+\/`|`（无物理目录）`)\s*\|/);
    if (m) prefixes.add(m[1]);
  }
  return prefixes;
}

export function checkDoc(doc, file, prefixes, seenIds) {
  const errors = [];
  const rel = file.startsWith(rootDir) ? file.slice(rootDir.length + 1) : file;
  const mod = path.basename(file).replace(/\.features\.yaml$/, '');
  const err = (line, msg) => errors.push(`${rel}:${line} ${msg}`);

  if (!prefixes.has(mod)) err(1, `模块前缀 "${mod}" 不在前缀表 ${PREFIX_DOC} 内`);
  if (!doc.module) err(1, '缺少顶层 module 键');
  else {
    if (doc.module.type !== 'string') err(doc.module.line, 'module 必须为字符串');
    else if (doc.module.value !== mod) err(doc.module.line, `module "${doc.module.value}" 与文件名 "${mod}" 不一致`);
    else if (!prefixes.has(doc.module.value)) err(doc.module.line, `module 前缀 "${doc.module.value}" 不在前缀表内`);
  }
  for (const f of doc.features) {
    const start = f.__start || 1;
    for (const key of REQUIRED_FIELDS) {
      if (!f[key]) { err(start, `缺少必填字段 ${key}`); continue; }
      if (f[key].type !== 'string') err(f[key].line, `字段 ${key} 必须为字符串（得到 ${f[key].type}）`);
    }
    if (!f.id || f.id.type !== 'string') continue;
    const id = f.id.value;
    const m = id.match(/^([A-Z0-9]+)-([A-Z][A-Z0-9_]*(?:_[A-Z][A-Z0-9_]*)?)-(\d{3})$/);
    if (!m) { err(f.id.line, `id "${id}" 不符合 <MOD>-<FEATURE>-<NNN> 格式`); continue; }
    if (m[1] !== mod.toUpperCase()) err(f.id.line, `id 前缀 "${m[1]}" 与文件模块 "${mod}" 不一致`);
    if (!prefixes.has(m[1].toLowerCase())) err(f.id.line, `id 前缀 "${m[1]}" 不在前缀表内`);
    if (seenIds.has(id)) err(f.id.line, `id "${id}" 重复（先见于 ${seenIds.get(id)}）`);
    else seenIds.set(id, `${rel}:${f.id.line}`);
    if (f.status && f.status.type === 'string' && !STATUSES.has(f.status.value)) {
      err(f.status.line, `status "${f.status.value}" 非法（枚举: proposed|accepted|deprecated）`);
    }
  }
  return errors;
}

// owner-doc 必须指向仓库内真实存在的文件（相对仓库根解析）
export async function checkOwnerDocs(doc, relFile) {
  const errors = [];
  for (const f of doc.features) {
    if (!f['owner-doc'] || f['owner-doc'].type !== 'string') continue;
    try { await readFile(path.join(rootDir, f['owner-doc'].value)); }
    catch { errors.push(`${relFile}:${f['owner-doc'].line} owner-doc "${f['owner-doc'].value}" 指向不存在的文件`); }
  }
  return errors;
}

async function scan() {
  const { readdir } = await import('fs/promises');
  let files;
  try {
    files = (await readdir(path.join(rootDir, FEATURES_DIR)))
      .filter((f) => f.endsWith('.features.yaml')).sort();
  } catch {
    console.error(`[check-feature-registry] cannot read ${FEATURES_DIR}`);
    process.exit(2);
  }
  const prefixes = await loadPrefixes();
  if (!prefixes.size) { console.error(`[check-feature-registry] cannot parse prefix table ${PREFIX_DOC}`); process.exit(2); }
  const seenIds = new Map();
  let failed = false;
  for (const f of files) {
    const full = path.join(rootDir, FEATURES_DIR, f);
    let doc;
    try {
      doc = parseRegistry(await readFile(full, 'utf8'), `${FEATURES_DIR}/${f}`);
    } catch (e) {
      console.error(`${FEATURES_DIR}/${f} 文件不可解析: ${e.message}`);
      failed = true;
      continue;
    }
    for (const e of checkDoc(doc, full, prefixes, seenIds)) { console.error(e); failed = true; }
    for (const e of await checkOwnerDocs(doc, `${FEATURES_DIR}/${f}`)) { console.error(e); failed = true; }
  }
  if (failed) { console.error('[check-feature-registry] FAIL'); process.exit(1); }
  console.log(`[check-feature-registry] OK (${files.length} registry file(s))`);
}

// ---------------- --self-test 故障注入 ----------------
export async function selfTest(prefixes) {
  const assert = (cond, msg) => { if (!cond) { console.error(`[self-test] FAIL ${msg}`); process.exitCode = 1; } };
  const GREEN = `# 机器可读 SSOT
module: sal
features:
  - id: SAL-ORDER-001
    title: 销售订单管理
    status: accepted
    owner-doc: docs/design/sales/sales-order.md
    acceptance: |
      第一条
      第二条
  - id: SAL-RETURN-002
    title: 销售退货
    status: deprecated
    owner-doc: docs/design/sales/returns.md
    acceptance: 单行验收
`;
  const g = checkDoc(parseRegistry(GREEN, 'sal.features.yaml'), path.join(rootDir, 'docs/requirements/features/sal.features.yaml'), prefixes, new Map());
  assert(g.length === 0, '绿色 fixture 应全过: ' + JSON.stringify(g));

  const mk = (body) => parseRegistry(body, 'x.features.yaml');
  const one = (body, needle, label) => {
    const errs = checkDoc(mk(body), path.join(rootDir, 'docs/requirements/features/x.features.yaml'), prefixes, new Map());
    assert(errs.some((e) => e.includes(needle)), `${label}: 未抓出（得到 ${JSON.stringify(errs)}）`);
  };
  const dupIds = new Map();
  const d1 = checkDoc(mk(GREEN), '/r/a.features.yaml', prefixes, dupIds);
  const d2 = checkDoc(mk(GREEN), '/r/b.features.yaml', prefixes, dupIds);
  assert(d2.some((e) => e.includes('重复')), '跨文件重复 id 应被抓');

  const base = (id, extra = '') => `module: x
features:
  - id: ${id}
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a
${extra}`;

  one(`module: x
features:
  - id: sal-ORDER-001
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a`, '不符合', '坏 ID（小写 mod）');
  one(base('SAL-ORDER-01'), '不符合', '坏 ID（两位 NNN）');
  one(base('INV-ORDER-001'), '与文件模块 "x" 不一致', 'id 前缀 ≠ 文件模块');
  {
    const odErrs = await checkOwnerDocs(mk(`module: x
features:
  - id: X-ORDER-001
    title: t
    status: proposed
    owner-doc: docs/no-such-file.md
    acceptance: a`), 'docs/requirements/features/x.features.yaml');
    assert(odErrs.some((e) => e.includes('指向不存在的文件')), 'owner-doc 指向不存在文件应被抓: ' + JSON.stringify(odErrs));
  }
  one(base('X-ORDER-001').replace('status: proposed', 'status: approved'), '非法', '非法 status');
  one(base('ZZZ-ORDER-001'), '不在前缀表内', '前缀不在前缀表内');
  one(`module: y
features:
  - id: Y-ORDER-001
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a`, '与文件名 "x" 不一致', 'module 键与文件名不一致');

  try {
    mk(`module: x
extra-top: 1
features: []`);
    assert(false, '未知顶层键应被抓');
  } catch (e) {
    assert(e instanceof YamlError && e.message.includes('未知顶层键'), '未知顶层键应报类型违规: ' + e.message);
  }

  try {
    mk(`module: x
features:
  - id: X-ORDER-001
    title [unclosed`);
    assert(false, 'malformed YAML 应抛 YamlError');
  } catch (e) {
    assert(e instanceof YamlError, 'malformed YAML 应报 YamlError 而非崩溃栈');
  }

  const numErrs = checkDoc(mk(`module: x
features:
  - id: 123
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a`), '/r/x.features.yaml', prefixes, new Map());
  assert(numErrs.some((e) => e.includes('必须为字符串')), 'id 非字符串应报类型违规而非 .match 崩溃');

  if (!process.exitCode) console.log('[check-feature-registry] self-test: OK');
}

// ---------------- CLI ----------------
const args = process.argv.slice(2);
if (args.includes('--self-test')) {
  const prefixes = await loadPrefixes();
  if (!prefixes.size) { console.error(`[check-feature-registry] cannot parse prefix table ${PREFIX_DOC}`); process.exit(2); }
  await selfTest(prefixes);
  process.exit(process.exitCode ?? 0);
}
await scan();
