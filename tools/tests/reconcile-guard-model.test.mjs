// reconcile-guard-model.test.mjs — WI13 reconcile-guard-model 算法单测（合成 fixture）。
// 覆盖：①声明-动态矛盾 + expectedStatus 多态字符串展开；②动态-声明缺口（排除 null 伪边与
// target-external）；③ target 对比（D-only / T-only）。node --test 运行。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  expandExpectedStatus, syntheticEdges, extractDeclaredTransitions, reconcile,
} from '../reconcile-guard-model.mjs';

const CI = {
  index: new Map([
    ['ErpTStatus.DRAFT', 'DRAFT'], ['ErpTStatus.ACTIVE', 'ACTIVE'],
    ['ErpTStatus.DONE', 'DONE'], ['ErpTStatus.CANCELLED', 'CANCELLED'],
  ]),
  byName: new Map([
    ['DRAFT', 'DRAFT'], ['ACTIVE', 'ACTIVE'], ['DONE', 'DONE'], ['CANCELLED', 'CANCELLED'],
  ]),
};

const T_SRC = `
public class ErpTStateMachine {
    public List<TransitionDefinition> transitions() {
        return List.of(
            new TransitionDefinition("submit", null, ErpTStatus.DRAFT),
            new TransitionDefinition("approve", ErpTStatus.DRAFT, ErpTStatus.ACTIVE),
            new TransitionDefinition("cancel", ErpTStatus.DRAFT, ErpTStatus.CANCELLED),
            new TransitionDefinition("cancel", ErpTStatus.ACTIVE, ErpTStatus.CANCELLED));
    }
    public String approveTargetStatus() { return ErpTStatus.ACTIVE; }
    public String cancelTargetStatus() { return ErpTStatus.CANCELLED; }
}
`;

// D Bean：submit 允许来源多态 expectedStatus="DRAFT/ACTIVE"（矛盾归因面）；
// approve 允许 DRAFT 与 ACTIVE（ACTIVE 未声明 → ② 缺口）；null allowed 行不合成边。
const D_BEAN = {
  bean: 'app.erp.t.ErpTStateMachine',
  records: [
    { status: 'DRAFT', action: 'approve', outcome: 'allowed' },
    { status: 'ACTIVE', action: 'approve', outcome: 'allowed' },
    { status: 'DONE', action: 'approve', outcome: 'denied', errorCode: 'e', errorCodeParams: { expectedStatus: 'DRAFT/ACTIVE' } },
    { status: 'DRAFT', action: 'cancel', outcome: 'allowed' },
    { status: 'ACTIVE', action: 'cancel', outcome: 'allowed' },
    { status: 'DONE', action: 'cancel', outcome: 'denied', errorCode: 'e', errorCodeParams: { expectedStatus: 'DRAFT/ACTIVE' } },
    { status: null, action: 'approve', outcome: 'allowed' }, // null 伪边
    { status: 'DRAFT', action: 'finish', outcome: 'allowed' }, // target-external 动作：不合成
  ],
  targets: [
    { action: 'approve', target: 'ACTIVE' },
    { action: 'cancel', target: 'CANCELLED' },
    { action: 'finish', targetExternal: true, reason: 'data-dependent' },
    { action: 'purge', target: 'CANCELLED' }, // D-only target（③）
  ],
};

test('expandExpectedStatus 多态字符串展开', () => {
  assert.deepEqual(expandExpectedStatus('DRAFT/ACTIVE'), ['DRAFT', 'ACTIVE']);
  assert.deepEqual(expandExpectedStatus('OPEN'), ['OPEN']);
  assert.deepEqual(expandExpectedStatus(null), []);
});

test('syntheticEdges：allowed×target、排除 null 伪边与 target-external', () => {
  const { edges, externals } = syntheticEdges(D_BEAN);
  assert.deepEqual(edges.map((e) => `${e.action}:${e.from}->${e.to}`).sort(), [
    'approve:ACTIVE->ACTIVE', 'approve:DRAFT->ACTIVE',
    'cancel:ACTIVE->CANCELLED', 'cancel:DRAFT->CANCELLED',
  ]);
  assert.deepEqual(externals, [{ action: 'finish', reason: 'data-dependent' }]);
});

test('extractDeclaredTransitions：常量解析与 null→initial 分流', () => {
  const d = extractDeclaredTransitions(T_SRC, CI);
  assert.equal(d.edges.length, 3);
  assert.deepEqual(d.initialDeclarations, ['DRAFT']);
  const approve = d.edges.find((e) => e.action === 'approve');
  assert.deepEqual(approve, { action: 'approve', from: 'DRAFT', to: 'ACTIVE' });
});

test('reconcile：①矛盾+展开归因、②缺口、③target 对比、external 单列', () => {
  const tBeans = [{ bean: 'app.erp.t.ErpTStateMachine', declared: extractDeclaredTransitions(T_SRC, CI) }];
  const r = reconcile([D_BEAN], tBeans);
  const s = r.summary;
  assert.equal(s.beans, 1);
  // ①：T 声明 cancel from=ACTIVE，但… ACTIVE cancel=allowed，无矛盾；人为构造矛盾：改 D 使 ACTIVE cancel denied
  const deniedD = structuredClone(D_BEAN);
  deniedD.records.find((x) => x.status === 'ACTIVE' && x.action === 'cancel').outcome = 'denied';
  deniedD.records.find((x) => x.status === 'ACTIVE' && x.action === 'cancel').errorCode = 'e';
  deniedD.records.find((x) => x.status === 'ACTIVE' && x.action === 'cancel').errorCodeParams = { expectedStatus: 'DRAFT/HELD' };
  const r2 = reconcile([deniedD], tBeans);
  const c = r2.beans[0].contradictions;
  assert.equal(c.length, 1);
  assert.deepEqual(c[0], {
    action: 'cancel', from: 'ACTIVE', declaredTo: 'CANCELLED', errorCode: 'e',
    expectedStatusExpanded: ['DRAFT', 'HELD'], fromInExpansion: false,
  });
  // ②：approve ACTIVE→ACTIVE 不在 T 声明；null 伪边与 finish（external）不入缺口
  const gaps = r.beans[0].gaps;
  assert.deepEqual(gaps, [{ action: 'approve', from: 'ACTIVE', to: 'ACTIVE' }]);
  // ③：purge 为 D-only target；approve/cancel 一致
  assert.deepEqual(r.beans[0].targetDiff, [
    { action: 'purge', dTargets: ['CANCELLED'], tTargets: [], dOnly: ['CANCELLED'], tOnly: [] },
  ]);
  assert.deepEqual(r.beans[0].targetExternal, [{ action: 'finish', reason: 'data-dependent' }]);
  assert.equal(s.targetExternalCount, 1);
  assert.equal(s.contradictionCount, 0);
  assert.equal(s.gapCount, 1);
  assert.equal(s.targetMismatchCount, 1);
});
