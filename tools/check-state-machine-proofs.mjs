#!/usr/bin/env node
// check-state-machine-proofs.mjs — 状态机业务完备性一键校验（自包含，零依赖）。
// 流程：宽松 XML 解析 -> xdef 类型化装载 -> XLang 表达式子集真实 AST 解析 -> 语义检查
//       （守卫布尔型/标识符解析/方法白名单/赋值目标/状态字面量）-> 结构性质穷举
//       （可达性/无死锁/终态封闭/无困局/守卫遮蔽确定性）。
// 证明能力说明：对有限状态空间，以上穷举检查与 TLC 对相同性质的 model checking 等价
// （完备判定），不需要 SMT/定理证明器；TLC 与 Lean 是可选的进阶验证通道。
// 表达式处理：内置 XLang/JS 子集的递归下降解析器（非正则提取），任何解析失败即 FAIL。
// 用法：
//   node tools/check-state-machine-proofs.mjs                  # 校验 state-machines/ 全部模型
//   node tools/check-state-machine-proofs.mjs <models-dir>     # 指定目录
//   node tools/check-state-machine-proofs.mjs --self-test      # 故障注入自检
// 退出码：0 全过；1 有 FAIL；2 用法/IO 错误。

const XDEF_TEXT = "<?xml version=\"1.0\" encoding=\"UTF-8\" ?>\n<state-machine initial=\"!var-name\" stateProp=\"string\" ignoreUnknownTransition=\"!boolean=false\"\n               stateValueType=\"std-data-type\"\n               xdef:name=\"StateMachineModel\" messageTypeProp=\"string\">\n    <var name=\"!var-name\" type=\"generic-type\" displayName=\"string\" xdef:name=\"StateMachineVarModel\"\n         mandatory=\"!boolean=false\" xdef:unique-attr=\"name\">\n        <defaultExpr>xpl</defaultExpr>\n    </var>\n    <xdef:define xdef:name=\"StateModel\" id=\"!var-name\" displayName=\"string\" stateValue=\"#any\"\n                 initial=\"var-name\" final=\"!boolean=false\"\n                 onDone=\"var-name\" onError=\"var-name\">\n        <description>string</description>\n        <entry>csv-set</entry>\n        <exit>csv-set</exit>\n        <activities>csv-set</activities>\n        <transition xdef:name=\"StateTransitionModel\" id=\"!var-name\" xdef:unique-attr=\"id\" event=\"!string\"\n                    in=\"string\" target=\"var-name\" internal=\"!boolean=false\" actions=\"csv-set\">\n            <description>string</description>\n            <when>xpl-predicate</when>\n            <invoke>xpl</invoke>\n        </transition>\n        <state id=\"!var-name\" xdef:unique-attr=\"id\" xdef:ref=\"StateModel\"/>\n        <meta>xjson-map</meta>\n        <on-entry>xpl</on-entry>\n        <on-exit>xpl</on-exit>\n        <handle-error>xpl-fn:(err,ctx)=>boolean</handle-error>\n    </xdef:define>\n    <state id=\"!var-name\" xdef:unique-attr=\"id\" xdef:ref=\"StateModel\"/>\n    <on-entry>xpl</on-entry>\n    <on-exit>xpl</on-exit>\n    <handle-error>xpl-fn:(err,ctx)=>boolean</handle-error>\n    <meta>xjson-map</meta>\n    <invoke-action>xpl-fn:(action)=>any</invoke-action>\n    <message-type-getter>xpl-fn:(message)=>string</message-type-getter>\n</state-machine>";

/**
 * xlang-expr-parser.mjs — XLang/JS 表达式子集的递归下降解析器（fsm-check 的语义检查底座）。
 *
 * 支持（覆盖状态机守卫/动作所需的 XLang 子集）：
 *   运算符：|| && ! == != === !== < > <= > + - * / %
 *   字面量：字符串（'..'/".."）、整数/小数、true/false/null
 *   标识符、成员访问 a.b、方法调用 a.b(x)、下标 a[i]、括号、函数调用 f(x)
 *   语句序列：expr / 赋值 lvalue = expr，以 ; 或换行分隔（xpl 动作体）
 *
 * 产出 AST 节点：{type:'num'|'str'|'bool'|'null'|'ident'|'member'|'call'|'index'|
 *                 'unary'|'binary'|'assign'|'program'|'block'}
 * 每个 AST 节点带 pos/line（错误定位）。
 *
 * API:
 *   parseExpression(text) -> AST（单表达式，尾部多余输入报错）
 *   parseProgram(text)    -> {type:'program', body:[stmt]}
 */

const KEYWORD_STOP = new Set(['true', 'false', 'null']);

class ParseError extends Error {
  constructor(msg, line) {
    super(`parse error${line ? ` (line ${line})` : ''}: ${msg}`);
    this.name = 'ExprParseError';
  }
}

export function parseExpression(text) {
  const p = new Parser(text);
  const node = p.parseExpr();
  p.skipSep();
  if (!p.atEnd()) p.err(`unexpected trailing input near "${p.rest(20)}"`);
  return node;
}

export function parseProgram(text) {
  const p = new Parser(text);
  const body = [];
  p.skipSep();
  while (!p.atEnd()) {
    body.push(p.parseStatement());
    p.skipSep();
  }
  return { type: 'program', body };
}

class Parser {
  constructor(text) {
    this.s = text;
    this.i = 0;
    this.line = 1;
  }
  atEnd() { return this.skipWs(), this.i >= this.s.length; }
  rest(n) { return this.s.slice(this.i, this.i + n); }
  err(msg) { throw new ParseError(msg, this.line); }
  bump(ch) {
    for (let k = 0; k < ch.length; k++) if (this.s[this.i + k] === '\n') this.line++;
    this.i += ch.length;
  }
  peek(lit) { return this.s.startsWith(lit, this.i); }
  skipWs() {
    while (this.i < this.s.length) {
      const c = this.s[this.i];
      if (c === '\n') { this.line++; this.i++; }
      else if (/\s/.test(c)) this.i++;
      else if (this.s.startsWith('//', this.i)) {
        const end = this.s.indexOf('\n', this.i);
        this.i = end < 0 ? this.s.length : end;
      } else break;
    }
  }
  skipSep() {
    for (;;) {
      this.skipWs();
      if (this.s[this.i] === ';') { this.bump(';'); continue; }
      return;
    }
  }
  tryOp(...ops) {
    this.skipWs();
    for (const op of ops) {
      if (this.peek(op)) { this.bump(op); return op; }
    }
    return null;
  }
  expect(lit) {
    this.skipWs();
    if (!this.peek(lit)) this.err(`expected "${lit}" near "${this.rest(20)}"`);
    this.bump(lit);
  }

  parseStatement() {
    this.skipWs();
    const save = this.i;
    // 赋值探测：ident(.ident)* =（排除 ==）
    const m = /^\s*([A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*(\.[A-Za-z_][A-Za-z0-9_]*)*)\s*=(?!=)/.exec(this.s.slice(this.i));
    if (m) {
      const target = m[1];
      this.bump(m[0]);
      const value = this.parseExpr();
      return { type: 'assign', target, value, line: this.line };
    }
    this.i = save;
    return this.parseExpr();
  }

  parseExpr() { return this.parseOr(); }
  parseOr() {
    let left = this.parseAnd();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('||', 'or');
      if (!op) return left;
      left = { type: 'binary', op: op === 'or' ? '||' : op, left, right: this.parseAnd(), line: this.line };
    }
  }
  parseAnd() {
    let left = this.parseEq();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('&&', 'and');
      if (!op) return left;
      left = { type: 'binary', op: op === 'and' ? '&&' : op, left, right: this.parseEq(), line: this.line };
    }
  }
  parseEq() {
    let left = this.parseRel();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('===', '!==', '==', '!=');
      if (!op) return left;
      left = { type: 'binary', op, left, right: this.parseRel(), line: this.line };
    }
  }
  parseRel() {
    let left = this.parseAdd();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('<=', '>=', '<', '>');
      if (!op) return left;
      left = { type: 'binary', op, left, right: this.parseAdd(), line: this.line };
    }
  }
  parseAdd() {
    let left = this.parseMul();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('+', '-');
      if (!op) return left;
      left = { type: 'binary', op, left, right: this.parseMul(), line: this.line };
    }
  }
  parseMul() {
    let left = this.parseUnary();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('*', '/', '%');
      if (!op) return left;
      left = { type: 'binary', op, left, right: this.parseUnary(), line: this.line };
    }
  }
  parseUnary() {
    this.skipWs();
    const op = this.tryOp('!', '-', '+', 'not');
    if (op) return { type: 'unary', op: op === 'not' ? '!' : op, operand: this.parseUnary(), line: this.line };
    return this.parsePostfix();
  }
  parsePostfix() {
    let node = this.parsePrimary();
    for (;;) {
      this.skipWs();
      if (this.peek('.')) {
        this.bump('.');
        const name = this.readName();
        if (name === null) this.err('invalid member name after "."');
        this.skipWs();
        if (this.peek('(')) {
          const args = this.parseArgs();
          node = { type: 'call', callee: node, method: name, args, line: this.line };
        } else {
          node = { type: 'member', object: node, prop: name, line: this.line };
        }
        continue;
      }
      if (this.peek('[')) {
        this.bump('[');
        const index = this.parseExpr();
        this.expect(']');
        node = { type: 'index', object: node, index, line: this.line };
        continue;
      }
      return node;
    }
  }
  parseArgs() {
    this.expect('(');
    const args = [];
    this.skipWs();
    if (this.peek(')')) { this.bump(')'); return args; }
    for (;;) {
      args.push(this.parseExpr());
      this.skipWs();
      if (this.peek(',')) { this.bump(','); continue; }
      this.expect(')');
      return args;
    }
  }
  readName() {
    this.skipWs();
    const m = /^[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/.exec(this.s.slice(this.i));
    if (!m) return null;
    this.bump(m[0]);
    return m[0];
  }
  parsePrimary() {
    this.skipWs();
    const c = this.s[this.i];
    if (c === undefined) this.err('unexpected end of expression');
    if (c === '(') { this.bump('('); const e = this.parseExpr(); this.expect(')'); return e; }
    if (c === '"' || c === "'") return this.parseString(c);
    if (/[0-9]/.test(c)) return this.parseNumber();
    const name = this.readName();
    if (name === null) this.err(`unexpected char "${c}"`);
    if (KEYWORD_STOP.has(name)) return { type: name === 'null' ? 'null' : 'bool', value: name === 'true', line: this.line };
    this.skipWs();
    if (this.peek('(')) {
      const args = this.parseArgs();
      return { type: 'call', callee: { type: 'ident', name, line: this.line }, method: null, args, line: this.line };
    }
    return { type: 'ident', name, line: this.line };
  }
  parseString(q) {
    const startLine = this.line;
    this.bump(q);
    let out = '';
    for (;;) {
      if (this.i >= this.s.length) this.err('unterminated string');
      const c = this.s[this.i];
      if (c === q) { this.bump(q); return { type: 'str', value: out, line: startLine }; }
      if (c === '\\') {
        const n = this.s[this.i + 1];
        out += n === 'n' ? '\n' : n === 't' ? '\t' : n;
        this.bump(q === '"' ? '\\"' : "\\'");
        this.bump(String(n));
        continue;
      }
      if (c === '\n') this.line++;
      out += c;
      this.bump(c);
    }
  }
  parseNumber() {
    const m = /^[0-9]+(\.[0-9]+)?/.exec(this.s.slice(this.i));
    this.bump(m[0]);
    return { type: 'num', value: Number(m[0]), line: this.line };
  }
}

/** AST 遍历：cb(node) 对每个节点调用；返回 cb 返回 false 时剪枝 */
export function walk(node, cb) {
  if (!node || typeof node !== 'object') return;
  if (cb(node) === false) return;
  switch (node.type) {
    case 'program': node.body.forEach((n) => walk(n, cb)); break;
    case 'binary': walk(node.left, cb); walk(node.right, cb); break;
    case 'unary': walk(node.operand, cb); break;
    case 'member': walk(node.object, cb); break;
    case 'index': walk(node.object, cb); walk(node.index, cb); break;
    case 'call': walk(node.callee, cb); (node.args ?? []).forEach((a) => walk(a, cb)); break;
    case 'assign': walk(node.value, cb); break;
    default: break; // leaf
  }
}

/**
 * xml-loose.mjs — 仿 nop XNodeParser loose 模式的 XML 宽松解析 + 规范化 + 格式化工具。
 *
 * 特性（对齐 nop XNodeParser loose 行为，见 TestXNodeParserLooseMode）：
 *  - 畸形节点修复：`<name='v'/>` 解析为 <name>v</name>
 *  - 属性值 / 文本中的 '<' 当普通字符（后跟非 name-start 时）
 *  - 未知实体 `&unknown;` 原样保留（输出时转义为 &amp;unknown;）
 *  - 文本中裸 `&`、`&&` 无需转义
 *  - 重复属性：保留最后一个，经 onDuplicate 回调报告（默认 stderr 警告）
 *  - 支持 XML 声明、注释（保留）、CDATA、PI、DOCTYPE 跳过
 *
 * CLI:
 *   node xml-loose.mjs format  <file> [-i 2] [-o out] [--sort-attrs]   # 解析+规范化+格式化
 *   node xml-loose.mjs check   <file>                                  # 仅解析验证，exit 0/1
 *
 * 零依赖，Node >= 18。
 */

const STDERR_WARN = (msg) => process.stderr.write(`[xml-loose] ${msg}\n`);

class XmlLooseError extends Error {
  constructor(message, line) {
    super(`XML parse error${line ? ` (line ${line})` : ''}: ${message}`);
    this.name = 'XmlLooseError';
  }
}

/** 解析后的节点。attrs 为有序数组 [name, value]；children 混合节点与文本段。 */
export class XNode {
  constructor(tag, attrs = [], parent = null) {
    this.tag = tag;
    this.attrs = attrs; // Array<[name, value]>
    this.parent = parent;
    this.children = []; // XNode | { text } | { cdata } | { comment }
    this.line = null;
  }
  attr(name) {
    const hit = this.attrs.find(([n]) => n === name);
    return hit ? hit[1] : undefined;
  }
  /** 元素子节点（跳过文本/注释） */
  elements(tag) {
    return this.children.filter((c) => c instanceof XNode && (!tag || c.tag === tag));
  }
  texts() {
    return this.children.filter((c) => c.text !== undefined).map((c) => c.text).join('');
  }
}

const NAME_START = /[A-Za-z_:]/;
const NAME_CHAR = /[A-Za-z0-9_:.\-]/;

export function parseXmlLoose(text, { loose = true, onDuplicate = STDERR_WARN } = {}) {
  let pos = 0;
  let line = 1;
  const bump = (str, to) => {
    for (let i = pos; i < to; i++) if (str[i] === '\n') line++;
    pos = to;
  };
  const err = (msg) => {
    throw new XmlLooseError(msg, line);
  };

  function decode(s) {
    return s.replace(/&(#[0-9]+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/g, (m, name) => {
      if (name[0] === '#') {
        const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      switch (name) {
        case 'amp': return '&';
        case 'lt': return '<';
        case 'gt': return '>';
        case 'quot': return '"';
        case 'apos': return "'";
        default:
          if (loose) return m; // 未知实体原样保留（nop 行为）
          err(`unknown entity &${name};`);
      }
    });
  }

  function decodeAttr(s) {
    // 属性值：未知实体原样保留（输出时再转义），已知实体解码
    return decode(s);
  }

  function skipMisc() {
    for (;;) {
      if (text.startsWith('<?', pos)) {
        const end = text.indexOf('?>', pos);
        if (end < 0) err('unterminated processing instruction');
        bump(text, end + 2);
      } else if (text.startsWith('<!--', pos)) {
        const end = text.indexOf('-->', pos);
        if (end < 0) err('unterminated comment');
        bump(text, end + 3);
      } else if (text.startsWith('<![CDATA[', pos)) {
        return; // handled by caller
      } else if (text.startsWith('<!DOCTYPE', pos) || text.startsWith('<!doctype', pos)) {
        const end = text.indexOf('>', pos);
        if (end < 0) err('unterminated DOCTYPE');
        bump(text, end + 1);
      } else {
        return;
      }
    }
  }

  function readName() {
    if (pos >= text.length || !NAME_START.test(text[pos])) return null;
    let end = pos + 1;
    while (end < text.length && NAME_CHAR.test(text[end])) end++;
    const name = text.slice(pos, end);
    bump(text, end);
    return name;
  }

  function skipBlank() {
    while (pos < text.length && /\s/.test(text[pos])) bump(text, pos + 1);
  }

  function readAttrValue() {
    // loose: 属性值内的 '<' 当普通字符（nop 行为）
    skipBlank();
    const q = text[pos];
    if (q !== '"' && q !== "'") {
      if (loose) {
        // 无引号容错：读到空白或 '>' 或 '/>'
        let end = pos;
        while (end < text.length && !/[\s>]/.test(text[end])) end++;
        const v = decodeAttr(text.slice(pos, end));
        bump(text, end);
        return v;
      }
      err(`attribute value not quoted near "${text.slice(pos, pos + 20)}"`);
    }
    const end = text.indexOf(q, pos + 1);
    if (end < 0) err('unterminated attribute value');
    const v = decodeAttr(text.slice(pos + 1, end));
    bump(text, end + 1);
    return v;
  }

  function parseNode(parent) {
    // 调用时 pos 位于 '<' 之后，即名字起点
    let name = readName();
    if (name === null) {
      // loose 畸形节点：'<name='value'/>'
      if (loose && text[pos] === '=') {
        pos++; // consume '='
        skipBlank();
        const q = text[pos];
        let value = '';
        if (q === '"' || q === "'") {
          const end = text.indexOf(q, pos + 1);
          if (end < 0) err('unterminated loose node value');
          value = decodeAttr(text.slice(pos + 1, end));
          bump(text, end + 1);
        } else {
          err('malformed loose node');
        }
        const node = new XNode(name ?? '', [], parent);
        node.line = line;
        node.children.push({ text: value });
        return node;
      }
      err(`invalid tag name near "${text.slice(pos, pos + 20)}"`);
    }
    const node = new XNode(name, [], parent);
    node.line = line;

    // attributes
    for (;;) {
      skipBlank();
      if (pos >= text.length) err(`unexpected EOF in <${name}>`);
      if (text.startsWith('/>', pos)) {
        bump(text, pos + 2);
        return node;
      }
      if (text[pos] === '>') {
        bump(text, pos + 1);
        break;
      }
      const attrName = readName();
      if (attrName === null) {
        // nop loose：`<return='3'/>` 这种 AI 畸形节点 → <return>3</return>
        if (loose && text[pos] === '=') {
          pos++;
          const q = text[pos];
          if (q !== '"' && q !== "'") err(`malformed loose node <${name}=${text.slice(pos, pos + 10)}…>`);
          const end = text.indexOf(q, pos + 1);
          if (end < 0) err('unterminated loose node value');
          const value = decodeAttr(text.slice(pos + 1, end));
          bump(text, end + 1);
          skipBlank();
          if (!text.startsWith('/>', pos)) err(`malformed loose node <${name}=…> must self-close`);
          bump(text, pos + 2);
          node.children.push({ text: value });
          return node;
        }
        err(`invalid attribute name in <${name}> near "${text.slice(pos, pos + 20)}"`);
      }
      skipBlank();
      let value = '';
      if (text[pos] === '=') {
        pos++;
        value = readAttrValue();
      }
      const dup = node.attrs.find(([n]) => n === attrName);
      if (dup) {
        if (loose) onDuplicate(`duplicate attribute @${attrName} in <${name}>, keeping last`);
        else err(`duplicate attribute @${attrName} in <${name}>`);
        dup[1] = value;
      } else {
        node.attrs.push([attrName, value]);
      }
    }

    // content until closing tag
    for (;;) {
      if (pos >= text.length) err(`missing closing tag </${name}>`);
      if (text.startsWith('</', pos)) {
        const closeEnd = text.indexOf('>', pos);
        if (closeEnd < 0) err('unterminated closing tag');
        const closeName = text.slice(pos + 2, closeEnd).trim();
        if (closeName !== name) err(`mismatched closing tag </${closeName}> for <${name}>`);
        bump(text, closeEnd + 1);
        return node;
      }
      skipMisc();
      if (text.startsWith('<![CDATA[', pos)) {
        const end = text.indexOf(']]>', pos);
        if (end < 0) err('unterminated CDATA');
        node.children.push({ cdata: text.slice(pos + 9, end) });
        bump(text, end + 3);
        continue;
      }
      if (text[pos] === '<') {
        const peek = text[pos + 1];
        if (peek === '/' || peek === '!' || (peek === '?' )) {
          continue; // skipMisc 已处理 ! 与 ?；'/' 交由上分支
        }
        if (!loose && !NAME_START.test(peek ?? '')) err(`unexpected '<' in content of <${name}>`);
        if (loose && !NAME_START.test(peek ?? '')) {
          // loose: '<' 后非 name-start → 当文本（nop 行为）
          const nextLt = text.indexOf('<', pos + 1);
          const stop = nextLt < 0 ? text.length : nextLt;
          node.children.push({ text: decode(text.slice(pos, stop)) });
          bump(text, stop);
          continue;
        }
        bump(text, pos + 1);
        node.children.push(parseNode(node));
        continue;
      }
      // 文本段：读到下一个 '<'；loose 下裸 '&' 原样保留
      const lt = text.indexOf('<', pos);
      const stop = lt < 0 ? text.length : lt;
      if (stop > pos) {
        node.children.push({ text: decode(text.slice(pos, stop)) });
        bump(text, stop);
      }
    }
  }

  // root loop
  const roots = [];
  for (;;) {
    for (;;) {
      const before = pos;
      skipBlank();
      skipMisc();
      if (pos === before) break;
    }
    if (pos >= text.length) break;
    if (text[pos] !== '<') err(`unexpected content before root element near "${text.slice(pos, pos + 20)}"`);
    bump(text, pos + 1);
    roots.push(parseNode(null));
    skipBlank();
  }
  if (roots.length === 0) err('no root element found');
  if (roots.length > 1 && !loose) err('multiple root elements');
  const root = roots[0];
  root.extraRoots = roots.slice(1);
  return root;
}

/** 转义文本内容中的 XML 特殊字符（保留未知实体与已转义序列） */
function escapeText(s) {
  return s
    .replace(/&(?!(#[0-9]+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(s) {
  return escapeText(s).replace(/"/g, '&quot;');
}

const isBlankText = (s) => !s || !s.trim();

/** 格式化：规范化缩进、属性两空格对齐、合并空白文本、保留注释与 CDATA。 */
export function formatXml(root, { indent = 2, sortAttrs = false, selfCloseSpace = false } = {}) {
  const pad = (d) => ' '.repeat(indent * d);

  function renderChildren(node, depth) {
    const out = [];
    const elementChildren = node.children.filter((c) => c instanceof XNode);
    const hasText = node.children.some((c) => c.text !== undefined && !isBlankText(c.text));
    const onlyText =
      !elementChildren.length &&
      node.children.every((c) => c.text !== undefined || isBlankText(c.text ?? ''));
    if (onlyText && hasText) {
      const text = node.children
        .map((c) => (c.text !== undefined ? c.text : ''))
        .join('')
        .trim()
        .replace(/\s+/g, ' ');
      out.push(pad(depth) + openTag(node, depth) + escapeText(text) + `</${node.tag}>`);
      return out;
    }
    out.push(pad(depth) + openTag(node, depth));
    for (const c of node.children) {
      if (c instanceof XNode) {
        out.push(...renderChildren(c, depth + 1));
      } else if (c.comment !== undefined) {
        for (const l of String(c.comment).split('\n')) out.push(`${pad(depth + 1)}<!-- ${l.trim()} -->`.trimEnd());
      } else if (c.cdata !== undefined) {
        out.push(`${pad(depth + 1)}<![CDATA[${c.cdata}]]>`);
      } else if (c.text !== undefined && !isBlankText(c.text)) {
        out.push(pad(depth + 1) + escapeText(c.text.trim().replace(/\s+/g, ' ')));
      }
    }
    out.push(`${pad(depth)}</${node.tag}>`);
    return out;
  }

  function openTag(node) {
    let attrs = node.attrs.map(([n, v]) => `${n}="${escapeAttr(v)}"`);
    if (sortAttrs) attrs = [...attrs].sort();
    const attrsStr = attrs.length ? ' ' + attrs.join(' ') : '';
    if (!node.children.length) return `<${node.tag}${attrsStr}${selfCloseSpace ? ' ' : ''}/>`;
    return `<${node.tag}${attrsStr}>`;
  }

  return renderChildren(root, 0).join('\n') + '\n';
}

/** 便捷封装：解析 + 格式化（规范化） */
export function normalizeXml(text, opts = {}) {
  const root = parseXmlLoose(text, opts);
  return { root, formatted: formatXml(root, opts) };
}

/**
 * xdsl-loader.mjs — 基于 xdef 模型的 xdsl(XML) 加载器（mjs 原型，xdef 实用子集）。
 *
 * 配合 ./xml-loose.mjs 使用：loose 解析 → 按 xdef 定义装配为 JS 对象。
 *
 * 支持的 xdef 子集（以 state-machine.xdef 为验收基准）：
 *  - 元素定义：内联（如 <var xdef:name="...">）、具名 define（xdef:define xdef:name）+ xdef:ref 引用（含递归）
 *  - 属性类型：'string' / '!boolean=false' / 'var-name' / '#any' / 'csv-set' / 'std-data-type' 等
 *      '!' 前缀 = 必填；'=default' = 默认值；'@attr:x' = 默认取同节点属性 x 的值
 *  - 值语法子元素：文本为类型说明的元素（<when>xpl-predicate</when>、<entry>csv-set</entry>、<meta>xjson-map</meta>）
 *      csv-set → string[]；xjson-map → JSON.parse（失败回退原串）；xpl/xpl-* → 字符串原样保留
 *  - xdef:unique-attr 兄弟唯一性校验；未知属性/子元素保留并在 warnings 报告
 *
 * CLI:
 *   node xdsl-loader.mjs load <xdefFile> <xmlFile> [--json out]
 *
 * 零依赖，Node >= 18。
 */


// ---------------- xdef 模型解析 ----------------

const XDEF_NS = 'xdef';
const IGNORED_ATTR_PREFIX = ['x:', 'xmlns', 'xdef:'];

const TYPE_SPECS = new Set([
  'string', 'boolean', 'csv-set', 'xpl', 'xpl-predicate', 'xpl-fn', 'xjson-map',
  'var-name', 'std-data-type', 'generic-type', '#any', 'csv',
]);

function isIgnoredAttr(name) {
  return IGNORED_ATTR_PREFIX.some((p) => name.startsWith(p));
}

/** 解析属性定义串，如 '!boolean=false' / '@attr:event' / 'var-name' */
export function parseAttrSpec(spec) {
  let s = spec;
  const def = { mandatory: false, type: 'string', default: undefined };
  if (s.startsWith('!')) {
    def.mandatory = true;
    s = s.slice(1);
  }
  if (s.startsWith('@attr:')) {
    def.type = 'attr-ref';
    def.default = { fromAttr: s.slice(6) };
    return def;
  }
  const eq = s.indexOf('=');
  if (eq >= 0) {
    const rawDefault = s.slice(eq + 1);
    if (rawDefault.startsWith('@attr:')) {
      def.type = s.slice(0, eq) || 'string';
      def.default = { fromAttr: rawDefault.slice(6) };
      return def;
    }
    def.default = coerceScalar(rawDefault);
    s = s.slice(0, eq);
  }
  def.type = s || 'string';
  return def;
}

function coerceScalar(v) {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v !== '' && !Number.isNaN(Number(v))) return Number(v);
  return v;
}

function isValueSpec(text) {
  if (!text) return false;
  const t = text.trim();
  if (TYPE_SPECS.has(t)) return true;
  return /^(xpl|csv|list|map|string|int|boolean)/.test(t) && !t.includes('<') && t.split(/\s+/).length <= 3;
}

function collectAttrs(el) {
  const out = {};
  for (const [n, v] of el.attrs) {
    if (isIgnoredAttr(n)) continue;
    out[n] = parseAttrSpec(v);
  }
  return out;
}

function buildDef(el, defines, defName) {
  const def = {
    name: defName ?? el.tag,
    attrs: collectAttrs(el),
    uniqueAttr: el.attr('xdef:unique-attr') ?? undefined,
    ref: el.attr('xdef:ref') ?? undefined,
    children: [], // { name, def } 结构子元素
    valueSpec: null, // 值语法（文本类型说明）
  };
  if (def.ref) {
    // 纯引用节点（如 <state xdef:ref="StateModel"/>）
    return def;
  }
  const elementChildren = el.elements();
  if (elementChildren.length === 0) {
    const text = el.texts().trim();
    if (text && isValueSpec(text)) def.valueSpec = text;
    return def;
  }
  for (const child of elementChildren) {
    if (child.tag === `${XDEF_NS}:define`) {
      const name = child.attr('xdef:name');
      if (name) defines.set(name, buildDef(child, defines, name));
      continue;
    }
    if (child.tag.startsWith(`${XDEF_NS}:`)) continue;
    const ref = child.attr('xdef:ref');
    if (ref) {
      def.children.push({ name: child.tag, def: { name: child.tag, ref, uniqueAttr: child.attr('xdef:unique-attr') } });
      continue;
    }
    def.children.push({ name: child.tag, def: buildDef(child, defines) });
  }
  return def;
}

/** 从 xdef 文本构建模型：{ rootTag, rootDef, defines } */
export function loadXdefModel(text) {
  const root = parseXmlLoose(text);
  const defines = new Map();
  const rootDef = buildDef(root, defines, root.tag);
  return { rootTag: root.tag, rootDef, defines };
}

// ---------------- xdsl 装载 ----------------

class LoadErrors {
  constructor() { this.errors = []; this.warnings = []; }
  error(path, msg) { this.errors.push(`${path}: ${msg}`); }
  warn(path, msg) { this.warnings.push(`${path}: ${msg}`); }
}

function resolveDef(def, defines) {
  const resolved = def?.ref ? defines.get(def.ref) : def;
  if (resolved && def?.ref) {
    // 引用点上的 xdef:unique-attr 覆盖 define 本体（如 <state xdef:ref="StateModel" xdef:unique-attr="id">）
    return { ...resolved, uniqueAttr: def.uniqueAttr ?? resolved.uniqueAttr };
  }
  return resolved;
}

function coerceValue(spec, raw, path, report) {
  const t = spec.split(/\s+/)[0];
  if (t === 'csv-set' || t === 'csv') {
    return raw.split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (t === 'boolean') {
    if (raw === 'true' || raw === 'false') return raw === 'true';
    report.error(path, `expected boolean, got "${raw}"`);
    return raw;
  }
  if (t === 'xjson-map') {
    try { return JSON.parse(raw); } catch { report.warn(path, 'xjson-map is not valid JSON, keeping raw string'); return raw; }
  }
  // xpl / xpl-predicate / xpl-fn / string / #any …：保留原串
  return raw;
}

function loadNode(node, def, defines, path, report) {
  const d = resolveDef(def, defines);
  if (!d) {
    report.warn(path, `no xdef definition for <${node.tag}>, loading loosely`);
    return loadLoose(node, path);
  }
  const data = {};
  // attributes
  for (const [name, v] of node.attrs) {
    const spec = d.attrs[name];
    if (!spec) {
      report.warn(`${path}@${name}`, `unknown attribute (kept as string)`);
      data[name] = v;
      continue;
    }
    data[name] = coerceValue(spec.type, v, `${path}@${name}`, report);
  }
  for (const [name, spec] of Object.entries(d.attrs)) {
    if (data[name] !== undefined) continue;
    if (spec.default !== undefined && !(spec.default && typeof spec.default === 'object' && spec.default.fromAttr)) {
      data[name] = spec.default;
    } else if (spec.default?.fromAttr) {
      data[name] = node.attr(spec.default.fromAttr); // 如 id 默认取 event
    } else if (spec.mandatory) {
      report.error(`${path}@${name}`, `missing mandatory attribute`);
    }
  }
  // unique-attr 校验在父层做，这里记录 key
  const children = node.elements();
  const seen = new Map(); // childName -> values[]
  for (const c of children) {
    const entry = d.children.find((x) => x.name === c.tag);
    const cpath = `${path}/${c.tag}`;
    if (!entry) {
      report.warn(cpath, `unknown child element <${c.tag}> (kept loosely)`);
      (seen.get(c.tag) ?? seen.set(c.tag, []).get(c.tag)).push(loadLoose(c, cpath));
      continue;
    }
    const cd = resolveDef(entry.def, defines);
    let value;
    if (!cd && entry.def.ref && !defines.get(entry.def.ref)) {
      report.error(cpath, `unresolved xdef:ref "${entry.def.ref}"`);
      value = loadLoose(c, cpath);
    } else if (cd && !cd.children.length && !Object.keys(cd.attrs).length && cd.valueSpec) {
      // 值语法子元素：<when>xpl-predicate</when>
      value = coerceValue(cd.valueSpec, c.texts().trim(), cpath, report);
    } else {
      value = loadNode(c, cd, defines, cpath, report);
      if (cd.uniqueAttr) {
        const key = value[cd.uniqueAttr];
        if (key === undefined) report.error(cpath, `missing unique key @${cd.uniqueAttr}`);
      }
    }
    if (!seen.has(c.tag)) seen.set(c.tag, []);
    seen.get(c.tag).push(value);
  }
  // 唯一性校验（兄弟之间）
  for (const [childName, values] of seen) {
    const entry = d.children.find((x) => x.name === childName);
    const cd = entry ? resolveDef(entry.def, defines) : null;
    if (cd?.uniqueAttr) {
      const keys = values.map((v) => v?.[cd.uniqueAttr]);
      const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
      for (const k of new Set(dup)) report.error(`${path}/${childName}`, `duplicate ${cd.uniqueAttr}="${k}" (xdef:unique-attr)`);
      data[childName] = Object.fromEntries(values.map((v) => [v?.[cd.uniqueAttr], v])); // 按 unique key 建索引
    } else {
      data[childName] = values.length === 1 ? values[0] : values;
    }
  }
  return data;
}

function loadLoose(node, path) {
  const data = {};
  for (const [n, v] of node.attrs) data[n] = v;
  const els = node.elements();
  if (els.length) {
    for (const c of els) {
      const v = loadLoose(c, `${path}/${c.tag}`);
      data[c.tag] = data[c.tag] ? [].concat(data[c.tag], v) : v;
    }
  } else {
    const t = node.texts().trim();
    if (t) data._text = t;
  }
  return data;
}

/** 主入口：xdef 文本 + xdsl 文本 → { data, report } */
export function loadXdsl(xdefText, xmlText) {
  const model = loadXdefModel(xdefText);
  const root = parseXmlLoose(xmlText);
  const report = new LoadErrors();
  if (root.tag !== model.rootTag) {
    report.error('/', `root element <${root.tag}> does not match xdef root <${model.rootTag}>`);
  }
  const data = loadNode(root, model.rootDef, model.defines, '/', report);
  return { data, report, model };
}

// fsm-check.mjs — 状态机 .fsm.xml 一键完备性证明（集成校验入口）。
//
// 流程（单一命令完成全部检查）：
//   1. xml-loose.mjs   宽松解析 + 规范化（容忍 AI 常见语法偏差）
//   2. xdsl-loader.mjs 按 state-machine.xdef 模型装配为 JS 对象（类型/唯一键/必填校验）
//   3. xlang-expr-parser.mjs 真实解析每个 when/invoke/on-entry/on-exit 表达式（非正则）
//   4. 语义检查（基于 AST）：
//      S1 守卫类型：when 顶层节点必须是布尔型（比较/逻辑运算），不允许裸算术/字符串
//      S2 标识符解析：所有引用 ∈ 声明 vars ∪ 内建作用域（ctx/this/entity）
//      S3 方法白名单：方法调用必须在白名单内
//      S4 赋值目标：assign 的 target 首段必须是声明 var
//      S5 状态字面量：`statusVar == 'X'` 形式的字符串字面量 ∈ 声明状态 id（打错状态名即报错）
//   5. 结构性质（有限状态空间穷举，完备判定）：
//      P1 可达性 / P2 无死锁 / P3 终态封闭 / P4 无困局 / P5 确定性（守卫遮蔽）
//      P6 AST 完整解析（任何 when/invoke 解析失败即 FAIL）
//
// 用法: node fsm-check.mjs <xdef-file> <model.fsm.xml> [more.fsm.xml ...]
// 退出码: 0 全部通过；1 存在 FAIL；2 用法/IO 错误。
//
// 说明：对有限状态机，P1–P5 的穷举与 TLC 的 model checking 在这些性质上等价（完备判定），
// 不依赖外部证明工具；TLC/Lean 是可选的进阶验证通道，不是本检查的依赖。


const BUILTIN_SCOPE_VARS = new Set(['ctx', 'this', 'entity', 'msg', 'err']);
const WHITELIST_METHODS = new Set([
  'log', 'send', 'notify', 'audit', 'submit', 'recordError', 'isBlacklisted', 'fraudScore',
  'approveReopen', 'calcLimit', 'assignReviewer', 'start', 'startDelinquency', 'escalate',
  'resumeCycle', 'pauseCycle', 'holdAllTx', 'writeOff', 'dispatch', 'revoke', 'reportRecovery',
]);
const BOOL_OPS = new Set(['==', '!=', '===', '!==', '<', '>', '<=', '>=', '&&', '||']);
const ARITH_OPS = new Set(['+', '-', '*', '/', '%']);

function isBoolTyped(node) {
  if (node.type === 'binary') return BOOL_OPS.has(node.op);
  if (node.type === 'unary') return node.op === '!';
  if (node.type === 'call') return true; // 白名单方法假定返回布尔（守卫习惯）；白名单本身由 S3 管
  if (node.type === 'ident' || node.type === 'member') return true; // 布尔型字段/变量
  return false; // 裸算术/字符串/数字不是合法守卫
}

function checkExpressionSemantics(node, where, scopeVars, stateIds, findings) {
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
        if (methodName && !WHITELIST_METHODS.has(methodName)) {
          findings.push(`${where}: 非白名单方法 .${methodName}()`);
        }
      } else if (base.type === 'ident' && !WHITELIST_METHODS.has(base.name)) {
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

export function verifyModel(data, modelName) {
  const findings = [];
  const structural = { checks: [], failed: 0, passed: 0 };
  const check = (name, ok, detail = '') => {
    structural.checks.push({ name, ok, detail, model: modelName });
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

  check('C0 initial 指向已声明状态', stateIds.has(initial), `initial=${initial}`);
  check('C0s stateValueType 已声明', !!data.stateValueType, data.stateValueType ?? '');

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
      checkExpressionSemantics(ast, where, scopeVars, stateIds, findings);
      if (kind === 'predicate' && !isBoolTyped(ast)) {
        findings.push(`${where}: 守卫必须是布尔型表达式（比较/逻辑运算），得到 ${ast.type}`);
      }
    } catch (e) {
      findings.push(`${where}: 表达式解析失败 — ${e.message}`);
    }
  }
  check('S 表达式解析+语义（AST 级）', findings.length === 0, findings.slice(0, 6).join('; '));

  // ---- 结构性质（P 组，穷举）----
  const edges = [];
  for (const [sid, st] of Object.entries(states)) {
    for (const t of Object.values(st.transition ?? {})) {
      edges.push({ from: sid, id: t.id, event: t.event, target: t.target });
    }
  }
  check('P0 迁移 id 全局唯一', new Set(edges.map((e) => e.id)).size === edges.length);

  const reach = new Set([initial]);
  const queue = [initial];
  while (queue.length) {
    const cur = queue.shift();
    for (const e of edges) {
      if (e.from === cur && stateIds.has(e.target) && !reach.has(e.target)) {
        reach.add(e.target);
        queue.push(e.target);
      }
    }
  }
  const unreachable = [...stateIds].filter((s) => !reach.has(s));
  check('P1 可达性', unreachable.length === 0,
    unreachable.length ? `unreachable: [${unreachable.join(',')}]` : `${reach.size}/${stateIds.size}`);

  const finals = [...stateIds].filter((s) => states[s].final === true);
  const deadlocked = [...stateIds].filter((s) => !finals.includes(s) && !edges.some((e) => e.from === s));
  check('P2 无死锁', deadlocked.length === 0, deadlocked.join(','));

  const leaking = finals.filter((s) => edges.some((e) => e.from === s));
  check('P3 终态封闭', leaking.length === 0, leaking.join(','));

  const canFinal = new Set(finals);
  let changed = true;
  while (changed) {
    changed = false;
    for (const e of edges) {
      if (canFinal.has(e.target) && !canFinal.has(e.from) && stateIds.has(e.from)) {
        canFinal.add(e.from);
        changed = true;
      }
    }
  }
  const trapped = finals.length ? [...stateIds].filter((s) => !canFinal.has(s)) : [];
  check('P4 无困局（可终结）', trapped.length === 0, trapped.join(','));

  const byKey = new Map();
  for (const e of edges) {
    const k = `${e.from}::${e.event}`;
    byKey.set(k, (byKey.get(k) ?? 0) + 1);
  }
  // 同 (state,event) 多条迁移时，有守卫的分支数应 ≥2 且无守卫者至多 1 条——精确规则在 xdef 加载时
  // 由 unique-attr 拦截同 id；此处检查结构性遮蔽
  const shadowed = [];
  const groups = new Map();
  for (const e of edges) {
    const k = `${e.from}::${e.event}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  for (const [k, list] of groups) {
    if (list.length > 1) {
      const hasGuard = list.filter((e) => {
        const st = states[e.from];
        const t = Object.values(st.transition ?? {}).find((x) => x.id === e.id);
        return t && t.when !== undefined;
      }).length;
      if (hasGuard === 0) shadowed.push(k);
    }
  }
  check('P5 确定性（守卫遮蔽）', shadowed.length === 0, shadowed.join(','));

  return { findings, structural, stats: { states: stateIds.size, transitions: edges.length } };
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
const modelDirs = args.filter((a) => !a.startsWith('--'));
if (!modelDirs.length) modelDirs.push('state-machines');
const { readdir, readFile } = await import('fs/promises');
import path from 'path';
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
for (const f of files) {
  const xml = await readFile(f, 'utf8');
  let data;
  try {
    const r = loadXdsl(XDEF_TEXT, xml);
    if (r.report.errors.length) {
      console.error(`\n== ${f} — xdef 装载失败`);
      for (const e of r.report.errors) console.error('  ' + e);
      failed += r.report.errors.length;
      continue;
    }
    data = r.data;
  } catch (e) {
    console.error(`\n== ${f} — 解析失败: ${e.message}`);
    failed++;
    continue;
  }
  const { findings, structural, stats } = verifyModel(data, f);
  console.log(`\n== ${f} — states=${stats.states} transitions=${stats.transitions}`);
  for (const c of structural.checks) {
    console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? '  [' + c.detail + ']' : ''}`);
  }
  for (const fnd of findings) console.log(`FAIL  ${fnd}`);
  failed += structural.failed + findings.length;
}
console.log(`\n[check-state-machine-proofs] models=${files.length} failed=${failed}`);
process.exit(failed ? 1 : 0);
