#!/usr/bin/env node
// extract-state-machines.mjs — 状态机模型生成器（WI13 起 **D 驱动**）。
//
// 输入：
//   - _tmp/guard-table/D.json（动态穷举守卫表，schema erp-state-machine-guard-table/1，
//     权威：docs/architecture/state-machine-proof-check.md §6）——**边集权威**
//   - 全仓 main/java 下 *StateMachine.java ——仅抽取 initialStatuses()/terminalStatuses()/isTerminal
//     显式声明（方法体边界解析，废弃旧 1200/600 字符窗口）
// 边集口径（WI13 协调者裁决②）：D 合成边 = allowed × target（排除 status=null 伪边、
//   排除 target-external）；transitions() 声明边不再进入模型（仅作对账基准，见
//   tools/reconcile-guard-model.mjs）。null allowed 行归 initialStatuses 印证面。
// final：terminalStatuses()/isTerminal 显式声明；缺失时退化为 inferTerminal（无出边）并打标
//   `<!-- final: inferred -->`（回归护栏保留）。initial 同理（`<!-- initial: inferred -->`）。
// 输出：
//   - state-machines/generated/<BeanName>.fsm.xml（头注含 provenance: dynamic + D sha256）
//   - state-machines/generated/coverage-report.json（抽取成功/失败/退化清单与原因）
//
// 失败即登记（不静默跳过）：D 缺该 Bean、源文件缺失、initial/terminal 常量无法解析、空边集且非退化。
// 用法：node tools/extract-state-machines.mjs [--out state-machines/generated] [--d _tmp/guard-table/D.json] [--include-declared]
//   默认把 transitions() 声明边并入 D 合成边（新增边在 coverage.declaredAdded 计数）；
//   --no-include-declared 可退回旧的纯 D 口径。
// 退出码：0 全部成功；1 存在失败项。

import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'path';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT_DIR = outIdx >= 0 ? args[outIdx + 1] : 'state-machines/generated';
const dIdx = args.indexOf('--d');
const D_PATH = dIdx >= 0 ? args[dIdx + 1] : '_tmp/guard-table/D.json';
const ROOT = process.cwd();
const INCLUDE_DECLARED = !args.includes('--no-include-declared');

function* walkJava(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'target' || e.name === 'node_modules' || e.name === '_dump' || e.name === '_tmp') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walkJava(p);
    else if (e.name.endsWith('.java') && p.includes('/main/java/')) yield p;
  }
}

// 常量索引：扫描全部 main/java 下的常量定义（interface/class 中的 String NAME = "VALUE"）
export function buildConstantIndex(root) {
  const index = new Map(); // "ClassName.NAME" -> "VALUE"
  const byName = new Map(); // NAME -> 首见 VALUE（跨类兜底）
  for (const f of walkJava(root)) {
    let src;
    try { src = readFileSync(f, 'utf8'); } catch { continue; }
    if (src.length > 300000) continue;
    const cls = path.basename(f, '.java');
    const re = /String\s+([A-Z][A-Z0-9_]+)\s*=\s*"([^"]+)"/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      index.set(`${cls}.${m[1]}`, m[2]);
      if (!byName.has(m[1])) byName.set(m[1], m[2]);
    }
  }
  return { index, byName };
}

export function resolveToken(token, constIndex) {
  token = token.trim();
  if (token.startsWith('"')) return token.slice(1, -1);
  if (constIndex.index.has(token)) return constIndex.index.get(token);
  if (token.includes('.')) {
    const name = token.split('.').pop();
    if (constIndex.byName.has(name)) return constIndex.byName.get(name);
  }
  return null;
}

// 方法体边界解析：定位方法签名后按花括号深度取完整方法体（替代旧 1200/600 字符窗口缺陷）
export function methodBody(src, signature) {
  const i = src.indexOf(signature);
  if (i < 0) return null;
  const open = src.indexOf('{', i);
  if (open < 0) return null;
  let depth = 0;
  for (let j = open; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(open + 1, j); }
  }
  return null;
}

/** 抽取方法体内全部状态常量（限定方法体，不再跨界误收）。 */
function extractStatusConstants(body, constIndex) {
  const values = [];
  const cre = /([A-Za-z][A-Za-z0-9_.]*\.[A-Z][A-Z0-9_]+)|"([A-Z_]+)"/g;
  let m;
  while ((m = cre.exec(body)) !== null) {
    const v = m[1] ? resolveToken(m[1], constIndex) : m[2];
    if (v && !values.includes(v)) values.push(v);
  }
  return values;
}

export function extractInitials(src, constIndex) {
  const body = methodBody(src, 'List<String> initialStatuses()');
  return body ? extractStatusConstants(body, constIndex) : [];
}

export function extractTerminals(src, constIndex) {
  // terminalStatuses() 显式声明优先；无则 isTerminal(String) 方法体内常量
  const b1 = methodBody(src, 'List<String> terminalStatuses()');
  if (b1) return extractStatusConstants(b1, constIndex);
  const b2 = methodBody(src, 'boolean isTerminal(');
  return b2 ? extractStatusConstants(b2, constIndex) : [];
}

/** D Bean → 合成边集（allowed × target；排除 status=null 伪边与 target-external）。 */
export function syntheticEdges(dBean) {
  const targetsByAction = new Map();
  for (const t of dBean.targets ?? []) {
    if (!t.targetExternal) targetsByAction.set(t.action, t.target);
  }
  const edges = [];
  const seen = new Set();
  for (const r of dBean.records ?? []) {
    if (r.outcome !== 'allowed' || r.status === null) continue;
    const target = targetsByAction.get(r.action);
    if (target === undefined) continue;
    const k = `${r.action}\u0000${r.status}\u0000${target}`;
    if (seen.has(k)) continue;
    seen.add(k);
    edges.push({ event: r.action, from: r.status, to: target });
  }
  return edges;
}

/** transitions() 声明边抽取（仅作合成边集为空时的显式回退；权威仍是 D 合成边）。 */
function extractDeclaredEdges(src, constIndex) {
  const ti = src.indexOf('List<TransitionDefinition> transitions()');
  const edges = [];
  if (ti < 0) return edges;
  const re = /new\s+TransitionDefinition\(\s*"([^"]+)"\s*,\s*([A-Za-z0-9_."]+|null)\s*,\s*([A-Za-z0-9_."]+|null)\s*(?:,\s*[a-zA-Z]+)?\s*\)/g;
  let m;
  while ((m = re.exec(src.slice(ti))) !== null) {
    if (m[2] === 'null') continue; // from=null = 初始进入语义，非迁移边
    const from = resolveToken(m[2], constIndex);
    const to = resolveToken(m[3], constIndex);
    if (from === null || to === null) continue;
    edges.push({ event: m[1], from, to });
  }
  return edges;
}

function inferInitial(bean) {
  const incoming = new Set(bean.edges.map((t) => t.to));
  const noIn = [...new Set(bean.edges.map((t) => t.from))].filter((s) => !incoming.has(s));
  return noIn;
}
function inferTerminal(bean) {
  const hasOut = new Set(bean.edges.map((t) => t.from));
  return [...new Set(bean.edges.map((t) => t.to))].filter((s) => !hasOut.has(s));
}
function snake(s) { return s.replace(/-/g, '_'); }

export function toFsmXml(bean, dSha256) {
  const initials = bean.initials.length ? bean.initials : inferInitial(bean);
  const initial = initials[0] ?? [...bean.states][0];
  const terminals = bean.terminals.length ? bean.terminals : inferTerminal(bean);
  const outFrom = new Set(bean.edges.map((t) => t.from));
  const reversible = (bean.terminals.length ? bean.terminals : []).filter((s) => outFrom.has(s));

  const byFrom = new Map();
  for (const t of bean.edges) {
    if (!byFrom.has(t.from)) byFrom.set(t.from, []);
    byFrom.get(t.from).push(t);
  }
  const out = [];
  out.push('<?xml version="1.0" encoding="UTF-8" ?>');
  out.push(`<!-- provenance: dynamic (erp-state-machine-guard-table/1 D.json sha256=${dSha256})；生成器 tools/extract-state-machines.mjs（D 驱动）；人工修订后请重跑校验 -->`);
  // WI4 打标约定（kms fsm-check 消费）：final/initial 为推断（非显式声明）时打标 provenance。
  if (bean.edgesInferred) out.push('<!-- edges: inferred -->');
  if (!bean.terminals.length) out.push('<!-- final: inferred -->');
  if (!bean.initials.length) out.push('<!-- initial: inferred -->');
  out.push(`<state-machine initial="${initial}" stateProp="docStatus" stateValueType="string">`);
  for (const s of [...bean.states].sort()) {
    const isFinal = terminals.includes(s);
    const edgeList = byFrom.get(s) ?? [];
    const desc = [initials.includes(s) ? '初始状态' : null,
      isFinal ? '终态' : null,
      reversible.includes(s) ? '可逆终态（isTerminal=true 但存在出边）' : null].filter(Boolean);
    if (!edgeList.length && !desc.length) {
      out.push(`  <state id="${s}"/>`);
      continue;
    }
    out.push(`  <state id="${s}"${isFinal ? ' final="true"' : ''}>`);
    if (desc.length) out.push(`    <description>${desc.join('；')}</description>`);
    for (const t of edgeList) {
      out.push(`    <transition id="${snake(t.event)}_${snake(t.from)}_to_${snake(t.to)}" event="${t.event}" target="${t.to}"/>`);
    }
    out.push('  </state>');
  }
  out.push('</state-machine>');
  return out.join('\n') + '\n';
}

// ---------------- main ----------------
const dText = readFileSync(path.join(ROOT, D_PATH), 'utf8');
const dDoc = JSON.parse(dText);
const dSha256 = createHash('sha256').update(dText).digest('hex');
const constIndex = buildConstantIndex(ROOT);

// 源文件索引（Bean 简名 -> 文件）
const srcByBean = new Map();
for (const f of walkJava(ROOT)) {
  if (/StateMachine\.java$/.test(f)) srcByBean.set(path.basename(f, '.java'), f);
}

mkdirSync(OUT_DIR, { recursive: true });

let okCount = 0;
const failed = [];
const coverage = [];
for (const dBean of dDoc.beans) {
  const beanName = dBean.bean.split('.').pop();
  const rel = srcByBean.get(beanName) ? path.relative(ROOT, srcByBean.get(beanName)) : null;
  let edges = syntheticEdges(dBean);
  let edgesInferred = false;

  if (!edges.length && !(dBean.targets ?? []).length) {
    // 退化 Bean：D 无任何 target 且无 allowed 行（transitions() 空列表的业务形态，
    // 逻辑删除/mutation 承载迁移语义），空模型即正确表达
    coverage.push({ bean: beanName, file: rel, status: 'DEGENERATE',
      note: 'D 无静态 target 且无 allowed 记录（业务迁移语义由逻辑删除/mutation 承载），空模型即正确表达' });
    continue;
  }
  if (!rel) {
    failed.push(beanName);
    coverage.push({ bean: beanName, file: null, status: 'EXTRACT_FAILED', reasons: ['源文件缺失'] });
    continue;
  }
  const src = readFileSync(srcByBean.get(beanName), 'utf8');
  let declaredAdded = 0;
  const declaredEdges = edges.length ? extractDeclaredEdges(src, constIndex) : [];
  if (INCLUDE_DECLARED && edges.length) {
    // 声明边并入：D 守卫表不含无守卫的算法写（如 DRAFT->PLANNED），而 transitions() 是 SM 自己的契约。
    const seenEdge = new Set(edges.map((e) => `${e.event}|${e.from}|${e.to}`));
    for (const e of declaredEdges) {
      const k = `${e.event}|${e.from}|${e.to}`;
      if (seenEdge.has(k)) continue;
      seenEdge.add(k);
      edges.push(e);
      declaredAdded++;
    }
  }
  if (!edges.length) {
    // 显式回退（inferred 打标）：D 合成边集为空（如唯一动作 target-external=data-dependent，
    // 无静态 target 可配对）→ 退化用 transitions() 声明边，登记 edges: inferred 回归护栏。
    edges = extractDeclaredEdges(src, constIndex);
    edgesInferred = true;
    if (!edges.length) {
      failed.push(beanName);
      coverage.push({ bean: beanName, file: rel, status: 'EXTRACT_FAILED',
        reasons: ['D 合成边为空且 transitions() 无声明边'] });
      continue;
    }
  }
  const initials = extractInitials(src, constIndex);
  const terminals = extractTerminals(src, constIndex);
  const states = new Set(edges.flatMap((t) => [t.from, t.to]));
  const bean = { beanName, edges, initials, terminals, states, edgesInferred };
  // declared-only：从 initial 不可达、且不被 transitions() 声明边引用的状态（死枚举候选）。
  // 只登记在 coverage 里，不改模型/不改 schema；P1 的排除是登记的 successor。
  const startState = initials.length ? initials[0] : inferInitial(bean);
  const reachable = new Set([startState]);
  const stack = [startState];
  while (stack.length) {
    const cur = stack.pop();
    for (const e of edges) if (e.from === cur && !reachable.has(e.to)) { reachable.add(e.to); stack.push(e.to); }
  }
  const declaredStates = new Set(declaredEdges.flatMap((e) => [e.from, e.to]));
  const declaredOnly = [...states].filter((st) => !reachable.has(st) && !declaredStates.has(st)).sort();
  const xml = toFsmXml(bean, dSha256);
  writeFileSync(path.join(OUT_DIR, `${beanName}.fsm.xml`), xml);
  okCount++;
  coverage.push({ bean: beanName, file: rel, status: 'OK',
    states: states.size,
    transitions: edges.length,
    initial: initials.length ? initials : inferInitial(bean),
    terminals: terminals.length ? terminals : inferTerminal(bean),
    finalInferred: !terminals.length, initialInferred: !initials.length, edgesInferred,
    ...(INCLUDE_DECLARED ? { declaredAdded } : {}),
    ...(declaredOnly.length ? { declaredOnly } : {}) });
}

writeFileSync(path.join(OUT_DIR, 'coverage-report.json'),
  JSON.stringify({ total: dDoc.beans.length, extracted: okCount, failed: failed.length,
    failedBeans: failed, dSha256, details: coverage }, null, 2));
console.log(`[extract-state-machines] beans=${dDoc.beans.length} extracted=${okCount} failed=${failed.length} dSha256=${dSha256}`);
console.log(`[extract-state-machines] models -> ${OUT_DIR}/, coverage -> ${OUT_DIR}/coverage-report.json`);
if (failed.length) {
  for (const b of failed) console.log(`  FAILED: ${b}`);
  process.exit(1);
}
