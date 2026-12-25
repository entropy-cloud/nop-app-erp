// tools/ingest-features-kms.mjs — KMS 摄入入口（同一 SSOT，WI7）。
//
// 以 `check-feature-registry.mjs` 的同一 FEATURES_DIR（docs/requirements/features）为
// 唯一真相源：先跑该登记表校验器（校验不过即拒绝摄入，退出码 1），校验通过后 exec
// KMS `ingest-lifecycle --source feature-registry --path <同一目录>`。本脚本无副本、
// 无第二解析器——登记表内容解析只发生在校验器与 KMS 摄入器两处既有实现里。
//
// 用法：
//   node tools/ingest-features-kms.mjs [--dry-run] [--help]
//   KMS_TOOLS_DIR=<kms checkout>/tools      # 可配，缺省 ../nop-app-kms worktree 的 tools
//   KMS_DB=<path> KMS_BLOB_ROOT=<dir>       # 可配，缺省 <KMS_TOOLS_DIR>/knowledge-query/index-data/{knowledge-objects.sqlite,blobs}
//
// 退出码：0 = 校验通过（并完成摄入/干跑）；1 = 校验失败或缺 KMS 入口。
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const args = process.argv.slice(2);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');

// SSOT 目录：与 tools/check-feature-registry.mjs 的 FEATURES_DIR 常量保持同一处定义
// （该脚本 23 行 `const FEATURES_DIR = 'docs/requirements/features'`；此处按同名路径引用，不改其文件）。
const FEATURES_DIR = 'docs/requirements/features';
const featuresDirAbs = path.join(repoRoot, FEATURES_DIR);

const USAGE = `Usage: node tools/ingest-features-kms.mjs [--dry-run] [--help]

环境变量：
  KMS_TOOLS_DIR    KMS 仓 tools 目录（缺省 ../nop-app-kms worktree 的 tools）
  KMS_DB           KMS knowledge-object SQLite 路径（缺省 <KMS_TOOLS_DIR>/knowledge-query/index-data/knowledge-objects.sqlite）
  KMS_BLOB_ROOT    KMS blob 根目录（缺省 <KMS_TOOLS_DIR>/knowledge-query/index-data/blobs）
  --dry-run        只跑校验门并打印将执行的摄入命令，不实际摄入`;

if (args.includes('--help')) {
  console.log(USAGE);
  process.exit(0);
}
const dryRun = args.includes('--dry-run');

// 门 1：登记表校验先行（复用既有校验器，无第二解析器）。
const check = spawnSync('node', [path.join(scriptDir, 'check-feature-registry.mjs')], {
  cwd: repoRoot,
  stdio: 'inherit',
});
if (check.status !== 0) {
  console.error('[ingest-features-kms] 登记表校验未通过，拒绝摄入');
  process.exit(1);
}

// 门 2：定位 KMS 摄入器。
const kmsToolsDir =
  process.env.KMS_TOOLS_DIR ??
  path.resolve(
    repoRoot,
    '..',
    'worktrees',
    'nop-app-kms-erp-practice-absorption',
    'tools',
  );
const ingestCli = path.join(kmsToolsDir, 'knowledge-query', 'src', 'ingest-lifecycle.ts');
if (!existsSync(ingestCli)) {
  console.error(`[ingest-features-kms] KMS 摄入器不存在：${ingestCli}（可用 KMS_TOOLS_DIR 指定）`);
  process.exit(1);
}
const db =
  process.env.KMS_DB ?? path.join(kmsToolsDir, 'knowledge-query', 'index-data', 'knowledge-objects.sqlite');
const blobRoot = process.env.KMS_BLOB_ROOT ?? path.join(kmsToolsDir, 'knowledge-query', 'index-data', 'blobs');

const ingestCmd = [
  ingestCli,
  '--source',
  'feature-registry',
  '--path',
  featuresDirAbs,
  '--db',
  db,
  '--blob-root',
  blobRoot,
];

if (dryRun) {
  console.log(`[ingest-features-kms] dry-run：校验已通过，将执行`);
  console.log(`  node ${ingestCmd.join(' ')}`);
  process.exit(0);
}

console.log('[ingest-features-kms] 摄入 KMS：', featuresDirAbs);
execFileSync('node', ingestCmd, { stdio: 'inherit' });
console.log('[ingest-features-kms] 完成。治理 accept：对 registry status=accepted 行经 KMS governance-cli transition --to accepted 逐条设置（对象默认落 draft，状态不派生）。');
