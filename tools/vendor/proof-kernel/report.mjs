// report.mjs — 判定报告 schema v2（check-report-v1，封闭键）与四态汇总。
//
// 权威：docs/design/fsm-proof-toolchain.md §8（封闭键/schema 不得私改，口径变更先改设计）。
//
// 顶层封闭键:   { schema, domain, models[], summary }
// 每模型封闭键: { model, checks[], summary }
// 每检查封闭键: { id, verdict, reason?, approx?, polarity?, witness?, message }
// verdict 四态: PASS | FAIL | NOT-APPLICABLE(reason) | VACUOUS-BY-CONSTRUCTION(reason)
// approx 三值:  exact（须列出所依赖封闭世界假设条目） | over | under
// polarity 二值: safety | reach
// witness:      仅 FAIL 且 polarity=reach 时存在（candidate-counterexample，过近似下伪报可能）
// summary 恒等式: applicable = pass + fail；not-applicable 与 vacuous 分别计数
// 非空性:       判定对象为空 → VACUOUS-BY-CONSTRUCTION / NOT-APPLICABLE，不记 PASS
// 零输出即失败:  被检模型数为 0 时 exitCode() 非 0

export const SCHEMA = 'check-report-v1';

export const VERDICTS = ['PASS', 'FAIL', 'NOT-APPLICABLE', 'VACUOUS-BY-CONSTRUCTION'];
export const APPROX_VALUES = ['exact', 'over', 'under'];
export const POLARITY_VALUES = ['safety', 'reach'];

const CHECK_KEYS = ['id', 'verdict', 'reason', 'approx', 'polarity', 'witness', 'message'];

/**
 * 构造一个封闭键 check。越界（非法 verdict/approx/polarity、非法 witness 组合、
 * exact 无封闭世界假设、NOT-APPLICABLE/VACUOUS 缺 reason）即抛错——封闭键拒绝越界写入。
 *
 * opts: { reason?, approx?, polarity?, witness?, message?, assumptions? }
 * - approx 默认：PASS/FAIL 为 'exact'（此时 assumptions 必须给出，序列化进 message），
 *   NOT-APPLICABLE / VACUOUS-BY-CONSTRUCTION 不设 approx。
 * - polarity 默认 'safety'。
 */
export function makeCheck(id, verdict, opts = {}) {
  if (!id || typeof id !== 'string') throw new Error(`makeCheck: id 必须为非空字符串`);
  if (!VERDICTS.includes(verdict)) {
    throw new Error(`makeCheck(${id}): verdict "${verdict}" 越界（封闭四态: ${VERDICTS.join(' | ')}）`);
  }
  const vacuousLike = verdict === 'NOT-APPLICABLE' || verdict === 'VACUOUS-BY-CONSTRUCTION';
  if (vacuousLike && (!opts.reason || typeof opts.reason !== 'string')) {
    throw new Error(`makeCheck(${id}): ${verdict} 必须携带 reason`);
  }
  const approx = opts.approx ?? (vacuousLike ? undefined : 'exact');
  if (approx !== undefined && !APPROX_VALUES.includes(approx)) {
    throw new Error(`makeCheck(${id}): approx "${approx}" 越界（封闭三值: ${APPROX_VALUES.join(' | ')}）`);
  }
  const polarity = opts.polarity ?? 'safety';
  if (!POLARITY_VALUES.includes(polarity)) {
    throw new Error(`makeCheck(${id}): polarity "${polarity}" 越界（封闭二值: ${POLARITY_VALUES.join(' | ')}）`);
  }
  if (approx === 'exact') {
    const asm = opts.assumptions;
    if (!Array.isArray(asm) || asm.length === 0 || !asm.every((a) => typeof a === 'string' && a)) {
      throw new Error(`makeCheck(${id}): approx=exact 必须列出所依赖封闭世界假设条目（assumptions）`);
    }
  }
  if (opts.witness !== undefined && !(verdict === 'FAIL' && polarity === 'reach')) {
    throw new Error(`makeCheck(${id}): witness 仅允许 FAIL 且 polarity=reach（candidate-counterexample）`);
  }
  const messageParts = [];
  if (approx === 'exact') messageParts.push(`exact; 封闭世界假设: ${opts.assumptions.join('; ')}`);
  if (opts.message) messageParts.push(opts.message);
  const check = {
    id,
    verdict,
    message: messageParts.join(' — '),
  };
  if (opts.reason !== undefined) check.reason = opts.reason;
  if (approx !== undefined) check.approx = approx;
  check.polarity = polarity;
  if (opts.witness !== undefined) check.witness = opts.witness;
  // 封闭键断言：不得携带 §8 之外的键
  for (const k of Object.keys(check)) {
    if (!CHECK_KEYS.includes(k)) throw new Error(`makeCheck(${id}): 封闭键越界 "${k}"`);
  }
  return check;
}

/** 校验/收纳一个外部（如 graph-proofs）产出的判定对象为封闭键 check。 */
export function normalizeCheck(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('normalizeCheck: 判定对象缺失');
  return makeCheck(raw.id, raw.verdict, {
    reason: raw.reason,
    approx: raw.approx,
    polarity: raw.polarity,
    witness: raw.witness,
    message: raw.message,
    assumptions: raw.assumptions,
  });
}

/** 结构校验（装配期）：封闭键/域校验，不重复构造期 assumptions 规则（已折叠进 message）。 */
function validateCheck(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('validateCheck: 判定对象缺失');
  for (const k of Object.keys(raw)) {
    if (!CHECK_KEYS.includes(k)) throw new Error(`validateCheck(${raw.id}): 封闭键越界 "${k}"`);
  }
  if (!VERDICTS.includes(raw.verdict)) {
    throw new Error(`validateCheck(${raw.id}): verdict "${raw.verdict}" 越界`);
  }
  if (raw.approx !== undefined && !APPROX_VALUES.includes(raw.approx)) {
    throw new Error(`validateCheck(${raw.id}): approx 越界`);
  }
  if (!POLARITY_VALUES.includes(raw.polarity)) {
    throw new Error(`validateCheck(${raw.id}): polarity 越界`);
  }
  const vacuousLike = raw.verdict === 'NOT-APPLICABLE' || raw.verdict === 'VACUOUS-BY-CONSTRUCTION';
  if (vacuousLike && !raw.reason) throw new Error(`validateCheck(${raw.id}): ${raw.verdict} 缺 reason`);
  if (raw.witness !== undefined && !(raw.verdict === 'FAIL' && raw.polarity === 'reach')) {
    throw new Error(`validateCheck(${raw.id}): witness 仅允许 FAIL 且 polarity=reach`);
  }
  if (raw.approx === 'exact' && !String(raw.message ?? '').includes('封闭世界假设')) {
    throw new Error(`validateCheck(${raw.id}): approx=exact 缺封闭世界假设条目`);
  }
  return raw;
}

function summarizeChecks(checks) {
  const s = { pass: 0, fail: 0, notApplicable: 0, vacuous: 0, applicable: 0, total: checks.length };
  for (const c of checks) {
    if (c.verdict === 'PASS') s.pass++;
    else if (c.verdict === 'FAIL') s.fail++;
    else if (c.verdict === 'NOT-APPLICABLE') s.notApplicable++;
    else if (c.verdict === 'VACUOUS-BY-CONSTRUCTION') s.vacuous++;
    else throw new Error(`summarizeChecks: verdict "${c.verdict}" 越界`);
  }
  s.applicable = s.pass + s.fail;
  return s;
}

/**
 * 装配报告。models: [{ model, checks[], warns? }]（warns 仅渲染用，不进封闭键）。
 * summary 恒等式 applicable = pass + fail 在每层断言，违者抛错。
 */
export function buildReport({ domain, models }) {
  if (typeof domain !== 'string' || !domain) throw new Error('buildReport: domain 必填');
  if (!Array.isArray(models)) throw new Error('buildReport: models 必须为数组');
  const out = { schema: SCHEMA, domain, models: [], summary: null };
  let agg = { models: models.length, pass: 0, fail: 0, notApplicable: 0, vacuous: 0, applicable: 0, total: 0 };
  for (const m of models) {
    const checks = m.checks.map((c) => (c && c.assumptions !== undefined ? normalizeCheck(c) : validateCheck(c)));
    const summary = summarizeChecks(checks);
    if (summary.applicable !== summary.pass + summary.fail) {
      throw new Error(`buildReport(${m.model}): summary 恒等式破坏 applicable = pass + fail`);
    }
    out.models.push({ model: m.model, checks, summary });
    agg.pass += summary.pass;
    agg.fail += summary.fail;
    agg.notApplicable += summary.notApplicable;
    agg.vacuous += summary.vacuous;
    agg.total += summary.total;
  }
  agg.applicable = agg.pass + agg.fail;
  if (agg.applicable !== agg.pass + agg.fail) throw new Error('buildReport: summary 恒等式破坏');
  out.summary = agg;
  for (const obj of [out, ...out.models]) {
    for (const k of Object.keys(obj)) {
      const allowed = obj === out ? ['schema', 'domain', 'models', 'summary'] : ['model', 'checks', 'summary'];
      if (!allowed.includes(k)) throw new Error(`buildReport: 封闭键越界 "${k}"`);
    }
  }
  return out;
}

/** 零输出即失败：models 为空 → 非 0；存在 FAIL → 1；否则 0。 */
export function exitCode(report) {
  if (!report || report.schema !== SCHEMA) throw new Error('exitCode: 需要 check-report-v1 报告');
  if (!report.models.length) return 1;
  return report.summary.fail > 0 ? 1 : 0;
}

/**
 * 文本渲染（兼容旧 PASS/FAIL 行 + NOT-APPLICABLE/VACUOUS 行 + 模型块 warns=N）。
 * extraLines(modelName) 允许调用方注入模型块附加行（如 WARN 明细与 warns=N——
 * warns 属调用方配置面，不是 §8 封闭键成员）。
 */
export function renderReport(report, { extraLines = null, totalLine = true } = {}) {
  const lines = [];
  const stripAssumptions = (msg) => String(msg ?? '').replace(/^exact; 封闭世界假设: [^—]+—\s*/, '');
  for (const m of report.models) {
    lines.push(`\n== ${m.model}`);
    for (const c of m.checks) {
      if (c.verdict === 'PASS') {
        lines.push(`PASS  ${c.id}`);
      } else if (c.verdict === 'FAIL') {
        const detail = c.witness ?? c.reason ?? stripAssumptions(c.message) ?? '';
        lines.push(`FAIL  ${c.id}${detail ? '  [' + detail + ']' : ''}`);
      } else if (c.verdict === 'NOT-APPLICABLE') {
        lines.push(`NOT-APPLICABLE(${c.reason})  ${c.id}`);
      } else {
        lines.push(`VACUOUS-BY-CONSTRUCTION(${c.reason})  ${c.id}`);
      }
    }
    for (const l of extraLines ? (extraLines(m) ?? []) : []) lines.push(l);
  }
  if (totalLine) lines.push(`\n总计失败项: ${report.summary.fail}`);
  return lines.join('\n');
}
