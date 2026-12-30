#!/usr/bin/env node
// export-knowledge.mjs — WI18 KMS 导出信封：把 FEAT/TC/ISSUE/RUN/ANN/DOC 六族登记面导出为
// 带 schemaVersion/sourceCommit/provenance/contentHash/anchors/typedLinks 的知识对象信封。
//
// Plan: docs/plans/knowledge-evidence-traceability/2026-12-22-1120-1-wi18-kms-export-envelope.md
// Spec: docs/roadmaps/knowledge-evidence-traceability-roadmap.md §M6 WI18 · docs/context/id-namespaces.md（族语法）
// Schema authority: docs/architecture/knowledge-export-envelope.md（信封字段唯一表述）
// Related: docs/architecture/ai-annotation-protocol.md · docs/architecture/registry-schema.md §C6（ERP 不写 KMS 仓，
//          导出物落本仓 docs/generated/knowledge-export/，KMS 侧 analyzed/erp-knowledge/ 由 WI19 落地）
//
// Usage:
//   node tools/export-knowledge.mjs              # 生成 docs/generated/knowledge-export/（六族 JSON + manifest）
//   node tools/export-knowledge.mjs --check      # hash 重算 + typed links 可解析 + byte determinism + schemaVersion 一致
//   node tools/export-knowledge.mjs --self-test  # 12 类故障注入 + 绿色零误报（内嵌 fixture，不落盘）
//
// Exit codes: 0 = pass, 1 = 结构违规（dangling link / hash 不一致 / 非确定性 / schemaVersion 漂移 / 自检失败）,
//             2 = 用法错 / IO 或解析失败。
//
// canonical serialization 与 KMS epistemics §4.3 同口径：对象键按 UTF-8 字节序升序（非 JS 字典序近似），
// 无任何空白分隔符；contentHash = sha256(canonicalJson)[hex64 小写]；provenance.rowHash = sha256(canonicalJson(登记行))[hex16]。
//
// 零新增依赖：node 内置 + tools/vendor/js-yaml.mjs。

import { readFile, readdir, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { parseRegistry } from './lib/registry.mjs';
import { load as yamlLoad } from './vendor/js-yaml.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

const SPEC_DOC = 'docs/context/id-namespaces.md';
const FEATURES_DIR = 'docs/requirements/features';
const TEST_CASES = 'docs/testing/test-cases.yaml';
const ISSUES_DIR = 'docs/registries/issues';
const DOC_REGISTRY = 'docs/context/doc-registry.yaml';
const RUN_REGISTRY = 'docs/testing/e2e-runs/registry.yaml';
const ANNOTATIONS_DIR = 'docs/annotations';
const TEST_INDEX = 'docs/generated/test-index.json';
const OUTPUT_DIR = 'docs/generated/knowledge-export';

export const SCHEMA_VERSION = 'knowledge-export/v1';

// typed links 封闭词表（8 型，唯一表述见 docs/architecture/knowledge-export-envelope.md §4）
export const LINK_VOCABULARY = [
  { type: 'covers', from: 'FEAT', to: 'TC' },
  { type: 'covered-by', from: 'TC', to: 'FEAT' },
  { type: 'tracks', from: 'TC', to: 'ISSUE' },
  { type: 'tracked-by', from: 'ISSUE', to: 'TC' },
  { type: 'evidenced-by', from: 'TC', to: 'RUN' },
  { type: 'evidence-for', from: 'RUN', to: 'TC' },
  { type: 'annotates', from: 'ANN', to: 'FEAT' },
  { type: 'documented-in', from: 'DOC', to: 'FEAT' },
];
const LINK_TYPES = new Set(LINK_VOCABULARY.map((l) => l.type));
const LINK_BY_TYPE = new Map(LINK_VOCABULARY.map((l) => [l.type, l]));

// 六族输出文件名（确定性）
export const FAMILY_FILES = {
  FEAT: 'features.json',
  TC: 'test-cases.json',
  ISSUE: 'issues.json',
  RUN: 'runs.json',
  ANN: 'annotations.json',
  DOC: 'docs.json',
};
const FAMILY_ORDER = ['DOC', 'FEAT', 'ISSUE', 'RUN', 'ANN', 'TC']; // 输出按 id 字节序统一排序面

class InputError extends Error {}

// ---------------- canonical 序列化（KMS epistemics §4.3 同口径） ----------------

function byteCompare(a, b) {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ba.compare(bb);
}

// 键按 UTF-8 字节序升序；无空白；数组保持声明顺序；hex16/hash 由调用方先算好再进来。
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort(byteCompare);
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

const sha256hex = (s) => createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex');
const sha256hex16 = (s) => sha256hex(s).slice(0, 16);

function contentHashOf(obj) {
  const { contentHash: _omit, ...rest } = obj;
  return sha256hex(canonicalJson(rest));
}

// ---------------- 登记面读取（失败 = IO/解析错，exit 2） ----------------

function parseYamlOrThrow(text, file) {
  let doc;
  try { doc = yamlLoad(text); } catch (e) { throw new InputError(`${file}: YAML 不可解析: ${String(e.message).split('\n')[0]}`); }
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) throw new InputError(`${file}: YAML 顶层必须是映射`);
  return doc;
}

function parseJsonOrThrow(text, file) {
  try { return JSON.parse(text); } catch (e) { throw new InputError(`${file}: JSON 不可解析: ${e.message}`); }
}

export async function collectData({ readFileFn = readFile, existsFn = existsSync } = {}) {
  const read = async (rel) => readFileFn(path.join(rootDir, rel), 'utf8');

  const features = new Map();
  let featNames = [];
  try { featNames = (await readdir(path.join(rootDir, FEATURES_DIR))).filter((f) => f.endsWith('.features.yaml')).sort(); } catch (e) { throw new InputError(`${FEATURES_DIR}: 目录不可读: ${e.message}`); }
  for (const name of featNames) {
    const rel = `${FEATURES_DIR}/${name}`;
    const reg = parseRegistry(await read(rel), { kind: 'feature-registry', file: rel });
    for (const row of reg.payload.features || []) features.set(row.id, { row, file: rel });
  }

  const tcReg = parseRegistry(await read(TEST_CASES), { kind: 'test-case-registry', file: TEST_CASES });
  const tcs = new Map();
  for (const row of tcReg.payload.testCases || []) tcs.set(row.id, { row, file: TEST_CASES });

  const issues = new Map();
  let issueNames = [];
  try { issueNames = (await readdir(path.join(rootDir, ISSUES_DIR))).filter((f) => f.endsWith('.issues.yaml')).sort(); } catch (e) { throw new InputError(`${ISSUES_DIR}: 目录不可读: ${e.message}`); }
  for (const name of issueNames) {
    const rel = `${ISSUES_DIR}/${name}`;
    const reg = parseRegistry(await read(rel), { kind: 'issue-registry', file: rel });
    for (const row of reg.payload.issues || []) issues.set(row.id, { row, file: rel });
  }

  const docReg = parseRegistry(await read(DOC_REGISTRY), { kind: 'doc-registry', file: DOC_REGISTRY });
  const docs = new Map();
  for (const row of docReg.payload.documents || []) docs.set(row.id, { row, file: DOC_REGISTRY });

  const runReg = parseRegistry(await read(RUN_REGISTRY), { kind: 'run-registry', file: RUN_REGISTRY });
  const runs = new Map();
  const runReports = new Map(); // runId -> tcResults（读 manifest 报告，缺报告 = 空证据面）
  for (const row of runReg.payload.runs || []) {
    runs.set(row.id, { row, file: RUN_REGISTRY });
    const reportPath = row.reportPath;
    if (reportPath && existsFn(path.join(rootDir, reportPath))) {
      try {
        const rep = parseJsonOrThrow(await read(reportPath), reportPath);
        runReports.set(row.id, Array.isArray(rep.tcResults) ? rep.tcResults : []);
      } catch { runReports.set(row.id, []); }
    } else {
      runReports.set(row.id, []);
    }
  }

  const annotations = new Map();
  let annNames = [];
  try { annNames = (await readdir(path.join(rootDir, ANNOTATIONS_DIR))).filter((f) => f.endsWith('.annotations.yaml')).sort(); } catch (e) { throw new InputError(`${ANNOTATIONS_DIR}: 目录不可读: ${e.message}`); }
  for (const name of annNames) {
    const rel = `${ANNOTATIONS_DIR}/${name}`;
    const reg = parseRegistry(await read(rel), { kind: 'annotation-registry', file: rel });
    for (const row of reg.payload.annotations || []) annotations.set(row.id, { row, file: rel });
  }

  const testIndex = parseJsonOrThrow(await read(TEST_INDEX), TEST_INDEX);
  const specByTc = new Map();
  for (const spec of testIndex.fluxSpecs || []) if (spec.tc && !specByTc.has(spec.tc)) specByTc.set(spec.tc, spec.file);

  return { features, tcs, issues, docs, runs, runReports, annotations, specByTc, existsFn };
}

function gitHead() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: rootDir, encoding: 'utf8' }).trim();
  } catch (e) {
    throw new InputError(`git rev-parse HEAD 失败: ${String(e.message).split('\n')[0]}`);
  }
}

// ---------------- 知识对象构建 ----------------

function rowHash(row) {
  return sha256hex16(canonicalJson(row));
}

function anchorLocator(file, id) {
  return `${file}#${id}`;
}

function sortLinks(links) {
  const seen = new Set();
  const uniq = [];
  for (const l of links) {
    const key = `${l.type}\u0000${l.target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniq.push(l);
  }
  uniq.sort((a, b) => byteCompare(a.type, b.type) || byteCompare(a.target, b.target));
  return uniq;
}

function payloadFields(family, row) {
  if (family === 'FEAT') return { title: row.title ?? null, status: row.status ?? null, acceptance: row.acceptance ?? null };
  if (family === 'TC') return { features: row.features ?? [], type: row.type ?? null, automation: row.automation ?? null, owner: row.owner ?? null, issue: row.issue ?? [], status: row.status ?? null };
  if (family === 'ISSUE') return { kind: row.kind ?? null, status: row.status ?? null, severity: row.severity ?? null, owner: row.owner ?? null, affectedFeatures: row.affectedFeatures ?? [], foundBy: row.foundBy ?? null, regression: row.regression ?? null, resolution: row.resolution ?? null };
  if (family === 'RUN') return { commit: row.commit ?? null, startedAt: row.startedAt ?? null, status: row.status ?? null, reportPath: row.reportPath ?? null, summary: row.summary ?? null };
  if (family === 'ANN') return { kind: row.kind ?? null, content: row.content ?? null, source: row.source ?? null, provenance: row.provenance ?? null, review: row.review ?? null };
  if (family === 'DOC') return { path: row.path ?? null, status: row.status ?? null, owner: row.owner ?? null, features: row.features ?? [] };
  throw new InputError(`未知族: ${family}`);
}

function anchorsOf(family, entry, data) {
  const { row, file } = entry;
  if (family === 'FEAT') return { registry: anchorLocator(file, row.id), ownerDoc: row['owner-doc'] ?? null };
  if (family === 'TC') return { registry: anchorLocator(file, row.id), spec: data.specByTc.get(row.id) ?? null };
  if (family === 'ISSUE') return { registry: anchorLocator(file, row.id), foundBy: row.foundBy ?? null };
  if (family === 'RUN') return { registry: anchorLocator(file, row.id), manifest: row.reportPath ?? null };
  if (family === 'ANN') {
    const a = row.anchors ?? {};
    const src = row.source ?? {};
    return {
      registry: anchorLocator(file, row.id),
      featureId: a.featureId ?? null,
      entity: a.entity ?? null,
      stateId: a.stateId ?? null,
      sourceFile: src.file ?? null,
      sourceAnchor: src.anchor ?? null,
    };
  }
  if (family === 'DOC') return { registry: anchorLocator(file, row.id), path: row.path ?? null };
  throw new InputError(`未知族: ${family}`);
}

// 每族必填锚点键（--check 结构校验 + --self-test 故障类 10）
export const ANCHOR_REQUIRED = {
  FEAT: ['registry', 'ownerDoc'],
  TC: ['registry', 'spec'],
  ISSUE: ['registry', 'foundBy'],
  RUN: ['registry', 'manifest'],
  ANN: ['registry', 'featureId', 'entity', 'stateId', 'sourceFile', 'sourceAnchor'],
  DOC: ['registry', 'path'],
};

export function buildFamilyObjects(data, sourceCommit) {
  const out = new Map(); // family -> sorted array of objects

  const make = (family, entry, links) => {
    const { row, file } = entry;
    const obj = {
      id: row.id,
      family,
      schemaVersion: SCHEMA_VERSION,
      sourceCommit,
      provenance: { registry: file, rowHash: rowHash(row) },
      anchors: anchorsOf(family, entry, data),
      typedLinks: sortLinks(links),
      payload: payloadFields(family, row),
    };
    obj.contentHash = contentHashOf(obj);
    return obj;
  };

  // TC→RUN 证据面：RUN 报告 tcResults 中出现的 tc（evidenced-by / evidence-for 双向）
  const runByTc = new Map();
  for (const [runId, results] of data.runReports.entries()) {
    for (const r of results) {
      if (!r || typeof r.tc !== 'string') continue;
      if (!runByTc.has(r.tc)) runByTc.set(r.tc, new Set());
      runByTc.get(r.tc).add(runId);
    }
  }
  const tcsByIssue = new Map();
  for (const [tcId, tc] of data.tcs.entries()) {
    for (const iss of tc.row.issue || []) {
      if (!tcsByIssue.has(iss)) tcsByIssue.set(iss, []);
      tcsByIssue.get(iss).push(tcId);
    }
  }
  const tcsByFeat = new Map();
  for (const [tcId, tc] of data.tcs.entries()) {
    for (const f of tc.row.features || []) {
      if (!tcsByFeat.has(f)) tcsByFeat.set(f, []);
      tcsByFeat.get(f).push(tcId);
    }
  }
  // tracked-by 只来自 TC.issue 权威投影（issue-linkage §3）
  const issuesByTc = new Map();
  for (const [tcId, tc] of data.tcs.entries()) {
    for (const iss of tc.row.issue || []) {
      if (!issuesByTc.has(tcId)) issuesByTc.set(tcId, []);
      issuesByTc.get(tcId).push(iss);
    }
  }

  const families = new Map();

  families.set('FEAT', [...data.features.entries()].map(([id, entry]) =>
    make('FEAT', entry, (tcsByFeat.get(id) || []).map((tc) => ({ type: 'covers', target: tc })))));

  families.set('TC', [...data.tcs.entries()].map(([id, entry]) => {
    const links = [
      ...(entry.row.features || []).map((f) => ({ type: 'covered-by', target: f })),
      ...(entry.row.issue || []).map((i) => ({ type: 'tracks', target: i })),
      ...[...(runByTc.get(id) || [])].map((r) => ({ type: 'evidenced-by', target: r })),
    ];
    return make('TC', entry, links);
  }));

  families.set('ISSUE', [...data.issues.entries()].map(([id, entry]) =>
    make('ISSUE', entry, (tcsByIssue.get(id) || []).map((tc) => ({ type: 'tracked-by', target: tc })))));

  families.set('RUN', [...data.runs.entries()].map(([id, entry]) => {
    const tcs = new Set((data.runReports.get(id) || []).map((r) => r && r.tc).filter(Boolean));
    return make('RUN', entry, [...tcs].map((tc) => ({ type: 'evidence-for', target: tc })));
  }));

  families.set('ANN', [...data.annotations.entries()].map(([id, entry]) => {
    const fid = (entry.row.anchors ?? {}).featureId;
    return make('ANN', entry, fid ? [{ type: 'annotates', target: fid }] : []);
  }));

  families.set('DOC', [...data.docs.entries()].map(([id, entry]) =>
    make('DOC', entry, (entry.row.features || []).map((f) => ({ type: 'documented-in', target: f })))));

  for (const [family, arr] of families.entries()) {
    arr.sort((a, b) => byteCompare(a.id, b.id));
    out.set(family, arr);
  }
  return out;
}

// ---------------- 输出序列化与 manifest ----------------

export function serializeFamilyFile(objects) {
  return `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, objects }, null, 2)}\n`;
}

export function buildManifest(familyObjects, sourceCommit) {
  const files = [];
  const families = {};
  let total = 0;
  for (const family of FAMILY_ORDER) {
    const arr = familyObjects.get(family) || [];
    const file = FAMILY_FILES[family];
    files.push({ file, sha256: sha256hex(serializeFamilyFile(arr)) });
    families[family] = { file, count: arr.length };
    total += arr.length;
  }
  files.sort((a, b) => byteCompare(a.file, b.file));
  return {
    canonicalRule: 'keys-sorted-utf8-byte-order-ascending; no-whitespace; contentHash=sha256-hex64; provenance.rowHash=sha256-hex16',
    families,
    files,
    generator: 'tools/export-knowledge.mjs',
    schemaVersion: SCHEMA_VERSION,
    sourceCommit,
    typedLinkVocabulary: LINK_VOCABULARY.map((l) => l.type),
    total,
  };
}

export function manifestBytes(manifest) {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

// ---------------- 校验（默认生成 / --check / --self-test 共用） ----------------

export function validateArtifacts({ familyObjects, manifest, familyBytes, manifestText, resolveSets }) {
  const violations = [];
  const fail = (msg) => violations.push(msg);
  const famOf = (id) => {
    for (const [fam, def] of Object.entries(resolveSets.familyRes)) if (def.re.test(id)) return fam;
    return null;
  };

  // 1) schemaVersion 一致（对象 × manifest）
  for (const [family, arr] of familyObjects.entries()) {
    for (const obj of arr) {
      if (obj.schemaVersion !== SCHEMA_VERSION) fail(`${family}/${obj.id}: schemaVersion 非 ${SCHEMA_VERSION}: ${obj.schemaVersion}`);
      if (typeof obj.sourceCommit !== 'string' || !/^[0-9a-f]{40}$/.test(obj.sourceCommit)) fail(`${family}/${obj.id}: sourceCommit 缺失或非 40 位 hex`);
      if (obj.contentHash !== contentHashOf(obj)) fail(`${family}/${obj.id}: contentHash 重算不一致`);
    }
  }
  if (manifest.schemaVersion !== SCHEMA_VERSION) fail(`manifest: schemaVersion 非 ${SCHEMA_VERSION}: ${manifest.schemaVersion}`);
  if (typeof manifest.sourceCommit !== 'string' || !/^[0-9a-f]{40}$/.test(manifest.sourceCommit)) fail('manifest: sourceCommit 缺失或非 40 位 hex');
  for (const [family, arr] of familyObjects.entries()) {
    for (const obj of arr) {
      if (manifest.sourceCommit && obj.sourceCommit && manifest.sourceCommit !== obj.sourceCommit) fail(`${family}/${obj.id}: sourceCommit 与 manifest 不一致`);
      if (obj.schemaVersion && manifest.schemaVersion && obj.schemaVersion !== manifest.schemaVersion) fail(`${family}/${obj.id}: schemaVersion 与 manifest 不一致`);
    }
  }

  // 2) 重复 id
  for (const [family, arr] of familyObjects.entries()) {
    const seen = new Set();
    for (const obj of arr) {
      if (seen.has(obj.id)) fail(`${family}: 重复对象 id: ${obj.id}`);
      seen.add(obj.id);
    }
  }

  // 3) 必填锚点键存在
  for (const [family, arr] of familyObjects.entries()) {
    for (const obj of arr) {
      for (const key of ANCHOR_REQUIRED[family] || []) {
        if (!(key in (obj.anchors || {}))) fail(`${family}/${obj.id}: anchors 缺必填键 ${key}`);
      }
    }
  }

  // 4) typed links：封闭词表 + 方向 + 可解析（dangling = 结构违规）
  for (const [family, arr] of familyObjects.entries()) {
    for (const obj of arr) {
      const prev = [];
      for (const l of obj.typedLinks || []) {
        const def = LINK_BY_TYPE.get(l.type);
        if (!def) { fail(`${family}/${obj.id}: 未知 link type: ${l.type}`); continue; }
        if (def.from !== family) fail(`${family}/${obj.id}: link type ${l.type} 不允许从 ${family} 发出`);
        const fam = famOf(l.target);
        if (!fam) { fail(`${family}/${obj.id}: dangling link ${l.type} -> ${l.target}（目标不属任何已登记族）`); continue; }
        if (fam !== def.to) fail(`${family}/${obj.id}: link type ${l.type} 目标族应为 ${def.to}，实为 ${fam}: ${l.target}`);
        if (!(resolveSets.registered[fam] || new Set()).has(l.target)) fail(`${family}/${obj.id}: dangling link ${l.type} -> ${l.target}（${fam} 未登记）`);
        if (prev.some((p) => p.type === l.type && p.target === l.target)) fail(`${family}/${obj.id}: 重复 link ${l.type} -> ${l.target}`);
        prev.push(l);
      }
      // 排序不变量
      const links = obj.typedLinks || [];
      for (let i = 1; i < links.length; i++) {
        if (byteCompare(links[i - 1].type, links[i].type) > 0 || (links[i - 1].type === links[i].type && byteCompare(links[i - 1].target, links[i].target) > 0)) {
          fail(`${family}/${obj.id}: typedLinks 未按 (type,target) 字节序升序`);
          break;
        }
      }
    }
  }

  // 5) 逆link 对称性（covers↔covered-by / tracks↔tracked-by / evidenced-by↔evidence-for）
  const hasLink = (family, id, type, target) =>
    (familyObjects.get(family) || []).some((o) => o.id === id && (o.typedLinks || []).some((l) => l.type === type && l.target === target));
  const INVERSES = { covers: ['TC', 'covered-by'], 'covered-by': ['FEAT', 'covers'], tracks: ['ISSUE', 'tracked-by'], 'tracked-by': ['TC', 'tracks'], 'evidenced-by': ['RUN', 'evidence-for'], 'evidence-for': ['TC', 'evidenced-by'] };
  for (const [family, arr] of familyObjects.entries()) {
    for (const obj of arr) {
      for (const l of obj.typedLinks || []) {
        const inv = INVERSES[l.type];
        if (!inv) continue;
        const [invFamily, invType] = inv;
        if (!hasLink(invFamily, l.target, invType, obj.id)) fail(`${family}/${obj.id}: 缺逆 link ${invType}（${invFamily}/${l.target} 应 ${invType} -> ${obj.id}）`);
      }
    }
  }

  // 6) byte determinism：序列化两次逐字节一致 + 与落盘字节一致
  for (const [family, arr] of familyObjects.entries()) {
    const b1 = serializeFamilyFile(arr);
    const b2 = serializeFamilyFile(JSON.parse(JSON.stringify(arr)));
    if (b1 !== b2) fail(`${family}: 序列化非确定（两次生成字节不一致）`);
    if (familyBytes && familyBytes.get(family) !== undefined && familyBytes.get(family) !== b1) fail(`${FAMILY_FILES[family]}: 落盘字节与再生成不一致（漂移或手编辑）`);
  }
  if (manifestText !== undefined) {
    const m1 = manifestBytes(manifest);
    if (manifestText !== m1) fail('manifest.json: 落盘字节与再生成不一致（漂移或手编辑）');
  }

  // 7) manifest files 段与实际字节一致
  for (const entry of manifest.files || []) {
    const family = Object.entries(FAMILY_FILES).find(([, f]) => f === entry.file)?.[0];
    if (!family) { fail(`manifest: 未知文件 ${entry.file}`); continue; }
    const bytes = serializeFamilyFile(familyObjects.get(family) || []);
    if (entry.sha256 !== sha256hex(bytes)) fail(`manifest: ${entry.file} sha256 不一致`);
  }

  return violations;
}

function resolveSetsFromData(data, { parseSpecDoc }) {
  // 族语法来自 id-namespaces.md SSOT（复用 check-id-lifecycle 解析器），不在本工具内嵌第二份族正则。
  return {
    registered: {
      FEAT: new Set(data.features.keys()),
      TC: new Set(data.tcs.keys()),
      ISSUE: new Set(data.issues.keys()),
      RUN: new Set(data.runs.keys()),
      ANN: new Set(data.annotations.keys()),
      DOC: new Set(data.docs.keys()),
    },
    familyRes: {},
  };
}

async function loadFamilyRegexes() {
  const { parseSpecDoc } = await import('./check-id-lifecycle.mjs');
  const spec = parseSpecDoc(await readFile(path.join(rootDir, SPEC_DOC), 'utf8'));
  if (spec.errors.length) throw new InputError(`${SPEC_DOC}: 族表解析失败: ${spec.errors[0]}`);
  const familyRes = {};
  for (const fam of FAMILY_ORDER) {
    const def = spec.families.get(fam);
    if (!def || !def.re) throw new InputError(`${SPEC_DOC}: 族 ${fam} 语法不可用`);
    familyRes[fam] = def;
  }
  return familyRes;
}

// ---------------- 模式入口 ----------------

async function cmdGenerate() {
  const sourceCommit = gitHead();
  const data = await collectData();
  const familyObjects = buildFamilyObjects(data, sourceCommit);
  const manifest = buildManifest(familyObjects, sourceCommit);
  await mkdir(path.join(rootDir, OUTPUT_DIR), { recursive: true });
  for (const [family, arr] of familyObjects.entries()) {
    await writeFile(path.join(rootDir, OUTPUT_DIR, FAMILY_FILES[family]), serializeFamilyFile(arr), 'utf8');
  }
  await writeFile(path.join(rootDir, OUTPUT_DIR, 'manifest.json'), manifestBytes(manifest), 'utf8');
  console.log(`export: ${OUTPUT_DIR}/ 六族 + manifest 写出（sourceCommit ${sourceCommit.slice(0, 12)}，对象 ${manifest.total}）`);
  for (const family of FAMILY_ORDER) console.log(`  ${family}: ${manifest.families[family].count} -> ${FAMILY_FILES[family]}`);
  return 0;
}

async function cmdCheck() {
  const data = await collectData();
  const familyRes = await loadFamilyRegexes();
  const manifestPath = path.join(rootDir, OUTPUT_DIR, 'manifest.json');
  if (!existsSync(manifestPath)) {
    console.error(`check: ${OUTPUT_DIR}/manifest.json 不存在（先运行生成）`);
    return 1;
  }
  const manifest = parseJsonOrThrow(await readFile(manifestPath, 'utf8'), `${OUTPUT_DIR}/manifest.json`);
  // 以 manifest.sourceCommit 重建（HEAD 演进不应使历史导出物变红；漂移由生成动作负责）
  const familyObjects = buildFamilyObjects(data, manifest.sourceCommit);
  const familyBytes = new Map();
  for (const family of FAMILY_ORDER) {
    const p = path.join(rootDir, OUTPUT_DIR, FAMILY_FILES[family]);
    familyBytes.set(family, existsSync(p) ? await readFile(p, 'utf8') : undefined);
  }
  const manifestText = await readFile(manifestPath, 'utf8');
  const registered = {
    FEAT: new Set(data.features.keys()),
    TC: new Set(data.tcs.keys()),
    ISSUE: new Set(data.issues.keys()),
    RUN: new Set(data.runs.keys()),
    ANN: new Set(data.annotations.keys()),
    DOC: new Set(data.docs.keys()),
  };
  const violations = validateArtifacts({ familyObjects, manifest, familyBytes, manifestText, resolveSets: { registered, familyRes } });
  if (violations.length) {
    console.error(`check: FAIL（${violations.length} 条结构违规）`);
    for (const v of violations) console.error(`  ${v}`);
    return 1;
  }
  console.log(`check: pass（${manifest.total} 对象 · hash 重算一致 · typed links 全可解析 · byte determinism · schemaVersion ${SCHEMA_VERSION} 一致）`);
  return 0;
}

// ---------------- --self-test：12 类故障注入 + 绿色零误报（内嵌 fixture，不落盘） ----------------

export function selfTest() {
  const results = [];
  const record = (name, ok, detail = '') => results.push({ name, ok, detail });

  const commit = 'a'.repeat(40);
  const mkEntry = (file, row) => ({ row, file });
  const baseData = () => ({
    features: new Map([
      ['FEAT-A-001', mkEntry('docs/requirements/features/a.features.yaml', { id: 'FEAT-A-001', title: 'A 功能', status: 'accepted', 'owner-doc': 'docs/design/a.md' })],
      ['FEAT-B-001', mkEntry('docs/requirements/features/b.features.yaml', { id: 'FEAT-B-001', title: 'B 功能', status: 'accepted', 'owner-doc': null })],
    ]),
    tcs: new Map([
      ['TC-A-0001', mkEntry(TEST_CASES, { id: 'TC-A-0001', features: ['FEAT-A-001'], issue: ['ISSUE-A-0001'], type: 'e2e', automation: 'automated', owner: 'a', status: 'active' })],
    ]),
    issues: new Map([
      ['ISSUE-A-0001', mkEntry('docs/registries/issues/a.issues.yaml', { id: 'ISSUE-A-0001', kind: 'defect', status: 'open', severity: 'minor', owner: 'a', affectedFeatures: ['FEAT-A-001'], foundBy: 'e2e-run:RUN-X' })],
    ]),
    runs: new Map([
      ['RUN-20260101T000000Z-x', mkEntry(RUN_REGISTRY, { id: 'RUN-20260101T000000Z-x', commit, startedAt: '2026-01-01T00:00:00Z', status: 'recorded', reportPath: 'docs/testing/e2e-runs/RUN-X/report.json', summary: { total: 1, passed: 1, failed: 0, skipped: 0 } })],
    ]),
    runReports: new Map([
      ['RUN-20260101T000000Z-x', [{ tc: 'TC-A-0001', spec: 'tests/e2e/x.flux-spec.ts', status: 'passed' }]],
    ]),
    annotations: new Map([
      ['ANN-A-001', mkEntry('docs/annotations/a.annotations.yaml', { id: 'ANN-A-001', kind: 'derived', anchors: { featureId: 'FEAT-A-001', entity: 'ErpA', stateId: 'OPEN' }, content: 'c', source: { file: 'a.fsm.xml', anchor: 'open' }, provenance: { aiModel: 'm', session: 's', date: '2026-01-01' }, review: { status: 'pending' } })],
    ]),
    docs: new Map([
      ['DOC-0001', mkEntry(DOC_REGISTRY, { id: 'DOC-0001', path: 'docs/design/a.md', status: 'active', owner: 'a', features: ['FEAT-A-001'] })],
    ]),
    specByTc: new Map([['TC-A-0001', 'tests/e2e/x.flux-spec.ts']]),
    existsFn: () => true,
  });
  const familyRes = {
    FEAT: { re: /^[A-Z][A-Z0-9]*-[A-Z][A-Z0-9]*(?:_[A-Z][A-Z0-9]*)?-\d{3}$/ },
    TC: { re: /^TC-[A-Z][A-Z0-9]*-\d{4}$/ },
    ISSUE: { re: /^ISSUE-[A-Z][A-Z0-9]*-\d{4}$/ },
    RUN: { re: /^RUN-\d{8}T\d{6}Z(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?$/ },
    ANN: { re: /^ANN-[A-Z][A-Z0-9]*-\d{3}$/ },
    DOC: { re: /^DOC-\d{4}$/ },
  };
  const registered = (data) => ({
    FEAT: new Set(data.features.keys()),
    TC: new Set(data.tcs.keys()),
    ISSUE: new Set(data.issues.keys()),
    RUN: new Set(data.runs.keys()),
    ANN: new Set(data.annotations.keys()),
    DOC: new Set(data.docs.keys()),
  });
  const validate = (data, overrides = {}) => {
    const familyObjects = overrides.familyObjects || buildFamilyObjects(data, commit);
    const manifest = overrides.manifest !== undefined ? overrides.manifest : buildManifest(familyObjects, commit);
    return validateArtifacts({
      familyObjects,
      manifest,
      familyBytes: overrides.familyBytes,
      manifestText: overrides.manifestText !== undefined ? overrides.manifestText : manifestBytes(manifest),
      resolveSets: { registered: registered(data), familyRes },
    });
  };
  const expectFail = (name, data, overrides = {}, match = null) => {
    const v = validate(data, overrides);
    const hit = match ? v.some((x) => x.includes(match)) : v.length > 0;
    record(name, hit, hit ? `抓出 ${v.length} 条${match ? `（含 ${match}）` : ''}` : `未抓出${match ? `（期望含 ${match}）` : ''}`);
  };

  // 绿色零误报
  const green = validate(baseData());
  record('green-zero-false-positive', green.length === 0, green.length === 0 ? '0 违规' : `意外违规: ${green[0]}`);

  // 1 dangling link（未知目标 id）
  {
    const d = baseData();
    d.tcs.get('TC-A-0001').row.features.push('FEAT-A-999');
    expectFail('01-dangling-link-unknown-target', d, {}, 'dangling link');
  }
  // 2 link 目标族错误（covered-by 指向 ISSUE id）
  {
    const d = baseData();
    d.tcs.get('TC-A-0001').row.features.push('ISSUE-A-0001');
    expectFail('02-link-target-family-mismatch', d, {}, '目标族应为');
  }
  // 3 封闭词表外 link type
  {
    const d = baseData();
    const objs = buildFamilyObjects(d, commit);
    objs.get('FEAT')[0].typedLinks.push({ type: 'relates-to', target: 'TC-A-0001' });
    objs.get('FEAT')[0].typedLinks.sort((a, b) => byteCompare(a.type, b.type) || byteCompare(a.target, b.target));
    expectFail('03-unknown-link-type', d, { familyObjects: objs, manifest: buildManifest(objs, commit) }, '未知 link type');
  }
  // 4 contentHash 篡改
  {
    const d = baseData();
    const objs = buildFamilyObjects(d, commit);
    objs.get('FEAT')[0].contentHash = '0'.repeat(64);
    expectFail('04-content-hash-tamper', d, { familyObjects: objs, manifest: buildManifest(objs, commit) }, 'contentHash 重算不一致');
  }
  // 5 对象 schemaVersion 漂移
  {
    const d = baseData();
    const objs = buildFamilyObjects(d, commit);
    objs.get('FEAT')[0].schemaVersion = 'knowledge-export/v2';
    expectFail('05-object-schema-version-drift', d, { familyObjects: objs, manifest: buildManifest(objs, commit) }, 'schemaVersion 非');
  }
  // 6 manifest schemaVersion 与对象不一致
  {
    const d = baseData();
    const objs = buildFamilyObjects(d, commit);
    const m = buildManifest(objs, commit);
    m.schemaVersion = 'knowledge-export/v0';
    expectFail('06-manifest-schema-version-drift', d, { familyObjects: objs, manifest: m }, 'manifest: schemaVersion');
  }
  // 7 sourceCommit 缺失
  {
    const d = baseData();
    const objs = buildFamilyObjects(d, commit);
    delete objs.get('FEAT')[0].sourceCommit;
    expectFail('07-source-commit-missing', d, { familyObjects: objs, manifest: buildManifest(objs, commit) }, 'sourceCommit');
  }
  // 8 缺逆 link（TC 覆盖 FEAT 但 FEAT 无 covers）
  {
    const d = baseData();
    const objs = buildFamilyObjects(d, commit);
    const feat = objs.get('FEAT')[0];
    feat.typedLinks = feat.typedLinks.filter((l) => l.type !== 'covers');
    expectFail('08-missing-inverse-link', d, { familyObjects: objs, manifest: buildManifest(objs, commit) }, '缺逆 link');
  }
  // 9 重复对象 id
  {
    const d = baseData();
    const objs = buildFamilyObjects(d, commit);
    objs.get('FEAT').push(JSON.parse(JSON.stringify(objs.get('FEAT')[0])));
    expectFail('09-duplicate-object-id', d, { familyObjects: objs, manifest: buildManifest(objs, commit) }, '重复对象 id');
  }
  // 10 anchors 缺必填键
  {
    const d = baseData();
    const objs = buildFamilyObjects(d, commit);
    delete objs.get('ANN')[0].anchors.sourceAnchor;
    expectFail('10-anchor-required-key-missing', d, { familyObjects: objs, manifest: buildManifest(objs, commit) }, 'anchors 缺必填键');
  }
  // 11 落盘字节漂移（byte determinism）
  {
    const d = baseData();
    const objs = buildFamilyObjects(d, commit);
    const drifted = new Map([[ 'FEAT', `${serializeFamilyFile(objs.get('FEAT'))}\n` ]]);
    expectFail('11-byte-drift-on-disk', d, { familyObjects: objs, manifest: buildManifest(objs, commit), familyBytes: drifted }, '落盘字节与再生成不一致');
  }
  // 12 canonical 键序破坏（注入未按字节序的 manifest 文件字节）
  {
    const d = baseData();
    const objs = buildFamilyObjects(d, commit);
    const m = buildManifest(objs, commit);
    const shuffled = JSON.stringify({ sourceCommit: m.sourceCommit, schemaVersion: m.schemaVersion, total: m.total, canonicalRule: m.canonicalRule, families: m.families, files: m.files, generator: m.generator, typedLinkVocabulary: m.typedLinkVocabulary }, null, 2) + '\n';
    expectFail('12-manifest-bytes-drift', d, { familyObjects: objs, manifest: m, manifestText: shuffled }, 'manifest.json: 落盘字节与再生成不一致');
  }
  // 13（附加）canonicalJson 键序性质：字节序 ≠ JS 字典序时可区分
  {
    const obj = { 'a': 1, 'A': 2, '_b': 3 };
    const c = canonicalJson(obj);
    const jsOrder = JSON.stringify(obj);
    record('13-canonical-byte-order-vs-js-order', c !== jsOrder && c.indexOf('"A"') < c.indexOf('"a"'), c);
  }

  const failed = results.filter((r) => !r.ok);
  for (const r of results) console.log(`  ${r.ok ? 'ok' : 'FAIL'} ${r.name}${r.ok && !r.detail.startsWith('0') ? ` — ${r.detail}` : r.ok ? '' : ` — ${r.detail}`}`);
  console.log(`self-test: ${failed.length ? `FAIL（${failed.length} 项）` : `pass（12 类故障注入 + 2 项性质断言 + 绿色零误报，全抓出/零误报）`}`);
  return failed.length ? 1 : 0;
}

async function main() {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--self-test')) process.exit(selfTest());
    if (args.includes('--check')) process.exit(await cmdCheck());
    if (args.some((a) => a.startsWith('-'))) {
      console.error('usage: node tools/export-knowledge.mjs [--check] [--self-test]');
      process.exit(2);
    }
    process.exit(await cmdGenerate());
  } catch (e) {
    if (e instanceof InputError) {
      console.error(`export-knowledge: ${e.message}`);
      process.exit(2);
    }
    throw e;
  }
}

main().catch((e) => { console.error(e); process.exit(2); });
