#!/usr/bin/env node
// check-feature-registry.mjs — WI-F1 登记表校验器（ID 格式 / 全局唯一 / owner-doc / status / 前缀 / schema）。
//
// Plan: docs/plans/2026-12-20-1-wi-f1-feature-registry.md Phase 3
// Envelope: docs/guides/registry-schema.md（结构校验归 tools/lib/registry.mjs；本工具只保特性语义）
// Usage:
//   node tools/check-feature-registry.mjs              # 校验 docs/requirements/features/*.features.yaml
//   node tools/check-feature-registry.mjs --self-test  # 故障注入自检（内嵌 fixture，不落盘）
//
// YAML 读取/信封结构由共享库承载（tools/lib/registry.mjs，kind feature-registry）；本工具不再自带 YAML 解析器。
// Exit codes: 0 = pass, 1 = violations / self-test failure, 2 = operational failure。

import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseRegistry, validateRegistry, RegistryError } from './lib/registry.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');
const FEATURES_DIR = 'docs/requirements/features';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const KIND = 'feature-registry';
const STRICT = true; // WI2 Phase 4：23 份登记表已迁移，严格模式生效（docs/guides/registry-schema.md §5）。
const STATUSES = new Set(['proposed', 'accepted', 'deprecated']);
const REQUIRED_FIELDS = ['id', 'title', 'status', 'owner-doc', 'acceptance'];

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
  const err = (msg) => errors.push(`${rel}: ${msg}`);

  if (!prefixes.has(mod)) err(`模块前缀 "${mod}" 不在前缀表 ${PREFIX_DOC} 内`);
  if (doc.module === undefined) err('缺少顶层 module 键');
  else if (typeof doc.module !== 'string') err('module 必须为字符串');
  else if (doc.module !== mod) err(`module "${doc.module}" 与文件名 "${mod}" 不一致`);
  else if (!prefixes.has(doc.module)) err(`module 前缀 "${doc.module}" 不在前缀表内`);

  for (const f of Array.isArray(doc.features) ? doc.features : []) {
    if (!f || typeof f !== 'object' || Array.isArray(f)) { err('feature 条目必须是映射'); continue; }
    for (const key of REQUIRED_FIELDS) {
      if (!(key in f)) { err(`缺少必填字段 ${key}`); continue; }
      if (typeof f[key] !== 'string') err(`字段 ${key} 必须为字符串（得到 ${typeof f[key]}）`);
    }
    if (typeof f.id !== 'string') continue;
    const id = f.id;
    const m = id.match(/^([A-Z0-9]+)-([A-Z][A-Z0-9_]*(?:_[A-Z][A-Z0-9_]*)?)-(\d{3})$/);
    if (!m) { err(`id "${id}" 不符合 <MOD>-<FEATURE>-<NNN> 格式`); continue; }
    if (m[1] !== mod.toUpperCase()) err(`id 前缀 "${m[1]}" 与文件模块 "${mod}" 不一致`);
    if (!prefixes.has(m[1].toLowerCase())) err(`id 前缀 "${m[1]}" 不在前缀表内`);
    if (seenIds.has(id)) {
      if (seenIds.get(id) !== rel) err(`id "${id}" 重复（先见于 ${seenIds.get(id)}）`);
    } else seenIds.set(id, rel);
    if (typeof f.status === 'string' && !STATUSES.has(f.status)) {
      err(`status "${f.status}" 非法（枚举: proposed|accepted|deprecated）`);
    }
  }
  return errors;
}

// owner-doc 必须指向仓库内真实存在的文件（相对仓库根解析）
export async function checkOwnerDocs(doc, relFile) {
  const errors = [];
  for (const f of Array.isArray(doc.features) ? doc.features : []) {
    if (!f || typeof f['owner-doc'] !== 'string') continue;
    try { await readFile(path.join(rootDir, f['owner-doc'])); }
    catch { errors.push(`${relFile}: owner-doc "${f['owner-doc']}" 指向不存在的文件`); }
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
    const rel = `${FEATURES_DIR}/${f}`;
    let reg;
    try {
      reg = parseRegistry(await readFile(full, 'utf8'), { kind: KIND, file: rel });
    } catch (e) {
      console.error(`${rel} 文件不可解析: ${e.message}`);
      failed = true;
      continue;
    }
    const env = validateRegistry(reg, { kind: KIND, file: rel, strict: STRICT });
    for (const w of env.warnings) console.log(w);
    for (const e of env.violations) { console.error(e); failed = true; }
    for (const e of checkDoc(reg.doc, full, prefixes, seenIds)) { console.error(e); failed = true; }
    for (const e of await checkOwnerDocs(reg.doc, rel)) { console.error(e); failed = true; }
  }
  if (failed) { console.error('[check-feature-registry] FAIL'); process.exit(1); }
  console.log(`[check-feature-registry] OK (${files.length} registry file(s))`);
}

// ---------------- --self-test 故障注入 ----------------
export async function selfTest(prefixes) {
  const assert = (cond, msg) => { if (!cond) { console.error(`[self-test] FAIL ${msg}`); process.exitCode = 1; } };
  const GREEN = `# 机器可读 SSOT
schema: feature-registry/v1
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
tombstones: []
aliases: []
`;
  const parse = (text) => parseRegistry(text, { kind: KIND, file: 'x.features.yaml' });
  const envErrors = (text) => validateRegistry(parse(text), { kind: KIND, file: 'x.features.yaml', strict: STRICT }).violations;
  const g = checkDoc(parse(GREEN).doc, path.join(rootDir, 'docs/requirements/features/sal.features.yaml'), prefixes, new Map());
  assert(g.length === 0, '绿色 fixture 应全过: ' + JSON.stringify(g));

  const one = (body, needle, label) => {
    const doc = parse(body).doc;
    const errs = [...envErrors(body), ...checkDoc(doc, path.join(rootDir, 'docs/requirements/features/x.features.yaml'), prefixes, new Map())];
    assert(errs.some((e) => e.includes(needle)), `${label}: 未抓出（得到 ${JSON.stringify(errs)}）`);
  };
  const dupIds = new Map();
  checkDoc(parse(GREEN).doc, '/r/a.features.yaml', prefixes, dupIds);
  const d2 = checkDoc(parse(GREEN).doc, '/r/b.features.yaml', prefixes, dupIds);
  assert(d2.some((e) => e.includes('重复')), '跨文件重复 id 应被抓');

  const base = (id, extra = '') => `schema: feature-registry/v1
module: x
features:
  - id: ${id}
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a
tombstones: []
aliases: []
${extra}`;

  one(`schema: feature-registry/v1
module: x
features:
  - id: sal-ORDER-001
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a
tombstones: []
aliases: []`, '不符合', '坏 ID（小写 mod）');
  one(base('SAL-ORDER-01'), '不符合', '坏 ID（两位 NNN）');
  one(base('INV-ORDER-001'), '与文件模块 "x" 不一致', 'id 前缀 ≠ 文件模块');
  {
    const odErrs = await checkOwnerDocs(parse(`schema: feature-registry/v1
module: x
features:
  - id: X-ORDER-001
    title: t
    status: proposed
    owner-doc: docs/no-such-file.md
    acceptance: a
tombstones: []
aliases: []`).doc, 'docs/requirements/features/x.features.yaml');
    assert(odErrs.some((e) => e.includes('指向不存在的文件')), 'owner-doc 指向不存在文件应被抓: ' + JSON.stringify(odErrs));
  }
  one(base('X-ORDER-001').replace('status: proposed', 'status: approved'), '非法', '非法 status');
  one(base('ZZZ-ORDER-001'), '不在前缀表内', '前缀不在前缀表内');
  one(`schema: feature-registry/v1
module: y
features:
  - id: Y-ORDER-001
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a
tombstones: []
aliases: []`, '与文件名 "x" 不一致', 'module 键与文件名不一致');
  one(`schema: feature-registry/v1
module: x
extra-top: 1
features: []
tombstones: []
aliases: []`, '未知顶层键', '未知顶层键');

  try {
    parse(`module: x
features:
  - id: X-ORDER-001
    title [unclosed`);
    assert(false, 'malformed YAML 应抛 RegistryError');
  } catch (e) {
    assert(e instanceof RegistryError, 'malformed YAML 应报 RegistryError 而非崩溃栈');
  }

  const NUM_TEXT = `schema: feature-registry/v1
module: x
features:
  - id: 123
    title: t
    status: proposed
    owner-doc: docs/design/sales/sales-order.md
    acceptance: a
tombstones: []
aliases: []`;
  const numErrs = [...envErrors(NUM_TEXT), ...checkDoc(parse(NUM_TEXT).doc, '/r/x.features.yaml', prefixes, new Map())];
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
