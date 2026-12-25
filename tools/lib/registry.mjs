#!/usr/bin/env node
// registry.mjs — ID 登记表信封 v1 共享库：解析 / 校验 / 排序 / 序列化 / 墓碑与别名不变量 / 保注释归一化 / 故障注入自检。
//
// Spec: docs/architecture/registry-schema.md
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-21-1716-1-wi2-registry-envelope-shared-lib.md Phase 2
// Usage:
//   node tools/lib/registry.mjs --self-test
//   node tools/lib/registry.mjs --check <kind> <file...> [--strict]
//   node tools/lib/registry.mjs --normalize <kind> <file...>
//
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs。
// Exit codes: 0 = pass（兼容态迁移警告如实打印）, 1 = 结构违规 / 自检失败, 2 = 用法错 / IO 失败。

import { readFile, writeFile, rename } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { load as yamlLoad, dump as yamlDump } from '../vendor/js-yaml.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..', '..');

// ---------------- 常量：kind 表与记录 schema（唯一实现；校验器不得重复定义） ----------------

export const SCHEMA_RE = /^[a-z][a-z0-9-]*\/v[1-9]\d*$/;
export const ENVELOPE_KEYS = ['schema', 'tombstones', 'aliases'];
export const TOMBSTONE_STATES = ['retired', 'superseded'];
export const TOMBSTONE_FIELDS = ['family', 'key', 'state', 'reason', 'successor', 'date', 'owner'];
export const ALIAS_FIELDS = ['family', 'from', 'to', 'note'];

// Envelope kinds（adopted / planned）。payloadKeys 的顺序即 payload 的既有顶层顺序。
export const KINDS = {
  'feature-registry': { schema: 'feature-registry/v1', payloadKeys: ['module', 'features'], entryList: 'features', entrySortKey: 'id', family: 'FEAT', status: 'adopted' },
  'annotation-registry': { schema: 'annotation-registry/v1', payloadKeys: ['annotations'], entryList: 'annotations', entrySortKey: 'id', family: 'ANN', status: 'adopted' },
  'doc-registry': { schema: 'doc-registry/v1', payloadKeys: ['documents'], entryList: 'documents', entrySortKey: 'id', family: 'DOC', status: 'adopted' },
  'test-case-registry': { schema: 'test-case-registry/v1', payloadKeys: ['testCases'], entryList: 'testCases', entrySortKey: 'id', family: 'TC', status: 'adopted' },
  'use-case-crosswalk': { schema: 'use-case-crosswalk/v1', payloadKeys: ['useCases', 'userStories'], entryList: 'useCases', entrySortKey: 'id', family: null, status: 'adopted' },
  'issue-registry': { schema: 'issue-registry/v1', payloadKeys: ['issues'], entryList: 'issues', entrySortKey: 'id', family: 'ISSUE', status: 'adopted' },
  'run-registry': { schema: 'run-registry/v1', payloadKeys: ['runs'], entryList: 'runs', entrySortKey: 'id', family: 'RUN', status: 'adopted' },
};

// Excluded / external surfaces（不套信封；理由为必填）。与 docs/architecture/registry-schema.md §6 同步。
export const EXCLUDED_SURFACES = [
  { registry: 'docs/testing/test-index.json', status: 'excluded', reason: '生成投影（自有 _generated 头，C2 禁止双写）' },
  { registry: 'docs/context/id-ledger.json', status: 'excluded', reason: '治理账本；只参与共享库的记录级 schema，不套顶层 payload 信封' },
  { registry: 'docs/references/xdef-annotations.yaml', status: 'excluded', reason: '登记 xdef 域而非 ID；schema 归 ai-annotation-protocol.md §6' },
  { registry: 'docs/design/*/use-cases.md', status: 'excluded', reason: 'UC 散文定义表；ID 登记表以 WI9 crosswalk yaml 为准' },
  { registry: 'docs/requirements/2026-09-22-erp-user-stories.md', status: 'excluded', reason: 'US 散文定义表；ID 登记表以 WI9 crosswalk yaml 为准' },
  { registry: 'docs/roadmaps/*.md', status: 'excluded', reason: '工作项状态面，生命周期 = checkbox' },
  { registry: 'docs/bugs/*.md', status: 'excluded', reason: 'legacy ISSUE 载体，由 WI14 吸收' },
  { registry: 'nop-app-kms MC/GAP 登记表', status: 'external', reason: '登记表在 kms 仓；本仓只校验引用语法与跨仓全限定形式' },
];

export class RegistryError extends Error {}

// ---------------- 小工具 ----------------

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function nonEmptyString(v) {
  return typeof v === 'string' && v.trim() !== '';
}

export function cmpCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isSorted(values, cmp = cmpCodeUnit) {
  for (let i = 1; i < values.length; i++) if (cmp(values[i - 1], values[i]) > 0) return false;
  return true;
}

function unquote(v) {
  return String(v).trim().replace(/^["']|["']$/g, '');
}

function pushAll(target, items) {
  if (Array.isArray(target)) target.push(...items);
}

// ---------------- 解析 ----------------

export function parseRegistry(text, { kind, file = '<registry>', format } = {}) {
  const def = KINDS[kind];
  if (!def) throw new RegistryError(`未知 kind: ${JSON.stringify(kind)}（允许 ${Object.keys(KINDS).join('|')}）`);
  const fmt = format || (file.endsWith('.json') ? 'json' : 'yaml');
  let doc;
  try {
    doc = fmt === 'json' ? JSON.parse(text) : yamlLoad(text);
  } catch (e) {
    throw new RegistryError(`${file}: ${fmt} 不可解析: ${String(e.message).split('\n')[0]}`);
  }
  if (!isPlainObject(doc)) throw new RegistryError(`${file}: 登记表顶层必须是映射（得到 ${Array.isArray(doc) ? 'list' : doc === null ? 'null' : typeof doc}）`);
  const payload = {};
  for (const key of def.payloadKeys) if (key in doc) payload[key] = doc[key];
  return {
    kind,
    file,
    format: fmt,
    doc,
    schema: typeof doc.schema === 'string' ? doc.schema : null,
    tombstones: Array.isArray(doc.tombstones) ? doc.tombstones : [],
    aliases: Array.isArray(doc.aliases) ? doc.aliases : [],
    payload,
  };
}

// ---------------- 记录级 schema：墓碑 ----------------

export function validateTombstones(records, { family = null, file = '<registry>', violations = null } = {}) {
  const out = [];
  const normalized = [];
  const err = (m) => out.push(`${file}: ${m}`);
  if (!Array.isArray(records)) {
    err('tombstones 必须是列表');
    pushAll(violations, out);
    return { violations: out, records: normalized };
  }
  records.forEach((rec, idx) => {
    const at = (m) => err(`tombstones #${idx + 1} ${m}`);
    if (!isPlainObject(rec)) { at('必须是映射'); return; }
    for (const key of Object.keys(rec)) if (!TOMBSTONE_FIELDS.includes(key)) at(`未知字段 ${key}（允许 ${TOMBSTONE_FIELDS.join('|')}）`);
    const fam = rec.family ?? family;
    if (rec.family != null) {
      if (!nonEmptyString(rec.family)) at('family 必须为非空字符串');
      else if (family && rec.family !== family) at(`family "${rec.family}" 与载体族 "${family}" 不一致`);
    } else if (!family) at('缺 family（载体未提供族）');
    if (!nonEmptyString(rec.key)) at('缺 key（被墓碑化的 ID）');
    if (!TOMBSTONE_STATES.includes(rec.state)) at(`state 非法: ${JSON.stringify(rec.state)}（允许 retired|superseded；deprecated 不是墓碑，废弃条目保留原行）`);
    if (!nonEmptyString(rec.reason)) at('缺 reason');
    if (!nonEmptyString(rec.date) || !/^\d{4}-\d{2}-\d{2}$/.test(rec.date)) at(`date 必须为 YYYY-MM-DD 字符串（得到 ${JSON.stringify(rec.date)}）`);
    if (!nonEmptyString(rec.owner)) at('缺 owner');
    if (rec.successor != null && !nonEmptyString(rec.successor)) at('successor 必须为非空字符串或省略');
    if (rec.state === 'superseded' && !nonEmptyString(rec.successor)) at('state=superseded 必须带 successor');
    if (nonEmptyString(rec.successor) && rec.successor === rec.key) at(`successor 自指: ${rec.key}`);
    if (nonEmptyString(rec.key)) {
      normalized.push({
        family: fam ?? null,
        key: rec.key,
        state: rec.state,
        reason: rec.reason,
        successor: rec.successor ?? null,
        date: rec.date,
        owner: rec.owner,
      });
    }
  });
  pushAll(violations, out);
  return { violations: out, records: normalized };
}

// ---------------- 记录级 schema：别名 ----------------

export function validateAliases(records, { family = null, file = '<registry>', violations = null } = {}) {
  const out = [];
  const normalized = [];
  const err = (m) => out.push(`${file}: ${m}`);
  if (!Array.isArray(records)) {
    err('aliases 必须是列表');
    pushAll(violations, out);
    return { violations: out, records: normalized };
  }
  records.forEach((rec, idx) => {
    const at = (m) => err(`aliases #${idx + 1} ${m}`);
    if (!isPlainObject(rec)) { at('必须是映射'); return; }
    for (const key of Object.keys(rec)) if (!ALIAS_FIELDS.includes(key)) at(`未知字段 ${key}（允许 ${ALIAS_FIELDS.join('|')}）`);
    const fam = rec.family ?? family;
    if (rec.family != null) {
      if (!nonEmptyString(rec.family)) at('family 必须为非空字符串');
      else if (family && rec.family !== family) at(`family "${rec.family}" 与载体族 "${family}" 不一致`);
    } else if (!family) at('缺 family（载体未提供族）');
    if (!nonEmptyString(rec.from)) at('缺 from（legacy ID）');
    if (!nonEmptyString(rec.to)) at('缺 to（canonical/successor ID）');
    if (nonEmptyString(rec.from) && rec.from === rec.to) at(`别名自指: ${rec.from}`);
    if (rec.note != null && !nonEmptyString(rec.note)) at('note 必须为非空字符串或省略');
    if (nonEmptyString(rec.from) && nonEmptyString(rec.to)) normalized.push({ family: fam ?? null, from: rec.from, to: rec.to, note: rec.note ?? null });
  });
  pushAll(violations, out);
  return { violations: out, records: normalized };
}

// ---------------- 跨记录不变量：active ∩ 墓碑 = ∅、别名单向无环、目标可解析 ----------------

export function validateLinks({ family = null, file = '<registry>', active = new Set(), tombstones = [], aliases = [], resolve = null } = {}) {
  const out = [];
  const err = (m) => out.push(`${file}: ${m}`);
  const tombKeys = new Set(tombstones.map((t) => t.key));
  const aliasMap = new Map(aliases.map((a) => [a.from, a.to]));
  const defaultResolve = (id, seen = new Set()) => {
    if (active.has(id) || tombKeys.has(id)) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return aliasMap.has(id) ? defaultResolve(aliasMap.get(id), seen) : false;
  };
  const resolves = resolve || defaultResolve;
  for (const t of tombstones) {
    if (active.has(t.key)) err(`[${family || t.family || '?'}] 墓碑与 active 重叠: ${t.key}`);
    if (t.successor) {
      if (t.successor === t.key) err(`[${family || t.family || '?'}] 墓碑 successor 自指: ${t.key}`);
      else if (!resolves(t.successor)) err(`[${family || t.family || '?'}] 墓碑 successor 不可解析: ${t.key} → ${t.successor}`);
    }
  }
  for (const a of aliases) {
    if (active.has(a.from)) err(`[${family || a.family || '?'}] 别名源不得同时 active: ${a.from}`);
    if (!resolves(a.to)) err(`[${family || a.family || '?'}] 别名目标不可解析: ${a.from} → ${a.to}`);
    const seen = new Set([a.from]);
    let cur = a.to;
    while (aliasMap.has(cur)) {
      if (seen.has(cur)) { err(`[${family || a.family || '?'}] 别名成环: ${[...seen].join(' → ')} → ${cur}`); break; }
      seen.add(cur);
      cur = aliasMap.get(cur);
    }
  }
  return out;
}

// ---------------- 登记表级校验（结构归本库，语义归校验器） ----------------

export function validateRegistry(reg, { kind, file, strict = false, resolve = null, violations = null, warnings = null } = {}) {
  const kindId = kind || reg.kind;
  const f = file || reg.file || '<registry>';
  const def = KINDS[kindId];
  const out = { violations: [], warnings: [] };
  const err = (m) => out.violations.push(`${f}: ${m}`);
  const warn = (m) => out.warnings.push(`${f}: ${m}`);
  // 迁移项：兼容态只警告，严格模式为违规。
  const migration = (m) => {
    if (strict) err(m);
    else warn(`迁移提示：${m}（--normalize 可迁移；严格模式将报违规）`);
  };
  const finish = () => {
    pushAll(violations, out.violations);
    pushAll(warnings, out.warnings);
    return out;
  };
  if (!def) { err(`未知 kind: ${JSON.stringify(kindId)}（允许 ${Object.keys(KINDS).join('|')}）`); return finish(); }
  const doc = reg.doc;
  if (!isPlainObject(doc)) { err('登记表顶层必须是映射'); return finish(); }

  for (const key of Object.keys(doc)) {
    if (!ENVELOPE_KEYS.includes(key) && !def.payloadKeys.includes(key)) err(`未知顶层键: ${key}（允许 ${[...def.payloadKeys, ...ENVELOPE_KEYS].join('|')}）`);
  }
  for (const key of def.payloadKeys) if (!(key in doc)) err(`缺 payload 键: ${key}`);

  if (!('schema' in doc)) migration(`缺 schema 键（期望 ${def.schema}）`);
  else if (typeof doc.schema !== 'string' || !SCHEMA_RE.test(doc.schema)) err(`schema 非法: ${JSON.stringify(doc.schema)}（须匹配 ${SCHEMA_RE.source}）`);
  else if (doc.schema !== def.schema) err(`schema "${doc.schema}" 与 kind ${kindId} 的 "${def.schema}" 不一致`);

  for (const key of ['tombstones', 'aliases']) {
    if (!(key in doc)) migration(`缺 ${key} 键（空列表也要显式写）`);
    else if (!Array.isArray(doc[key])) err(`${key} 必须是列表`);
  }

  // 条目：容器、映射、id 唯一、稳定排序键。
  const active = new Set();
  if (def.entryList && def.entryList in doc) {
    const list = doc[def.entryList];
    if (!Array.isArray(list)) err(`payload 键 ${def.entryList} 必须是列表`);
    else {
      const seen = new Map();
      list.forEach((entry, idx) => {
        if (!isPlainObject(entry)) { err(`${def.entryList} 条目 #${idx + 1} 必须是映射`); return; }
        const key = entry[def.entrySortKey];
        if (typeof key !== 'string' || !key) {
          err(`${def.entryList} 条目 #${idx + 1} 的 ${def.entrySortKey} 必须为字符串（得到 ${key === undefined ? 'undefined' : typeof key}）`);
          return;
        }
        if (seen.has(key)) err(`${def.entryList} 条目 ${def.entrySortKey} 重复: ${key}（先见于 #${seen.get(key)}）`);
        else seen.set(key, idx + 1);
        active.add(key);
      });
      const keys = list.filter(isPlainObject).map((e) => e[def.entrySortKey]).filter((k) => typeof k === 'string');
      if (!isSorted(keys)) migration(`${def.entryList} 条目未按 ${def.entrySortKey} 升序（code-unit）排序`);
    }
  }

  const tombRes = validateTombstones(Array.isArray(doc.tombstones) ? doc.tombstones : [], { family: def.family, file: f });
  out.violations.push(...tombRes.violations);
  const aliasRes = validateAliases(Array.isArray(doc.aliases) ? doc.aliases : [], { family: def.family, file: f });
  out.violations.push(...aliasRes.violations);
  if (Array.isArray(doc.tombstones)) {
    const keys = tombRes.records.map((t) => t.key);
    if (!isSorted(keys)) migration('tombstones 未按 key 升序排序');
  }
  if (Array.isArray(doc.aliases)) {
    const froms = aliasRes.records.map((a) => a.from);
    if (!isSorted(froms)) migration('aliases 未按 from 升序排序');
  }
  out.violations.push(...validateLinks({ family: def.family, file: f, active, tombstones: tombRes.records, aliases: aliasRes.records, resolve }));
  return finish();
}

// ---------------- 排序与序列化 ----------------

function orderRecord(rec, fields) {
  const out = {};
  for (const key of fields) if (key in rec) out[key] = rec[key];
  for (const key of Object.keys(rec)) if (!(key in out)) out[key] = rec[key];
  return out;
}

export function sortRegistry(reg) {
  const def = KINDS[reg.kind];
  if (!def) throw new RegistryError(`未知 kind: ${JSON.stringify(reg.kind)}`);
  const doc = reg.doc ?? reg;
  if (!isPlainObject(doc)) throw new RegistryError('sortRegistry 需要映射');
  const out = {};
  if ('schema' in doc) out.schema = doc.schema;
  for (const key of def.payloadKeys) {
    if (!(key in doc)) continue;
    out[key] = key === def.entryList && Array.isArray(doc[key])
      ? [...doc[key]].sort((a, b) => cmpCodeUnit(String(a?.[def.entrySortKey] ?? ''), String(b?.[def.entrySortKey] ?? '')))
      : doc[key];
  }
  if ('tombstones' in doc) {
    out.tombstones = Array.isArray(doc.tombstones)
      ? doc.tombstones.map((t) => orderRecord(t, TOMBSTONE_FIELDS)).sort((a, b) => cmpCodeUnit(String(a.key ?? ''), String(b.key ?? '')))
      : doc.tombstones;
  }
  if ('aliases' in doc) {
    out.aliases = Array.isArray(doc.aliases)
      ? doc.aliases.map((a) => orderRecord(a, ALIAS_FIELDS)).sort((a, b) => cmpCodeUnit(String(a.from ?? ''), String(b.from ?? '')))
      : doc.aliases;
  }
  for (const key of Object.keys(doc)) if (!(key in out)) out[key] = doc[key];
  return out;
}

export function serializeRegistry(input, { format = 'yaml' } = {}) {
  const doc = input && input.doc ? input.doc : input;
  if (format === 'json') return JSON.stringify(doc, null, 2) + '\n';
  return yamlDump(doc, { lineWidth: -1, noRefs: true });
}

// 内存插入 API（不写文件；--normalize 负责持久化）。
export function appendTombstone(reg, record) {
  const def = KINDS[reg.kind];
  if (!def) throw new RegistryError(`未知 kind: ${JSON.stringify(reg.kind)}`);
  const rec = orderRecord({ ...record, family: record.family ?? def.family ?? undefined }, TOMBSTONE_FIELDS);
  if (rec.family == null) delete rec.family;
  const { violations } = validateTombstones([rec], { family: def.family, file: reg.file });
  if (violations.length) throw new RegistryError(violations.join('; '));
  const doc = structuredClone(reg.doc);
  doc.tombstones = [...(Array.isArray(doc.tombstones) ? doc.tombstones : []), rec].sort((a, b) => cmpCodeUnit(String(a.key), String(b.key)));
  return { ...reg, doc, tombstones: doc.tombstones };
}

export function appendAlias(reg, record) {
  const def = KINDS[reg.kind];
  if (!def) throw new RegistryError(`未知 kind: ${JSON.stringify(reg.kind)}`);
  const rec = orderRecord({ ...record, family: record.family ?? def.family ?? undefined }, ALIAS_FIELDS);
  if (rec.family == null) delete rec.family;
  const { violations } = validateAliases([rec], { family: def.family, file: reg.file });
  if (violations.length) throw new RegistryError(violations.join('; '));
  const doc = structuredClone(reg.doc);
  doc.aliases = [...(Array.isArray(doc.aliases) ? doc.aliases : []), rec].sort((a, b) => cmpCodeUnit(String(a.from), String(b.from)));
  return { ...reg, doc, aliases: doc.aliases };
}

// ---------------- 保注释文本块排序 ----------------

// 对“顶层列表 section”的文本行做块排序：条目以 <indent> 空格 + "- " 起始，块内内容随块移动；
// 块间注释/空行附着到下一个块；文件头注释、`features: []  # …` 行内注释原样保留。
export function sortYamlBlocks(sectionLines, { field = 'id', indent = 2 } = {}) {
  const startRe = new RegExp(`^ {${indent}}- `);
  const first = sectionLines.findIndex((l) => startRe.test(l));
  if (first < 0) return [...sectionLines];
  const head = sectionLines.slice(0, 1);       // key 行（`features:` / `annotations:`）
  let pending = sectionLines.slice(1, first);  // key 行与首个块之间的注释/空行随首个块移动
  let rest = sectionLines.slice(first);
  let tailStart = rest.length;
  while (tailStart > 0 && !rest[tailStart - 1].trim()) tailStart--;
  const tail = rest.slice(tailStart);
  rest = rest.slice(0, tailStart);
  const blocks = [];
  for (const line of rest) {
    if (startRe.test(line)) { blocks.push([...pending, line]); pending = []; }
    else if (/^\s*(#|$)/.test(line)) pending.push(line);
    else if (blocks.length) blocks[blocks.length - 1].push(line);
    else pending.push(line);
  }
  const keyRe = new RegExp(`^\\s*(?:-\\s*)?${field}:\\s*(.*)$`);
  const keyed = blocks.map((lines) => {
    for (const line of lines) {
      const m = line.match(keyRe);
      if (m) return { key: unquote(m[1]), lines };
    }
    throw new RegistryError(`无法从块中提取排序键 "${field}": ${lines[0].trim()}`);
  });
  keyed.sort((a, b) => cmpCodeUnit(a.key, b.key));
  return [...head, ...keyed.flatMap((b) => b.lines), ...pending, ...tail];
}

// 顶层 section 切分：头部注释留在 header；紧邻 key 前的注释行归属该 section。
function splitTopLevel(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const keys = [];
  lines.forEach((line, i) => {
    const m = line.match(/^([A-Za-z][\w-]*):/);
    if (m) keys.push({ i, key: m[1] });
  });
  if (!keys.length) return { header: lines, sections: [] };
  const header = lines.slice(0, keys[0].i);
  const sections = [];
  for (let n = 0; n < keys.length; n++) {
    let start = keys[n].i;
    if (n > 0) {
      const floor = keys[n - 1].i + 1;
      while (start > floor && /^\s*#/.test(lines[start - 1])) start--;
    }
    const end = n + 1 < keys.length ? keys[n + 1].i : lines.length;
    sections.push({ key: keys[n].key, lines: lines.slice(start, end) });
  }
  return { header, sections };
}

// 保注释归一化：插入信封三键、按块排序 payload/墓碑/别名列表；不做全量 re-dump。
export function normalizeRegistryText(text, { kind, file = '<registry>' } = {}) {
  const def = KINDS[kind];
  if (!def) throw new RegistryError(`未知 kind: ${JSON.stringify(kind)}`);
  const { header, sections } = splitTopLevel(text);
  const byKey = new Map();
  const order = [];
  for (const s of sections) {
    if (byKey.has(s.key)) throw new RegistryError(`${file}: 重复顶层键 ${s.key}`);
    byKey.set(s.key, s);
    order.push(s.key);
  }
  if (def.entryList && byKey.has(def.entryList)) {
    const s = byKey.get(def.entryList);
    s.lines = sortYamlBlocks(s.lines, { field: def.entrySortKey });
  }
  if (byKey.has('tombstones')) byKey.get('tombstones').lines = sortYamlBlocks(byKey.get('tombstones').lines, { field: 'key' });
  if (byKey.has('aliases')) byKey.get('aliases').lines = sortYamlBlocks(byKey.get('aliases').lines, { field: 'from' });
  const schemaLines = byKey.has('schema')
    ? [`schema: ${def.schema}`, ...byKey.get('schema').lines.slice(1)]
    : [`schema: ${def.schema}`];
  const out = [...header, ...schemaLines];
  for (const key of order) {
    if (key === 'schema' || ENVELOPE_KEYS.includes(key)) continue;
    out.push(...byKey.get(key).lines);
  }
  out.push(...(byKey.get('tombstones')?.lines ?? ['tombstones: []']));
  out.push(...(byKey.get('aliases')?.lines ?? ['aliases: []']));
  return out.join('\n').replace(/\n*$/, '\n');
}

// ---------------- --self-test（故障注入 + 绿色 fixture，内嵌不落盘） ----------------

export function selfTest() {
  const fails = [];
  const ok = (cond, label) => { if (!cond) fails.push(label); };
  const hasV = (res, needle, label) => ok(res.violations.some((v) => String(v).includes(needle)), `${label}: 未抓出（得到 ${JSON.stringify(res.violations)}）`);
  const throws = (fn, needle, label) => {
    try { fn(); fails.push(`${label}: 未抛错`); }
    catch (e) {
      if (!(e instanceof RegistryError)) fails.push(`${label}: 应为 RegistryError，得到 ${e?.constructor?.name}: ${e?.message}`);
      else if (needle && !e.message.includes(needle)) fails.push(`${label}: 消息不含 "${needle}": ${e.message}`);
    }
  };
  const check = (text, opts = {}, kind = 'feature-registry') => {
    const reg = parseRegistry(text, { kind, file: 'x.yaml' });
    return validateRegistry(reg, { kind, file: 'x.yaml', ...opts });
  };

  const GREEN = [
    '# green fixture',
    'schema: feature-registry/v1',
    'module: sal',
    'features:',
    '  - id: SAL-ORDER-001',
    '    title: t',
    '    status: accepted',
    '  - id: SAL-RETURN-002',
    '    title: t2',
    '    status: deprecated',
    'tombstones: []',
    'aliases: []',
  ].join('\n') + '\n';
  const block = (fields) => `  - ${fields.join('\n    ')}`;
  const withTombstones = (fields) => GREEN.replace('tombstones: []', `tombstones:\n${block(fields)}`);
  const withAliases = (fields) => GREEN.replace('aliases: []', `aliases:\n${block(fields)}`);

  // 绿色 fixture 零误报（严格 + 兼容）
  for (const strict of [true, false]) {
    const res = check(GREEN, { strict });
    ok(res.violations.length === 0 && res.warnings.length === 0, `绿色 fixture strict=${strict} 应零违规零警告: ${JSON.stringify(res)}`);
  }
  // kind 表自洽
  const schemas = Object.values(KINDS).map((k) => k.schema);
  ok(new Set(schemas).size === schemas.length, 'kind 表的 schema id 必须唯一');
  ok(schemas.every((s) => SCHEMA_RE.test(s)), 'kind 表 schema id 必须匹配 SCHEMA_RE');
  ok(Object.values(KINDS).every((k) => k.payloadKeys.length > 0 && k.entrySortKey), 'kind 表每行必须有 payload 键与排序键');
  ok(EXCLUDED_SURFACES.every((e) => e.reason && ['excluded', 'external'].includes(e.status)), 'excluded/external 面必须有理由');

  // (1) 缺 schema：严格=违规，兼容=警告
  hasV(check(GREEN.replace('schema: feature-registry/v1\n', ''), { strict: true }), '缺 schema', '(1) 缺 schema（严格）');
  {
    const res = check(GREEN.replace('schema: feature-registry/v1\n', ''), { strict: false });
    ok(res.violations.length === 0 && res.warnings.some((w) => w.includes('缺 schema')), '(1) 缺 schema（兼容态应为警告）');
  }
  // (2) schema 语法坏
  hasV(check(GREEN.replace('schema: feature-registry/v1', 'schema: Feature_Registry')), 'schema 非法', '(2) schema 语法坏');
  // (3) 未知 kind
  throws(() => parseRegistry(GREEN, { kind: 'nope', file: 'x.yaml' }), '未知 kind', '(3) 未知 kind');
  // (4) 未知顶层键
  hasV(check(GREEN.replace('module: sal', 'extra-top: 1\nmodule: sal')), '未知顶层键', '(4) 未知顶层键');
  // (5) payload 键缺失
  hasV(check(GREEN.replace('module: sal\n', '')), '缺 payload 键: module', '(5) payload 键缺失');
  // (6) 条目重复 id
  hasV(check(GREEN.replace('  - id: SAL-RETURN-002', '  - id: SAL-ORDER-001')), '重复', '(6) 条目重复 id');
  // (7) 未排序：严格=违规，兼容=警告
  {
    const unsorted = GREEN.replace(/features:\n(  - id: SAL-ORDER-001\n(?:    .*\n)*)(  - id: SAL-RETURN-002\n(?:    .*\n)*)/, 'features:\n$2$1');
    hasV(check(unsorted, { strict: true }), '未按 id 升序', '(7) 未排序（严格）');
    const compat = check(unsorted, { strict: false });
    ok(compat.violations.length === 0 && compat.warnings.some((w) => w.includes('未按 id 升序')), '(7) 未排序（兼容态应为警告）');
  }
  // (8) 墓碑与 active 重叠
  hasV(check(withTombstones(["family: FEAT", "key: SAL-ORDER-001", "state: retired", "reason: r", "date: '2026-12-21'", "owner: o"])), '墓碑与 active 重叠', '(8) 墓碑与 active 重叠');
  // (9) 墓碑缺 reason
  hasV(check(withTombstones(["family: FEAT", "key: SAL-OLD-000", "state: retired", "date: '2026-12-21'", "owner: o"])), '缺 reason', '(9) 墓碑缺 reason');
  // (10) 墓碑 state 非法（deprecated）
  hasV(check(withTombstones(["family: FEAT", "key: SAL-OLD-000", "state: deprecated", "reason: r", "date: '2026-12-21'", "owner: o"])), 'state 非法: "deprecated"', '(10) 墓碑 state 非法');
  // (11) superseded 缺 successor
  hasV(check(withTombstones(["family: FEAT", "key: SAL-OLD-000", "state: superseded", "reason: r", "date: '2026-12-21'", "owner: o"])), '必须带 successor', '(11) superseded 缺 successor');
  // (12) successor 不可解析
  hasV(check(withTombstones(["family: FEAT", "key: SAL-OLD-000", "state: superseded", "reason: r", "successor: SAL-GHOST-999", "date: '2026-12-21'", "owner: o"])), 'successor 不可解析', '(12) successor 不可解析');
  // (13) 别名悬空
  hasV(check(withAliases(["family: FEAT", "from: SAL-OLD-000", "to: SAL-GHOST-999"])), '别名目标不可解析', '(13) 别名悬空');
  // (14) 别名成环
  {
    const cyclic = GREEN.replace('aliases: []', 'aliases:\n  - family: FEAT\n    from: SAL-A-000\n    to: SAL-B-000\n  - family: FEAT\n    from: SAL-B-000\n    to: SAL-A-000');
    hasV(check(cyclic), '别名成环', '(14) 别名成环');
  }
  // (15) 别名源 active
  hasV(check(withAliases(["family: FEAT", "from: SAL-ORDER-001", "to: SAL-RETURN-002"])), '别名源不得同时 active', '(15) 别名源 active');
  // (16) 坏 YAML
  throws(() => parseRegistry('schema: feature-registry/v1\nfeatures: [unclosed\n', { kind: 'feature-registry', file: 'bad.yaml' }), '不可解析', '(16) 坏 YAML');

  // 保注释文本排序：文件头与行内注释保留、块按 id 排序、块内注释随块移动。
  {
    const section = [
      'features:',
      '  # second entry comment',
      '  - id: SAL-B-002',
      '    title: b  # inline b',
      '  - id: SAL-A-001',
      '    title: a',
    ];
    const sorted = sortYamlBlocks(section, { field: 'id' });
    ok(sorted[1] === '  - id: SAL-A-001', 'sortYamlBlocks 应按 id 排序');
    ok(sorted.some((l) => l.includes('# second entry comment')) && sorted.some((l) => l.includes('# inline b')), 'sortYamlBlocks 必须保留注释');
    const empty = sortYamlBlocks(['features: []  # keep'], { field: 'id' });
    ok(empty.length === 1 && empty[0] === 'features: []  # keep', 'sortYamlBlocks 必须保留 features: [] 行内注释');
  }
  // 归一化：插三键、排序、保注释、幂等。
  {
    const before = '# header\nmodule: sal\nfeatures:\n  - id: SAL-B-002\n    title: b\n  - id: SAL-A-001\n    title: a\n';
    const after = normalizeRegistryText(before, { kind: 'feature-registry', file: 'sal.features.yaml' });
    ok(after.startsWith('# header\nschema: feature-registry/v1\nmodule: sal\n'), 'normalize 应插入 schema 并保留头注释');
    ok(after.endsWith('tombstones: []\naliases: []\n'), 'normalize 应追加空墓碑/别名区');
    ok(after.indexOf('SAL-A-001') < after.indexOf('SAL-B-002'), 'normalize 应按 id 排序');
    ok(normalizeRegistryText(after, { kind: 'feature-registry' }) === after, 'normalize 必须幂等');
  }
  // 序列化：JSON 2 空格 + 末尾换行；YAML 可回读。
  {
    const doc = { schema: 'feature-registry/v1', module: 'sal', features: [{ id: 'SAL-A-001' }], tombstones: [], aliases: [] };
    const json = serializeRegistry(doc, { format: 'json' });
    ok(json.endsWith('\n') && JSON.parse(json).module === 'sal', 'serializeRegistry JSON 形状');
    const yaml = serializeRegistry(doc, { format: 'yaml' });
    ok(yamlLoad(yaml).module === 'sal', 'serializeRegistry YAML 可回读');
  }
  // appendTombstone：内存插入、排序、非法记录抛错、不改原对象。
  {
    const reg = parseRegistry(GREEN, { kind: 'feature-registry', file: 'x.yaml' });
    const next = appendTombstone(reg, { key: 'SAL-OLD-000', state: 'retired', reason: 'r', date: '2026-12-21', owner: 'o' });
    ok(next.doc.tombstones.length === 1 && reg.doc.tombstones.length === 0, 'appendTombstone 不得修改原登记表');
    throws(() => appendTombstone(reg, { key: 'SAL-OLD-000', state: 'deprecated', reason: 'r', date: '2026-12-21', owner: 'o' }), 'state 非法', 'appendTombstone 应拒绝非法记录');
  }

  if (fails.length) {
    for (const f of fails) console.error(`[registry] self-test FAIL: ${f}`);
    console.error(`[registry] self-test FAIL (${fails.length})`);
    return 1;
  }
  console.log('[registry] self-test OK (16 fault classes + 绿色 fixture + 保注释排序/归一化/序列化)');
  return 0;
}

// ---------------- CLI ----------------

function usage() {
  console.error('usage:');
  console.error('  node tools/lib/registry.mjs --self-test');
  console.error('  node tools/lib/registry.mjs --check <kind> <file...> [--strict]');
  console.error('  node tools/lib/registry.mjs --normalize <kind> <file...>');
  console.error(`  kinds: ${Object.keys(KINDS).join(' | ')}`);
}

async function main() {
  const args = process.argv.slice(2);
  if (!args.length) { usage(); return 2; }
  if (args[0] === '--self-test') {
    if (args.length > 1) { console.error('--self-test 不接受其他参数'); return 2; }
    return selfTest();
  }
  if (args[0] !== '--check' && args[0] !== '--normalize') { usage(); return 2; }
  const mode = args[0];
  const strict = args.includes('--strict');
  if (mode === '--normalize' && strict) { console.error('--normalize 不接受 --strict'); return 2; }
  const rest = args.slice(1).filter((a) => a !== '--strict');
  const kind = rest[0];
  const files = rest.slice(1);
  if (!kind || !KINDS[kind]) { console.error(`未知或缺失 kind: ${kind ?? '(missing)'}（允许 ${Object.keys(KINDS).join('|')}）`); return 2; }
  if (!files.length) { console.error(`${mode} 需要至少一个文件`); return 2; }
  let failed = false;
  for (const file of files) {
    let text;
    try { text = await readFile(path.resolve(file), 'utf8'); }
    catch (e) { console.error(`${file}: 文件不可读: ${e.message}`); return 2; }
    if (mode === '--normalize') {
      let reg;
      try { reg = parseRegistry(text, { kind, file }); }
      catch (e) { console.error(e.message); failed = true; continue; }
      const { violations } = validateRegistry(reg, { kind, file, strict: false });
      if (violations.length) { for (const v of violations) console.error(v); failed = true; continue; }
      const next = normalizeRegistryText(text, { kind, file });
      const tmp = `${file}.tmp-${process.pid}`;
      await writeFile(tmp, next, 'utf8');
      await rename(tmp, file);
      console.log(`${file}: normalized (${kind})`);
    } else {
      try {
        const reg = parseRegistry(text, { kind, file });
        const { violations, warnings } = validateRegistry(reg, { kind, file, strict });
        for (const w of warnings) console.log(w);
        if (violations.length) { for (const v of violations) console.error(v); failed = true; }
        else console.log(`${file}: OK${warnings.length ? `（${warnings.length} 迁移提示）` : ''}`);
      } catch (e) {
        console.error(e.message);
        failed = true;
      }
    }
  }
  return failed ? 1 : 0;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(`[registry] operational failure: ${e.message}`); process.exitCode = 2; });
}
