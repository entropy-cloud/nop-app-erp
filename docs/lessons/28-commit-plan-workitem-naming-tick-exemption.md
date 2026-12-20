# Lesson 28：commit-plan roadmap-tick 豁免正则不认 `M<NN>-WI-<X><NN>` 命名——tick 必须先于首次 snapshot

**日期**：2026-12-20
**来源**：feature-traceability roadmap WI-F2/F3/F4/F7/F8 五次交付实证（erp 仓），kms 仓 M-K 系列同构

## 模式

`tools/commit-plan.mjs` 的 `payloadText()` 仅对匹配 `/^M\d+-(WI\d+)$/` 的 front-matter `work-item` 给予 roadmap tick 的 digest 豁免。`M1-WI-F2` 这类带字母段的命名**不匹配**，roadmap tick 行计入 payload hash——tick 若落在首次 `--snapshot` 之后，payload 永不收敛，交付被拒。

## 规则

- 计划编写期先实测 `work-item` 值是否命中豁免正则（读 commit-plan.mjs `payloadText`）；不命中则在计划头部写死硬规则：**roadmap 全部 tick（含代理 tick / 拆分行裁定）必须先于第一次 `--snapshot` 落盘且其后零改动**。
- 共享面（roadmap / daily log / 根 package.json）可能被他会并发写入：交付前 `git diff` 逐行确认 swept-in 内容归属，整文件 ownership 提交时在 commit body 记 shared-surface note；若共享行已被并发 commit 先行落地，按 guide 重做 snapshot 收窄 `paths=`。
- 收敛循环：snapshot → 把 `payload=<hash>` 只写进豁免行（Verification pass 行 / payload 行 / Closure accepted 行）→ 再 snapshot 确认 hash 不变 → commit。

## 实录

WI-F2 起每个计划都按此硬规则执行，零次 tick 后置失败；WI-F6 残余收口微计划中 daily-log 微条目被并发 commit（a032b4279）先行 sweep 落地，按 guide「重做 snapshot 收窄 paths=」处置，二次收敛通过。
