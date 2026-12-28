---
audit-rounds: 0
---

# Processor-Per-Mutation Remediation Roadmap

> Source: KMS 仓 `docs/analysis/2026-12-28-wi24-arch-attribution.json`（schema arch-attribution-v1，runId `aa-d5a7d399ccb47cd3`）中 category=`erp-defect-awaiting-fix` 的 30 条 PROC-01 判定（2026-12-28 M7-WI24 架构归因门禁产出，registry 口径 pinned `c889aab2f`）。
> Pattern: `PROC-01 processor-per-mutation`——每个 mutation 动作应有专属 processor；本 roadmap 所列 BizModel 方法在 mutation 路径内委托共享 Engine/Dispatcher 组件（如 `TerritoryAssignmentEngine`、`EmployeeAdvancePostingDispatcher`），属于结构偏离待处置。
> Classification semantics: 归因=机械分类（委托链证据 + 豁免登记表核验），**不等于代码已确认为缺陷**；每条目须先经 WI1 逐条确认（真实偏离 / 应补登记豁免 / 归因误报）后再进入修复或豁免轨道。同步存在 39 条 `exemption-registry-candidate`（KMS 指针，登记裁决留人工/ask-first，见本 roadmap WI3 关联）与 2 条 PROC-03 registry 依据冲突条目（已 flagged-for-audit）。
> Verification: `mvn -pl <module> test`（逐 WI 列明模块）+ KMS 侧复算（`node tools/arch-attribution.mjs --gate` 归因复核与 `npm run check:arch` 增量对照，在 KMS 仓执行）。

## Work Item Status

### M1 — 证据确认与处置裁决（plan-first）

- [x] WI1 30 条 PROC-01 判定逐条确认 (Autonomy: plan-first; Deliverable: 逐条核对 `docs/analysis/2026-12-28-wi24-arch-attribution.json` 的 evidence[file:line] 与本仓 HEAD 源码（8 个 BizModel 类：`ErpCrmLeadBizModel` 1 / `ErpCtApprovalRecordBizModel` 3 / `ErpCtContractBizModel` 4 / `ErpCtDocumentBizModel` 2 / `ErpCtRebateAgreementBizModel` 2 / `ErpFinEmployeeAdvanceBizModel` 4 / `ErpInvStockTakeLineBizModel` 6 / `ErpSalOrderBizModel` 8——条数以台账为准），每条产出封闭处置 `{confirm-defect | exempt-register | false-positive}` + 理由 + 证据；产出确认台账落本仓 `docs/analysis/<date>-proc01-adjudication.json`; deps: none) **✅ 2026-12-28 完成**：台账 `docs/analysis/2026-12-28-proc01-adjudication.json`（HEAD `67780e794`）。**口径勘误**：category=`erp-defect-awaiting-fix` 实为 30 条 = **PROC-01 21 条 + PROC-03 9 条**（PROC-03 为同 subject 镜像，裁决随 PROC-01）；PROC-01 实际类分布 CrmLead 1 / CtApprovalRecord 3 / CtContract 5 / CtDocument 7 / CtRebateAgreement 1 / FinEmployeeAdvance 2 / InvStockTakeLine 1 / SalOrder 1（上文台账计数已作废，以台账为准）。**裁决结果**：confirm-defect 13 / exempt-register 16 / false-positive 1（`ErpCtContractBizModel.rejectTermination`，方法体零状态机引用）。8 个类各由独立子代理逐行核实 HEAD 源码与豁免注册表，豁免登记均为**提议**态（人工裁决面，未代写 registry）。

### M2 — 修复实现（按 WI1 裁决分批）

- [x] WI2 确认缺陷项的 processor 提取修复 (Autonomy: plan-first（跨模块、多批次）; Deliverable: 对 `confirm-defect` 条目按模块分批提取专属 processor（每 mutation 一 processor，遵循既有 processor 模板与注册方式），移除对共享 Engine 组件的 mutation 路径委托；逐批 `mvn -pl <module> test` 全绿 + 既有行为等价验证；`exempt-register` 条目转入本仓豁免登记表（人工裁决 + 登记依据），`false-positive` 条目记录理由供 KMS 侧归因复核; deps: WI1) **✅ 2026-12-28 完成**：计划 `docs/plans/2026-12-28-1-proc01-processor-remediation.md`（独立审计 APPROVE）；11 个 PROC-01 confirm-defect 条目全部提取专属 Processor（contract 8 / crm 1 / inventory 1 / sales 1），BizModel `@BizMutation` 均为单行委托，共享引擎保留为 Processor 内部依赖；聚合 4 模块 `mvn test` BUILD SUCCESS（crm 199 / contract 184 / inv 全绿 / sal 332）。exempt-register 16 条提议已记录于裁决台账待人工登记；false-positive 1 条理由在台账。

### M3 — 关闭复核

- [ ] WI3 修复后复核与登记闭环 (Autonomy: implement; Deliverable: 全部条目处置完毕后，在 KMS 仓重跑 `npm run check:arch` 对照 136 基线的增量（预期 PROC-01 相关 FAIL 数下降且每条变化可归因），并同步 39 条 `exemption-registry-candidate` 的登记裁决结果（与本 roadmap WI1/WI2 的豁免登记合并处理）；`docs/logs/<date>.md` 记录闭环结论; deps: WI2) **◐ 2026-12-28 AI 侧完成，登记裁决待人工**：ERP HEAD `88f2921c4` 重索引→导出→摄入→归因复算（runId `aa-9c60d76d137cea53`，KMS `_tmp/arch-patterns/attribution-wi3.json`）：**总 FAIL 136→95，erp-defect-awaiting-fix 30→2**（仅剩 `ErpCtDocumentBizModel.startOcr` PROC-01+PROC-03，WI1 已裁 exempt-register——OCR SPI 共享基础设施，待人工登记即消解）；declared-exemption 77→57 / candidates 39→36（原 exempt-register 提议 16 条并入 candidates 面），95 条全部 attributed、unexplained=0，每条增量可归因。**剩余人工动作（AI 不代写 registry）**：① 登记 startOcr OCR SPI 豁免（消解最后 2 条 defect）；② 裁决 36 条 exemption-registry-candidate + WI1 16 条 exempt-register 提议。完成后本项可勾选闭环。

## Dependency Graph

```mermaid
graph TD
  WI1[M1 逐条确认裁决] --> WI2[M2 分批修复/豁免]
  WI2 --> WI3[M3 复核闭环]
```

## Cross-Cutting

- 修复轨道与豁免轨道并行合法：PROC-01 的权威是「每 mutation 一 processor」模式；确属共享计算组件合理复用（非 mutation 专属逻辑）的条目走登记豁免，登记表为人工裁决面（`erp:docs/architecture/processor-per-mutation-exemption-registry.md`），AI 不代写豁免登记。
- KMS 侧归因台账（`arch-attribution-v1`）为只读事实源；本 roadmap 的处置结果通过 KMS 侧复算闭环，不在 KMS 台账上直接改写。
- 上游仓修复批次不得与本仓在途并行会话的模块改动冲突：WI2 每批开工前核对本仓 git status，模块级冲突时改序。
