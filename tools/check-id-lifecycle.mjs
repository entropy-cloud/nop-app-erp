#!/usr/bin/env node
// check-id-lifecycle.mjs — ID 生命周期门禁：解析 ID 规范族表 → 编译 grammar → 校验登记面/墓碑/别名/账本。
//
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-21-1608-1-wi1-id-namespaces-lifecycle.md
// Spec: docs/context/id-namespaces.md（语法的唯一书写处；本工具不内嵌第二份族正则）
// Ledger: docs/context/id-ledger.json（append-only，仅本工具写入）
//
// Usage:
//   node tools/check-id-lifecycle.mjs                 # 检查（exit 0/1/2）
//   node tools/check-id-lifecycle.mjs --json          # 机器可读摘要
//   node tools/check-id-lifecycle.mjs --update        # 并集写回账本（红则不写）
//   node tools/check-id-lifecycle.mjs --retire <family:key> --reason <text> [--successor <family:key>] [--owner <name>] [--date YYYY-MM-DD]
//   node tools/check-id-lifecycle.mjs --alias <family:from> <to>
//   node tools/check-id-lifecycle.mjs --self-test     # 14 类故障注入 + 绿色 fixture（内嵌，不落盘）
//
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs。
// Exit codes: 0 = pass（report-only 计数如实打印）, 1 = 结构违规, 2 = 用法错 / IO 或解析失败。

import { readFile, readdir, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import { parseRegistry, validateRegistry, validateTombstones, validateAliases, cmpCodeUnit } from './lib/registry.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

const SPEC_DOC = 'docs/context/id-namespaces.md';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const LEDGER_DOC = 'docs/context/id-ledger.json';
const FEATURES_DIR = 'docs/requirements/features';
const ANN_DIR = 'docs/annotations';
const DESIGN_DIR = 'docs/design';
const US_DOC = 'docs/requirements/2026-09-22-erp-user-stories.md';
const ROADMAPS_DIR = 'docs/roadmaps';
const TEST_INDEX = 'docs/testing/test-index.json';
const TEST_CASES = 'docs/testing/test-cases.yaml';
const DOC_REGISTRY_DOC = 'docs/context/doc-registry.yaml';
const RUN_REGISTRY_DOC = 'docs/testing/e2e-runs/registry.yaml';
const DOCS_DIR = 'docs';

const EXPECTED_FAMILIES = ['FEAT', 'TC', 'ISSUE', 'RUN', 'ANN', 'UC', 'US', 'WI', 'MC', 'GAP', 'DOC'];
const ENFORCEMENTS = new Set(['enforced', 'declared', 'external']);
const REQUIRED_COLUMNS = ['Family', 'Grammar', 'Scope', 'Allocator', 'Registry', 'Lifecycle', 'Tombstone', 'Enforcement', 'Consumers'];
const ALIAS_KINDS = new Set(['scope-token', 'shape', 'carrier', 'id']);
const LEDGER_MODES = new Set(['yes', 'no', 'never']);
const FEAT_STATUSES = new Set(['proposed', 'accepted', 'deprecated']);
const LEDGER_SCHEMA = 'id-ledger/v1';
const APPEND_ONLY_NOTE = 'append-only: written only by tools/check-id-lifecycle.mjs (--update union, --retire, --alias); never hand-edit and never delete entries';
const STRICT = true; // WI2 Phase 4：23 份登记表已迁移，严格模式生效（docs/architecture/registry-schema.md §5）。

class InputError extends Error {}

// ---------------- Markdown 表格 ----------------

// 按未转义的 | 切分；`\|` → `|`，其余 `\x` 保留反斜杠（正则 \d 等不得被吃掉）。
export function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  const cells = [];
  let buf = '';
  let esc = false;
  for (const ch of s) {
    if (esc) { buf += ch === '|' ? '|' : `\\${ch}`; esc = false; continue; }
    if (ch === '\\') { esc = true; continue; }
    if (ch === '|') { cells.push(buf.trim()); buf = ''; continue; }
    buf += ch;
  }
  if (esc) buf += '\\';
  cells.push(buf.trim());
  return cells;
}

export function findTable(lines, requiredHeaders) {
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*\|/.test(lines[i])) continue;
    const header = splitTableRow(lines[i]);
    if (!requiredHeaders.every((h) => header.includes(h))) continue;
    const rows = [];
    for (let j = i + 2; j < lines.length && /^\s*\|/.test(lines[j]); j++) rows.push(splitTableRow(lines[j]));
    return { header, rows, line: i + 1 };
  }
  return null;
}

function colIndex(header, name) {
  const i = header.indexOf(name);
  if (i < 0) throw new InputError(`表格缺少列 ${name}`);
  return i;
}

// 单元格允许带反引号与尾注（如 `enforced`（标注面）、no（WI14 后））；只取首个 token 做枚举校验。
function enumToken(cell, allowed) {
  const raw = String(cell).replace(/`/g, '').trim();
  const m = raw.match(/^([a-z]+)/);
  return m && allowed.has(m[1]) ? m[1] : null;
}

// ---------------- 规范文档解析 ----------------

export function parseSpecDoc(text) {
  const errors = [];
  const lines = text.split('\n');
  const result = { families: new Map(), order: [], ledgerKeys: new Map(), aliasRows: [], errors };

  const familyTable = findTable(lines, REQUIRED_COLUMNS);
  if (!familyTable) {
    errors.push('族表缺失：未找到含九列 Family/Grammar/Scope/Allocator/Registry/Lifecycle/Tombstone/Enforcement/Consumers 的表格');
    return result;
  }
  if (familyTable.header.length !== REQUIRED_COLUMNS.length) {
    errors.push(`族表列数应为 ${REQUIRED_COLUMNS.length}，实际 ${familyTable.header.length}（${familyTable.header.join(',')}）`);
  }
  const ix = Object.fromEntries(REQUIRED_COLUMNS.map((c) => [c, colIndex(familyTable.header, c)]));
  for (const row of familyTable.rows) {
    if (row.length !== familyTable.header.length) { errors.push(`族表行宽不匹配: ${row.join(' | ')}`); continue; }
    const fam = row[ix.Family];
    if (!fam) { errors.push('族表存在空 Family 行'); continue; }
    if (result.families.has(fam)) { errors.push(`族表重复族: ${fam}`); continue; }
    for (const col of REQUIRED_COLUMNS) if (!row[ix[col]]) errors.push(`${fam}: 列 ${col} 为空`);
    const grammarCell = row[ix.Grammar];
    const gm = grammarCell.match(/^`(.+)`$/s);
    let grammar = null;
    let re = null;
    if (!gm) errors.push(`${fam}: Grammar 必须是反引号包裹的锚定正则，得到 ${JSON.stringify(grammarCell)}`);
    else {
      grammar = gm[1];
      if (!grammar.startsWith('^') || !grammar.endsWith('$')) errors.push(`${fam}: Grammar 必须锚定 ^…$: ${grammar}`);
      try { re = new RegExp(grammar); } catch (e) { errors.push(`${fam}: Grammar 不可编译: ${e.message}`); re = /(?!)/; }
    }
    const enforcementRaw = row[ix.Enforcement];
    const enforcement = enumToken(enforcementRaw, ENFORCEMENTS);
    if (!enforcement) errors.push(`${fam}: Enforcement 非法 "${enforcementRaw}"（允许 enforced|declared|external）`);
    result.families.set(fam, {
      family: fam,
      grammar,
      re,
      scope: row[ix.Scope],
      allocator: row[ix.Allocator],
      registry: row[ix.Registry],
      lifecycle: row[ix.Lifecycle],
      tombstone: row[ix.Tombstone],
      enforcement,
      consumers: row[ix.Consumers],
    });
    result.order.push(fam);
  }
  const missing = EXPECTED_FAMILIES.filter((f) => !result.families.has(f));
  const extra = [...result.families.keys()].filter((f) => !EXPECTED_FAMILIES.includes(f));
  if (missing.length) errors.push(`族表缺少族: ${missing.join(',')}（必须恰好十族）`);
  if (extra.length) errors.push(`族表出现未登记族: ${extra.join(',')}（工具内集合只有 ${EXPECTED_FAMILIES.join(',')}）`);

  const ledgerTable = findTable(lines, ['Family', 'In Ledger', 'Key']);
  if (!ledgerTable) errors.push('账本键表缺失：未找到 Family/In Ledger/Key 表');
  else {
    const li = { fam: colIndex(ledgerTable.header, 'Family'), mode: colIndex(ledgerTable.header, 'In Ledger'), key: colIndex(ledgerTable.header, 'Key') };
    for (const row of ledgerTable.rows) {
      const fam = row[li.fam];
      if (!EXPECTED_FAMILIES.includes(fam)) { errors.push(`账本键表未知族: ${fam}`); continue; }
      if (result.ledgerKeys.has(fam)) { errors.push(`账本键表重复族: ${fam}`); continue; }
      const mode = enumToken(row[li.mode], LEDGER_MODES);
      if (!mode) { errors.push(`账本键表 ${fam}: In Ledger 非法 "${row[li.mode]}"`); continue; }
      const key = row[li.key];
      if (mode !== 'never' && (!key || key === '—')) errors.push(`账本键表 ${fam}: 入账本必须写 Key`);
      result.ledgerKeys.set(fam, { mode, key });
    }
    for (const fam of EXPECTED_FAMILIES) if (!result.ledgerKeys.has(fam)) errors.push(`账本键表缺少族: ${fam}`);
  }

  const aliasTable = findTable(lines, ['Family', 'Kind', 'Legacy form', 'Canonical / successor', 'State']);
  if (!aliasTable) errors.push('legacy 别名表缺失：未找到 Family/Kind/Legacy form/Canonical / successor/State 表');
  else {
    const ai = {
      fam: colIndex(aliasTable.header, 'Family'),
      kind: colIndex(aliasTable.header, 'Kind'),
      legacy: colIndex(aliasTable.header, 'Legacy form'),
      canonical: colIndex(aliasTable.header, 'Canonical / successor'),
      state: colIndex(aliasTable.header, 'State'),
    };
    const seen = new Set();
    const unquote = (v) => String(v).trim().replace(/^`|`$/g, '').trim();
    for (const row of aliasTable.rows) {
      const entry = { family: row[ai.fam], kind: row[ai.kind], legacy: unquote(row[ai.legacy]), canonical: unquote(row[ai.canonical]), state: row[ai.state] };
      if (!EXPECTED_FAMILIES.includes(entry.family)) { errors.push(`别名表未知族: ${entry.family}`); continue; }
      if (!ALIAS_KINDS.has(entry.kind)) { errors.push(`别名表 ${entry.family}: Kind 非法 "${entry.kind}"`); continue; }
      if (!entry.legacy || !entry.canonical || !entry.state) { errors.push(`别名表 ${entry.family}: 行字段为空`); continue; }
      const dupKey = `${entry.family}:${entry.legacy.toUpperCase()}`;
      if (seen.has(dupKey)) { errors.push(`别名表重复: ${dupKey}`); continue; }
      seen.add(dupKey);
      if (entry.kind === 'scope-token') {
        if (!/^[A-Z][A-Z0-9]*$/.test(entry.legacy)) errors.push(`别名表 ${entry.family}: scope-token 必须大写字母数字 "${entry.legacy}"`);
        if (entry.canonical !== 'crosswalk' && !/^[a-z][a-z0-9]*$/.test(entry.canonical)) errors.push(`别名表 ${entry.family}: Canonical 必须是前缀 token 或 crosswalk "${entry.canonical}"`);
        if (entry.canonical === entry.legacy) errors.push(`别名表 ${entry.family}: 别名不得自指 ${entry.legacy}`);
      }
      result.aliasRows.push(entry);
    }
    // 单向性：canonical 目标不得是同一族里另一个 legacy 源
    for (const row of result.aliasRows) {
      if (row.kind !== 'scope-token' || row.canonical === 'crosswalk') continue;
      const reverse = result.aliasRows.find((r) => r.family === row.family && r.kind === 'scope-token' && r.legacy === row.canonical);
      if (reverse) errors.push(`别名表 ${row.family}: 方向反转（${row.legacy} → ${row.canonical} 而 ${row.canonical} 又是 legacy 源）`);
    }
  }
  return result;
}

export function parsePrefixes(text) {
  const prefixes = new Set();
  for (const line of text.split('\n')) {
    const m = line.match(/^\|\s*([a-z][a-z0-9]*)\s*\|/);
    if (m) prefixes.add(m[1]);
  }
  return prefixes;
}

function scopeAliases(aliasRows) {
  const map = new Map();
  for (const row of aliasRows) {
    if (row.kind !== 'scope-token') continue;
    if (!map.has(row.family)) map.set(row.family, new Set());
    map.get(row.family).add(row.legacy.toUpperCase());
  }
  return map;
}

// ---------------- 各族登记面校验（纯函数） ----------------

function cfgIsPrefix(cfg, token) {
  return cfg.prefixes.has(String(token).toLowerCase());
}

function scopeAccepted(family, scope, cfg) {
  if (cfgIsPrefix(cfg, scope)) return true;
  const aliases = cfg.scopeAliases && cfg.scopeAliases.get(family);
  return !!(aliases && aliases.has(scope.toUpperCase()));
}

function scopeOf(id, family = 'FEAT') {
  const parts = String(id).split('-');
  if (family === 'FEAT') return parts[0] || null;
  return parts.length > 2 ? parts[1] : null;
}

export function validateFeatures(files, cfg, violations) {
  const active = new Set();
  const seen = new Map();
  for (const { name, text } of files) {
    const stem = path.basename(name).replace(/\.features\.yaml$/, '');
    let reg;
    try { reg = parseRegistry(text, { kind: 'feature-registry', file: name }); }
    catch (e) { violations.push(`${name}: 登记表不可解析: ${e.message}`); continue; }
    const doc = reg.doc;
    violations.push(...validateRegistry(reg, { kind: 'feature-registry', file: name, strict: STRICT }).violations);
    if (doc.module !== stem) violations.push(`${name}: module "${doc.module}" 与文件名 "${stem}" 不一致`);
    if (!cfgIsPrefix(cfg, stem)) violations.push(`${name}: 模块 "${stem}" 不在前缀表`);
    if (!Array.isArray(doc.features)) continue; // 共享库已报 payload 键类型
    for (const f of doc.features) {
      if (!f || typeof f.id !== 'string') { violations.push(`${name}: feature 条目缺字符串 id`); continue; }
      const id = f.id;
      if (!cfg.families.get('FEAT').re.test(id)) { violations.push(`${name}: FEAT id 语法坏: ${id}`); }
      else {
        const mod = scopeOf(id, 'FEAT');
        if (mod && mod.toUpperCase() !== stem.toUpperCase()) violations.push(`${name}: FEAT id 模块段 ${mod} 与文件模块 ${stem} 不一致`);
        if (mod && !scopeAccepted('FEAT', mod, cfg)) violations.push(`${name}: FEAT id 模块段 ${mod} 不在前缀表`);
      }
      if (seen.has(id)) { if (seen.get(id) !== name) violations.push(`${name}: FEAT id 重复: ${id}（先见于 ${seen.get(id)}）`); }
      else seen.set(id, name);
      if (typeof f.status !== 'string' || !FEAT_STATUSES.has(f.status)) violations.push(`${name}: FEAT ${id} status 非法: ${JSON.stringify(f.status)}（允许 proposed|accepted|deprecated）`);
      active.add(id);
    }
  }
  return active;
}

export function validateAnnotations(files, cfg, violations) {
  const active = new Set();
  const tombstones = [];
  const seen = new Map();
  for (const { name, text } of files) {
    const stem = path.basename(name).replace(/\.annotations\.yaml$/, '');
    let reg;
    try { reg = parseRegistry(text, { kind: 'annotation-registry', file: name }); }
    catch (e) { violations.push(`${name}: 登记表不可解析: ${e.message}`); continue; }
    const doc = reg.doc;
    violations.push(...validateRegistry(reg, { kind: 'annotation-registry', file: name, strict: STRICT }).violations);
    if (!cfgIsPrefix(cfg, stem)) violations.push(`${name}: 模块 "${stem}" 不在前缀表`);
    const records = doc.annotations;
    if (Array.isArray(records)) for (const rec of records) {
      if (!rec || typeof rec.id !== 'string') { violations.push(`${name}: 注解条目缺字符串 id`); continue; }
      if (!cfg.families.get('ANN').re.test(rec.id)) violations.push(`${name}: ANN id 语法坏: ${rec.id}`);
      else {
        const mod = scopeOf(rec.id, 'ANN');
        if (mod && mod.toUpperCase() !== stem.toUpperCase()) violations.push(`${name}: ANN id 模块段 ${mod} 与文件模块 ${stem} 不一致`);
        if (mod && !scopeAccepted('ANN', mod, cfg)) violations.push(`${name}: ANN id 模块段 ${mod} 不在前缀表`);
      }
      if (seen.has(rec.id)) { if (seen.get(rec.id) !== name) violations.push(`${name}: ANN id 重复: ${rec.id}（先见于 ${seen.get(rec.id)}）`); }
      else seen.set(rec.id, name);
      active.add(rec.id);
    }
    for (const t of reg.tombstones) {
      if (!t || typeof t !== 'object') continue; // 共享库已报记录 schema
      tombstones.push({ family: 'ANN', key: t.key, state: t.state, reason: t.reason, successor: t.successor ?? null, date: t.date, owner: t.owner, source: name });
    }
  }
  return { active, tombstones };
}

// DOC 族的输入是文档登记表（docs/context/doc-registry.yaml）：条目即身份，tombstones 区即墓碑。
// 登记表缺失时按空集处理（WI3 Phase 1 的 declared 态），不报错。
export function validateDocRegistry(text, cfg, violations) {
  const active = new Set();
  const tombstones = [];
  const name = DOC_REGISTRY_DOC;
  if (!text) return { active, tombstones, present: false };
  let reg;
  try { reg = parseRegistry(text, { kind: 'doc-registry', file: name }); }
  catch (e) { violations.push(`${name}: 登记表不可解析: ${e.message}`); return { active, tombstones, present: true }; }
  violations.push(...validateRegistry(reg, { kind: 'doc-registry', file: name, strict: STRICT }).violations);
  const records = reg.doc.documents;
  if (Array.isArray(records)) {
    const seen = new Set();
    for (const rec of records) {
      if (!rec || typeof rec.id !== 'string') { violations.push(`${name}: 文档条目缺字符串 id`); continue; }
      if (!cfg.families.get('DOC').re.test(rec.id)) violations.push(`${name}: DOC id 语法坏: ${rec.id}`);
      if (seen.has(rec.id)) violations.push(`${name}: DOC id 重复: ${rec.id}`);
      seen.add(rec.id);
      active.add(rec.id);
    }
  }
  for (const t of reg.tombstones) {
    if (!t || typeof t !== 'object') continue;
    tombstones.push({ family: 'DOC', key: t.key, state: t.state, reason: t.reason, successor: t.successor ?? null, date: t.date, owner: t.owner, source: name });
  }
  return { active, tombstones, present: true };
}

export function validateUseCases(files, cfg, violations) {
  const active = new Set();
  const seen = new Map();
  for (const { name, text } of files) {
    for (const line of text.split('\n')) {
      const m = line.match(/^##\s+(UC-[A-Za-z0-9-]+)\b/);
      if (!m) continue;
      const id = m[1];
      if (!cfg.families.get('UC').re.test(id)) violations.push(`${name}: UC id 语法坏: ${id}`);
      else {
        const scope = scopeOf(id, 'UC');
        if (!scopeAccepted('UC', scope, cfg)) violations.push(`${name}: UC scope token 未登记: ${scope}（见规范 §3 legacy 别名表）`);
      }
      if (seen.has(id)) violations.push(`${name}: UC id 重复定义: ${id}（先见于 ${seen.get(id)}）`);
      else seen.set(id, name);
      active.add(id);
    }
  }
  return active;
}

export function validateUserStories(text, cfg, violations) {
  const active = new Set();
  const seen = new Map();
  const name = US_DOC;
  for (const line of text.split('\n')) {
    const m = line.match(/^\|\s*(US-[A-Z0-9]+-\d+)\s*\|/);
    if (!m) continue;
    const id = m[1];
    if (!cfg.families.get('US').re.test(id)) violations.push(`${name}: US id 语法坏: ${id}`);
    else {
      const scope = scopeOf(id, 'US');
      if (!scopeAccepted('US', scope, cfg)) violations.push(`${name}: US scope token 未登记: ${scope}（见规范 §3 legacy 别名表）`);
    }
    if (seen.has(id)) violations.push(`${name}: US id 重复定义: ${id}（先见于 ${seen.get(id)}）`);
    else seen.set(id, name);
    active.add(id);
  }
  return active;
}

export function validateRoadmaps(files, cfg, violations) {
  const active = new Set();
  const bare = new Map(); // label → Set(roadmap stem)
  for (const { name, text } of files) {
    const stem = path.basename(name, '.md');
    const seen = new Map();
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      let m = line.match(/^- \[[ xX]\]\s+(WI\S+)/);
      if (!m) m = line.match(/^#{1,6}\s+(WI\S+)/);
      if (!m) return;
      const label = m[1];
      if (!cfg.families.get('WI').re.test(label)) violations.push(`${name}:${i + 1} WI label 语法坏: ${label}`);
      if (seen.has(label)) violations.push(`${name}:${i + 1} WI label 在本 roadmap 内重复: ${label}（先见于第 ${seen.get(label)} 行）`);
      else seen.set(label, i + 1);
      active.add(`${stem}:${label}`);
      if (!bare.has(label)) bare.set(label, new Set());
      bare.get(label).add(stem);
    });
  }
  const shared = [...bare.entries()].filter(([, stems]) => stems.size > 1).map(([label]) => label);
  return { active, shared };
}

export function validateTests(testIndexText, javaFiles, cfg, violations) {
  const active = new Set();
  const seen = new Map();
  let doc;
  try { doc = JSON.parse(testIndexText); } catch (e) { violations.push(`${TEST_INDEX}: JSON 不可解析: ${e.message}`); return active; }
  const register = (id, where) => {
    if (typeof id !== 'string') { violations.push(`${where}: tc 必须是字符串`); return; }
    if (!cfg.families.get('TC').re.test(id)) { violations.push(`${where}: TC id 语法坏: ${id}`); return; }
    const mod = scopeOf(id, 'TC');
    if (mod && !scopeAccepted('TC', mod, cfg)) violations.push(`${where}: TC 模块段 ${mod} 不在前缀表`);
    if (seen.has(id)) violations.push(`${where}: TC id 重复: ${id}（先见于 ${seen.get(id)}）`);
    else seen.set(id, where);
    active.add(id);
  };
  if (Array.isArray(doc.fluxSpecs)) for (const s of doc.fluxSpecs) register(s && s.tc, `${TEST_INDEX}:${s && s.file}`);
  else violations.push(`${TEST_INDEX}: 缺 fluxSpecs 数组`);
  if (Array.isArray(doc.unitTests)) for (const u of doc.unitTests) if (u && u.tc != null) register(u.tc, `${TEST_INDEX}:${u.file}`);
  javaFiles.forEach(({ file, name }) => {
    if (!name.includes('_TC_')) return;
    const m = name.match(/_TC_([A-Z0-9]+)(?:_[A-Z0-9]+)*_(\d{4})\.java$/);
    if (!m) { violations.push(`${file}: 文件名含 _TC_ 但无法还原 canonical id（要求 _TC_<MOD>[_<Desc>]_<NNNN>.java）`); return; }
    register(`TC-${m[1]}-${m[2]}`, file);
  });
  return active;
}

// TC 族的输入是测试用例登记表（docs/testing/test-cases.yaml）：条目即身份（含 deprecated/retired，全部可解析），
// 信封 tombstones 区即墓碑（只用于撤销错误登记）。登记表缺失时按空集处理（WI6 前的 declared 态），不报错。
export function validateTestCaseRegistry(text, cfg, violations) {
  const active = new Set();
  const tombstones = [];
  const name = TEST_CASES;
  if (!text) return { active, tombstones, present: false };
  let reg;
  try { reg = parseRegistry(text, { kind: 'test-case-registry', file: name }); }
  catch (e) { violations.push(`${name}: 登记表不可解析: ${e.message}`); return { active, tombstones, present: true }; }
  violations.push(...validateRegistry(reg, { kind: 'test-case-registry', file: name, strict: STRICT }).violations);
  const records = reg.doc.testCases;
  if (Array.isArray(records)) {
    const seen = new Set();
    for (const rec of records) {
      if (!rec || typeof rec.id !== 'string') { violations.push(`${name}: 测试用例条目缺字符串 id`); continue; }
      if (!cfg.families.get('TC').re.test(rec.id)) violations.push(`${name}: TC id 语法坏: ${rec.id}`);
      if (seen.has(rec.id)) violations.push(`${name}: TC id 重复: ${rec.id}`);
      seen.add(rec.id);
      active.add(rec.id);
    }
  }
  for (const t of reg.tombstones) {
    if (!t || typeof t !== 'object') continue; // 共享库已报记录 schema
    tombstones.push({ family: 'TC', key: t.key, state: t.state, reason: t.reason, successor: t.successor ?? null, date: t.date, owner: t.owner, source: name });
  }
  return { active, tombstones, present: true };
}

// RUN 族的输入是 RUN 登记表（docs/testing/e2e-runs/registry.yaml，WI12）：条目即身份（recorded/archived/retired 均可解析），tombstones 区即墓碑。
export function validateRunRegistry(text, cfg, violations) {
  const active = new Set();
  const tombstones = [];
  const name = RUN_REGISTRY_DOC;
  if (!text) return { active, tombstones, present: false };
  let reg;
  try { reg = parseRegistry(text, { kind: 'run-registry', file: name }); }
  catch (e) { violations.push(String(e.message).split('\n')[0]); return { active, tombstones, present: true }; }
  violations.push(...validateRegistry(reg, { kind: 'run-registry', file: name, strict: STRICT }).violations);
  const records = Array.isArray(reg.doc.runs) ? reg.doc.runs : [];
  if (Array.isArray(records)) {
    const seen = new Set();
    for (const rec of records) {
      if (!rec || typeof rec.id !== 'string') { violations.push(`${name}: RUN 条目缺字符串 id`); continue; }
      if (!cfg.families.get('RUN').re.test(rec.id)) violations.push(`${name}: RUN id 语法坏: ${rec.id}`);
      if (seen.has(rec.id)) violations.push(`${name}: RUN id 重复: ${rec.id}`);
      seen.add(rec.id);
      active.add(rec.id); // retired 条目仍可解析（墓碑终态由 registry status 或账本墓碑承载）
    }
  }
  for (const t of reg.tombstones) {
    if (!t || typeof t !== 'object') continue; // 共享库已报记录 schema
    tombstones.push({ family: 'RUN', key: t.key, state: t.state, reason: t.reason, successor: t.successor ?? null, date: t.date, owner: t.owner, source: name });
  }
  return { active, tombstones, present: true };
}

// ---------------- 文档引用扫描（declared / external 族） ----------------

const REF_SCAN = {
  ISSUE: /(?<![A-Za-z0-9_-])ISSUE-[A-Za-z0-9][A-Za-z0-9-]*/g,
  RUN: /(?<![A-Za-z0-9_-])RUN-[A-Za-z0-9][A-Za-z0-9-]*/g,
  MC: /(?<![A-Za-z0-9_-])MC-[A-Za-z0-9]+/g,
  GAP: /(?<![A-Za-z0-9_-])GAP-[A-Za-z0-9][A-Za-z0-9-]*/g,
  DOC: /(?<![A-Za-z0-9_-])DOC-[A-Za-z0-9]+/g,
};

export function scanReferences(files, cfg, violations, reportOnly) {
  const counts = {};
  for (const { name, text } of files) {
    text.split('\n').forEach((line, i) => {
      for (const [family, re] of Object.entries(REF_SCAN)) {
        const def = cfg.families.get(family);
        if (!def) continue;
        re.lastIndex = 0;
        for (const m of line.matchAll(re)) {
          const token = m[0];
          const where = `${name}:${i + 1}`;
          counts[family] = counts[family] || { valid: 0, placeholder: 0, invalid: 0 };
          if (def.re.test(token)) { counts[family].valid++; continue; }
          if (family === 'RUN' && /^RUN-ID$/.test(token)) { counts[family].placeholder++; continue; }
          if (family === 'ISSUE' && /^ISSUE-ID$/.test(token)) { counts[family].placeholder++; continue; }
          counts[family].invalid++;
          const msg = `${where}: ${family} 引用语法不符合规范 Grammar: ${token}`;
          if (def.enforcement === 'external') violations.push(msg);
          else reportOnly.push(`${msg}（${family} 登记表未交付，report-only）`);
        }
      }
    });
  }
  return counts;
}

// ---------------- 账本 ----------------

export function emptyLedger() {
  return { schema: LEDGER_SCHEMA, families: new Map() };
}

export function parseLedgerText(text) {
  const errors = [];
  const ledger = emptyLedger();
  if (!text) return { ledger, errors };
  let doc;
  try { doc = JSON.parse(text); } catch (e) { return { ledger, errors: [`${LEDGER_DOC}: JSON 不可解析: ${e.message}`] }; }
  if (doc.schema !== LEDGER_SCHEMA) errors.push(`${LEDGER_DOC}: schema 必须是 "${LEDGER_SCHEMA}"，得到 ${JSON.stringify(doc.schema)}`);
  if (!doc.families || typeof doc.families !== 'object' || Array.isArray(doc.families)) {
    errors.push(`${LEDGER_DOC}: 缺 families 映射`);
    return { ledger, errors };
  }
  const sortedUnique = (arr, label) => {
    if (!Array.isArray(arr)) { errors.push(`${LEDGER_DOC}: ${label} 必须是数组`); return; }
    for (let i = 1; i < arr.length; i++) if (String(arr[i - 1]) >= String(arr[i])) errors.push(`${LEDGER_DOC}: ${label} 未按确定性排序或含重复: ${arr[i - 1]} / ${arr[i]}`);
  };
  for (const [fam, val] of Object.entries(doc.families)) {
    if (!EXPECTED_FAMILIES.includes(fam)) { errors.push(`${LEDGER_DOC}: 未知族 ${fam}`); continue; }
    if (!val || typeof val !== 'object') { errors.push(`${LEDGER_DOC}: ${fam} 条目必须是对象`); continue; }
    const issued = new Set();
    sortedUnique(val.issued, `${fam}.issued`);
    for (const id of val.issued || []) {
      if (typeof id !== 'string' || !id) { errors.push(`${LEDGER_DOC}: ${fam}.issued 含非法 key ${JSON.stringify(id)}`); continue; }
      issued.add(id);
    }
    const tombstones = new Map();
    const tombRes = validateTombstones(val.tombstones || [], { family: fam, file: LEDGER_DOC });
    errors.push(...tombRes.violations);
    for (const t of tombRes.records) {
      if (tombstones.has(t.key)) errors.push(`${LEDGER_DOC}: ${fam} 墓碑重复 ${t.key}`);
      tombstones.set(t.key, { ...t, family: fam, source: 'ledger' });
    }
    const aliases = new Map();
    const aliasRes = validateAliases(val.aliases || [], { family: fam, file: LEDGER_DOC });
    errors.push(...aliasRes.violations);
    for (const a of aliasRes.records) {
      if (aliases.has(a.from)) errors.push(`${LEDGER_DOC}: ${fam} 别名源重复 ${a.from}`);
      aliases.set(a.from, a.to);
    }
    ledger.families.set(fam, { issued, tombstones, aliases });
  }
  return { ledger, errors };
}

export function serializeLedger(ledger) {
  const families = {};
  for (const fam of [...ledger.families.keys()].sort()) {
    const f = ledger.families.get(fam);
    families[fam] = {
      aliases: [...f.aliases.entries()].sort(([a], [b]) => cmpCodeUnit(a, b)).map(([from, to]) => ({ family: fam, from, to })),
      issued: [...f.issued].sort(),
      tombstones: [...f.tombstones.values()].sort((a, b) => cmpCodeUnit(a.key, b.key)).map((t) => ({
        family: fam,
        key: t.key,
        state: t.state,
        reason: t.reason,
        successor: t.successor ?? null,
        date: t.date,
        owner: t.owner,
      })),
    };
  }
  return JSON.stringify({ schema: LEDGER_SCHEMA, appendOnly: APPEND_ONLY_NOTE, families }, null, 2) + '\n';
}

export function cloneLedger(ledger) {
  const out = emptyLedger();
  for (const [fam, f] of ledger.families) {
    out.families.set(fam, { issued: new Set(f.issued), tombstones: new Map([...f.tombstones].map(([k, v]) => [k, { ...v }])), aliases: new Map(f.aliases) });
  }
  return out;
}

export function updateLedger(ledger, activeByFamily) {
  const next = cloneLedger(ledger);
  for (const [fam, active] of activeByFamily) {
    if (!next.families.has(fam)) next.families.set(fam, { issued: new Set(), tombstones: new Map(), aliases: new Map() });
    const f = next.families.get(fam);
    for (const id of active) f.issued.add(id);
  }
  return next;
}

// ---------------- 身份不变量（登记表 ∪ 账本） ----------------

function mergeTombstones(ledger, registryTombstones, violations) {
  const merged = new Map();
  for (const [fam, f] of ledger.families) {
    if (!merged.has(fam)) merged.set(fam, new Map());
    for (const [k, t] of f.tombstones) merged.get(fam).set(k, t);
  }
  for (const [fam, list] of registryTombstones || []) {
    if (!merged.has(fam)) merged.set(fam, new Map());
    for (const t of list) {
      const cur = merged.get(fam).get(t.key);
      if (cur) {
        if ((cur.successor || null) !== (t.successor || null)) violations.push(`[${fam}] 登记表墓碑与账本墓碑 successor 冲突: ${t.key}（${cur.successor || 'null'} vs ${t.successor || 'null'}）`);
        if ((cur.state || null) !== (t.state || null)) violations.push(`[${fam}] 登记表墓碑与账本墓碑 state 冲突: ${t.key}（${cur.state || 'null'} vs ${t.state || 'null'}）`);
      } else {
        merged.get(fam).set(t.key, t);
      }
    }
  }
  return merged;
}

export function checkIdentity({ activeByFamily, ledger, registryTombstones = new Map(), requireCompleteLedger = true }) {
  const violations = [];
  const merged = mergeTombstones(ledger, registryTombstones, violations);
  for (const fam of EXPECTED_FAMILIES) {
    const active = (activeByFamily && activeByFamily.get(fam)) || new Set();
    const f = ledger.families.get(fam) || { issued: new Set(), tombstones: new Map(), aliases: new Map() };
    const tombstones = merged.get(fam) || new Map();
    const aliases = f.aliases;

    const resolve = (id, seen = new Set()) => {
      if (active.has(id) || tombstones.has(id)) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      if (aliases.has(id)) return resolve(aliases.get(id), seen);
      return false;
    };

    if (requireCompleteLedger) for (const id of active) if (!f.issued.has(id)) violations.push(`[${fam}] active id 未入账本（运行 --update）: ${id}`);
    for (const id of f.issued) if (!resolve(id)) violations.push(`[${fam}] 账本 id 不可解析（被删除且无墓碑/别名）: ${id}`);

    for (const [key, t] of tombstones) {
      if (active.has(key)) violations.push(`[${fam}] 墓碑与 active 重叠: ${key}`);
      if (!t.reason || !String(t.reason).trim()) violations.push(`[${fam}] 墓碑缺 reason: ${key}`);
      if (!t.date) violations.push(`[${fam}] 墓碑缺 date: ${key}`);
      if (!t.owner) violations.push(`[${fam}] 墓碑缺 owner: ${key}`);
      if (t.successor) {
        if (t.successor === key) violations.push(`[${fam}] 墓碑 successor 自指: ${key}`);
        else if (!resolve(t.successor)) violations.push(`[${fam}] 墓碑 successor 不可解析: ${key} → ${t.successor}`);
      }
    }

    for (const [from, to] of aliases) {
      if (active.has(from)) violations.push(`[${fam}] 别名源不得同时 active: ${from}`);
      if (from === to) violations.push(`[${fam}] 别名自指: ${from}`);
      if (!resolve(to)) violations.push(`[${fam}] 别名目标不可解析: ${from} → ${to}`);
      const seen = new Set([from]);
      let cur = to;
      while (aliases.has(cur)) {
        if (seen.has(cur)) { violations.push(`[${fam}] 别名成环: ${[...seen].join(' → ')} → ${cur}`); break; }
        seen.add(cur);
        cur = aliases.get(cur);
      }
    }
  }
  return violations;
}

// ---------------- 汇总检查 ----------------

export function checkAll(inputs, opts = {}) {
  const violations = [];
  const reportOnly = [];
  const counts = {};
  const spec = parseSpecDoc(inputs.specText);
  violations.push(...spec.errors);
  const cfg = { prefixes: inputs.prefixes, families: spec.families, scopeAliases: scopeAliases(spec.aliasRows) };

  const activeByFamily = new Map();
  let registryTombstones = new Map();
  if (spec.families.has('FEAT')) {
    const active = validateFeatures(inputs.featureFiles || [], cfg, violations);
    activeByFamily.set('FEAT', active);
    counts.FEAT = active.size;
  }
  if (spec.families.has('ANN')) {
    const ann = validateAnnotations(inputs.annFiles || [], cfg, violations);
    activeByFamily.set('ANN', ann.active);
    counts.ANN = ann.active.size;
    registryTombstones.set('ANN', ann.tombstones);
  }
  if (spec.families.has('DOC')) {
    const doc = validateDocRegistry(inputs.docRegistryText, cfg, violations);
    activeByFamily.set('DOC', doc.active);
    counts.DOC = doc.active.size;
    if (doc.tombstones.length) registryTombstones.set('DOC', doc.tombstones);
  }
  if (spec.families.has('UC')) {
    const active = validateUseCases(inputs.ucFiles || [], cfg, violations);
    activeByFamily.set('UC', active);
    counts.UC = active.size;
  }
  if (spec.families.has('US')) {
    const active = validateUserStories(inputs.usText || '', cfg, violations);
    activeByFamily.set('US', active);
    counts.US = active.size;
  }
  if (spec.families.has('WI')) {
    const wi = validateRoadmaps(inputs.roadmapFiles || [], cfg, violations);
    activeByFamily.set('WI', wi.active);
    counts.WI = wi.active.size;
    if (wi.shared.length) reportOnly.push(`WI 裸 label 跨 roadmap 重名 ${wi.shared.length} 个（账本键已 roadmap 全限定）: ${wi.shared.join(', ')}`);
  }
  if (spec.families.has('TC')) {
    const active = validateTests(inputs.testIndexText || '', inputs.javaFiles || [], cfg, violations);
    const tcReg = validateTestCaseRegistry(inputs.testCaseRegistryText, cfg, violations);
    for (const id of tcReg.active) active.add(id);
    activeByFamily.set('TC', active);
    counts.TC = active.size;
    if (tcReg.tombstones.length) registryTombstones.set('TC', tcReg.tombstones);
  }
  if (spec.families.has('RUN')) {
    const runReg = validateRunRegistry(inputs.runRegistryText, cfg, violations);
    activeByFamily.set('RUN', runReg.active);
    counts.RUN = runReg.active.size;
    if (runReg.tombstones.length) registryTombstones.set('RUN', runReg.tombstones);
  }

  const refCounts = scanReferences(inputs.docFiles || [], cfg, violations, reportOnly);
  const planWork = scanPlanWorkItems(inputs.planFiles || []);
  if (planWork.legacy) reportOnly.push(`plan frontmatter work-item: 异构形态 ${planWork.legacy}/${planWork.total}（归 WI9/WI16 统一）`);

  const parsed = parseLedgerText(opts.ledgerOverride ?? inputs.ledgerText);
  violations.push(...parsed.errors);
  const ledger = parsed.ledger;
  for (const [fam, f] of ledger.families) {
    const lk = spec.ledgerKeys.get(fam);
    if (!lk) continue;
    const used = f.issued.size + f.tombstones.size + f.aliases.size;
    if (lk.mode === 'never' && used) violations.push(`[${fam}] enforcement=external 的族永不入账本（见规范 §5.2）`);
    if (lk.mode === 'no' && used) violations.push(`[${fam}] 登记表交付前不入账本（见规范 §5.2）`);
  }
  const identity = checkIdentity({
    activeByFamily,
    ledger,
    registryTombstones,
    requireCompleteLedger: opts.requireCompleteLedger !== false,
  });
  violations.push(...identity);

  const led = { present: !!(opts.ledgerOverride ?? inputs.ledgerText), issued: 0, tombstones: 0, aliases: 0 };
  for (const f of ledger.families.values()) { led.issued += f.issued.size; led.tombstones += f.tombstones.size; led.aliases += f.aliases.size; }

  return { violations, reportOnly, counts, spec, ledger, activeByFamily, refCounts, planWork, ledgerSummary: led };
}

export function scanPlanWorkItems(files) {
  const forms = new Map();
  let total = 0;
  let canonical = 0;
  for (const { text } of files) {
    const m = text.match(/^work-item:\s*(.+)$/m);
    if (!m) continue;
    const v = m[1].trim().replace(/^["']|["']$/g, '');
    total++;
    if (/^M\d+-WI\d+$/.test(v) || /^local:/.test(v)) canonical++;
    forms.set(v, (forms.get(v) || 0) + 1);
  }
  return { total, canonical, legacy: total - canonical, forms };
}

// ---------------- 磁盘装载 ----------------

async function readDirFiles(dir, ext) {
  const entries = await readdir(path.join(rootDir, dir), { withFileTypes: true });
  const out = [];
  for (const e of entries) {
    if (e.isFile() && e.name.endsWith(ext)) out.push({ name: `${dir}/${e.name}`, text: await readFile(path.join(rootDir, dir, e.name), 'utf8') });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

async function walkDocs(dir, out) {
  const entries = await readdir(path.join(rootDir, dir), { withFileTypes: true });
  for (const e of entries) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) await walkDocs(rel, out);
    else if (e.name.endsWith('.md')) out.push({ name: rel, text: await readFile(path.join(rootDir, rel), 'utf8') });
  }
  return out;
}

async function walkJava(dir, out) {
  let entries;
  try { entries = await readdir(path.join(rootDir, dir), { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) await walkJava(rel, out);
    else if (e.name.endsWith('.java') && e.name.includes('_TC_')) out.push({ file: rel, name: e.name });
  }
  return out;
}

async function loadInputs() {
  const specText = await readFile(path.join(rootDir, SPEC_DOC), 'utf8');
  const prefixText = await readFile(path.join(rootDir, PREFIX_DOC), 'utf8');
  const prefixes = parsePrefixes(prefixText);
  if (!prefixes.size) throw new InputError(`无法从前缀表解析 token: ${PREFIX_DOC}`);

  const docFiles = await walkDocs(DOCS_DIR, []);
  const featureFiles = await readDirFiles(FEATURES_DIR, '.features.yaml');
  const annFiles = await readDirFiles(ANN_DIR, '.annotations.yaml');
  const ucFiles = docFiles.filter((f) => new RegExp(`^${DESIGN_DIR}/[^/]+/use-cases\\.md$`).test(f.name));
  const usText = (docFiles.find((f) => f.name === US_DOC) || {}).text || await readFile(path.join(rootDir, US_DOC), 'utf8');
  const roadmapFiles = docFiles.filter((f) => new RegExp(`^${ROADMAPS_DIR}/[^/]+\\.md$`).test(f.name) && !/README\.md$/.test(f.name));
  const planFiles = docFiles.filter((f) => f.name.startsWith('docs/plans/'));
  const testIndexText = await readFile(path.join(rootDir, TEST_INDEX), 'utf8');
  const testCaseRegistryPath = path.join(rootDir, TEST_CASES);
  const testCaseRegistryText = existsSync(testCaseRegistryPath) ? await readFile(testCaseRegistryPath, 'utf8') : null;

  const javaFiles = [];
  const top = await readdir(rootDir, { withFileTypes: true });
  for (const e of top) {
    if (!e.isDirectory() || !/^module-/.test(e.name)) continue;
    const testDir = `${e.name}/src/test/java`;
    if (existsSync(path.join(rootDir, testDir))) await walkJava(testDir, javaFiles);
  }

  const ledgerPath = path.join(rootDir, LEDGER_DOC);
  const ledgerText = existsSync(ledgerPath) ? await readFile(ledgerPath, 'utf8') : null;
  const docRegistryPath = path.join(rootDir, DOC_REGISTRY_DOC);
  const docRegistryText = existsSync(docRegistryPath) ? await readFile(docRegistryPath, 'utf8') : null;
  const runRegistryPath = path.join(rootDir, RUN_REGISTRY_DOC);
  const runRegistryText = existsSync(runRegistryPath) ? await readFile(runRegistryPath, 'utf8') : null;

  return { specText, prefixes, docFiles, featureFiles, annFiles, ucFiles, usText, roadmapFiles, planFiles, testIndexText, testCaseRegistryText, javaFiles, ledgerText, docRegistryText, runRegistryText };
}

// ---------------- 输出 ----------------

function printHuman(result) {
  console.log('[check-id-lifecycle] ID 生命周期检查');
  console.log(`  规范: ${SPEC_DOC}（${result.spec.order.length} 族：${result.spec.order.join(' ')}）`);
  console.log(`  登记面: ${Object.entries(result.counts).map(([k, v]) => `${k}=${v}`).join(' · ')}`);
  console.log(`  账本: ${result.ledgerSummary.present ? `${result.ledgerSummary.issued} issued · ${result.ledgerSummary.tombstones} tombstones · ${result.ledgerSummary.aliases} aliases` : '缺失（运行 --update 生成）'}`);
  const refs = Object.entries(result.refCounts || {}).map(([k, v]) => `${k}(valid=${v.valid},placeholder=${v.placeholder},invalid=${v.invalid})`);
  if (refs.length) console.log(`  引用面: ${refs.join(' · ')}`);
  for (const r of result.reportOnly) console.log(`  report-only: ${r}`);
  if (result.violations.length) {
    console.error(`[check-id-lifecycle] 结构违规 ${result.violations.length} 项:`);
    for (const v of result.violations) console.error(`  - ${v}`);
    console.error('[check-id-lifecycle] FAIL');
  } else {
    console.log('[check-id-lifecycle] OK');
  }
}

function toJson(result) {
  return {
    ok: result.violations.length === 0,
    families: result.spec.order,
    counts: result.counts,
    references: result.refCounts,
    ledger: result.ledgerSummary,
    violations: result.violations,
    reportOnly: result.reportOnly,
  };
}

// ---------------- 写路径：--update / --retire / --alias ----------------

function parseKey(text, families, what) {
  const idx = text.indexOf(':');
  const fam = idx < 0 ? null : text.slice(0, idx);
  const key = idx < 0 ? text : text.slice(idx + 1);
  if (!fam || !families.has(fam) || !key) throw new InputError(`${what} 必须是 <family:key>，得到 ${JSON.stringify(text)}`);
  return { family: fam, key };
}

async function writeLedger(ledger) {
  await writeFile(path.join(rootDir, LEDGER_DOC), serializeLedger(ledger), 'utf8');
}

async function runUpdate() {
  const inputs = await loadInputs();
  const result = checkAll(inputs, { requireCompleteLedger: false });
  if (result.violations.length) { printHuman(result); return 1; }
  const next = updateLedger(result.ledger, result.activeByFamily);
  await writeLedger(next);
  console.log(`[check-id-lifecycle] --update: 并集写回 ${LEDGER_DOC}（永不删除条目）`);
  const after = checkAll({ ...inputs, ledgerText: serializeLedger(next) });
  printHuman(after);
  return after.violations.length ? 1 : 0;
}

async function runRetire(args) {
  const idx = args.indexOf('--retire');
  const target = args[idx + 1];
  const reasonIdx = args.indexOf('--reason');
  const reason = reasonIdx >= 0 ? args[reasonIdx + 1] : null;
  const succIdx = args.indexOf('--successor');
  const successorArg = succIdx >= 0 ? args[succIdx + 1] : null;
  const ownerIdx = args.indexOf('--owner');
  const owner = ownerIdx >= 0 ? args[ownerIdx + 1] : 'wi1-executor';
  const dateIdx = args.indexOf('--date');
  const date = dateIdx >= 0 ? args[dateIdx + 1] : new Date().toISOString().slice(0, 10);
  if (!target) { console.error('usage: --retire <family:key> --reason <text> [--successor <family:key>] [--owner <name>] [--date YYYY-MM-DD]'); return 2; }
  if (!reason) { console.error('--retire 需要 --reason'); return 2; }

  const inputs = await loadInputs();
  if (!inputs.ledgerText) { console.error(`[check-id-lifecycle] 账本不存在，先运行 --update: ${LEDGER_DOC}`); return 2; }
  const spec = parseSpecDoc(inputs.specText);
  const { family, key } = parseKey(target, spec.families, '--retire');
  const successor = successorArg ? parseKey(successorArg, spec.families, '--successor') : null;
  if (successor && successor.family !== family) { console.error('--successor 必须同族'); return 2; }
  const guard = retireRegistryGuard({ family, key, registryIds: registryTcIds(inputs.testCaseRegistryText) });
  if (guard) { console.error(`[check-id-lifecycle] 拒绝 --retire: ${guard}`); return 2; }

  const parsed = parseLedgerText(inputs.ledgerText);
  if (parsed.errors.length) { parsed.errors.forEach((e) => console.error(e)); return 1; }
  const next = cloneLedger(parsed.ledger);
  if (!next.families.has(family)) next.families.set(family, { issued: new Set(), tombstones: new Map(), aliases: new Map() });
  const f = next.families.get(family);
  f.issued.add(key);
  f.tombstones.set(key, { family, key, state: 'retired', reason, successor: successor ? successor.key : null, date, owner, source: 'ledger' });

  const result = checkAll(inputs, { ledgerOverride: serializeLedger(next) });
  if (result.violations.length) { printHuman(result); return 1; }
  await writeLedger(next);
  console.log(`[check-id-lifecycle] --retire ${family}:${key} → 已写入 ${LEDGER_DOC}`);
  return 0;
}

// 退役只改登记表 status：对仍在登记表内的 TC 使用 --retire 会造成「墓碑与 active 重叠」，直接拒绝。
export function retireRegistryGuard({ family, key, registryIds }) {
  if (family !== 'TC') return null;
  if (!registryIds || !registryIds.has(key)) return null;
  return `TC ${key} 仍在 ${TEST_CASES} 登记表内：退役请把条目 status 改为 retired（并停用其 spec 标注），不要用 --retire 写账本墓碑（会造成墓碑与 active 重叠）`;
}

function registryTcIds(text) {
  if (!text) return new Set();
  try {
    const reg = parseRegistry(text, { kind: 'test-case-registry', file: TEST_CASES });
    const records = Array.isArray(reg.doc.testCases) ? reg.doc.testCases : [];
    return new Set(records.filter((e) => e && typeof e.id === 'string').map((e) => e.id));
  } catch (e) {
    throw new InputError(`${TEST_CASES}: 不可解析: ${e.message}`);
  }
}

async function runAlias(args) {
  const idx = args.indexOf('--alias');
  const fromArg = args[idx + 1];
  const toArg = args[idx + 2];
  if (!fromArg || !toArg) { console.error('usage: --alias <family:from> <to|family:to>'); return 2; }
  const inputs = await loadInputs();
  if (!inputs.ledgerText) { console.error(`[check-id-lifecycle] 账本不存在，先运行 --update: ${LEDGER_DOC}`); return 2; }
  const spec = parseSpecDoc(inputs.specText);
  const { family, key: from } = parseKey(fromArg, spec.families, '--alias from');
  const to = toArg.startsWith(`${family}:`) ? toArg.slice(family.length + 1) : toArg;

  const parsed = parseLedgerText(inputs.ledgerText);
  if (parsed.errors.length) { parsed.errors.forEach((e) => console.error(e)); return 1; }
  const next = cloneLedger(parsed.ledger);
  if (!next.families.has(family)) next.families.set(family, { issued: new Set(), tombstones: new Map(), aliases: new Map() });
  const f = next.families.get(family);
  f.issued.add(from);
  f.aliases.set(from, to);

  const result = checkAll(inputs, { ledgerOverride: serializeLedger(next) });
  if (result.violations.length) { printHuman(result); return 1; }
  await writeLedger(next);
  console.log(`[check-id-lifecycle] --alias ${family}:${from} → ${to} 已写入 ${LEDGER_DOC}`);
  return 0;
}

// ---------------- --self-test（14 类故障注入 + 绿色 fixture，内嵌不落盘） ----------------

const FIXTURE_GRAMMARS = {
  FEAT: '^[A-Z][A-Z0-9]*-(?:[A-Z][A-Z0-9]*)(?:_[A-Z][A-Z0-9]*)?-\\d{3}$',
  TC: '^TC-[A-Z][A-Z0-9]*-\\d{4}$',
  ISSUE: '^ISSUE-[A-Z][A-Z0-9]*-\\d{4}$',
  RUN: '^RUN-\\d{8}T\\d{6}Z(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?$',
  ANN: '^ANN-[A-Z][A-Z0-9]*-\\d{3}$',
  UC: '^UC-[A-Z][A-Z0-9]*-\\d{2,3}$',
  US: '^US-[A-Z][A-Z0-9]*-\\d{2}$',
  WI: '^(?:WI\\d+|WI-[A-Z][A-Z0-9]*)$',
  MC: '^MC-\\d{2}$',
  GAP: '^GAP-[a-z0-9][a-z0-9-]*$',
  DOC: '^DOC-\\d{4}$',
};

export function fixtureSpecText({ families = EXPECTED_FAMILIES, grammarOverrides = {} } = {}) {
  const esc = (s) => s.replace(/\|/g, '\\|');
  const famRows = families.map((fam) => {
    const enforcement = fam === 'MC' || fam === 'GAP' ? 'external' : fam === 'ISSUE' ? 'declared' : 'enforced'; // RUN enforced 自 WI12（registry.yaml 交付）
    return `| ${fam} | \`${esc(grammarOverrides[fam] ?? FIXTURE_GRAMMARS[fam])}\` | scope | alloc | reg | life | tomb | ${enforcement} | cons |`;
  });
  const ledgerRows = EXPECTED_FAMILIES.map((fam) => {
    const mode = ['FEAT', 'TC', 'ANN', 'UC', 'US', 'WI', 'DOC', 'RUN'].includes(fam) ? 'yes' : fam === 'ISSUE' ? 'no' : 'never'; // RUN yes 自 WI12
    return `| ${fam} | ${mode} | ${mode === 'never' ? '—' : fam === 'WI' ? '<roadmap-stem>:<label>' : '<id>'} |`;
  });
  return [
    '# fixture spec',
    '',
    '| Family | Grammar | Scope | Allocator | Registry | Lifecycle | Tombstone | Enforcement | Consumers |',
    '|---|---|---|---|---|---|---|---|---|',
    ...famRows,
    '',
    '| Family | In Ledger | Key |',
    '|---|---|---|',
    ...ledgerRows,
    '',
    '| Family | Kind | Legacy form | Canonical / successor | State |',
    '|---|---|---|---|---|',
    '| UC | scope-token | `MAIN` | `mnt` | resolved |',
    '| US | scope-token | `PO` | `pur` | resolved |',
  ].join('\n');
}

export function fixtureCfg(overrides = {}) {
  const spec = parseSpecDoc(fixtureSpecText());
  return {
    prefixes: new Set(['sal', 'fin', 'inv', 'md', 'mnt', 'notify', 'pur', 'ct', 'hr', 'b2b', 'log', 'mfg']),
    families: spec.families,
    scopeAliases: scopeAliases(spec.aliasRows),
    ...overrides,
  };
}

function fixtureIdentity({ active = {}, issued = {}, tombstones = {}, aliases = {}, registryTombstones = {}, requireCompleteLedger = true } = {}) {
  const families = new Map();
  for (const fam of EXPECTED_FAMILIES) {
    families.set(fam, {
      issued: new Set(issued[fam] || []),
      tombstones: new Map((tombstones[fam] || []).map((t) => [t.key, { family: fam, state: 'retired', reason: 'fixture', date: '2026-12-21', owner: 'fixture', successor: null, ...t }])),
      aliases: new Map((aliases[fam] || []).map((a) => [a.from, a.to])),
    });
  }
  const activeByFamily = new Map(Object.entries(active).map(([k, v]) => [k, new Set(v)]));
  const reg = new Map(Object.entries(registryTombstones).map(([k, v]) => [k, v]));
  const violations = checkIdentity({ activeByFamily, ledger: { families }, registryTombstones: reg, requireCompleteLedger });
  return violations;
}

export function selfTest() {
  const fails = [];
  const assert = (cond, msg) => { if (!cond) fails.push(msg); };
  const has = (arr, needle, label) => assert(arr.some((v) => String(v).includes(needle)), `${label}: 未抓出（得到 ${JSON.stringify(arr)}）`);

  // 绿色 fixture 零误报
  {
    const cfg = fixtureCfg();
    const v = [];
    const feat = validateFeatures([{ name: 'sal.features.yaml', text: 'schema: feature-registry/v1\nmodule: sal\nfeatures:\n  - id: SAL-ORDER-001\n    status: accepted\ntombstones: []\naliases: []\n' }], cfg, v);
    const ann = validateAnnotations([{ name: 'sal.annotations.yaml', text: 'schema: annotation-registry/v1\nannotations:\n  - id: ANN-SAL-001\ntombstones: []\naliases: []\n' }], cfg, v);
    const uc = validateUseCases([{ name: 'docs/design/sales/use-cases.md', text: '## UC-SAL-01 下单\n' }], cfg, v);
    const us = validateUserStories('| US-PO-01 | x |\n', cfg, v);
    const wi = validateRoadmaps([{ name: 'sales-roadmap.md', text: '- [ ] WI1 事项\n' }], cfg, v);
    const tc = validateTests(JSON.stringify({ fluxSpecs: [{ file: 'a.ts', tc: 'TC-SAL-0001' }] }), [], cfg, v);
    assert(v.length === 0, `绿色 fixture 应零违规: ${JSON.stringify(v)}`);
    const identity = fixtureIdentity({
      active: { FEAT: [...feat], ANN: [...ann.active], UC: [...uc], US: [...us], WI: [...wi.active], TC: [...tc] },
      issued: { FEAT: [...feat], ANN: [...ann.active], UC: [...uc], US: [...us], WI: [...wi.active], TC: [...tc] },
    });
    assert(identity.length === 0, `绿色账本 fixture 应零违规: ${JSON.stringify(identity)}`);
  }
  // (1) 规范缺族
  {
    const spec = parseSpecDoc(fixtureSpecText({ families: EXPECTED_FAMILIES.filter((f) => f !== 'WI') }));
    has(spec.errors, '缺少族', '(1) 规范缺族');
  }
  // (2) grammar 不可编译
  {
    const spec = parseSpecDoc(fixtureSpecText({ grammarOverrides: { FEAT: '^[A-Z' } }));
    has(spec.errors, '不可编译', '(2) grammar 不可编译');
  }
  // (3) FEAT 重复 id
  {
    const v = [];
    validateFeatures([{ name: 'sal.features.yaml', text: 'module: sal\nfeatures:\n  - id: SAL-ORDER-001\n    status: accepted\n  - id: SAL-ORDER-001\n    status: accepted\n' }], fixtureCfg(), v);
    has(v, '重复', '(3) FEAT 重复 id');
  }
  // (4) FEAT module 不匹配
  {
    const v = [];
    validateFeatures([{ name: 'sal.features.yaml', text: 'module: sal\nfeatures:\n  - id: FIN-VOUCHER-001\n    status: accepted\n' }], fixtureCfg(), v);
    has(v, '不一致', '(4) FEAT module 不匹配');
  }
  // (5) 非法 status
  {
    const v = [];
    validateFeatures([{ name: 'sal.features.yaml', text: 'module: sal\nfeatures:\n  - id: SAL-ORDER-001\n    status: approved\n' }], fixtureCfg(), v);
    has(v, 'status 非法', '(5) 非法 status');
  }
  // (6) ANN id 坏
  {
    const v = [];
    validateAnnotations([{ name: 'sal.annotations.yaml', text: 'annotations:\n  - id: ANN-sal-1\n' }], fixtureCfg(), v);
    has(v, '语法坏', '(6) ANN id 坏');
  }
  // (7) UC scope token 未登记
  {
    const v = [];
    validateUseCases([{ name: 'docs/design/sales/use-cases.md', text: '## UC-ZZZ-01 x\n' }], fixtureCfg(), v);
    has(v, 'scope token 未登记', '(7) UC scope token 未登记');
  }
  // (8) WI 重复
  {
    const v = [];
    validateRoadmaps([{ name: 'sales-roadmap.md', text: '- [ ] WI1 a\n- [x] WI1 b\n' }], fixtureCfg(), v);
    has(v, '重复', '(8) WI 重复');
  }
  // (9) TC MOD 越界
  {
    const v = [];
    validateTests(JSON.stringify({ fluxSpecs: [{ file: 'a.ts', tc: 'TC-ZZZ-0001' }] }), [], fixtureCfg(), v);
    has(v, '不在前缀表', '(9) TC MOD 越界');
  }
  // (10) 墓碑与 active 重叠
  {
    const v = fixtureIdentity({ active: { FEAT: ['SAL-ORDER-001'] }, issued: { FEAT: ['SAL-ORDER-001'] }, tombstones: { FEAT: [{ key: 'SAL-ORDER-001' }] } });
    has(v, '墓碑与 active 重叠', '(10) 墓碑与 active 重叠');
  }
  // (11) successor 悬空
  {
    const v = fixtureIdentity({ issued: { FEAT: ['SAL-OLD-001'] }, tombstones: { FEAT: [{ key: 'SAL-OLD-001', successor: 'SAL-GHOST-999' }] } });
    has(v, 'successor 不可解析', '(11) successor 悬空');
  }
  // (12) 别名成环
  {
    const v = fixtureIdentity({ issued: { FEAT: ['SAL-A-001', 'SAL-B-001'] }, aliases: { FEAT: [{ from: 'SAL-A-001', to: 'SAL-B-001' }, { from: 'SAL-B-001', to: 'SAL-A-001' }] } });
    has(v, '别名成环', '(12) 别名成环');
  }
  // (13) 账本 id 被删
  {
    const v = fixtureIdentity({ issued: { FEAT: ['SAL-OLD-001'] } });
    has(v, '不可解析', '(13) 账本 id 被删');
  }
  // (14) active id 未入账本
  {
    const v = fixtureIdentity({ active: { FEAT: ['SAL-ORDER-001'] }, issued: {} });
    has(v, '未入账本', '(14) active id 未入账本');
  }
  // 附加：登记表墓碑与账本墓碑冲突
  {
    const v = fixtureIdentity({
      issued: { FEAT: ['SAL-OLD-001'] },
      tombstones: { FEAT: [{ key: 'SAL-OLD-001', successor: 'SAL-NEW-001' }] },
      registryTombstones: { FEAT: [{ key: 'SAL-OLD-001', successor: 'SAL-OTHER-001', state: 'retired', reason: 'r', date: 'd', owner: 'o' }] },
    });
    has(v, '冲突', '附加: 登记表/账本墓碑冲突');
  }
  // 附加：DOC 族绿色样例与坏语法样例（登记表缺失 = 空集不报错）
  {
    const v = [];
    const missing = validateDocRegistry(null, fixtureCfg(), v);
    assert(missing.active.size === 0 && v.length === 0, `DOC 登记表缺失应为空集且零违规: ${JSON.stringify(v)}`);
    const green = 'schema: doc-registry/v1\ndocuments:\n  - id: DOC-0001\n    path: docs/index.md\n    status: active\n    owner: common\n    features: []\ntombstones: []\naliases: []\n';
    const res = validateDocRegistry(green, fixtureCfg(), v);
    assert(v.length === 0, `DOC 绿色 fixture 应零违规: ${JSON.stringify(v)}`);
    assert(res.active.has('DOC-0001'), 'DOC 绿色 fixture 应收集 active id');
    const bad = [];
    validateDocRegistry(green.replace('DOC-0001', 'DOC-1'), fixtureCfg(), bad);
    has(bad, 'DOC id 语法坏', '附加: DOC 坏语法');
  }
  // 附加：TC 登记表装载并入可解析面（retired 条目可解析；登记表移除后不可解析）
  {
    const green = 'schema: test-case-registry/v1\ntestCases:\n  - id: TC-SAL-0001\n    features:\n      - SAL-ORDER-001\n    type: e2e\n    automation: automated\n    owner: sal\n    issue: []\n    status: retired\ntombstones: []\naliases: []\n';
    const v = [];
    const tcReg = validateTestCaseRegistry(green, fixtureCfg(), v);
    assert(v.length === 0, `TC 登记表绿色 fixture 应零违规: ${JSON.stringify(v)}`);
    assert(tcReg.active.has('TC-SAL-0001'), 'TC 登记表应把 retired 条目收进可解析集合');
    const kept = fixtureIdentity({ active: { TC: [...tcReg.active] }, issued: { TC: ['TC-SAL-0001'] } });
    assert(kept.length === 0, `账本 TC 在登记表内（retired）应可解析: ${JSON.stringify(kept)}`);
    const removed = fixtureIdentity({ active: { TC: [] }, issued: { TC: ['TC-SAL-0001'] } });
    has(removed, '不可解析', '附加: 登记表移除后 TC 不可解析');
  }
  // 附加：登记表 TC 墓碑并入 registryTombstones（successor 悬空被抓）
  {
    const v = fixtureIdentity({
      issued: { TC: ['TC-SAL-0002'] },
      registryTombstones: { TC: [{ key: 'TC-SAL-0002', state: 'retired', reason: 'r', date: '2026-12-21', owner: 'o', successor: 'TC-SAL-9999' }] },
    });
    has(v, 'successor 不可解析', '附加: 登记表 TC 墓碑并入');
  }
  // 附加：--update 并集语义（TC 分配路径：只增不删、序列化往返）
  {
    const ledger = emptyLedger();
    ledger.families.set('TC', { issued: new Set(['TC-FIN-0001']), tombstones: new Map(), aliases: new Map() });
    const next = updateLedger(ledger, new Map([['TC', new Set(['TC-FIN-0001', 'TC-SAL-0100'])]]));
    const round = parseLedgerText(serializeLedger(next));
    const issued = round.ledger.families.get('TC').issued;
    assert(round.errors.length === 0, `--update 并集序列化应可回读: ${JSON.stringify(round.errors)}`);
    assert(issued.has('TC-FIN-0001') && issued.has('TC-SAL-0100') && issued.size === 2, '--update 并集：新增 TC 且不删除既有');
    assert(!ledger.families.get('TC').issued.has('TC-SAL-0100'), 'updateLedger 不得修改原账本');
  }
  // 附加：--retire 对登记表内 TC 的守卫
  {
    assert(retireRegistryGuard({ family: 'TC', key: 'TC-SAL-0001', registryIds: new Set(['TC-SAL-0001']) }) !== null, '--retire 应拒绝登记表内的 TC');
    assert(retireRegistryGuard({ family: 'TC', key: 'TC-SAL-0099', registryIds: new Set(['TC-SAL-0001']) }) === null, '--retire 应允许登记表外的 TC');
    assert(retireRegistryGuard({ family: 'FEAT', key: 'SAL-ORDER-001', registryIds: new Set(['TC-SAL-0001']) }) === null, '--retire 守卫只约束 TC 族');
  }

  // 附加：RUN 登记表（WI12）绿色样例与坏 id 样例（缺失 = 空集不报错）
  {
    const v = [];
    const missing = validateRunRegistry(null, fixtureCfg(), v);
    assert(missing.active.size === 0 && v.length === 0 && !missing.present, `RUN 登记表缺失应为空集且零违规: ${JSON.stringify(v)}`);
    const green = 'schema: run-registry/v1\nruns:\n  - id: RUN-20261222T090000Z-sal-return\n    commit: abc\n    startedAt: "2026-12-22T09:00:00Z"\n    status: recorded\n    reportPath: docs/testing/e2e-runs/RUN-20261222T090000Z-sal-return/report.json\n    summary:\n      total: 1\n      passed: 1\n      failed: 0\n      skipped: 0\ntombstones: []\naliases: []\n';
    const res = validateRunRegistry(green, fixtureCfg(), v);
    assert(v.length === 0, `RUN 登记表绿色 fixture 应零违规: ${JSON.stringify(v)}`);
    assert(res.active.has('RUN-20261222T090000Z-sal-return'), 'RUN 登记表应收集条目 id');
    const bad = [];
    validateRunRegistry(green.replace('RUN-20261222T090000Z-sal-return', 'RUN-bad'), fixtureCfg(), bad);
    has(bad, 'RUN id 语法坏', '附加: RUN 登记表坏 id');
    const kept = fixtureIdentity({ active: { RUN: [...res.active] }, issued: { RUN: [...res.active] } });
    assert(kept.length === 0, `RUN 账本绿色应零违规: ${JSON.stringify(kept)}`);
    const removed = fixtureIdentity({ active: { RUN: [] }, issued: { RUN: ['RUN-20261222T090000Z-sal-return'] } });
    has(removed, '不可解析', '附加: RUN 登记表清空后账本条目不可解析');
  }

  if (fails.length) {
    for (const f of fails) console.error(`[self-test] FAIL: ${f}`);
    console.error(`[check-id-lifecycle] self-test FAIL (${fails.length})`);
    return 1;
  }
  console.log('[check-id-lifecycle] self-test OK (14 fault classes + 绿色 fixture + 墓碑冲突 + DOC/TC 登记表样例 + --update 并集 + --retire 守卫)');
  return 0;
}

// ---------------- main ----------------

async function main() {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--self-test')) {
      if (args.length > 1) { console.error('--self-test 不接受其他参数'); return 2; }
      return selfTest();
    }
    if (args.includes('--update')) {
      if (args.length > 1) { console.error('--update 不接受其他参数'); return 2; }
      return await runUpdate();
    }
    if (args.includes('--retire')) return await runRetire(args);
    if (args.includes('--alias')) return await runAlias(args);
    if (args.some((a) => !['--json'].includes(a))) { console.error(`未知参数: ${args.join(' ')}`); return 2; }
    const inputs = await loadInputs();
    const result = checkAll(inputs);
    if (args.includes('--json')) console.log(JSON.stringify(toJson(result), null, 2));
    else printHuman(result);
    return result.violations.length ? 1 : 0;
  } catch (e) {
    if (e instanceof InputError) { console.error(`[check-id-lifecycle] 输入错误: ${e.message}`); return 2; }
    console.error(`[check-id-lifecycle] 操作性失败: ${e.message}`);
    return 2;
  }
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(`[check-id-lifecycle] operational failure: ${e.message}`); process.exitCode = 2; });
}
