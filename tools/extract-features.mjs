#!/usr/bin/env node
// extract-features.mjs — WI-F1 存量特性盘点：从 docs/requirements、docs/design、docs/context 标题抽取候选特性清单。
//
// Plan: docs/plans/2026-12-20-1-wi-f1-feature-registry.md Phase 2
// Usage:
//   node tools/extract-features.mjs                    # 全量 → docs/requirements/features/_candidates.md
//   node tools/extract-features.mjs --module=sal       # 只输出 sal 候选
//   node tools/extract-features.mjs --out=<path>       # 自定义输出路径
//
// 模块映射规则（成文）：
//   1) 文件路径映射：docs/design/<dir>/ 下的 <dir> 按下表映射到模块前缀；
//      docs/context/ 是跨模块机制文档，路径优先一律映射到 common（先于关键词映射）；
//   2) 标题关键词映射：无路径命中时，按标题中的域关键词（如 /分销|DRP/ → drp）匹配；
//   3) 两者都不命中 → 跳过（跨域/模式类文档不入候选，避免误挂模块）。
// FEATURE 段由标题中的 ASCII 词归并为大写蛇形（1–2 段）；纯中文标题降级为 DOC。
// 扫描结果为空时 fail-fast（exit 2），不静默写空文件。

import { readdir, readFile, writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = path.join(__dirname, '..');

// docs/design 子目录 / docs/requirements 关键词 → 模块前缀（权威：docs/context/feature-module-prefixes.md）
const DIR_TO_MOD = {
  'master-data': 'md', inventory: 'inv', purchase: 'pur', sales: 'sal', finance: 'fin',
  assets: 'ast', projects: 'prj', manufacturing: 'mfg', quality: 'qa', maintenance: 'mnt',
  crm: 'crm', 'customer-service': 'cs', 'human-resource': 'hr', aps: 'aps',
  contract: 'ct', drp: 'drp', logistics: 'log', b2b: 'b2b', notify: 'notify',
};
const KEYWORD_TO_MOD = [
  [/\bDRP\b|分销/, 'drp'], [/\bCRM\b|客户关系/, 'crm'], [/\bAPS\b|高级排程|排程/, 'aps'],
  [/\bB2B\b/, 'b2b'], [/物流|运单|承运/, 'log'], [/合同/, 'ct'], [/通知/, 'notify'],
  [/\bHR\b|人力资源|员工|考勤|薪酬/, 'hr'], [/\bCS\b|客户服务|工单/, 'cs'],
  [/设备维护|维保|点检/, 'mnt'], [/质量|检验|不良/, 'qa'], [/制造|生产|工序|BOM/, 'mfg'],
  [/固定资产|资产卡片|折旧/, 'ast'], [/项目|工时/, 'prj'], [/财务|凭证|总账|应收|应付|结账/, 'fin'],
  [/销售|客户订单|发货/, 'sal'], [/采购|供应商|到货/, 'pur'], [/库存|仓|库位|批次|盘点/, 'inv'], [/主数据|物料|客户档案/, 'md'],
];

const args = process.argv.slice(2);
const moduleArg = (args.find((a) => a.startsWith('--module=')) || '').split('=')[1] || null;
const outArg = (args.find((a) => a.startsWith('--out=')) || '').split('=')[1]
  || 'docs/requirements/features/_candidates.md';

function featureSlug(title) {
  const words = (title.match(/[A-Za-z][A-Za-z0-9]+/g) || []).map((w) => w.toUpperCase());
  if (!words.length) return 'DOC';
  return words.slice(0, 2).join('_');
}

async function walkMd(dir) {
  const out = [];
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await walkMd(p));
    else if (e.isFile() && e.name.endsWith('.md') && e.name !== 'README.md') out.push(p);
  }
  return out;
}

function mapModule(rel, title, base) {
  if (base === 'docs/context') return 'common';
  const parts = rel.split(path.sep);
  if (parts[0] === 'design' && DIR_TO_MOD[parts[1]]) return DIR_TO_MOD[parts[1]];
  for (const [re, mod] of KEYWORD_TO_MOD) if (re.test(title)) return mod;
  return null;
}

const candidates = new Map(); // mod -> Map(title -> {feature, sources[]})
let headingCount = 0;

for (const base of ['docs/requirements', 'docs/design', 'docs/context']) {
  const files = await walkMd(path.join(rootDir, base));
  for (const file of files) {
    const lines = (await readFile(file, 'utf8')).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^(#{1,4})\s+(.+?)\s*$/);
      if (!m || m[2].includes('目录') && m[1].length <= 2) continue;
      const title = m[2].replace(/[`*_\[\]（）()：:]/g, ' ').trim();
      if (!title) continue;
      const rel = path.relative(path.join(rootDir, base), file);
      const mod = mapModule(rel, title, base);
      if (!mod) continue;
      headingCount++;
      if (!candidates.has(mod)) candidates.set(mod, new Map());
      const byTitle = candidates.get(mod);
      if (!byTitle.has(title)) byTitle.set(title, { feature: featureSlug(title), sources: [] });
      byTitle.get(title).sources.push(`${base}/${rel.split(path.sep).join('/')}:${i + 1}`);
    }
  }
}

if (!headingCount) { console.error('[extract-features] no candidates found (empty scan)'); process.exit(2); }

let out = '# 特性候选清单（生成物，禁止手编辑）\n\n';
out += '> 生成：`node tools/extract-features.mjs`（WI-F1 Phase 2）。人工确认结果写入 `<mod>.features.yaml`（status: accepted/proposed）；拒绝条目在下方逐条标注，不允许静默丢弃。\n';
let total = 0;
const mods = [...candidates.keys()].sort();
for (const mod of mods) {
  if (moduleArg && mod !== moduleArg) continue;
  out += `\n## ${mod.toUpperCase()}\n\n`;
  let n = 0;
  for (const [title, info] of candidates.get(mod)) {
    n++;
    total++;
    out += `- \`${mod.toUpperCase()}-${info.feature}-${String(n).padStart(3, '0')}\` ${title}\n`;
    for (const s of info.sources) out += `  - source: ${s}\n`;
  }
}
if (moduleArg && total === 0) { console.error(`[extract-features] no candidates for module "${moduleArg}"`); process.exit(2); }

const outPath = path.join(rootDir, outArg);
await mkdir(path.dirname(outPath), { recursive: true });
await writeFile(outPath, out);
console.log(`[extract-features] ${total} candidate(s) across ${moduleArg ? 1 : mods.length} module(s) -> ${outArg}`);
