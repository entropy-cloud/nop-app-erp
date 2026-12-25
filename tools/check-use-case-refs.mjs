#!/usr/bin/env node
// check-use-case-refs.mjs — WI9 UC/US 关系登记表（crosswalk）与活引用完整性门禁。
//
// Spec: docs/context/id-namespaces.md（UC/US 族）· docs/architecture/registry-schema.md §6（use-case-crosswalk/v1）
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-22-0700-1-wi9-use-case-crosswalk.md
// Usage:
//   node tools/check-use-case-refs.mjs              # 校验（exit 0/1/2）
//   node tools/check-use-case-refs.mjs --json       # 机器可读摘要
//   node tools/check-use-case-refs.mjs --self-test  # 16 类故障注入 + 绿色 fixture 零误报
//   node tools/check-use-case-refs.mjs --root <dir> # 指定仓库根（自测 fixture 用）
//
// 分工（与 tools/use-case-map.cjs）：use-case-map 是人读报告工具（保留）；本工具是机器门禁
// （定义面解析 + 活引用扫描 + crosswalk 全覆盖/反向一致 + US 桥合法性），不改旧工具。
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs。
// Exit codes: 0 = 结构全绿（report-only 计数如实打印）, 1 = 结构违规 / 自检失败, 2 = 用法错 / IO 失败。

import { readdirSync, readFileSync, existsSync, mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { load as yamlLoad } from './vendor/js-yaml.mjs';
import { parseRegistry, validateRegistry, validateTombstones, validateAliases } from './lib/registry.mjs';

const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.join(TOOL_DIR, '..');

// ---------------- 常量（口径与 docs/context/id-namespaces.md §2/§3 一致） ----------------

const CROSSWALK_FILE = 'docs/testing/use-case-crosswalk.yaml';
const US_DOC = 'docs/requirements/2026-09-22-erp-user-stories.md';
const PREFIX_DOC = 'docs/context/feature-module-prefixes.md';
const UC_GRAMMAR = /^UC-[A-Z][A-Z0-9]*-\d{2,3}$/;
const US_GRAMMAR = /^US-[A-Z][A-Z0-9]*-\d{2}$/;
const UC_DEF_RE = /^## (UC-[A-Z][A-Z0-9]*-\d{2,3})(?::|\s|：)+(.*)$/;
const UC_TOKEN_RE = /UC-[A-Z][A-Z0-9]*-\d{2,3}/g;
const US_TOKEN_RE = /US-[A-Z][A-Z0-9]*-\d{2}/g;
const FEAT_TOKEN_RE = /[A-Z][A-Z0-9]*(?:[-_][A-Z0-9]+)*-\d{3}/g;
const TC_TOKEN_RE = /TC-[A-Z][A-Z0-9]*-\d{4}/g;
// legacy UC scope token（id-namespaces §3 scope-token 行）：MAIN→mnt、MD→md（大小写别名）、SYS→notify
const UC_LEGACY_SCOPE = new Set(['MAIN', 'MD', 'SYS']);
// legacy US scope token（id-namespaces §3）：MD PO SO IV FN MF OP HR CT B2 LG PL
const US_LEGACY_SCOPE = new Set(['MD', 'PO', 'SO', 'IV', 'FN', 'MF', 'OP', 'HR', 'CT', 'B2', 'LG', 'PL']);
// UC scope token → 工程简称归一（id-namespaces §3 + 前缀表）
const UC_SCOPE_ALIASES = { MAIN: 'mnt', SYS: 'notify' };
// US legacy scope → crosswalk domain 承载（OP 逐条、PL=common 见 §3 resolved 行）
const US_SCOPE_ALIASES = { MD: 'md', PO: 'pur', SO: 'sal', IV: 'inv', FN: 'fin', MF: 'mfg', HR: 'hr', CT: 'ct', B2: 'b2b', LG: 'log' };

// ---------------- 小工具 ----------------

function walkFiles(dir, pred, out = []) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = dir + '/' + e.name;
    if (e.isDirectory()) walkFiles(p, pred, out);
    else if (pred(p)) out.push(p);
  }
  return out;
}

function uniqSorted(list) {
  return [...new Set(list)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function rel(root, p) {
  return path.relative(root, p).replaceAll('\\', '/');
}

function mdFiles(root, base) {
  const dir = path.join(root, base);
  if (!existsSync(dir)) return [];
  return walkFiles(dir, (p) => p.endsWith('.md'));
}

// ---------------- 定义面解析 ----------------

export function parsePrefixTokens(root) {
  const text = readFileSync(path.join(root, PREFIX_DOC), 'utf8');
  const tokens = new Set();
  let inTable = false;
  for (const line of text.split('\n')) {
    if (/^\| 前缀 \|/.test(line)) { inTable = true; continue; }
    if (inTable) {
      const m = /^\| ([a-z0-9]+) \|/.exec(line);
      if (m) tokens.add(m[1]);
      else if (line.startsWith('合计')) break;
    }
  }
  return tokens;
}

export function parseUcDefinitions(root) {
  const defs = new Map(); // id -> { doc, title }
  const errors = [];
  const files = mdFiles(root, 'docs/design').filter((p) => p.endsWith('/use-cases.md'));
  for (const f of files) {
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      const m = UC_DEF_RE.exec(line);
      if (!m) return;
      if (defs.has(m[1])) errors.push(`${rel(root, f)}:${i + 1}: UC 定义重复: ${m[1]}（先见 ${defs.get(m[1]).doc}）`);
      else defs.set(m[1], { doc: rel(root, f), title: m[2].trim() });
    });
  }
  return { defs, files: files.map((f) => rel(root, f)), errors };
}

export function parseUsDefinitions(root) {
  const defs = new Map();
  const errors = [];
  const f = path.join(root, US_DOC);
  if (!existsSync(f)) { errors.push(`${US_DOC}: 缺失`); return { defs, errors }; }
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    const m = /^\|\s*(US-[A-Z][A-Z0-9]*-\d{2})\s*\|/.exec(line);
    if (!m) return;
    if (defs.has(m[1])) errors.push(`${US_DOC}:${i + 1}: US 定义重复: ${m[1]}`);
    else defs.set(m[1], { doc: US_DOC });
  });
  return { defs, errors };
}

// ---------------- 活引用扫描 ----------------

// Decision 2 活引用范围：action-auth.xml 的 app:useCases + docs/design/** 正文 + docs/testing/** 正文。
// docs/audits|plans|analysis|retrospectives 等历史面豁免（只计数，见 scanHistoricalRefs）。
export function scanLiveRefs(root) {
  const menuRefs = new Map(); // ucId -> [{menu,file}]（保留重复，计数用）
  const menuList = []; // { menu, token, file }
  const authFiles = [];
  for (const d of readdirSync(root)) {
    if (!d.startsWith('module-')) continue;
    authFiles.push(...walkFiles(path.join(root, d), (p) => p.endsWith('.action-auth.xml') && !p.includes('/target/')));
  }
  for (const f of authFiles) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/<resource\b[^>]*>/gs)) {
      const attrs = m[0];
      const ucAttr = attrs.match(/app:useCases="([^"]+)"/);
      if (!ucAttr) continue;
      const menuId = (attrs.match(/ id="([^"]+)"/) || [])[1] || '?';
      for (const tok of ucAttr[1].split(',').map((s) => s.trim()).filter(Boolean)) {
        menuList.push({ menu: menuId, token: tok, file: rel(root, f) });
        if (!menuRefs.has(tok)) menuRefs.set(tok, new Map());
        const byMenu = menuRefs.get(tok);
        byMenu.set(menuId, (byMenu.get(menuId) || 0) + 1);
      }
    }
  }
  const bodyRefs = []; // { token, file, line }
  for (const base of ['docs/design', 'docs/testing']) {
    for (const f of mdFiles(root, base)) {
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        for (const m of line.matchAll(UC_TOKEN_RE)) bodyRefs.push({ token: m[0], file: rel(root, f), line: i + 1 });
        for (const m of line.matchAll(US_TOKEN_RE)) bodyRefs.push({ token: m[0], file: rel(root, f), line: i + 1 });
      });
    }
  }
  return { menuRefs, menuList, bodyRefs, authFiles: authFiles.map((f) => rel(root, f)) };
}

// 历史面（audits/plans/analysis/retrospectives）只 report-only 计数。
export function scanHistoricalRefs(root) {
  const out = [];
  for (const base of ['docs/audits', 'docs/plans', 'docs/analysis', 'docs/retrospectives']) {
    for (const f of mdFiles(root, base)) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(UC_TOKEN_RE)) out.push({ token: m[0], file: rel(root, f) });
    }
  }
  return out;
}

// ---------------- 登记面装载 ----------------

function loadFeatureRegistry(root) {
  const dir = path.join(root, 'docs/requirements/features');
  const features = new Map(); // id -> { mod, status, ownerDoc }
  const errors = [];
  if (!existsSync(dir)) { errors.push('docs/requirements/features: 缺失'); return { features, errors }; }
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.features.yaml'))) {
    const file = `docs/requirements/features/${name}`;
    let doc;
    try { doc = yamlLoad(readFileSync(path.join(dir, name), 'utf8')); }
    catch (e) { errors.push(`${file}: YAML 不可解析: ${String(e.message).split('\n')[0]}`); continue; }
    for (const entry of doc.features || []) {
      if (!entry || typeof entry.id !== 'string') { errors.push(`${file}: 特性条目缺 id`); continue; }
      if (features.has(entry.id)) errors.push(`${file}: 特性重复: ${entry.id}`);
      else features.set(entry.id, { mod: doc.module, status: entry.status, ownerDoc: entry.ownerDoc });
    }
  }
  return { features, errors };
}

function loadTestRegistry(root) {
  const file = 'docs/testing/test-cases.yaml';
  const tcs = new Map(); // id -> { features, status }
  const errors = [];
  const p = path.join(root, file);
  if (!existsSync(p)) { errors.push(`${file}: 缺失`); return { tcs, errors }; }
  let doc;
  try { doc = yamlLoad(readFileSync(p, 'utf8')); }
  catch (e) { errors.push(`${file}: YAML 不可解析: ${String(e.message).split('\n')[0]}`); return { tcs, errors }; }
  for (const entry of doc.testCases || []) {
    if (!entry || typeof entry.id !== 'string') { errors.push(`${file}: TC 条目缺 id`); continue; }
    if (tcs.has(entry.id)) errors.push(`${file}: TC 重复: ${entry.id}`);
    else tcs.set(entry.id, { features: entry.features || [], status: entry.status });
  }
  return { tcs, errors };
}

function loadCrosswalk(root) {
  const p = path.join(root, CROSSWALK_FILE);
  if (!existsSync(p)) return { errors: [`${CROSSWALK_FILE}: 缺失`], doc: null };
  const text = readFileSync(p, 'utf8');
  let reg;
  try { reg = parseRegistry(text, { kind: 'use-case-crosswalk', file: CROSSWALK_FILE }); }
  catch (e) { return { errors: [String(e.message)], doc: null }; }
  return { errors: [], reg, text };
}

// ---------------- 主校验 ----------------

export function runCheck(root) {
  const violations = [];
  const reportOnly = [];
  const err = (m) => violations.push(m);
  const info = (m) => reportOnly.push(m);

  const prefixTokens = parsePrefixTokens(root);
  const ucAllowedScope = new Set([...[...prefixTokens].map((t) => t.toUpperCase()), ...UC_LEGACY_SCOPE]);
  const uc = parseUcDefinitions(root);
  const us = parseUsDefinitions(root);
  const live = scanLiveRefs(root);
  const historical = scanHistoricalRefs(root);
  const feats = loadFeatureRegistry(root);
  const tcs = loadTestRegistry(root);
  const cw = loadCrosswalk(root);
  for (const e of [...uc.errors, ...us.errors, ...feats.errors, ...tcs.errors, ...cw.errors]) err(e);
  // 信封校验（结构归 tools/lib/registry.mjs，语义归本工具）
  if (cw.reg) {
    const env = validateRegistry(cw.reg, { kind: 'use-case-crosswalk', file: CROSSWALK_FILE, strict: true });
    for (const v of env.violations) err(v);
    // 两个 payload 列表都按 id code-unit 升序（registry-schema §6 排序键 id；lib 只强校验 entryList）
    const sortedAsc = (list) => (list || []).every((e, i) => i === 0 || String((list[i - 1] || {}).id) <= String(e.id));
    if (!sortedAsc(cw.reg.doc.useCases)) err(`${CROSSWALK_FILE}: useCases 未按 id code-unit 升序排序`);
    if (!sortedAsc(cw.reg.doc.userStories)) err(`${CROSSWALK_FILE}: userStories 未按 id code-unit 升序排序`);
  }

  // 1) 定义面语法与 scope
  for (const id of uc.defs.keys()) {
    if (!UC_GRAMMAR.test(id)) err(`UC 定义语法违规: ${id}`);
    else {
      const scope = id.split('-')[1];
      if (!ucAllowedScope.has(scope)) err(`UC scope token 未登记: ${id}（scope ${scope} 不在前缀表或 §3 legacy 表）`);
    }
  }
  for (const id of us.defs.keys()) {
    if (!US_GRAMMAR.test(id)) err(`US 定义语法违规: ${id}`);
    else {
      const scope = id.split('-')[1];
      if (!US_LEGACY_SCOPE.has(scope)) err(`US scope token 未登记: ${id}（scope ${scope} 不在 §3 legacy 表）`);
    }
  }

  // 2) 活引用完整性：未定义 / 错命名空间
  const definedAll = new Set([...uc.defs.keys(), ...us.defs.keys()]);
  for (const { token, menu, file } of live.menuList) {
    if (!definedAll.has(token)) err(`活引用未定义: ${token}（菜单 ${menu}，${file}）`);
    else if (!UC_GRAMMAR.test(token)) err(`菜单命名空间错误（app:useCases 只承载 UC）: ${token}（菜单 ${menu}，${file}）`);
  }
  for (const { token, file, line } of live.bodyRefs) {
    if (!definedAll.has(token)) err(`活引用未定义: ${token}（${file}:${line}）`);
  }

  // 3) 孤儿用例：无菜单引用的 UC 必须在 crosswalk 登记 orphan-accepted + reason + closingCondition
  const cwDoc = cw.reg?.doc;
  const cwUcs = new Map();
  const cwUss = new Map();
  if (cwDoc) {
    for (const entry of cwDoc.useCases || []) {
      if (cwUcs.has(entry.id)) err(`${CROSSWALK_FILE}: useCases 重复 id: ${entry.id}`);
      else cwUcs.set(entry.id, entry);
    }
    for (const entry of cwDoc.userStories || []) {
      if (cwUss.has(entry.id)) err(`${CROSSWALK_FILE}: userStories 重复 id: ${entry.id}`);
      else cwUss.set(entry.id, entry);
    }
    for (const [id, entry] of cwUcs) {
      if (!uc.defs.has(id)) err(`${CROSSWALK_FILE}: useCases 含未定义 UC: ${id}`);
      if (entry.status === 'orphan-accepted') {
        if (live.menuRefs.has(id) && (live.menuRefs.get(id).size || 0) > 0 && (entry.menus || []).length > 0) {
          err(`${CROSSWALK_FILE}: ${id} 同时有菜单引用与 orphan-accepted 状态（矛盾）`);
        }
        if (typeof entry.reason !== 'string' || !entry.reason) err(`${CROSSWALK_FILE}: ${id} orphan-accepted 缺 reason`);
        if (typeof entry.closingCondition !== 'string' || !entry.closingCondition) err(`${CROSSWALK_FILE}: ${id} orphan-accepted 缺 closingCondition`);
      } else if (entry.status !== 'active') {
        err(`${CROSSWALK_FILE}: ${id} status 非法: ${JSON.stringify(entry.status)}（允许 active|orphan-accepted）`);
      }
    }
  for (const id of uc.defs.keys()) {
    if (!cwUcs.has(id)) err(`${CROSSWALK_FILE}: useCases 缺已定义 UC: ${id}`);
    else {
      const hasLiveMenu = live.menuRefs.has(id) && live.menuRefs.get(id).size > 0;
      const entry = cwUcs.get(id);
      if (!hasLiveMenu && entry.status !== 'orphan-accepted') {
        err(`孤儿用例未登记 orphan-accepted: ${id}（无菜单活引用，status=${JSON.stringify(entry.status)}）`);
      }
    }
  }
    for (const id of us.defs.keys()) {
      if (!cwUss.has(id)) err(`${CROSSWALK_FILE}: userStories 缺已定义 US: ${id}`);
    }
    for (const id of cwUss.keys()) {
      if (!us.defs.has(id)) err(`${CROSSWALK_FILE}: userStories 含未定义 US: ${id}`);
    }
  }

  // 4) 菜单一致性：crosswalk.menus 必须与活引用 app:useCases 精确一致（双向）
  for (const [id, entry] of cwUcs) {
    const liveMenus = live.menuRefs.has(id) ? [...live.menuRefs.get(id).keys()] : [];
    const declared = entry.menus || [];
    for (const m of uniqSorted(declared)) {
      if (!liveMenus.includes(m)) err(`${CROSSWALK_FILE}: ${id} 登记菜单 ${m} 在活引用面不存在（漂移）`);
    }
    for (const m of uniqSorted(liveMenus)) {
      if (!declared.includes(m)) err(`${CROSSWALK_FILE}: ${id} 缺登记活菜单引用: ${m}`);
    }
  }

  // 5) features/tcs 已登记
  for (const [id, entry] of cwUcs) {
    for (const f of entry.features || []) {
      if (!feats.features.has(f)) err(`${CROSSWALK_FILE}: ${id} features 含未登记特性: ${f}`);
    }
    for (const t of entry.tcs || []) {
      const tc = tcs.tcs.get(t);
      if (!tc) err(`${CROSSWALK_FILE}: ${id} tcs 含未登记 TC: ${t}`);
      else if (tc.status !== 'active') err(`${CROSSWALK_FILE}: ${id} tcs 引用非 active TC: ${t}（${tc.status}）`);
    }
  }

  // 6) features 反向不变量（Decision 3）：owner-doc 指向 use-cases.md 的已登记特性（非 deprecated），
  //    必须出现在该文档至少一条 UC 的 crosswalk features 里。
  for (const [fid, f] of feats.features) {
    if (!f.ownerDoc || !f.ownerDoc.endsWith('/use-cases.md')) continue;
    if (f.status === 'deprecated') continue; // deprecated 行为裁决豁免（登记表 adjudication 字段拥有理由）
    const doc = f.ownerDoc;
    const covered = [...cwUcs.values()].some((e) => (e.features || []).includes(fid) && uc.defs.get(e.id)?.doc === doc);
    if (!covered) err(`features 反向不变量违规: ${fid}（owner-doc ${doc}）未出现在该文档任一 UC 的 crosswalk features`);
  }

  // 7) US 桥合法性（Decision 5）：ucs/tcs 必须可解析
  for (const [id, entry] of cwUss) {
    const ucsField = entry.ucs;
    if (ucsField !== undefined && ucsField !== 'none' && !Array.isArray(ucsField)) {
      err(`${CROSSWALK_FILE}: ${id} ucs 非法（允许列表 / 'none' / 省略）: ${JSON.stringify(ucsField)}`);
    }
    const tcsField = entry.tcs;
    if (tcsField !== undefined && tcsField !== 'none' && !Array.isArray(tcsField)) {
      err(`${CROSSWALK_FILE}: ${id} tcs 非法（允许列表 / 'none' / 省略）: ${JSON.stringify(tcsField)}`);
    }
    for (const u of Array.isArray(ucsField) ? ucsField : []) {
      if (!uc.defs.has(u)) err(`${CROSSWALK_FILE}: ${id} ucs 含未定义 UC: ${u}`);
    }
    for (const t of Array.isArray(tcsField) ? tcsField : []) {
      const tc = tcs.tcs.get(t);
      if (!tc) err(`${CROSSWALK_FILE}: ${id} tcs 含未登记 TC: ${t}`);
      else if (tc.status !== 'active') err(`${CROSSWALK_FILE}: ${id} tcs 引用非 active TC: ${t}（${tc.status}）`);
    }
    if (entry.features === undefined || !Array.isArray(entry.features)) {
      err(`${CROSSWALK_FILE}: ${id} 缺 features 列表`);
    }
    if (typeof entry.note !== 'string' || !entry.note) err(`${CROSSWALK_FILE}: ${id} 缺 note`);
  }

  // report-only：历史面豁免计数 + US none 计数 + 孤儿计数
  const histTokens = new Set(historical.map((h) => h.token));
  const histUnresolved = [...histTokens].filter((t) => !definedAll.has(t));
  info(`历史面（audits/plans/analysis/retrospectives）豁免引用 ${historical.length} 处 / 唯一 token ${histTokens.size} 个，其中未定义 ${histUnresolved.length} 个（不阻塞）`);
  for (const t of histUnresolved) info(`历史面未定义 token: ${t}`);
  const usNone = [...cwUss.values()].filter((e) => e.ucs === 'none').length;
  info(`US 桥 none 计数: ${usNone}/${cwUss.size}`);
  const orphans = [...cwUcs.values()].filter((e) => e.status === 'orphan-accepted').map((e) => e.id);
  info(`orphan-accepted: ${orphans.length} 个（${orphans.join(', ') || '无'}）`);

  const counts = {
    ucDefs: uc.defs.size,
    usDefs: us.defs.size,
    ucCrosswalk: cwUcs.size,
    usCrosswalk: cwUss.size,
    menuRefTokens: live.menuRefs.size,
    orphanAccepted: orphans.length,
    usNoneBridges: usNone,
    historicalRefs: historical.length,
  };
  return { violations, reportOnly, counts };
}

// ---------------- CLI ----------------

function printReport(root, result) {
  console.log('[check-use-case-refs] UC/US crosswalk 与活引用完整性检查');
  console.log(`  定义面: UC=${result.counts.ucDefs} · US=${result.counts.usDefs} · crosswalk: UC=${result.counts.ucCrosswalk} · US=${result.counts.usCrosswalk}`);
  console.log(`  活引用: 菜单 token ${result.counts.menuRefTokens} 个 · orphan-accepted ${result.counts.orphanAccepted} · US none 桥 ${result.counts.usNoneBridges}`);
  for (const line of result.reportOnly) console.log(`  report-only: ${line}`);
  if (result.violations.length) {
    console.error(`[check-use-case-refs] 结构违规 ${result.violations.length} 项:`);
    for (const v of result.violations) console.error(`  - ${v}`);
    console.error('[check-use-case-refs] FAIL');
  } else {
    console.log('[check-use-case-refs] OK');
  }
}

// ---------------- 自测（故障注入 + 绿色 fixture） ----------------

function writeFixture(root) {
  mkdirSync(path.join(root, 'docs/design/master-data'), { recursive: true });
  mkdirSync(path.join(root, 'docs/context'), { recursive: true });
  mkdirSync(path.join(root, 'docs/testing/cases'), { recursive: true });
  mkdirSync(path.join(root, 'docs/requirements/features'), { recursive: true });
  mkdirSync(path.join(root, 'module-master-data/erp-md-web/src/main/resources/_vfs/erp/md/auth'), { recursive: true });
  writeFileSync(path.join(root, PREFIX_DOC), [
    '# 特性模块前缀表',
    '## 前缀表', '',
    '| 前缀 | 逻辑域 | 物理目录 |',
    '|---|---|---|',
    '| md | 主数据 | `module-master-data/` |',
    '', '合计 1 个前缀。', '',
  ].join('\n'));
  writeFileSync(path.join(root, 'docs/design/master-data/use-cases.md'), [
    '# master-data 用例', '',
    '## UC-MD-01 扫码开单', '', '正文引用 MD-X-001 特性。', '',
    '## UC-MD-02 看板', '', '无菜单引用的用例。', '',
  ].join('\n'));
  writeFileSync(path.join(root, US_DOC), [
    '# 用户故事', '',
    '| ID | 用户故事 |', '|----|---------|',
    '| US-MD-01 | 统一物料主数据 |', '',
  ].join('\n'));
  writeFileSync(path.join(root, 'docs/requirements/features/md.features.yaml'), [
    'schema: feature-registry/v1',
    'module: md',
    'features:',
    '  - id: MD-X-001',
    '    title: 测试特性',
    '    status: accepted',
    '    owner-doc: docs/design/master-data/use-cases.md',
    '    acceptance: 验收',
    'tombstones: []',
    'aliases: []', '',
  ].join('\n'));
  writeFileSync(path.join(root, 'docs/testing/test-cases.yaml'), [
    'schema: test-case-registry/v1',
    'testCases:',
    '  - id: TC-MD-0001',
    '    features:',
    '      - MD-X-001',
    '    type: e2e',
    '    automation: automated',
    '    owner: md',
    '    issue: []',
    '    status: active',
    'tombstones: []',
    'aliases: []', '',
  ].join('\n'));
  writeFileSync(path.join(root, 'module-master-data/erp-md-web/src/main/resources/_vfs/erp/md/auth/erp-md.action-auth.xml'), [
    '<auth xmlns:app="app">',
    '  <site id="main">',
    '    <resource id="ErpMdMain-main" app:useCases="UC-MD-01" displayName="主数据"/>',
    '  </site>',
    '</auth>', '',
  ].join('\n'));
  writeFileSync(path.join(root, CROSSWALK_FILE), [
    'schema: use-case-crosswalk/v1',
    'useCases:',
    '  - id: UC-MD-01',
    '    domain: md',
    '    features:',
    '      - MD-X-001',
    '    tcs:',
    '      - TC-MD-0001',
    '    menus:',
    '      - ErpMdMain-main',
    '    status: active',
    '  - id: UC-MD-02',
    '    domain: md',
    '    features: []',
    '    tcs: []',
    '    menus: []',
    '    status: orphan-accepted',
    '    reason: fixture 孤儿',
    '    closingCondition: fixture 关闭条件',
    'userStories:',
    '  - id: US-MD-01',
    '    domain: md',
    '    features: []',
    '    ucs:',
    '      - UC-MD-01',
    '    tcs:',
    '      - TC-MD-0001',
    '    note: fixture 桥',
    'tombstones: []',
    'aliases: []', '',
  ].join('\n'));
}

function selfTest() {
  const base = mkdtempSync(path.join(tmpdir(), 'wi9-selftest-'));
  const oks = [];
  const failures = [];
  const fail = (msg) => { console.error(`[check-use-case-refs] SELF-TEST FAIL: ${msg}`); failures.push(msg); };

  // 绿色 fixture：零误报
  const green = path.join(base, 'green');
  mkdirSync(green, { recursive: true });
  writeFixture(green);
  let greenResult = runCheck(green);
  if (greenResult.violations.length) fail(`绿色 fixture 误报 ${greenResult.violations.length} 项: ${greenResult.violations.join(' | ')}`);
  oks.push(`green ok (violations=${greenResult.violations.length})`);

  // 故障注入：mutate(green) → 期望违规子串
  const cases = [
    ['menu-undefined-uc', (r) => replace(r, 'module-master-data/erp-md-web/src/main/resources/_vfs/erp/md/auth/erp-md.action-auth.xml', 'UC-MD-01', 'UC-MD-99'), '活引用未定义: UC-MD-99'],
    ['menu-us-namespace', (r) => replace(r, 'module-master-data/erp-md-web/src/main/resources/_vfs/erp/md/auth/erp-md.action-auth.xml', 'UC-MD-01', 'UC-MD-01,US-MD-01'), '菜单命名空间错误'],
    ['uc-bad-scope', (r) => replace(r, 'docs/design/master-data/use-cases.md', '## UC-MD-02', '## UC-ZZ-02'), 'UC scope token 未登记'],
    ['orphan-unregistered', (r) => replace(r, CROSSWALK_FILE, 'status: orphan-accepted', 'status: active'), '孤儿用例未登记 orphan-accepted'],
    ['orphan-missing-reason', (r) => replace(r, CROSSWALK_FILE, '    reason: fixture 孤儿\n', ''), 'orphan-accepted 缺 reason'],
    ['crosswalk-missing-uc', (r) => replace(r, CROSSWALK_FILE, '  - id: UC-MD-01\n    domain: md\n    features:\n      - MD-X-001\n    tcs:\n      - TC-MD-0001\n    menus:\n      - ErpMdMain-main\n    status: active\n', ''), '缺已定义 UC: UC-MD-01'],
    ['crosswalk-unknown-uc', (r) => replace(r, CROSSWALK_FILE, 'userStories:', '  - id: UC-MD-99\n    domain: md\n    features: []\n    tcs: []\n    menus: []\n    status: active\nuserStories:'), '含未定义 UC'],
    ['crosswalk-unsorted', (r) => replace(r, CROSSWALK_FILE, '  - id: UC-MD-01\n', '  - id: UC-MD-03\n    domain: md\n    features: []\n    tcs: []\n    menus: []\n    status: active\n'), ''],
    ['menu-drift', (r) => replace(r, CROSSWALK_FILE, '      - ErpMdMain-main', '      - ErpMdOther-main'), '在活引用面不存在（漂移）'],
    ['menu-missing-registration', (r) => replace(r, CROSSWALK_FILE, '    menus:\n      - ErpMdMain-main\n', '    menus: []\n'), '缺登记活菜单引用'],
    ['feature-unregistered', (r) => replace(r, CROSSWALK_FILE, '      - MD-X-001', '      - MD-X-999'), 'features 含未登记特性'],
    ['tc-unregistered', (r) => replace(r, CROSSWALK_FILE, '      - TC-MD-0001', '      - TC-MD-9999'), 'tcs 含未登记 TC'],
    ['us-bridge-undefined-uc', (r) => replace(r, CROSSWALK_FILE, '      - UC-MD-01', '      - UC-MD-99'), 'ucs 含未定义 UC'],
    ['us-bridge-unregistered-tc', (r) => replace(r, CROSSWALK_FILE, '      - TC-MD-0001\n    note: fixture 桥', '      - TC-MD-9999\n    note: fixture 桥'), 'tcs 含未登记 TC'],
    ['bad-schema', (r) => replace(r, CROSSWALK_FILE, 'use-case-crosswalk/v1', 'use-case-crosswalk/v2'), 'schema'],
    ['missing-envelope-key', (r) => replace(r, CROSSWALK_FILE, 'tombstones: []\naliases: []', 'tombstones: []'), '缺 aliases 键'],
  ];
  // unsorted 用例：追加 UC-MD-03 后排序被破坏（code-unit UC-MD-03 < UC-MD-01? 否 → 用 UC-MA 放前）
  cases[7][1] = (r) => replace(r, CROSSWALK_FILE, '  - id: UC-MD-01\n', '  - id: UC-MA-01\n    domain: md\n    features: []\n    tcs: []\n    menus: []\n    status: active\n  - id: UC-MD-01\n');

  for (const [name, mutate, expect] of cases) {
    const dir = path.join(base, name);
    mkdirSync(dir, { recursive: true });
    writeFixture(dir);
    mutate(dir);
    const res = runCheck(dir);
    const hit = expect ? res.violations.some((v) => v.includes(expect)) : res.violations.length > 0;
    if (!hit) fail(`故障 ${name} 未被精确抓出（violations=${JSON.stringify(res.violations)}）`);
    else oks.push(`fault ${name} caught`);
}

  rmSync(base, { recursive: true, force: true });
  const caught = oks.filter((r) => r.startsWith('fault')).length;
  console.log(`[check-use-case-refs] self-test: ${caught} 类故障注入全部抓出；绿色 fixture violations=${greenResult.violations.length}`);
  if (failures.length === 0 && caught >= 10) {
    console.log('[check-use-case-refs] SELF-TEST OK');
    return 0;
  }
  return 1;

  function replace(rootDir, file, from, to) {
    const p = path.join(rootDir, file);
    const text = readFileSync(p, 'utf8');
    if (!text.includes(from)) throw new Error(`self-test fixture 缺锚点: ${from}`);
    writeFileSync(p, text.replace(from, to));
  }
}

function main() {
  const args = process.argv.slice(2);
  let json = false, selfTestMode = false, root = DEFAULT_ROOT;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--json') json = true;
    else if (args[i] === '--self-test') selfTestMode = true;
    else if (args[i] === '--root') root = args[++i];
    else { console.error(`未知参数: ${args[i]}`); return 2; }
  }
  if (selfTestMode) {
    try { return selfTest(); }
    catch (e) { console.error(`[check-use-case-refs] self-test 异常: ${e.message}`); return 1; }
  }
  let result;
  try { result = runCheck(root); }
  catch (e) { console.error(`[check-use-case-refs] 操作性失败: ${e.message}`); return 2; }
  if (json) {
    console.log(JSON.stringify({ ok: result.violations.length === 0, violations: result.violations, reportOnly: result.reportOnly, counts: result.counts }, null, 2));
  } else {
    printReport(root, result);
  }
  return result.violations.length ? 1 : 0;
}

process.exit(main());
