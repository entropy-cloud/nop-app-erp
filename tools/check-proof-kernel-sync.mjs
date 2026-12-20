#!/usr/bin/env node
// check-proof-kernel-sync.mjs — erp vendor 证明内核与 kms checkout 的字节一致性校验（WI4 Phase 3）。
//
// 对 tools/vendor/proof-kernel/ 下 5 个内核文件与 kms checkout 对应文件做 sha256 比对；
// 任一不一致或缺失即 exit 1。
//
// kms checkout 定位：环境变量 KMS_TOOLS_DIR 覆盖（指向 kms 仓的 tools 目录），
// 默认 `<erp 仓库根>/../nop-app-kms/tools`。
// 用法: node tools/check-proof-kernel-sync.mjs

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR_DIR = path.join(REPO_ROOT, 'tools', 'vendor', 'proof-kernel');
const KMS_TOOLS_DIR = process.env.KMS_TOOLS_DIR
  ?? path.join(REPO_ROOT, '..', 'nop-app-kms', 'tools');

// erp vendor 副本 → kms tools/ 下权威文件（相对 KMS_TOOLS_DIR）
const MAP = {
  'xlang-expr-parser.mjs': 'xlang-expr-parser.mjs',
  'xml-loose.mjs': 'xml-loose.mjs',
  'xdsl-loader.mjs': 'xdsl-loader.mjs',
  'graph-proofs.mjs': 'graph-proofs.mjs',
  'report.mjs': path.join('fsm-lib', 'report.mjs'),
};

const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

let failed = 0;
for (const [vendorName, kmsRel] of Object.entries(MAP)) {
  const vendorPath = path.join(VENDOR_DIR, vendorName);
  const kmsPath = path.join(KMS_TOOLS_DIR, kmsRel);
  let vHash = null;
  let kHash = null;
  try { vHash = sha256(vendorPath); } catch (e) { vHash = `MISSING (${e.message})`; }
  try { kHash = sha256(kmsPath); } catch (e) { kHash = `MISSING (${e.message})`; }
  const ok = vHash === kHash;
  if (!ok) failed++;
  console.log(`${ok ? 'OK  ' : 'DRIFT'}  ${vendorName}  ←  ${path.join(KMS_TOOLS_DIR, kmsRel)}`);
  if (!ok) console.log(`      vendor=${vHash}\n      kms   =${kHash}`);
}
console.log(`[check-proof-kernel-sync] kms checkout: ${KMS_TOOLS_DIR}`);
console.log(`[check-proof-kernel-sync] ${Object.keys(MAP).length - failed}/${Object.keys(MAP).length} 字节一致`);
process.exit(failed ? 1 : 0);
