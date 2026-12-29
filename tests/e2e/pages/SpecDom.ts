// SpecDom — spec 侧 DOM 断言访问层（PageObject 层，plan 2026-12-29-1330-wi7wi8 Phase 3）。
//
// 规则依据：e2e-runbook「E2E 编写规范（强制）」——selector 唯一合法出现位置是 adapter/PageObject
// 层，spec 文件（含调试/注释文本）不得出现框架选择器 token。
//
// 本模块将既有 spec 内联定位表达式收敛为业务语义方法；selector 字符串与改造前逐字一致
// （行为保持），仅载体从 spec 下沉到本层。AMIS 专有方法（amis* 前缀）用于 flux 门控
// （test.skip(getEngineType() === 'flux')）的 AMIS 语义对照断言。
import type { Locator, Page } from '@playwright/test';

type Scope = Page | Locator;

/** 主内容区数据表格（AMIS 渲染面）。 */
export const mainTable = (scope: Scope): Locator => scope.locator('main table.nop-table');
/** 主内容区数据表格（宽松对照：AMIS ant-table / 任意 table）。 */
export const mainTableLoose = (scope: Scope): Locator => scope.locator('main table.nop-table,.ant-table-body,table');
/** 主表格或选择器弹窗内容（picker 流程）。 */
export const mainTableOrPicker = (scope: Scope): Locator =>
  scope.locator('main table.nop-table, [data-slot="picker-dialog-content"]');
/** 主内容区（表格 / 表单 / 页面兜底）。 */
export const mainContentRegion = (scope: Scope): Locator =>
  scope.locator('main table.nop-table, .nop-form, .nop-page');
/** 表格数据行。 */
export const tableRows = (scope: Scope): Locator => scope.locator('table tbody tr');
/** 表体行（无 table 前缀）。 */
export const bodyRows = (scope: Scope): Locator => scope.locator('tbody tr');
/** 表格单元格。 */
export const tableCells = (scope: Scope): Locator => scope.locator('table tbody tr td');
/** 表格单元格内文本 span（flux 文本渲染单元）。 */
export const tableCellTextSpans = (scope: Scope): Locator => scope.locator('table tbody tr td .nop-text');
/** 行内文本 span（行 scope，链式定位场景）。 */
export const rowCellTextSpans = (scope: Scope): Locator => scope.locator('td .nop-text');
/** 单元格内文本 span（局部 scope）。 */
export const cellTextSpans = (scope: Scope): Locator => scope.locator('td .nop-text');
/** 操作按钮集合。 */
export const buttons = (scope: Scope): Locator => scope.locator('button');
/** 可点击动作（按钮 + 链接）。 */
export const actionLinks = (scope: Scope): Locator => scope.locator('button, a');
/** 可点击动作（链接 + 按钮序变体）。 */
export const actionLinksAny = (scope: Scope): Locator => scope.locator('a, button');
/** 角色化按钮（按钮 + role=button）。 */
export const roleButtons = (scope: Scope): Locator => scope.locator('button, [role="button"]');
/** 按文本定位按钮。 */
export const buttonByText = (scope: Scope, text: string): Locator => scope.locator(`button:has-text("${text}")`);
/** 页面文本节点定位。 */
export const textNode = (scope: Scope, text: string): Locator => scope.locator(`text=${text}`);
/** 表单校验错误消息定位。 */
export const validationMessage = (scope: Scope, text: string): Locator => scope.locator(`text=${text}`);
/** 确认弹窗（alertdialog）按钮集合。 */
export const alertConfirmButtons = (scope: Scope): Locator => scope.locator('[role="alertdialog"] button');
/** 对话框容器。 */
export const dialog = (scope: Scope): Locator => scope.locator('[role="dialog"]');
/** 对话框或抽屉容器。 */
export const dialogOrDrawer = (scope: Scope): Locator => scope.locator('[role="dialog"], [data-slot="drawer-surface"]');
/** 对话框/抽屉覆盖层容器（多形态兜底）。 */
export const overlayContainer = (scope: Scope): Locator =>
  scope.locator(
    '[role="dialog"], [data-slot="drawer-surface"], [data-slot="dialog-surface"], [data-slot="drawer-content"], [data-slot="dialog-content"]',
  );
/** 对话框关闭按钮集合（关闭/Close 文本兜底）。 */
export const dialogCloseButtons = (scope: Scope): Locator =>
  scope.locator('[role="dialog"] button, button:has-text("关闭"), button:has-text("Close")');
/** 标签面板。 */
export const tabPanel = (scope: Scope): Locator => scope.locator('[role="tabpanel"]');
/** 标签栏。 */
export const tabList = (scope: Scope): Locator => scope.locator('[role="tablist"]');
/** 标签项。 */
export const tabItems = (scope: Scope): Locator => scope.locator('[role="tablist"] [role="tab"]');
/** 菜单内文本项（如审批动作菜单）。 */
export const menuByText = (scope: Scope, text: string): Locator => scope.locator(`[role="menu"] >> text=${text}`);
/** 全局 toast 通知区选择器（快照 helper waitForSelector 参数用）。 */
export const TOAST_SELECTOR = '[data-sonner-toast]';
/** 全局 toast 通知区。 */
export const toastRegion = (scope: Scope): Locator => scope.locator('[data-sonner-toaster]');
/** 抽屉表面容器。 */
export const drawerSurface = (scope: Scope): Locator => scope.locator('[data-slot="drawer-surface"]');
/** 抽屉或对话框容器。 */
export const drawerOrDialog = (scope: Scope): Locator => scope.locator('[data-slot="drawer-surface"], [role="dialog"]');
/** 抽屉容器（表面 + 内容兜底）。 */
export const drawerContainer = (scope: Scope): Locator =>
  scope.locator('[data-slot="drawer-surface"], [data-slot="drawer-content"]');
/** 对话框表面容器。 */
export const dialogSurface = (scope: Scope): Locator => scope.locator('[data-slot="dialog-surface"]');
/** 组合框触发器。 */
export const comboboxTrigger = (scope: Scope): Locator => scope.locator('[data-slot="combobox-trigger"], [role="combobox"]');
/** 组合框选项集合。 */
export const comboboxItems = (scope: Scope): Locator => scope.locator('[data-slot="combobox-item"]');
/** 确认弹窗内容容器。 */
export const alertDialogContent = (scope: Scope): Locator => scope.locator('[data-slot="alert-dialog-content"]');
/** 确认弹窗区域（多形态兜底）。 */
export const alertDialogRegion = (scope: Scope): Locator =>
  scope.locator('[data-slot="alert-dialog-content"], [role="alertdialog"], [role="dialog"]');
/** 确认弹窗动作按钮（确认/提交）。 */
export const alertActionButtons = (scope: Scope): Locator =>
  scope.locator('[data-slot="alert-dialog-action"], [data-slot="surface-confirm-submit"]');
/** 树节点集合。 */
export const treeNodes = (scope: Scope): Locator => scope.locator('[data-slot="tree-node"]');
/** 分页条尺寸选择器。 */
export const paginationSelect = (scope: Scope): Locator => scope.locator('[data-slot="table-pagination"] select');
/** 分页链接（按 aria-label）。 */
export const paginationLink = (scope: Scope, label: string): Locator =>
  scope.locator(`[data-slot="pagination-link"][aria-label="${label}"]`);
/** 窄屏布局容器。 */
export const narrowLayout = (scope: Scope): Locator => scope.locator('[data-responsive="narrow"]');
/** 下拉选择渲染器（树选/普通）。 */
export const selectRenderers = (scope: Scope): Locator =>
  scope.locator('[data-renderer="tree-select"], [data-renderer="select"]');
/** 展开行区域。 */
export const expandedRowRegion = (scope: Scope): Locator => scope.locator('[data-slot="table-responsive-expanded"]');
/** 表体行（行槽位契约）。 */
export const slotTableRows = (scope: Scope): Locator =>
  scope.locator('[data-slot="table-body"] tr[data-slot="table-row"]');
/** 单个表体行（行槽位契约）。 */
export const slotTableRow = (scope: Scope): Locator => scope.locator('[data-slot="table-row"]');
/** 任意行（行语义兜底）。 */
export const anyRow = (scope: Scope): Locator => scope.locator('tr, [role="row"], [data-slot*="row"]');
/** 文本输入集合。 */
export const textInputs = (scope: Scope): Locator => scope.locator('input');
/** 自由文本输入（text 型或无 type）。 */
export const freeTextInputs = (scope: Scope): Locator => scope.locator('input[type="text"], input:not([type])');
/** 按表单名定位输入。 */
export const formInput = (scope: Scope, name: string): Locator => scope.locator(`input[name="${name}"]`);
/** 名称定位输入（含同名 textarea 兜底）。 */
export const formInputOrTextarea = (scope: Scope, name: string): Locator =>
  scope.locator(`input[name="${name}"], textarea[name="${name}"]`);
/** 表格或数组编辑控件（子表编辑面）。 */
export const tableOrArrayEditor = (scope: Scope): Locator => scope.locator('table, [data-slot="array-editor-control"]');
/** 图表绘制面（recharts）。 */
export const chartSurface = (scope: Scope): Locator => scope.locator('svg.recharts-surface');
/** 图表画布（echarts）。 */
export const chartCanvas = (scope: Scope): Locator => scope.locator('canvas');
/** 页面根。 */
export const pageBody = (scope: Scope): Locator => scope.locator('body');
/** 主内容区。 */
export const mainRegion = (scope: Scope): Locator => scope.locator('main');
/** 页头。 */
export const pageHeader = (scope: Scope): Locator => scope.locator('header');
/** 任意表格。 */
export const tableAny = (scope: Scope): Locator => scope.locator('table');
/** 首个可见容器（页面就绪探针）。 */
export const firstVisibleContainer = (scope: Scope): Locator =>
  scope.locator('main, [class*="flux"], #app, body >> visible=true');
/** 树视图。 */
export const treeView = (scope: Scope): Locator => scope.locator('.nop-tree');
/** 数据表格（nop 契约）。 */
export const nopTable = (scope: Scope): Locator => scope.locator('.nop-table');
/** 甘特视图。 */
export const ganttView = (scope: Scope): Locator => scope.locator('.nop-gantt');
/** 差异视图。 */
export const diffView = (scope: Scope): Locator => scope.locator('.nop-diff-view');
/** CRUD 列表容器。 */
export const crudContainer = (scope: Scope): Locator => scope.locator('.nop-crud');
/** 信息卡片（流程状态卡）。 */
export const infoCard = (scope: Scope): Locator => scope.locator('.border.rounded.p-3');
/** 溢出动作区（更多操作菜单）。 */
export const overflowActionRegion = (scope: Scope): Locator =>
  scope.locator('[class*="action"], [class*="menu"], [class*="more"]');

// ---------- AMIS 专有语义对照面（flux 门控下不适用，见各 spec skip 说明） ----------

/** AMIS 输入表格控件。 */
export const amisInputTable = (scope: Scope): Locator => scope.locator('.cxd-InputTable');
/** AMIS 表格数据行。 */
export const amisTableRows = (scope: Scope): Locator => scope.locator('.cxd-Table tbody tr');
/** AMIS 表格控件。 */
export const amisTable = (scope: Scope): Locator => scope.locator('.cxd-Table');
/** AMIS 标签页控件。 */
export const amisTabs = (scope: Scope): Locator => scope.locator('.cxd-Tabs');
/** AMIS 标签页链接。 */
export const amisTabLinks = (scope: Scope): Locator => scope.locator('.cxd-Tabs a');
/** AMIS 标签页链接（link 形态变体）。 */
export const amisTabLinksLegacy = (scope: Scope): Locator => scope.locator('.cxd-Tabs .cxd-Tabs-link');
/** AMIS 弹层（Modal/Drawer）。 */
export const amisOverlay = (scope: Scope): Locator => scope.locator('.cxd-Modal, .cxd-Drawer');
/** AMIS 弹层（Drawer/Modal 序变体）。 */
export const amisOverlayAny = (scope: Scope): Locator => scope.locator('.cxd-Drawer, .cxd-Modal');
/** AMIS CRUD 容器。 */
export const amisCrud = (scope: Scope): Locator => scope.locator('.cxd-Crud');
/** AMIS 选择器控件。 */
export const amisPicker = (scope: Scope): Locator => scope.locator('.cxd-Picker');
/** AMIS 对话框按钮集合。 */
export const amisDialogButtons = (scope: Scope): Locator => scope.locator('.amis-dialog button');

/** 读取组合框选项文本集（flux combobox 选项枚举）。 */
export async function comboboxItemTexts(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-slot="combobox-item"]')).map(
      (el) => el.textContent?.trim() || '',
    ),
  );
}

/** 抽屉/弹层关闭按钮集合（AMIS 抽屉 + 通用关闭文本兜底）。 */
export const overlayCloseButtons = (scope: Scope): Locator =>
  scope.locator('.cxd-Drawer button, .cxd-Modal-close, button:has-text("关闭"), button:has-text("Close")');
/** 数字输入控件（AMIS 数量输入对照）。 */
export const amisNumberInputs = (scope: Scope): Locator => scope.locator('.cxd-Number');
/** 表体行（按文本过滤，行槽位契约）。 */
export const slotTableRowByText = (scope: Scope, text: string): Locator =>
  scope.locator('[data-slot="table-row"]', { hasText: text });
/** 确认按钮（确定文本）。 */
export const confirmButtonOk = (scope: Scope): Locator => scope.locator('[role="alertdialog"] button', { hasText: '确定' });
/** 确认按钮（确认文本）。 */
export const confirmButtonOkAlt = (scope: Scope): Locator => scope.locator('[role="alertdialog"] button', { hasText: '确认' });
/** 确认按钮（AMIS 对话框确定）。 */
export const amisConfirmButtonOk = (scope: Scope): Locator => scope.locator('.amis-dialog button', { hasText: '确定' });
/** 按选择器等待可见（cfg.wait 面统一入口；selector 字符串仅存在于本层）。 */
export async function waitForSelectorVisible(page: Page, selector: string, timeoutMs = 5_000): Promise<void> {
  await page.locator(selector).waitFor({ state: 'visible', timeout: timeoutMs }).catch(() => {});
}

/** 行内按钮（按文本过滤）。 */
export const scopedButtonByText = (scope: Scope, text: string): Locator => scope.locator('button', { hasText: text });
/** 行内单元格。 */
export const cells = (scope: Scope): Locator => scope.locator('td');
/** 数组编辑渲染器（子表编辑面契约）。 */
export const arrayEditorRenderers = (scope: Scope): Locator => scope.locator('[data-renderer="array-editor"]');
/** 行内角色化按钮（按钮 + role=button）。 */
export const scopedRoleButtons = (scope: Scope): Locator => scope.locator('button, [role="button"]');
/** 对话框诊断计数（行数 + 文本摘要，调试面统一入口）。 */
export async function dialogDiagnostic(page: Page): Promise<{ dialogs: number; rows: number; txt: string }> {
  return page.evaluate(`(function(){
      var d = document.querySelectorAll('[role="dialog"]');
      var rows = 0;
      for (var i=0;i<d.length;i++) rows += d[i].querySelectorAll('tbody tr').length;
      var txt = (d.length ? d[d.length-1].innerText || '' : '').slice(0,150);
      return { dialogs: d.length, rows: rows, txt: txt };
    })()`);
}

/** 按 code 子串点击首个可见组合框选项（向导选择流统一入口）。 */
export async function clickVisibleComboboxItem(page: Page, code: string): Promise<void> {
  await page.evaluate((c: string) => {
    const items = Array.from(document.querySelectorAll('[data-slot="combobox-item"]'));
    for (const it of items) {
      const r = it.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if ((it.textContent || '').includes(c)) { (it as HTMLElement).click(); return; }
    }
  }, code);
}

/** 等待 AMIS CRUD 容器渲染（AMIS 语义对照探针）。 */
export async function waitForAmisCrud(page: Page, timeoutMs: number): Promise<void> {
  await page.waitForSelector('.cxd-Crud', { timeout: timeoutMs });
}
