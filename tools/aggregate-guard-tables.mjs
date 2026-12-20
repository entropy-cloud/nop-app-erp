#!/usr/bin/env node
// WI12 动态穷举守卫表聚合器：合并 18 个模块分段 → _tmp/guard-table/D.json。
// 权威口径：docs/architecture/state-machine-proof-check.md §6。
// 输出统计行（Bean 数 / assertCan 方法数 / 记录行数 / 错误码种类）+ 每模块分段 sha256。
// 断言 (a)：Bean=105、方法=370（main 口径；另有 2 个测试探针不在本口径）。
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';


const ROOT = process.cwd();
const MODULE_DIRS = [
  'module-aps/erp-aps-service', 'module-assets/erp-ast-service', 'module-b2b/erp-b2b-service',
  'module-contract/erp-ct-service', 'module-crm/erp-crm-service', 'module-cs/erp-cs-service',
  'module-drp/erp-drp-service', 'module-finance/erp-fin-service', 'module-hr/erp-hr-service',
  'module-inventory/erp-inv-service', 'module-logistics/erp-log-service', 'module-maintenance/erp-mnt-service',
  'module-manufacturing/erp-mfg-service', 'module-master-data/erp-md-service', 'module-projects/erp-prj-service',
  'module-purchase/erp-pur-service', 'module-quality/erp-qa-service', 'module-sales/erp-sal-service',
];

function domainOf(moduleDir) {
  return moduleDir.split('/').pop().replace(/^erp-/, '').replace(/-service$/, '');
}

const segments = [];
const allBeans = [];
let methodCount = 0;
let recordCount = 0;
const errorCodes = new Set();
const targetExternals = [];

for (const moduleDir of MODULE_DIRS) {
  const domain = domainOf(moduleDir);
  const file = path.join(ROOT, moduleDir, 'target', 'guard-table', `d-${domain}.json`);
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    console.error(`[aggregate-guard-tables] 分段缺失: ${file}（先跑该模块 mvn test -Dtest=TestErpStateMachineGuardTable）`);
    process.exit(1);
  }
  const doc = JSON.parse(text);
  const sha256 = createHash('sha256').update(text).digest('hex');
  const methods = doc.beans.reduce((s, b) => s + new Set(b.records.map((r) => r.action)).size, 0);
  const records = doc.beans.reduce((s, b) => s + b.records.length, 0);
  for (const b of doc.beans) {
    allBeans.push({ module: domain, ...b });
    for (const r of b.records) if (r.errorCode) errorCodes.add(r.errorCode);
    for (const t of b.targets) if (t.targetExternal) targetExternals.push([b.bean, t.action, t.reason]);
  }
  methodCount += methods;
  recordCount += records;
  segments.push({ module: domain, file: path.relative(ROOT, file), beans: doc.beans.length, methods, records, sha256 });
}

const merged = {
  schema: 'erp-state-machine-guard-table/1',
  generatedBy: 'node tools/aggregate-guard-tables.mjs',
  segments,
  beans: allBeans,
};

const outDir = path.join(ROOT, '_tmp', 'guard-table');
await mkdir(outDir, { recursive: true });
const outFile = path.join(outDir, 'D.json');
await writeFile(outFile, JSON.stringify(merged, null, 1));

console.log(`guard-table-agg: Bean=${allBeans.length} 方法=${methodCount} 记录=${recordCount} 错误码=${errorCodes.size} target-external=${targetExternals.length}`);
for (const s of segments) {
  console.log(`  ${s.module}: beans=${s.beans} methods=${s.methods} records=${s.records} sha256=${s.sha256}`);
}
for (const [bean, action, reason] of targetExternals) {
  console.log(`  target-external: ${bean}#${action} reason=${reason}`);
}

if (allBeans.length !== 105 || methodCount !== 370) {
  console.error(`[aggregate-guard-tables] 统计行偏差：Bean=${allBeans.length}（期望 105）方法=${methodCount}（期望 370）——如偏差为真实回归，按计划口径如实归因登记`);
  process.exit(1);
}
console.log(`[aggregate-guard-tables] D.json sha256=${createHash('sha256').update(JSON.stringify(merged, null, 1)).digest('hex')} → ${path.relative(ROOT, outFile)}`);
