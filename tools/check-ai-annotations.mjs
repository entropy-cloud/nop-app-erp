#!/usr/bin/env node
// check-ai-annotations.mjs — WI-F8 AI 注解 ID 锚定校验（schema + 三类锚点引用完整性 + 回链 + xdef 登记纪律）。
//
// Plan: docs/plans/2026-12-20-6-wi-f8-ai-annotation-protocol.md Phase 2
// Spec: docs/architecture/ai-annotation-protocol.md
// Usage:
//   node tools/check-ai-annotations.mjs             # 校验 + stdout 人读报告（pending 人审面在前，report-only）
//   node tools/check-ai-annotations.mjs --self-test # 11 类故障注入自检（内嵌 fixture，不落盘）
//
// 输入面（任一缺失/不可解析 → 结构性违规 exit 1）：
//   (a) docs/annotations/*.annotations.yaml —— AI 注记（schema 见协议 §2）
//   (b) docs/requirements/features/*.features.yaml —— featureId 对账权威（WI-F1 登记表）
//   (c) module-*/model/*.orm.xml —— entity name 全集（受限提取：name/className 属性，短名+全限定名均入集；
//       全量 ORM schema 校验归既有 orm 检查器族，本工具不做）
//   (d) state-machines/**/*.fsm.xml —— <state id> 全集（含 generated/）
//   (e) docs/references/xdef-annotations.yaml —— 登记纪律面（registered 域 xdefPath 指针文件存在性，
//       xdef root 探测 _meta.xdefRootCandidates；root 全不可达时 WARN 跳过——跨仓指针为 best-effort）
// 规则：注记 ID `ANN-<MOD>-<NNN>` 且 MOD ∈ 前缀表 20 token（docs/context/feature-module-prefixes.md）；
//       anchors 至少一项且全部命中权威集（孤儿锚点 = 结构性违规，语义同 WI-F4 孤儿 ID）；
//       source.file 必须存在；provenance/review 形状强制；review.status ∈ pending|approved。
// 退出码：结构性违规 = 1；通过（pending 人审缺口 report-only）= 0；用法错/操作性失败 = 2。
// 零新增依赖：注记登记表读取/信封结构归共享库 tools/lib/registry.mjs（kind annotation-registry）；
// 本文件保留 parseYamlSubset 仅用于非登记表输入 docs/references/xdef-annotations.yaml（边界见 §6）。

import { readFile, readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import { parseRegistry, validateRegistry as validateEnvelope, RegistryError } from './lib/registry.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');
const ANN_DIR = 'docs/annotations';
const FEATURES_DIR = 'docs/requirements/features';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const XDEF_REG = 'docs/references/xdef-annotations.yaml';
const ANN_ID_RE = /^ANN-([A-Z0-9]+)-(\d{3})$/;
const FEATURE_ID_RE = /^[A-Z0-9]+-[A-Z][A-Z0-9_]*(?:_[A-Z][A-Z0-9_]*)*-\d{3}$/;
const FSM_ROOTS = ['state-machines'];
const ORM_GLOB_PREFIX = 'module-';
const ORM_SUFFIX = '/model';
const KINDS = ['rationale', 'risk', 'derived'];
const REVIEW_STATUS = ['pending', 'approved'];
const STRICT = true; // WI2 Phase 4：23 份登记表已迁移，严格模式生效（docs/architecture/registry-schema.md §5）。

class YamlError extends Error {}
class InputError extends Error {}

// ---------------- 受限 YAML 子集解析（仅非登记表输入：xdef-annotations.yaml） ----------------

function stripComment(line) {
  let out = '';
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === q) q = null; out += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; out += ch; continue; }
    if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) break;
    out += ch;
  }
  return out;
}

function parseScalar(raw) {
  const v = raw.trim();
  if (v === 'null' || v === '~' || v === '') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
  return v;
}

// 解析 flow-map：{ domain: orm/, comment: 目录域 }（值内不允许裸 `}`，逗号分隔顶层键）
export function parseFlowMap(text) {
  const inner = text.trim().replace(/^\{/, '').replace(/\}$/, '');
  const out = {};
  let buf = '';
  let depth = 0;
  const parts = [];
  for (const ch of inner) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if (ch === ',' && depth === 0) { parts.push(buf); buf = ''; continue; }
    buf += ch;
  }
  if (buf.trim()) parts.push(buf);
  for (const part of parts) {
    const idx = part.indexOf(':');
    if (idx < 0) throw new YamlError(`flow-map 段缺 key: "${part.trim()}"`);
    out[part.slice(0, idx).trim()] = parseScalar(part.slice(idx + 1));
  }
  return out;
}

// 缩进树解析：返回嵌套对象/数组。仅支持本仓登记文件的固定形状。
export function parseYamlSubset(text, file) {
  const lines = text.split('\n').map((l, i) => ({ no: i + 1, raw: l }));
  let pos = 0;
  let count = 0; // 顶层键数

  function parseBlock(indent) {
    const out = {};
    while (pos < lines.length) {
      const { no, raw } = lines[pos];
      const line = stripComment(raw);
      if (!line.trim() || /^---/.test(line.trim())) { pos++; continue; }
      const curIndent = line.match(/^ */)[0].length;
      if (curIndent < indent) break;
      if (curIndent > indent) throw new YamlError(`${file}:${no} 缩进越级（${curIndent} > ${indent}）`);
      const m = line.trim().match(/^([^:]+):\s*(.*)$/);
      if (!m) throw new YamlError(`${file}:${no} 非 "key: value" 形状: "${line.trim()}"`);
      const key = m[1].trim();
      const rest = m[2].trim();
      pos++;
      if (rest === '') {
        // 嵌套 block：map 或 list
        const next = peekIndent();
        if (next != null && next > indent && lines[pos].raw.trim().startsWith('- ')) out[key] = parseList(next);
        else if (next != null && next > indent) out[key] = parseBlock(next);
        else out[key] = null;
      } else if (rest.startsWith('{')) {
        out[key] = parseFlowMap(rest);
      } else {
        out[key] = parseScalar(rest);
      }
      count++;
    }
    return out;
  }

  function parseList(indent) {
    const arr = [];
    while (pos < lines.length) {
      const { no, raw } = lines[pos];
      const line = stripComment(raw);
      if (!line.trim() || /^---/.test(line.trim())) { pos++; continue; }
      const curIndent = line.match(/^ */)[0].length;
      if (curIndent !== indent || !line.trim().startsWith('- ')) break;
      const rest = line.trim().slice(2).trim();
      pos++;
      if (rest.startsWith('{')) { arr.push(parseFlowMap(rest)); continue; }
      const m = rest.match(/^([^:]+):\s*(.*)$/);
      if (!m) { arr.push(parseScalar(rest)); continue; } // 纯标量列表项
      const itemIndent = curIndent + 2;
      if (m[2].trim() === '') {
        // "- key:" 后同 item 缩进续行
        const obj = { [m[1].trim()]: null };
        while (pos < lines.length) {
          const l2 = stripComment(lines[pos].raw);
          if (!l2.trim() || /^---/.test(l2.trim())) { pos++; continue; }
          const ind2 = l2.match(/^ */)[0].length;
          if (ind2 <= curIndent || l2.trim().startsWith('- ')) break;
          const mm = l2.trim().match(/^([^:]+):\s*(.*)$/);
          if (!mm) throw new YamlError(`${file}:${lines[pos].no} 列表项续行形状坏`);
          const k2 = mm[1].trim(); const r2 = mm[2].trim();
          pos++;
          if (r2 === '') {
            const nxt = peekIndent();
            if (nxt != null && nxt > ind2 && lines[pos].raw.trim().startsWith('- ')) obj[k2] = parseList(nxt);
            else if (nxt != null && nxt > ind2) obj[k2] = parseBlock(nxt);
            else obj[k2] = null;
          } else if (r2.startsWith('{')) obj[k2] = parseFlowMap(r2);
          else obj[k2] = parseScalar(r2);
        }
        arr.push(obj);
      } else {
        // "- id: X" 后可能跟同 item 深一行字段
        const obj = { [m[1].trim()]: m[2].trim().startsWith('{') ? parseFlowMap(m[2].trim()) : parseScalar(m[2]) };
        while (pos < lines.length) {
          const l2 = stripComment(lines[pos].raw);
          if (!l2.trim() || /^---/.test(l2.trim())) { pos++; continue; }
          const ind2 = l2.match(/^ */)[0].length;
          if (ind2 <= curIndent || l2.trim().startsWith('- ')) break;
          const mm = l2.trim().match(/^([^:]+):\s*(.*)$/);
          if (!mm) throw new YamlError(`${file}:${lines[pos].no} 列表项续行形状坏`);
          const k2 = mm[1].trim(); const r2 = mm[2].trim();
          pos++;
          if (r2 === '') {
            const nxt = peekIndent();
            if (nxt != null && nxt > ind2 && lines[pos].raw.trim().startsWith('- ')) obj[k2] = parseList(nxt);
            else if (nxt != null && nxt > ind2) obj[k2] = parseBlock(nxt);
            else obj[k2] = null;
          } else if (r2.startsWith('{')) obj[k2] = parseFlowMap(r2);
          else obj[k2] = parseScalar(r2);
        }
        arr.push(obj);
      }
    }
    return arr;
  }

  function peekIndent() {
    for (let i = pos; i < lines.length; i++) {
      const l = stripComment(lines[i].raw);
      if (!l.trim() || /^---/.test(l.trim())) continue;
      return l.match(/^ */)[0].length;
    }
    return null;
  }

  const doc = parseBlock(0);
  if (count === 0) throw new YamlError(`${file}: 空文档`);
  return doc;
}

// ---------------- 输入面读取 ----------------

async function listFiles(dir, ext) {
  const out = [];
  let entries;
  try { entries = await readdir(path.join(rootDir, dir), { withFileTypes: true }); }
  catch { throw new InputError(`输入目录缺失: ${dir}`); }
  for (const e of entries) if (e.isFile() && e.name.endsWith(ext)) out.push(`${dir}/${e.name}`);
  return out.sort();
}

async function walkFsm(dir, out) {
  let entries;
  try { entries = await readdir(path.join(rootDir, dir), { withFileTypes: true }); }
  catch { throw new InputError(`输入目录缺失: ${dir}`); }
  for (const e of entries) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) await walkFsm(rel, out);
    else if (e.name.endsWith('.fsm.xml')) out.push(rel);
  }
  return out;
}

export function parsePrefixes(text) {
  const prefixes = new Set();
  for (const line of text.split('\n')) {
    const m = line.match(/^\| ([a-z][a-z0-9]*) \|/);
    if (m) prefixes.add(m[1]);
  }
  if (prefixes.size === 0) throw new InputError('前缀表为空（表行解析零命中）');
  return prefixes;
}

export function parseFeatureIds(text) {
  const ids = new Set();
  for (const line of text.split('\n')) {
    const noComment = line.replace(/(^|\s)#.*$/, (mm, p1) => (p1 ? ' ' : ''));
    const m = noComment.match(/^\s+- id:\s*(\S+)\s*$/);
    if (m) ids.add(m[1]);
  }
  return ids;
}

export function parseEntityNames(text) {
  const names = new Set();
  const re = /<entity\b[^>]*>/g;
  let m;
  while ((m = re.exec(text))) {
    for (const attr of m[0].matchAll(/(?:name|className)="([^"]+)"/g)) {
      const v = attr[1];
      names.add(v);
      const short = v.split('.').pop();
      if (short && short !== v) names.add(short);
    }
  }
  return names;
}

export function parseStateIds(text) {
  const ids = new Set();
  for (const m of text.matchAll(/<state\s+id="([^"]+)"/g)) ids.add(m[1]);
  return ids;
}

// ---------------- 校验（纯函数，self-test 直呼） ----------------

export function validateAnnotations(records, mod, file, ctx, violations) {
  const where = (m) => `${file}${m}`;
  const seen = new Set();
  records.forEach((rec, idx) => {
    const at = (m) => where(`#${idx + 1} ${m}`);
    // ID 格式 + 前缀表
    if (typeof rec.id !== 'string' || !ANN_ID_RE.test(rec.id)) { violations.push(at(`注记 ID 不符合 ANN-<MOD>-<NNN> 格式: ${JSON.stringify(rec.id)}`)); }
    else {
      const mod2 = ANN_ID_RE.exec(rec.id)[1];
      if (mod2.toLowerCase() !== mod) violations.push(at(`注记 ID 模块段 ${mod2} 与文件模块 ${mod} 不一致`));
      if (!ctx.prefixes.has(mod2.toLowerCase())) violations.push(at(`注记 ID 模块前缀 ${mod2} 不在前缀表（docs/context/feature-module-prefixes.md）`));
      if (seen.has(rec.id)) violations.push(at(`注记 ID 重复: ${rec.id}`));
      seen.add(rec.id);
    }
    // kind
    if (!KINDS.includes(rec.kind)) violations.push(at(`kind 非法: ${JSON.stringify(rec.kind)}（允许 ${KINDS.join('|')}）`));
    // anchors
    const a = rec.anchors;
    if (!a || typeof a !== 'object' || Array.isArray(a)) { violations.push(at('缺 anchors（必须至少一项锚点）')); }
    else {
      const keys = Object.keys(a).filter((k) => a[k] != null && a[k] !== '');
      if (keys.length === 0) violations.push(at('anchors 零锚点（至少一项）'));
      const unknown = Object.keys(a).filter((k) => !['featureId', 'entity', 'stateId'].includes(k));
      if (unknown.length) violations.push(at(`anchors 未知键: ${unknown.join(',')}（允许 featureId|entity|stateId）`));
      if (a.featureId != null) {
        if (!FEATURE_ID_RE.test(a.featureId)) violations.push(at(`featureId 格式坏: ${a.featureId}`));
        else if (!ctx.featureIds.has(a.featureId)) violations.push(at(`孤儿 featureId（登记表无此行）: ${a.featureId}`));
      }
      if (a.entity != null && !ctx.entities.has(a.entity)) violations.push(at(`孤儿 entity（orm.xml entity name 全集无此名）: ${a.entity}`));
      if (a.stateId != null && !ctx.stateIds.has(a.stateId)) violations.push(at(`孤儿 stateId（fsm 全集无此 id）: ${a.stateId}`));
    }
    // content
    if (typeof rec.content !== 'string' || !rec.content.trim()) violations.push(at('缺 content'));
    // source 回链
    const s = rec.source;
    if (!s || typeof s !== 'object' || typeof s.file !== 'string' || !s.file.trim()) violations.push(at('缺 source.file（强制回链）'));
    else if (!ctx.sourceExists(s.file)) violations.push(at(`source.file 不存在: ${s.file}`));
    // provenance
    const p = rec.provenance;
    if (!p || typeof p !== 'object' || Array.isArray(p)) violations.push(at('缺 provenance（AI 产出必须可溯源）'));
    else {
      for (const k of ['aiModel', 'session', 'date']) if (!p[k] || !String(p[k]).trim()) violations.push(at(`provenance.${k} 缺失`));
    }
    // review
    const r = rec.review;
    if (!r || typeof r !== 'object' || Array.isArray(r)) violations.push(at('缺 review（人审状态强制）'));
    else {
      if (!REVIEW_STATUS.includes(r.status)) violations.push(at(`review.status 非法枚举: ${JSON.stringify(r.status)}（允许 ${REVIEW_STATUS.join('|')}）`));
      if (r.status === 'approved' && (!r.reviewer || !String(r.reviewer).trim())) violations.push(at('review.status=approved 须带 reviewer'));
    }
  });
  return seen;
}

export function validateRegistry(doc, file, ctx, violations) {
  const where = (m) => `${file}${m}`;
  if (!doc || typeof doc !== 'object') { violations.push(where(' 登记表不可解析')); return; }
  if (!doc._meta || typeof doc._meta !== 'object') violations.push(where(' 缺 _meta（登记纪律头强制）'));
  for (const key of ['registered', 'unregistered']) {
    if (!Array.isArray(doc[key])) violations.push(where(` 缺 ${key} 清单（须为数组，诚实承载边界）`));
  }
  if (!Array.isArray(doc.registered) || !Array.isArray(doc.unregistered)) return;
  const regDomains = new Set();
  for (const e of doc.registered) {
    if (!e || !e.domain) { violations.push(where(` registered 条目缺 domain: ${JSON.stringify(e)}`)); continue; }
    if (regDomains.has(e.domain)) violations.push(where(` registered 域重复: ${e.domain}`));
    regDomains.add(e.domain);
    if (typeof e.xdefPath !== 'string' || !e.xdefPath.trim()) violations.push(where(` ${e.domain} 缺 xdefPath 指针`));
    else if (ctx.xdefRoot != null && !ctx.xdefExists(e.xdefPath)) violations.push(where(` ${e.domain} xdefPath 指针文件缺失: ${ctx.xdefRoot}/${e.xdefPath}`));
    const ar = e.aiReadability;
    if (!ar || typeof ar !== 'object') violations.push(where(` ${e.domain} 缺 aiReadability（三要素判定面）`));
    else if (ar.proven !== true && ar.proven !== false) violations.push(where(` ${e.domain} aiReadability.proven 须为 bool`));
    if (!Array.isArray(e.toolConsumers) || e.toolConsumers.length === 0) violations.push(where(` ${e.domain} 缺 toolConsumers（三要素之一）`));
    if (!Array.isArray(e.erpInstances) || e.erpInstances.length === 0) violations.push(where(` ${e.domain} 缺 erpInstances（三要素之一）`));
  }
  for (const e of doc.unregistered) {
    if (!e || !e.domain) { violations.push(where(` unregistered 条目缺 domain: ${JSON.stringify(e)}`)); continue; }
    if (regDomains.has(e.domain)) violations.push(where(` ${e.domain} 同时出现在 registered 与 unregistered`));
    if (e.aiReadability && e.aiReadability.proven === true) violations.push(where(` ${e.domain} unregistered 却声称 proven=true（不虚构覆盖）`));
  }
}

// ---------------- 主流程 ----------------

async function runDefault() {
  const violations = [];
  const pending = [];
  const counts = {};

  // 前缀表
  let prefixes;
  try {
    prefixes = parsePrefixes(await readFile(path.join(rootDir, PREFIX_DOC), 'utf8'));
  } catch (e) { console.error(`[check-ai-annotations] 输入面不可用: ${e.message}`); process.exit(1); }

  // featureIds
  const featureIds = new Set();
  const featureFiles = await listFiles(FEATURES_DIR, '.features.yaml');
  if (featureFiles.length === 0) { console.error('[check-ai-annotations] 登记表为空面'); process.exit(1); }
  for (const f of featureFiles) {
    for (const id of parseFeatureIds(await readFile(path.join(rootDir, f), 'utf8'))) featureIds.add(id);
  }

  // entities
  const entities = new Set();
  const modDirs = (await readdir(rootDir, { withFileTypes: true })).filter((e) => e.isDirectory() && e.name.startsWith(ORM_GLOB_PREFIX) && existsSync(path.join(rootDir, e.name, 'model'))).map((e) => e.name).sort();
  if (modDirs.length === 0) { console.error('[check-ai-annotations] module-*/model 输入面缺失'); process.exit(1); }
  for (const dir of modDirs) {
    for (const f of await listFiles(`${dir}/model`, '.orm.xml')) {
      for (const n of parseEntityNames(await readFile(path.join(rootDir, f), 'utf8'))) entities.add(n);
    }
  }

  // stateIds
  const stateIds = new Set();
  const fsmFiles = [];
  for (const root of FSM_ROOTS) await walkFsm(root, fsmFiles);
  if (fsmFiles.length === 0) { console.error('[check-ai-annotations] state-machines 输入面缺失'); process.exit(1); }
  for (const f of fsmFiles) {
    for (const id of parseStateIds(await readFile(path.join(rootDir, f), 'utf8'))) stateIds.add(id);
  }

  // xdef 登记
  const xdefRootCandidates = ['../nop-entropy', '../nop-entropy-wt/nop-entropy-master'];
  let xdefRoot = null;
  for (const c of xdefRootCandidates) {
    if (existsSync(path.join(rootDir, c, 'nop-kernel/nop-xdefs/src/main/resources/_vfs/nop/schema'))) { xdefRoot = c; break; }
  }
  let regDoc;
  try {
    regDoc = parseYamlSubset(await readFile(path.join(rootDir, XDEF_REG), 'utf8'), XDEF_REG);
  } catch (e) {
    console.error(`[check-ai-annotations] 登记表不可解析: ${e.message}`); process.exit(1);
  }
  const regCtx = {
    xdefRoot,
    xdefExists: (rel) => existsSync(path.join(rootDir, xdefRoot, rel)),
  };
  validateRegistry(regDoc, XDEF_REG, regCtx, violations);
  if (xdefRoot == null) console.log('[check-ai-annotations] WARN: nop-entropy checkout 不可达，registered xdefPath 存在性跳过（跨仓指针 best-effort）');

  // 注记文件
  const annFiles = await listFiles(ANN_DIR, '.annotations.yaml');
  const ctx = { prefixes, featureIds, entities, stateIds, sourceExists: (rel) => existsSync(path.join(rootDir, rel)) };
  for (const f of annFiles) {
    const mod = path.basename(f, '.annotations.yaml');
    if (!prefixes.has(mod)) { violations.push(`${f} 模块名 ${mod} 不在前缀表`); continue; }
    let reg;
    try { reg = parseRegistry(await readFile(path.join(rootDir, f), 'utf8'), { kind: 'annotation-registry', file: f }); }
    catch (e) { violations.push(`${f} 不可解析: ${e.message}`); continue; }
    const env = validateEnvelope(reg, { kind: 'annotation-registry', file: f, strict: STRICT });
    violations.push(...env.violations);
    for (const w of env.warnings) console.log(w);
    const records = reg.doc.annotations;
    if (!Array.isArray(records) || records.length === 0) { violations.push(`${f} 缺 annotations 列表（登记面须显式，空文件用空列表）`); continue; }
    counts[mod] = records.length;
    const seen = validateAnnotations(records, mod, f, ctx, violations);
    for (const rec of records) if (seen.has(rec.id) && rec.review && rec.review.status === 'pending') pending.push(rec.id);
  }

  // 报告
  console.log('[check-ai-annotations] AI 注解结构审报告');
  console.log(`  前缀表: ${prefixes.size} token · 登记表: ${featureFiles.length} 表 ${featureIds.size} 特性 id · 实体: ${entities.size} 名 · fsm 状态 id: ${stateIds.size}（${fsmFiles.length} 模型）`);
  console.log(`  xdef 登记: registered ${regDoc.registered ? regDoc.registered.length : '?'} / unregistered ${regDoc.unregistered ? regDoc.unregistered.length : '?'}${xdefRoot ? `（root=${xdefRoot}）` : '（指针存在性跳过）'}`);
  console.log(`  注记: ${annFiles.length} 文件 ${Object.entries(counts).map(([m, n]) => `${m}=${n}`).join(' ') || '（无）'}`);
  if (pending.length) console.log(`  人审面（report-only，不阻塞）: pending=${pending.length} [${pending.join(', ')}]`);
  else console.log('  人审面: pending=0');
  if (violations.length) {
    console.error(`[check-ai-annotations] 结构性违规 ${violations.length} 项:`);
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.log(`[check-ai-annotations] OK（${Object.values(counts).reduce((a, b) => a + b, 0)} 注记全过结构审；pending 人审缺口如实上报，移交业务排期）`);
}

// ---------------- self-test（11 类故障注入，内嵌 fixture 不落盘） ----------------

function selfTest() {
  const assert = (cond, msg) => { if (!cond) { console.error(`[self-test] FAIL: ${msg}`); process.exitCode = 1; } };
  const mkCtx = (over = {}) => ({
    prefixes: new Set(['sal', 'fin', 'inv', 'common']),
    featureIds: new Set(['SAL-STATE-006', 'FIN-POSTING-002']),
    entities: new Set(['ErpSalOrder', 'app.erp.sal.dao.entity.ErpSalOrder']),
    stateIds: new Set(['APPROVED', 'SUBMITTED', 'DRAFT', 'POSTED']),
    sourceExists: (rel) => rel === 'state-machines/sal-approval.fsm.xml',
    xdefRoot: '/xdef-root',
    xdefExists: (rel) => rel === 'nop/schema/biz/state-machine.xdef',
    ...over,
  });
  const green = {
    id: 'ANN-SAL-001', kind: 'rationale',
    anchors: { featureId: 'SAL-STATE-006', stateId: 'APPROVED' },
    content: 'x',
    source: { file: 'state-machines/sal-approval.fsm.xml', anchor: 'a' },
    provenance: { aiModel: 'm', session: 's', date: '2026-12-20' },
    review: { status: 'pending' },
  };
  const run = (recs, ctxOver) => { const v = []; validateAnnotations(recs, 'sal', 'sal.annotations.yaml', mkCtx(ctxOver), v); return v; };
  const regRun = (doc, ctxOver) => { const v = []; validateRegistry(doc, 'xdef-annotations.yaml', mkCtx(ctxOver), v); return v; };

  // 绿色 fixture 零误报
  {
    const v = run([green]);
    assert(v.length === 0, '绿色 fixture 应零违规: ' + JSON.stringify(v));
  }
  // (1) 孤儿 featureId
  assert(run([{ ...green, anchors: { featureId: 'SAL-GHOST-999' } }]).some((v) => v.includes('孤儿 featureId') && v.includes('SAL-GHOST-999')), '(1) 孤儿 featureId');
  // (2) 孤儿 entity
  assert(run([{ ...green, anchors: { entity: 'ErpGhost' } }]).some((v) => v.includes('孤儿 entity') && v.includes('ErpGhost')), '(2) 孤儿 entity');
  // (3) 孤儿 stateId
  assert(run([{ ...green, anchors: { stateId: 'GHOST' } }]).some((v) => v.includes('孤儿 stateId') && v.includes('GHOST')), '(3) 孤儿 stateId');
  // (4) 注记 ID 格式坏
  assert(run([{ ...green, id: 'ANN-sal-01' }]).some((v) => v.includes('ANN-<MOD>-<NNN>') && v.includes('ANN-sal-01')), '(4) ID 格式坏');
  // (5) 缺 provenance
  assert(run([{ ...green, provenance: undefined }]).some((v) => v.includes('缺 provenance')), '(5) 缺 provenance');
  // (6) 零锚点
  assert(run([{ ...green, anchors: {} }]).some((v) => v.includes('零锚点')), '(6) 零锚点');
  // (7) source.file 不存在
  assert(run([{ ...green, source: { file: 'docs/design/gone.md' } }]).some((v) => v.includes('source.file 不存在')), '(7) source.file 不存在');
  // (8) review.status 非法枚举
  assert(run([{ ...green, review: { status: 'reviewing' } }]).some((v) => v.includes('review.status 非法枚举')), '(8) review.status 非法');
  // (9) 登记表 registered 指针文件缺失
  {
    const v = regRun({ _meta: {}, registered: [{ domain: 'biz/state-machine.xdef', xdefPath: 'nop/schema/biz/gone.xdef', aiReadability: { proven: true }, toolConsumers: ['t'], erpInstances: ['i'] }], unregistered: [] });
    assert(v.some((x) => x.includes('指针文件缺失')), '(9) registered 指针缺失: ' + JSON.stringify(v));
  }
  // (10) 注记文件坏 YAML（解析器抛错）
  {
    let threw = null;
    try { parseYamlSubset('annotations: x\n      bad-indent: y\n', 'bad.annotations.yaml'); } catch (e) { threw = e; }
    assert(threw instanceof YamlError, '(10) 缩进越级应抛 YamlError: ' + threw);
    threw = null;
    try { parseYamlSubset('', 'empty.annotations.yaml'); } catch (e) { threw = e; }
    assert(threw instanceof YamlError, '(10) 空文档应抛 YamlError');
    threw = null;
    try { parseRegistry('annotations: [unclosed\n', { kind: 'annotation-registry', file: 'bad.annotations.yaml' }); } catch (e) { threw = e; }
    assert(threw instanceof RegistryError, '(10) 注记登记表坏 YAML 应抛 RegistryError');
  }
  // (11) MOD 不在前缀表
  {
    const rec = { ...green, id: 'ANN-XXX-001' };
    const v = [];
    validateAnnotations([rec], 'xxx', 'xxx.annotations.yaml', mkCtx(), v);
    assert(v.some((x) => x.includes('不在前缀表') && x.includes('XXX')), '(11) 前缀表越界: ' + JSON.stringify(v));
  }
  // 附加：approved 缺 reviewer / 登记表 unregistered 虚构 proven=true / 重复 id
  assert(run([{ ...green, review: { status: 'approved' } }]).some((v) => v.includes('reviewer')), '附加: approved 缺 reviewer');
  assert(regRun({ _meta: {}, registered: [], unregistered: [{ domain: 'x', aiReadability: { proven: true } }] }).some((v) => v.includes('不虚构覆盖')), '附加: unregistered 虚构 proven');
  assert(run([green, green]).some((v) => v.includes('ID 重复')), '附加: 重复 id');

  if (process.exitCode) process.exit(process.exitCode);
  console.log('[check-ai-annotations] self-test OK (11 fault classes + 3 附加断言)');
}

// ---------------- main ----------------

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) return selfTest();
  if (args.length) { console.error(`未知参数: ${args.join(' ')}（允许 --self-test）`); process.exit(2); }
  return runDefault();
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main().catch((e) => { console.error(`[check-ai-annotations] operational failure: ${e.message}`); process.exit(2); });
