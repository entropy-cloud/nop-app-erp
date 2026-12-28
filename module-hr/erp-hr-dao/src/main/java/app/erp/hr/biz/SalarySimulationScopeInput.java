package app.erp.hr.biz;

import io.nop.api.core.annotations.data.DataBean;

import java.util.List;

/**
 * 薪酬模拟员工范围入参（{@code IErpHrSalarySimulationBiz.createSimulation} 的 {@code employeeScope}
 * 与 {@code applyBatchAdjustment} 的 {@code scope} 共用）。
 *
 * <p>字段名 = 原 raw Map 键名（行为等价重构，plan 2026-12-28-2230-biz-param-contract-refactor-plan）。
 * 优先级：employeeIds 非空时按 id 直筛；否则按 departmentId/positionId 展开匹配员工。
 * 全空 = 不筛（模拟内全部员工）。
 */
@DataBean
public class SalarySimulationScopeInput {

    private String departmentId;
    private String positionId;
    private List<String> employeeIds;

    public String getDepartmentId() {
        return departmentId;
    }

    public void setDepartmentId(String departmentId) {
        this.departmentId = departmentId;
    }

    public String getPositionId() {
        return positionId;
    }

    public void setPositionId(String positionId) {
        this.positionId = positionId;
    }

    public List<String> getEmployeeIds() {
        return employeeIds;
    }

    public void setEmployeeIds(List<String> employeeIds) {
        this.employeeIds = employeeIds;
    }
}
