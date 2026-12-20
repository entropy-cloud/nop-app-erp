#!/usr/bin/env node
// extract-state-machines.mjs — 从 Erp*StateMachine.java 机械抽取状态机模型，生成 .fsm.xml。
//
// 输入：全仓 main/java 下 *StateMachine.java（105 个实体级 Bean）。
// 抽取：
//   - transitions() 中的 new TransitionDefinition(action, fromConst, toConst)
//   - 常量解析：ConstClass.NAME -> 常量接口文件中的 "VALUE"（同模块递归查找）
//   - initialStatuses()（有则用；无则推断：无入边的状态）
//   - isTerminal 中的常量（有则用；无则推断：无出边的目标态）
// 输出：
//   - state-machines/generated/<BeanName>.fsm.xml
//   - state-machines/generated/coverage-report.json（抽取成功/失败清单与原因）
//
// 失败即登记（不静默跳过）：无法解析 transitions()、常量无法解析、空迁移表。
// 用法：node tools/extract-state-machines.mjs [--out state-machines/generated]
// 退出码：0 全部抽取成功；1 存在失败项。

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'path';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT_DIR = outIdx >= 0 ? args[outIdx + 1] : 'state-machines/generated';
const ROOT = path.join(path.dirname(fileURLToPath0()), '..');

function fileURLToPath0() {
  // 本文件位于 tools/，仓库根为上一级
  return path.join(process.cwd(), 'tools', 'x');
}

const selfPath = path.join(process.cwd(), 'tools', 'extract-state-machines.mjs');

function* walkJava(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'target' || e.name === 'node_modules' || e.name === '_dump' || e.name === '_tmp') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walkJava(p);
    else if (e.name.endsWith('.java') && p.includes('/main/java/')) yield p;
  }
}

function findJavaRoots(root) {
  // 全仓扫描：常量可能位于任意模块（-dao/-api/-service），不做模块层级假设
  return [root];
}

// 常量索引：扫描全部 main/java 下的常量定义（interface/class 中的 String NAME = "VALUE"）
function buildConstantIndex(javaRoots) {
  const index = new Map(); // "ClassName.NAME" -> "VALUE"（class 限定的全局索引：NAME -> 值 兜底）
  const byName = new Map();
  for (const root of javaRoots) {
    for (const f of walkJava(root)) {
      if (!/DocStatus|Constants|Status\.java$/.test(f) && !f.endsWith('Status.java')) {
        // 常量可能在 Constants/DocStatus 类中；为稳妥仍扫描小文件
        try {
          const st = readFileSync(f, 'utf8');
          if (st.length > 200000) continue;
        } catch { continue; }
      }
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
  }
  return { index, byName };
}

function resolveToken(token, constIndex) {
  token = token.trim();
  if (token.startsWith('"')) return token.slice(1, -1);
  if (constIndex.index.has(token)) return constIndex.index.get(token);
  if (token.includes('.')) {
    const name = token.split('.').pop();
    if (constIndex.byName.has(name)) return constIndex.byName.get(name);
  }
  return null;
}

function extractBean(file, constIndex) {
  const src = readFileSync(file, 'utf8');
  const beanName = path.basename(file, '.java');
  const result = { beanName, file, transitions: [], initialStatuses: [], terminals: [], failures: [] };

  // transitions() 块
  const ti = src.indexOf('List<TransitionDefinition> transitions()');
  if (ti < 0) { result.failures.push('no transitions() metadata'); return result; }
  const block = src.slice(ti);
  const re = /new\s+TransitionDefinition\(\s*"([^"]+)"\s*,\s*([A-Za-z0-9_."]+|null)\s*,\s*([A-Za-z0-9_."]+|null)\s*(?:,\s*[a-zA-Z]+)?\s*\)/g;
  let m;
  while ((m = re.exec(block)) !== null) {
    const event = m[1];
    if (m[2] === 'null') {
      // from=null：实体初始创建即进入 to 态（初始进入语义），等价于 initial 声明
      const to = resolveToken(m[3], constIndex);
      if (to === null) { result.failures.push(`unresolved constant in ${event}: ${m[3]}`); continue; }
      if (!result.initialStatuses.includes(to)) result.initialStatuses.push(to);
      continue;
    }
    const from = resolveToken(m[2], constIndex);
    const to = resolveToken(m[3], constIndex);
    if (from === null || to === null) {
      result.failures.push(`unresolved constant in ${event}: ${m[2]} / ${m[3]}`);
      continue;
    }
    result.transitions.push({ event, from, to });
  }
  if (!result.transitions.length) {
    // 退化 Bean：transitions() 返回空列表是有意的业务形态（逻辑删除/mutation 承载迁移语义，
    // 见 Ast/Hr Bean 注释），登记 DEGENERATE 而非失败
    result.degenerate = /emptyList|new ArrayList<>\(\)/.test(src.slice(ti, ti + 300));
    if (result.degenerate) return result;
    result.failures.push('no transitions extracted');
  }

  // initialStatuses()
  const ii = src.indexOf('initialStatuses()');
  if (ii >= 0) {
    const ib = src.slice(ii, ii + 600);
    const cre = /([A-Za-z][A-Za-z0-9_.]*\.[A-Z][A-Z0-9_]+)|"([A-Z_]+)"/g;
    let cm;
    while ((cm = cre.exec(ib)) !== null) {
      const v = cm[1] ? resolveToken(cm[1], constIndex) : cm[2];
      if (v) result.initialStatuses.push(v);
    }
    // 截断到方法末尾附近（第一个分号或 List.of/Arrays.asList 结束）
  }

  // isTerminal 常量
  const term_i = src.indexOf('public boolean isTerminal');
  if (term_i >= 0) {
    const tb = src.slice(term_i, term_i + 1200);
    const cre = /([A-Za-z][A-Za-z0-9_.]*\.[A-Z][A-Z0-9_]+)|"([A-Z_]+)"/g;
    let cm;
    while ((cm = cre.exec(tb)) !== null) {
      const v = cm[1] ? resolveToken(cm[1], constIndex) : cm[2];
      if (v && !result.terminals.includes(v)) result.terminals.push(v);
    }
  }
  return result;
}

function toFsmXml(bean) {
  // 去重完全相同的边（部分 Bean 的 cancel/retry 在多源态下会生成同 (from,event,target) 重复项）
  const seen = new Set();
  bean.transitions = bean.transitions.filter((t) => {
    const k = `${t.from}\u0000${t.event}\u0000${t.to}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const states = new Set();
  for (const t of bean.transitions) { states.add(t.from); states.add(t.to); }
  const initials = bean.initialStatuses.length ? bean.initialStatuses : inferInitial(bean);
  const initial = initials[0] ?? [...states][0];
  const outFrom = new Set(bean.transitions.map((t) => t.from));
  // final 只标记"无出边"的状态；isTerminal 但有出边者 = 可逆终态（annotation，不作 final 强断言）
  const terminals = inferTerminal(bean);
  const reversible = bean.terminals.filter((s) => outFrom.has(s));
  const lines = [];
  lines.push('<?xml version="1.0" encoding="UTF-8" ?>');
  lines.push(`<!-- 机械抽取自 ${bean.beanName}.transitions()（tools/extract-state-machines.mjs）；人工修订请在编辑后重跑校验 -->`);
  lines.push(`<state-machine initial="${initial}" stateProp="docStatus" stateValueType="string">`);
  for (const s of [...states].sort()) {
    const isFinal = terminals.includes(s);
    const isInitial = initials.includes(s);
    const desc = [];
    if (isInitial) desc.push('初始状态');
    if (isFinal) desc.push('终态');
    if (s) lines.push(`  <state id="${s}"${isFinal ? ' final="true"' : ''}>${desc.length ? `<description>${desc.join('；')}</description>` : ''}</state>`);
  }
  for (const t of bean.transitions) {
    const id = `${snake(t.event)}_${snake(t.from)}_to_${snake(t.to)}`;
    lines.push(`  <transition id="${id}" event="${t.event}" target="${t.to}"/>`.replace(
      /<transition ([^/]+)\/>/, (mm) => {
        // from 由所在 state 承载；迁移必须归属 from 状态的元素内
        return `<transition ${mm.slice(12)}`;
      }));
  }
  lines.push('</state-machine>');
  // 注意：statemachine.xdef 的迁移嵌套在所属 state 元素内；上面平铺不合法。
  // 改为按 from 分组生成：
  const byFrom = new Map();
  for (const t of bean.transitions) {
    if (!byFrom.has(t.from)) byFrom.set(t.from, []);
    byFrom.get(t.from).push(t);
  }
  const out = [];
  out.push('<?xml version="1.0" encoding="UTF-8" ?>');
  out.push(`<!-- 机械抽取自 ${bean.beanName}.transitions()（tools/extract-state-machines.mjs）；人工修订后请重跑校验 -->`);
  // WI4 打标约定（kms fsm-check 消费）：final/initial 为机械推断（非 isTerminal/initialStatuses
  // 显式声明）时，追加注释头标 provenance。检查器对带 `<!-- final: inferred -->` 的模型把
  // 依赖推断 final 的 P2/P3/P4 PASS 改标 VACUOUS-BY-CONSTRUCTION(inferred-final)。
  if (terminals.length) out.push('<!-- final: inferred -->');
  if (!bean.initialStatuses.length) out.push('<!-- initial: inferred -->');
  out.push(`<state-machine initial="${initial}" stateProp="docStatus" stateValueType="string">`);
  for (const s of [...states].sort()) {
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

function inferInitial(bean) {
  const incoming = new Set(bean.transitions.map((t) => t.to));
  const noIn = [...new Set(bean.transitions.map((t) => t.from))].filter((s) => !incoming.has(s));
  return noIn;
}
function inferTerminal(bean) {
  const hasOut = new Set(bean.transitions.map((t) => t.from));
  return [...new Set(bean.transitions.map((t) => t.to))].filter((s) => !hasOut.has(s));
}
function snake(s) { return s.replace(/-/g, '_'); }

// ---------------- main ----------------
const repoRoot = process.cwd();
const javaRoots = findJavaRoots(repoRoot);
const constIndex = buildConstantIndex(javaRoots);

const beans = [];
const failed = [];
for (const root of javaRoots) {
  for (const f of walkJava(root)) if (/StateMachine\.java$/.test(f)) beans.push(f);
}
mkdirSync(OUT_DIR, { recursive: true });

let okCount = 0;
const coverage = [];
for (const f of beans.sort()) {
  const bean = extractBean(f, constIndex);
  const rel = path.relative(repoRoot, f);
  if (bean.degenerate) {
    coverage.push({ bean: bean.beanName, file: rel, status: 'DEGENERATE',
      note: 'transitions() 为空列表（业务迁移语义由逻辑删除/mutation 承载），空模型即正确表达' });
    continue;
  }
  if (bean.failures.length || !bean.transitions.length) {
    failed.push(bean.beanName);
    coverage.push({ bean: bean.beanName, file: rel, status: 'EXTRACT_FAILED', reasons: bean.failures });
    continue;
  }
  const xml = toFsmXml(bean);
  writeFileSync(path.join(OUT_DIR, `${bean.beanName}.fsm.xml`), xml);
  okCount++;
  coverage.push({ bean: bean.beanName, file: rel, status: 'OK',
    states: new Set(bean.transitions.flatMap((t) => [t.from, t.to])).size,
    transitions: bean.transitions.length,
    initial: bean.initialStatuses.length ? bean.initialStatuses : inferInitial(bean),
    terminals: bean.terminals.length ? bean.terminals : inferTerminal(bean) });
}

writeFileSync(path.join(OUT_DIR, 'coverage-report.json'),
  JSON.stringify({ total: beans.length, extracted: okCount, failed: failed.length,
    failedBeans: failed, details: coverage }, null, 2));
console.log(`[extract-state-machines] beans=${beans.length} extracted=${okCount} failed=${failed.length}`);
console.log(`[extract-state-machines] models -> ${OUT_DIR}/, coverage -> ${OUT_DIR}/coverage-report.json`);
if (failed.length) {
  for (const b of failed) console.log(`  FAILED: ${b}`);
  process.exit(1);
}
