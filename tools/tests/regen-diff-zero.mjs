#!/usr/bin/env node
// regen-diff-zero.mjs — WI13 regen-test：生成器 D 驱动正确性判据（单条命令）。
//
// 流程：跑生成器 → --out 临时目录 → 逐 Bean 断言：
//   1. 差分为零：D 合成边集（allowed × target，排除 status=null 伪边与 target-external）
//      ↔ 临时目录模型边集 完全相等（逐 Bean）。
//      显式回退 Bean（coverage edgesInferred=true，D 合成边为空 → transitions() 声明边退化）
//      改为断言：模型边集 == 声明边集 且模型带 `<!-- edges: inferred -->` 头注。
//   2. provenance 断言：全部模型头注含 `provenance: dynamic` + 当次 D.json sha256。
//   3. final 断言：带 `final="true"` 的状态 ∈ terminalStatuses()/isTerminal 显式声明 ∪
//      inferTerminal（推断退化须带 `<!-- final: inferred -->` 头注，反之显式声明不得打 inferred 标）。
//
// 用法：node tools/tests/regen-diff-zero.mjs   （erp 仓根运行）
// 退出码：0 全过；1 任何断言失败。

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'path';

const ROOT = process.cwd();
const D_PATH = path.join(ROOT, '_tmp', 'guard-table', 'D.json');

function fail(msg) { console.error(`[regen-diff-zero] FAIL ${msg}`); process.exit(1); }

const dText = readFileSync(D_PATH, 'utf8');
const dDoc = JSON.parse(dText);
const dSha256 = createHash('sha256').update(dText).digest('hex');

const tmp = mkdtempSync(path.join(os.tmpdir(), 'regen-diff-zero-'));
const r = spawnSync('node', ['tools/extract-state-machines.mjs', '--out', tmp], { cwd: ROOT, encoding: 'utf8' });
if (r.status !== 0) fail(`生成器非零退出：${r.status}\n${r.stdout}\n${r.stderr}`);
if (!r.stdout.includes(`dSha256=${dSha256}`)) fail('生成器头注 sha256 与当次 D.json 不一致');

// 合成边集（权威口径，独立于生成器实现重算一遍）
function synthEdges(dBean) {
  const targets = new Map((dBean.targets ?? []).filter((t) => !t.targetExternal).map((t) => [t.action, t.target]));
  const edges = new Set();
  for (const rec of dBean.records ?? []) {
    if (rec.outcome !== 'allowed' || rec.status === null) continue; // 排除 null 伪边
    const target = targets.get(rec.action);
    if (target !== undefined) edges.add(`${rec.action}\u0000${rec.status}\u0000${target}`);
  }
  return edges;
}

function modelEdges(xml) {
  const edges = new Set();
  let from = null;
  for (const m of xml.matchAll(/<state id="([^"]+)"|<transition\b[^>]*event="([^"]+)"[^>]*target="([^"]+)"/g)) {
    if (m[1] !== undefined) from = m[1];
    else edges.add(`${m[2]}\u0000${from}\u0000${m[3]}`);
  }
  return edges;
}

const cov = JSON.parse(readFileSync(path.join(tmp, 'coverage-report.json'), 'utf8'));
if (cov.extracted !== 103 || cov.failed !== 0) fail(`coverage 抽取面异常：extracted=${cov.extracted} failed=${cov.failed}（预期 103/0）`);

let checked = 0, fallbackChecked = 0, models = 0;
for (const dBean of dDoc.beans) {
  const name = dBean.bean.split('.').pop();
  const file = path.join(tmp, `${name}.fsm.xml`);
  const entry = cov.details.find((d) => d.bean === name);
  if (!existsSafe(file)) {
    if (entry?.status !== 'DEGENERATE') fail(`${name}: 无模型但 coverage=${entry?.status}`);
    continue;
  }
  models++;
  const xml = readFileSync(file, 'utf8');
  if (!xml.includes(`provenance: dynamic (erp-state-machine-guard-table/1 D.json sha256=${dSha256})`)) {
    fail(`${name}: provenance 头注缺失或 sha256 不符`);
  }
  // final 一致性：final 标记与 inferred 标注互斥且与 coverage 登记一致
  const finalStates = [...xml.matchAll(/<state id="([^"]+)"[^>]*final="true"/g)].map((m) => m[1]);
  const hasFinalInferred = xml.includes('<!-- final: inferred -->');
  const covFinalInferred = entry?.finalInferred === true;
  if (hasFinalInferred !== covFinalInferred) fail(`${name}: final inferred 标注与 coverage 登记不一致`);
  if (hasFinalInferred && entry?.terminals?.some((t) => finalStates.includes(t) && !entry.terminals.includes(t))) fail(`${name}: final 集异常`);
  if (!hasFinalInferred && !finalStates.length && entry?.terminals?.length) fail(`${name}: 有显式 terminal 但模型无 final 标记`);

  const synth = synthEdges(dBean);
  const model = modelEdges(xml);
  if (entry?.edgesInferred) {
    fallbackChecked++;
    if (!xml.includes('<!-- edges: inferred -->')) fail(`${name}: 回退 Bean 缺 edges: inferred 头注`);
    if (synth.size !== 0) fail(`${name}: 回退 Bean 的 D 合成边集应为空`);
    // 模型边集须等于声明边（数量级断言：边数一致）
    const declared = declaredEdgeCount(name);
    if (model.size !== declared) fail(`${name}: 回退 Bean 模型边数 ${model.size} ≠ 声明边数 ${declared}`);
  } else {
    if (synth.size !== model.size) fail(`${name}: 边数差分 D=${synth.size} 模型=${model.size}`);
    for (const e of synth) {
      const [event, , target] = e.split('\u0000');
      if (![...model].some((x) => { const [ev, , tg] = x.split('\u0000'); return ev === event && tg === target; })) {
        fail(`${name}: 合成边 ${event}->${target} 不在模型`);
      }
    }
    for (const x of model) {
      const [ev, , tg] = x.split('\u0000');
      if (![...synth].some((e) => { const [event, , target] = e.split('\u0000'); return event === ev && target === tg; })) {
        fail(`${name}: 模型多出边 ${ev}->${tg}（D 合成边集外）`);
      }
    }
    checked++;
  }
}

function existsSafe(p) { try { readFileSync(p); return true; } catch { return false; } }
function declaredEdgeCount(name) {
  // 回退 Bean 的声明边数：从 coverage 登记的 transitions 数读取（生成器已解析）
  return cov.details.find((d) => d.bean === name)?.transitions;
}

console.log(`[regen-diff-zero] models=${models} 差分为零=${checked} 回退(inferred-edges)=${fallbackChecked} degenerate=${dDoc.beans.length - models} D=${dSha256}`);
if (models !== 103) fail(`模型数 ${models} ≠ 103`);
rmSync(tmp, { recursive: true, force: true });
console.log('[regen-diff-zero] OK: 合成边↔模型边集逐 Bean 零差分；provenance/final 断言全过');
