import { test, expect, loginAndNavigate } from '../../flux/runtime';
import type { Page } from '../pw-page';
import { GraphQLClient } from '../../flux/pages';

/**
 * 业务动作浏览器层 E2E helper（plan 2026-07-09-0814-2）。
 *
 * 三个原语覆盖自定义 @BizMutation 经 GraphQL /graphql 的全栈可达性：
 *   - createViaSave：经标准 CrudBizModel __save 建前置实体（同 write.spec.ts 范式）
 *   - callMutation：经 GraphQL mutation 调自定义 @BizMutation 动作（状态机/过账型）
 *   - verifyState：经 GraphQL query __get 断言状态字段翻转
 *
 * 范式与 dashboards/_helper.ts（getDashboardKpi 经 GraphQL）、crud/_helper.ts（__save/__get）
 * 一致：loginAndNavigate 建立 nop-token 会话后 GraphQLClient 直调（plan 2246-1 Phase 2
 * 将裸 page.request.post('/graphql') 全部中心化到 GraphQLClient）。
 */

export { test, expect, loginAndNavigate };
export { GraphQLClient };

/**
 * 标记一个 GraphQL input 对象参数（自定义动作的复杂入参，如 generateMove 的 StockMoveRequest）。
 * 标量参数（Long/String/Boolean）直接以 JS 原值传入，由 callMutation 内联为 GraphQL 字面量。
 */
export interface InputArg {
  __input: true;
  type: string;
  value: Record<string, unknown>;
}

export function input(type: string, value: Record<string, unknown>): InputArg {
  return { __input: true, type, value };
}

function gqlFor(page: Page): GraphQLClient {
  return new GraphQLClient(page);
}

/**
 * 原语 1：经标准 __save 建前置实体。返回 selection 指定的字段（至少含 id）。
 */
export async function createViaSave(
  page: Page,
  entityName: string,
  data: Record<string, unknown>,
  selection = 'id',
): Promise<any> {
  const gql = gqlFor(page);
  const json: any = await gql.raw(
    `mutation($d:${entityName}__save_input){ ${entityName}__save(data:$d){ ${selection} } }`,
    { d: data },
  );
  const errors = json?.errors ?? null;
  const saved = json?.data?.[`${entityName}__save`] ?? null;
  expect(errors, `${entityName}__save should not return GraphQL errors`).toBeNull();
  expect(saved, `${entityName}__save should return saved entity`).toBeTruthy();
  return saved;
}

/**
 * 原语 2：经 GraphQL mutation 调自定义 @BizMutation 动作。
 *
 * args 中：标量值（number/string/boolean）内联为 GraphQL 字面量；input() 包装的值为 input 对象参数（经 variable + 显式类型）。
 * 返回动作结果实体的 selection 字段。失败（业务异常）时 data 为 null 且 errors 含 ErrorCode——调用方可据 errors 断言非法迁移。
 */
export async function callMutation(
  page: Page,
  entityName: string,
  action: string,
  args: Record<string, unknown>,
  selection = 'id',
): Promise<{ data: any | null; errors: any[] | null; json: any }> {
  const gql = gqlFor(page);
  const { data, errors, json } = await gql.callMutation(entityName, action, args, selection);
  return { data, errors, json };
}

/**
 * 断言 mutation 成功（data 非空、无 errors）并返回结果实体。
 */
export async function callMutationOk(
  page: Page,
  entityName: string,
  action: string,
  args: Record<string, unknown>,
  selection = 'id',
): Promise<any> {
  const { data, errors } = await callMutation(page, entityName, action, args, selection);
  expect(
    errors,
    `${entityName}__${action} should not return GraphQL errors: ${JSON.stringify(errors)}`,
  ).toBeNull();
  expect(data, `${entityName}__${action} should succeed`).toBeTruthy();
  return data;
}

/**
 * 原语 2b：以指定账号身份执行一次 mutation（业务审批人守卫类动作专用）。
 *
 * 背景（plan 2026-08-23-0434-2）：`loginAsRole` 的 UI 登录表单存在 08-11 白名单 test-infra race
 * （切换身份时 login form 20s 未渲染），而部分 @BizMutation 有审批人身份硬守卫（如
 * `ErpCtContract__approveTermination` 的 ERR_CT_APPROVAL_APPROVER_MISMATCH 校验
 * `context.userId == record.approverId`），admin skip-check 不能代审。
 *
 * 机制：经 `/r/LoginApi__login` REST 登录取 accessToken（纯 HTTP，无 UI 表单依赖），单次调用
 * 显式注入 `Authorization: Bearer` header（与 GraphQLClient P2.4 修正同机制——server 对 header
 * 与 cookie 双接受）。POST 后还原__Host-nop-token cookie（server 响应会覆写为 as-user token），
 * 使 page 后续 GraphQLClient 调用仍为原身份。
 */
export async function callMutationOkAsUser(
  page: Page,
  username: string,
  entityName: string,
  action: string,
  args: Record<string, unknown>,
  _selection = 'id',
  password = '123',
): Promise<any> {
  const login = (principalId: string, principalSecret: string) =>
    page.request.post('/r/LoginApi__login', {
      data: { loginType: 1, principalId, principalSecret },
    });

  const loginResp = await login(username, password);
  const loginJson: any = await loginResp.json();
  const token = loginJson?.data?.accessToken ?? null;
  expect(token, `/r/LoginApi__login(${username}) should return accessToken`).toBeTruthy();

  // Run the mutation with credentials:'omit' so the admin session cookie does
  // not outrank the as-user Bearer token (server prefers the cookie).
  const json: any = await page.evaluate(
    async ({ url, token, args }: { url: string; token: string; args: Record<string, unknown> }) => {
      const resp = await fetch(url, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(args),
      });
      return resp.json();
    },
    { url: `/r/${entityName}__${action}`, token, args },
  );

  // Restore the admin identity for cookie-based helpers/cleanup.
  await login('nop', '123');

  const errors = json?.status === 0 ? null : [{ message: json?.msg, code: json?.code }];
  const data = json?.status === 0 ? (json?.data ?? null) : null;
  expect(
    errors,
    `${entityName}__${action} (as ${username}) should not return GraphQL errors: ${JSON.stringify(errors)}`,
  ).toBeNull();
  expect(data, `${entityName}__${action} (as ${username}) should succeed`).toBeTruthy();
  return data;
}

/**
 * 原语 3：经 __get 断言状态字段。返回 selection 指定的字段。
 */
export async function verifyState(
  page: Page,
  entityName: string,
  id: string | number,
  selection: string,
): Promise<any> {
  const gql = gqlFor(page);
  const json: any = await gql.raw(`{ ${entityName}__get(id:${JSON.stringify(String(id))}){ ${selection} } }`);
  const errors = json?.errors ?? null;
  const data = json?.data?.[`${entityName}__get`] ?? null;
  expect(errors, `${entityName}__get should not return GraphQL errors`).toBeNull();
  return data;
}

/**
 * 原语 4：经 GraphQL query 调自定义 @BizQuery 动作（非实体 CRUD，如 suggestForTicket/renderTemplate）。
 *
 * args 中：标量值内联为 GraphQL 字面量；input() 包装的值为 input 对象参数（经 variable + 显式类型）。
 * 返回 query 结果（可能是标量/列表/对象）。失败时 data 为 null 且 errors 含 ErrorCode。
 */
export async function callQuery(
  page: Page,
  entityName: string,
  action: string,
  args: Record<string, unknown>,
): Promise<{ data: any | null; errors: any[] | null; json: any }> {
  const gql = gqlFor(page);
  return gql.callQuery(entityName, action, args);
}

/**
 * 构建 Nop FieldTreeBean 等值过滤（TreeBean Map 格式：`$type`=op, `name`/`value`=属性）。
 * Nop filter 不接受 plain-map 字段相等（报 op-is-null）；必须用 `$type:'eq'` 显式声明算子。
 */
export function eqFilter(field: string, value: unknown): Record<string, unknown> {
  return { $type: 'eq', name: field, value };
}

/**
 * 构建 Nop FieldTreeBean AND 组过滤（多条件与）。
 */
export function andFilter(...leaves: Record<string, unknown>[]): Record<string, unknown> {
  return { $type: 'and', $body: leaves };
}

/**
 * 经 __findPage 断言下游产物（过账流水/余额等）存在性：total > 0 即存在。
 * filter 经 GraphQL variable（Map 类型）传入——GraphQL 不支持带引号 key 的内联对象字面量，
 * 故 filter 必须走 variable（与 dashboards value helper 的变量范式一致）。
 */
export async function findPageTotal(
  page: Page,
  entityName: string,
  filter: Record<string, unknown>,
): Promise<number> {
  return gqlFor(page).findPageTotal(entityName, filter);
}

/**
 * 经 __findPage 返回首条匹配实体（带 selection），无匹配返回 null。
 * 用于副作用编排断言（如 Request accept 生成的响应式 Visit 字段核实）。filter 走 GraphQL variable。
 */
export async function findFirst<T = any>(
  page: Page,
  entityName: string,
  filter: Record<string, unknown>,
  selection: string,
): Promise<T | null> {
  return gqlFor(page).findFirst<T>(entityName, filter, selection);
}

/**
 * 经 __findPage 返回所有匹配实体（最多 `limit` 条，默认 500）。
 * 用于副作用多行产物断言（如行级回填 ReceiveLine 多行的字段精确数值断言）。filter 走 GraphQL variable。
 */
export async function findItems<T = any>(
  page: Page,
  entityName: string,
  filter: Record<string, unknown>,
  selection: string,
  limit = 500,
): Promise<T[]> {
  return gqlFor(page).findItems<T>(entityName, filter, selection, limit);
}

/**
 * 清理（逻辑删除）匹配过滤的所有实体：findPage 全量后逐条 __delete。
 *
 * 业务动作 E2E 会创建不可逆下游产物（库存流水/余额、工单审计/调查、线索转化日志），
 * 全栈共享同一 Quarkus+H2 实例（reuseExistingServer），不清理会污染下游数值断言测试
 * （dashboard KPI / report render 假设种子基线）。每个 spec 在断言完成后必须清理自身产物。
 */
export async function deleteByFilter(
  page: Page,
  entityName: string,
  filter: Record<string, unknown>,
): Promise<number> {
  return gqlFor(page).deleteByFilter(entityName, filter);
}

/**
 * 删除单个实体（经 __delete）。用于清理测试创建的主实体。
 */
export async function deleteById(page: Page, entityName: string, id: string | number): Promise<void> {
  await gqlFor(page).deleteById(entityName, id);
}

// ---------- 公司间配对 + 合并抵消反查原语（plan 2026-07-26-1407-1） ----------

/**
 * 按 (pairKey + periodId) 反查首条 `ErpFinIntercompanyMatch` 记录（带 selection）。
 *
 * `runMatching(periodId)` 按 billCode 作 pairKey 写入配对记录；spec 经唯一 pairKey 隔离反查
 * 断言 status(MATCHED/DIFF) + matchedAmount/diffAmount 精确数值。
 */
export async function findIntercompanyMatchByPairKey<T = any>(
  page: Page,
  pairKey: string,
  periodId: string | number,
  selection: string,
): Promise<T | null> {
  return gqlFor(page).findFirst<T>(
    'ErpFinIntercompanyMatch',
    andFilter(eqFilter('pairKey', pairKey), eqFilter('periodId', String(periodId))),
    selection,
  );
}

/**
 * 按 (periodId) 反查全部 `ErpFinConsolidationElimination` 候选（带 selection）。
 *
 * `generateEliminationCandidates(periodId)` 为每条 MATCHED 记录生成 AR_AP + REVENUE_COST 两类
 * CANDIDATE（INVENTORY_PROFIT config-gated off）；spec 断言两类候选均存在。
 */
export async function findEliminationCandidates<T = any>(
  page: Page,
  periodId: string | number,
  selection: string,
): Promise<T[]> {
  return gqlFor(page).findItems<T>(
    'ErpFinConsolidationElimination',
    eqFilter('periodId', String(periodId)),
    selection,
  );
}

/**
 * 按 candidateId 反查 `ErpFinConsolidationElimination.draftVoucherId`（经 __get 权威查库）。
 *
 * `postElimination(candidateId)` 生成 DRAFT 抵消凭证并回写 draftVoucherId + 翻转 status=DRAFT_VOUCHER；
 * spec 据此反查凭证断言 docStatus=DRAFT。
 */
export async function findEliminationVoucherId(
  page: Page,
  candidateId: string | number,
): Promise<string | null> {
  const cand = await verifyState(page, 'ErpFinConsolidationElimination', candidateId, 'draftVoucherId');
  return cand?.draftVoucherId != null ? cand.draftVoucherId : null;
}

// ---------- 预算滚动复制 + 结转反查原语（plan 2026-07-26-1407-2） ----------

/**
 * 按 code 反查首条 `ErpFinBudgetScenario`（带 selection）。
 *
 * `rollForward` 返回的目标方案 code=`source.code+"-"+newFiscalYear`，spec 据此反查目标方案 id
 * 供 `verifyState(__get)` 独立断言字段翻转（fiscalYear/parentScenarioId/docStatus）。
 */
export async function findBudgetScenarioByCode<T = any>(
  page: Page,
  code: string,
  selection: string,
): Promise<T | null> {
  return gqlFor(page).findFirst<T>('ErpFinBudgetScenario', eqFilter('code', code), selection);
}

/**
 * 按 (scenarioId + subjectCode) 聚合 `ErpFinBudgetLine.budgetAmountFunctional` 之和。
 *
 * rollForward 复制行保留源 `subjectCode`；carryForward 增补行 `subjectCode="CARRY-FORWARD-"+source.code`。
 * spec 据此断言新方案行金额确定性派生（FIXED_PERCENTAGE/ZERO_BASED/INCREMENTAL + 4 结转规则）。
 * 金额经 Number() 归一（BigDecimal 确定性派生，无浮点误差）。
 */
export async function findBudgetLineAmount(
  page: Page,
  scenarioId: string | number,
  subjectCode: string,
): Promise<number> {
  const lines = await gqlFor(page).findItems<{ budgetAmountFunctional: string | number }>(
    'ErpFinBudgetLine',
    andFilter(eqFilter('scenarioId', String(scenarioId)), eqFilter('subjectCode', subjectCode)),
    'budgetAmountFunctional',
  );
  return lines.reduce((sum, l) => sum + Number(l.budgetAmountFunctional ?? 0), 0);
}

/**
 * 按 sourceScenarioId 反查 `ErpFinBudgetRollforwardLog` 计数。
 *
 * `rollForward` 写 RollforwardLog（sourceScenarioId + targetScenarioId + strategy + amounts）；
 * spec 据此断言审计写入（count >= 1）。
 */
export async function countBudgetRollforwardLogs(
  page: Page,
  sourceScenarioId: string | number,
): Promise<number> {
  return gqlFor(page).findPageTotal(
    'ErpFinBudgetRollforwardLog',
    eqFilter('sourceScenarioId', String(sourceScenarioId)),
  );
}

/**
 * 按 sourceScenarioId 反查 `ErpFinBudgetCarryForwardLog` 计数。
 *
 * `carryForward` 写 CarryForwardLog（sourceScenarioId + targetScenarioId + rule + amounts）；
 * spec 据此断言审计写入（count >= 1）。
 */
export async function countBudgetCarryForwardLogs(
  page: Page,
  sourceScenarioId: string | number,
): Promise<number> {
  return gqlFor(page).findPageTotal(
    'ErpFinBudgetCarryForwardLog',
    eqFilter('sourceScenarioId', String(sourceScenarioId)),
  );
}

// ---------- 汇率 API 客户端反查原语（plan 2026-07-26-1407-3） ----------

/**
 * 按 fromCurrencyId 反查 `ErpMdExchangeRate` 全部行（带 selection，关联 ErpMdCurrency code 字段断言）。
 *
 * `refreshRatesFromApi(baseCurrency)` 按 base 写入多条汇率行（USD→CNY / USD→EUR 等）；
 * selection 须含 fromCurrency/toCurrency 关联字段（如 `fromCurrency{code} toCurrency{code} rate rateType validFrom`）
 * 以独立反查持久化字段，对齐既有 value-spec 反查范式。
 */
export async function findExchangeRatesByBase<T = any>(
  page: Page,
  baseCurrencyId: string | number,
  selection: string,
): Promise<T[]> {
  return gqlFor(page).findItems<T>(
    'ErpMdExchangeRate',
    eqFilter('fromCurrencyId', String(baseCurrencyId)),
    selection,
  );
}
