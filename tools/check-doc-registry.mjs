#!/usr/bin/env node
// check-doc-registry.mjs — 文档登记表门禁：结构 / 生命周期 / 路径历史 / 覆盖 / owner 映射 / 特性反向索引 + 写命令 + 故障注入自检。
//
// Spec: docs/age-guides/doc-organization.md（文档登记表契约）· docs/context/id-namespaces.md（DOC 族）
// Envelope: docs/architecture/registry-schema.md · tools/lib/registry.mjs（kind doc-registry）
// Registry: docs/context/doc-registry.yaml（唯一写路径是本工具的四个写命令）
//
// Usage:
//   node tools/check-doc-registry.mjs                         # 检查（exit 0/1/2）
//   node tools/check-doc-registry.mjs --json                  # 机器可读摘要
//   node tools/check-doc-registry.mjs --self-test             # 内嵌 fixture 故障注入 + 写命令语义
//   node tools/check-doc-registry.mjs --register <path>
//   node tools/check-doc-registry.mjs --move <id> <new-path> [--approval <ref>]
//   node tools/check-doc-registry.mjs --set-status <id> <status> [--successor DOC-xxxx] [--approval <ref>]
//   node tools/check-doc-registry.mjs --retire <id> --reason <text> [--successor DOC-xxxx]
//   node tools/check-doc-registry.mjs --sync-features             # owner-doc 反向映射并集补齐（只增不减）
//   node tools/check-doc-registry.mjs <command> --base <dir>  # 在临时副本上运行（证明/自检用；默认仓库根）
//
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs。
// Exit codes: 0 = pass（report-only 计数如实打印）, 1 = 结构违规 / 写命令拒绝, 2 = 用法错 / IO 失败。

import { readFile, writeFile, readdir } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseRegistry, validateRegistry, serializeRegistry, sortRegistry, cmpCodeUnit } from './lib/registry.mjs';
import { parsePrefixes, findTable } from './check-id-lifecycle.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

const DOC_REGISTRY = 'docs/context/doc-registry.yaml';
const DOC_ORG = 'docs/age-guides/doc-organization.md';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const FEATURES_DIR = 'docs/requirements/features';
const ARCHIVE_ROOT = 'docs/archive/';
const NORMATIVE_ROOTS = ['docs/architecture', 'docs/design', 'docs/context', 'docs/age-guides', 'docs/skills', 'docs/requirements', 'docs/references', 'docs/process', 'docs/errors', 'guide'];
const NORMATIVE_FILES = ['AGENTS.md', 'docs/index.md', 'docs/roadmaps/README.md'];
const ID_RE = /^DOC-\d{4}$/;
const ID_NUM_RE = /^DOC-(\d{4})$/;
const STATUSES = ['active', 'deprecated', 'superseded', 'archived'];
// 状态 DAG（Decision 5 + 本计划 Phase 3 转移表）：静态快照没有历史，转移只能在写命令里拒绝；
// 静态检查只验证状态自身的形状不变量（successor/archive/note）。
const TRANSITIONS = {
  active: ['deprecated', 'superseded', 'archived'],
  deprecated: ['superseded', 'archived'],
  superseded: ['archived'],
  archived: [],
};
const ENTRY_FIELDS = ['id', 'path', 'status', 'owner', 'features', 'moved-from', 'successor', 'note'];
const REQUIRED_FIELDS = ['id', 'path', 'status', 'owner', 'features'];
const OWNER_MAP_HEADERS = ['Design directory', 'Owner MOD'];
const OWNER_MAP_ROWS = 21;

class DocRegistryError extends Error {}

const normalizeRel = (p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '');

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function nonEmptyString(v) {
  return typeof v === 'string' && v.trim() !== '';
}

// ---------------- 输入装载 ----------------

async function walkMarkdown(base, dir, out) {
  let entries;
  try { entries = await readdir(path.join(base, dir), { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) await walkMarkdown(base, rel, out);
    else if (e.name.endsWith('.md') && !/^\d{4}-\d{2}-\d{2}/.test(e.name)) out.push(rel);
  }
}

// normative 集合 = doc-organization.md 两分类中的 normative 根 + 三个入口文件（timeliness 不入表）。
export async function enumerateNormative(base = rootDir) {
  const out = [];
  for (const r of NORMATIVE_ROOTS) await walkMarkdown(base, r, out);
  for (const f of NORMATIVE_FILES) if (existsSync(path.join(base, f))) out.push(f);
  return out.sort();
}

export function isNormativePath(p) {
  const rel = normalizeRel(p);
  if (!rel.endsWith('.md') || /^\d{4}-\d{2}-\d{2}/.test(path.posix.basename(rel))) return false;
  if (NORMATIVE_FILES.includes(rel)) return true;
  return NORMATIVE_ROOTS.some((r) => rel.startsWith(`${r}/`));
}

// design 目录 → owner MOD 映射表（doc-organization.md，机器可读）。
export function parseOwnerMap(text) {
  const errors = [];
  const map = new Map();
  const table = findTable(String(text).split('\n'), OWNER_MAP_HEADERS);
  if (!table) {
    errors.push(`${DOC_ORG}: 未找到 Design directory / Owner MOD 映射表`);
    return { map, errors };
  }
  const di = table.header.indexOf('Design directory');
  const mi = table.header.indexOf('Owner MOD');
  for (const row of table.rows) {
    if (row.length !== table.header.length) { errors.push(`${DOC_ORG}: 映射表行宽不匹配: ${row.join(' | ')}`); continue; }
    const dir = String(row[di]).replace(/`/g, '').trim();
    const mod = String(row[mi]).replace(/`/g, '').trim();
    if (!/^[a-z0-9-]+$/.test(dir)) { errors.push(`${DOC_ORG}: 映射表 design 目录非法: ${JSON.stringify(dir)}`); continue; }
    if (!/^[a-z][a-z0-9]*$/.test(mod)) { errors.push(`${DOC_ORG}: 映射表 owner MOD 非法: ${JSON.stringify(mod)}`); continue; }
    if (map.has(dir)) { errors.push(`${DOC_ORG}: 映射表 design 目录重复: ${dir}`); continue; }
    map.set(dir, mod);
  }
  if (map.size !== OWNER_MAP_ROWS) errors.push(`${DOC_ORG}: 映射表必须恰好 ${OWNER_MAP_ROWS} 行，实际 ${map.size}`);
  return { map, errors };
}

export function deriveOwner(p, ownerMap) {
  const rel = normalizeRel(p);
  const m = rel.match(/^docs\/design\/([^/]+)\//);
  if (!m) return 'common';
  if (!ownerMap.has(m[1])) throw new DocRegistryError(`design 目录无 owner 映射: docs/design/${m[1]}/（见 ${DOC_ORG}）`);
  return ownerMap.get(m[1]);
}

async function loadFeatureIndex(base = rootDir) {
  const ids = new Set();
  const reverse = new Map();
  const errors = [];
  let names = [];
  try { names = (await readdir(path.join(base, FEATURES_DIR))).filter((n) => n.endsWith('.features.yaml')).sort(); }
  catch { return { ids, reverse, errors: [`${FEATURES_DIR}: 目录不可读`] }; }
  for (const name of names) {
    const file = `${FEATURES_DIR}/${name}`;
    const text = await readFile(path.join(base, file), 'utf8');
    let reg;
    try { reg = parseRegistry(text, { kind: 'feature-registry', file }); }
    catch (e) { errors.push(`${file}: ${e.message}`); continue; }
    const list = reg.doc.features;
    if (!Array.isArray(list)) continue;
    for (const f of list) {
      if (!f || typeof f.id !== 'string') continue;
      ids.add(f.id);
      const od = f['owner-doc'];
      if (typeof od !== 'string' || !od) continue;
      if (!reverse.has(od)) reverse.set(od, []);
      reverse.get(od).push(f.id);
    }
  }
  return { ids, reverse, errors };
}

export async function loadInputs(base = rootDir) {
  const registryPath = path.join(base, DOC_REGISTRY);
  const registryText = existsSync(registryPath) ? await readFile(registryPath, 'utf8') : null;
  const orgText = await readFile(path.join(base, DOC_ORG), 'utf8');
  const prefixText = await readFile(path.join(base, PREFIX_DOC), 'utf8');
  const prefixes = parsePrefixes(prefixText);
  const { map: ownerMap, errors: ownerMapErrors } = parseOwnerMap(orgText);
  const normativePaths = await enumerateNormative(base);
  const feature = await loadFeatureIndex(base);
  return { base, registryText, prefixes, ownerMap, ownerMapErrors, normativePaths, pathExists: (p) => existsSync(path.join(base, p)), featureIds: feature.ids, featureOwnerDocs: feature.reverse, featureErrors: feature.errors };
}

// ---------------- 核心校验（纯函数：磁盘事实由调用方注入） ----------------

export function validateDocRegistry({
  registryText,
  normativePaths = [],
  pathExists = () => true,
  ownerMap = new Map(),
  ownerMapErrors = [],
  prefixes = new Set(),
  featureIds = new Set(),
  featureOwnerDocs = new Map(),
  featureErrors = [],
  file = DOC_REGISTRY,
}) {
  const violations = [];
  const warnings = [];
  const err = (m) => violations.push(`${file}: ${m}`);
  for (const e of [...ownerMapErrors, ...featureErrors]) violations.push(e);

  let reg;
  try { reg = parseRegistry(registryText, { kind: 'doc-registry', file }); }
  catch (e) { return { violations: [`${file}: 登记表不可解析: ${e.message}`], warnings, stats: {} }; }

  violations.push(...validateRegistry(reg, { kind: 'doc-registry', file, strict: true }).violations);
  const doc = reg.doc;
  const docs = Array.isArray(doc.documents) ? doc.documents : [];
  if (!Array.isArray(doc.documents)) err('documents 必须是列表');
  if (Array.isArray(doc.aliases) && doc.aliases.length) err(`aliases 必须为空（DOC 的路径历史只走 moved-from）: ${doc.aliases.length} 条`);

  const normative = new Set(normativePaths.map(normalizeRel));
  const ids = new Set();
  const paths = new Set();
  const entries = [];

  docs.forEach((raw, idx) => {
    const at = (m) => err(`documents #${idx + 1} ${m}`);
    if (!isPlainObject(raw)) { at('必须是映射'); return; }
    for (const k of Object.keys(raw)) if (!ENTRY_FIELDS.includes(k)) at(`未知字段 ${k}（允许 ${ENTRY_FIELDS.join('|')}）`);
    for (const k of REQUIRED_FIELDS) if (!(k in raw)) at(`缺必填字段 ${k}`);
    if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) at(`id 语法坏: ${JSON.stringify(raw.id)}（要求 ${ID_RE.source}）`);
    else if (ids.has(raw.id)) at(`id 重复: ${raw.id}`);
    else ids.add(raw.id);
    if (!nonEmptyString(raw.path)) at('path 必须为非空字符串');
    else {
      const p = normalizeRel(raw.path);
      if (p !== raw.path) at(`path 必须为仓库相对 POSIX 路径（无 ./ 与反斜杠）: ${raw.path}`);
      if (!p.endsWith('.md')) at(`path 必须是 .md 文档: ${p}`);
      if (paths.has(p)) at(`path 重复: ${p}`);
      paths.add(p);
      if (!pathExists(p)) at(`path 不存在: ${p}`);
    }
    if (!STATUSES.includes(raw.status)) at(`status 非法: ${JSON.stringify(raw.status)}（允许 ${STATUSES.join('|')}）`);
    if (typeof raw.owner !== 'string' || !prefixes.has(raw.owner)) at(`owner 非法: ${JSON.stringify(raw.owner)}（必须是 ${PREFIX_DOC} 的 token）`);
    if (!Array.isArray(raw.features)) at('features 必须是列表');
    else for (const f of raw.features) if (!nonEmptyString(f)) at(`features 含非法引用: ${JSON.stringify(f)}`);
    if ('moved-from' in raw && !Array.isArray(raw['moved-from'])) at('moved-from 必须是列表');
    if ('successor' in raw && !nonEmptyString(raw.successor)) at('successor 必须为非空字符串');
    if ('note' in raw && !nonEmptyString(raw.note)) at('note 必须为非空字符串');
    entries.push({ raw, idx });
  });

  // 路径历史：moved-from 是 append-only 的唯一历史；旧路径不得仍存在/与当前或其它历史重复。
  const movedAll = new Map();
  for (const { raw, idx } of entries) {
    const list = Array.isArray(raw['moved-from']) ? raw['moved-from'] : [];
    const seen = new Set();
    for (const mpRaw of list) {
      if (!nonEmptyString(mpRaw)) { err(`documents #${idx + 1} moved-from 含非字符串`); continue; }
      const mp = normalizeRel(mpRaw);
      if (seen.has(mp)) err(`documents #${idx + 1} moved-from 内重复: ${mp}`);
      seen.add(mp);
      if (mp === normalizeRel(raw.path)) err(`documents #${idx + 1} moved-from 不得等于当前 path: ${mp}`);
      if (pathExists(mp)) err(`documents #${idx + 1} moved-from 路径仍存在（歧义）: ${mp}`);
      if (paths.has(mp)) err(`moved-from 路径与当前 path 重复: ${mp}`);
      if (movedAll.has(mp)) err(`moved-from 路径跨条目重复: ${mp}（#${movedAll.get(mp) + 1} 与 #${idx + 1}）`);
      else movedAll.set(mp, idx);
    }
  }

  // 生命周期形状（历史转移由写命令拒绝；静态快照无历史）。
  const tombKeys = new Set(reg.tombstones.filter(isPlainObject).map((t) => t.key).filter(nonEmptyString));
  for (const { raw, idx } of entries) {
    const where = `documents #${idx + 1} ${raw.id ?? ''}`;
    const p = typeof raw.path === 'string' ? normalizeRel(raw.path) : '';
    if (raw.status === 'archived') {
      if (!p.startsWith(ARCHIVE_ROOT)) err(`${where}: archived 的 path 必须在 ${ARCHIVE_ROOT} 下: ${p}`);
      if (!nonEmptyString(raw.note)) err(`${where}: archived 必须有 note 记录人工批准引用（AGENTS.md 规则 14）`);
    } else if (p.startsWith(ARCHIVE_ROOT)) {
      err(`${where}: 非 archived 条目不得位于 ${ARCHIVE_ROOT}: ${p}`);
    }
    if (raw.status === 'superseded' && !raw.successor) err(`${where}: superseded 必须带 successor`);
    if ((raw.status === 'active' || raw.status === 'deprecated') && raw.successor) err(`${where}: ${raw.status} 不得带 successor（仅 superseded 必填、archived 可保留）`);
    if (raw.successor) {
      if (raw.successor === raw.id) err(`${where}: successor 自指: ${raw.id}`);
      else if (!ids.has(raw.successor) && !tombKeys.has(raw.successor)) err(`${where}: successor 不可解析: ${raw.id} → ${raw.successor}`);
    }
  }
  // successor 链不得成环。
  {
    const succ = new Map(entries.filter(({ raw }) => nonEmptyString(raw.id) && nonEmptyString(raw.successor)).map(({ raw }) => [raw.id, raw.successor]));
    const reported = new Set();
    for (const start of succ.keys()) {
      const seen = new Set([start]);
      let cur = succ.get(start);
      while (cur && succ.has(cur)) {
        if (seen.has(cur)) {
          const key = [...seen].sort().join(',');
          if (!reported.has(key)) { reported.add(key); err(`successor 链成环: ${[...seen].join(' → ')} → ${cur}`); }
          break;
        }
        seen.add(cur);
        cur = succ.get(cur);
      }
    }
  }

  // 覆盖：normative 枚举 = 非 archived 登记 path 集合（archived 只允许 archive 路径）。
  const registryNormative = new Set(entries.filter(({ raw }) => raw.status !== 'archived' && nonEmptyString(raw.path)).map(({ raw }) => normalizeRel(raw.path)));
  const missing = [...normative].filter((p) => !registryNormative.has(p));
  const extra = [...registryNormative].filter((p) => !normative.has(p));
  for (const p of missing) err(`normative 文档未登记: ${p}`);
  for (const p of extra) err(`登记 path 越界 normative 面: ${p}`);

  // owner：design 目录按映射表，其余 common。archived 条目保留退场前的 owner（archive 路径不参与映射）。
  for (const { raw } of entries) {
    if (!nonEmptyString(raw.path) || raw.status === 'archived') continue;
    const p = normalizeRel(raw.path);
    let expected;
    try { expected = deriveOwner(p, ownerMap); }
    catch (e) { err(`documents ${raw.id}: ${e.message}`); continue; }
    if (raw.owner !== expected) err(`documents ${raw.id}: owner 与映射表不符: ${raw.owner} ≠ ${expected}（${p}）`);
  }

  // 特性：引用可解析 + features ⊇ reverse(owner-doc)。
  for (const { raw } of entries) {
    if (!Array.isArray(raw.features)) continue;
    const seen = new Set();
    for (const f of raw.features) {
      if (seen.has(f)) err(`documents ${raw.id}: features 重复: ${f}`);
      seen.add(f);
      if (!featureIds.has(f)) err(`documents ${raw.id}: features 悬空（特性登记表无此 id）: ${f}`);
    }
    const reverse = featureOwnerDocs.get(normalizeRel(raw.path)) || [];
    for (const f of reverse) if (!seen.has(f)) err(`documents ${raw.id}: 反向映射遗漏: owner-doc 指向本文件但 features 缺 ${f}`);
  }

  // 墓碑键语法（其余墓碑/别名不变量由共享库负责）。
  reg.tombstones.forEach((t, i) => {
    if (isPlainObject(t) && nonEmptyString(t.key) && !ID_RE.test(t.key)) err(`tombstones #${i + 1} key 语法坏: ${t.key}`);
  });

  const byStatus = {};
  const byOwner = {};
  for (const { raw } of entries) {
    byStatus[raw.status] = (byStatus[raw.status] || 0) + 1;
    byOwner[raw.owner] = (byOwner[raw.owner] || 0) + 1;
  }
  const featuresLinked = entries.filter(({ raw }) => Array.isArray(raw.features) && raw.features.length).length;
  const stats = {
    documents: docs.length,
    tombstones: reg.tombstones.length,
    aliases: reg.aliases.length,
    byStatus,
    byOwner,
    featuresLinked,
    featuresEmpty: docs.length - featuresLinked,
    coverage: { normative: normative.size, registered: registryNormative.size, missing: missing.length, extra: extra.length },
  };
  if (stats.featuresEmpty) warnings.push(`report-only: ${stats.featuresEmpty} 份文档暂无关联特性（种子只来自 owner-doc 反向映射；逐条裁决归 WI17）`);
  return { violations: [...new Set(violations)], warnings, stats, reg };
}

// ---------------- 写命令（全部先拒绝非法输入，再由调用方整体校验后落盘） ----------------

function findEntry(doc, id) {
  const list = Array.isArray(doc.documents) ? doc.documents : [];
  const idx = list.findIndex((e) => e && e.id === id);
  if (idx < 0) throw new DocRegistryError(`未登记的 DOC id: ${id}`);
  return { list, idx, entry: list[idx] };
}

function nextDocNumber(doc) {
  let max = 0;
  const consume = (id) => { const m = typeof id === 'string' && id.match(ID_NUM_RE); if (m) max = Math.max(max, Number(m[1])); };
  for (const e of doc.documents || []) consume(e && e.id);
  for (const t of doc.tombstones || []) consume(t && t.key);
  for (const a of doc.aliases || []) consume(a && a.from);
  if (max >= 9999) throw new DocRegistryError('DOC 编号已用尽（DOC-9999 之后不再分配）');
  return `DOC-${String(max + 1).padStart(4, '0')}`;
}

function assertPathFree(doc, p, { exceptId = null } = {}) {
  for (const e of doc.documents || []) {
    if (!e) continue;
    if (e.id !== exceptId && normalizeRel(e.path) === p) throw new DocRegistryError(`路径已被 ${e.id} 登记: ${p}`);
    if ((e['moved-from'] || []).map(normalizeRel).includes(p)) throw new DocRegistryError(`路径出现在 ${e.id} 的 moved-from 历史中，不得复用: ${p}`);
  }
}

function appendApproval(note, approval) {
  const base = nonEmptyString(note) ? note.trim().replace(/[;；]\s*$/, '') : null;
  const add = `archived approval: ${approval}`;
  return base ? `${base}; ${add}` : add;
}

function sortDocuments(doc) {
  if (Array.isArray(doc.documents)) doc.documents.sort((a, b) => cmpCodeUnit(String(a?.id ?? ''), String(b?.id ?? '')));
  if (Array.isArray(doc.tombstones)) doc.tombstones.sort((a, b) => cmpCodeUnit(String(a?.key ?? ''), String(b?.key ?? '')));
  if (Array.isArray(doc.aliases)) doc.aliases.sort((a, b) => cmpCodeUnit(String(a?.from ?? ''), String(b?.from ?? '')));
  return doc;
}

function assertSuccessor(doc, id, successor, selfIds) {
  if (!nonEmptyString(successor)) throw new DocRegistryError('--successor 必须为非空 DOC id');
  if (!ID_RE.test(successor)) throw new DocRegistryError(`--successor 语法坏: ${successor}（要求 ${ID_RE.source}）`);
  if (successor === id) throw new DocRegistryError(`--successor 不得自指: ${id}`);
  if (!selfIds.has(successor)) throw new DocRegistryError(`--successor 不可解析（不在 documents 或 tombstones）: ${successor}`);
}

export function applyRegister(doc, pathArg, ctx) {
  const next = structuredClone(doc);
  const p = normalizeRel(pathArg);
  if (!p.endsWith('.md')) throw new DocRegistryError(`--register 只接受 .md 文档: ${p}`);
  if (!isNormativePath(p)) throw new DocRegistryError(`--register 路径越界 normative 根（timeliness 不入表）: ${p}`);
  if (!ctx.pathExists(p)) throw new DocRegistryError(`--register 路径不存在: ${p}`);
  assertPathFree(next, p);
  const owner = deriveOwner(p, ctx.ownerMap);
  const features = [...(ctx.featureOwnerDocs.get(p) || [])].sort();
  const id = nextDocNumber(next);
  next.documents = [...(next.documents || []), { id, path: p, status: 'active', owner, features }];
  sortDocuments(next);
  return { doc: next, id };
}

export function applyMove(doc, id, newPathArg, { approval = null } = {}, ctx) {
  const next = structuredClone(doc);
  const { entry } = findEntry(next, id);
  const from = normalizeRel(entry.path);
  const to = normalizeRel(newPathArg);
  if (to === from) throw new DocRegistryError(`--move 新旧路径相同: ${to}`);
  if (!to.endsWith('.md')) throw new DocRegistryError(`--move 只接受 .md 文档: ${to}`);
  if (!ctx.pathExists(to)) throw new DocRegistryError(`--move 目标路径不存在: ${to}`);
  if (ctx.pathExists(from)) throw new DocRegistryError(`--move 旧路径仍存在（先在磁盘上移动文件再登记）: ${from}`);
  assertPathFree(next, to, { exceptId: id });
  const moved = Array.isArray(entry['moved-from']) ? entry['moved-from'] : [];
  if (moved.map(normalizeRel).includes(from)) throw new DocRegistryError(`moved-from 已含旧路径: ${from}`);
  const toArchive = to.startsWith(ARCHIVE_ROOT);
  if (!toArchive && entry.status === 'archived') throw new DocRegistryError(`archived 条目不得移出 ${ARCHIVE_ROOT}（先改状态）: ${to}`);
  if (toArchive && entry.status !== 'archived') {
    if (!approval) throw new DocRegistryError(`--move 进入 ${ARCHIVE_ROOT} 必须带 --approval <人工批准引用>（AGENTS.md 规则 14）`);
    if (!(TRANSITIONS[entry.status] || []).includes('archived')) throw new DocRegistryError(`非法状态转移: ${entry.status} → archived`);
    entry.status = 'archived';
    entry.note = appendApproval(entry.note, approval);
  }
  entry.path = to;
  entry['moved-from'] = [...moved, from];
  sortDocuments(next);
  return next;
}

export function applySetStatus(doc, id, statusArg, { successor = null, approval = null } = {}, ctx) {
  const next = structuredClone(doc);
  const { entry } = findEntry(next, id);
  if (!STATUSES.includes(statusArg)) throw new DocRegistryError(`未知 status: ${statusArg}（允许 ${STATUSES.join('|')}）`);
  const cur = entry.status;
  if (cur === statusArg) throw new DocRegistryError(`status 未变化（已是 ${cur}）`);
  const allowed = TRANSITIONS[cur] || [];
  if (!allowed.includes(statusArg)) throw new DocRegistryError(`非法状态转移: ${cur} → ${statusArg}（DAG 允许 ${cur} → ${allowed.join('|') || '∅'}）`);
  if (statusArg === 'archived') {
    if (!approval) throw new DocRegistryError('--set-status archived 必须带 --approval <人工批准引用>（AGENTS.md 规则 14）');
    if (!normalizeRel(entry.path).startsWith(ARCHIVE_ROOT)) throw new DocRegistryError(`archived 要求 path 已在 ${ARCHIVE_ROOT}（先 --move 到 archive）: ${entry.path}`);
    entry.note = appendApproval(entry.note, approval);
  } else if (approval) {
    throw new DocRegistryError(`--approval 只用于 archived（当前目标 ${statusArg}）`);
  }
  const resolvable = new Set([
    ...(next.documents || []).map((e) => e && e.id).filter(nonEmptyString),
    ...(next.tombstones || []).map((t) => t && t.key).filter(nonEmptyString),
  ]);
  if (statusArg === 'superseded') {
    if (!successor) throw new DocRegistryError('--set-status superseded 必须带 --successor DOC-xxxx');
    assertSuccessor(next, id, successor, resolvable);
    const chain = new Map((next.documents || []).filter((e) => e && nonEmptyString(e.successor)).map((e) => [e.id, e.successor]));
    chain.set(id, successor);
    const seen = new Set([id]);
    let curId = successor;
    while (curId && chain.has(curId)) {
      if (seen.has(curId)) throw new DocRegistryError(`successor 链成环: ${[...seen].join(' → ')} → ${curId}`);
      seen.add(curId);
      curId = chain.get(curId);
    }
    entry.successor = successor;
  } else if (successor) {
    throw new DocRegistryError(`--successor 只用于 superseded（当前目标 ${statusArg}）`);
  }
  entry.status = statusArg;
  return next;
}

export function applyRetire(doc, id, { reason, successor = null } = {}, ctx) {
  const next = structuredClone(doc);
  const { list, idx, entry } = findEntry(next, id);
  if (!nonEmptyString(reason)) throw new DocRegistryError('--retire 需要 --reason <text>');
  const p = normalizeRel(entry.path);
  if (ctx.normativeSet.has(p)) throw new DocRegistryError(`--retire 拒绝：文档仍在 normative 根（会造成覆盖空洞）: ${p}（先 --move 到 archive 或修正登记）`);
  const resolvable = new Set([
    ...(next.documents || []).map((e) => e && e.id).filter(nonEmptyString),
    ...(next.tombstones || []).map((t) => t && t.key).filter(nonEmptyString),
  ]);
  if (successor) assertSuccessor(next, id, successor, resolvable);
  list.splice(idx, 1);
  next.tombstones = [...(next.tombstones || []), { key: id, state: 'retired', reason: reason.trim(), successor: successor || null, date: ctx.today, owner: 'wi3-executor' }];
  sortDocuments(next);
  return next;
}

// --sync-features：把特性登记表 owner-doc 反向映射并集补齐到各文档条目的 features（只增不减，保留人工额外关联）。
export function applySyncFeatures(doc, ctx) {
  const next = JSON.parse(JSON.stringify(doc));
  const changed = [];
  for (const entry of Array.isArray(next.documents) ? next.documents : []) {
    if (!entry || typeof entry.path !== 'string') continue;
    const reverse = ctx.featureOwnerDocs.get(entry.path) || ctx.featureOwnerDocs.get(normalizeRel(entry.path)) || [];
    if (!reverse.length) continue;
    const cur = Array.isArray(entry.features) ? entry.features : (entry.features = []);
    const want = [...new Set([...cur, ...reverse])].sort(cmpCodeUnit);
    if (want.length !== cur.length) changed.push({ id: entry.id, added: want.filter((f) => !cur.includes(f)) });
    entry.features = want;
  }
  return { doc: next, changed };
}

// ---------------- --self-test（内嵌 fixture，不落盘） ----------------

function dumpDoc(doc) {
  return serializeRegistry(doc, { format: 'yaml' });
}

export function selfTest() {
  const fails = [];
  const ok = (cond, label) => { if (!cond) fails.push(label); };
  const has = (arr, needle, label) => ok(arr.some((v) => String(v).includes(needle)), `${label}: 未抓出（得到 ${JSON.stringify(arr.slice(0, 3))}…）`);
  const throws = (fn, needle, label) => {
    try { fn(); fails.push(`${label}: 未拒绝`); }
    catch (e) {
      if (!(e instanceof DocRegistryError)) fails.push(`${label}: 应为 DocRegistryError，得到 ${e?.constructor?.name}: ${e?.message}`);
      else if (needle && !e.message.includes(needle)) fails.push(`${label}: 消息不含 "${needle}": ${e.message}`);
    }
  };

  const normative = ['AGENTS.md', 'docs/design/sales/order.md', 'docs/design/sales/old.md', 'docs/design/sales/moved.md'];
  const existing = new Set([...normative, 'docs/archive/legacy.md', 'docs/index.md', 'docs/design/sales/new-name.md']);
  const ownerMap = new Map([['sales', 'sal']]);
  const prefixes = new Set(['sal', 'common']);
  const featureIds = new Set(['SAL-ORDER-001']);
  const featureOwnerDocs = new Map([['docs/design/sales/order.md', ['SAL-ORDER-001']]]);
  const ctx = (over = {}) => ({
    ownerMap,
    prefixes,
    featureIds,
    featureOwnerDocs,
    normativePaths: normative,
    normativeSet: new Set(normative),
    pathExists: (p) => existing.has(p),
    today: '2026-12-21',
    ...over,
  });
  const green = () => ({
    schema: 'doc-registry/v1',
    documents: [
      { id: 'DOC-0001', path: 'AGENTS.md', status: 'active', owner: 'common', features: [] },
      { id: 'DOC-0002', path: 'docs/design/sales/order.md', status: 'active', owner: 'sal', features: ['SAL-ORDER-001'] },
      { id: 'DOC-0003', path: 'docs/design/sales/old.md', status: 'superseded', owner: 'sal', features: [], successor: 'DOC-0002' },
      { id: 'DOC-0004', path: 'docs/archive/legacy.md', status: 'archived', owner: 'common', features: [], note: 'archived approval: human-2026-12-21' },
      { id: 'DOC-0005', path: 'docs/design/sales/moved.md', status: 'active', owner: 'sal', features: [], 'moved-from': ['docs/design/sales/old-name.md'] },
    ],
    tombstones: [{ key: 'DOC-0009', state: 'retired', reason: 'bad registration', date: '2026-12-21', owner: 'wi3-executor' }],
    aliases: [],
  });
  const check = (doc, over = {}) => validateDocRegistry({
    registryText: dumpDoc(doc),
    normativePaths: normative,
    pathExists: ctx().pathExists,
    ownerMap,
    prefixes,
    featureIds,
    featureOwnerDocs,
    ...over,
  });

  // 绿色 fixture 零误报。
  {
    const res = check(green());
    ok(res.violations.length === 0, `绿色 fixture 应零违规: ${JSON.stringify(res.violations)}`);
  }

  // 结构 / schema 故障注入。
  {
    const d = green(); delete d.schema;
    has(check(d).violations, '缺 schema', '(1) 缺信封键');
  }
  {
    const d = green(); d.documents[0].id = 'DOC-1';
    has(check(d).violations, 'id 语法坏', '(2) id 语法坏');
  }
  {
    const d = green(); d.documents[1].id = 'DOC-0001';
    has(check(d).violations, '重复', '(3) 重复 id');
  }
  {
    const d = green(); d.documents[1].path = 'AGENTS.md';
    has(check(d).violations, 'path 重复', '(4) 重复 path');
  }
  {
    const d = green(); d.documents[0].path = 'docs/design/sales/ghost.md';
    has(check(d).violations, 'path 不存在', '(5) path 不存在');
  }
  {
    const d = green(); d.documents[0].path = 'docs/plans/outside.md';
    has(check(d, { pathExists: (p) => existing.has(p) || p === 'docs/plans/outside.md' }).violations, '越界 normative', '(6) path 越界 normative');
  }
  {
    const d = green(); d.documents[0].owner = 'zzz';
    has(check(d).violations, 'owner 非法', '(7) owner 非法');
  }
  {
    const d = green(); d.documents[0].status = 'retired';
    has(check(d).violations, 'status 非法', '(8) status 非法');
  }
  {
    const d = green(); delete d.documents[2].successor;
    has(check(d).violations, 'superseded 必须带 successor', '(9) superseded 缺 successor');
  }
  {
    const d = green(); d.documents[2].successor = 'DOC-9999';
    has(check(d).violations, '不可解析', '(10a) successor 悬空');
    const d2 = green(); d2.documents[2].successor = 'DOC-0003';
    has(check(d2).violations, '自指', '(10b) successor 自指');
  }
  {
    const d = green(); d.documents[4]['moved-from'] = ['AGENTS.md'];
    has(check(d).violations, '仍存在', '(11) moved-from 仍存在');
  }
  {
    const d = green(); d.documents[4]['moved-from'] = ['docs/design/sales/order.md'];
    has(check(d).violations, '重复', '(12) moved-from 重复');
  }
  {
    const d = green(); d.tombstones.push({ key: 'DOC-0001', state: 'retired', reason: 'r', date: '2026-12-21', owner: 'o' });
    has(check(d).violations, '墓碑与 active 重叠', '(13) 墓碑与 active 重叠');
  }
  {
    const d = green(); d.documents[1].features = ['SAL-GHOST-999'];
    has(check(d).violations, '悬空', '(14) features 悬空');
  }
  {
    const d = green(); d.documents[1].features = [];
    has(check(d).violations, '反向映射遗漏', '(15) 反向映射遗漏');
  }
  {
    const d = green(); d.documents.reverse();
    has(check(d).violations, '未按 id 升序', '(16) 未排序');
  }
  {
    const d = green(); d.documents[3].path = 'docs/design/sales/legacy.md';
    has(check(d, { pathExists: () => true }).violations, 'archived 的 path 必须在', '(17) archived 路径不在 archive');
  }

  // 写命令：非法转移 / 缺 approval / owner 映射 / 覆盖空洞 / 编号不复用 / move 语义 / retire。
  {
    throws(() => applySetStatus(green(), 'DOC-0004', 'active', {}, ctx()), '非法状态转移', '(18) 非法状态转移');
    throws(() => applySetStatus(green(), 'DOC-0002', 'archived', {}, ctx()), 'approval', '(19) archived 无 --approval');
    const d = green(); d.documents[1].owner = 'common';
    has(check(d).violations, 'owner 与映射表不符', '(20) owner 与映射表不符');
    has(check(green(), { normativePaths: [...normative, 'docs/index.md'] }).violations, '未登记', '(21) 覆盖空洞');
  }
  {
    const reg = applyRegister(green(), 'docs/index.md', ctx());
    ok(reg.id === 'DOC-0010', `--register 应分配 DOC-0010（不复用墓碑 DOC-0009），得到 ${reg.id}`);
    const res = check(reg.doc, { normativePaths: [...normative, 'docs/index.md'] });
    ok(res.violations.length === 0, `--register 结果应零违规: ${JSON.stringify(res.violations)}`);
    ok(reg.doc.documents.find((e) => e.id === reg.id).owner === 'common', '--register 非 design 路径 owner 应为 common');
    throws(() => applyRegister(green(), 'AGENTS.md', ctx()), '路径已被', '--register 重复路径');
    throws(() => applyRegister(green(), 'docs/plans/x.md', ctx({ pathExists: () => true })), '越界 normative', '--register 越界');
  }
  {
    const movedCtx = ctx({
      pathExists: (p) => (p === 'docs/design/sales/moved.md' ? false : existing.has(p)),
      normativePaths: ['AGENTS.md', 'docs/design/sales/order.md', 'docs/design/sales/old.md', 'docs/design/sales/new-name.md'],
      normativeSet: new Set(['AGENTS.md', 'docs/design/sales/order.md', 'docs/design/sales/old.md', 'docs/design/sales/new-name.md']),
    });
    const next = applyMove(green(), 'DOC-0005', 'docs/design/sales/new-name.md', {}, movedCtx);
    const entry = next.documents.find((e) => e.id === 'DOC-0005');
    ok(entry.path === 'docs/design/sales/new-name.md', '--move 应更新 path');
    ok(entry['moved-from'].join(',') === 'docs/design/sales/old-name.md,docs/design/sales/moved.md', `--move 应 append moved-from（得到 ${entry['moved-from']}）`);
    ok(!movedCtx.pathExists('docs/design/sales/moved.md'), '--move 后旧路径不应存在');
    const res = validateDocRegistry({ registryText: dumpDoc(next), normativePaths: movedCtx.normativePaths, pathExists: movedCtx.pathExists, ownerMap, prefixes, featureIds, featureOwnerDocs });
    ok(res.violations.length === 0, `--move 结果应零违规: ${JSON.stringify(res.violations)}`);
    throws(() => applyMove(green(), 'DOC-0005', 'docs/design/sales/new-name.md', {}, ctx()), '旧路径仍存在', '--move 旧路径未消失');
    throws(() => applyMove(green(), 'DOC-0002', 'docs/archive/order.md', {}, ctx({ pathExists: (p) => (p === 'docs/archive/order.md' ? true : p === 'docs/design/sales/order.md' ? false : existing.has(p)) })), 'approval', '--move 进 archive 缺 approval');
  }
  {
    const deprecated = applySetStatus(green(), 'DOC-0001', 'deprecated', {}, ctx());
    ok(deprecated.documents[0].status === 'deprecated', '--set-status active → deprecated 应成功');
    const res = check(deprecated);
    ok(res.violations.length === 0, `--set-status deprecated 结果应零违规: ${JSON.stringify(res.violations)}`);
    throws(() => applyRetire(green(), 'DOC-0002', { reason: 'x' }, ctx()), 'normative', '--retire 拒绝 normative 文档');
    const retired = applyRetire(green(), 'DOC-0004', { reason: 'wrong registration' }, ctx());
    ok(retired.documents.length === 4 && retired.tombstones.some((t) => t.key === 'DOC-0004'), '--retire archive 条目应移入 tombstones');
    const res2 = check(retired);
    ok(res2.violations.length === 0, `--retire 结果应零违规: ${JSON.stringify(res2.violations)}`);
  }
  {
    const syncCtx = ctx({ featureOwnerDocs: new Map([['docs/design/sales/order.md', ['SAL-ORDER-001']], ['docs/design/sales/moved.md', ['SAL-NEW-002']]]) });
    const synced = applySyncFeatures(green(), syncCtx);
    const moved = synced.doc.documents.find((e) => e.id === 'DOC-0005');
    ok(moved.features.includes('SAL-NEW-002'), `(22) --sync-features 应补齐反向映射（得到 ${JSON.stringify(moved.features)}）`);
    ok(synced.doc.documents.find((e) => e.id === 'DOC-0002').features.join(',') === 'SAL-ORDER-001', '(22) --sync-features 不应删除既有/人工关联');
    ok(synced.changed.length === 1, `(22) --sync-features 只改有新增的文档（得到 ${synced.changed.length}）`);
    ok(applySyncFeatures(synced.doc, syncCtx).changed.length === 0, '(22) --sync-features 应幂等');
  }

  if (fails.length) {
    for (const f of fails) console.error(`[self-test] FAIL: ${f}`);
    console.error(`[check-doc-registry] self-test FAIL (${fails.length})`);
    return 1;
  }
  console.log('[check-doc-registry] self-test OK (22 fault classes + 绿色 fixture + 写命令语义)');
  return 0;
}

// ---------------- 输出 ----------------

function printHuman(result) {
  const s = result.stats || {};
  console.log('[check-doc-registry] 文档登记表检查');
  if (s.documents !== undefined) {
    console.log(`  登记表: ${DOC_REGISTRY}（${s.documents} 条 · ${Object.entries(s.byStatus).map(([k, v]) => `${k}=${v}`).join(' · ')} · tombstones=${s.tombstones} · aliases=${s.aliases}）`);
    console.log(`  owner: ${Object.entries(s.byOwner).sort().map(([k, v]) => `${k}=${v}`).join(' · ')}`);
    console.log(`  features: ${s.featuresLinked} 条文档有关联 · ${s.featuresEmpty} 条为空`);
    console.log(`  覆盖: normative=${s.coverage.normative} · 登记=${s.coverage.registered} · 未登记=${s.coverage.missing} · 越界=${s.coverage.extra}`);
  }
  for (const w of result.warnings) console.log(`  ${w}`);
  if (result.violations.length) {
    console.error(`[check-doc-registry] 结构违规 ${result.violations.length} 项:`);
    for (const v of result.violations) console.error(`  - ${v}`);
    console.error('[check-doc-registry] FAIL');
  } else {
    console.log('[check-doc-registry] OK');
  }
}

function toJson(result) {
  return { ok: result.violations.length === 0, ...result.stats, warnings: result.warnings, violations: result.violations };
}

// ---------------- main ----------------

function parseArgs(args) {
  const out = { base: null, json: false, command: null, params: [], approval: null, successor: null, reason: null };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--json') out.json = true;
    else if (a === '--base') { out.base = args[++i]; if (!out.base) throw new DocRegistryError('--base 需要目录参数'); }
    else if (a === '--register') { out.command = 'register'; out.params = [args[++i]]; }
    else if (a === '--move') { out.command = 'move'; out.params = [args[++i], args[++i]]; }
    else if (a === '--set-status') { out.command = 'set-status'; out.params = [args[++i], args[++i]]; }
    else if (a === '--retire') { out.command = 'retire'; out.params = [args[++i]]; }
    else if (a === '--sync-features') { out.command = 'sync-features'; out.params = []; }
    else if (a === '--approval') out.approval = args[++i];
    else if (a === '--successor') out.successor = args[++i];
    else if (a === '--reason') out.reason = args[++i];
    else throw new DocRegistryError(`未知参数: ${a}`);
  }
  const expect = { register: 1, move: 2, 'set-status': 2, retire: 1, 'sync-features': 0 }[out.command];
  if (out.command && (out.params.length !== expect || out.params.some((v) => !v || v.startsWith('--')))) {
    throw new DocRegistryError(`--${out.command} 需要 ${expect} 个参数（得到 ${JSON.stringify(out.params)}）`);
  }
  if (out.command !== 'set-status' && out.successor) throw new DocRegistryError('--successor 只用于 --set-status');
  if (out.command !== 'set-status' && out.command !== 'move' && out.approval) throw new DocRegistryError('--approval 只用于 --move / --set-status');
  if (out.command !== 'retire' && out.command !== 'set-status' && out.reason) throw new DocRegistryError('--reason 只用于 --retire');
  return out;
}

async function runWrite(opts) {
  const base = path.resolve(opts.base || rootDir);
  const inputs = await loadInputs(base);
  if (!inputs.registryText) { console.error(`[check-doc-registry] 登记表不存在: ${path.join(base, DOC_REGISTRY)}`); return 2; }
  let doc;
  try { doc = parseRegistry(inputs.registryText, { kind: 'doc-registry', file: DOC_REGISTRY }).doc; }
  catch (e) { console.error(`[check-doc-registry] 登记表不可解析: ${e.message}`); return 1; }
  const ctx = {
    ownerMap: inputs.ownerMap,
    normativeSet: new Set(inputs.normativePaths),
    pathExists: (p) => existsSync(path.join(base, p)),
    featureOwnerDocs: inputs.featureOwnerDocs,
    today: new Date().toISOString().slice(0, 10),
  };
  let next;
  let message;
  try {
    if (opts.command === 'register') {
      const res = applyRegister(doc, opts.params[0], ctx);
      next = res.doc;
      message = `--register ${opts.params[0]} → ${res.id}`;
    } else if (opts.command === 'move') {
      const [id, to] = opts.params;
      next = applyMove(doc, id, to, { approval: opts.approval }, ctx);
      message = `--move ${id} → ${to}`;
    } else if (opts.command === 'set-status') {
      const [id, status] = opts.params;
      next = applySetStatus(doc, id, status, { successor: opts.successor, approval: opts.approval }, ctx);
      message = `--set-status ${id} → ${status}`;
    } else if (opts.command === 'retire') {
      const id = opts.params[0];
      next = applyRetire(doc, id, { reason: opts.reason, successor: opts.successor }, ctx);
      message = `--retire ${id}`;
    } else if (opts.command === 'sync-features') {
      const res = applySyncFeatures(doc, ctx);
      next = res.doc;
      message = `--sync-features（补齐 ${res.changed.length} 份文档：${res.changed.map((c) => `${c.id}+${c.added.length}`).join(', ') || '无变化'}）`;
    }
  } catch (e) {
    if (e instanceof DocRegistryError) { console.error(`[check-doc-registry] 拒绝: ${e.message}`); return 1; }
    throw e;
  }
  const registryText = serializeRegistry(sortRegistry({ kind: 'doc-registry', doc: next }), { format: 'yaml' });
  const res = validateDocRegistry({ ...inputs, pathExists: ctx.pathExists, registryText });
  if (res.violations.length) {
    for (const v of res.violations) console.error(v);
    console.error('[check-doc-registry] 拒绝写入：结果登记表不合法');
    return 1;
  }
  await writeFile(path.join(base, DOC_REGISTRY), registryText, 'utf8');
  console.log(`[check-doc-registry] ${message}（已写入 ${DOC_REGISTRY}）`);
  return 0;
}

async function main() {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--self-test')) {
      if (args.length > 1) { console.error('--self-test 不接受其他参数'); return 2; }
      return selfTest();
    }
    const opts = parseArgs(args);
    if (opts.command) return await runWrite(opts);
    const base = path.resolve(opts.base || rootDir);
    const inputs = await loadInputs(base);
    if (!inputs.registryText) { console.error(`[check-doc-registry] 登记表不存在: ${path.join(base, DOC_REGISTRY)}`); return 2; }
    const result = validateDocRegistry(inputs);
    if (opts.json) console.log(JSON.stringify(toJson(result), null, 2));
    else printHuman(result);
    return result.violations.length ? 1 : 0;
  } catch (e) {
    if (e instanceof DocRegistryError) { console.error(`[check-doc-registry] ${e.message}`); return 2; }
    console.error(`[check-doc-registry] 操作性失败: ${e.message}`);
    return 2;
  }
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(`[check-doc-registry] operational failure: ${e.message}`); process.exitCode = 2; });
}
