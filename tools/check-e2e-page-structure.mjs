#!/usr/bin/env node
// Node-side structural checks for flux page sources.
//
// These assertions used to live inside flux-test browser specs, which run
// in-page and cannot read the filesystem. Keeping them here preserves the
// structural coverage while the browser specs keep only runtime behavior.
//
// Usage: node tools/check-e2e-page-structure.mjs
import { readFileSync } from 'node:fs';

const failures = [];

function read(file) {
  return readFileSync(file, 'utf8');
}

function expectMatch(file, text, pattern, message) {
  if (!pattern.test(text)) failures.push(`${file}: ${message}`);
}

function expectNotMatch(file, text, pattern, message) {
  if (pattern.test(text)) failures.push(`${file}: ${message}`);
}

function expectCount(file, actual, expected, message) {
  if (actual !== expected) failures.push(`${file}: ${message} (expected ${expected}, got ${actual})`);
}

// ── Three kanban pages: /r/ direct URLs, no @mutation leftovers ──────────────
const kanbanFiles = [
  'module-projects/erp-prj-web/src/main/resources/_vfs/erp/prj/pages/ErpPrjTask/kanban.flux.yaml',
  'module-cs/erp-cs-web/src/main/resources/_vfs/erp/cs/pages/ErpCsTicket/kanban.flux.yaml',
  'module-crm/erp-crm-web/src/main/resources/_vfs/erp/crm/pages/ErpCrmLead/opportunity-kanban.flux.yaml',
];
for (const file of kanbanFiles) {
  const text = read(file);
  expectNotMatch(file, text, /@mutation:/, 'must not use @mutation:');
}
const prjKanban = read(kanbanFiles[0]);
expectMatch(kanbanFiles[0], prjKanban, /\/r\/ErpPrjTask__startTask/, 'prj branches use /r/ direct form');
expectNotMatch(
  kanbanFiles[0],
  prjKanban,
  /i18nEn: Blocked via kanban drag/,
  'prj data payload carries no stray i18nEn key',
);

// ── Wizard/feedback pages: messages, gates and source limits ────────────────
const periodCloseFile =
  'module-finance/erp-fin-web/src/main/resources/_vfs/erp/fin/pages/period-close-wizard/main.flux.yaml';
const periodClose = read(periodCloseFile);
expectCount(
  periodCloseFile,
  periodClose.match(/messages:/g)?.length ?? 0,
  3,
  'period-close 3 mutation buttons carry messages',
);
expectMatch(periodCloseFile, periodClose, /disabled:\s*\$\{!reverseCloseReason\}/, 'reverse close gated on reason');
expectMatch(
  periodCloseFile,
  periodClose,
  /findList'[\s\S]*?query:\n\s+limit: 200/,
  'period select source carries query limit',
);

const disposalFile =
  'module-assets/erp-ast-web/src/main/resources/_vfs/erp/ast/pages/disposal-wizard/main.page.yaml';
const disposal = read(disposalFile);
expectMatch(
  disposalFile,
  disposal,
  /filter_status__in:\s*\["IN_SERVICE",\s*"IDLE"\]/,
  'assetsData filtered to disposable statuses',
);
expectMatch(disposalFile, disposal, /min: 0/, 'disposalAmount clamped to non-negative');
expectMatch(
  disposalFile,
  disposal,
  /messages:[\s\S]*?then:[\s\S]*?targetId:\s*assetsData/,
  'submit carries messages + then chain',
);

const visitFile =
  'module-maintenance/erp-mnt-web/src/main/resources/_vfs/erp/mnt/pages/visit-wizard/main.flux.yaml';
const visit = read(visitFile);
expectMatch(visitFile, visit, /messages:[\s\S]*?targetId:\s*visitData/, 'visit save carries messages + refresh');

const pdaFile =
  'module-inventory/erp-inv-web/src/main/resources/_vfs/erp/inv/pages/pda-stock-take/main.page.yaml';
expectMatch(pdaFile, read(pdaFile), /min: 0/, 'actualQuantity clamped to non-negative');

const stockFlowFile =
  'module-inventory/erp-inv-web/src/main/resources/_vfs/erp/inv/pages/stock-take-flow/main.page.yaml';
const stockFlow = read(stockFlowFile);
expectNotMatch(
  stockFlowFile,
  stockFlow,
  /input-number\n        name: takeId/,
  'takeId is a select bound to stockTakeData (no blind id input)',
);
expectMatch(
  stockFlowFile,
  stockFlow,
  /footerToolbar:[\s\S]*?pagination[\s\S]*?共 /,
  'crud footer carries pagination + count/cap hint',
);

if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log('e2e page structure: OK');
