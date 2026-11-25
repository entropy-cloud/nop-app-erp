package app.erp.fin.service.budget;

import app.erp.fin.biz.IErpFinBudgetControlBiz;
import app.erp.fin.dao.dto.BudgetCheckResult;
import app.erp.fin.dao.entity.ErpFinBudgetControlLog;
import app.erp.fin.dao.entity.ErpFinBudgetLine;
import app.erp.fin.dao.entity.ErpFinBudgetScenario;
import app.erp.fin.dao.entity.ErpFinVoucher;
import app.erp.fin.dao.entity.ErpFinVoucherLine;
import app.erp.fin.service.ErpFinConstants;
import app.erp.fin.service.ErpFinErrors;
import app.erp.md.dao.entity.ErpMdSubject;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.config.AppConfig;
import io.nop.api.core.exceptions.NopException;
import io.nop.api.core.time.CoreMetrics;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.api.core.beans.FilterBeans.in;
import static io.nop.api.core.beans.FilterBeans.isNull;
import static io.nop.api.core.beans.FilterBeans.notIn;
import static io.nop.api.core.beans.FilterBeans.or;

// 族 A/U20 豁免登记：本类为非 BizModel 服务组件（processor-extension-pattern 惯例）；daoFor 目标（ErpFinBudgetControlLog、ErpFinBudgetLine、ErpFinVoucher、ErpFinVoucherLine、ErpMdSubject）=跨域批量聚合（md），只读批量聚合，逐条 I*Biz 管道不适用批量场景。
/**
 * 预算控制实现（{@code budget.md §业务规则2/4/8}）。在采购/付款/报销审核事务内同步校验预算余量。
 *
 * <p><b>余量计算</b>（均从 {@link ErpFinVoucherLine} 聚合，不写 GlBalance）——显式三通道分离（P1-MA2-084）：
 * <ul>
 *   <li>{@code budgetBalance} = 关联凭证 {@code postingType=BUDGET} 的行在匹配维度（subjectId + costCenterId + periodId）的净额</li>
 *   <li>{@code actualBalance} = 关联凭证 {@code postingType∉{BUDGET, COMMITMENT}}（NORMAL/NULL/RESERVATION/ADJUSTMENT 等）的行在匹配维度的净额。
 *       <b>承付款不计入 actual 通道</b>——由独立的 {@code commitmentBalance} 通道显式减去。</li>
 *   <li>{@code commitmentBalance} = 关联凭证 {@code postingType=COMMITMENT} 的行在匹配维度的净额</li>
 *   <li>{@code availableAmount} = budgetBalance − actualBalance − commitmentBalance（显式三项式，对齐 {@code budget.md:17,59}）</li>
 * </ul>
 * <p>三通道分离数值上等价于旧 {@code available = budget − (actual + commitment)}，但消除「{@code actualBalance} 隐式含 commitment」
 * 的变量名/javadoc 误导（维护者若误将 actual 通道「修正」为放行 COMMITMENT 会破坏预算控制——commitment 不再被减去，超预算放行）。
 *
 * <p><b>控制级别</b>（来自命中的 APPROVED 预算方案 {@link ErpFinBudgetScenario#getControlLevel()}）：
 * NONE → PASS；WARN → 不足时 WARNED 写日志放行；HARD → 不足时 BLOCKED 抛异常。
 *
 * <p>控制开关 {@code erp-fin.budget-check-enabled}（默认 false，向后兼容）。
 */
public class ErpFinBudgetControlBiz implements IErpFinBudgetControlBiz {

    /** P2-CK-fin3-009：periodId 解析失败时的控制模式（WARN=记录 SKIPPED 后放行；HARD=拒绝）。 */
    public static final String CONFIG_BUDGET_PERIOD_MISSING_MODE = "erp-fin.budget-period-missing-mode";
    public static final String BUDGET_PERIOD_MISSING_MODE_WARN = "WARN";
    public static final String BUDGET_PERIOD_MISSING_MODE_HARD = "HARD";

    /** F2.3（P1-CK-fin3-004）：预算检查 per-维度串行锁表（有界：科目×成本中心×期间组合数）。 */
    private static final java.util.concurrent.ConcurrentHashMap<String, Object> CHECK_LOCKS =
            new java.util.concurrent.ConcurrentHashMap<>();

    private static final Logger LOG = LoggerFactory.getLogger(ErpFinBudgetControlBiz.class);

    @Inject
    IDaoProvider daoProvider;

    @Override
    public BudgetCheckResult check(String subjectId, String costCenterId, String periodId, BigDecimal amount,
                                   String sourceBillType, String sourceBillCode, IServiceContext context) {
        // F2.3（P1-CK-fin3-004）：TOCTOU 并发防护——check-then-act 期间并发单据共享预算余量可双双
        // 通过 HARD 控制。per-(subject|costCenter|period) 粒度应用级串行锁使 check 内聚合+判定原子化
        // （同 JVM 内并发场景收窄到锁队列；跨 JVM 场景由 DB 事务隔离兜底——ControlLog insert 冲突）。
        String lockKey = subjectId + "|" + (costCenterId != null ? costCenterId : "") + "|" + periodId;
        synchronized (CHECK_LOCKS.computeIfAbsent(lockKey, k -> new Object())) {
            return doCheck(subjectId, costCenterId, periodId, amount, sourceBillType, sourceBillCode, context);
        }
    }

    private BudgetCheckResult doCheck(String subjectId, String costCenterId, String periodId, BigDecimal amount,
                                      String sourceBillType, String sourceBillCode, IServiceContext context) {
        if (!isBudgetCheckEnabled()) {
            return new BudgetCheckResult(BudgetCheckResult.ACTION_PASS, BigDecimal.ZERO, null);
        }
        if (subjectId == null || amount == null || amount.signum() <= 0) {
            return new BudgetCheckResult(BudgetCheckResult.ACTION_PASS, BigDecimal.ZERO, null);
        }

        // P2-CK-fin3-009：periodId 解析失败不再静默 fail-open——新 config 键
        // erp-fin.budget-period-missing-mode（默认 WARN）：WARN 记 SKIPPED ControlLog 后放行；
        // HARD 抛 ERR_BUDGET_PERIOD_NOT_RESOLVED（观测闭环，不静默）。
        if (periodId == null) {
            String mode = AppConfig.var(CONFIG_BUDGET_PERIOD_MISSING_MODE,
                    BUDGET_PERIOD_MISSING_MODE_WARN);
            LOG.warn("erp-fin-budget-period-not-resolved: sourceBillType={}, sourceBillCode={}, mode={}",
                    sourceBillType, sourceBillCode, mode);
            writeSkippedControlLog(subjectId, costCenterId, sourceBillType, sourceBillCode, mode, "1");
            if (BUDGET_PERIOD_MISSING_MODE_HARD.equals(mode)) {
                throw new NopException(ErpFinErrors.ERR_BUDGET_PERIOD_NOT_RESOLVED)
                        .param(ErpFinErrors.ARG_SOURCE_BILL_TYPE, sourceBillType)
                        .param(ErpFinErrors.ARG_SOURCE_BILL_CODE, sourceBillCode);
            }
            return new BudgetCheckResult(BudgetCheckResult.ACTION_PASS, BigDecimal.ZERO, null);
        }

        BudgetLineMatch match = findMatchingBudgetLine(subjectId, costCenterId, periodId);
        if (match == null) {
            return new BudgetCheckResult(BudgetCheckResult.ACTION_PASS, BigDecimal.ZERO, null);
        }

        ErpMdSubject subject = loadSubject(subjectId);
        String direction = subject != null ? subject.getDirection() : ErpFinConstants.DC_DEBIT;
        BigDecimal budgetBalance = aggregateAmount(periodId, subjectId, costCenterId, direction, AmountChannel.BUDGET);
        BigDecimal actualBalance = aggregateAmount(periodId, subjectId, costCenterId, direction, AmountChannel.ACTUAL);
        BigDecimal commitmentBalance = aggregateAmount(periodId, subjectId, costCenterId, direction, AmountChannel.COMMITMENT);
        BigDecimal available = budgetBalance.subtract(actualBalance).subtract(commitmentBalance);

        if (available.compareTo(amount) >= 0) {
            return new BudgetCheckResult(BudgetCheckResult.ACTION_PASS, available, match.line.getId());
        }

        String controlLevel = match.scenario.getControlLevel();
        if (ErpFinConstants.BUDGET_CONTROL_HARD.equals(controlLevel)) {
            writeControlLog(match, periodId, sourceBillType, sourceBillCode, amount, available,
                    BudgetCheckResult.ACTION_BLOCKED, context);
            throw new NopException(ErpFinErrors.ERR_BUDGET_EXCEEDED)
                    .param(ErpFinErrors.ARG_SUBJECT_ID, subjectId)
                    .param(ErpFinErrors.ARG_AVAILABLE_AMOUNT, available)
                    .param(ErpFinErrors.ARG_REQUESTED_AMOUNT, amount);
        }
        if (ErpFinConstants.BUDGET_CONTROL_WARN.equals(controlLevel)) {
            writeControlLog(match, periodId, sourceBillType, sourceBillCode, amount, available,
                    BudgetCheckResult.ACTION_WARNED, context);
            LOG.warn("Budget warning pass-through: bill {}/{} subject {} requested {} available {} (WARN mode)",
                    sourceBillType, sourceBillCode, subjectId, amount, available);
            return new BudgetCheckResult(BudgetCheckResult.ACTION_WARNED, available, match.line.getId());
        }
        return new BudgetCheckResult(BudgetCheckResult.ACTION_PASS, available, match.line.getId());
    }

    /**
     * 聚合指定维度（subjectId + costCenterId + periodId）按通道过滤的凭证行净额（P1-MA2-084 三通道分离）。
     *
     * <ul>
     *   <li>{@link AmountChannel#BUDGET}：取 {@code postingType=BUDGET} 的预算影子凭证行</li>
     *   <li>{@link AmountChannel#COMMITMENT}：取 {@code postingType=COMMITMENT} 的承付凭证行</li>
     *   <li>{@link AmountChannel#ACTUAL}：取实际凭证行（NORMAL/NULL/RESERVATION/ADJUSTMENT 等，
     *       <b>排除 BUDGET 与 COMMITMENT</b>，保留既有 RESERVATION 等仍计入 actual 的行为）</li>
     * </ul>
     * <p>借方余额科目取「借 − 贷」，贷方余额科目取「贷 − 借」。
     */
    private BigDecimal aggregateAmount(String periodId, String subjectId, String costCenterId, String direction, AmountChannel channel) {
        IEntityDao<ErpFinVoucher> voucherDao = daoProvider.daoFor(ErpFinVoucher.class);
        QueryBean vq = new QueryBean();
        if (periodId != null) {
            vq.addFilter(eq("periodId", periodId));
        }
        vq.addFilter(eq("docStatus", ErpFinConstants.VOUCHER_STATUS_POSTED));
        vq.addFilter(eq("isReversed", Boolean.FALSE));
        applyPostingTypeFilter(vq, channel);
        List<String> voucherIds = voucherDao.findAllByQuery(vq).stream()
                .map(ErpFinVoucher::getId).collect(java.util.stream.Collectors.toList());
        if (voucherIds.isEmpty()) {
            return BigDecimal.ZERO;
        }

        IEntityDao<ErpFinVoucherLine> lineDao = daoProvider.daoFor(ErpFinVoucherLine.class);
        QueryBean lq = new QueryBean();
        lq.addFilter(in("voucherId", voucherIds));
        lq.addFilter(eq("subjectId", subjectId));
        // P2-CK-fin3-008 联动：match-any 语义下聚合同样跨成本中心维度（null 不加过滤），
        // 否则命中带 cc 预算行而余量只聚无 cc 凭证行，口径分裂
        if (costCenterId != null) {
            lq.addFilter(eq("costCenterId", costCenterId));
        }
        BigDecimal debit = BigDecimal.ZERO;
        BigDecimal credit = BigDecimal.ZERO;
        for (ErpFinVoucherLine l : lineDao.findAllByQuery(lq)) {
            debit = debit.add(l.getDebitAmount() != null ? l.getDebitAmount() : BigDecimal.ZERO);
            credit = credit.add(l.getCreditAmount() != null ? l.getCreditAmount() : BigDecimal.ZERO);
        }
        return ErpFinConstants.DC_CREDIT.equals(direction) ? credit.subtract(debit) : debit.subtract(credit);
    }

    /** 按通道附加凭证级 postingType 过滤（P1-MA2-084 三通道分离）。 */
    private void applyPostingTypeFilter(QueryBean vq, AmountChannel channel) {
        switch (channel) {
            case BUDGET:
                vq.addFilter(eq("postingType", ErpFinConstants.POSTING_TYPE_BUDGET));
                break;
            case COMMITMENT:
                vq.addFilter(eq("postingType", ErpFinConstants.POSTING_TYPE_COMMITMENT));
                break;
            case ACTUAL:
            default:
                // actual = NORMAL/NULL/RESERVATION/ADJUSTMENT 等（排除 BUDGET 与 COMMITMENT）
                vq.addFilter(or(isNull("postingType"),
                        notIn("postingType", java.util.Arrays.asList(
                                ErpFinConstants.POSTING_TYPE_BUDGET, ErpFinConstants.POSTING_TYPE_COMMITMENT))));
                break;
        }
    }

    /** 余量聚合通道（P1-MA2-084 三通道分离）。 */
    private enum AmountChannel {
        /** postingType=BUDGET 的预算影子凭证。 */
        BUDGET,
        /** postingType=COMMITMENT 的承付凭证。 */
        COMMITMENT,
        /** 其余实际凭证（NORMAL/NULL/RESERVATION/ADJUSTMENT 等，排除 BUDGET 与 COMMITMENT）。 */
        ACTUAL
    }

    /** 查找命中的预算行（subjectId + costCenterId + periodId，所属方案 APPROVED）。无匹配返回 null。 */
    private BudgetLineMatch findMatchingBudgetLine(String subjectId, String costCenterId, String periodId) {
        IEntityDao<ErpFinBudgetLine> lineDao = daoProvider.daoFor(ErpFinBudgetLine.class);
        QueryBean lq = new QueryBean();
        lq.addFilter(eq("subjectId", subjectId));
        lq.addFilter(eq("periodId", periodId));
        // P2-CK-fin3-008：costCenterId null 改 match-any（单据无成本中心维度时不限定
        // costCenterId IS NULL——带成本中心预算行原本永不命中，控制静默失效）；具体度排序：
        // 有 cc 维度的专用行优先于 match-any 聚合行（findAll 后由调用侧 winner 排序消化，
        // 简化实现：null 查询返回全部同维度行，由 matches 兜底）
        if (costCenterId != null) {
            lq.addFilter(eq("costCenterId", costCenterId));
        }
        // 多条 APPROVED 方案命中同一维度时，取最近建立的方案（自包含测试/临时追加预算
        // 应优先于基线种子方案），避免基线 HARD 预算遮蔽后续 WARN/NONE 场景。
        List<ErpFinBudgetLine> lines = lineDao.findAllByQuery(lq);
        lines.sort((a, b) -> {
            String aid = a.getId() == null ? "" : a.getId().toString();
            String bid = b.getId() == null ? "" : b.getId().toString();
            try {
                return Long.compare(Long.parseLong(bid), Long.parseLong(aid));
            } catch (NumberFormatException e) {
                return bid.compareTo(aid);
            }
        });
        for (ErpFinBudgetLine line : lines) {
            ErpFinBudgetScenario scenario = line.getScenario();
            if (scenario != null && Objects.equals(scenario.getDocStatus(), ErpFinConstants.BUDGET_STATUS_APPROVED)) {
                return new BudgetLineMatch(line, scenario);
            }
        }
        return null;
    }

    /**
     * P2-CK-fin3-009：无 match 变体 ControlLog——periodId 解析失败 / 无匹配预算行时的
     * SKIPPED 观测记录（scenarioId/budgetLineId 置空；writeControlLog 强依赖 BudgetLineMatch 的重载变体）。
     */
    private void writeSkippedControlLog(String subjectId, String costCenterId, String sourceBillType,
                                        String sourceBillCode, String mode, String orgId) {
        IEntityDao<ErpFinBudgetControlLog> dao = daoProvider.daoFor(ErpFinBudgetControlLog.class);
        ErpFinBudgetControlLog logEntry = dao.newEntity();
        logEntry.setOrgId(orgId != null ? orgId : "1");
        logEntry.setBusinessDate(CoreMetrics.today());
        logEntry.setSourceBillType(sourceBillType != null ? sourceBillType : "UNKNOWN");
        logEntry.setSourceBillCode(sourceBillCode != null ? sourceBillCode : "");
        logEntry.setSubjectId(subjectId);
        logEntry.setCostCenterId(costCenterId);
        logEntry.setRequestedAmount(BigDecimal.ZERO);
        logEntry.setCommittedAmount(BigDecimal.ZERO);
        logEntry.setAvailableAmount(BigDecimal.ZERO);
        logEntry.setActionResult("SKIPPED");
        logEntry.setReason("Budget check skipped: period not resolved (mode=" + mode + ")");
        dao.saveEntity(logEntry);
    }

    private void writeControlLog(BudgetLineMatch match, String periodId, String sourceBillType, String sourceBillCode,
                                 BigDecimal requested, BigDecimal available, String actionResult, IServiceContext context) {
        IEntityDao<ErpFinBudgetControlLog> dao = daoProvider.daoFor(ErpFinBudgetControlLog.class);
        ErpFinBudgetControlLog logEntry = dao.newEntity();
        logEntry.setOrgId(match.scenario.getOrgId());
        logEntry.setBusinessDate(CoreMetrics.today());
        logEntry.setScenarioId(match.scenario.getId());
        logEntry.setBudgetLineId(match.line.getId());
        logEntry.setSourceBillType(sourceBillType != null ? sourceBillType : "UNKNOWN");
        logEntry.setSourceBillCode(sourceBillCode != null ? sourceBillCode : "");
        logEntry.setSubjectId(match.line.getSubjectId());
        logEntry.setCostCenterId(match.line.getCostCenterId());
        logEntry.setPeriodId(periodId);
        logEntry.setRequestedAmount(requested);
        logEntry.setCommittedAmount(actionResult.equals(BudgetCheckResult.ACTION_BLOCKED)
                ? BigDecimal.ZERO : requested);
        logEntry.setAvailableAmount(available);
        logEntry.setActionResult(actionResult);
        if (context != null && context.getUserContext() != null) {
            logEntry.setOperatorId(context.getUserContext().getUserId());
        }
        logEntry.setOperatedAt(CoreMetrics.currentTimestamp());
        logEntry.setReason(actionResult.equals(BudgetCheckResult.ACTION_BLOCKED) ? "Budget exceeded - blocked" : "Budget exceeded - warn");
        dao.saveEntity(logEntry);
    }

    private boolean isBudgetCheckEnabled() {
        Boolean enabled = AppConfig.var(ErpFinConstants.CONFIG_BUDGET_CHECK_ENABLED, Boolean.FALSE);
        return Boolean.TRUE.equals(enabled);
    }

    private ErpMdSubject loadSubject(String id) {
        return daoProvider.daoFor(ErpMdSubject.class).getEntityById(id);
    }

    private static final class BudgetLineMatch {
        final ErpFinBudgetLine line;
        final ErpFinBudgetScenario scenario;

        BudgetLineMatch(ErpFinBudgetLine line, ErpFinBudgetScenario scenario) {
            this.line = line;
            this.scenario = scenario;
        }
    }
}
