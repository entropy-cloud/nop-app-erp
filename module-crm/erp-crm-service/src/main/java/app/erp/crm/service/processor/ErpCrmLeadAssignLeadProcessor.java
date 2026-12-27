package app.erp.crm.service.processor;

import app.erp.crm.biz.IErpCrmLeadBiz;
import app.erp.crm.dao.entity.ErpCrmLead;
import app.erp.crm.dao.entity.ErpCrmTeamMember;
import app.erp.crm.dao.entity.ErpCrmTerritoryAssignmentRule;
import app.erp.crm.service.ErpCrmConfigs;
import app.erp.crm.service.ErpCrmConstants;
import app.erp.crm.service.support.TerritoryAssignmentEngine;
import io.nop.api.core.beans.FilterBeans;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.core.context.IServiceContext;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import jakarta.inject.Inject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static io.nop.api.core.beans.FilterBeans.eq;
import static io.nop.api.core.beans.FilterBeans.in;
import static io.nop.api.core.beans.FilterBeans.notIn;

// 族 A/U20 豁免登记：本类为非 BizModel 服务组件（processor-extension-pattern 惯例）；daoFor 目标（ErpCrmTerritoryAssignmentRule、ErpCrmTeamMember、ErpCrmLead）=同域实体批量聚合，只读批量聚合，逐条 I*Biz 管道不适用批量场景。
/**
 * ErpCrmLead assignLead per-mutation Processor（PROC-01，plan 2026-12-28-1 批次 B）。
 * 自包含区域分配编排：加载 active/default 规则 → 构建 TeamMemberResolver → 引擎分配 → 结果回写。
 * 规则加载与 resolver 构建从 BizModel 逐字搬移（BizModel 中同名 helper 因 auto-assign-on-create
 * 路径共用而保留）。下游可经 Delta beans.xml 同名 bean id 覆盖本类。
 */
public class ErpCrmLeadAssignLeadProcessor {

    @Inject
    IDaoProvider daoProvider;

    @Inject
    TerritoryAssignmentEngine assignmentEngine;

    @Inject
    IErpCrmLeadBiz leadBiz;

    public ErpCrmLead assignLead(String leadId, IServiceContext context) {
        ErpCrmLead lead = leadBiz.requireEntity(leadId, null, context);
        List<ErpCrmTerritoryAssignmentRule> rules = loadActiveRules(lead.getOrgId());
        ErpCrmTerritoryAssignmentRule defaultRule = loadDefaultRule(lead.getOrgId());
        TerritoryAssignmentEngine.AssignmentResult result = assignmentEngine.assign(
                lead, rules, defaultRule, buildTeamMemberResolver(), context);
        if (result == null) {
            return lead;
        }
        if (result.getTerritoryId() != null) {
            lead.setTerritoryId(result.getTerritoryId());
        }
        if (result.getTeamId() != null) {
            lead.setTeamId(result.getTeamId());
        }
        // ownerId 按分配方法（plan 2026-08-16-1634-1 RC-R1.57）：ROUND_ROBIN/LOAD_BALANCED 挑人回写；
        // MANUAL 降级（无成员/resolver 关闭/查询失败）→ ownerId 留空标记"待分配"。
        if (result.getOwnerId() != null) {
            lead.setOwnerId(result.getOwnerId());
        }
        leadBiz.updateEntity(lead, null, context);
        return lead;
    }

    // ---------- 区域分配规则加载（BizModel 同名 helper 的私有副本，逐字搬移）----------

    private List<ErpCrmTerritoryAssignmentRule> loadActiveRules(String orgId) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("isActive", Boolean.TRUE));
        if (orgId != null) {
            q.addFilter(eq("orgId", orgId));
        }
        return assignmentRuleDao().findAllByQuery(q);
    }

    private ErpCrmTerritoryAssignmentRule loadDefaultRule(String orgId) {
        QueryBean q = new QueryBean();
        q.addFilter(eq("isActive", Boolean.TRUE));
        q.addFilter(eq("isDefault", Boolean.TRUE));
        if (orgId != null) {
            q.addFilter(eq("orgId", orgId));
        }
        q.setLimit(1);
        return assignmentRuleDao().findAllByQuery(q).stream().findFirst().orElse(null);
    }

    // ---------- 团队成员解析（plan 2026-08-16-1634-1 RC-R1.57，D4 选项 A；BizModel 同名 helper 的私有副本）----------

    /**
     * 构建 {@link TerritoryAssignmentEngine.TeamMemberResolver}；config 门控
     * {@code erp-crm.territory.assignment-method-enabled} 关闭时返回 null（引擎按 MANUAL 降级零回归）。
     * daoFor 说明（E3 自检）：TerritoryAssignmentEngine 为纯函数式 bean 无 dao 依赖，成员/计数解析
     * 由本 Processor 经 daoProvider 提供（同域 ErpCrmTeamMember/ErpCrmLead 子实体访问，架构约束）。
     */
    private TerritoryAssignmentEngine.TeamMemberResolver buildTeamMemberResolver() {
        if (!ErpCrmConfigs.isAssignmentMethodEnabled()) {
            return null;
        }
        return new TerritoryAssignmentEngine.TeamMemberResolver() {
            @Override
            public List<String> resolveTeamMemberUserIds(String teamId, IServiceContext context) {
                if (teamId == null) {
                    return Collections.emptyList();
                }
                QueryBean q = new QueryBean();
                q.addFilter(eq("teamId", teamId));
                q.addOrderField("id", false);
                List<ErpCrmTeamMember> members = teamMemberDao().findAllByQuery(q);
                List<String> userIds = new ArrayList<>();
                for (ErpCrmTeamMember m : members) {
                    if (m.getUserId() != null) {
                        userIds.add(m.getUserId());
                    }
                }
                return userIds;
            }

            @Override
            public String resolveLastAssignedOwner(String teamId, IServiceContext context) {
                if (teamId == null) {
                    return null;
                }
                QueryBean q = new QueryBean();
                q.addFilter(eq("teamId", teamId));
                q.addFilter(FilterBeans.notNull("ownerId"));
                q.addOrderField("createTime", true);
                q.setLimit(1);
                List<ErpCrmLead> last = leadDao().findAllByQuery(q);
                return last.isEmpty() ? null : last.get(0).getOwnerId();
            }

            @Override
            public Map<String, Integer> countActiveLeadsByOwner(String teamId, IServiceContext context) {
                if (teamId == null) {
                    return Collections.emptyMap();
                }
                List<String> members = resolveTeamMemberUserIds(teamId, context);
                if (members.isEmpty()) {
                    return Collections.emptyMap();
                }
                QueryBean q = new QueryBean();
                q.addFilter(eq("teamId", teamId));
                q.addFilter(in("ownerId", members));
                q.addFilter(notIn("docStatus", List.of(
                        ErpCrmConstants.DOC_STATUS_CONVERTED,
                        ErpCrmConstants.DOC_STATUS_LOST,
                        ErpCrmConstants.DOC_STATUS_CANCELLED)));
                List<ErpCrmLead> active = leadDao().findAllByQuery(q);
                Map<String, Integer> counts = new HashMap<>();
                for (ErpCrmLead l : active) {
                    if (l.getOwnerId() != null) {
                        counts.merge(l.getOwnerId(), 1, Integer::sum);
                    }
                }
                return counts;
            }
        };
    }

    private IEntityDao<ErpCrmTeamMember> teamMemberDao() {
        return daoProvider.daoFor(ErpCrmTeamMember.class);
    }

    private IEntityDao<ErpCrmLead> leadDao() {
        return daoProvider.daoFor(ErpCrmLead.class);
    }

    private IEntityDao<ErpCrmTerritoryAssignmentRule> assignmentRuleDao() {
        return daoProvider.daoFor(ErpCrmTerritoryAssignmentRule.class);
    }
}
