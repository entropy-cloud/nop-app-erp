package app.erp.fin.service;

import io.nop.api.core.annotations.core.Locale;
import io.nop.api.core.exceptions.ErrorCode;

/**
 * 财务域业务错误码。应收应付辅助账生成与核销流程中的业务异常使用
 * {@link io.nop.api.core.exceptions.NopException} + 本接口的 {@link ErrorCode}。
 */
@Locale("zh-CN")
public interface ErpFinErrors {

    String ARG_SOURCE_BILL_CODE = "sourceBillCode";
    String ARG_SOURCE_BILL_TYPE = "sourceBillType";
    String ARG_PARTNER_ID = "partnerId";
    String ARG_DIRECTION = "direction";
    String ARG_RECONCILIATION_ID = "reconciliationId";
    String ARG_PAYMENT_ITEM_ID = "paymentItemId";
    String ARG_INVOICE_ITEM_ID = "invoiceItemId";
    String ARG_SETTLE_AMOUNT = "settleAmount";
    String ARG_OPEN_AMOUNT = "openAmount";
    String ARG_RECON_DATE = "reconDate";
    String ARG_INVOICE_DATE = "invoiceDate";
    String ARG_DOC_STATUS = "docStatus";
    String ARG_ID = "id";

    // --- 报销单 / 借款单作用域参数键 ---
    String ARG_CLAIM_CODE = "claimCode";
    String ARG_CLAIM_ID = "claimId";
    String ARG_ADVANCE_CODE = "advanceCode";
    String ARG_ADVANCE_ID = "advanceId";
    String ARG_CLAIMANT_ID = "claimantId";
    String ARG_EMPLOYEE_ID = "employeeId";
    String ARG_CURRENT_STATUS = "currentStatus";
    String ARG_BILL_HEAD_CODE = "billHeadCode";
    String ARG_EXPECTED_STATUS = "expectedStatus";
    String ARG_CURRENT_DOC_STATUS = "currentDocStatus";
    String ARG_EXPECTED_DOC_STATUS = "expectedDocStatus";
    String ARG_LINE_NO = "lineNo";
    String ARG_EXPENSE_TYPE = "expenseType";
    String ARG_AMOUNT_WITH_TAX = "amountWithTax";
    String ARG_LINE_TOTAL = "lineTotal";
    String ARG_ADVANCE_TYPE = "advanceType";

    // --- 票据/资金作用域参数键 ---
    String ARG_NOTES_CODE = "notesCode";
    String ARG_NOTES_ID = "notesId";
    String ARG_CREDIT_FACILITY_ID = "creditFacilityId";
    String ARG_AVAILABLE_AMOUNT = "availableAmount";
    String ARG_FACE_AMOUNT = "faceAmount";
    String ARG_DISCOUNT_RATE = "discountRate";
    String ARG_CONFIG_KEY = "configKey";
    String ARG_FROM_DATE = "fromDate";
    String ARG_TO_DATE = "toDate";
    String ARG_CURRENCY_ID = "currencyId";

    // --- 预算管理作用域参数键 ---
    String ARG_SUBJECT_ID = "subjectId";
    String ARG_COST_CENTER_ID = "costCenterId";
    String ARG_BUDGET_LINE_ID = "budgetLineId";
    String ARG_SCENARIO_ID = "scenarioId";
    String ARG_SCENARIO_CODE = "scenarioCode";
    String ARG_BUDGET_AMOUNT = "budgetAmount";
    String ARG_REQUESTED_AMOUNT = "requestedAmount";
    String ARG_ACTUAL_AMOUNT = "actualAmount";

    // --- 期末结账作用域参数键 ---
    String ARG_PERIOD_ID = "periodId";
    String ARG_PERIOD_CODE = "periodCode";
    String ARG_MODULE = "module";
    String ARG_PREV_MODULE = "prevModule";
    String ARG_CURRENT_PERIOD_STATUS = "currentPeriodStatus";
    String ARG_EXPECTED_PERIOD_STATUS = "expectedPeriodStatus";
    String ARG_ISSUE_COUNT = "issueCount";
    String ARG_YEAR = "year";
    String ARG_EXISTING_PERIOD_COUNT = "existingPeriodCount";
    String ARG_AUX_MODULE = "auxModule";
    String ARG_GL_AMOUNT = "glAmount";
    String ARG_AUX_AMOUNT = "auxAmount";
    String ARG_NEXT_YEAR = "nextYear";

    // --- 银行对账作用域参数键 ---
    String ARG_FUND_ACCOUNT_ID = "fundAccountId";
    String ARG_ACCOUNT_TYPE = "accountType";
    String ARG_STATEMENT_ID = "statementId";
    String ARG_STATEMENT_CODE = "statementCode";
    String ARG_REF_NO = "refNo";
    String ARG_LINE_ID = "lineId";
    String ARG_VOUCHER_LINE_ID = "voucherLineId";
    String ARG_VOUCHER_ID = "voucherId";
    String ARG_BOOK_BALANCE = "bookBalance";
    String ARG_STATEMENT_BALANCE = "statementBalance";
    String ARG_UNRECONCILED_DIFF = "unreconciledDiff";
    String ARG_MATCHED = "matched";
    String ARG_UNMATCHED = "unmatched";
    String ARG_SUSPENSE = "suspense";

    // --- 坏账准备作用域参数键 ---
    String ARG_BAD_DEBT_ID = "badDebtId";
    String ARG_BAD_DEBT_CODE = "badDebtCode";
    String ARG_AR_AP_ITEM_ID = "arApItemId";
    String ARG_REQUIRED_PROVISION = "requiredProvision";
    String ARG_ALLOWANCE_BALANCE = "allowanceBalance";
    String ARG_WRITE_OFF_AMOUNT = "writeOffAmount";

    // --- 报表渲染作用域参数键 ---
    String ARG_REPORT_NAME = "reportName";
    String ARG_RENDER_TYPE = "renderType";

    ErrorCode ERR_AR_AP_ITEM_PARTNER_MISSING = ErrorCode.define("erp.err.fin.ar-ap.partner-missing",
            "来源单据 {sourceBillCode}（类型 {sourceBillType}）的 billData 缺少 partnerId，无法生成辅助账",
            ARG_SOURCE_BILL_CODE, ARG_SOURCE_BILL_TYPE);

    ErrorCode ERR_AR_AP_ITEM_AMOUNT_MISSING = ErrorCode.define("erp.err.fin.ar-ap.amount-missing",
            "来源单据 {sourceBillCode}（类型 {sourceBillType}）的 billData 缺少金额，无法生成辅助账",
            ARG_SOURCE_BILL_CODE, ARG_SOURCE_BILL_TYPE);

    ErrorCode ERR_RECONCILIATION_NOT_FOUND = ErrorCode.define("erp.err.fin.reconciliation.not-found",
            "核销单 {reconciliationId} 不存在", ARG_RECONCILIATION_ID);

    ErrorCode ERR_RECONCILIATION_STATUS_INVALID = ErrorCode.define("erp.err.fin.reconciliation.status-invalid",
            "核销单 {reconciliationId} 当前状态({docStatus})不允许此操作", ARG_RECONCILIATION_ID, ARG_DOC_STATUS);

    ErrorCode ERR_RECONCILIATION_DIRECTION_MISMATCH = ErrorCode.define("erp.err.fin.reconciliation.direction-mismatch",
            "核销行双方应收应付方向不一致（核销单方向={direction}）", ARG_DIRECTION);

    ErrorCode ERR_RECONCILIATION_PARTNER_MISMATCH = ErrorCode.define("erp.err.fin.reconciliation.partner-mismatch",
            "核销项 {paymentItemId} 与发票项 {invoiceItemId} 往来单位不一致",
            ARG_PAYMENT_ITEM_ID, ARG_INVOICE_ITEM_ID);

    ErrorCode ERR_RECONCILIATION_ITEM_NOT_OPEN = ErrorCode.define("erp.err.fin.reconciliation.item-not-open",
            "核销项 {paymentItemId} 已结清/作废，不可再核销", ARG_PAYMENT_ITEM_ID);

    ErrorCode ERR_RECONCILIATION_OVER_AMOUNT = ErrorCode.define("erp.err.fin.reconciliation.over-amount",
            "核销金额 {settleAmount} 超过未核销余额 {openAmount}", ARG_SETTLE_AMOUNT, ARG_OPEN_AMOUNT);

    ErrorCode ERR_RECONCILIATION_DATE_BEFORE_INVOICE = ErrorCode.define("erp.err.fin.reconciliation.date-before-invoice",
            "核销日期 {reconDate} 早于发票业务日期 {invoiceDate}", ARG_RECON_DATE, ARG_INVOICE_DATE);

    ErrorCode ERR_AR_AP_ITEM_NOT_FOUND = ErrorCode.define("erp.err.fin.ar-ap.not-found",
            "辅助账项 {id} 不存在", ARG_ID);

    ErrorCode ERR_AUTO_RECON_DISABLED = ErrorCode.define("erp.err.fin.auto-recon.disabled",
            "自动核销未启用（配置 erp-fin.auto-reconcile=false）");

    ErrorCode ERR_AUTO_RECON_NO_OPEN_ITEMS = ErrorCode.define("erp.err.fin.auto-recon.no-open-items",
            "方向 {direction} 往来单位 {partnerId} 无可核销的开口项", ARG_DIRECTION, ARG_PARTNER_ID);

    // --- 报销单作用域 ---

    ErrorCode ERR_EXPENSE_CLAIM_NOT_FOUND = ErrorCode.define("erp.err.fin.expense-claim.not-found",
            "费用报销单 {claimId} 不存在", ARG_CLAIM_ID);

    ErrorCode ERR_EXPENSE_CLAIM_ILLEGAL_STATUS_TRANSITION = ErrorCode.define("erp.err.fin.expense-claim.illegal-status-transition",
            "费用报销单 {claimCode} 当前审核状态={currentStatus}，不允许执行该操作（期望状态={expectedStatus}）",
            ARG_CLAIM_CODE, ARG_CURRENT_STATUS, ARG_EXPECTED_STATUS);

    ErrorCode ERR_EXPENSE_CLAIM_ILLEGAL_DOC_STATUS_TRANSITION = ErrorCode.define("erp.err.fin.expense-claim.illegal-doc-status-transition",
            "费用报销单 {claimCode} 当前单据状态={currentDocStatus}，不允许执行该操作（期望状态={expectedDocStatus}）",
            ARG_CLAIM_CODE, ARG_CURRENT_DOC_STATUS, ARG_EXPECTED_DOC_STATUS);

    ErrorCode ERR_EXPENSE_CLAIM_LINES_EMPTY = ErrorCode.define("erp.err.fin.expense-claim.lines-empty",
            "费用报销单 {claimCode} 无行明细，不可提交审核", ARG_CLAIM_CODE);

    ErrorCode ERR_EXPENSE_CLAIM_CLAIMANT_INACTIVE = ErrorCode.define("erp.err.fin.expense-claim.claimant-inactive",
            "报销人 {claimantId} 已停用，不可提交或审核", ARG_CLAIMANT_ID);

    ErrorCode ERR_EXPENSE_CLAIM_CLAIMANT_PARTNER_MISSING = ErrorCode.define("erp.err.fin.expense-claim.claimant-partner-missing",
            "报销人 {claimantId} 未配置内部往来单位（partnerId 为空），无法生成员工应付辅助账",
            ARG_CLAIMANT_ID);

    ErrorCode ERR_EXPENSE_CLAIM_AMOUNT_MISMATCH = ErrorCode.define("erp.err.fin.expense-claim.amount-mismatch",
            "费用报销单 {claimCode} 价税合计 {amountWithTax} 不等于行明细合计 {lineTotal}",
            ARG_CLAIM_CODE, ARG_AMOUNT_WITH_TAX, ARG_LINE_TOTAL);

    ErrorCode ERR_EXPENSE_CLAIM_REASON_REQUIRED = ErrorCode.define("erp.err.fin.expense-claim.reason-required",
            "费用报销单 {claimCode} 缺少报销事由（按配置必填）", ARG_CLAIM_CODE);

    ErrorCode ERR_EXPENSE_CLAIM_EXPENSE_TYPE_REQUIRED = ErrorCode.define("erp.err.fin.expense-claim.expense-type-required",
            "费用报销单 {claimCode} 第 {lineNo} 行缺少费用类型（按配置必填）",
            ARG_CLAIM_CODE, ARG_LINE_NO);

    ErrorCode ERR_EXPENSE_CLAIM_NOT_REVERSED_BEFORE_CANCEL = ErrorCode.define("erp.err.fin.expense-claim.not-reversed-before-cancel",
            "费用报销单 {claimCode} 已过账，须先反审核（红字冲销）再作废", ARG_CLAIM_CODE);

    // --- 借款单作用域 ---

    ErrorCode ERR_EMPLOYEE_ADVANCE_NOT_FOUND = ErrorCode.define("erp.err.fin.employee-advance.not-found",
            "员工借款单 {advanceId} 不存在", ARG_ADVANCE_ID);

    ErrorCode ERR_EMPLOYEE_ADVANCE_ILLEGAL_STATUS_TRANSITION = ErrorCode.define("erp.err.fin.employee-advance.illegal-status-transition",
            "员工借款单 {advanceCode} 当前审核状态={currentStatus}，不允许执行该操作（期望状态={expectedStatus}）",
            ARG_ADVANCE_CODE, ARG_CURRENT_STATUS, ARG_EXPECTED_STATUS);

    ErrorCode ERR_EMPLOYEE_ADVANCE_ILLEGAL_DOC_STATUS_TRANSITION = ErrorCode.define("erp.err.fin.employee-advance.illegal-doc-status-transition",
            "员工借款单 {advanceCode} 当前单据状态={currentDocStatus}，不允许执行该操作（期望状态={expectedDocStatus}）",
            ARG_ADVANCE_CODE, ARG_CURRENT_DOC_STATUS, ARG_EXPECTED_DOC_STATUS);

    ErrorCode ERR_EMPLOYEE_ADVANCE_EMPLOYEE_INACTIVE = ErrorCode.define("erp.err.fin.employee-advance.employee-inactive",
            "借款人 {employeeId} 已停用，不可提交或审核", ARG_EMPLOYEE_ID);

    ErrorCode ERR_EMPLOYEE_ADVANCE_EMPLOYEE_PARTNER_MISSING = ErrorCode.define("erp.err.fin.employee-advance.employee-partner-missing",
            "借款人 {employeeId} 未配置内部往来单位（partnerId 为空），无法生成员工预支应收辅助账",
            ARG_EMPLOYEE_ID);

    ErrorCode ERR_EMPLOYEE_ADVANCE_AMOUNT_INVALID = ErrorCode.define("erp.err.fin.employee-advance.amount-invalid",
            "员工借款单 {advanceCode} 借款金额必须大于 0", ARG_ADVANCE_CODE);

    ErrorCode ERR_EMPLOYEE_ADVANCE_NOT_REVERSED_BEFORE_CANCEL = ErrorCode.define("erp.err.fin.employee-advance.not-reversed-before-cancel",
            "员工借款单 {advanceCode} 已过账，须先反审核（红字冲销）再作废", ARG_ADVANCE_CODE);

    ErrorCode ERR_EMPLOYEE_ADVANCE_NOT_REPAYABLE = ErrorCode.define("erp.err.fin.employee-advance.not-repayable",
            "员工借款单 {advanceId} 不可现金还款（须已过账且 APPROVED）：posted/postoveStatus 异常",
            ARG_ADVANCE_ID);

    ErrorCode ERR_EMPLOYEE_ADVANCE_CASH_REPAY_AMOUNT_INVALID = ErrorCode.define("erp.err.fin.employee-advance.cash-repay-amount-invalid",
            "员工借款单 {advanceId} 现金还款金额 {settleAmount} 必须大于 0",
            ARG_ADVANCE_ID, ARG_SETTLE_AMOUNT);

    ErrorCode ERR_EMPLOYEE_ADVANCE_CASH_REPAY_EXCEEDS_OUTSTANDING = ErrorCode.define("erp.err.fin.employee-advance.cash-repay-exceeds-outstanding",
            "员工借款单 {advanceId} 现金还款金额 {settleAmount} 超过未还余额 {openAmount}",
            ARG_ADVANCE_ID, ARG_SETTLE_AMOUNT, ARG_OPEN_AMOUNT);

    ErrorCode ERR_EMPLOYEE_ADVANCE_CASH_REPAY_VOUCHER_NOT_FOUND = ErrorCode.define("erp.err.fin.employee-advance.cash-repay-voucher-not-found",
            "员工借款单 {advanceId} 未找到可红冲的现金还款凭证（无已过账 EA-CASH-REPAY-{advanceCode}-* NORMAL 凭证）",
            ARG_ADVANCE_ID, ARG_ADVANCE_CODE);

    // --- 坏账 reverseApprove 作用域 ---

    ErrorCode ERR_BAD_DEBT_NOT_APPROVED_OR_NOT_POSTED = ErrorCode.define("erp.err.fin.bad-debt.not-approved-or-not-posted",
            "坏账单 {badDebtId} 当前不可反审核（须 approvalStatus=APPROVED 且已生成凭证）",
            ARG_BAD_DEBT_ID);

    // --- 票据（应收/应付）作用域 ---

    ErrorCode ERR_NOTES_RECEIVABLE_NOT_FOUND = ErrorCode.define("erp.err.fin.notes-receivable.not-found",
            "应收票据 {notesId} 不存在", ARG_NOTES_ID);

    ErrorCode ERR_NOTES_RECEIVABLE_ILLEGAL_STATUS_TRANSITION = ErrorCode.define("erp.err.fin.notes-receivable.illegal-status-transition",
            "应收票据 {notesCode} 当前状态={currentStatus}，不允许执行该操作（期望状态={expectedStatus}）",
            ARG_NOTES_CODE, ARG_CURRENT_STATUS, ARG_EXPECTED_STATUS);

    ErrorCode ERR_NOTES_PAYABLE_NOT_FOUND = ErrorCode.define("erp.err.fin.notes-payable.not-found",
            "应付票据 {notesId} 不存在", ARG_NOTES_ID);

    ErrorCode ERR_NOTES_PAYABLE_ILLEGAL_STATUS_TRANSITION = ErrorCode.define("erp.err.fin.notes-payable.illegal-status-transition",
            "应付票据 {notesCode} 当前状态={currentStatus}，不允许执行该操作（期望状态={expectedStatus}）",
            ARG_NOTES_CODE, ARG_CURRENT_STATUS, ARG_EXPECTED_STATUS);

    ErrorCode ERR_NOTES_AMOUNT_INVALID = ErrorCode.define("erp.err.fin.notes.amount-invalid",
            "票据 {notesCode} 票面金额必须大于 0", ARG_NOTES_CODE);

    ErrorCode ERR_NOTES_DISCOUNT_FX_RATE_REQUIRED = ErrorCode.define("erp.err.fin.notes.discount-fx-rate-required",
            "外币票据 {notesCode}（currencyId={currencyId}）贴现启用 FX 派生（erp-fin.notes-fx-gain-loss-enabled=true）时贴现日即期汇率(exchangeRate)必填",
            ARG_NOTES_CODE, ARG_CURRENCY_ID);

    // --- 授信额度作用域 ---

    ErrorCode ERR_CREDIT_FACILITY_NOT_FOUND = ErrorCode.define("erp.err.fin.credit-facility.not-found",
            "授信额度 {creditFacilityId} 不存在", ARG_CREDIT_FACILITY_ID);

    ErrorCode ERR_CREDIT_FACILITY_INSUFFICIENT = ErrorCode.define("erp.err.fin.credit-facility.insufficient",
            "授信额度 {creditFacilityId} 可用额度 {availableAmount} 不足，无法开出银承票面 {faceAmount}",
            ARG_CREDIT_FACILITY_ID, ARG_AVAILABLE_AMOUNT, ARG_FACE_AMOUNT);

    ErrorCode ERR_CREDIT_FACILITY_INTEREST_INVALID_DATE_RANGE = ErrorCode.define("erp.err.fin.credit-facility-interest.invalid-date-range",
            "授信利息计提日期区间非法：fromDate {fromDate} 晚于 toDate {toDate}",
            ARG_FROM_DATE, ARG_TO_DATE);

    ErrorCode ERR_CREDIT_FACILITY_INTEREST_RATE_NOT_CONFIGURED = ErrorCode.define("erp.err.fin.credit-facility-interest.rate-not-configured",
            "授信利息计提未启用：配置键 {configKey} 缺省值 0（关闭门控），请配置非零年化利率后重试",
            ARG_CONFIG_KEY);

    // --- 期末结账作用域 ---

    ErrorCode ERR_PERIOD_NOT_FOUND = ErrorCode.define("erp.err.fin.period-close.period-not-found",
            "会计期间 {periodId} 不存在", ARG_PERIOD_ID);

    ErrorCode ERR_PERIOD_ILLEGAL_TRANSITION = ErrorCode.define("erp.err.fin.period-close.illegal-transition",
            "会计期间 {periodCode} 当前状态={currentPeriodStatus}，不允许执行该操作（期望状态={expectedPeriodStatus}）",
            ARG_PERIOD_CODE, ARG_CURRENT_PERIOD_STATUS, ARG_EXPECTED_PERIOD_STATUS);

    ErrorCode ERR_MODULE_OUT_OF_ORDER = ErrorCode.define("erp.err.fin.period-close.module-out-of-order",
            "模块 {module} 关账前置未满足：上一模块 {prevModule} 尚未关账",
            ARG_MODULE, ARG_PREV_MODULE);

    ErrorCode ERR_PRE_CHECK_BLOCKED = ErrorCode.define("erp.err.fin.period-close.pre-check-blocked",
            "会计期间 {periodCode} 前置检查未通过（共 {issueCount} 项问题），阻止结账",
            ARG_PERIOD_CODE, ARG_ISSUE_COUNT);

    ErrorCode ERR_REVERSE_CLOSE_APPROVAL_REQUIRED = ErrorCode.define("erp.err.fin.period-close.reverse-approval-required",
            "会计期间 {periodCode} 反结账需审批（配置 erp-fin.reverse-close-approval-required=true）",
            ARG_PERIOD_CODE);

    ErrorCode ERR_PERIODS_ALREADY_EXIST = ErrorCode.define("erp.err.fin.period-close.periods-already-exist",
            "年度 {year} 会计期间已存在 {existingPeriodCount} 条，禁止重复生成（配置 erp-fin.period-generate-skip-existing=true 可仅补缺失月份）",
            ARG_YEAR, ARG_EXISTING_PERIOD_COUNT);

    ErrorCode ERR_AUXILIARY_RECON_MISMATCH = ErrorCode.define("erp.err.fin.period-close.auxiliary-recon-mismatch",
            "年度结转辅助账对账不一致：{auxModule} 辅助账合计 {auxAmount} ≠ 总账科目余额 {glAmount}（差异超过精度容忍），阻止年度结账",
            ARG_AUX_MODULE, ARG_AUX_AMOUNT, ARG_GL_AMOUNT);

    ErrorCode ERR_REVERSE_CLOSE_NEXT_YEAR_EXISTS = ErrorCode.define("erp.err.fin.period-close.reverse-next-year-exists",
            "会计期间 {periodCode} 反结账被阻止：次年（{nextYear}）期间已创建，须先删除次年期间再反结账",
            ARG_PERIOD_CODE, ARG_NEXT_YEAR);

    ErrorCode ERR_REVERSE_CLOSE_REASON_REQUIRED = ErrorCode.define("erp.err.fin.period-close.reverse-close-reason-required",
            "会计期间 {periodCode} 反结账原因必填（审计要求，RC-9 全程审计[操作人/原因]）",
            ARG_PERIOD_CODE);

    // P2-CK-fin-015：reverseVoucher 对业务/红字凭证（有业财回链）拒绝单边标记——
    // 标记后源单 posted 不回退、辅助账不取消、后续反审核被永久阻断；提示走源单反审核路径。
    ErrorCode ERR_REVERSE_VOUCHER_BILL_LINKED = ErrorCode.define("erp.err.fin.reverse-voucher-bill-linked",
            "凭证 {voucherId} 为业务/红字回链凭证，不可单边标记红冲；请通过源单反审核触发完整红冲闭环",
            ARG_VOUCHER_ID);

    ErrorCode ERR_CLOSE_SUBJECT_NOT_CONFIGURED = ErrorCode.define("erp.err.fin.period-close.subject-not-configured",
            "期末结账所需科目/汇率未配置：配置键 {configKey}",
            ARG_CONFIG_KEY);

    // --- 银行对账作用域 ---

    ErrorCode ERR_FUND_ACCOUNT_NOT_FOUND = ErrorCode.define("erp.err.fin.bank-recon.fund-account-not-found",
            "资金账户 {fundAccountId} 不存在", ARG_FUND_ACCOUNT_ID);

    ErrorCode ERR_FUND_ACCOUNT_NOT_BANK = ErrorCode.define("erp.err.fin.bank-recon.fund-account-not-bank",
            "资金账户 {fundAccountId} 类型({accountType})非 BANK，不可导入银行对账单",
            ARG_FUND_ACCOUNT_ID, ARG_ACCOUNT_TYPE);

    ErrorCode ERR_BANK_STMT_DUPLICATE = ErrorCode.define("erp.err.fin.bank-recon.stmt-duplicate",
            "银行流水重复导入：参考号 {refNo} 已存在（账户 {fundAccountId}）",
            ARG_REF_NO, ARG_FUND_ACCOUNT_ID);

    ErrorCode ERR_BANK_IMPORT_REFNO_REQUIRED = ErrorCode.define("erp.err.fin.bank-recon.import-refno-required",
            "配置 erp-fin.bank-import-strict-refno=true 时，银行流水行必须提供 refNo",
            ARG_FUND_ACCOUNT_ID);

    ErrorCode ERR_BANK_IMPORT_LINE_INVALID = ErrorCode.define("erp.err.fin.bank-recon.import-line-invalid",
            "银行流水行数据非法（账户 {fundAccountId}，参考号 {refNo}）：日期/方向/金额不可为空且金额不可为负",
            ARG_FUND_ACCOUNT_ID, ARG_REF_NO);

    ErrorCode ERR_BANK_STMT_NOT_FOUND = ErrorCode.define("erp.err.fin.bank-recon.stmt-not-found",
            "银行对账单 {statementId} 不存在", ARG_STATEMENT_ID);

    ErrorCode ERR_BANK_STMT_LINE_NOT_FOUND = ErrorCode.define("erp.err.fin.bank-recon.stmt-line-not-found",
            "银行对账单行 {lineId} 不存在", ARG_LINE_ID);

    ErrorCode ERR_BANK_STMT_LINE_ALREADY_MATCHED = ErrorCode.define("erp.err.fin.bank-recon.stmt-line-already-matched",
            "银行对账单行 {lineId} 已勾对（状态非 UNMATCHED），不可重复勾对",
            ARG_LINE_ID);

    ErrorCode ERR_VOUCHER_LINE_NOT_FOUND = ErrorCode.define("erp.err.fin.bank-recon.voucher-line-not-found",
            "凭证行 {voucherLineId} 不存在", ARG_VOUCHER_LINE_ID);

    ErrorCode ERR_BANK_RECON_NOT_FOUND = ErrorCode.define("erp.err.fin.bank-recon.recon-not-found",
            "银行余额调节表 {statementCode} 不存在", ARG_STATEMENT_CODE);

    ErrorCode ERR_BANK_RECON_NOT_BALANCED = ErrorCode.define("erp.err.fin.bank-recon.not-balanced",
            "余额调节表不平：账面余额 {bookBalance} + 在途 − 未达 ≠ 对账单余额 {statementBalance}（差异 {unreconciledDiff}）",
            ARG_BOOK_BALANCE, ARG_STATEMENT_BALANCE, ARG_UNRECONCILED_DIFF);

    ErrorCode ERR_BANK_RECON_PERIOD_CLOSED = ErrorCode.define("erp.err.fin.bank-recon.period-closed",
            "对账单所属期间 glStatus=CLOSED，不可生成新的余额调节表（statementId={statementId}）",
            ARG_STATEMENT_ID);

    ErrorCode ERR_BANK_RECON_ILLEGAL_DOC_STATUS_TRANSITION = ErrorCode.define("erp.err.fin.bank-recon.illegal-doc-status-transition",
            "余额调节表 {statementCode} 当前单据状态={currentDocStatus}，不允许执行该操作（期望状态={expectedDocStatus}）",
            ARG_STATEMENT_CODE, ARG_CURRENT_DOC_STATUS, ARG_EXPECTED_DOC_STATUS);

    // --- 坏账准备作用域 ---

    ErrorCode ERR_BAD_DEBT_NOT_FOUND = ErrorCode.define("erp.err.fin.bad-debt.not-found",
            "坏账单 {badDebtId} 不存在", ARG_BAD_DEBT_ID);

    ErrorCode ERR_BAD_DEBT_ILLEGAL_APPROVAL_TRANSITION = ErrorCode.define("erp.err.fin.bad-debt.illegal-approval-transition",
            "坏账单 {badDebtCode} 当前审核状态={currentStatus}，不允许执行该操作（期望状态={expectedStatus}）",
            ARG_BAD_DEBT_CODE, ARG_CURRENT_STATUS, ARG_EXPECTED_STATUS);

    ErrorCode ERR_BAD_DEBT_AR_AP_ITEM_NOT_OPEN = ErrorCode.define("erp.err.fin.bad-debt.ar-ap-item-not-open",
            "应收辅助账项 {arApItemId} 当前状态不可坏账核销（须为 OPEN/PARTIAL）", ARG_AR_AP_ITEM_ID);

    // F2.2（P2-CK-fin2-005）：辅助账回滚通道守卫
    ErrorCode ERR_AR_AP_ITEM_SETTLED_NOT_REVERSABLE = ErrorCode.define("erp.err.fin.ar-ap-item.settled-not-reversable",
            "辅助账项已核销（settled={settledAmount}）不可随源单红冲——请先反审核相关核销单", "settledAmount");
    ErrorCode ERR_AR_AP_ITEM_CANCELLED_NOT_SETTLABLE = ErrorCode.define("erp.err.fin.ar-ap-item.cancelled-not-settlable",
            "目标辅助账项已作废，核销单不可反向回写（防作废项复活）");

    // F2.2（P1-CK-fin2-004）：坏账执行体交错时序守卫
    ErrorCode ERR_BAD_DEBT_RESIDUAL_NOT_ZERO = ErrorCode.define("erp.err.fin.bad-debt.residual-not-zero",
            "坏账核销后残额非零（{residualOpen}）——审批期间 open 已变化，请作废重建单据", ARG_BAD_DEBT_ID);
    ErrorCode ERR_BAD_DEBT_RECOVERY_EXCEEDS_SETTLED = ErrorCode.define("erp.err.fin.bad-debt.recovery-exceeds-settled",
            "坏账收回金额超过当前已核销额（settled={settledAmount}）——交错时序下收回单已悬空", ARG_BAD_DEBT_ID);
    ErrorCode ERR_BAD_DEBT_ITEM_STATE_MISMATCH = ErrorCode.define("erp.err.fin.bad-debt.item-state-mismatch",
            "辅助账项现态与操作不匹配（currentStatus={currentStatus}）——交错时序拒绝写穿", ARG_BAD_DEBT_ID);

    ErrorCode ERR_BAD_DEBT_AR_AP_ITEM_NOT_WRITTEN_OFF = ErrorCode.define("erp.err.fin.bad-debt.ar-ap-item-not-written-off",
            "应收辅助账项 {arApItemId} 当前状态非 WRITTEN_OFF，不可恢复", ARG_AR_AP_ITEM_ID);

    ErrorCode ERR_BAD_DEBT_AMOUNT_OVER_OPEN = ErrorCode.define("erp.err.fin.bad-debt.amount-over-open",
            "坏账核销/恢复金额 {writeOffAmount} 超过应收辅助账项未核销余额 {openAmount}",
            ARG_WRITE_OFF_AMOUNT, ARG_OPEN_AMOUNT);

    ErrorCode ERR_BAD_DEBT_AMOUNT_INVALID = ErrorCode.define("erp.err.fin.bad-debt.amount-invalid",
            "坏账核销/恢复金额必须大于 0");

    ErrorCode ERR_BAD_DEBT_NRV_NEGATIVE = ErrorCode.define("erp.err.fin.bad-debt.nrv-negative",
            "应收净额（NRV）为负：应收总额 {openAmount} − 坏账准备 {allowanceBalance} < 0，数据异常或 Allowance 反转",
            ARG_OPEN_AMOUNT, ARG_ALLOWANCE_BALANCE);

    ErrorCode ERR_BAD_DEBT_PROVISION_NOT_FOUND = ErrorCode.define("erp.err.fin.bad-debt-provision.not-found",
            "会计期间 {periodCode} 未找到已过账的坏账准备计提/释放凭证（BAD_DEBT_RESERVE/RELEASE），无凭证可反向",
            ARG_PERIOD_ID, ARG_PERIOD_CODE);

    ErrorCode ERR_BAD_DEBT_PROVISION_PERIOD_FINAL_CLOSED = ErrorCode.define("erp.err.fin.bad-debt-provision.period-final-closed",
            "会计期间 {periodCode} 已最终关闭（CLOSED_FINAL），不允许反向坏账准备计提",
            ARG_PERIOD_ID, ARG_PERIOD_CODE);

    // --- 预算管理作用域（budget.md） ---

    ErrorCode ERR_BUDGET_EXCEEDED = ErrorCode.define("erp.err.fin.budget.exceeded",
            "预算超支：科目 {subjectId} 余量 {availableAmount} 不足以承担申请金额 {requestedAmount}（HARD 级别拦截）",
            ARG_SUBJECT_ID, ARG_AVAILABLE_AMOUNT, ARG_REQUESTED_AMOUNT);

    ErrorCode ERR_BUDGET_SCENARIO_ILLEGAL_TRANSITION = ErrorCode.define("erp.err.fin.budget.scenario.illegal-transition",
            "预算方案 {scenarioCode} 当前状态 {currentDocStatus} 不允许此操作，期望 {expectedDocStatus}",
            ARG_SCENARIO_CODE, ARG_CURRENT_DOC_STATUS, ARG_EXPECTED_DOC_STATUS);

    ErrorCode ERR_BUDGET_SCENARIO_NO_LINES = ErrorCode.define("erp.err.fin.budget.scenario.no-lines",
            "预算方案 {scenarioCode} 无预算明细行，无法生成预算凭证",
            ARG_SCENARIO_CODE);

    // --- 预算管理 A2 扩展（plan 2026-07-21-1206-2：多年度/结转/承付） ---

    ErrorCode ERR_BUDGET_SCENARIO_NOT_APPROVED = ErrorCode.define("erp.err.fin.budget.scenario.not-approved",
            "预算方案 {scenarioCode} 当前状态 {currentDocStatus} 不允许此操作（rollForward/carryForward 前置：源方案必须 APPROVED）",
            ARG_SCENARIO_CODE, ARG_CURRENT_DOC_STATUS);

    ErrorCode ERR_BUDGET_PERIOD_MISMATCH = ErrorCode.define("erp.err.fin.budget.period-mismatch",
            "预算期间 {periodId} 不在方案年度 {year} 范围（滚动复制/结转期间映射失败）",
            ARG_PERIOD_ID, ARG_YEAR);

    ErrorCode ERR_BUDGET_COMMITMENT_ALREADY_RELEASED = ErrorCode.define("erp.err.fin.budget.commitment.already-released",
            "重复释放承付：单据 {sourceBillType}/{sourceBillCode} 的原 COMMITMENT 凭证已红冲或不存在",
            ARG_SOURCE_BILL_TYPE, ARG_SOURCE_BILL_CODE);

    ErrorCode ERR_BUDGET_CARRY_FORWARD_RULE_INVALID = ErrorCode.define("erp.err.fin.budget.carry-forward-rule-invalid",
            "结转规则校验失败：源方案 {scenarioCode} 与目标方案 {targetScenarioCode} 跨 orgId/acctSchemaId/currencyId，或 rule={rule} 非法",
            ARG_SCENARIO_CODE, "targetScenarioCode", "rule");

    ErrorCode ERR_BUDGET_COMMITMENT_SUBJECT_NOT_CONFIGURED = ErrorCode.define("erp.err.fin.budget.commitment.subject-not-configured",
            "承付占用科目未配置（启用 erp-fin.budget-commitment-enabled=true 时必须配置 erp-fin.budget-commitment-subject-code）");

    // P2-CK-fin3-009：预算控制期间解析失败显式拒绝（HARD 模式；修复 periodId=null 静默 fail-open）
    ErrorCode ERR_BUDGET_PERIOD_NOT_RESOLVED = ErrorCode.define("erp.err.fin.budget-period-not-resolved",
            "预算控制期间解析失败（业务日期不在任何会计期间或期间未建），来源单据 {sourceBillType}/{sourceBillCode} 按模式拒绝",
            "sourceBillType", "sourceBillCode");

    // --- 报表渲染作用域 ---

    ErrorCode ERR_REPORT_NAME_INVALID = ErrorCode.define("erp.err.fin.report.name-invalid",
            "报表名 {reportName} 非法（含路径注入字符或不合规段），拒绝渲染",
            ARG_REPORT_NAME);

    ErrorCode ERR_REPORT_RENDER_TYPE_INVALID = ErrorCode.define("erp.err.fin.report.render-type-invalid",
            "渲染类型[{renderType}]非法（仅允许 html/xlsx/pdf）",
            ARG_RENDER_TYPE);

    ErrorCode ERR_FIN_VOUCHER_ILLEGAL_TRANSITION = ErrorCode.define(
            "erp.err.fin.voucher.illegal-transition",
            "凭证[{voucherId}]当前状态[{currentStatus}]不允许此操作",
            ARG_VOUCHER_ID, ARG_CURRENT_STATUS);

    String ARG_PERIOD_STATUS = "periodStatus";

    ErrorCode ERR_FIN_VOUCHER_PERIOD_LOCKED = ErrorCode.define(
            "erp.err.fin.voucher.period-locked",
            "凭证[{voucherId}]所属会计期间已{periodStatus}，凭证已锁定，不允许过账或红冲操作",
            ARG_VOUCHER_ID, ARG_PERIOD_STATUS);

    // --- 多公司运营深度作用域（A3，plan 2026-07-22-1000-1，multi-company.md） ---

    String ARG_FROM_ORG_ID = "fromOrgId";
    String ARG_TO_ORG_ID = "toOrgId";
    String ARG_MATERIAL_ID = "materialId";
    String ARG_PAIR_KEY = "pairKey";
    String ARG_ELIMINATION_ID = "eliminationId";
    String ARG_MATCH_ID = "matchId";

    ErrorCode ERR_TRANSFER_PRICE_NOT_FOUND = ErrorCode.define("erp.err.fin.transfer-price.not-found",
            "未找到转移定价规则：fromOrgId={fromOrgId} toOrgId={toOrgId} materialId={materialId}（跨法人调拨启用时必须配置定价规则）",
            ARG_FROM_ORG_ID, ARG_TO_ORG_ID, ARG_MATERIAL_ID);

    ErrorCode ERR_INTERCOMPANY_SAME_LEGAL_ENTITY = ErrorCode.define("erp.err.fin.intercompany.same-legal-entity",
            "调拨双方 fromOrgId={fromOrgId} toOrgId={toOrgId} 属同一法人根，非跨法人交易，不应触发内部交易凭证生成",
            ARG_FROM_ORG_ID, ARG_TO_ORG_ID);

    ErrorCode ERR_TRANSFER_PRICE_PERIOD_INVALID = ErrorCode.define("erp.err.fin.transfer-price.period-invalid",
            "转移定价规则有效期非法或与业务日期 {fromDate}~{toDate} 不匹配：fromOrgId={fromOrgId} materialId={materialId}",
            ARG_FROM_DATE, ARG_TO_DATE, ARG_FROM_ORG_ID, ARG_MATERIAL_ID);

    ErrorCode ERR_INTERCOMPANY_MATCH_PERIOD_CLOSED = ErrorCode.define("erp.err.fin.intercompany-match.period-closed",
            "会计期间 {periodId} 已关闭，不允许执行公司间配对", ARG_PERIOD_ID);

    ErrorCode ERR_ELIMINATION_ALREADY_POSTED = ErrorCode.define("erp.err.fin.elimination.already-posted",
            "抵消候选 {eliminationId} 当前状态非 CANDIDATE，已生成草稿分录或已过账，不可重复处理",
            ARG_ELIMINATION_ID);

    ErrorCode ERR_ELIMINATION_NO_CANDIDATES = ErrorCode.define("erp.err.fin.elimination.no-candidates",
            "会计期间 {periodId} 无可抵消候选（未识别到配对记录或候选已处理）", ARG_PERIOD_ID);

    // --- 职责分离（SoD）守卫（plan 2026-07-31-1023-2 R3.3）：审核人与单据创建人不可为同一人 ---
    String ARG_USER_ID = "userId";

    ErrorCode ERR_FIN_APPROVER_IS_CREATOR = ErrorCode.define("erp.err.fin.approver-is-creator",
            "审核人与单据创建人不可为同一人（违反职责分离）：{userId}",
            ARG_USER_ID);

    // --- 过账引擎前置守卫族（plan 2026-08-15-1838-1，RC-R1.41 + RC-R1.42） ---

    String ARG_CURRENCY_CODE = "currencyCode";
    String ARG_RULE_CODE = "ruleCode";
    String ARG_PERCENT_SUM = "percentSum";

    /** 外币过账汇率缺失守卫（RC-R1.42，L1 UC-FIN-12 断言②「若 汇率缺失 → 报错拒绝过账」）。
     *  prepareContext 在事件币种为非本位币且未显式传 exchangeRate 时抛出，替代既有静默回退 rate=1。 */
    ErrorCode ERR_EXCHANGE_RATE_REQUIRED = ErrorCode.define("erp.err.fin.exchange-rate-required",
            "币种 {currencyCode} 的汇率缺失，无法折算过账（外币过账必须显式提供 exchangeRate）",
            ARG_CURRENCY_CODE);

    /** GlDistribution 科目分摊比例合计校验（RC-R1.41，L1 UC-FIN-04/15「若 Σ percent != 100 → 抛异常拒绝过账」）。 */
    ErrorCode ERR_GL_DISTRIBUTION_PERCENT_SUM = ErrorCode.define("erp.err.fin.gl-distribution.percent-sum",
            "科目分摊规则 {ruleCode} 分摊比例合计 {percentSum} 不等于 100，拒绝过账",
            ARG_RULE_CODE, ARG_PERCENT_SUM);

    // ---------- E3.5 文档摄取管道（document-driven-ap-automation.md） ----------

    String ARG_DOCUMENT_ID = "documentId";
    String ARG_FILE_NAME = "fileName";
    String ARG_STATUS = "status";
    String ARG_STEP = "step";

    ErrorCode ERR_AP_DOC_PIPELINE_DISABLED = ErrorCode.define("erp.err.fin.ap-doc.pipeline-disabled",
            "文档摄取管道未启用（erp-fin.ap-doc-pipeline-enabled=false）",
            ARG_DOCUMENT_ID);

    ErrorCode ERR_AP_DOC_NOT_FOUND = ErrorCode.define("erp.err.fin.ap-doc.not-found",
            "AP 文档不存在：{documentId}",
            ARG_DOCUMENT_ID);

    ErrorCode ERR_AP_DOC_ILLEGAL_STATUS = ErrorCode.define("erp.err.fin.ap-doc.illegal-status",
            "AP 文档 {documentId} 当前状态 {status} 不允许执行该操作",
            ARG_DOCUMENT_ID, ARG_STATUS);

    ErrorCode ERR_AP_DOC_FILE_TOO_LARGE = ErrorCode.define("erp.err.fin.ap-doc.file-too-large",
            "上传文件 {fileName} 超过管道大小上限",
            ARG_FILE_NAME);

    ErrorCode ERR_AP_DOC_PARSE_FAILED = ErrorCode.define("erp.err.fin.ap-doc.parse-failed",
            "AP 文档 {documentId} 解析失败：{step}",
            ARG_DOCUMENT_ID, ARG_STEP);

    ErrorCode ERR_AP_DOC_DRAFT_FAILED = ErrorCode.define("erp.err.fin.ap-doc.draft-failed",
            "AP 文档 {documentId} 草稿发票生成失败：{step}",
            ARG_DOCUMENT_ID, ARG_STEP);

    /** E3.6 护栏：管道上传入口限流（自动化批量面）。 */
    String ARG_RATE_LIMIT_RPS = "rateLimitRps";

    ErrorCode ERR_AP_DOC_RATE_LIMITED = ErrorCode.define("erp.err.fin.ap-doc.rate-limited",
            "AP 文档上传入口限流（{rateLimitRps} rps），请降低批量速率",
            ARG_RATE_LIMIT_RPS);

    /** P2-8 上传入口契约（plan 2026-08-28-0219-1）：扩展名/MIME 白名单外的类型拒绝。 */
    ErrorCode ERR_AP_DOC_FILE_TYPE_NOT_ALLOWED = ErrorCode.define("erp.err.fin.ap-doc.file-type-not-allowed",
            "上传文件 {fileName} 的类型不在管道白名单内（允许扩展名：pdf/txt/csv/json/xml/png/jpg/jpeg）",
            ARG_FILE_NAME);

    /** P2-8：fileName 超过列精度 200 拒绝（与 erp_fin_ap_document.file_name VARCHAR(200) 列语义一致）。 */
    ErrorCode ERR_AP_DOC_FILE_NAME_TOO_LONG = ErrorCode.define("erp.err.fin.ap-doc.file-name-too-long",
            "上传文件名 {fileName} 超过 200 字符上限",
            ARG_FILE_NAME);

    /** P2-8：非法 base64 内容拒绝（NopException 范式，替代裸 IllegalArgumentException）。 */
    ErrorCode ERR_AP_DOC_INVALID_BASE64 = ErrorCode.define("erp.err.fin.ap-doc.invalid-base64",
            "上传文件 {fileName} 的 fileBase64 不是合法 base64 编码",
            ARG_FILE_NAME);

    /** P2-1 重复上传守卫：内容 + 文件名同且非终态的同文件文档已存在，拒绝并指向既有文档（plan 2026-08-28-0219-1 方案 A）。 */
    ErrorCode ERR_AP_DOC_DUPLICATE_UPLOAD = ErrorCode.define("erp.err.fin.ap-doc.duplicate-upload",
            "文件 {fileName} 与未完结文档 {documentId} 内容相同（非终态 {status}），禁止重复上传；完结后重传或走既有文档处理",
            ARG_FILE_NAME, ARG_DOCUMENT_ID, ARG_STATUS);

    /** 期末结账凭证写入器（CloseVoucherWriter）借贷平衡守卫。 */
    String ARG_DEBIT_TOTAL = "td";
    String ARG_CREDIT_TOTAL = "tc";

    ErrorCode ERR_PERIOD_CLOSE_UNBALANCED = ErrorCode.define(
            "erp.err.fin.period-close.unbalanced",
            "期末结账凭证借贷不平衡：借={td}, 贷={tc}",
            ARG_DEBIT_TOTAL, ARG_CREDIT_TOTAL);
}
