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

/** erp 侧 state-machine.xdef 手工同步副本（WI16, 2026-12-21）：本常量为
 * nop-entropy `nop-kernel/nop-xdefs/src/main/resources/_vfs/nop/schema/biz/state-machine.xdef`
 * 在 entropy @681773a20 工作区版本（WI16 valueSet 属性 + 权威注释修订后）的逐字转义副本
 * （机械转义生成，非手抄）。同步后仍属"手工副本"：entropy 上游再变更时必须重新同步，
 * 否则本检查器对新属性静默失明。无运行时"一致性未核"豁免语义：对账以本头注指纹为准。 */
export const XDEF_TEXT = "<?xml version=\"1.0\" encoding=\"UTF-8\" ?>\n\n<!--\n与XState库的概念基本保持一致。为了简化设计，只支持单一状态表示，不支持并行状态和历史状态。这样状态信息可以作为一个字段存放到数据库中。\n@initial 初始状态的id\n@stateProp 实体上的状态属性名\n@ignoreUnknownTransition 权威语义（钉死）：true 时，当前状态下没有任何迁移匹配收到的事件，\nStateMachine.doTransit 静默吞没该事件（状态不变）；false 时抛出\nERR_FSM_STATE_NO_TRANSITION_FOR_EVENT。该语义的证明工具链消费契约（E1 守卫完全/E2 死迁移\n在吞没配置下的降级分型）与 nop-app-kms 仓 docs/design/fsm-proof-toolchain.md §6 互引一致，\n两处任一变更必须同步复核另一处。\n-->\n<state-machine initial=\"!var-name\" stateProp=\"string\" ignoreUnknownTransition=\"!boolean=false\"\n               stateValueType=\"std-data-type\"\n               xdef:name=\"StateMachineModel\" xdef:bean-package=\"io.nop.fsm.model\" messageTypeProp=\"string\"\n               x:schema=\"/nop/schema/xdef.xdef\" xmlns:x=\"/nop/schema/xdsl.xdef\" xmlns:xdef=\"/nop/schema/xdef.xdef\"\n>\n    <!-- IEvalScope中可以访问的变量。\n         值集声明约定（WI16 钉死）：可选属性 valueSet（csv-set，逗号分隔字面量集合）为该变量\n         声明有限值集。装载后形态为 Set<String>（StateMachineVarModel.getValueSet()），\n         证明工具链（domain-resolver）按此形态把变量识别为有限枚举域并参与守卫可判定性枚举；\n         fsm 运行时本身不做值集校验（运行时校验如需要，另行立项）。不使用 std-domain enum\n         改写 type：enum 域的选项集在 xdef 层静态钉死，无法表达逐实例（逐模型文件）的选项集。\n         守卫字面量反推值集不权威，工具链禁用。 -->\n    <var name=\"!var-name\" type=\"generic-type\" displayName=\"string\" xdef:name=\"StateMachineVarModel\"\n         valueSet=\"csv-set\" mandatory=\"!boolean=false\" xdef:unique-attr=\"name\">\n        <defaultExpr>xpl</defaultExpr>\n        <schema xdef:ref=\"../schema/schema.xdef\"/>\n    </var>\n\n    <!--\n       @id 为了简化设计，状态的id在整个状态机内部唯一，即子状态的id也不能和父状态id重复。\n       @stateValue state的id为字符串形式，但是保存到数据库中的实体状态字段可能是整数值，通过stateValue可以指定对应的保存到数据库中的值。\n       @initial 当状态为复合状态，具有嵌套结构时，initial指定初始进入的子状态的id\n       @final 是否为结束状态。如果是，则进入此状态会导致子状态机退出。\n       @onDone 子状态机成功执行完毕后会触发跳转，这里指定跳转到的目标状态\n       @onError 子状态执过程中出现异常时，父状态机可以捕获异常，跳转到指定状态\n       -->\n    <xdef:define xdef:name=\"StateModel\" id=\"!var-name\" displayName=\"string\" stateValue=\"#any\"\n                 initial=\"var-name\" final=\"!boolean=false\"\n                 onDone=\"var-name\" onError=\"var-name\">\n        <description>string</description>\n\n        <!--\n        进入本状态时执行的action的列表\n        -->\n        <entry>csv-set</entry>\n\n        <!--\n        退出本状态时执行的action的列表\n        -->\n        <exit>csv-set</exit>\n\n        <!--\n        进入state时启动activity，离开state时停止activity\n        -->\n        <activities>csv-set</activities>\n\n        <!--\n            XPL域选用规则（本模型统一约定）：\n            - xpl-predicate：布尔守卫表达式，无参数，从IEvalScope读状态机变量。编译到IEvalPredicate\n              （FilterBeanExpressionCompiler），可降级为结构化filter bean，保持守卫可分析/可翻译。用于 when。\n            - xpl：无值动作（语句序列），编译到IEvalAction。用于 invoke、on-entry、on-exit。\n            - xpl-fn:(参数)=>返回类型：带签名函数，编译到IEvalFunction，按声明签名注入实参。\n              用于 handle-error、invoke-action、message-type-getter 等需要参数的回调。\n            不要把三者混用：守卫统一为xpl-fn会失去谓词的结构化编译路径；无参动作写xpl-fn是纯仪式。\n\n            @event 事件的名称。规定了如下特殊的名称：always表示自动触发，不需要收到事件。 *表示任意事件都导致触发。\n\n            event类型为任意字符串（非标识符域）：它是运行时的匹配值而非delta键，且经常由message-type-getter\n            根据外部消息类型动态拼接（如 'send_' + msg.type），来源命名习惯不可控。业务事件命名建议统一采用\n            模块前缀_动作风格（如 card_overdue、card_chargeoff），下划线是var-name中唯一合法的分隔符，\n            这样transition按 <event>_<target> 规范化命名id时风格保持一致。\n            孤儿事件（没有任何外部触发点会发出的事件）的检查属于语义校验，由StateMachineValidator等运行时\n            校验器负责，不在schema层约束。\n\n            @id 迁移的标识符，必填，无缺省值。必须显式设置且在状态机内全局唯一，delta定制和工具链均按id定位迁移。\n            因此同一个状态中存在多条相同event的迁移（guard守卫分流）时，每一条都必须有不同的id。\n            id类型为var-name：Java标识符字符集去掉$，即以字母或下划线开头（中文等Unicode字母亦可），\n            后续为字母/数字/下划线；不支持-、.、/等分隔符。命名建议 <event>_<target>（snake_case）或业务语义camelCase，\n            与state的id采用同一字符集规则。\n\n            @target 迁移到的目标状态。如果internal为true，则表示迁移到内部状态，不会触发entry/exit。如果target为空，则表示保持当前状态只触发监听器\n            target直接写目标状态的全局id（状态id在整个状态机内唯一），不支持../或#等相对路径形式。\n            @after 语义钉死（声明层，不实现）：本 schema 预留\"时间迁移\"语义——声明形如\n            after=\"duration\" 的迁移表示\"进入当前状态后经过指定时长仍未被其他事件迁出，则触发本迁移\"\n            （与 XState after / SCXML delay 一致的时间迁移意图）。当前 nop-fsm 运行时不实现 after，\n            schema 亦不声明 after 属性；检查器（proof toolchain）遇到 after 声明一律标 unsupported\n            （不冒充可判定），运行时实现另行立项。后续若立项实现，需先修订本 schema（plan-first）\n            并同步复核 nop-app-kms docs/design/fsm-proof-toolchain.md §10 的对应登记。\n            @in 判断当前状态是否为指定状态。格式符合xstate的约定，例如 in=\"#closed\"。 #表示从根路径开始\n            @actions 迁移到目标状态之后执行的action的列表\n        -->\n        <transition xdef:name=\"StateTransitionModel\" id=\"!var-name\" xdef:unique-attr=\"id\" event=\"!string\"\n                    in=\"string\"\n                    target=\"var-name\" internal=\"!boolean=false\" actions=\"csv-set\">\n            <description>string</description>\n            <when>xpl-predicate</when>\n\n            <!--\n            在迁移到目标状态之前执行\n            -->\n            <invoke>xpl</invoke>\n\n        </transition>\n\n        <!-- 子状态 -->\n        <state id=\"!var-name\" xdef:unique-attr=\"id\" xdef:ref=\"StateModel\"/>\n\n        <!-- invariant 登记面约定（WI16 钉死）：meta 保留键 \"invariants\" 约定为状态/状态机级\n             不变量声明容器（xjson-map 内数组字段，逐条含 id/description 与断言表达式）。\n             本 schema 不新增 invariant 子元素（零结构变更）；fsm 运行时不消费 meta.invariants，\n             其消费方为证明工具链（kms semantics 封闭键扩展，后续 WI）与人工审计。 -->\n        <meta>xjson-map</meta>\n\n        <!-- 进入状态时触发的监听函数 -->\n        <on-entry>xpl</on-entry>\n\n        <!-- 离开状态时触发的监听函数 -->\n        <on-exit>xpl</on-exit>\n\n        <!--\n        状态迁移出现异常时触发的监听函数。如果返回true，则认为异常已经被处理，不对外抛出异常\n        -->\n        <handle-error>xpl-fn:(err,ctx)=>boolean</handle-error>\n\n    </xdef:define>\n\n    <state id=\"!var-name\" xdef:unique-attr=\"id\" xdef:ref=\"StateModel\"/>\n\n    <!-- 进入状态时触发的监听函数 -->\n    <on-entry>xpl</on-entry>\n\n    <!-- 离开状态时触发的监听函数 -->\n    <on-exit>xpl</on-exit>\n\n    <!--\n    状态迁移出现异常时触发的监听函数。如果返回true，则认为异常已经被处理，不对外抛出异常\n    -->\n    <handle-error>xpl-fn:(err,ctx)=>boolean</handle-error>\n\n    <!-- 根级 meta 与状态级 meta 同约定：保留键 \"invariants\" 为不变量声明容器（见 StateModel 内注释）。 -->\n    <meta>xjson-map</meta>\n\n    <invoke-action>xpl-fn:(action)=>any</invoke-action>\n\n    <!-- 接收到消息对象后可以根据得到消息类型，然后再结合prefix（如`send_`和`recv_`）得到用于触发StateMachine的event -->\n    <message-type-getter>xpl-fn:(message)=>string</message-type-getter>\n\n</state-machine>";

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
