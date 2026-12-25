#!/usr/bin/env node
// gen-test-index.mjs — WI-F3 标注即登记生成器：从测试标注提取生成 docs/testing/test-index.json。
//
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-21-2228-1-wi7-test-metadata-protocol.md Phase 1
// Spec: docs/architecture/test-annotation.md（身份模型）/ docs/architecture/test-metadata.md（注解协议）
// Usage:
//   node tools/gen-test-index.mjs            # 生成/覆写 docs/testing/test-index.json（确定性输出）
//   node tools/gen-test-index.mjs --check    # 重算 + 与磁盘精确 diff，不一致非零退出（手编辑检测）
//   node tools/gen-test-index.mjs --self-test# 故障注入自检（内嵌 fixture，不落盘）
//
// 扫描面（成文于 docs/architecture/test-annotation.md §5）：
//   源 A：全仓 module-*/**/src/test/java/**/*.java + app-erp-all/src/test/java/**/*.java
//     —— @TestCase/@Feature 注解（WI7）与 `_TC_` 类名约定（legacy）双载体：
//     无任何载体 = 未登记合法状态，不入索引不校验；
//     `_TC_` 类名还原 canonical `TC-<MOD>-<NNNN>`（无 @TestCase 时）。
//   源 B：tests/e2e/flux/**/*.flux-spec.ts（295 spec；根级 helper .ts 与各目录 _helper.ts 非
//     spec，glob 天然排除；tests/e2e/ 根下 AMIS 遗留 spec 与共享设施冻结副本 tests/e2e/pages/ 不入扫描面）
//     ——文件第 1 行起、首个 import 之前的注释块，逐行 `feat: [<ID>, ...]`（csv 多值，方括号）、
//     `tc: TC-<MOD>-<NNNN>`（单值）与可选 `issue: [ISSUE-<MOD>-<NNNN>, ...]`（csv 多值）。
//     无头文件 = 未登记合法状态；带头则 tc/feat 必填、`issue:` 可选且逐键校验。
//
// 校验（格式层；登记表存在性、@Feature 集合 = 登记表 features、覆盖率属 check-test-registry.mjs /
// check-test-metadata.mjs）：
//   TC id：`TC-<MOD>-<NNNN>`，MOD ∈ docs/context/feature-module-prefixes.md 前缀表 20 项
//     （含 common 语法前缀；本工具只做语法校验、不做目录映射），NNNN 恰 4 位数字；
//   flux feat id：`<MOD>-<FEATURE>-<NNN>` 语法 + feat 各 id 前缀 = 该用例 tc 的 MOD；
//   flux issue id：`ISSUE-<MOD>-<NNNN>` 语法 + MOD ∈ 前缀表（不要求 = tc 的 MOD：issue 天然跨模块）；
//   同文件重复 `tc:` / `feat:` / `issue:` 键违规；有任一键则 tc/feat 齐备（缺一违规）。
// 不做：登记表存在性校验、孤儿/覆盖率统计（WI-F4 / WI7 扫描器范围）。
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

const TC_RE = /^TC-([A-Z0-9]+)-(\d{4})$/;  // canonical flux 形式（MOD 与 id-namespaces §TC 族一致：字母开头，允许数字，如 B2B）
const FEAT_ID_RE = /^([A-Z0-9]+)-([A-Z][A-Z0-9_]*(?:_[A-Z][A-Z0-9_]*)?)-(\d{3})$/;
const ISSUE_ID_RE = /^ISSUE-([A-Z][A-Z0-9]*)-(\d{4})$/;                    // 语法镜像 docs/context/id-namespaces.md ISSUE 行
// 文件名中的 _TC_ 标记：`_TC_<MOD>[_<FreeDesc>]_<NNNN>`（描述段自由、不进索引）
const UNIT_MARK_RE = /_TC_([A-Za-z][A-Za-z0-9]*)(?:_([A-Za-z0-9]*))?_(\d{4})(?![0-9])/;

// 视为「测试方法」的注解（WI7 协议；@Nested 标在内部类上，同样证明外层是测试类）。
const TEST_METHOD_ANN_RE = /@(?:Test|ParameterizedTest|Property|Nested|RepeatedTest|TestFactory|TestTemplate)\b/;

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

// 解析文件头注释块（首个 import 之前）中的 feat:/tc:/issue: 键。
// 返回 { tc, feat, issue, dupKeys, errors:[{line, lineNo}] }；无任何键 = 未登记（tc/feat/issue 均空）。
// issue 为可选多值键：出现时返回数组，未出现返回 null（投影时写 []）。
export function parseFluxHeader(text) {
  const lines = text.split('\n');
  const out = { tc: null, feat: null, issue: null, dupKeys: [], errors: [] };
  let tcCount = 0;
  let featCount = 0;
  let issueCount = 0;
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
    const issueM = strip.match(/^issue:\s*\[([^\]]*)\]\s*$/);
    if (issueM) {
      issueCount++;
      out.issue = issueM[1].split(',').map((s) => s.trim()).filter(Boolean);
      continue;
    }
  }
  if (tcCount > 1) out.dupKeys.push('tc');
  if (featCount > 1) out.dupKeys.push('feat');
  if (issueCount > 1) out.dupKeys.push('issue');
  if (!tcCount && !featCount && !issueCount) { out.absent = true; }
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

export function validateIssueId(id) {
  const m = String(id).match(ISSUE_ID_RE);
  if (!m) return `issue id "${id}" 不满足 ISSUE-<MOD>-<NNNN>（NNNN 恰 4 位数字）`;
  if (!PREFIX_SET.has(m[1])) return `issue id "${id}" MOD "${m[1]}" 不在前缀表（20 项）`;
  return null;
}

// ---------------- Java 源解析（WI7：@TestCase/@Feature/@CoversIssue） ----------------

// 把注释与字符串/字符字面量内容替换为空格（偏移保持不变），供结构扫描使用。
// 注解参数值仍从原文同偏移切片读取。
export function maskJava(text) {
  const chars = text.split('');
  const n = chars.length;
  const blank = (from, to) => { for (let k = from; k < to; k++) if (chars[k] !== '\n') chars[k] = ' '; };
  let i = 0;
  while (i < n) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') { const end = text.indexOf('\n', i); const to = end < 0 ? n : end; blank(i, to); i = to; continue; }
    if (c === '/' && text[i + 1] === '*') { const end = text.indexOf('*/', i + 2); const to = end < 0 ? n : end + 2; blank(i, to); i = to; continue; }
    if (c === '"') {
      if (text.startsWith('"""', i)) { const end = text.indexOf('"""', i + 3); const to = end < 0 ? n : end + 3; blank(i + 1, to - 1); i = to; continue; }
      let j = i + 1; let s = '';
      while (j < n) { if (text[j] === '\\') { j += 2; continue; } if (text[j] === '"' || text[j] === '\n') break; j++; }
      blank(i + 1, j); i = j + 1; continue;
    }
    if (c === "'") {
      let j = i + 1;
      while (j < n) { if (text[j] === '\\') { j += 2; continue; } if (text[j] === "'" || text[j] === '\n') break; j++; }
      blank(i + 1, j); i = j + 1; continue;
    }
    i++;
  }
  return chars.join('');
}

// 每个偏移处的花括号深度（字符处理前）。`{` 处深度 d，`}` 处深度 d+1。
function braceDepths(masked) {
  const depth = new Array(masked.length);
  let d = 0;
  for (let i = 0; i < masked.length; i++) {
    depth[i] = d;
    if (masked[i] === '{') d++;
    else if (masked[i] === '}') d = Math.max(0, d - 1);
  }
  return depth;
}

// 读取 `@Name(...)` 的参数文本（平衡括号，字符串感知）；无参数返回 null。
function readAnnotationArgs(text, from) {
  let i = from;
  while (i < text.length && /\s/.test(text[i])) i++;
  if (text[i] !== '(') return { argsText: null, end: i };
  const start = i + 1;
  let depth = 1;
  i++;
  while (i < text.length && depth > 0) {
    const c = text[i];
    if (c === '"') { i++; while (i < text.length) { if (text[i] === '\\') { i += 2; continue; } if (text[i] === '"' || text[i] === '\n') break; i++; } i++; continue; }
    if (c === "'") { i++; while (i < text.length) { if (text[i] === '\\') { i += 2; continue; } if (text[i] === "'" || text[i] === '\n') break; i++; } i++; continue; }
    if (c === '(') depth++;
    else if (c === ')') depth--;
    i++;
  }
  return { argsText: text.slice(start, Math.max(start, i - 1)), end: i };
}

// 注解参数 → 字符串字面量列表。只接受字面量（常量/数组表达式/字符串拼接 = 结构错误）。
export function parseStringValues(argsText) {
  if (argsText == null) return { values: [], errors: ['注解缺参数（要求字符串字面量）'] };
  const errors = [];
  const values = [];
  const body = argsText.trim().replace(/^value\s*=\s*/, '');
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (/\s/.test(ch) || ch === ',') { i++; continue; }
    if (ch === '{' || ch === '}') { i++; continue; }
    if (ch === '"') {
      let j = i + 1;
      let s = '';
      while (j < body.length) {
        if (body[j] === '\\') { s += body[j] + (body[j + 1] ?? ''); j += 2; continue; }
        if (body[j] === '"') break;
        s += body[j]; j++;
      }
      if (j >= body.length) { errors.push('字符串字面量未闭合'); break; }
      values.push(s);
      i = j + 1;
      continue;
    }
    let j = i;
    while (j < body.length && !/[\s,{}"]/.test(body[j])) j++;
    errors.push(`注解值必须是字符串字面量，得到 ${JSON.stringify(body.slice(i, j))}（常量/表达式不被接受）`);
    i = j;
  }
  return { values, errors };
}

// 解析一段前导文本中的 @TestCase/@Feature/@CoversIssue（含 .List 容器）。
export function parseMetadataAnnotations(preambleText) {
  const out = { testCase: [], feature: [], coversIssue: [], errors: [] };
  const re = /@(Feature|CoversIssue|TestCase)(\.List)?\b/g;
  let m;
  while ((m = re.exec(preambleText))) {
    const name = m[1];
    const { argsText, end } = readAnnotationArgs(preambleText, re.lastIndex);
    re.lastIndex = Math.max(re.lastIndex, end); // 跳过参数，避免嵌套注解被外层重复匹配
    if (m[2]) {
      // 容器形式：只允许嵌套同名注解（编译器在重复注解时合成）。
      const args = argsText || '';
      const nested = new RegExp(`@${name}\\b`, 'g');
      let nm;
      let lastEnd = 0;
      let gaps = '';
      while ((nm = nested.exec(args))) {
        gaps += args.slice(lastEnd, nm.index);
        const nestedArgs = readAnnotationArgs(args, nested.lastIndex);
        const r = parseStringValues(nestedArgs.argsText);
        out.errors.push(...r.errors);
        out[name === 'Feature' ? 'feature' : 'coversIssue'].push(...r.values);
        lastEnd = nestedArgs.end;
        nested.lastIndex = nestedArgs.end;
      }
      gaps += args.slice(lastEnd);
      const residue = gaps.replace(/[\s{},]/g, '');
      if (residue) out.errors.push(`@${name}.List 只允许嵌套 @${name}，残留 ${JSON.stringify(residue)}`);
      continue;
    }
    const r = parseStringValues(argsText);
    out.errors.push(...r.errors);
    if (name === 'TestCase') out.testCase.push(...r.values);
    else if (name === 'Feature') out.feature.push(...r.values);
    else out.coversIssue.push(...r.values);
  }
  return out;
}

// 解析单个 Java 文件：顶层与嵌套类型（含注解、extends、是否自有测试方法）。
// 返回 { packageName, types: [{ simpleName, className, depth, kind, abstract, extendsName,
//   testCase:[], feature:[], coversIssue:[], hasTestMethods, errors:[] }], unclaimedAnnotations:[] }
export function extractJavaAnnotations(text) {
  const masked = maskJava(text);
  const depth = braceDepths(masked);
  const packageName = (masked.match(/\bpackage\s+([\w.]+)\s*;/) || [])[1] || '';
  const types = [];
  const claimed = [];
  const typeRe = /\b(class|interface|enum|record)\s+([A-Za-z_$][\w$]*)/g;
  let m;
  while ((m = typeRe.exec(masked))) {
    const declStart = m.index;
    const d = depth[declStart];
    // 前导起点：同层的上一个 `;` / 闭合块 `}`，或外层 `{`。
    let preambleFrom = 0;
    for (let i = declStart - 1; i >= 0; i--) {
      const c = masked[i];
      if ((c === ';' && depth[i] === d) || (c === '}' && depth[i] === d + 1) || (c === '{' && depth[i] === d - 1)) { preambleFrom = i + 1; break; }
    }
    // 类体起始：跳过注解参数（括号内）后的第一个 `{`。
    let bodyOpen = -1;
    let paren = 0;
    for (let i = declStart; i < masked.length; i++) {
      const c = masked[i];
      if (c === '(') paren++;
      else if (c === ')') paren = Math.max(0, paren - 1);
      else if (c === '{' && paren === 0) { bodyOpen = i; break; }
      else if (c === ';' && paren === 0) break; // 注解接口方法等无类体声明
    }
    if (bodyOpen < 0) continue;
    let bodyClose = masked.length - 1;
    for (let i = bodyOpen + 1; i < masked.length; i++) {
      if (masked[i] === '}' && depth[i] === d + 1) { bodyClose = i; break; }
    }
    const preamble = text.slice(preambleFrom, declStart);
    const header = masked.slice(declStart, bodyOpen);
    const body = masked.slice(bodyOpen, bodyClose + 1);
    const anns = parseMetadataAnnotations(preamble);
    claimed.push([preambleFrom, declStart]);
    const extendsM = header.match(/\bextends\s+([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)/);
    types.push({
      simpleName: m[2],
      className: packageName ? `${packageName}.${m[2]}` : m[2],
      depth: d,
      kind: m[1],
      abstract: m[1] === 'interface' || /\babstract\b/.test(preamble),
      extendsName: extendsM ? extendsM[1].split('.').pop() : null,
      testCase: anns.testCase,
      feature: anns.feature,
      coversIssue: anns.coversIssue,
      hasTestMethods: TEST_METHOD_ANN_RE.test(body),
      errors: anns.errors,
    });
  }
  // 未被任何类型前导认领的元数据注解 = 位置错误（@Target(TYPE)）。
  const unclaimedAnnotations = [];
  const annRe = /@(Feature|CoversIssue|TestCase)\b/g;
  let am;
  while ((am = annRe.exec(masked))) {
    if (!claimed.some(([from, to]) => am.index >= from && am.index < to)) unclaimedAnnotations.push(am[1]);
  }
  return { packageName, types, unclaimedAnnotations };
}

// ---------------- 投影（纯函数：源文件文本 → 索引条目 + 违规） ----------------

// Java 源 [{file, text}] → { entries, violations }。
// 协议（docs/architecture/test-metadata.md）：@TestCase 单值；@Feature ≥1 且 MOD 一致；_TC_ 为 legacy，
// 与 @TestCase 并存必须一致；同一 TC 不得跨文件重复。
export function buildUnitEntries(sources) {
  const entries = [];
  const violations = [];
  const seenTc = new Map();
  for (const { file, text } of sources) {
    const parsed = extractJavaAnnotations(text);
    const top = parsed.types.filter((t) => t.depth === 0);
    for (const ann of parsed.unclaimedAnnotations) violations.push(`${file}: @${ann} 不在类型声明上（@Target(TYPE)）`);
    for (const t of parsed.types) {
      if (t.depth > 0 && (t.testCase.length || t.feature.length || t.coversIssue.length)) {
        violations.push(`${file}: 内部类 ${t.simpleName} 不得单独注解（@Nested 内部类继承外层 TC）`);
      }
    }
    const annotated = [];
    for (const t of top) {
      for (const e of t.errors) violations.push(`${file}: ${t.simpleName}: ${e}`);
      if (t.testCase.length > 1) { violations.push(`${file}: ${t.simpleName}: 多个 @TestCase（每个测试类恰一个）`); continue; }
      if (t.testCase.length === 0) {
        if (t.feature.length) violations.push(`${file}: ${t.simpleName}: 有 @Feature 但缺 @TestCase`);
        continue;
      }
      annotated.push(t);
    }
    const legacy = parseUnitName(path.basename(file));
    if (legacy.error) { violations.push(`${file}: ${legacy.error}`); continue; }
    if (annotated.length > 1) { violations.push(`${file}: 同一文件多个 @TestCase（一文件一 TC）`); continue; }
    let entry = null;
    if (annotated.length === 1) {
      const t = annotated[0];
      const tc = t.testCase[0];
      const tcErr = validateTc(tc);
      if (tcErr) { violations.push(`${file}: @TestCase ${tcErr}`); continue; }
      if (t.feature.length === 0) { violations.push(`${file}: ${t.simpleName}: @TestCase 缺 @Feature（至少一个）`); continue; }
      const tcMod = tc.match(TC_RE)[1];
      let bad = false;
      for (const f of t.feature) { const err = validateFeatId(f, tcMod); if (err) { violations.push(`${file}: @Feature ${err}`); bad = true; } }
      for (const i of t.coversIssue) { const err = validateIssueId(i); if (err) { violations.push(`${file}: @CoversIssue ${err}`); bad = true; } }
      if (bad) continue;
      if (legacy.tc && legacy.tc !== tc) { violations.push(`${file}: @TestCase ${tc} 与 _TC_ 类名 ${legacy.tc} 不一致`); continue; }
      entry = { file, className: t.className, tc, feat: t.feature.slice().sort() };
    } else if (legacy.tc) {
      entry = { file, className: path.basename(file, '.java'), tc: legacy.tc, feat: [] };
    }
    if (!entry) continue;
    if (seenTc.has(entry.tc)) { violations.push(`${file}: TC ${entry.tc} 已在 ${seenTc.get(entry.tc)} 出现（同一 TC 不得跨文件重复）`); continue; }
    seenTc.set(entry.tc, file);
    entries.push(entry);
  }
  return { entries, violations };
}

// flux spec [{file, text}] → { entries, violations }。
export function buildFluxEntries(sources) {
  const entries = [];
  const violations = [];
  for (const { file, text } of sources) {
    const h = parseFluxHeader(text);
    const lineOf = (key) => {
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (/^\s*import\b/.test(lines[i])) break;
        if (new RegExp(`^\\s*(?:\\/\\/+|\\/\\*+|\\*+)\\s?${key}:`).test(lines[i])) return i + 1;
      }
      return 1;
    };
    if (h.dupKeys.length) { for (const k of h.dupKeys) violations.push(`${file}:${lineOf(k)}: 重复的 ${k}: 键`); continue; }
    if (h.absent) continue; // 无头 = 合法未登记
    if (!h.tc) { violations.push(`${file}:${lineOf('feat')}: 有头但缺 tc 键`); continue; }
    if (!h.feat || !h.feat.length) { violations.push(`${file}:${lineOf('tc')}: 有 tc 头但缺 feat 键`); continue; }
    const tcErr = validateTc(h.tc);
    if (tcErr) { violations.push(`${file}:${lineOf('tc')}: ${tcErr}`); continue; }
    const tcMod = h.tc.match(TC_RE)[1];
    let ok = true;
    for (const id of h.feat) { const err = validateFeatId(id, tcMod); if (err) { violations.push(`${file}:${lineOf('feat')}: ${err}`); ok = false; } }
    for (const id of h.issue || []) { const err = validateIssueId(id); if (err) { violations.push(`${file}:${lineOf('issue')}: ${err}`); ok = false; } }
    if (!ok) continue;
    entries.push({ file, tc: h.tc, feat: h.feat.slice().sort(), issue: (h.issue || []).slice().sort() });
  }
  return { entries, violations };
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

const relOf = (abs) => path.relative(rootDir, abs).split(path.sep).join('/');

// 扫描面：module-*/**/src/test/java 与 app-erp-all/src/test/java（WI7 起含 app-erp-all）。
async function listJavaSources() {
  const files = await walk(rootDir, (p, name) =>
    p.includes(`${path.sep}src${path.sep}test${path.sep}java${path.sep}`)
    && (p.includes(`${path.sep}module-`) || p.startsWith(path.join(rootDir, 'app-erp-all') + path.sep))
    && name.endsWith('.java'));
  return Promise.all(files.sort().map(async (abs) => ({ file: relOf(abs), text: await readFile(abs, 'utf8') })));
}

async function listFluxSources() {
  const dir = path.join(rootDir, 'tests/e2e/flux');
  const files = await walk(dir, (_p, name) => name.endsWith('.flux-spec.ts'));
  return Promise.all(files.sort().map(async (abs) => ({ file: relOf(abs), text: await readFile(abs, 'utf8') })));
}

// ---------------- 生成 / --check ----------------

export function renderIndex(unitTests, fluxSpecs) {
  const sorted = (arr, key) => arr.slice().sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0));
  const doc = {
    _generated: 'DO NOT EDIT — 生成物，手编辑将被 --check 拒绝。再生成：node tools/gen-test-index.mjs（spec 见 docs/architecture/test-annotation.md）',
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
  const unit = buildUnitEntries(await listJavaSources());
  const flux = buildFluxEntries(await listFluxSources());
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

// ---------------- --self-test：故障注入（内嵌 fixture，不落盘） ----------------

export function runSelfTest() {
  let failed = 0;
  const ok = (name, cond) => {
    if (!cond) { console.error(`[self-test] FAIL: ${name}`); failed++; }
  };
  const hasErr = (res, needle, name) => ok(name, res.errors.some((e) => String(e).includes(needle)));
  const javaCls = (body, pkg = 'app.erp.sal.service') => `package ${pkg};\n\nimport org.junit.jupiter.api.Test;\n\n${body}\n`;

  // 绿色用例：零误报
  const g1 = parseUnitName('OrderSubmitTest_TC_SAL_ORDER_0001.java');
  ok('green unit TC_SAL_ORDER_0001 → TC-SAL-0001', g1.tc === 'TC-SAL-0001' && !g1.error);
  const g2 = parseUnitName('SomeTest_TC_FIN_0002.java');
  ok('green unit 无描述段', g2.tc === 'TC-FIN-0002');
  const g3 = parseUnitName('NoMarkerTest.java');
  ok('green unit 无标记 = 未登记', g3.tc === null && !g3.error);
  const g4 = parseFluxHeader('// feat: [SAL-ORDER-002]\n// tc: TC-SAL-0001\nimport x;\n');
  ok('green flux 头解析', g4.tc === 'TC-SAL-0001' && g4.feat.length === 1 && g4.issue === null && !g4.dupKeys.length && !g4.absent);
  const g4b = parseFluxHeader('// feat: [SAL-ORDER-002]\n// tc: TC-SAL-0001\n// issue: [ISSUE-SAL-0001, ISSUE-INV-0002]\nimport x;\n');
  ok('green flux issue 多值', Array.isArray(g4b.issue) && g4b.issue.length === 2 && !g4b.dupKeys.length);
  const g5 = parseFluxHeader('import x;\n');
  ok('green flux 无头 = 未登记', g5.absent === true);
  const g6 = validateFeatId('SAL-ORDER-002', 'SAL') === null && validateFeatId('SAL-USECASE-007', 'SAL') === null;
  ok('green feat id（含双段 FEATURE）', g6);
  const g6b = validateIssueId('ISSUE-SAL-0001') === null && validateIssueId('ISSUE-INV-0002') === null;
  ok('green issue id', g6b);
  ok('green render 确定性', renderIndex([{ file: 'b', tc: 'TC-SAL-0001', feat: [] }], []) === renderIndex([{ file: 'b', tc: 'TC-SAL-0001', feat: [] }], [])
    && renderIndex([{ file: 'a', tc: 'TC-SAL-0002', feat: [] }, { file: 'b', tc: 'TC-SAL-0001', feat: [] }], []).includes('"file": "a"'));
  const g7 = checkAgainstSync(renderIndex([], []), renderIndex([], []));
  ok('green --check 无漂移', g7 === null);
  {
    const parsed = extractJavaAnnotations(javaCls('@TestCase("TC-SAL-0001")\n@Feature("SAL-ORDER-002")\npublic class OrderSubmitTest {\n    @Test\n    public void a() {}\n}'));
    const t = parsed.types[0];
    ok('green Java 注解提取', t && t.depth === 0 && t.className === 'app.erp.sal.service.OrderSubmitTest'
      && t.testCase[0] === 'TC-SAL-0001' && t.feature[0] === 'SAL-ORDER-002' && t.hasTestMethods && !t.abstract && t.errors.length === 0);
    ok('green Java 无未认领注解', parsed.unclaimedAnnotations.length === 0);
  }
  {
    const built = buildUnitEntries([{ file: 'module-sal/erp-sal-service/src/test/java/app/erp/sal/service/OrderSubmitTest.java', text: javaCls('@TestCase("TC-SAL-0001")\n@Feature("SAL-ORDER-002")\npublic class OrderSubmitTest {\n    @Test\n    public void a() {}\n}') }]);
    ok('green Java 条目投影', built.violations.length === 0 && built.entries.length === 1 && built.entries[0].tc === 'TC-SAL-0001'
      && built.entries[0].className === 'app.erp.sal.service.OrderSubmitTest' && built.entries[0].feat[0] === 'SAL-ORDER-002');
  }
  {
    const built = buildFluxEntries([{ file: 'tests/e2e/flux/a.flux-spec.ts', text: '// feat: [SAL-ORDER-002]\n// tc: TC-SAL-0001\n// issue: [ISSUE-INV-0001]\nimport x;\n' }]);
    ok('green flux 条目投影含 issue', built.violations.length === 0 && built.entries[0].issue[0] === 'ISSUE-INV-0001');
  }
  {
    const built = buildFluxEntries([{ file: 'tests/e2e/flux/b.flux-spec.ts', text: 'import x;\n' }]);
    ok('green flux 无头不投影', built.violations.length === 0 && built.entries.length === 0);
  }

  // 注入 (1) TC MOD 不在前缀表
  ok('inject1 flux TC-XXX-0001 MOD 非法', validateTc('TC-XXX-0001') !== null);
  const i1 = parseUnitName('FooTest_TC_XX_0001.java');
  ok('inject1 unit MOD 不在前缀表', i1.error !== undefined && i1.tc === null);

  // 注入 (2) NNNN 非 4 位数字
  ok('inject2 TC-FIN-12 非 4 位', validateTc('TC-FIN-12') !== null);
  ok('inject2 TC-FIN-00123 超 4 位', validateTc('TC-FIN-00123') !== null);
  ok('inject2 ISSUE-SAL-12 非 4 位', validateIssueId('ISSUE-SAL-12') !== null);

  // 注入 (3) flux 头有 feat 无 tc
  const i3 = parseFluxHeader('// feat: [SAL-ORDER-002]\nimport x;\n');
  ok('inject3 有 feat 无 tc', !i3.absent && i3.tc === null && !i3.dupKeys.length);

  // 注入 (4) feat id 前缀 ≠ tc 模块
  ok('inject4 INV-xxx 与 TC-SAL 前缀不一致', validateFeatId('INV-MOVE-001', 'SAL') !== null);

  // 注入 (5) feat id 格式坏（小写 / 段数错）
  ok('inject5a 小写 feat id', validateFeatId('sal-order-002', 'SAL') !== null);
  ok('inject5b 段数错 feat id', validateFeatId('SAL-ORDER', 'SAL') !== null);

  // 注入 (6) 同文件重复 tc:/issue: 键
  const i6 = parseFluxHeader('// tc: TC-SAL-0001\n// tc: TC-SAL-0002\n// feat: [SAL-ORDER-002]\nimport x;\n');
  ok('inject6 重复 tc: 键', i6.dupKeys.includes('tc'));
  const i6b = parseFluxHeader('// feat: [SAL-ORDER-002]\n// tc: TC-SAL-0001\n// issue: [ISSUE-SAL-0001]\n// issue: [ISSUE-SAL-0002]\nimport x;\n');
  ok('inject6 重复 issue: 键', i6b.dupKeys.includes('issue'));

  // 注入 (7) --check 检出手编辑 diff
  const rendered = renderIndex([], [{ file: 'a.flux-spec.ts', tc: 'TC-SAL-0001', feat: ['SAL-ORDER-002'], issue: [] }]);
  const tampered = rendered.replace('"TC-SAL-0001"', '"TC-SAL-9999"');
  ok('inject7 手编辑 diff 命中', checkAgainstSync(tampered, rendered) !== null);

  // 注入 (8) 单元测试名含 _TC_ 但无法还原 canonical id
  ok('inject8a 数字段非 4 位', parseUnitName('FooTest_TC_SAL_ORDER_12.java').error !== undefined);
  ok('inject8b _TC_ 后无合法段', parseUnitName('FooTest_TC_.java').error !== undefined);

  // 注入 (9) flux issue 语法坏
  ok('inject9 issue MOD 非法', validateIssueId('ISSUE-XX-0001') !== null);
  ok('inject9 issue 形态错', validateIssueId('ISSUE-SAL') !== null);

  // 注入 (10) Java 注解值不是字符串字面量
  const i10 = parseMetadataAnnotations('@TestCase(TC_CONST) @Feature("SAL-ORDER-002")\npublic class X');
  hasErr(i10, '必须是字符串字面量', 'inject10 常量注解值');

  // 注入 (11) Java @Feature 无 @TestCase
  {
    const built = buildUnitEntries([{ file: 'module-sal/x/YTest.java', text: javaCls('@Feature("SAL-ORDER-002")\npublic class YTest {\n @Test void a() {}\n}') }]);
    ok('inject11 @Feature 缺 @TestCase', built.violations.some((v) => v.includes('缺 @TestCase')));
  }

  // 注入 (12) Java 多个 @TestCase
  {
    const built = buildUnitEntries([{ file: 'module-sal/x/YTest.java', text: javaCls('@TestCase("TC-SAL-0001")\n@TestCase("TC-SAL-0002")\n@Feature("SAL-ORDER-002")\npublic class YTest {\n @Test void a() {}\n}') }]);
    ok('inject12 多个 @TestCase', built.violations.some((v) => v.includes('多个 @TestCase')));
  }

  // 注入 (13) @Feature MOD ≠ @TestCase MOD
  {
    const built = buildUnitEntries([{ file: 'module-sal/x/YTest.java', text: javaCls('@TestCase("TC-SAL-0001")\n@Feature("INV-MOVE-001")\npublic class YTest {\n @Test void a() {}\n}') }]);
    ok('inject13 前缀不一致', built.violations.some((v) => v.includes('前缀') && v.includes('≠')));
  }

  // 注入 (14) 同一 TC 跨文件重复
  {
    const src = javaCls('@TestCase("TC-SAL-0001")\n@Feature("SAL-ORDER-002")\npublic class YTest {\n @Test void a() {}\n}');
    const built = buildUnitEntries([{ file: 'module-sal/x/YTest.java', text: src }, { file: 'module-sal/x/ZTest.java', text: src }]);
    ok('inject14 跨文件重复 TC', built.violations.some((v) => v.includes('不得跨文件重复')) && built.entries.length === 1);
  }

  // 注入 (15) @TestCase 与 _TC_ 类名不一致
  {
    const built = buildUnitEntries([{ file: 'module-sal/x/YTest_TC_SAL_0002.java', text: javaCls('@TestCase("TC-SAL-0001")\n@Feature("SAL-ORDER-002")\npublic class YTest {\n @Test void a() {}\n}') }]);
    ok('inject15 _TC_ 与 @TestCase 冲突', built.violations.some((v) => v.includes('不一致')));
  }

  // 注入 (16) _TC_ only = legacy 合法（不报违规，仍投影）
  {
    const built = buildUnitEntries([{ file: 'module-sal/x/YTest_TC_SAL_0002.java', text: javaCls('public class YTest {\n @Test void a() {}\n}') }]);
    ok('inject16 _TC_ only legacy 合法', built.violations.length === 0 && built.entries.length === 1 && built.entries[0].tc === 'TC-SAL-0002'
      && built.entries[0].className === 'YTest_TC_SAL_0002');
  }

  // 注入 (17) 注解在方法上（@Target(TYPE)）
  {
    const parsed = extractJavaAnnotations(javaCls('public class YTest {\n @TestCase("TC-SAL-0001")\n @Test void a() {}\n}'));
    ok('inject17 注解不在类型上', parsed.unclaimedAnnotations.includes('TestCase'));
  }

  // 注入 (18) @Nested 内部类使外层成为测试类，但不单独分类
  {
    const parsed = extractJavaAnnotations(javaCls('public class OuterTest {\n @Nested class Inner {\n  @Test void a() {}\n }\n}'));
    ok('inject18 @Nested 计入外层', parsed.types[0].hasTestMethods && parsed.types[1] && parsed.types[1].depth === 1);
  }

  // 注入 (19) jqwik @Property 属于测试方法
  {
    const parsed = extractJavaAnnotations(javaCls('public class PropTest {\n @Property void p(int x) {}\n}'));
    ok('inject19 @Property 计入测试方法', parsed.types[0].hasTestMethods);
  }

  // 注入 (20) 容器注解 @Feature.List
  {
    const anns = parseMetadataAnnotations('@Feature.List({@Feature("SAL-ORDER-002"), @Feature("SAL-RETURN-005")})\npublic class X');
    ok('inject20 @Feature.List 展开', anns.feature.length === 2 && anns.errors.length === 0);
  }

  if (failed) { console.error(`[self-test] FAIL：${failed} 项断言未通过`); return 1; }
  console.log('[self-test] OK：绿色用例零误报 + 20 类注入全抓出');
  return 0;
}

function checkAgainstSync(diskText, computedText) {
  if (diskText === computedText) return null;
  return ['drift'];
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main().catch((e) => { console.error('[gen-test-index] 操作失败：', e.message); process.exit(2); });
