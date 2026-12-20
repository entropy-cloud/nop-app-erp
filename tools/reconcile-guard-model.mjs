#!/usr/bin/env node
// reconcile-guard-model.mjs — WI13 双向对账：T（transitions() 声明边）↔ D（动态守卫表）差异清单。
//
// 权威口径：erp docs/architecture/state-machine-proof-check.md §6（D 章节）+ WI13 计划
// docs/plans/nop-platform-proof-completion/2026-12-20-wi13-reconcile-regen-plan.md。
//
// 三项算法（计划钉死）：
//   ① 声明-动态矛盾：T 声明 (a, f, *) 但 D(f, a) = denied。denied 记录的
//      errorCodeParams.expectedStatus 多态字符串（"A/B/C"）展开为 from 集合后对账，
//      报告中登记 f 是否落在展开集合内（归因辅助）。
//   ② 动态-声明缺口：D 合成边（allowed × target，排除 status=null 伪边、排除 target-external）
//      中 (a, f) 对不在 T 声明集合 → 缺口。
//   ③ target 对比：逐 action 对比 T.to 集合 vs D.targets 集合（双向差异）；
//      target-external 条目不参与对比，单列登记。
//
// 合成边口径（裁决②）：模型边集 = D 合成边（排除 from=null 伪边）为权威；
// T 仅作对账基准。null allowed 行归 initialStatuses 印证面，不参与②。
//
// 输出：_tmp/guard-table/reconcile-report.json + stdout 统计摘要。退出码恒 0（登记工具，非门）。
//
// 用法：node tools/reconcile-guard-model.mjs [--d _tmp/guard-table/D.json]

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'path';

// ---------- T 侧抽取（与生成器同构的源码机械解析） ----------

export function* walkJava(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'target' || e.name === 'node_modules' || e.name === '_dump' || e.name === '_tmp') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walkJava(p);
    else if (e.name.endsWith('.java') && p.includes('/main/java/')) yield p;
  }
}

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

/** 从 Bean 源码 transitions() 方法体抽取声明边（resolved）。from=null 行返回到 initialDeclarations，不入边集。 */
export function extractDeclaredTransitions(src, constIndex) {
  const ti = src.indexOf('List<TransitionDefinition> transitions()');
  const result = { edges: [], initialDeclarations: [], unresolved: [] };
  if (ti < 0) return result;
  const re = /new\s+TransitionDefinition\(\s*"([^"]+)"\s*,\s*([A-Za-z0-9_."]+|null)\s*,\s*([A-Za-z0-9_."]+|null)\s*(?:,\s*[a-zA-Z]+)?\s*\)/g;
  let m;
  while ((m = re.exec(src.slice(ti))) !== null) {
    const action = m[1];
    if (m[2] === 'null') {
      const to = resolveToken(m[3], constIndex);
      if (to === null) { result.unresolved.push(`${action}: ${m[3]}`); continue; }
      if (!result.initialDeclarations.includes(to)) result.initialDeclarations.push(to);
      continue;
    }
    const from = resolveToken(m[2], constIndex);
    const to = resolveToken(m[3], constIndex);
    if (from === null || to === null) { result.unresolved.push(`${action}: ${m[2]} / ${m[3]}`); continue; }
    result.edges.push({ action, from, to });
  }
  return result;
}

// ---------- D 侧合成 ----------

/** expectedStatus 多态字符串展开："A/B/C" -> ["A","B","C"]；单值/缺失 -> 单元素/空集。 */
export function expandExpectedStatus(expectedStatus) {
  if (expectedStatus == null) return [];
  return String(expectedStatus).split('/').map((s) => s.trim()).filter(Boolean);
}

/** D Bean → 合成边集（allowed × target；排除 status=null 伪边与 target-external）。 */
export function syntheticEdges(dBean) {
  const targetsByAction = new Map();
  const externals = [];
  for (const t of dBean.targets ?? []) {
    if (t.targetExternal) { externals.push({ action: t.action, reason: t.reason ?? null }); continue; }
    targetsByAction.set(t.action, t.target);
  }
  const edges = [];
  const seen = new Set();
  for (const r of dBean.records ?? []) {
    if (r.outcome !== 'allowed') continue;
    if (r.status === null) continue; // null 伪边：归 initialStatuses 印证面，不参与②
    const target = targetsByAction.get(r.action);
    if (target === undefined) continue; // 无静态 target（外部/D 未配对）——不合成
    const k = `${r.action}\u0000${r.status}\u0000${target}`;
    if (seen.has(k)) continue;
    seen.add(k);
    edges.push({ action: r.action, from: r.status, to: target });
  }
  return { edges, externals };
}

// ---------- 对账 ----------

/** 核心对账：dBeans（D.json beans 数组）× tBeans（{bean, file, declared} 数组）→ 报告对象。 */
export function reconcile(dBeans, tBeans) {
  const tByBean = new Map(tBeans.map((t) => [t.bean, t]));
  const report = {
    schema: 'guard-model-reconcile/1',
    beans: [],
    summary: null,
  };
  let contradictions = 0, gaps = 0, targetMismatches = 0, externals = 0;

  for (const dBean of dBeans) {
    const tBean = tByBean.get(dBean.bean);
    const entry = {
      bean: dBean.bean,
      declaredAvailable: !!tBean,
      contradictions: [], // ①
      gaps: [],           // ②
      targetDiff: [],     // ③
      targetExternal: [],
      unresolvedT: tBean?.declared?.unresolved ?? [],
    };

    if (tBean) {
      const tEdges = tBean.declared.edges;
      // D outcome 查找表：(status, action) -> record
      const dMap = new Map((dBean.records ?? []).map((r) => [`${r.status}\u0000${r.action}`, r]));
      const tPairSet = new Set(tEdges.map((e) => `${e.action}\u0000${e.from}`));
      const tToByAction = new Map();
      for (const e of tEdges) {
        if (!tToByAction.has(e.action)) tToByAction.set(e.action, new Set());
        tToByAction.get(e.action).add(e.to);
      }

      // ① 声明-动态矛盾
      for (const e of tEdges) {
        const rec = dMap.get(`${e.from}\u0000${e.action}`);
        if (rec && rec.outcome === 'denied') {
          const expanded = expandExpectedStatus(rec.errorCodeParams?.expectedStatus);
          entry.contradictions.push({
            action: e.action, from: e.from, declaredTo: e.to,
            errorCode: rec.errorCode ?? null,
            expectedStatusExpanded: expanded,
            fromInExpansion: expanded.includes(e.from),
          });
          contradictions++;
        }
      }

      // ② 动态-声明缺口（合成边 (a,f) ∉ T；target 对比归③）
      const { edges: synth, externals: ext } = syntheticEdges(dBean);
      for (const e of synth) {
        if (!tPairSet.has(`${e.action}\u0000${e.from}`)) {
          entry.gaps.push(e);
          gaps++;
        }
      }

      // ③ target 对比（逐 action；target-external 单列）
      entry.targetExternal = ext;
      externals += ext.length;
      const dTargetsByAction = new Map();
      for (const t of dBean.targets ?? []) {
        if (t.targetExternal) continue;
        if (!dTargetsByAction.has(t.action)) dTargetsByAction.set(t.action, new Set());
        dTargetsByAction.get(t.action).add(t.target);
      }
      const actions = new Set([...dTargetsByAction.keys(), ...tToByAction.keys()]);
      for (const a of [...actions].sort()) {
        const dSet = dTargetsByAction.get(a) ?? new Set();
        const tSet = tToByAction.get(a) ?? new Set();
        const dOnly = [...dSet].filter((x) => !tSet.has(x));
        const tOnly = [...tSet].filter((x) => !dSet.has(x));
        if (dOnly.length || tOnly.length) {
          entry.targetDiff.push({ action: a, dTargets: [...dSet].sort(), tTargets: [...tSet].sort(), dOnly, tOnly });
          targetMismatches++;
        }
      }
    }

    report.beans.push(entry);
  }

  report.summary = {
    beans: dBeans.length,
    contradictionCount: contradictions,
    gapCount: gaps,
    targetMismatchCount: targetMismatches,
    targetExternalCount: externals,
    declaredOnlyBeans: [...tByBean.keys()].filter((b) => !dBeans.some((d) => d.bean === b)),
  };
  return report;
}

// ---------- main ----------

const args = process.argv.slice(2);
const dIdx = args.indexOf('--d');
const D_PATH = dIdx >= 0 ? args[dIdx + 1] : '_tmp/guard-table/D.json';
const ROOT = process.cwd();

const dDoc = JSON.parse(readFileSync(path.join(ROOT, D_PATH), 'utf8'));
const constIndex = buildConstantIndex(ROOT);

const tBeans = [];
for (const f of walkJava(ROOT)) {
  if (!/StateMachine\.java$/.test(f)) continue;
  const src = readFileSync(f, 'utf8');
  const beanName = path.basename(f, '.java');
  const fqcn = dDoc.beans.find((b) => b.bean.endsWith(`.${beanName}`))?.bean ?? beanName;
  tBeans.push({ bean: fqcn, file: path.relative(ROOT, f), declared: extractDeclaredTransitions(src, constIndex) });
}

const report = reconcile(dDoc.beans, tBeans);
const outDir = path.join(ROOT, '_tmp', 'guard-table');
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, 'reconcile-report.json'), JSON.stringify(report, null, 1));

const s = report.summary;
console.log(`[reconcile-guard-model] beans=${s.beans} ①声明-动态矛盾=${s.contradictionCount} ②动态-声明缺口=${s.gapCount} ③target差异=${s.targetMismatchCount} target-external=${s.targetExternalCount}`);
for (const b of report.beans) {
  if (b.contradictions.length) for (const c of b.contradictions) console.log(`  ① ${b.bean} ${c.action} from=${c.from} declaredTo=${c.declaredTo} D=denied expected=${c.expectedStatusExpanded.join('/')} fromInExpansion=${c.fromInExpansion}`);
  if (b.gaps.length) for (const g of b.gaps) console.log(`  ② ${b.bean} ${g.action} ${g.from}→${g.to}`);
  if (b.targetDiff.length) for (const t of b.targetDiff) console.log(`  ③ ${b.bean} ${t.action} D-only=[${t.dOnly}] T-only=[${t.tOnly}]`);
  if (b.targetExternal.length) for (const e of b.targetExternal) console.log(`  target-external: ${b.bean}#${e.action} reason=${e.reason}`);
}
console.log(`[reconcile-guard-model] report -> ${path.join(D_PATH, '..', 'reconcile-report.json')}`);
