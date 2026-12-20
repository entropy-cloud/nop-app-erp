#!/usr/bin/env node
// check-state-machine-proofs.mjs — 状态机业务完备性一键校验（自包含零依赖入口，WI4 起为 glue）。
//
// WI4（kms roadmap nop-platform-proof-completion WI4）起，证明内核四段（xlang 解析器 /
// xml-loose / xdef 装载 / fsm 图核心）不再内嵌，改消费 tools/vendor/proof-kernel/ 的
// 字节一致 vendor 副本（`npm run check:proof-kernel-sync` 机械校验，不一致即失败）。
// 判定输出为 check-report-v1 四态（PASS / FAIL / NOT-APPLICABLE / VACUOUS-BY-CONSTRUCTION，
// 权威：kms docs/design/fsm-proof-toolchain.md §8）。
//
// 本文件保留 erp 特有面：XDEF_TEXT、方法白名单文件消费、CLI 参数、输出汇总、self-test。
// 表达式语义检查（S 组）与四态装配为 glue 逻辑，与 kms 入口 fsm-check.mjs 同构。
//
// 用法：
//   node tools/check-state-machine-proofs.mjs                  # 校验 state-machines/ 全部模型
//   node tools/check-state-machine-proofs.mjs <models-dir>     # 指定目录
//   node tools/check-state-machine-proofs.mjs --self-test      # 故障注入自检
// 退出码：0 全过；1 有 FAIL；2 用法/IO 错误。

import { parseExpression, parseProgram, walk } from './vendor/proof-kernel/xlang-expr-parser.mjs';
import { exhaustiveGraphChecks } from './vendor/proof-kernel/graph-proofs.mjs';
import { parseXmlLoose } from './vendor/proof-kernel/xml-loose.mjs';
import { loadXdsl } from './vendor/proof-kernel/xdsl-loader.mjs';
import { buildReport, renderReport } from './vendor/proof-kernel/report.mjs';

/** erp 侧 state-machine.xdef（与 nop-entropy jar 内一致性未核，见 WI4 计划 Deferred；对账时物化） */
export const XDEF_TEXT = "<?xml version=\"1.0\" encoding=\"UTF-8\" ?>\n<state-machine initial=\"!var-name\" stateProp=\"string\" ignoreUnknownTransition=\"!boolean=false\"\n               stateValueType=\"std-data-type\"\n               xdef:name=\"StateMachineModel\" messageTypeProp=\"string\">\n    <var name=\"!var-name\" type=\"generic-type\" displayName=\"string\" xdef:name=\"StateMachineVarModel\"\n         mandatory=\"!boolean=false\" xdef:unique-attr=\"name\">\n        <defaultExpr>xpl</defaultExpr>\n    </var>\n    <xdef:define xdef:name=\"StateModel\" id=\"!var-name\" displayName=\"string\" stateValue=\"#any\"\n                 initial=\"var-name\" final=\"!boolean=false\"\n                 onDone=\"var-name\" onError=\"var-name\">\n        <description>string</description>\n        <entry>csv-set</entry>\n        <exit>csv-set</exit>\n        <activities>csv-set</activities>\n        <transition xdef:name=\"StateTransitionModel\" id=\"!var-name\" xdef:unique-attr=\"id\" event=\"!string\"\n                    in=\"string\" target=\"var-name\" internal=\"!boolean=false\" actions=\"csv-set\">\n            <description>string</description>\n            <when>xpl-predicate</when>\n            <invoke>xpl</invoke>\n        </transition>\n        <state id=\"!var-name\" xdef:unique-attr=\"id\" xdef:ref=\"StateModel\"/>\n        <meta>xjson-map</meta>\n        <on-entry>xpl</on-entry>\n        <on-exit>xpl</on-exit>\n        <handle-error>xpl-fn:(err,ctx)=>boolean</handle-error>\n    </xdef:define>\n    <state id=\"!var-name\" xdef:unique-attr=\"id\" xdef:ref=\"StateModel\"/>\n    <on-entry>xpl</on-entry>\n    <on-exit>xpl</on-exit>\n    <handle-error>xpl-fn:(err,ctx)=>boolean</handle-error>\n    <meta>xjson-map</meta>\n    <invoke-action>xpl-fn:(action)=>any</invoke-action>\n    <message-type-getter>xpl-fn:(message)=>string</message-type-getter>\n</state-machine>";

const BUILTIN_SCOPE_VARS = new Set(['ctx', 'this', 'entity', 'msg', 'err']);
// 内置白名单 = 白名单文件缺失时的降级集（现状口径，含 submit）
const WHITELIST_METHODS = new Set([
  'log', 'send', 'notify', 'audit', 'submit', 'recordError', 'isBlacklisted', 'fraudScore',
  'approveReopen', 'calcLimit', 'assignReviewer', 'start', 'startDelinquency', 'escalate',
  'resumeCycle', 'pauseCycle', 'holdAllTx', 'writeOff', 'dispatch', 'revoke', 'reportRecovery',
]);
const BOOL_OPS = new Set(['==', '!=', '===', '!==', '<', '>', '<=', '>=', '&&', '||']);

function isBoolTyped(node) {
  if (node.type === 'binary') return BOOL_OPS.has(node.op);
  if (node.type === 'unary') return node.op === '!';
  if (node.type === 'call') return true; // 白名单方法假定返回布尔（守卫习惯）；白名单本身由 S3 管
  if (node.type === 'ident' || node.type === 'member') return true; // 布尔型字段/变量
  return false; // 裸算术/字符串/数字不是合法守卫
}

function checkExpressionSemantics(node, where, scopeVars, stateIds, findings, whitelist) {
  walk(node, (n) => {
    if (n.type === 'ident' && !scopeVars.has(n.name)) {
      findings.push(`${where}: 未声明标识符 "${n.name}"`);
    }
    if (n.type === 'call') {
      const base = n.callee;
      if (base.type === 'member' || n.method) {
        // obj.method(...) 形式：宿主须是声明 var，方法名白名单
        const hostName = base.type === 'member' && base.object.type === 'ident'
          ? base.object.name
          : base.type === 'ident' ? base.name : null;
        const methodName = n.method ?? (base.type === 'member' ? base.prop : base.name);
        if (hostName !== null && !scopeVars.has(hostName) && !BUILTIN_SCOPE_VARS.has(hostName)) {
          findings.push(`${where}: 方法调用的宿主 "${hostName}" 未声明`);
        }
        if (methodName && !whitelist.has(methodName)) {
          findings.push(`${where}: 非白名单方法 .${methodName}()`);
        }
      } else if (base.type === 'ident' && !whitelist.has(base.name)) {
        findings.push(`${where}: 非白名单全局函数 ${base.name}()`);
      }
    }
    if (n.type === 'assign') {
      const root = n.target.split('.')[0];
      if (!scopeVars.has(root)) findings.push(`${where}: 赋值目标 "${root}" 未声明`);
    }
    if (n.type === 'binary' && (n.op === '==' || n.op === '===') && stateIds.size) {
      // statusVar == 'SOME_STATE' 字面量必须命中已声明状态 id（拦截打错状态名）
      const strLit = n.left.type === 'str' ? n.left : n.right.type === 'str' ? n.right : null;
      if (strLit && !stateIds.has(strLit.value)) {
        findings.push(`${where}: 字符串字面量 "${strLit.value}" 不是已声明状态 id`);
      }
    }
  });
}

const GRAPH_ASSUMPTIONS = ['图经 fsm-proof-toolchain §6 归一化（全部声明迁移进入图，嵌套迁移不遗漏）'];

/** 推断 final 依赖改标：P2/P3/P4 的 PASS 改标 VACUOUS-BY-CONSTRUCTION(inferred-final)。
 *  真实 FAIL 保持 FAIL——基线判定是真实结构结论，不因四态化消失（WI4 计划钉死）。 */
function convertInferredFinal(judgments, inferredFinal) {
  if (!inferredFinal) return judgments;
  return judgments.map((j) => {
    if (['P2 无死锁', 'P3 终态封闭', 'P4 无困局（可终结）'].includes(j.id) && j.verdict === 'PASS') {
      return {
        ...j,
        verdict: 'VACUOUS-BY-CONSTRUCTION',
        reason: 'inferred-final',
        approx: 'under',
        message: 'PASS 依赖推断 final（无出边），降为 under 近似；推断依赖已标注',
      };
    }
    return j;
  });
}

export function verifyModel(data, modelName, opts = {}) {
  const findings = [];
  const structural = { checks: [], failed: 0, passed: 0 };
  // 方法白名单（WI4 Phase 2）：默认已由 CLI 加载 tools/state-machine-methods.whitelist；
  // 缺文件按现状内置集降级并 WARN。opts.whitelist 可显式传入（Set 或数组）。
  const whitelist = opts.whitelist
    ? (opts.whitelist instanceof Set ? opts.whitelist : new Set(opts.whitelist))
    : (globalThis.__FSM_METHOD_WHITELIST ?? WHITELIST_METHODS);
  // 判定面（check-report-v1）：四态显式判定，structural 由其派生（兼容 {checks,failed,passed}）
  const reportChecks = [];
  const pushCheck = (c) => {
    reportChecks.push(c);
    const ok = c.verdict === 'PASS' || c.verdict === 'NOT-APPLICABLE' || c.verdict === 'VACUOUS-BY-CONSTRUCTION';
    structural.checks.push({
      name: c.id,
      ok,
      detail: c.witness ?? c.reason ?? c.message ?? '',
      model: modelName,
    });
    ok ? structural.passed++ : structural.failed++;
  };

  const states = data.state ?? {};
  const stateIds = new Set(Object.keys(states));
  const initial = data.initial;
  const scopeVars = new Set(['ctx', 'this', 'entity', 'msg', 'err']);
  if (process.env.FSM_DEBUG) console.error('DBG vars:', JSON.stringify(data.vars ?? null));
  const rawVars = data.var ?? data.vars ?? {};
  if (Array.isArray(rawVars)) rawVars.forEach((v) => scopeVars.add(v.name));
  else for (const [name, v] of Object.entries(rawVars)) scopeVars.add(v?.name ?? name);

  // C0 / C0b / P 组统一由 vendor graph-proofs 显式四态判定产出（见下方 exhaustiveGraphChecks）
  pushCheck({
    id: 'C0s stateValueType 已声明',
    verdict: data.stateValueType ? 'PASS' : 'FAIL',
    approx: 'exact',
    polarity: 'safety',
    message: data.stateValueType ?? '',
    assumptions: ['stateValueType 由调用方 xdef 声明钉死'],
  });

  // ---- 表达式解析 + 语义检查（S 组）----
  const exprFields = [];
  for (const [sid, st] of Object.entries(states)) {
    for (const t of Object.values(st.transition ?? {})) {
      if (t.when !== undefined) exprFields.push({ where: `${sid}#${t.id}.when`, expr: t.when, kind: 'predicate' });
      if (t.invoke !== undefined) exprFields.push({ where: `${sid}#${t.id}.invoke`, expr: t.invoke, kind: 'action' });
    }
    for (const f of ['entry', 'exit', 'onEntry', 'onExit']) {
      if (st[f] !== undefined) exprFields.push({ where: `${sid}.${f}`, expr: st[f], kind: 'action' });
    }
  }
  for (const { where, expr, kind } of exprFields) {
    try {
      const ast = kind === 'predicate' ? parseExpression(String(expr)) : parseProgram(String(expr));
      checkExpressionSemantics(ast, where, scopeVars, stateIds, findings, whitelist);
      if (kind === 'predicate' && !isBoolTyped(ast)) {
        findings.push(`${where}: 守卫必须是布尔型表达式（比较/逻辑运算），得到 ${ast.type}`);
      }
    } catch (e) {
      findings.push(`${where}: 表达式解析失败 — ${e.message}`);
    }
  }
  // S 组：无表达式 → NOT-APPLICABLE(no-expressions)，不记 PASS
  if (!exprFields.length) {
    pushCheck({
      id: 'S 表达式解析+语义（AST 级）',
      verdict: 'NOT-APPLICABLE',
      reason: 'no-expressions',
      polarity: 'safety',
      message: '',
    });
  } else {
    pushCheck({
      id: 'S 表达式解析+语义（AST 级）',
      verdict: findings.length === 0 ? 'PASS' : 'FAIL',
      approx: 'exact',
      polarity: 'safety',
      message: findings.slice(0, 6).join('; '),
      assumptions: ['表达式经 xlang-expr-parser 真实 AST 解析（受限子集）', '方法白名单由调用方配置钉死'],
    });
  }

  // ---- 结构性质（P 组，穷举）——vendor graph-proofs 显式四态判定 ----
  const edges = [];
  for (const [sid, st] of Object.entries(states)) {
    for (const t of Object.values(st.transition ?? {})) {
      edges.push({ from: sid, id: t.id, event: t.event, target: t.target });
    }
  }
  const graphJudgments = exhaustiveGraphChecks({
    id: modelName,
    states: stateIds,
    initial,
    finals: new Set([...stateIds].filter((s) => states[s].final === true)),
    edges,
    hasGuard: (e) => {
      const st = states[e.from];
      const t = Object.values(st?.transition ?? {}).find((x) => x.id === e.id);
      return !!(t && t.when !== undefined);
    },
  });
  for (const j of convertInferredFinal(graphJudgments, opts.inferredFinal)) pushCheck(j);

  return {
    findings,
    structural,
    checks: reportChecks,
    stats: { states: stateIds.size, transitions: edges.length },
  };
}

// ---------------- self-test（故障注入：注入缺陷必须被精确抓出） ----------------
function selfTest() {
  const assert = (cond, msg) => { if (!cond) { console.error(`[self-test] FAIL ${msg}`); process.exitCode = 1; } };
  const green = {
    initial: 'a', stateValueType: 'string',
    vars: [{ name: 'ctx', type: 'Ctx' }],
    state: {
      a: { transition: { t1: { id: 't1', event: 'go', target: 'b', when: 'ctx.ok == true', internal: false } } },
      b: { final: true },
    },
  };
  const g = verifyModel(green, 'selftest-green');
  assert(g.structural.failed === 0 && g.findings.length === 0, '绿色模型应全过: ' + JSON.stringify(g));
  const broken = {
    initial: 'a', stateValueType: 'string',
    vars: [{ name: 'ctx', type: 'Ctx' }],
    state: {
      a: { transition: { t1: { id: 't1', event: 'go', target: 'b', when: 'ctx.ok + 1', internal: false } } },
      b: { final: false },
      c: { final: false },
    },
  };
  const b = verifyModel(broken, 'selftest-broken');
  assert(b.structural.failed >= 2, '死锁+不可达应被抓: ' + JSON.stringify(b.structural.checks));
  assert(b.findings.some((f) => f.includes('布尔型')), '守卫非布尔应被抓');
  const idents = {
    initial: 'a', stateValueType: 'string',
    vars: [{ name: 'ctx', type: 'Ctx' }],
    state: {
      a: { transition: { t1: { id: 't1', event: 'go', target: 'a', when: "ghost == 'a'", internal: false } } },
    },
  };
  const i = verifyModel(idents, 'selftest-idents');
  assert(i.findings.some((f) => f.includes('ghost')), '未声明标识符应被抓');
  console.log('[check-state-machine-proofs] self-test: OK');
}

// ---------------- CLI ----------------
const args = process.argv.slice(2);
if (args.includes('--self-test')) { selfTest(); process.exit(process.exitCode ?? 0); }
// --report <path>：追加写出机器可读 JSON（additive，WI-F7 Phase 2）；value 必须显式消费并从
// 位置参数集合排除（否则路径会被误当 models-dir）。未知 flag 的静默忽略行为保持不变。
let reportPath = null;
const modelDirs = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--report') {
    if (i + 1 >= args.length) {
      console.error('[check-state-machine-proofs] --report requires a path argument');
      process.exit(2);
    }
    reportPath = args[++i];
    continue;
  }
  if (!args[i].startsWith('--')) modelDirs.push(args[i]);
}
if (!modelDirs.length) modelDirs.push('state-machines');
const { readdir, readFile, writeFile } = await import('fs/promises');
import path from 'path';
import { fileURLToPath } from 'url';

// 加载方法白名单文件（WI4 Phase 2 统一口径：与 kms fsm-check --methods 消费同一文件；
// 缺文件按现状内置集降级并 WARN）
{
  const toolsDir = path.dirname(fileURLToPath(import.meta.url));
  const wlPath = path.join(toolsDir, 'state-machine-methods.whitelist');
  try {
    const text = await readFile(wlPath, 'utf8');
    const set = new Set(
      text.split(/\r?\n/).map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean),
    );
    if (!set.size) throw new Error('empty whitelist');
    globalThis.__FSM_METHOD_WHITELIST = set;
  } catch (e) {
    console.error(`[check-state-machine-proofs] WARN: 白名单文件缺失/无效（${wlPath}: ${e.message}），降级为内置白名单集`);
  }
}

let files = [];
for (const dir of modelDirs) {
  try {
    const found = (await readdir(dir)).filter((f) => f.endsWith('.fsm.xml')).sort();
    if (!found.length) console.error(`[check-state-machine-proofs] no *.fsm.xml under "${dir}" (skipped)`);
    files.push(...found.map((f) => path.join(dir, f)));
  } catch (e) {
    console.error(`[check-state-machine-proofs] cannot read "${dir}": ${e.message}`);
    process.exit(2);
  }
}

let failed = 0;
let loadFailures = 0;
const modelReports = [];
const reportModels = [];
const reportSummary = { total: 0, pass: 0, fail: 0, na: 0, vacuous: 0, loadFailures: 0 };
for (const f of files) {
  const xml = await readFile(f, 'utf8');
  let data;
  try {
    const r = loadXdsl(XDEF_TEXT, xml);
    if (r.report.errors.length) {
      console.error(`\n== ${f} — xdef 装载失败`);
      for (const e of r.report.errors) console.error('  ' + e);
      loadFailures += r.report.errors.length;
      continue;
    }
    data = r.data;
  } catch (e) {
    console.error(`\n== ${f} — 解析失败: ${e.message}`);
    loadFailures++;
    continue;
  }
  const inferredFinal = xml.includes('<!-- final: inferred -->');
  const { structural, checks, stats } = verifyModel(data, f, { inferredFinal });
  const report = buildReport({ domain: 'check-state-machine-proofs', models: [{ model: f, checks }] });
  modelReports.push({ report, stats });
  failed += report.summary.fail;
  reportModels.push({
    file: f,
    bean: path.basename(f).replace(/\.fsm\.xml$/, ''),
    states: stats.states,
    transitions: stats.transitions,
    checks: checks.map((c) => ({
      id: c.id,
      label: c.id,
      status: c.verdict,
      detail: c.witness ?? c.message ?? c.reason ?? '',
    })),
  });
  reportSummary.total++;
  for (const c of checks) {
    if (c.verdict === 'PASS') reportSummary.pass++;
    else if (c.verdict === 'FAIL') reportSummary.fail++;
    else if (c.verdict === 'NOT-APPLICABLE') reportSummary.na++;
    else reportSummary.vacuous++;
  }
  void structural;
}
if (reportPath !== null) {
  // 机器可读投影面（check-report-v1 四态透传，确定性排序、无时间戳）。
  // 注意：写 --report 不改变缺省 stdout 与退出码语义；proof FAIL 基线下退出码仍为 1。
  reportSummary.loadFailures = loadFailures;
  const reportJson = {
    _generated: 'DO NOT EDIT — 生成物（tools/check-state-machine-proofs.mjs --report），手编辑将被重跑覆盖。再生成：npm run check:flow-report',
    models: reportModels,
    summary: reportSummary,
  };
  try {
    await writeFile(reportPath, JSON.stringify(reportJson, null, 2) + '\n', 'utf8');
    console.error(`[check-state-machine-proofs] report written: ${reportPath}`);
  } catch (e) {
    console.error(`[check-state-machine-proofs] cannot write report "${reportPath}": ${e.message}`);
    process.exit(2);
  }
}
for (const { report, stats } of modelReports) {
  console.log(renderReport(report, {
    totalLine: false,
    extraLines: () => [`states=${stats.states} transitions=${stats.transitions}`],
  }));
}
console.log(`\n[check-state-machine-proofs] models=${files.length} failed=${failed + loadFailures}`);
process.exit(failed + loadFailures ? 1 : 0);
