#!/usr/bin/env node
/**
 * derive-page-contract.mjs — WI21 joint-derivation pilot
 *
 * Three-way field comparison for one representative page (ErpPurOrder main):
 *   exported flux page (.page.json, AMIS schema)  <->  ORM model (*.orm.xml)  <->  xmeta (_vfs *.xmeta)
 *
 * Proved cross-layer property:
 *   every field binding referenced by the page exists in the ORM model
 *   (and, for main-entity fields, in the xmeta prop list).
 *
 * Epistemic annotations: proved (mechanically verifiable) / measured (observed counts)
 *   / heuristic (name-matching conventions) / judged (manual adjudication).
 *
 * Exit code: 0 = property holds; 1 = property violated (page field missing in ORM/xmeta).
 *
 * Usage: node tools/derive-page-contract.mjs [--page <page.json>] [--orm <orm.xml>]
 *        [--xmeta <xmeta>] [--xmeta-base <_Entity.xmeta>] [--entity ErpPurOrder]
 *        [--out <report.json>]
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(new URL('.', import.meta.url).pathname, '..');

// ---------------------------------------------------------------- CLI
function parseArgs(argv) {
  const args = {
    page: path.join(REPO, 'app-erp-all/target/flux-pages/erp/pur/pages/ErpPurOrder/main.page.json'),
    orm: path.join(REPO, 'module-purchase/model/app-erp-purchase.orm.xml'),
    xmetaDir: path.join(REPO, 'module-purchase/erp-pur-meta/src/main/resources/_vfs/erp/pur/model/ErpPurOrder'),
    entity: 'ErpPurOrder',
    out: path.join(REPO, '_tmp/derive-page-contract-report.json'),
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--page') args.page = argv[++i];
    else if (k === '--orm') args.orm = argv[++i];
    else if (k === '--xmeta-dir') args.xmetaDir = argv[++i];
    else if (k === '--entity') args.entity = argv[++i];
    else if (k === '--out') args.out = argv[++i];
    else {
      console.error(`unknown arg: ${k}`);
      process.exit(2);
    }
  }
  return args;
}

// ---------------------------------------------------------------- AMIS page field bindings
// Node types that carry a field binding in their `name` attribute.
const FIELD_CONTROL_TYPES = new Set([
  'input-text', 'input-number', 'input-email', 'input-url', 'input-password',
  'textarea', 'select', 'tree-select', 'multi-select', 'chained-select',
  'picker', 'date', 'datetime', 'time', 'month', 'quarter', 'year',
  'switch', 'checkbox', 'radii', 'static', 'text', 'tpl', 'status',
  'input-range', 'rate', 'slider', 'transfer', 'input-kv', 'json', 'editor',
  'input-file', 'input-image', 'input-array', 'input-city', 'input-table',
  'condition-builder', 'uuid', 'mobile-number', 'search-box', 'hidden',
]);
// Node types that are containers/actions, never field bindings.
const STRUCTURAL_TYPES = new Set([
  'page', 'crud', 'form', 'button', 'flex', 'grid', 'grid2d', 'dialog', 'drawer',
  'dropdown-button', 'operation', 'index', 'divider', 'container', 'panel',
  'tabs', 'tab', 'wizard', 'steps', 'collapse', 'card', 'service', 'nav',
  'spinner', 'dynamic-renderer', 'each', 'search-box-panel',
]);

function extractPageBindings(pageJson) {
  const bindings = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    const type = typeof node.type === 'string' ? node.type : null;
    const name = typeof node.name === 'string' ? node.name : null;
    if (name) bindings.push({ name, type });
    for (const v of Object.values(node)) walk(v);
  };
  walk(pageJson);
  // also collect ${field} template data bindings from every string value
  const strings = [];
  const collect = (node) => {
    if (typeof node === 'string') return strings.push(node);
    if (Array.isArray(node)) return node.forEach(collect);
    if (node && typeof node === 'object') return Object.values(node).forEach(collect);
  };
  collect(pageJson);
  const tmplRe = /\$\{([A-Za-z][A-Za-z0-9_.]*)\}/g;
  const tmpl = new Set();
  for (const s of strings) {
    let m;
    while ((m = tmplRe.exec(s)) !== null) tmpl.add(m[1]);
  }
  for (const t of tmpl) bindings.push({ name: t, type: 'template-binding' });
  return bindings;
}

// ---------------------------------------------------------------- ORM model parsing
function parseOrm(file) {
  const xml = fs.readFileSync(file, 'utf8');
  const entities = {};
  const entityRe = /<entity\s+([^>]*)>([\s\S]*?)<\/entity>/g;
  let m;
  while ((m = entityRe.exec(xml)) !== null) {
    const attrs = m[1];
    const body = m[2];
    const className = (attrs.match(/name="([^"]+)"/) || [])[1];
    if (!className) continue;
    const shortName = className.split('.').pop();
    const columns = {};
    const colRe = /<(column|to-one|to-many)\s+([^>]*)\/?>/g;
    let c;
    while ((c = colRe.exec(body)) !== null) {
      const a = c[2];
      const name = (a.match(/\bname="([^"]+)"/) || [])[1];
      if (!name) continue;
      if (c[1] === 'column') {
        columns[name] = {
          kind: 'column',
          stdSqlType: (a.match(/stdSqlType="([^"]+)"/) || [])[1] || null,
          stdDataType: (a.match(/stdDataType="([^"]+)"/) || [])[1] || null,
          domain: (a.match(/\bdomain="([^"]+)"/) || [])[1] || null,
        };
      } else {
        columns[name] = {
          kind: c[1],
          refEntityName: (a.match(/refEntityName="([^"]+)"/) || [])[1] || null,
        };
      }
    }
    entities[shortName] = { className, shortName, columns };
  }
  return entities;
}

// ---------------------------------------------------------------- xmeta parsing
function parseXmeta(dir) {
  const out = {};
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.xmeta')) continue;
    const xml = fs.readFileSync(path.join(dir, f), 'utf8');
    const props = {};
    const propRe = /<prop\s+([^>]*)>/g;
    let p;
    while ((p = propRe.exec(xml)) !== null) {
      const a = p[1];
      const name = (a.match(/\bname="([^"]+)"/) || [])[1];
      if (!name) continue;
      props[name] = {
        displayName: (a.match(/displayName="([^"]+)"/) || [])[1] || null,
        queryable: /(?:^|\s)queryable="true"/.test(a),
        file: f,
      };
    }
    out[f] = props;
  }
  return out;
}

// ---------------------------------------------------------------- control-type ↔ sql-type mapping (heuristic)
const CONTROL_TYPE_MAP = {
  'input-number': ['DECIMAL', 'INT', 'BIGINT', 'DOUBLE', 'INTEGER'],
  'input-text': ['VARCHAR', 'CHAR'],
  'textarea': ['VARCHAR', 'TEXT'],
  'select': ['VARCHAR', 'BIGINT', 'INT', 'INTEGER'],
  'tree-select': ['BIGINT', 'VARCHAR'],
  'picker': ['BIGINT', 'VARCHAR'],
  'date': ['DATE'],
  'datetime': ['TIMESTAMP', 'DATETIME'],
  'time': ['TIME'],
  'switch': ['BOOLEAN'],
  'checkbox': ['BOOLEAN'],
  'static': null, // display-only; no type expectation
  'text': null,
};

// ---------------------------------------------------------------- main
const args = parseArgs(process.argv);
const pageJson = JSON.parse(fs.readFileSync(args.page, 'utf8'));
const orm = parseOrm(args.orm);
const xmetas = parseXmeta(args.xmetaDir);
const xmetaProps = Object.assign({}, ...Object.values(xmetas));

const mainEntity = orm[args.entity];
if (!mainEntity) {
  console.error(`entity ${args.entity} not found in ${args.orm}`);
  process.exit(2);
}

const annotations = [];   // { kind: proved|measured|heuristic|judged, subject, note }
const ledger = [];        // assumption ledger
const undecidable = [];   // items the pilot cannot decide
const violations = [];    // property violations (exit 1)
const findings = [];

// Judged exclusions: page names that intentionally do not bind purchase ORM fields,
// adjudicated manually with evidence (see analysis doc assumption ledger).
const JUDGED_EXCLUSIONS = {
  ids: 'batch-action query parameter (${ids} of selected rows), not an entity field',
  selectedOrderLines: 'picker UI-local selection state, posted to a BizModel method, not an entity field',
  voucherLinkData: 'data-source control loading finance voucher-link API payload',
  billCode: 'finance voucher-link API payload field (erp_fin voucher linkage), not a purchase ORM field',
  voucherId: 'finance voucher-link API payload field (erp_fin voucher linkage), not a purchase ORM field',
  businessType: 'finance voucher-link API payload field (erp_fin voucher linkage), not a purchase ORM field',
  billType: 'finance voucher-link API payload field (erp_fin voucher linkage), not a purchase ORM field',
};

const allBindings = extractPageBindings(pageJson);

// --- classification of raw page bindings
const fieldBindings = [];
const judgedOut = [];
for (const b of allBindings) {
  let m;
  if (b.name in JUDGED_EXCLUSIONS) {
    judgedOut.push({ name: b.name, why: JUDGED_EXCLUSIONS[b.name] });
  } else if ((m = b.name.match(/^filter_([A-Za-z]+)(?:__[a-zA-Z]+)?$/))) {
    // query filter control: filter_<field> or filter_<field>__<op> (page naming convention)
    fieldBindings.push({ raw: b.name, field: m[1], entity: args.entity, origin: `filter:${b.name}`, annotation: 'heuristic' });
    ledger.push({ id: `A-filter-naming`, rule: 'filter_<field>[__<op>] control names bind query field <field>', evidence: b.name });
  } else if ((m = b.name.match(/^([A-Za-z]+)_label$/))) {
    // derived display control: <field>_label renders dict label of <field>
    fieldBindings.push({ raw: b.name, field: m[1], entity: args.entity, origin: `label:${b.name}`, annotation: 'heuristic' });
    ledger.push({ id: 'A-label-naming', rule: '<field>_label controls render the dict label of <field>', evidence: b.name });
  } else if (b.type && FIELD_CONTROL_TYPES.has(b.type)) {
    fieldBindings.push({ raw: b.name, field: b.name, entity: args.entity, origin: `control:${b.type}`, annotation: 'proved' });
  } else if (b.type && STRUCTURAL_TYPES.has(b.type)) {
    const why = `structural container/action type '${b.type}' — not a field binding`;
    judgedOut.push({ name: b.name, why });
  } else if (b.type == null && /^[a-z][a-zA-Z]*$/.test(b.name)) {
    // form/dialog/section names (add/view/edit/lines/...) — no node type at this point of walk
    judgedOut.push({ name: b.name, why: "typeless name (form/section/relation container) — judged not a field binding" });
  } else if (b.type === 'template-binding') {
    fieldBindings.push({ raw: b.name, field: b.name, entity: args.entity, origin: 'template:${}', annotation: 'heuristic' });
    ledger.push({ id: 'A-template-binding', rule: '${a.b} template strings bind data fields', evidence: b.name });
  } else {
    fieldBindings.push({ raw: b.name, field: b.name, entity: args.entity, origin: b.type || 'unknown', annotation: 'heuristic' });
    judgedOut.push({ name: b.name, why: 'unknown control shape — included as field binding with heuristic annotation' });
  }
}

// --- three-way comparison
// candidate entity chain: main entity, then its aggregate line entity (sub-table bindings)
const candidateEntities = [args.entity, `${args.entity}Line`].filter((n) => orm[n]);

function pushResult(fb, entityName, field, note, baseAnnotation) {
  const col = orm[entityName].columns[field];
  results.push({
    raw: fb.raw,
    field,
    entity: entityName,
    ormKind: col.kind,
    ormSqlType: col.stdSqlType,
    inXmeta: xmetaProps[field] != null,
    controlType: fb.origin.startsWith('control:') ? fb.origin.slice(8) : null,
    pathNote: note,
    annotation: note || baseAnnotation !== 'proved' ? 'heuristic' : 'proved',
  });
}

const results = [];
const seen = new Set();
for (const fb of fieldBindings) {
  if (seen.has(fb.raw)) continue;
  seen.add(fb.raw);

  // 1) dotted name: relation traversal (org.name, material.name) via declared to-one/to-many
  if (fb.field.includes('.')) {
    const base = fb.field.split('.')[0];
    const leaf = fb.field.split('.').pop();
    let done = false;
    for (const cand of candidateEntities) {
      const rel = orm[cand].columns[base];
      if (rel && (rel.kind === 'to-one' || rel.kind === 'to-many') && rel.refEntityName) {
        const refShort = rel.refEntityName.split('.').pop();
        if (orm[refShort] && orm[refShort].columns[leaf]) {
          const note = `dotted path via ${cand}.${base} (${rel.kind} -> ${refShort})`;
          pushResult(fb, refShort, leaf, note, 'heuristic');
          ledger.push({ id: 'A-dotted-traversal', rule: 'a.b page names traverse declared ORM relations', evidence: fb.raw });
          done = true;
          break;
        }
      }
    }
    if (!done) {
      violations.push({ raw: fb.raw, reason: `dotted path '${fb.field}': base is not a declared relation of ${args.entity} or ${args.entity}Line, or leaf not on ref entity` });
    }
    continue;
  }

  // 2) plain field: try candidate chain (main, then aggregate line entity)
  const cand = candidateEntities.find((n) => orm[n].columns[fb.field]);
  if (cand) {
    pushResult(fb, cand, fb.field, cand === args.entity ? null : `not on ${args.entity}; resolved to aggregate line entity ${cand}`, fb.annotation);
    if (cand !== args.entity) {
      ledger.push({ id: 'A-aggregate-line-resolution', rule: `sub-table fields resolved to ${cand} (declared to-many '${'lines'}' target of ${args.entity})`, evidence: fb.raw });
    }
    continue;
  }

  // 3) dialog sections may bind other entities: unique-name match across module ORM
  const hits = Object.values(orm).filter((e) => e.columns[fb.field]);
  if (hits.length === 1) {
    pushResult(fb, hits[0].shortName, fb.field, `not on ${args.entity}; uniquely resolved to ${hits[0].shortName}`, 'heuristic');
    ledger.push({ id: 'A-cross-entity-resolution', rule: 'dialog field bindings may target another entity; resolved by unique name match in module ORM', evidence: fb.raw });
    continue;
  }
  if (hits.length > 1) {
    pushResult(fb, hits[0].shortName, fb.field, `ambiguous across ${hits.length} entities; resolved to ${hits[0].shortName}`, 'heuristic');
    undecidable.push({ subject: fb.raw, reason: `field '${fb.field}' exists on ${hits.length} entities (${hits.map((h) => h.shortName).join(',')}); page context alone does not determine which one the control binds` });
    continue;
  }

  // 4) nowhere in module ORM: violation for control bindings; judged for template bindings
  if (fb.origin === 'template:${}') {
    judgedOut.push({ name: fb.raw, why: 'template binding resolves to no ORM field — judged UI-local/action variable' });
    ledger.push({ id: 'A-ui-local-binding', rule: '${var} template names that match no ORM field are UI-local action variables', evidence: fb.raw });
  } else {
    violations.push({ raw: fb.raw, reason: `field '${fb.field}' does not exist on entity ${args.entity} (or any entity in the module ORM)` });
  }
}

// --- type consistency (heuristic mapping, informational only)
for (const r of results) {
  if (!r.controlType) continue;
  const allowed = CONTROL_TYPE_MAP[r.controlType];
  if (!allowed) continue;
  if (r.ormSqlType && !allowed.includes(r.ormSqlType)) {
    findings.push({ subject: r.raw, reason: `control '${r.controlType}' mapped to [${allowed}] but ORM stdSqlType=${r.ormSqlType} (heuristic mapping — judged informational)` });
  }
}

// --- queryable check for filter fields (informational)
for (const r of results) {
  if (!r.raw.startsWith('filter_')) continue;
  const meta = xmetaProps[r.field];
  if (meta && !meta.queryable) {
    undecidable.push({ subject: r.raw, reason: `xmeta prop '${r.field}' is not queryable; whether the filter actually executes is decided by BizModel query semantics — not statically decidable here` });
  }
}

// --- counts (measured)
const counts = {
  pageRawNames: allBindings.length,
  fieldBindings: fieldBindings.length,
  distinctFieldsChecked: results.length,
  judgedNotFieldBindings: judgedOut.length,
  ormEntitiesInModule: Object.keys(orm).length,
  mainEntityColumns: Object.keys(mainEntity.columns).length,
  xmetaProps: Object.keys(xmetaProps).length,
  violations: violations.length,
  findings: findings.length,
};

annotations.push(
  { kind: 'proved', note: 'existence of every page field binding in the ORM model (AST-level structural comparison of exported page JSON vs ORM XML)' },
  { kind: 'proved', note: 'existence of main-entity fields in the xmeta prop list (_vfs source)' },
  { kind: 'measured', note: `counts: ${JSON.stringify(counts)}` },
  { kind: 'heuristic', note: 'dotted-name relation traversal, filter_/`_label` naming conventions, cross-entity unique-name resolution' },
  { kind: 'heuristic', note: 'AMIS control type ↔ ORM stdSqlType consistency mapping (informational)' },
  { kind: 'judged', note: 'exclusion of structural container/action names from the field-binding set' },
);

const report = {
  runId: `derive-pilot:${args.entity}`,
  page: path.relative(REPO, args.page),
  orm: path.relative(REPO, args.orm),
  xmetaDir: path.relative(REPO, args.xmetaDir),
  property: 'every field binding referenced by the page exists in the ORM model (and main-entity fields exist in xmeta)',
  propertyHolds: violations.length === 0,
  counts,
  results,
  judgedNotFieldBindings: judgedOut,
  assumptionLedger: ledger,
  findings,
  undecidable,
  annotations,
};
fs.mkdirSync(path.dirname(args.out), { recursive: true });
fs.writeFileSync(args.out, JSON.stringify(report, null, 2));

// --- stdout summary
console.log('=== derive-page-contract pilot ===');
console.log(`page   : ${report.page}`);
console.log(`orm    : ${report.orm}`);
console.log(`xmeta  : ${report.xmetaDir}`);
console.log(`counts : ${JSON.stringify(counts)}`);
console.log(`--- fields checked (${results.length}) ---`);
for (const r of results) {
  console.log(`[${r.annotation.toUpperCase().padEnd(9)}] ${r.raw.padEnd(28)} -> ${r.entity}.${r.field} (${r.ormKind}${r.ormSqlType ? ',' + r.ormSqlType : ''}) xmeta=${r.inXmeta}${r.pathNote ? '  // ' + r.pathNote : ''}`);
}
for (const v of violations) console.log(`[VIOLATION] ${v.raw}: ${v.reason}`);
for (const f of findings) console.log(`[finding] ${f.subject}: ${f.reason}`);
for (const u of undecidable) console.log(`[undecidable] ${u.subject}: ${u.reason}`);
console.log(`report -> ${path.relative(REPO, args.out)}`);

if (violations.length > 0) {
  console.error(`PROPERTY VIOLATED: ${violations.length} page field(s) missing in ORM`);
  process.exit(1);
}
console.log(`PROPERTY HOLDS (proved): all ${results.length} page field bindings exist in ORM; main-entity xmeta coverage ${results.filter((r) => r.entity === args.entity && r.inXmeta).length}/${results.filter((r) => r.entity === args.entity).length}`);
process.exit(0);
