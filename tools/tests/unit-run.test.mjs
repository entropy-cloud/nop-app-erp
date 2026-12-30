// unit-run.test.mjs — WI6 unit-run.mjs fixture 单测（node --test；不跑真实 mvn、不写仓库文件）。
// 覆盖：①className→tc 映射命中 + unmapped 不虚构；②manifest 12 键封闭 + runId===目录名；
// ③registry 行追加确定性/幂等（临时副本）；④RUN grammar 兼容 `-unit` 后缀（parseSpecDoc 复用）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  buildUnitMap, mapClassToUnit, buildTcResults, parseSurefireXml,
  buildManifest, registerRunRow, makeRunId, loadRunGrammar,
  moduleOf, collectModuleReports,
} from '../unit-run.mjs';
import { parseSpecDoc } from '../check-id-lifecycle.mjs';

const rootDir = path.join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const MANIFEST_REQUIRED = ['runId', 'startedAt', 'commit', 'dirty', 'baseUrl', 'toolVersions', 'specMap', 'unregistered', 'artifacts', 'shard', 'retry', 'artifactHashes'];

const TEST_INDEX = JSON.parse(readFileSync(path.join(rootDir, 'docs/generated/test-index.json'), 'utf8'));

const SUREFIRE_SAMPLE = String.raw`<?xml version="1.0" encoding="UTF-8"?>
<testsuite name="io.nop.app.all.it.TestErpBarcodeDeliveryResolve" time="1.2" tests="2" errors="0" skipped="1" failures="0">
  <testcase name="testResolveOk" classname="io.nop.app.all.it.TestErpBarcodeDeliveryResolve" time="0.9"/>
  <testcase name="testResolveSkip" classname="io.nop.app.all.it.TestErpBarcodeDeliveryResolve" time="0">
    <skipped/>
  </testcase>
</testsuite>`;

const SUREFIRE_UNMAPPED = String.raw`<?xml version="1.0" encoding="UTF-8"?>
<testsuite name="com.example.legacy.OldManualCheck" time="0.1" tests="1" failures="1">
  <testcase name="testLegacy" classname="com.example.legacy.OldManualCheck" time="0.1">
    <failure message="boom">stack</failure>
  </testcase>
</testsuite>`;

function writeModuleFixture(tmp, modulePath, className, fileName) {
  const dir = path.join(tmp, modulePath, 'target', 'surefire-reports');
  mkdirSync(dir, { recursive: true });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="${className}" time="0.1" tests="1" failures="0"><testcase name="t1" classname="${className}" time="0.1"/></testsuite>`;
  writeFileSync(path.join(dir, fileName), xml);
}

test('--modules：moduleOf 模块路径推导（含连字符案例 + app-erp-all 负例）', () => {
  assert.equal(moduleOf('module-notify/erp-notify-service/target/surefire-reports/TEST-A.xml'), 'module-notify/erp-notify-service');
  assert.equal(moduleOf('module-master-data/erp-md-service/target/surefire-reports/TEST-A.B.xml'), 'module-master-data/erp-md-service');
  assert.equal(moduleOf('module-b2b/erp-b2b-service/x/y.xml'), 'module-b2b/erp-b2b-service');
  assert.equal(moduleOf('app-erp-all/target/surefire-reports/TEST-A.xml'), null, 'app-erp-all 不命中模块 regex');
  assert.equal(moduleOf('docs/testing/foo.xml'), null);
  assert.equal(moduleOf(null), null);
});

test('--modules：参数解析（清单直通 -pl）与三形态互斥', async () => {
  // parseArgs/mvnArgs 经 moduleOf/collectModuleReports 同文件的导出面间接验证：
  // 直接跑工具进程做负例断言（exit 2），正例解析经 dry-run 输出形态由 collectModuleReports 单测覆盖。
  const { spawnSync } = await import('node:child_process');
  const run = (args) => spawnSync(process.execPath, [path.join(rootDir, 'tools', 'unit-run.mjs'), ...args], { encoding: 'utf8' });
  assert.equal(run(['--modules']).status, 2, '--modules 缺值拒绝');
  assert.equal(run(['--modules', 'bogus']).status, 2, '非法模块路径拒绝');
  assert.equal(run(['--tests', 'A', '--modules', 'module-notify/erp-notify-service']).status, 2, '与 --tests 互斥');
  assert.equal(run(['--all', '--modules', 'module-notify/erp-notify-service']).status, 2, '与 --all 互斥');
  assert.equal(run(['--modules', 'module-notify/erp-notify-service,module-master-data/erp-md-service', '--dry-run']).status, 0, '合法清单 dry-run 通过');
});

test('--profiles / --mvn-arg：参数解析 + mvn 参数装配（--modules 与 --tests 两形态）', async () => {
  const { spawnSync } = await import('node:child_process');
  const run = (args) => spawnSync(process.execPath, [path.join(rootDir, 'tools', 'unit-run.mjs'), ...args], { encoding: 'utf8' });
  // 正例：--modules + --profiles perf → dry-run 输出命令含 -P perf
  const ok1 = run(['--modules', 'module-finance/erp-fin-service,module-inventory/erp-inv-service', '--profiles', 'perf', '--dry-run']);
  assert.equal(ok1.status, 0, '--modules + --profiles dry-run 通过');
  assert.match(ok1.stdout, /-P perf/, 'mvn 命令装配出 -P perf');
  assert.match(ok1.stdout, /profiles: perf/, 'dry-run 输出 profiles 记录');
  // 正例：--tests 兜底形态 + --profiles（fallback 语义不变，仅追加 -P）
  const ok2 = run(['--tests', 'A,B', '--profiles', 'perf', '--dry-run']);
  assert.equal(ok2.status, 0, '--tests + --profiles dry-run 通过');
  assert.match(ok2.stdout, /-pl app-erp-all/, '--tests 形态仍固定 -pl app-erp-all');
  assert.match(ok2.stdout, /-Dtest=A,B/, '--tests 映射不变');
  assert.match(ok2.stdout, /-P perf/, '--tests 形态同样追加 -P');
  // 正例：--mvn-arg 透传（可重复，按序追加）
  const ok3 = run(['--modules', 'module-notify/erp-notify-service', '--mvn-arg', '-DskipSomeCheck=true', '--mvn-arg', '-B', '--dry-run']);
  assert.equal(ok3.status, 0);
  assert.match(ok3.stdout, /-DskipSomeCheck=true -B/, '额外 mvn 参数按序透传');
  // 负例
  assert.equal(run(['--modules', 'module-notify/erp-notify-service', '--profiles', '']).status, 2, '--profiles 空值拒绝');
  assert.equal(run(['--modules', 'module-notify/erp-notify-service', '--profiles', 'bad profile!']).status, 2, '非法 profile id 拒绝');
  assert.equal(run(['--modules', 'module-notify/erp-notify-service', '--mvn-arg']).status, 2, '--mvn-arg 缺值拒绝');
  // --profiles / --mvn-arg 不参与三形态互斥（可与任一形态组合）
  assert.equal(run(['--all', '--profiles', 'perf', '--dry-run']).status, 0, '--all + --profiles 组合合法');
});

test('--modules：聚合收集（多模块单清单、mtime 过滤、module 分类标记）', async () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'unit-run-mods-'));
  writeModuleFixture(tmp, 'module-notify/erp-notify-service', 'io.nop.erp.notify.TestA', 'TEST-io.nop.erp.notify.TestA.xml');
  writeModuleFixture(tmp, 'module-master-data/erp-md-service', 'io.nop.erp.md.TestB', 'TEST-io.nop.erp.md.TestB.xml');
  const now = Date.now();
  const all = collectModuleReports(tmp, ['module-notify/erp-notify-service', 'module-master-data/erp-md-service'], { notBeforeMs: 0 });
  assert.equal(all.length, 2);
  assert.deepEqual(all.map((r) => r.module).sort(), ['module-master-data/erp-md-service', 'module-notify/erp-notify-service']);
  assert.equal(all.every((r) => r.tests.length === 1), true);
  // mtime 过滤：晚于报告 mtime 的 notBefore 过滤掉全部
  const none = collectModuleReports(tmp, ['module-notify/erp-notify-service'], { notBeforeMs: now + 60000 });
  assert.equal(none.length, 0, 'mtime >= notBefore 过滤生效');
  rmSync(tmp, { recursive: true, force: true });
});

test('映射：className 精确命中 + simple name 退化 + 未映射不虚构 tc', () => {
  const um = buildUnitMap(TEST_INDEX);
  const hit = mapClassToUnit('io.nop.app.all.it.TestErpBarcodeDeliveryResolve', um);
  assert.equal(hit.tc, 'TC-SAL-0074');
  assert.equal(hit.how, 'className');
  const simple = mapClassToUnit('some.pkg.TestErpBarcodeDeliveryResolve', um);
  assert.equal(simple.tc, 'TC-SAL-0074');
  assert.equal(simple.how, 'simpleName');
  const none = mapClassToUnit('com.example.NotInIndex', um);
  assert.equal(none.tc, null);
  // tcResults 中不虚构：unmapped 类零 tcResults 条目
  const rep1 = parseSurefireXml(SUREFIRE_SAMPLE, 'TEST-io.nop.app.all.it.TestErpBarcodeDeliveryResolve.xml');
  const rep2 = parseSurefireXml(SUREFIRE_UNMAPPED, 'TEST-com.example.legacy.OldManualCheck.xml');
  const { tcResults, unmapped } = buildTcResults([rep1, rep2], um);
  assert.equal(tcResults.length, 2);
  for (const r of tcResults) {
    assert.equal(r.tc, 'TC-SAL-0074');
    assert.ok(['passed', 'failed', 'skipped'].includes(r.status));
  }
  assert.deepEqual(tcResults.map((r) => r.status).sort(), ['passed', 'skipped']);
  assert.equal(unmapped.length, 1);
  assert.equal(unmapped[0].className, 'com.example.legacy.OldManualCheck');
});

test('surefire 解析：failure 子元素→failed、skipped 子元素/属性→skipped', () => {
  const rep = parseSurefireXml(SUREFIRE_UNMAPPED, 'x.xml');
  assert.equal(rep.className, 'com.example.legacy.OldManualCheck');
  assert.deepEqual(rep.tests, [{ name: 'testLegacy', status: 'failed' }]);
  const skipAttr = parseSurefireXml(String.raw`<testsuite name="A.B"><testcase name="t1" classname="A.B" skipped="1"/></testsuite>`, 'y.xml');
  assert.equal(skipAttr.tests[0].status, 'skipped');
});

test('manifest：12 键封闭 + runId===目录名 + specMap/unregistered 空数组', () => {
  const artifacts = { 'results.json': { sha256: 'a'.repeat(64) }, 'junit.xml': { sha256: 'b'.repeat(64) } };
  const runId = makeRunId(new Date(Date.UTC(2026, 11, 30, 3, 0, 0)));
  assert.equal(runId, 'RUN-20261230T030000Z-unit');
  const manifest = buildManifest({
    runId, startedAt: '2026-12-30T03:00:00.000Z', commit: 'acc30ea5', dirtyCount: 415,
    toolVersions: { mvn: 'x', java: 'y', node: 'z' }, runDirRel: `docs/testing/e2e-runs/${runId}`, artifacts,
  });
  for (const k of MANIFEST_REQUIRED) assert.notEqual(manifest[k], undefined, `缺键 ${k}`);
  assert.deepEqual(Object.keys(manifest).sort(), MANIFEST_REQUIRED.slice().sort());
  assert.equal(manifest.runId, runId);
  assert.equal(manifest.baseUrl, null);
  assert.deepEqual(manifest.specMap, []);
  assert.deepEqual(manifest.unregistered, []);
  assert.equal(manifest.shard, null);
  assert.equal(manifest.retry, null);
});

test('registry 行追加：确定性插入（按 id 排序）+ 幂等（临时副本两次写入逐字节一致）', () => {
  const base = readFileSync(path.join(rootDir, 'docs/testing/e2e-runs/registry.yaml'), 'utf8');
  const row = {
    id: 'RUN-20261230T030000Z-unit',
    commit: 'acc30ea5cfce6e253ffb93b26eb750daa0c97b4e',
    startedAt: '2026-12-30T03:00:00.000Z',
    status: 'recorded',
    reportPath: 'docs/testing/e2e-runs/RUN-20261230T030000Z-unit/results.json',
    summary: { total: 2, passed: 1, failed: 0, skipped: 1 },
  };
  const once = registerRunRow(base, row);
  assert.notEqual(once, base, '应追加一行');
  assert.ok(once.includes('RUN-20261230T030000Z-unit'));
  const twice = registerRunRow(once, row);
  assert.equal(twice, once, '同 id 幂等：不重复追加');
  // 确定性：临时副本独立写两次结果一致
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'unit-run-reg-'));
  const f1 = path.join(tmp, 'r1.yaml');
  const f2 = path.join(tmp, 'r2.yaml');
  writeFileSync(f1, registerRunRow(base, row));
  writeFileSync(f2, registerRunRow(base, row));
  assert.equal(readFileSync(f1, 'utf8'), readFileSync(f2, 'utf8'));
  // 排序：新 id 落在字典序正确位置（首个 > 新 id 的行之前）
  const ids = once.split('\n').filter((l) => l.startsWith('  - id: ')).map((l) => l.slice(8));
  assert.ok(ids.includes(row.id));
  const sorted = ids.slice().sort();
  assert.deepEqual(ids, sorted, 'runs 行应保持 id 字典序');
  rmSync(tmp, { recursive: true, force: true });
});

test('RUN grammar：RUN-<ts>-unit 通过 parseSpecDoc RUN 族校验', () => {
  const re = loadRunGrammar();
  const id = makeRunId(new Date(Date.UTC(2026, 11, 30, 3, 0, 0)));
  assert.ok(re.test(id), `grammar 应接受 ${id}`);
  assert.ok(!re.test('RUN-20261230T030000Z-UNIT'), '大写后缀不接受');
  assert.ok(!re.test('run-20261230T030000Z-unit'), '前缀必须大写 RUN');
});
