package app.erp.ct.service.processor;

import app.erp.contract.dao.entity.ErpCtContract;
import app.erp.contract.dao.entity.ErpCtContractLine;
import app.erp.contract.dao.entity.ErpCtInvoicePlan;
import app.erp.ct.biz.IErpCtContractLineBiz;
import app.erp.ct.biz.IErpCtInvoicePlanBiz;
import app.erp.ct.service.ErpCtConfigs;
import app.erp.ct.service.ErpCtConstants;
import app.erp.ct.service.statemachine.ErpCtContractStateMachine;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.api.core.config.AppConfig;
import io.nop.api.core.exceptions.NopException;
import io.nop.api.core.time.CoreMetrics;
import io.nop.biz.BizErrors;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.LocalDate;
import java.util.List;

import static io.nop.api.core.beans.FilterBeans.dateBetween;
import static io.nop.api.core.beans.FilterBeans.eq;

// 族 A/U20 豁免登记：本类为非 BizModel 服务组件（processor-extension-pattern 惯例）；daoFor 目标（ErpCtContract）=同域实体批量聚合，只读批量聚合 + 批量续期草稿写入，逐条 I*Biz 管道不适用批量场景。
/**
 * ErpCtContract expireOverdueContracts per-mutation Processor（R6.7，
 * {@code processor-extension-pattern.md} 每 mutation 一 Processor）。自包含批量到期推进编排
 * （UC-CT-05，RC-R1.35：D3 未完成开票先完成 → D4 config-gated 续期草稿 → stateMachine 守卫置
 * EXPIRED；逐条失败隔离）。D3/D4 随编排 helper（triggerDueInvoicesBeforeExpire /
 * createRenewalDraftIfEnabled / renewalDraftCode）自 BizModel 随迁。
 * 下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpCtContractExpireOverdueContractsProcessor {

    static final Logger LOG = LoggerFactory.getLogger(ErpCtContractExpireOverdueContractsProcessor.class);

    @Inject
    IDaoProvider daoProvider;

    @Inject
    IErpCtContractLineBiz contractLineBiz;

    @Inject
    IErpCtInvoicePlanBiz contractInvoicePlanBiz;

    @Inject
    ErpCtContractStateMachine stateMachine;

    public List<ErpCtContract> expireOverdueContracts(IServiceContext context) {
        LocalDate now = CoreMetrics.today();
        QueryBean q = new QueryBean();
        q.addFilter(eq("status", ErpCtConstants.CONTRACT_STATUS_ACTIVE));
        // endDate < now 语义：XMeta 过滤操作集不支持 lt/le（ObjMetaBasedFilterValidator 白名单
        // 仅 eq/in/dateBetween/dateTimeBetween——对齐 TriggerDuePlansProcessor:39-44 注记），
        // 以 dateBetween(epoch, today-1) 表达"早于 today"（无业务上早于 1970 的 endDate）。
        q.addFilter(dateBetween("endDate", LocalDate.of(1970, 1, 1), now.minusDays(1)));
        List<ErpCtContract> overdue = dao().findAllByQuery(q);
        if (overdue == null || overdue.isEmpty()) {
            return java.util.Collections.emptyList();
        }
        List<ErpCtContract> expired = new java.util.ArrayList<>();
        for (ErpCtContract contract : overdue) {
            try {
                triggerDueInvoicesBeforeExpire(contract, context);
                createRenewalDraftIfEnabled(contract, context);
                // 复用既有状态机守卫语义（job 批量路径与手工 expire() 同一守卫）
                stateMachine.assertCanExpire(contract.getStatus());
                contract.setStatus(stateMachine.expireTargetStatus());
                dao().updateEntity(contract);
                expired.add(contract);
            } catch (Exception ex) {
                LOG.warn("erp-ct-contract-expiry: single-contract expiry failed (isolated, continuing): contractId={}, reason={}",
                        contract.getId(), ex.getMessage());
            }
        }
        return expired;
    }

    // ---------- helpers ----------

    /**
     * D3 异常路径（L1「endDate 到达仍有未完成的开票计划 → 先完成开票再 EXPIRED」）：
     * expire 前对 isInvoiced=false 且 planDate ≤ today 的 InvoicePlan 逐条 triggerInvoice
     * （复用既有 Processor 生成 AP/AR 发票草稿）；触发失败逐条 try/catch 隔离，
     * 不影响 expire 主路径（D3 选项 A 裁决）。
     */
    protected void triggerDueInvoicesBeforeExpire(ErpCtContract contract, IServiceContext context) {
        List<ErpCtContractLine> lines = findLines(contract.getId(), context);
        if (lines.isEmpty()) {
            return;
        }
        List<String> lineIds = new java.util.ArrayList<>();
        for (ErpCtContractLine line : lines) {
            lineIds.add(line.getId());
        }
        QueryBean query = new QueryBean();
        query.addFilter(io.nop.api.core.beans.FilterBeans.in("contractLineId", lineIds));
        query.addFilter(eq("isInvoiced", false));
        // planDate ≤ today 语义：dateBetween(epoch, today) 表达（同上白名单约束）
        query.addFilter(dateBetween("planDate", LocalDate.of(1970, 1, 1), CoreMetrics.today()));
        List<ErpCtInvoicePlan> plans = contractInvoicePlanBiz.findList(query, null, context);
        if (plans == null) {
            return;
        }
        for (ErpCtInvoicePlan plan : plans) {
            try {
                contractInvoicePlanBiz.triggerInvoice(plan.getId(), context);
            } catch (Exception ex) {
                LOG.warn("erp-ct-contract-expiry: pre-expiry invoice trigger failed (isolated, continuing): contractId={}, planId={}, reason={}",
                        contract.getId(), plan.getId(), ex.getMessage());
            }
        }
    }

    /**
     * D4 续期草稿（config-gated {@code erp-ct.auto-create-renewal-draft} 默认 false；D4 选项 A 到期时创建）：
     * 为到期合同创建 DRAFT 续期草稿——合同头复制（code=原code+"-RN" 防 UK_CT_CONTRACT_CODE_ORG 冲突，
     * contractName/contractType/contractDirection/partnerId/currencyId/orgId/totalAmount 复制 +
     * startDate=原endDate+1 + endDate=原endDate+原时长）+ parentContractId 关联原合同。
     * 幂等守卫：已存在 parentContractId=原合同 且 status=DRAFT 的草稿时跳过（防重复运行重复建）。
     */
    protected void createRenewalDraftIfEnabled(ErpCtContract contract, IServiceContext context) {
        if (!AppConfig.var(ErpCtConfigs.CFG_AUTO_CREATE_RENEWAL_DRAFT,
                ErpCtConfigs.DEFAULT_AUTO_CREATE_RENEWAL_DRAFT)) {
            return;
        }
        QueryBean q = new QueryBean();
        q.addFilter(eq("parentContractId", contract.getId()));
        q.addFilter(eq("status", ErpCtConstants.CONTRACT_STATUS_DRAFT));
        List<ErpCtContract> existing = dao().findAllByQuery(q);
        if (existing != null && !existing.isEmpty()) {
            return;
        }
        ErpCtContract draft = dao().newEntity();
        draft.setCode(renewalDraftCode(contract.getCode()));
        draft.setOrgId(contract.getOrgId());
        draft.setContractName(contract.getContractName());
        draft.setContractType(contract.getContractType());
        draft.setContractDirection(contract.getContractDirection());
        draft.setPartnerId(contract.getPartnerId());
        draft.setCurrencyId(contract.getCurrencyId());
        draft.setTotalAmount(contract.getTotalAmount());
        if (contract.getStartDate() != null && contract.getEndDate() != null) {
            long durationDays = java.time.temporal.ChronoUnit.DAYS.between(contract.getStartDate(), contract.getEndDate());
            draft.setStartDate(contract.getEndDate().plusDays(1));
            draft.setEndDate(contract.getEndDate().plusDays(durationDays));
        }
        draft.setParentContractId(contract.getId());
        draft.setStatus(ErpCtConstants.CONTRACT_STATUS_DRAFT);
        draft.setBusinessDate(CoreMetrics.today());
        checkRenewalDraftUniqueKey(draft);
        dao().saveEntity(draft);
        LOG.info("erp-ct-contract-expiry: auto-created renewal draft: parentContractId={}, draftCode={}",
                contract.getId(), draft.getCode());
    }

    /**
     * 复刻 {@code CrudBizModel#checkUniqueForSaveEntity} 的唯一键前置校验（UK_CT_CONTRACT_CODE_ORG
     * = code,orgId）：Processor 经 DAO 直存绕过 BizModel 保存管道，不预检则 UK 冲突延迟到事务
     * flush，破坏逐条失败隔离语义（草稿冲突合同须 WARN 跳过而非 EXPIRED）。
     */
    private void checkRenewalDraftUniqueKey(ErpCtContract draft) {
        if (draft.getCode() == null || draft.getOrgId() == null) {
            return;
        }
        ErpCtContract example = dao().newEntity();
        example.orm_propValueByName("code", draft.getCode());
        example.orm_propValueByName("orgId", draft.getOrgId());
        if (dao().findFirstByExample(example) != null) {
            throw new NopException(BizErrors.ERR_BIZ_ENTITY_WITH_SAME_KEY_ALREADY_EXISTS)
                    .param(BizErrors.ARG_KEY, draft.getCode() + "," + draft.getOrgId())
                    .param(BizErrors.ARG_BIZ_OBJ_NAME, "ErpCtContract");
        }
    }

    /** 续期草稿 code：原 code + "-RN"（orderCode 精度 50，超长截断保后缀）。 */
    protected String renewalDraftCode(String originalCode) {
        String base = originalCode == null ? "" : originalCode;
        String suffix = "-RN";
        if (base.length() + suffix.length() <= 50) {
            return base + suffix;
        }
        return base.substring(0, 50 - suffix.length()) + suffix;
    }

    protected List<ErpCtContractLine> findLines(String contractId, IServiceContext context) {
        QueryBean query = new QueryBean();
        query.addFilter(eq("contractId", contractId));
        List<ErpCtContractLine> list = contractLineBiz.findList(query, null, context);
        return list == null ? java.util.Collections.emptyList() : list;
    }

    protected IEntityDao<ErpCtContract> dao() {
        return daoProvider.daoFor(ErpCtContract.class);
    }
}
