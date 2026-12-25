# Roadmaps

## Purpose

A roadmap is a milestone index and a work-item status surface — the planning layer between owner docs and plans. Format and rules: `docs/age-guides/roadmap-authoring.md`.

- a work item is done iff its checkbox is `[x]` (closure audit passed)
- current work-in-progress is read from active plans under `docs/plans/<roadmap-slug>/`, never from a field here
- candidate work that is not yet roadmap-worthy lives as an unchecked work item or a discussion note — this directory is not a parking lot

## Current Roadmaps

| Roadmap | Scope |
| --- | --- |
| `onboarding-roadmap.md` | first-session orientation work items |
| `feature-traceability-model-governance-roadmap.md` | 特性编号/测试追溯/模型治理/交叉一致性分析/AI 注解协议 |
| `feature-traceability-followup-roadmap.md` | 特性追溯 follow-up：裁决残余/缺口补齐/MC 口径治理 |
| `knowledge-evidence-traceability-roadmap.md` | 编号生命周期/TC 与用例文档/issue 台账/E2E 录屏报告/文档规范化/KMS 导出/联合推导 |

When adding a roadmap, create `docs/plans/<slug>/` in the same change and add the row here.
