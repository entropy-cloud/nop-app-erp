// vendored from attractor-guided-engineering-template/tools（通用原语，roadmap §2 分类）
/**
 * graph-proofs.mjs — 通用有限状态图穷举完备性检查（与具体 DSL 无关的可复用核心）。
 *
 * 语义（公开声明口径，权威：docs/design/fsm-proof-toolchain.md §6）：
 *   control 层五图性质，对图精确；extended 层在变量均为有限域时与显式状态判定一致；其余 unprovable。
 * 输入（由各 DSL 检查器从自己的模型装配）：
 *   { id, states: Set<string>, initial: string, finals: Set<string>,
 *     edges: [{from, event, target}], hasGuard?: (edge)=>boolean }
 *
 * 返回每性质显式判定对象数组（check-report-v1 判定面，fsm-proof-toolchain §8）：
 *   { id, verdict, reason?, approx, polarity, witness? }（可经 fsm-lib/report.mjs normalizeCheck 收纳）
 *   verdict 四态: PASS | FAIL | NOT-APPLICABLE(reason) | VACUOUS-BY-CONSTRUCTION(reason)
 * 判定归类（WI4 计划与设计权威 §8 逐条对应）：
 *   P0 迁移 id 全局唯一：零迁移 → NOT-APPLICABLE(no-transitions)；违例 FAIL(safety)
 *   P1 可达性：零迁移 → VACUOUS-BY-CONSTRUCTION(no-transitions, approx=under)；
 *      仅有 declared-only 不可达 → NOT-APPLICABLE(declared-only)（不阻塞）；
 *      图含守卫边 → may-reachable，PASS/FAIL 均 approx=over（§6 witness/approx 一致化：
 *      witness 声明"守卫按域内任意值处理"即 over，不标 exact）；
 *      无守卫边 → exact（封闭世界：图经 §6 归一化），不可达 → FAIL(reach, witness=不可达清单)
 *   P2 无死锁：非终态无出边 → FAIL(safety, message=死锁清单)；否则 PASS
 *   P3 终态封闭：无终态 → NOT-APPLICABLE(no-final-state)；终态漏出 → FAIL(safety, message=漏出清单)
 *   P4 可终结：无终态 → VACUOUS-BY-CONSTRUCTION(no-final-state, approx=under)；
 *      困局 → FAIL(reach, witness=trapped 清单)
 *   P5 确定性：零迁移 → NOT-APPLICABLE(no-transitions)；无同 (state,event) 多边组 →
 *      NOT-APPLICABLE(no-shadow-candidates)；同组至少一条带守卫 → FAIL(safety, 遮蔽组清单)；
 *      同组全部无守卫 → NOT-APPLICABLE(multi-target-no-guards)（多目标动作，非守卫遮蔽）
 * 结构校验：initial 存在、edge.target ∈ states（违例 FAIL(safety)）。
 * 真实 FAIL 不被四态化吞掉（基线判定不消失）；依赖推断终态的改标由检查器层（fsm-check）完成。
 */

const GRAPH_ASSUMPTIONS = ['图经 fsm-proof-toolchain §6 归一化（全部声明迁移进入图，嵌套迁移不遗漏）'];

function judgment(checks, id, verdict, extra = {}) {
  const approx = 'approx' in extra ? extra.approx : 'exact';
  checks.push({
    id,
    verdict,
    approx,
    polarity: extra.polarity ?? 'safety',
    ...(extra.reason !== undefined ? { reason: extra.reason } : {}),
    ...(extra.witness !== undefined ? { witness: extra.witness } : {}),
    ...(extra.message !== undefined ? { message: extra.message } : {}),
    assumptions: extra.assumptions ?? GRAPH_ASSUMPTIONS,
  });
}

export function exhaustiveGraphChecks({ id = 'graph', states, initial, finals, edges, hasGuard = null, declaredOnly = new Set() }) {
  void id;
  const checks = [];
  const stateIds = states instanceof Set ? states : new Set(states);
  const finalSet = finals instanceof Set ? finals : new Set(finals);

  if (!stateIds.has(initial)) {
    judgment(checks, 'C0 initial 指向已声明状态', 'FAIL', { message: `initial=${initial}` });
  } else {
    judgment(checks, 'C0 initial 指向已声明状态', 'PASS');
  }
  const badTarget = edges.filter((e) => e.target && !stateIds.has(e.target));
  if (badTarget.length) {
    judgment(checks, 'C0b 迁移目标指向已声明状态', 'FAIL', {
      message: badTarget.map((e) => `${e.from}->${e.target}`).join(','),
    });
  } else {
    judgment(checks, 'C0b 迁移目标指向已声明状态', 'PASS');
  }

  // P0 迁移 id 全局唯一
  if (!edges.length) {
    judgment(checks, 'P0 迁移 id 全局唯一', 'NOT-APPLICABLE', { reason: 'no-transitions', approx: undefined });
  } else {
    const ids = edges.map((e) => e.id).filter(Boolean);
    if (ids.length && new Set(ids).size !== ids.length) {
      judgment(checks, 'P0 迁移 id 全局唯一', 'FAIL', { message: '存在重复迁移 id' });
    } else {
      judgment(checks, 'P0 迁移 id 全局唯一', 'PASS');
    }
  }

  // P1 可达性（BFS）
  if (!edges.length) {
    judgment(checks, 'P1 可达性', 'VACUOUS-BY-CONSTRUCTION', {
      reason: 'no-transitions',
      approx: 'under',
    });
  } else {
    const reach = new Set([initial]);
    const queue = [initial];
    while (queue.length) {
      const cur = queue.shift();
      for (const e of edges) {
        if (e.from === cur && stateIds.has(e.target) && !reach.has(e.target)) {
          reach.add(e.target);
          queue.push(e.target);
        }
      }
    }
    const allUnreachable = [...stateIds].filter((s) => !reach.has(s));
    // declared-only（仅枚举声明、无迁移引用）不是缺陷：单列，不阻塞（G2-WI4）。
    const declaredOnlySet = declaredOnly instanceof Set ? declaredOnly : new Set(declaredOnly);
    const declaredOnlyUnreachable = allUnreachable.filter((s) => declaredOnlySet.has(s)).sort();
    const unreachable = allUnreachable.filter((s) => !declaredOnlySet.has(s));
    const guarded = !!hasGuard && edges.some((e) => hasGuard(e));
    if (!unreachable.length && declaredOnlyUnreachable.length) {
      judgment(checks, 'P1 可达性', 'NOT-APPLICABLE', {
        reason: 'declared-only',
        approx: undefined,
        message: `declared-only: [${declaredOnlyUnreachable.join(',')}]`,
      });
    } else if (unreachable.length) {
      judgment(checks, 'P1 可达性', 'FAIL', {
        polarity: 'reach',
        approx: guarded ? 'over' : 'exact',
        witness: `unreachable: [${unreachable.join(',')}]`,
        message: guarded
          ? 'candidate-counterexample：may-reachable，守卫按域内任意值处理（approx=over 一致化）'
          : 'candidate-counterexample：图无守卫边，判定精确',
      });
    } else {
      judgment(checks, 'P1 可达性', 'PASS', { polarity: 'reach', approx: guarded ? 'over' : 'exact' });
    }
  }

  // P2 无死锁
  const deadlocked = [...stateIds].filter(
    (s) => !finalSet.has(s) && !edges.some((e) => e.from === s));
  if (deadlocked.length) {
    judgment(checks, 'P2 无死锁', 'FAIL', { message: `deadlocked: [${deadlocked.join(',')}]` });
  } else {
    judgment(checks, 'P2 无死锁', 'PASS');
  }

  // P3 终态封闭
  if (!finalSet.size) {
    judgment(checks, 'P3 终态封闭', 'NOT-APPLICABLE', { reason: 'no-final-state', approx: undefined });
  } else {
    const leaking = [...finalSet].filter((s) => edges.some((e) => e.from === s));
    if (leaking.length) {
      judgment(checks, 'P3 终态封闭', 'FAIL', { message: `leaking: [${leaking.join(',')}]` });
    } else {
      judgment(checks, 'P3 终态封闭', 'PASS');
    }
  }

  // P4 无困局（可终结）
  if (!finalSet.size) {
    judgment(checks, 'P4 无困局（可终结）', 'VACUOUS-BY-CONSTRUCTION', {
      reason: 'no-final-state',
      approx: 'under',
    });
  } else {
    const canFinal = new Set(finalSet);
    let changed = true;
    while (changed) {
      changed = false;
      for (const e of edges) {
        if (canFinal.has(e.target) && stateIds.has(e.from) && !canFinal.has(e.from)) {
          canFinal.add(e.from);
          changed = true;
        }
      }
    }
    const trapped = [...stateIds].filter((s) => !canFinal.has(s));
    if (trapped.length) {
      judgment(checks, 'P4 无困局（可终结）', 'FAIL', {
        polarity: 'reach',
        witness: trapped.join(','),
        message: 'candidate-counterexample：困局状态不可达任何终态',
      });
    } else {
      judgment(checks, 'P4 无困局（可终结）', 'PASS', { polarity: 'reach' });
    }
  }

  // P5 确定性（守卫遮蔽）
  if (!edges.length) {
    judgment(checks, 'P5 确定性（守卫遮蔽）', 'NOT-APPLICABLE', { reason: 'no-transitions', approx: undefined });
  } else {
    const byKey = new Map();
    for (const e of edges) {
      const k = `${e.from}::${e.event}`;
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(e);
    }
    const shadowed = [];
    let multiGroups = 0;
    let guardedGroups = 0;
    let multiTargetNoGuard = 0;
    for (const [k, list] of byKey) {
      if (list.length <= 1) continue;
      multiGroups++;
      const guards = hasGuard ? list.filter((e) => hasGuard(e)).length : 0;
      if (guards > 0) {
        // 至少一条带守卫：同 (state,event) 下守卫可能重叠或被无守卫边遮蔽 → 真正的遮蔽候选
        guardedGroups++;
        shadowed.push(k);
      } else {
        // 全部无守卫：这是多目标动作（目标由处理器/方向决定），不是守卫遮蔽
        multiTargetNoGuard++;
      }
    }
    if (!multiGroups) {
      judgment(checks, 'P5 确定性（守卫遮蔽）', 'NOT-APPLICABLE', {
        reason: 'no-shadow-candidates',
        approx: undefined,
      });
    } else if (shadowed.length) {
      judgment(checks, 'P5 确定性（守卫遮蔽）', 'FAIL', { message: shadowed.join(',') });
    } else if (guardedGroups === 0 && multiTargetNoGuard > 0) {
      judgment(checks, 'P5 确定性（守卫遮蔽）', 'NOT-APPLICABLE', {
        reason: 'multi-target-no-guards',
        approx: undefined,
      });
    } else {
      judgment(checks, 'P5 确定性（守卫遮蔽）', 'PASS');
    }
  }

  return checks;
}

/** 汇总 judgments → {passed, failed, checks}（供检查器输出统一格式；仅 PASS/FAIL 计数） */
export function summarize(checks, totalChecks) {
  const failed = checks.filter((c) => c.verdict === 'FAIL').length;
  return { passed: totalChecks - failed, failed, checks };
}
