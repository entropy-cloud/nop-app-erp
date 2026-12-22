# KMS 侧 ERP knowledge-export/v1 摄取与检索验收（WI19 ERP 侧指针记录）

- Date: 2026-12-22
- Plan: `docs/plans/knowledge-evidence-traceability/2026-12-22-1210-1-wi19-kms-ingestion-acceptance.md`
- KMS 验收权威记录: `../nop-app-kms/docs/testing/knowledge-ingestion-acceptance.md`
- KMS 交付物: `../nop-app-kms/tools/ingest-knowledge-export.mjs` v1.0.0 + `../nop-app-kms/analyzed/erp-knowledge/`（knowledge.json + indexes.json + gap-registry.json + manifest.json）
- 输入: 本仓 `docs/generated/knowledge-export/`（WI18 导出物，834 对象，sourceCommit 050ea4f00253b856f6fd9b54f77b31247ba255bc）

## 摄取校验结果（KMS 侧独立重算，与导出器 --check 同口径）

- manifest 文件 sha256、六族 counts（DOC 392 · FEAT 135 · ISSUE 32 · RUN 2 · ANN 5 · TC 268）、schemaVersion、sourceCommit：全部一致。
- contentHash 重算（canonicalJson：键 UTF-8 字节序升序、无空白、sha256 hex64）：834/834 一致。
- typedLinks（封闭八型）与 anchors（文件存在性 + featureId/entity 可解析性）：全部可解析，无 dangling。
- 连续两次摄取 `diff -r` 为空（字节确定性）。

## 三条查询配方实测摘要

| 配方 | 样例 ID | 返回 |
| --- | --- | --- |
| feature-coverage | FIN-VOUCHER-001 | 9 TC（TC-FIN-0001/0014/0015/0018/0045/0046/0047/0049/0054）· ISSUE-FIN-0005 · RUN-20261222T035614Z-flux |
| issue-regression | ISSUE-PUR-0001 | 回归 TC-PUR-0011 → evidence RUN-20261222T035614Z-flux |
| run-evidence | RUN-20261222T035614Z-flux | report/registry 指针（docs/testing/e2e-runs/RUN-20261222T035614Z-flux/report.json + registry.yaml 锚点）· 264 条 evidenced TC · summary {264 total / 242 passed / 22 failed} |

三条配方均 exit 0 且返回非空合理结果（完整输出见 KMS 验收文档 §2）。

## gap-registry 差异

KMS 侧本通道 gap-registry 为 **0 条**（未解析锚点无；登记面已在 `analyzed/erp-knowledge/gap-registry.json` 就位，后续 dangling 以内容哈希条目登记，watch-only）。与既有 `analyzed/erp-orm/gap-registry.json`（2 条模型面 gap）互不影响——通道独立，无登记冲突。

## 边界声明

本 WI 仅在 KMS 仓新增工具与产出包（C6 反向写入，KMS coordinator 负责其提交纪律），未改本仓业务代码、导出 schema（WI18 权威 `docs/architecture/knowledge-export-envelope.md` 不变）与 roadmap checkbox。
