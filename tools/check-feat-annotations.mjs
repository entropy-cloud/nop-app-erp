#!/usr/bin/env node
// check-feat-annotations.mjs — WI-F2 xbiz featId 实现标注校验器。
//
// Plan: docs/plans/2026-12-20-2-wi-f2-implementation-markers.md Phase 1
// Spec: docs/architecture/feature-annotation.md
// Usage:
//   node tools/check-feat-annotations.mjs                    # 扫描全部模块（19 域）
//   node tools/check-feat-annotations.mjs --module=sal       # 单模块过滤
//   node tools/check-feat-annotations.mjs --self-test        # 7 类故障注入自检（内嵌 fixture，不落盘）
//
// 模块→目录映射（内置 SSOT）：module-<phys>/erp-<mod>-service/src/main/resources/_vfs/erp/<mod>/model/*/*.xbiz
//   19 域全量（common 为跨域子系统、无 service 特性承载模型面，显式豁免不登记；
//   见 docs/architecture/feature-coverage.md 边界声明）
// feat:featId 属性提取规则（成文于 docs/architecture/feature-annotation.md §2/§4）：
//   仅认可名字空间形式 feat:featId="csv"；裸属性 featId="..."（无 feat: 前缀）违规；
//   值为逗号分隔多值，逐个校验 <MOD>-<FEATURE>-<NNN> 格式、前缀=所在模块、登记表存在性；
//   同一元素标签内重复标注（含 csv 内重复 id）违规；`_` 前缀生成文件被标注违规。
// Exit codes: 0 = pass, 1 = violations / self-test failure, 2 = operational failure。
// 零新增依赖（node 内置；XML 用受限手写扫描，不引入 xml parser）。

import { readFile, readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');
const FEATURES_DIR = 'docs/requirements/features';

// 模块 → 物理目录映射（见脚本头注释）
export const MODULE_DIRS = {
  sal: 'module-sales/erp-sal-service/src/main/resources/_vfs/erp/sal/model',
  inv: 'module-inventory/erp-inv-service/src/main/resources/_vfs/erp/inv/model',
  fin: 'module-finance/erp-fin-service/src/main/resources/_vfs/erp/fin/model',
  crm: 'module-crm/erp-crm-service/src/main/resources/_vfs/erp/crm/model',
  md: 'module-master-data/erp-md-service/src/main/resources/_vfs/erp/md/model',
  pur: 'module-purchase/erp-pur-service/src/main/resources/_vfs/erp/pur/model',
  mfg: 'module-manufacturing/erp-mfg-service/src/main/resources/_vfs/erp/mfg/model',
  qa: 'module-quality/erp-qa-service/src/main/resources/_vfs/erp/qa/model',
  ast: 'module-assets/erp-ast-service/src/main/resources/_vfs/erp/ast/model',
  prj: 'module-projects/erp-prj-service/src/main/resources/_vfs/erp/prj/model',
  mnt: 'module-maintenance/erp-mnt-service/src/main/resources/_vfs/erp/mnt/model',
  hr: 'module-hr/erp-hr-service/src/main/resources/_vfs/erp/hr/model',
  aps: 'module-aps/erp-aps-service/src/main/resources/_vfs/erp/aps/model',
  ct: 'module-contract/erp-ct-service/src/main/resources/_vfs/erp/ct/model',
  drp: 'module-drp/erp-drp-service/src/main/resources/_vfs/erp/drp/model',
  log: 'module-logistics/erp-log-service/src/main/resources/_vfs/erp/log/model',
  b2b: 'module-b2b/erp-b2b-service/src/main/resources/_vfs/erp/b2b/model',
  cs: 'module-cs/erp-cs-service/src/main/resources/_vfs/erp/cs/model',
  notify: 'module-notify/erp-notify-service/src/main/resources/_vfs/erp/notify/model',
};
const ID_RE = /^([A-Z0-9]+)-([A-Z][A-Z0-9_]*(?:_[A-Z][A-Z0-9_]*)?)-(\d{3})$/;

// ---------------- 受限 XML 扫描（手写，不引依赖） ----------------

// 逐段切出元素开标签；返回 [{ name, attrs, start, line }]；CDATA/注释/PI/声明按原文跳过。
export function scanTags(text) {
  const tags = [];
  let i = 0;
  const n = text.length;
  const lineAt = (idx) => {
    let line = 1;
    for (let k = 0; k < idx; k++) if (text.charCodeAt(k) === 10) line++;
    return line;
  };
  while (i < n) {
    if (text.startsWith('<![CDATA[', i)) { i = text.indexOf(']]>', i); if (i < 0) throw new XmlError('未闭合 CDATA'); i += 3; continue; }
    if (text.startsWith('<!--', i)) { i = text.indexOf('-->', i); if (i < 0) throw new XmlError('未闭合注释'); i += 3; continue; }
    const ch = text[i];
    if (ch === '<') {
      if (text[i + 1] === '?' || text[i + 1] === '!') { i = text.indexOf('>', i); if (i < 0) throw new XmlError('未闭合声明/PI'); i++; continue; }
      const close = findTagEnd(text, i);
      if (close < 0) throw new XmlError(`未闭合开标签（offset ${i}）`);
      const raw = text.slice(i, close + 1);
      if (raw.startsWith('</')) { i = close + 1; continue; } // 闭标签不携带标注，跳过
      const nm = raw.match(/^<\s*([\w:.-]+)/);
      if (!nm) throw new XmlError(`非法标签（offset ${i}）`);
      const attrsRaw = raw.slice(nm[0].length, raw.length - (raw.endsWith('/>') ? 2 : 1));
      tags.push({ name: nm[1], attrs: attrsRaw, start: i, line: lineAt(i) });
      i = close + 1;
      continue;
    }
    i++;
  }
  return tags;
}

function findTagEnd(text, from) {
  let q = null;
  for (let i = from + 1; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === '>') return i;
  }
  return -1;
}

export class XmlError extends Error {}

// 良构性：开/闭标签配对栈检查（含自闭合与文本内转义豁免）。
export function checkWellFormed(text) {
  const stack = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    if (text.startsWith('<![CDATA[', i)) { i = text.indexOf(']]>', i); if (i < 0) return '未闭合 CDATA'; i += 3; continue; }
    if (text.startsWith('<!--', i)) { i = text.indexOf('-->', i); if (i < 0) return '未闭合注释'; i += 3; continue; }
    if (text[i] === '<') {
      if (text[i + 1] === '?') { i = text.indexOf('>', i); if (i < 0) return '未闭合 PI'; i++; continue; }
      if (text.startsWith('<!', i)) { i = text.indexOf('>', i); if (i < 0) return '未闭合声明'; i++; continue; }
      const close = findTagEnd(text, i);
      if (close < 0) return `未闭合开标签（offset ${i}）`;
      const raw = text.slice(i, close + 1);
      if (raw.startsWith('</')) {
        const nm = raw.slice(2, -1).trim();
        const top = stack.pop();
        if (!top || top.name !== nm) return `闭标签 </${nm}> 与开标签 ${top ? `<${top.name}>` : '（无）'} 不配对`;
      } else {
        const nm = raw.match(/^<\s*([\w:.-]+)/);
        if (!nm) return `非法标签（offset ${i}）`;
        if (!raw.endsWith('/>')) stack.push({ name: nm[1] });
      }
      i = close + 1;
      continue;
    }
    i++;
  }
  if (stack.length) return `未闭合标签 <${stack[stack.length - 1].name}>`;
  return null;
}

// ---------------- feat:featId 提取与校验 ----------------

const FEAT_RE = /\sfeat:featId\s*=\s*"([^"]*)"/g;
const BARE_RE = /\sfeatId\s*=/;          // 无 feat: 前缀的裸属性（feat:featId 因前置冒号不匹配 \s）

export function extractAnnotations(text, relFile) {
  const errors = [];
  const anns = [];
  let tags;
  try { tags = scanTags(text); }
  catch (e) { return { errors: [`${relFile} XML 不可解析: ${e.message}`], anns }; }

  const wf = checkWellFormed(text);
  if (wf) errors.push(`${relFile} XML 不可解析: ${wf}`);

  const nsCount = (text.match(/xmlns:feat\s*=\s*"/g) || []).length;
  for (const tag of tags) {
    const key = `${relFile}:${tag.line} <${tag.name}>`;
    let m;
    const idsSeen = new Map();
    FEAT_RE.lastIndex = 0;
    while ((m = FEAT_RE.exec(tag.attrs)) !== null) {
      const seen = idsSeen.get(m[1]);
      if (seen) errors.push(`${key} 重复标注 "${m[1]}"（先见于行 ${seen}）`);
      else idsSeen.set(m[1], tag.line);
      for (const id of m[1].split(',').map((s) => s.trim()).filter(Boolean)) {
        if (idsSeen.has(id) && m[1] !== id) { /* 不同属性重复 id 已由上方同值去重覆盖 */ }
        anns.push({ id, line: tag.line, tagName: tag.name, attrs: tag.attrs, key });
      }
    }
    if (BARE_RE.test(tag.attrs)) errors.push(`${key} 裸属性 featId=（必须用名字空间形式 feat:featId）`);
  }
  if (anns.length && !nsCount) errors.push(`${relFile} 缺少 xmlns:feat="feat" 名字空间声明`);
  return { errors, anns };
}

export function checkIds(anns, mod, registryIds, relFile) {
  const errors = [];
  for (const a of anns) {
    const m = a.id.match(ID_RE);
    if (!m) { errors.push(`${a.key} id "${a.id}" 不符合 <MOD>-<FEATURE>-<NNN> 格式`); continue; }
    if (m[1] !== mod.toUpperCase()) errors.push(`${a.key} id 前缀 "${m[1]}" 与所在模块 "${mod}" 不一致`);
    if (!registryIds.has(a.id)) errors.push(`${a.key} id "${a.id}" 不存在于登记表 ${FEATURES_DIR}/${mod}.features.yaml（孤儿标注）`);
  }
  return errors;
}

// 从登记表 yaml 提取 id 集合（受限平面 schema，行级解析）
export function parseRegistryIds(text) {
  const ids = new Set();
  for (const line of text.split('\n')) {
    const m = line.match(/^ {2}- id:\s*(\S+)\s*$/);
    if (m) ids.add(m[1]);
  }
  return ids;
}

// ---------------- 扫描入口 ----------------

async function listXbiz(mod) {
  const rel = MODULE_DIRS[mod];
  const out = [];
  let entities;
  try { entities = await readdir(path.join(rootDir, rel)); }
  catch { return { errors: [`${rel} 目录不可读`], files: [] };
  }
  for (const ent of entities.sort()) {
    let files;
    try { files = await readdir(path.join(rootDir, rel, ent)); }
    catch { continue; }
    for (const f of files.filter((x) => x.endsWith('.xbiz')).sort()) {
      out.push({ rel: `${rel}/${ent}/${f}`, generated: f.startsWith('_') });
    }
  }
  return { errors: [], files: out };
}

export function checkFile(text, info, mod, registryIds) {
  const { errors, anns } = extractAnnotations(text, info.rel);
  if (info.generated && anns.length) {
    errors.push(`${info.rel} 生成文件（_ 前缀）被标注 feat:featId——只能在手维护 ErpXxx.xbiz 标注`);
  }
  errors.push(...checkIds(anns, mod, registryIds, info.rel));
  return { errors, count: anns.length };
}

async function scan(mods) {
  let failed = false;
  let total = 0;
  for (const mod of mods) {
    let registryIds;
    try { registryIds = parseRegistryIds(await readFile(path.join(rootDir, FEATURES_DIR, `${mod}.features.yaml`), 'utf8')); }
    catch { console.error(`登记表不可读: ${FEATURES_DIR}/${mod}.features.yaml`); failed = true; continue; }
    const { errors: dirErrors, files } = await listXbiz(mod);
    for (const e of dirErrors) { console.error(e); failed = true; }
    for (const info of files) {
      let text;
      try { text = await readFile(path.join(rootDir, info.rel), 'utf8'); }
      catch { console.error(`${info.rel} 文件不可读`); failed = true; continue; }
      const { errors, count } = checkFile(text, info, mod, registryIds);
      for (const e of errors) { console.error(e); failed = true; }
      total += count;
    }
  }
  if (failed) { console.error('[check-feat-annotations] FAIL'); process.exit(1); }
  console.log(`[check-feat-annotations] OK (${mods.join('/')}，${total} 个 featId 标注)`);
}

// ---------------- --self-test 故障注入（内嵌 fixture，不落盘） ----------------

export async function selfTest() {
  const assert = (cond, msg) => { if (!cond) { console.error(`[self-test] FAIL ${msg}`); process.exitCode = 1; } };
  const IDS = parseRegistryIds(`module: sal
features:
  - id: SAL-ORDER-002
  - id: SAL-STATE-006
`);
  const GREEN = `<?xml version="1.0" encoding="UTF-8" ?>
<biz x:schema="/nop/schema/biz/xbiz.xdef" xmlns:x="/nop/schema/xdsl.xdef"
    xmlns:feat="feat" feat:featId="SAL-ORDER-002" x:extends="_ErpSalOrder.xbiz">
    <actions>
        <mutation name="approve" feat:featId="SAL-ORDER-002,SAL-STATE-006">
            <source><![CDATA[ return 1; ]]></source>
        </mutation>
    </actions>
</biz>
`;
  const run = (text, file) => {
    const info = { rel: file, generated: path.basename(file).startsWith('_') };
    return checkFile(text, info, 'sal', IDS);
  };

  { const r = run(GREEN, 'x/ErpSalOrder.xbiz'); assert(r.errors.length === 0, '绿色 fixture 应零误报: ' + JSON.stringify(r.errors)); assert(r.count === 3, `绿色 fixture 应 3 个标注（根1+csv2），得到 ${r.count}`); }

  // (1) 裸 featId=（无名空间）
  { const r = run(GREEN.replace('feat:featId="SAL-ORDER-002"', 'featId="SAL-ORDER-002"'), 'x/ErpSalOrder.xbiz');
    assert(r.errors.some((e) => e.includes('裸属性')), '(1) 裸属性应被抓: ' + JSON.stringify(r.errors)); }

  // (2) 坏 ID 格式
  { const r = run(GREEN.replace('SAL-STATE-006', 'SAL-STATE-06'), 'x/ErpSalOrder.xbiz');
    assert(r.errors.some((e) => e.includes('不符合')), '(2) 坏 ID 格式应被抓: ' + JSON.stringify(r.errors)); }

  // (3) id 前缀 ≠ 所在模块
  { const r = run(GREEN.replace('SAL-STATE-006', 'INV-STATE-006'), 'x/ErpSalOrder.xbiz');
    assert(r.errors.some((e) => e.includes('与所在模块')), '(3) 前缀≠模块应被抓: ' + JSON.stringify(r.errors)); }

  // (4) 孤儿 id（登记表不存在）
  { const r = run(GREEN.replace('SAL-STATE-006', 'SAL-STATE-999'), 'x/ErpSalOrder.xbiz');
    assert(r.errors.some((e) => e.includes('孤儿标注') || e.includes('不存在于登记表')), '(4) 孤儿 id 应被抓: ' + JSON.stringify(r.errors)); }

  // (5) 标注落在 _Xxx.xbiz 生成文件
  { const r = run(GREEN, 'x/_ErpSalOrder.xbiz');
    assert(r.errors.some((e) => e.includes('生成文件')), '(5) _ 文件标注应被抓: ' + JSON.stringify(r.errors)); }

  // (6) 同节点重复标注
  { const r = run(GREEN.replace('feat:featId="SAL-ORDER-002,SAL-STATE-006"', 'feat:featId="SAL-ORDER-002" feat:featId="SAL-ORDER-002"'), 'x/ErpSalOrder.xbiz');
    assert(r.errors.some((e) => e.includes('重复标注')), '(6) 同节点重复应被抓: ' + JSON.stringify(r.errors)); }

  // (7) malformed XML
  { const r = run(GREEN.replace('</biz>', ''), 'x/ErpSalOrder.xbiz');
    assert(r.errors.some((e) => e.includes('不可解析')), '(7) malformed XML 应被抓: ' + JSON.stringify(r.errors)); }

  if (process.exitCode) process.exit(process.exitCode);
  console.log('[check-feat-annotations] self-test OK (7 fault classes)');
}

// ---------------- main ----------------

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) return selfTest();
  let mods = Object.keys(MODULE_DIRS);
  const modArg = args.find((a) => a.startsWith('--module='));
  if (modArg) {
    const m = modArg.slice('--module='.length);
    if (!MODULE_DIRS[m]) { console.error(`未知模块 "${m}"（允许: ${mods.join('/')}）`); process.exit(2); }
    mods = [m];
  }
  return scan(mods);
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main().catch((e) => { console.error(`[check-feat-annotations] operational failure: ${e.message}`); process.exit(2); });
