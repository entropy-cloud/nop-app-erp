# E2E Run Report RUN-20261222T035614Z-flux

- schema: e2e-report/v1
- commit: 01bf2881eaf935903ba66adcce91b9c2e7e1c992
- dirty: true
- baseUrl: http://127.0.0.1:8011
- startedAt: 2026-12-22T03:56:14.299Z
- shard: null
- retry: null

## TC 结果

tc              status    spec
TC-APS-0002     passed    tests/e2e/flux/dashboards/aps-schedule-gantt.value.flux-spec.ts
TC-APS-0003     passed    tests/e2e/flux/crud/aps.smoke.flux-spec.ts
TC-APS-0004     passed    tests/e2e/flux/business-actions/aps-operation-order.action.flux-spec.ts
TC-APS-0005     passed    tests/e2e/flux/business-actions/aps-rush-order.action.flux-spec.ts
TC-APS-0006     passed    tests/e2e/flux/business-actions/aps-schedule-toc.action.flux-spec.ts
TC-APS-0007     passed    tests/e2e/flux/business-actions/aps-schedule.action.flux-spec.ts
TC-AST-0003     passed    tests/e2e/flux/dashboards/assets.smoke.flux-spec.ts
TC-AST-0004     passed    tests/e2e/flux/dashboards/assets.value.flux-spec.ts
TC-AST-0005     passed    tests/e2e/flux/crud/assets.list-value.flux-spec.ts
TC-AST-0006     passed    tests/e2e/flux/crud/assets.smoke.flux-spec.ts
TC-AST-0007     passed    tests/e2e/flux/crud/ast-ext-fields-audit.value.flux-spec.ts
TC-AST-0008     passed    tests/e2e/flux/crud/ast-inventory.write.flux-spec.ts
TC-AST-0009     passed    tests/e2e/flux/negative/e1-2-assets.smoke.flux-spec.ts
TC-AST-0010     passed    tests/e2e/flux/reports/ast-depreciation.smoke.flux-spec.ts
TC-AST-0011     passed    tests/e2e/flux/reports/ast-depreciation.value.flux-spec.ts
TC-AST-0012     passed    tests/e2e/flux/reports/ast-disposal.smoke.flux-spec.ts
TC-AST-0013     passed    tests/e2e/flux/reports/ast-disposal.value.flux-spec.ts
TC-AST-0014     passed    tests/e2e/flux/business-actions/ast-cip-capitalization.action.flux-spec.ts
TC-AST-0015     passed    tests/e2e/flux/business-actions/ast-depreciation.action.flux-spec.ts
TC-AST-0016     passed    tests/e2e/flux/business-actions/ast-inventory-count.action.flux-spec.ts
TC-AST-0017     passed    tests/e2e/flux/business-actions/ast-maintenance-linked-visit-capitalize.action.flux-spec.ts
TC-AST-0018     passed    tests/e2e/flux/business-actions/ast-maintenance.action.flux-spec.ts
TC-AST-0019     passed    tests/e2e/flux/business-actions/ast-value-adjustment.action.flux-spec.ts
TC-B2B-0002     passed    tests/e2e/flux/dashboards/b2b-asn-flow.value.flux-spec.ts
TC-B2B-0003     passed    tests/e2e/flux/dashboards/b2b-edi-detail.value.flux-spec.ts
TC-B2B-0004     passed    tests/e2e/flux/crud/b2b.smoke.flux-spec.ts
TC-B2B-0005     passed    tests/e2e/flux/negative/e1-1-b2b.smoke.flux-spec.ts
TC-B2B-0006     passed    tests/e2e/flux/business-actions/b2b-asn-line-level-receive-fill.action.flux-spec.ts
TC-B2B-0007     passed    tests/e2e/flux/business-actions/b2b-asn-match-receive.action.flux-spec.ts
TC-B2B-0008     passed    tests/e2e/flux/business-actions/b2b-edi-doc.action.flux-spec.ts
TC-CRM-0001     passed    tests/e2e/flux/crud/crm.list-value.flux-spec.ts
TC-CRM-0002     passed    tests/e2e/flux/crud/crm.smoke.flux-spec.ts
TC-CRM-0003     passed    tests/e2e/flux/negative/e1-2-residual-extended.smoke.flux-spec.ts
TC-CRM-0004     passed    tests/e2e/flux/reports/crm-forecast-accuracy.smoke.flux-spec.ts
TC-CRM-0005     passed    tests/e2e/flux/reports/crm-forecast-accuracy.value.flux-spec.ts
TC-CRM-0006     passed    tests/e2e/flux/reports/crm-lead-conversion-funnel.value.flux-spec.ts
TC-CRM-0007     passed    tests/e2e/flux/reports/crm-lead-funnel.smoke.flux-spec.ts
TC-CRM-0008     passed    tests/e2e/flux/business-actions/crm-lead.action.flux-spec.ts
TC-CS-0001      passed    tests/e2e/flux/crud/cs-kb-suggestion.smoke.flux-spec.ts
TC-CS-0002      passed    tests/e2e/flux/crud/cs.list-value.flux-spec.ts
TC-CS-0003      passed    tests/e2e/flux/crud/cs.smoke.flux-spec.ts
TC-CS-0004      passed    tests/e2e/flux/reports/cs-ticket-sla-csat.value.flux-spec.ts
TC-CS-0005      passed    tests/e2e/flux/reports/cs-ticket-sla.smoke.flux-spec.ts
TC-CS-0006      passed    tests/e2e/flux/business-actions/cs-canned-response.action.flux-spec.ts
TC-CS-0007      passed    tests/e2e/flux/business-actions/cs-ticket.action.flux-spec.ts
TC-CT-0001      passed    tests/e2e/flux/crud/contract.smoke.flux-spec.ts
TC-CT-0002      passed    tests/e2e/flux/business-actions/ct-contract-lifecycle.action.flux-spec.ts
TC-CT-0003      failed    tests/e2e/flux/business-actions/ct-contract-version.action.flux-spec.ts
TC-CT-0004      passed    tests/e2e/flux/business-actions/ct-invoice-plan-trigger.action.flux-spec.ts
TC-CT-0005      passed    tests/e2e/flux/business-actions/ct-rebate-accrual.action.flux-spec.ts
TC-CT-0006      failed    tests/e2e/flux/business-actions/ct-rebate-settlement.action.flux-spec.ts
TC-DRP-0001     passed    tests/e2e/flux/crud/drp.smoke.flux-spec.ts
TC-DRP-0002     passed    tests/e2e/flux/business-actions/drp-plan-engine.action.flux-spec.ts
TC-DRP-0003     passed    tests/e2e/flux/business-actions/drp-release-approved.action.flux-spec.ts
TC-DRP-0004     passed    tests/e2e/flux/business-actions/drp-release-line.action.flux-spec.ts
TC-DRP-0005     passed    tests/e2e/flux/business-actions/drp-safety-stock.action.flux-spec.ts
TC-DRP-0006     passed    tests/e2e/flux/business-actions/drp-simulation.action.flux-spec.ts
TC-FIN-0001     passed    tests/e2e/flux/business-actions/finance-voucher-post.action.flux-spec.ts
TC-FIN-0002     passed    tests/e2e/flux/business-actions/fin-ap-document.value.flux-spec.ts
TC-FIN-0003     passed    tests/e2e/flux/business-actions/fin-auto-recon.action.flux-spec.ts
TC-FIN-0004     passed    tests/e2e/flux/business-actions/fin-bad-debt.action.flux-spec.ts
TC-FIN-0005     passed    tests/e2e/flux/business-actions/fin-bad-debt-provision-reverse.action.flux-spec.ts
TC-FIN-0006     passed    tests/e2e/flux/business-actions/fin-bad-debt-reverse-approve.action.flux-spec.ts
TC-FIN-0007     passed    tests/e2e/flux/business-actions/fin-bank-recon.action.flux-spec.ts
TC-FIN-0008     passed    tests/e2e/flux/business-actions/fin-gl-mapping-routing.action.flux-spec.ts
TC-FIN-0009     passed    tests/e2e/flux/business-actions/fin-notes-receivable.action.flux-spec.ts
TC-FIN-0010     passed    tests/e2e/flux/business-actions/fin-notes-receivable-fx-discount.action.flux-spec.ts
TC-FIN-0011     passed    tests/e2e/flux/business-actions/fin-notes-receivable-fx-lifecycle.action.flux-spec.ts
TC-FIN-0012     passed    tests/e2e/flux/business-actions/fin-period-close-wizard.action.flux-spec.ts
TC-FIN-0013     passed    tests/e2e/flux/business-actions/fin-reconciliation.action.flux-spec.ts
TC-FIN-0014     passed    tests/e2e/flux/crud/finance.smoke.flux-spec.ts
TC-FIN-0015     passed    tests/e2e/flux/crud/finance.list-value.flux-spec.ts
TC-FIN-0016     passed    tests/e2e/flux/dashboards/finance.smoke.flux-spec.ts
TC-FIN-0017     passed    tests/e2e/flux/dashboards/finance.value.flux-spec.ts
TC-FIN-0018     passed    tests/e2e/flux/negative/e1-1-finance.smoke.flux-spec.ts
TC-FIN-0019     passed    tests/e2e/flux/reports/fin-period-close.smoke.flux-spec.ts
TC-FIN-0020     passed    tests/e2e/flux/reports/fin-period-close.value.flux-spec.ts
TC-FIN-0021     passed    tests/e2e/flux/reports/fin-ar-ap-aging.smoke.flux-spec.ts
TC-FIN-0022     passed    tests/e2e/flux/reports/fin-ar-ap-aging.value.flux-spec.ts
TC-FIN-0023     passed    tests/e2e/flux/visual/fin-period-close-wizard.visual.flux-spec.ts
TC-FIN-0024     passed    tests/e2e/flux/visual/gl-mapping-rule.visual.flux-spec.ts
TC-FIN-0025     passed    tests/e2e/flux/reports/fin-balance-sheet.smoke.flux-spec.ts
TC-FIN-0026     passed    tests/e2e/flux/reports/fin-balance-sheet.value.flux-spec.ts
TC-FIN-0027     passed    tests/e2e/flux/reports/fin-cash-flow.smoke.flux-spec.ts
TC-FIN-0028     passed    tests/e2e/flux/reports/fin-cash-flow.value.flux-spec.ts
TC-FIN-0029     passed    tests/e2e/flux/reports/fin-income-statement.smoke.flux-spec.ts
TC-FIN-0030     passed    tests/e2e/flux/reports/fin-income-statement.value.flux-spec.ts
TC-FIN-0031     passed    tests/e2e/flux/reports/reports.amis-download.flux-spec.ts
TC-FIN-0032     passed    tests/e2e/flux/reports/reports.download.auth.flux-spec.ts
TC-FIN-0033     passed    tests/e2e/flux/reports/reports.download.flux-spec.ts
TC-FIN-0034     passed    tests/e2e/flux/business-actions/ai-interface.value.flux-spec.ts
TC-FIN-0035     passed    tests/e2e/flux/business-actions/cross-doc-navigation.action.flux-spec.ts
TC-FIN-0036     passed    tests/e2e/flux/business-actions/f16-template-preview.action.flux-spec.ts
TC-FIN-0037     passed    tests/e2e/flux/business-actions/fin-budget-control.action.flux-spec.ts
TC-FIN-0038     failed    tests/e2e/flux/business-actions/fin-budget-rollforward-carryforward.action.flux-spec.ts
TC-FIN-0039     failed    tests/e2e/flux/business-actions/fin-budget-scenario.action.flux-spec.ts
TC-FIN-0040     failed    tests/e2e/flux/business-actions/fin-budget-vs-actual.value.flux-spec.ts
TC-FIN-0041     passed    tests/e2e/flux/business-actions/fin-cash-forecast.action.flux-spec.ts
TC-FIN-0042     passed    tests/e2e/flux/business-actions/fin-commitment-accounting.action.flux-spec.ts
TC-FIN-0043     passed    tests/e2e/flux/business-actions/fin-credit-facility-interest.action.flux-spec.ts
TC-FIN-0044     passed    tests/e2e/flux/business-actions/fin-credit-facility.action.flux-spec.ts
TC-FIN-0045     passed    tests/e2e/flux/business-actions/fin-employee-advance-cash-repay-reverse.action.flux-spec.ts
TC-FIN-0046     passed    tests/e2e/flux/business-actions/fin-employee-advance-cash-repay.action.flux-spec.ts
TC-FIN-0047     passed    tests/e2e/flux/business-actions/fin-employee-advance.action.flux-spec.ts
TC-FIN-0048     failed    tests/e2e/flux/business-actions/fin-expense-claim-budget.action.flux-spec.ts
TC-FIN-0049     failed    tests/e2e/flux/business-actions/fin-expense-claim.action.flux-spec.ts
TC-FIN-0050     passed    tests/e2e/flux/business-actions/fin-intercompany-cross-company.action.flux-spec.ts
TC-FIN-0051     passed    tests/e2e/flux/business-actions/fin-intercompany-matching-elimination.action.flux-spec.ts
TC-FIN-0052     passed    tests/e2e/flux/business-actions/fin-notes-payable-fx-lifecycle.action.flux-spec.ts
TC-FIN-0053     passed    tests/e2e/flux/business-actions/fin-notes-payable.action.flux-spec.ts
TC-FIN-0054     passed    tests/e2e/flux/business-actions/reverse-preview.action.flux-spec.ts
TC-FIN-0055     passed    tests/e2e/flux/business-actions/voucher-back-link.action.flux-spec.ts
TC-HR-0001      passed    tests/e2e/flux/mobile/approval.mobile.flux-spec.ts
TC-HR-0002      passed    tests/e2e/flux/crud/hr.list-value.flux-spec.ts
TC-HR-0003      passed    tests/e2e/flux/crud/hr.smoke.flux-spec.ts
TC-HR-0004      passed    tests/e2e/flux/negative/e1-1-hr.smoke.flux-spec.ts
TC-HR-0005      passed    tests/e2e/flux/reports/hr-employee-balance.smoke.flux-spec.ts
TC-HR-0006      passed    tests/e2e/flux/reports/hr-employee-net-balance.value.flux-spec.ts
TC-HR-0007      passed    tests/e2e/flux/reports/hr-payroll-simulation-comparison.value.flux-spec.ts
TC-HR-0008      passed    tests/e2e/flux/reports/hr-payroll-simulation.smoke.flux-spec.ts
TC-HR-0009      passed    tests/e2e/flux/business-actions/hr-assessment-dev-plan.action.flux-spec.ts
TC-HR-0010      passed    tests/e2e/flux/business-actions/hr-leave-attendance.action.flux-spec.ts
TC-HR-0011      passed    tests/e2e/flux/business-actions/hr-leave-shift-linkage.action.flux-spec.ts
TC-HR-0012      passed    tests/e2e/flux/business-actions/hr-payroll.action.flux-spec.ts
TC-HR-0013      passed    tests/e2e/flux/business-actions/hr-recruitment.action.flux-spec.ts
TC-HR-0014      passed    tests/e2e/flux/business-actions/hr-salary-simulation.action.flux-spec.ts
TC-HR-0015      passed    tests/e2e/flux/business-actions/hr-shift-assignment.action.flux-spec.ts
TC-HR-0016      failed    tests/e2e/flux/business-actions/hr-shift-rotation.action.flux-spec.ts
TC-HR-0017      failed    tests/e2e/flux/business-actions/hr-shift-swap.action.flux-spec.ts
TC-HR-0018      passed    tests/e2e/flux/business-actions/hr-transfer.action.flux-spec.ts
TC-INV-0001     passed    tests/e2e/flux/business-actions/inventory-stock-move.action.flux-spec.ts
TC-INV-0002     passed    tests/e2e/flux/business-actions/inventory-stock-move-reverse.action.flux-spec.ts
TC-INV-0003     passed    tests/e2e/flux/crud/inventory.smoke.flux-spec.ts
TC-INV-0004     passed    tests/e2e/flux/crud/inventory.list-value.flux-spec.ts
TC-INV-0005     passed    tests/e2e/flux/crud/inventory.write.flux-spec.ts
TC-INV-0006     passed    tests/e2e/flux/dashboards/inventory.smoke.flux-spec.ts
TC-INV-0007     failed    tests/e2e/flux/dashboards/inventory.value.flux-spec.ts
TC-INV-0008     failed    tests/e2e/flux/dashboards/inv-snapshot.value.flux-spec.ts
TC-INV-0009     passed    tests/e2e/flux/mobile/pda-stock-take.mobile.flux-spec.ts
TC-INV-0010     passed    tests/e2e/flux/negative/e1-1-inventory.smoke.flux-spec.ts
TC-INV-0011     passed    tests/e2e/flux/reports/inv-inventory-trace.smoke.flux-spec.ts
TC-INV-0012     passed    tests/e2e/flux/reports/inv-inventory-trace.value.flux-spec.ts
TC-INV-0013     passed    tests/e2e/flux/business-actions/flux-rewired-buttons.smoke.flux-spec.ts
TC-INV-0014     passed    tests/e2e/flux/business-actions/inv-landed-cost-reversal.action.flux-spec.ts
TC-INV-0015     passed    tests/e2e/flux/business-actions/inv-landed-cost.action.flux-spec.ts
TC-INV-0016     passed    tests/e2e/flux/business-actions/transfer-confirm.action.flux-spec.ts
TC-LOG-0001     passed    tests/e2e/flux/crud/logistics.smoke.flux-spec.ts
TC-LOG-0002     passed    tests/e2e/flux/business-actions/log-delivered-freight-posting.action.flux-spec.ts
TC-LOG-0003     passed    tests/e2e/flux/business-actions/log-path2-landed-cost-auto-create.action.flux-spec.ts
TC-LOG-0004     passed    tests/e2e/flux/business-actions/log-shipment.action.flux-spec.ts
TC-MD-0001      passed    tests/e2e/flux/dashboards/master-data.smoke.flux-spec.ts
TC-MD-0002      passed    tests/e2e/flux/dashboards/master-data.value.flux-spec.ts
TC-MD-0003      passed    tests/e2e/flux/crud/master-data.list-value.flux-spec.ts
TC-MD-0004      passed    tests/e2e/flux/crud/master-data.smoke.flux-spec.ts
TC-MD-0005      passed    tests/e2e/flux/crud/master-data.write.flux-spec.ts
TC-MD-0006      passed    tests/e2e/flux/reports/md-material-price-list.smoke.flux-spec.ts
TC-MD-0007      passed    tests/e2e/flux/reports/md-material-price-list.value.flux-spec.ts
TC-MD-0008      passed    tests/e2e/flux/reports/md-partner-list.smoke.flux-spec.ts
TC-MD-0009      passed    tests/e2e/flux/reports/md-partner-list.value.flux-spec.ts
TC-MD-0010      passed    tests/e2e/flux/business-actions/md-exchange-rate-api.action.flux-spec.ts
TC-MD-0011      passed    tests/e2e/flux/business-actions/md-material-customs-validation.action.flux-spec.ts
TC-MD-0012      passed    tests/e2e/flux/business-actions/md-party-query.action.flux-spec.ts
TC-MD-0013      passed    tests/e2e/flux/business-actions/non-status-visibleon-and-master-data.action.flux-spec.ts
TC-MFG-0001     passed    tests/e2e/flux/dashboards/manufacturing.smoke.flux-spec.ts
TC-MFG-0002     failed    tests/e2e/flux/dashboards/manufacturing.value.flux-spec.ts
TC-MFG-0003     passed    tests/e2e/flux/crud/manufacturing.list-value.flux-spec.ts
TC-MFG-0004     passed    tests/e2e/flux/crud/manufacturing.smoke.flux-spec.ts
TC-MFG-0005     passed    tests/e2e/flux/negative/e1-1-manufacturing.smoke.flux-spec.ts
TC-MFG-0006     passed    tests/e2e/flux/orchestration/mfg-chain.flux-spec.ts
TC-MFG-0007     passed    tests/e2e/flux/orchestration/mfg-genealogy.flux-spec.ts
TC-MFG-0008     passed    tests/e2e/flux/orchestration/mfg-inspection-gate.flux-spec.ts
TC-MFG-0009     passed    tests/e2e/flux/orchestration/mfg-subcontract-chain.flux-spec.ts
TC-MFG-0010     passed    tests/e2e/flux/orchestration/mfg-variance.flux-spec.ts
TC-MFG-0011     passed    tests/e2e/flux/reports/mfg-crp-load.smoke.flux-spec.ts
TC-MFG-0012     passed    tests/e2e/flux/reports/mfg-crp-load.value.flux-spec.ts
TC-MFG-0013     passed    tests/e2e/flux/reports/mfg-forecast-variance.smoke.flux-spec.ts
TC-MFG-0014     failed    tests/e2e/flux/reports/mfg-forecast-variance.value.flux-spec.ts
TC-MFG-0015     passed    tests/e2e/flux/reports/mfg-production-variance.smoke.flux-spec.ts
TC-MFG-0016     passed    tests/e2e/flux/reports/mfg-production-variance.value.flux-spec.ts
TC-MFG-0017     passed    tests/e2e/flux/business-actions/mfg-material-issue-reversal.action.flux-spec.ts
TC-MFG-0018     passed    tests/e2e/flux/business-actions/mfg-mrp-simulation.action.flux-spec.ts
TC-MFG-0019     passed    tests/e2e/flux/business-actions/mfg-variance-recompute-reversal.action.flux-spec.ts
TC-MFG-0020     passed    tests/e2e/flux/business-actions/mfg-work-order-exception.action.flux-spec.ts
TC-MFG-0021     passed    tests/e2e/flux/business-actions/mfg-work-order.action.flux-spec.ts
TC-MNT-0001     passed    tests/e2e/flux/dashboards/maintenance-oee.value.flux-spec.ts
TC-MNT-0002     passed    tests/e2e/flux/dashboards/maintenance.smoke.flux-spec.ts
TC-MNT-0003     passed    tests/e2e/flux/dashboards/maintenance.value.flux-spec.ts
TC-MNT-0004     passed    tests/e2e/flux/crud/maintenance.list-value.flux-spec.ts
TC-MNT-0005     passed    tests/e2e/flux/crud/maintenance.smoke.flux-spec.ts
TC-MNT-0006     passed    tests/e2e/flux/crud/maintenance.write.flux-spec.ts
TC-MNT-0007     passed    tests/e2e/flux/reports/mnt-downtime-summary.smoke.flux-spec.ts
TC-MNT-0008     passed    tests/e2e/flux/reports/mnt-downtime-summary.value.flux-spec.ts
TC-MNT-0009     passed    tests/e2e/flux/reports/mnt-maintenance-history.smoke.flux-spec.ts
TC-MNT-0010     passed    tests/e2e/flux/reports/mnt-maintenance-history.value.flux-spec.ts
TC-MNT-0011     passed    tests/e2e/flux/business-actions/maintenance-visit-wizard.action.flux-spec.ts
TC-MNT-0012     passed    tests/e2e/flux/business-actions/maintenance-visit.action.flux-spec.ts
TC-MNT-0013     passed    tests/e2e/flux/business-actions/mnt-ast-linked-visit-anti-double-deduct.action.flux-spec.ts
TC-MNT-0014     passed    tests/e2e/flux/business-actions/mnt-labor-posting.action.flux-spec.ts
TC-MNT-0015     passed    tests/e2e/flux/business-actions/mnt-request-visit-orchestration.action.flux-spec.ts
TC-MNT-0016     passed    tests/e2e/flux/business-actions/mnt-request.action.flux-spec.ts
TC-MNT-0017     passed    tests/e2e/flux/business-actions/mnt-spare-part-posting.action.flux-spec.ts
TC-MNT-0018     passed    tests/e2e/flux/business-actions/mnt-spare-part-usage-reversal.action.flux-spec.ts
TC-MNT-0019     passed    tests/e2e/flux/business-actions/mnt-visit-cancel-reversal.action.flux-spec.ts
TC-NOTIFY-0001  passed    tests/e2e/flux/business-actions/notify-inbox.action.flux-spec.ts
TC-NOTIFY-0002  passed    tests/e2e/flux/business-actions/notify-inbox.reachability.flux-spec.ts
TC-PRJ-0001     passed    tests/e2e/flux/dashboards/projects.smoke.flux-spec.ts
TC-PRJ-0002     passed    tests/e2e/flux/dashboards/projects.value.flux-spec.ts
TC-PRJ-0003     passed    tests/e2e/flux/crud/prj-cost-collection.write.flux-spec.ts
TC-PRJ-0004     passed    tests/e2e/flux/crud/projects.list-value.flux-spec.ts
TC-PRJ-0005     passed    tests/e2e/flux/crud/projects.smoke.flux-spec.ts
TC-PRJ-0006     passed    tests/e2e/flux/reports/prj-cost-summary.smoke.flux-spec.ts
TC-PRJ-0007     passed    tests/e2e/flux/reports/prj-cost-summary.value.flux-spec.ts
TC-PRJ-0008     passed    tests/e2e/flux/reports/prj-timesheet.smoke.flux-spec.ts
TC-PRJ-0009     passed    tests/e2e/flux/reports/prj-timesheet.value.flux-spec.ts
TC-PRJ-0010     passed    tests/e2e/flux/business-actions/f13-kanban-drag.action.flux-spec.ts
TC-PRJ-0011     passed    tests/e2e/flux/business-actions/kanban-oncardmove-r.action.flux-spec.ts
TC-PRJ-0012     failed    tests/e2e/flux/business-actions/projects-pnl-settlement.action.flux-spec.ts
TC-PRJ-0013     passed    tests/e2e/flux/business-actions/projects-settlement-posting.action.flux-spec.ts
TC-PRJ-0014     passed    tests/e2e/flux/business-actions/projects-task.action.flux-spec.ts
TC-PRJ-0015     passed    tests/e2e/flux/business-actions/projects-timesheet-posting.action.flux-spec.ts
TC-PUR-0005     passed    tests/e2e/flux/dashboards/purchase.smoke.flux-spec.ts
TC-PUR-0006     failed    tests/e2e/flux/dashboards/purchase.value.flux-spec.ts
TC-PUR-0007     passed    tests/e2e/flux/crud/child-table-write.flux-spec.ts
TC-PUR-0008     passed    tests/e2e/flux/crud/purchase.list-value.flux-spec.ts
TC-PUR-0009     passed    tests/e2e/flux/crud/purchase.smoke.flux-spec.ts
TC-PUR-0010     passed    tests/e2e/flux/negative/e1-2-purchase.smoke.flux-spec.ts
TC-PUR-0011     failed    tests/e2e/flux/orchestration/p2p-chain.flux-spec.ts
TC-PUR-0012     passed    tests/e2e/flux/orchestration/p2p-reverse-approve.flux-spec.ts
TC-PUR-0013     passed    tests/e2e/flux/orchestration/p2p-reverse.flux-spec.ts
TC-PUR-0014     passed    tests/e2e/flux/business-actions/f11-batch-operations.action.flux-spec.ts
TC-PUR-0015     passed    tests/e2e/flux/business-actions/pur-return.action.flux-spec.ts
TC-QA-0001      passed    tests/e2e/flux/dashboards/qa-dashboard-spc-attributes.value.flux-spec.ts
TC-QA-0002      passed    tests/e2e/flux/dashboards/quality.smoke.flux-spec.ts
TC-QA-0003      failed    tests/e2e/flux/dashboards/quality.value.flux-spec.ts
TC-QA-0004      passed    tests/e2e/flux/crud/quality.list-value.flux-spec.ts
TC-QA-0005      passed    tests/e2e/flux/crud/quality.smoke.flux-spec.ts
TC-QA-0006      passed    tests/e2e/flux/crud/quality.write.flux-spec.ts
TC-QA-0007      passed    tests/e2e/flux/negative/e2-2-employee-id-row-filter.smoke.flux-spec.ts
TC-QA-0008      passed    tests/e2e/flux/reports/qa-inspection-summary.smoke.flux-spec.ts
TC-QA-0009      failed    tests/e2e/flux/reports/qa-inspection-summary.value.flux-spec.ts
TC-QA-0010      passed    tests/e2e/flux/reports/qa-ncr-capa.smoke.flux-spec.ts
TC-QA-0011      passed    tests/e2e/flux/reports/qa-ncr-capa.value.flux-spec.ts
TC-QA-0012      passed    tests/e2e/flux/business-actions/qa-recall.action.flux-spec.ts
TC-QA-0013      failed    tests/e2e/flux/business-actions/qa-spc-attributes-chart.action.flux-spec.ts
TC-QA-0014      passed    tests/e2e/flux/business-actions/quality-capa.action.flux-spec.ts
TC-QA-0015      passed    tests/e2e/flux/business-actions/quality-ncr-resolve-capa-gate.action.flux-spec.ts
TC-QA-0016      passed    tests/e2e/flux/business-actions/quality-ncr-return-disposition.action.flux-spec.ts
TC-QA-0017      passed    tests/e2e/flux/business-actions/quality-ncr-reverse-voucher-line.action.flux-spec.ts
TC-QA-0018      passed    tests/e2e/flux/business-actions/quality-ncr-scrap-posting.action.flux-spec.ts
TC-QA-0019      passed    tests/e2e/flux/business-actions/quality-ncr.action.flux-spec.ts
TC-QA-0020      passed    tests/e2e/flux/business-actions/quality-recall-generate-returns.action.flux-spec.ts
TC-SAL-0001     passed    tests/e2e/flux/business-actions/sal-return.action.flux-spec.ts
TC-SAL-0002     passed    tests/e2e/flux/business-actions/sal-return-exchange.action.flux-spec.ts
TC-SAL-0003     passed    tests/e2e/flux/crud/sales.smoke.flux-spec.ts
TC-SAL-0004     passed    tests/e2e/flux/crud/sales.list-value.flux-spec.ts
TC-SAL-0005     passed    tests/e2e/flux/dashboards/sales.smoke.flux-spec.ts
TC-SAL-0006     failed    tests/e2e/flux/dashboards/sales.value.flux-spec.ts
TC-SAL-0007     passed    tests/e2e/flux/negative/e1-2-sales.smoke.flux-spec.ts
TC-SAL-0008     failed    tests/e2e/flux/orchestration/o2c-chain.flux-spec.ts
TC-SAL-0009     passed    tests/e2e/flux/orchestration/o2c-reverse.flux-spec.ts
TC-SAL-0010     passed    tests/e2e/flux/negative/e2-1-data-auth-filter-active.smoke.flux-spec.ts
TC-SAL-0011     passed    tests/e2e/flux/negative/e2-3-cross-user-row-isolation.flux-spec.ts
TC-SAL-0012     failed    tests/e2e/flux/business-actions/sal-date-range-validation.action.flux-spec.ts
TC-SAL-0013     passed    tests/e2e/flux/business-actions/wizard-feedback.flux-spec.ts

Summary: total=264 passed=242 failed=22 skipped=0 unknown=0

## 特性矩阵

feature                     total passed failed skipped unknown
APS-CONSTRAINT-003          1     1      0      0       0
APS-OPERATION_ORDER-002     1     1      0      0       0
APS-SCHEDULING-001          4     4      0      0       0
AST-CARD-005                9     9      0      0       0
AST-DEPRECIATION-001        3     3      0      0       0
AST-INVENTORY-002           2     2      0      0       0
AST-MAINTENANCE-003         2     2      0      0       0
AST-STATE-004               1     1      0      0       0
B2B-ASN-002                 3     3      0      0       0
B2B-EDI-003                 2     2      0      0       0
B2B-PARTNER-001             2     2      0      0       0
CRM-CONVERSION-009          1     1      0      0       0
CRM-FORECAST-006            2     2      0      0       0
CRM-FUNNEL-005              1     1      0      0       0
CRM-LEAD-003                4     4      0      0       0
CS-CANNED-001               1     1      0      0       0
CS-CSAT-002                 1     1      0      0       0
CS-KB-007                   1     1      0      0       0
CS-SLA-009                  1     1      0      0       0
CS-TICKET-005               3     3      0      0       0
CT-LIFECYCLE-003            4     3      1      0       0
CT-REBATE-005               2     1      1      0       0
DRP-PLAN-003                4     4      0      0       0
DRP-SAFETY_STOCK-002        1     1      0      0       0
DRP-SCENARIO-004            1     1      0      0       0
FIN-BACKLINK-014            2     2      0      0       0
FIN-BADDEBT-004             3     3      0      0       0
FIN-BUDGET-013              6     2      4      0       0
FIN-CLOSE-005               4     4      0      0       0
FIN-DASHBOARD-008           3     3      0      0       0
FIN-INTERCOMPANY-010        2     2      0      0       0
FIN-POSTING-002             3     3      0      0       0
FIN-RECON-003               8     8      0      0       0
FIN-REPORT-012              9     9      0      0       0
FIN-TREASURY-007            8     8      0      0       0
FIN-VOUCHER-001             9     8      1      0       0
HR-COMPETENCY-004           1     1      0      0       0
HR-EMPLOYEE-002             4     4      0      0       0
HR-LEAVE-007                3     3      0      0       0
HR-PAYROLL-001              3     3      0      0       0
HR-PAYROLL_SIM-006          3     3      0      0       0
HR-RECRUITMENT-009          1     1      0      0       0
HR-SHIFT-010                3     1      2      0       0
INV-BALANCE-003             3     3      0      0       0
INV-COUNT-005               2     2      0      0       0
INV-DASHBOARD-008           3     1      2      0       0
INV-LANDED_COST-010         2     2      0      0       0
INV-LEDGER-002              3     3      0      0       0
INV-MOVE-001                6     6      0      0       0
INV-TRACE-006               2     2      0      0       0
INV-TRANSFER-004            1     1      0      0       0
LOG-SHIPMENT-001            4     4      0      0       0
MD-CROSS_BORDER-003         2     2      0      0       0
MD-DASHBOARD-001            2     2      0      0       0
MD-INTERACTION-007          1     1      0      0       0
MD-MATERIAL-005             5     5      0      0       0
MD-PARTY-008                3     3      0      0       0
MFG-BATCH_TRACE-004         1     1      0      0       0
MFG-DASHBOARD-001           2     1      1      0       0
MFG-KITTING-006             1     1      0      0       0
MFG-STATE-003               11    11     0      0       0
MFG-VARIANCE-002            6     5      1      0       0
MNT-EQUIPMENT-001           14    14     0      0       0
MNT-STATE-002               5     5      0      0       0
NOTIFY-NOTIFICATION-001     2     2      0      0       0
PRJ-COST-002                3     3      0      0       0
PRJ-DASHBOARD-001           2     2      0      0       0
PRJ-LIFECYCLE-006           2     2      0      0       0
PRJ-SETTLEMENT-005          2     1      1      0       0
PRJ-TASK-009                3     3      0      0       0
PRJ-TIMESHEET-008           3     3      0      0       0
PUR-DASHBOARD-001           2     1      1      0       0
PUR-INVOICE-008             2     2      0      0       0
PUR-ORDER-007               5     4      1      0       0
PUR-RETURN-003              1     1      0      0       0
PUR-STATE-005               1     1      0      0       0
QA-DASHBOARD-001            3     2      1      0       0
QA-INSPECTION-002           7     5      2      0       0
QA-STATE-003                10    10     0      0       0
SAL-DASHBOARD-008           2     1      1      0       0
SAL-INVOICE-004             2     1      1      0       0
SAL-ORDER-002               5     3      2      0       0
SAL-QUOTATION-001           2     2      0      0       0
SAL-RETURN-005              2     2      0      0       0
SAL-SHIPMENT-003            1     0      1      0       0
SAL-STATE-006               2     2      0      0       0
SAL-WIZARD-010              1     1      0      0       0

## issue 关联

- ISSUE-CT-0001 ← TC-CT-0006
- ISSUE-CT-0002 ← TC-CT-0003
- ISSUE-FIN-0001 ← TC-FIN-0038
- ISSUE-FIN-0002 ← TC-FIN-0039
- ISSUE-FIN-0003 ← TC-FIN-0040
- ISSUE-FIN-0004 ← TC-FIN-0048
- ISSUE-FIN-0005 ← TC-FIN-0049
- ISSUE-HR-0001 ← TC-HR-0016
- ISSUE-HR-0002 ← TC-HR-0017
- ISSUE-INV-0001 ← TC-INV-0007
- ISSUE-INV-0002 ← TC-INV-0008
- ISSUE-MFG-0001 ← TC-MFG-0002
- ISSUE-MFG-0002 ← TC-MFG-0014
- ISSUE-PRJ-0001 ← TC-PRJ-0012
- ISSUE-PUR-0001 ← TC-PUR-0011
- ISSUE-PUR-0002 ← TC-PUR-0006
- ISSUE-QA-0001 ← TC-QA-0009
- ISSUE-QA-0002 ← TC-QA-0003
- ISSUE-QA-0003 ← TC-QA-0013
- ISSUE-SAL-0001 ← TC-SAL-0008
- ISSUE-SAL-0002 ← TC-SAL-0006
- ISSUE-SAL-0003 ← TC-SAL-0012

## ISSUE 定向关联（issueLinkage，WI15）

- open/in-progress 无定向 TC（report-only）: 0
- ISSUE-COMMON-0001: status=resolved targetedTcs=[] lastEvidence=（本 RUN 无定向证据） regression=exempt
- ISSUE-COMMON-0002: status=resolved targetedTcs=[] lastEvidence=（本 RUN 无定向证据） regression=exempt
- ISSUE-COMMON-0003: status=resolved targetedTcs=[] lastEvidence=（本 RUN 无定向证据） regression=exempt
- ISSUE-COMMON-0004: status=resolved targetedTcs=[] lastEvidence=（本 RUN 无定向证据） regression=exempt
- ISSUE-COMMON-0005: status=resolved targetedTcs=[] lastEvidence=（本 RUN 无定向证据） regression=exempt
- ISSUE-COMMON-0006: status=resolved targetedTcs=[] lastEvidence=（本 RUN 无定向证据） regression=exempt
- ISSUE-COMMON-0007: status=resolved targetedTcs=[] lastEvidence=（本 RUN 无定向证据） regression=exempt
- ISSUE-COMMON-0008: status=resolved targetedTcs=[] lastEvidence=（本 RUN 无定向证据） regression=exempt
- ISSUE-COMMON-0009: status=resolved targetedTcs=[] lastEvidence=（本 RUN 无定向证据） regression=exempt
- ISSUE-COMMON-0010: status=resolved targetedTcs=[] lastEvidence=（本 RUN 无定向证据） regression=exempt
- ISSUE-CT-0001: status=resolved targetedTcs=[TC-CT-0006] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-CT-0006
- ISSUE-CT-0002: status=resolved targetedTcs=[TC-CT-0003] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-CT-0003
- ISSUE-FIN-0001: status=resolved targetedTcs=[TC-FIN-0038] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-FIN-0038
- ISSUE-FIN-0002: status=resolved targetedTcs=[TC-FIN-0039] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-FIN-0039
- ISSUE-FIN-0003: status=resolved targetedTcs=[TC-FIN-0040] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-FIN-0040
- ISSUE-FIN-0004: status=resolved targetedTcs=[TC-FIN-0048] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-FIN-0048
- ISSUE-FIN-0005: status=resolved targetedTcs=[TC-FIN-0049] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-FIN-0049
- ISSUE-HR-0001: status=resolved targetedTcs=[TC-HR-0016] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-HR-0016
- ISSUE-HR-0002: status=resolved targetedTcs=[TC-HR-0017] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-HR-0017
- ISSUE-INV-0001: status=resolved targetedTcs=[TC-INV-0007] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-INV-0007
- ISSUE-INV-0002: status=resolved targetedTcs=[TC-INV-0008] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-INV-0008
- ISSUE-MFG-0001: status=resolved targetedTcs=[TC-MFG-0002] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-MFG-0002
- ISSUE-MFG-0002: status=resolved targetedTcs=[TC-MFG-0014] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-MFG-0014
- ISSUE-PRJ-0001: status=resolved targetedTcs=[TC-PRJ-0012] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-PRJ-0012
- ISSUE-PUR-0001: status=resolved targetedTcs=[TC-PUR-0011] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-PUR-0011
- ISSUE-PUR-0002: status=resolved targetedTcs=[TC-PUR-0006] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-PUR-0006
- ISSUE-QA-0001: status=resolved targetedTcs=[TC-QA-0009] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-QA-0009
- ISSUE-QA-0002: status=resolved targetedTcs=[TC-QA-0003] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-QA-0003
- ISSUE-QA-0003: status=resolved targetedTcs=[TC-QA-0013] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-QA-0013
- ISSUE-SAL-0001: status=resolved targetedTcs=[TC-SAL-0008] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-SAL-0008
- ISSUE-SAL-0002: status=resolved targetedTcs=[TC-SAL-0006] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-SAL-0006
- ISSUE-SAL-0003: status=resolved targetedTcs=[TC-SAL-0012] lastEvidence=RUN-20261222T035614Z-flux/failed regression=TC-SAL-0012

## UC 关联（cases 文档逐行提取）

- TC-APS-0002: （无引用）
- TC-APS-0003: （无引用）
- TC-APS-0004: （无引用）
- TC-APS-0005: （无引用）
- TC-APS-0006: （无引用）
- TC-APS-0007: （无引用）
- TC-AST-0003: （无引用）
- TC-AST-0004: （无引用）
- TC-AST-0005: （无引用）
- TC-AST-0006: （无引用）
- TC-AST-0007: （无引用）
- TC-AST-0008: （无引用）
- TC-AST-0009: （无引用）
- TC-AST-0010: （无引用）
- TC-AST-0011: （无引用）
- TC-AST-0012: （无引用）
- TC-AST-0013: （无引用）
- TC-AST-0014: （无引用）
- TC-AST-0015: （无引用）
- TC-AST-0016: （无引用）
- TC-AST-0017: （无引用）
- TC-AST-0018: （无引用）
- TC-AST-0019: （无引用）
- TC-B2B-0002: （无引用）
- TC-B2B-0003: （无引用）
- TC-B2B-0004: （无引用）
- TC-B2B-0005: （无引用）
- TC-B2B-0006: （无引用）
- TC-B2B-0007: （无引用）
- TC-B2B-0008: （无引用）
- TC-CRM-0001: （无引用）
- TC-CRM-0002: （无引用）
- TC-CRM-0003: （无引用）
- TC-CRM-0004: （无引用）
- TC-CRM-0005: （无引用）
- TC-CRM-0006: （无引用）
- TC-CRM-0007: （无引用）
- TC-CRM-0008: （无引用）
- TC-CS-0001: （无引用）
- TC-CS-0002: （无引用）
- TC-CS-0003: （无引用）
- TC-CS-0004: （无引用）
- TC-CS-0005: （无引用）
- TC-CS-0006: （无引用）
- TC-CS-0007: （无引用）
- TC-CT-0001: （无引用）
- TC-CT-0002: （无引用）
- TC-CT-0003: （无引用）
- TC-CT-0004: （无引用）
- TC-CT-0005: （无引用）
- TC-CT-0006: （无引用）
- TC-DRP-0001: （无引用）
- TC-DRP-0002: （无引用）
- TC-DRP-0003: （无引用）
- TC-DRP-0004: （无引用）
- TC-DRP-0005: （无引用）
- TC-DRP-0006: （无引用）
- TC-FIN-0001: （无引用）
- TC-FIN-0002: （无引用）
- TC-FIN-0003: （无引用）
- TC-FIN-0004: （无引用）
- TC-FIN-0005: （无引用）
- TC-FIN-0006: （无引用）
- TC-FIN-0007: （无引用）
- TC-FIN-0008: （无引用）
- TC-FIN-0009: （无引用）
- TC-FIN-0010: （无引用）
- TC-FIN-0011: （无引用）
- TC-FIN-0012: （无引用）
- TC-FIN-0013: （无引用）
- TC-FIN-0014: （无引用）
- TC-FIN-0015: （无引用）
- TC-FIN-0016: （无引用）
- TC-FIN-0017: （无引用）
- TC-FIN-0018: （无引用）
- TC-FIN-0019: （无引用）
- TC-FIN-0020: （无引用）
- TC-FIN-0021: （无引用）
- TC-FIN-0022: （无引用）
- TC-FIN-0023: （无引用）
- TC-FIN-0024: （无引用）
- TC-FIN-0025: （无引用）
- TC-FIN-0026: （无引用）
- TC-FIN-0027: （无引用）
- TC-FIN-0028: （无引用）
- TC-FIN-0029: （无引用）
- TC-FIN-0030: （无引用）
- TC-FIN-0031: （无引用）
- TC-FIN-0032: （无引用）
- TC-FIN-0033: （无引用）
- TC-FIN-0034: （无引用）
- TC-FIN-0035: （无引用）
- TC-FIN-0036: （无引用）
- TC-FIN-0037: （无引用）
- TC-FIN-0038: （无引用）
- TC-FIN-0039: （无引用）
- TC-FIN-0040: （无引用）
- TC-FIN-0041: （无引用）
- TC-FIN-0042: （无引用）
- TC-FIN-0043: （无引用）
- TC-FIN-0044: （无引用）
- TC-FIN-0045: （无引用）
- TC-FIN-0046: （无引用）
- TC-FIN-0047: （无引用）
- TC-FIN-0048: （无引用）
- TC-FIN-0049: （无引用）
- TC-FIN-0050: （无引用）
- TC-FIN-0051: （无引用）
- TC-FIN-0052: （无引用）
- TC-FIN-0053: （无引用）
- TC-FIN-0054: （无引用）
- TC-FIN-0055: （无引用）
- TC-HR-0001: （无引用）
- TC-HR-0002: （无引用）
- TC-HR-0003: （无引用）
- TC-HR-0004: （无引用）
- TC-HR-0005: （无引用）
- TC-HR-0006: （无引用）
- TC-HR-0007: （无引用）
- TC-HR-0008: （无引用）
- TC-HR-0009: （无引用）
- TC-HR-0010: （无引用）
- TC-HR-0011: （无引用）
- TC-HR-0012: （无引用）
- TC-HR-0013: （无引用）
- TC-HR-0014: （无引用）
- TC-HR-0015: （无引用）
- TC-HR-0016: （无引用）
- TC-HR-0017: （无引用）
- TC-HR-0018: （无引用）
- TC-INV-0001: （无引用）
- TC-INV-0002: （无引用）
- TC-INV-0003: （无引用）
- TC-INV-0004: （无引用）
- TC-INV-0005: （无引用）
- TC-INV-0006: （无引用）
- TC-INV-0007: （无引用）
- TC-INV-0008: （无引用）
- TC-INV-0009: （无引用）
- TC-INV-0010: （无引用）
- TC-INV-0011: （无引用）
- TC-INV-0012: （无引用）
- TC-INV-0013: （无引用）
- TC-INV-0014: （无引用）
- TC-INV-0015: （无引用）
- TC-INV-0016: （无引用）
- TC-LOG-0001: （无引用）
- TC-LOG-0002: （无引用）
- TC-LOG-0003: （无引用）
- TC-LOG-0004: （无引用）
- TC-MD-0001: （无引用）
- TC-MD-0002: （无引用）
- TC-MD-0003: （无引用）
- TC-MD-0004: （无引用）
- TC-MD-0005: （无引用）
- TC-MD-0006: （无引用）
- TC-MD-0007: （无引用）
- TC-MD-0008: （无引用）
- TC-MD-0009: （无引用）
- TC-MD-0010: （无引用）
- TC-MD-0011: （无引用）
- TC-MD-0012: （无引用）
- TC-MD-0013: （无引用）
- TC-MFG-0001: （无引用）
- TC-MFG-0002: （无引用）
- TC-MFG-0003: （无引用）
- TC-MFG-0004: （无引用）
- TC-MFG-0005: （无引用）
- TC-MFG-0006: （无引用）
- TC-MFG-0007: （无引用）
- TC-MFG-0008: （无引用）
- TC-MFG-0009: （无引用）
- TC-MFG-0010: （无引用）
- TC-MFG-0011: （无引用）
- TC-MFG-0012: （无引用）
- TC-MFG-0013: （无引用）
- TC-MFG-0014: （无引用）
- TC-MFG-0015: （无引用）
- TC-MFG-0016: （无引用）
- TC-MFG-0017: （无引用）
- TC-MFG-0018: （无引用）
- TC-MFG-0019: （无引用）
- TC-MFG-0020: （无引用）
- TC-MFG-0021: （无引用）
- TC-MNT-0001: （无引用）
- TC-MNT-0002: （无引用）
- TC-MNT-0003: （无引用）
- TC-MNT-0004: （无引用）
- TC-MNT-0005: （无引用）
- TC-MNT-0006: （无引用）
- TC-MNT-0007: （无引用）
- TC-MNT-0008: （无引用）
- TC-MNT-0009: （无引用）
- TC-MNT-0010: （无引用）
- TC-MNT-0011: （无引用）
- TC-MNT-0012: （无引用）
- TC-MNT-0013: （无引用）
- TC-MNT-0014: （无引用）
- TC-MNT-0015: （无引用）
- TC-MNT-0016: （无引用）
- TC-MNT-0017: （无引用）
- TC-MNT-0018: （无引用）
- TC-MNT-0019: （无引用）
- TC-NOTIFY-0001: （无引用）
- TC-NOTIFY-0002: （无引用）
- TC-PRJ-0001: （无引用）
- TC-PRJ-0002: （无引用）
- TC-PRJ-0003: （无引用）
- TC-PRJ-0004: （无引用）
- TC-PRJ-0005: （无引用）
- TC-PRJ-0006: （无引用）
- TC-PRJ-0007: （无引用）
- TC-PRJ-0008: （无引用）
- TC-PRJ-0009: （无引用）
- TC-PRJ-0010: （无引用）
- TC-PRJ-0011: （无引用）
- TC-PRJ-0012: （无引用）
- TC-PRJ-0013: （无引用）
- TC-PRJ-0014: （无引用）
- TC-PRJ-0015: （无引用）
- TC-PUR-0005: （无引用）
- TC-PUR-0006: （无引用）
- TC-PUR-0007: （无引用）
- TC-PUR-0008: （无引用）
- TC-PUR-0009: （无引用）
- TC-PUR-0010: （无引用）
- TC-PUR-0011: （无引用）
- TC-PUR-0012: （无引用）
- TC-PUR-0013: （无引用）
- TC-PUR-0014: （无引用）
- TC-PUR-0015: （无引用）
- TC-QA-0001: （无引用）
- TC-QA-0002: （无引用）
- TC-QA-0003: （无引用）
- TC-QA-0004: （无引用）
- TC-QA-0005: （无引用）
- TC-QA-0006: （无引用）
- TC-QA-0007: （无引用）
- TC-QA-0008: （无引用）
- TC-QA-0009: （无引用）
- TC-QA-0010: （无引用）
- TC-QA-0011: （无引用）
- TC-QA-0012: （无引用）
- TC-QA-0013: （无引用）
- TC-QA-0014: （无引用）
- TC-QA-0015: （无引用）
- TC-QA-0016: （无引用）
- TC-QA-0017: （无引用）
- TC-QA-0018: （无引用）
- TC-QA-0019: （无引用）
- TC-QA-0020: （无引用）
- TC-SAL-0001: （无引用）
- TC-SAL-0002: （无引用）
- TC-SAL-0003: （无引用）
- TC-SAL-0004: （无引用）
- TC-SAL-0005: （无引用）
- TC-SAL-0006: （无引用）
- TC-SAL-0007: （无引用）
- TC-SAL-0008: （无引用）
- TC-SAL-0009: （无引用）
- TC-SAL-0010: （无引用）
- TC-SAL-0011: （无引用）
- TC-SAL-0012: （无引用）
- TC-SAL-0013: （无引用）

## 未登记清单

- tests/e2e/flux/business-actions/all-module-meta-diagnostic.action.flux-spec.ts（no-header）
- tests/e2e/flux/crud/placeholder-pages.smoke.flux-spec.ts（no-header）
- tests/e2e/flux/negative/action-denied.smoke.flux-spec.ts（no-header）
- tests/e2e/flux/negative/dry-run-impact.smoke.flux-spec.ts（no-header）
- tests/e2e/flux/negative/e1-2-menu-filter.smoke.flux-spec.ts（no-header）
- tests/e2e/flux/negative/e1-3-approval-adjacent-auth.smoke.flux-spec.ts（no-header）
- tests/e2e/flux/negative/p2.4-proof-b.smoke.flux-spec.ts（no-header）
- tests/e2e/flux/negative/role-login.smoke.flux-spec.ts（no-header）
- tests/e2e/flux/visual/business-actions.snapshot.flux-spec.ts（no-header）
- tests/e2e/flux/visual/crud-pages.snapshot.flux-spec.ts（no-header）
- tests/e2e/flux/visual/dashboards.snapshot.flux-spec.ts（no-header）
- tests/e2e/flux/visual/dashboards.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/ext-domains-child-table.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/ext-domains-list-filter.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/f12-page-structure.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/f13-non-standard-views.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/f16-complex-pages.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/f16-high-risk.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/f16-p2-complex-pages.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/field-format.value.flux-spec.ts（no-header）
- tests/e2e/flux/visual/list-query-filter.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/maintenance-visit-wizard.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/material-customs.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/party-search-picker.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/readonly-views.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/reports.snapshot.flux-spec.ts（no-header）
- tests/e2e/flux/visual/reports.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/sensitive-masking.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/sensitive-operation-confirmations.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/status-tag.visual.flux-spec.ts（no-header）
- tests/e2e/flux/visual/tree-entity-views.visual.flux-spec.ts（no-header）

## 录屏 / 归档指针

- results: docs/testing/e2e-runs/RUN-20261222T035614Z-flux/results.json
- junit: docs/testing/e2e-runs/RUN-20261222T035614Z-flux/junit.xml
- videos dir: docs/testing/e2e-runs/RUN-20261222T035614Z-flux/videos/
- videos archive: null（specs=0）
- artifactHashes: 见 report.json（manifest 透传）
