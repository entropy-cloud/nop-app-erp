<!-- timeliness: allow reason="规范性机制文档内嵌 gotcha/演进时间线，与机制正文强耦合；历史条目经 WI17 盘点豁免，时间线正文不可迁移（迁移会断开机制上下文）" -->
# 汇率管理

## 目的

定义 nop-app-erp 的汇率主数据管理机制，支持日表、FALLBACK 兜底、预警和已引用锁定。

## 汇率表结构

> **实现现状（P3-CK-md-017-r3 重写）**：本节按实仓 ORM（`app-erp-master-data.orm.xml` `ErpMdExchangeRate`）与实现重写——C3 日期区间改造后，日表已从单点 `rateDate` 演进为 `validFrom/validTo` 区间模型；原设计的 `FIXED/MIDDLE/SELLING` 三值枚举未落 dict（rateType 为自由 VARCHAR，现用值 = `SPOT`（默认/手工+种子）/ `MIDDLE`（API 刷新写入）），`FIXED/SELLING` 收窄登记归需求通道（补实现或收紧校验）。

```
ErpMdExchangeRate（汇率区间表）
    ├─ rateId
    ├─ fromCurrencyId（源币种）
    ├─ toCurrencyId（目标币种）
    ├─ rateType（VARCHAR，默认 SPOT；API 刷新 Processor 写 MIDDLE）
    ├─ rate（汇率值，DECIMAL(20,8)，必填）
    ├─ validFrom（生效日期，必填）
    ├─ validTo（失效日期，可空=开放区间）
    └─ isActive（是否启用，默认 true）
```

## FALLBACK 兜底

> **实现现状（P3-CK-md-017-r3 重写）**：原设计的五级兜底查找链（当天→最近 7 天→月初→上月末→报错）未实现为独立解析器；现行取数模式 = 消费方按币种对 + 业务日期落在 `validFrom ≤ date ≤ validTo`（validTo 空视为开放区间）+ `isActive=true` 直接查询区间表，无多级回退。五级兜底链如需恢复，归需求通道（独立解析器 + 明确优先级语义）。

当指定日期的汇率不存在时，按以下优先级查找（**设计愿景，未实现**——现行模式见上注记）：

| 优先级 | 查找规则 |
|--------|----------|
| 1 | 当天汇率 |
| 2 | 最近一天汇率（向前 7 天内） |
| 3 | 月初汇率 |
| 4 | 上月末汇率 |
| 5 | 报错（缺失汇率） |

## 汇率预警

- 汇率波动超过阈值（如 5%）时自动告警
- 配置项：`erp-md.exchange-rate-alert-threshold`（默认 0.05）
- 告警渠道：站内消息

## 已引用锁定

> **实现现状（P3-CK-md-017-r3 重写）**：原设计的显式锁定机制（`isLocked` 列 + 引用校验）未实现——ORM 无 `isLocked` 列，全模块零锁定解析器/校验点。现行防篡改语义由平台通用机制承接（生成层实体级 mutation 权限 + 审批流面），「历史汇率行不可变」为流程约定而非代码强制。显式锁定落地归需求通道（涉及 ORM 变更）。

已用于业务单据的汇率不允许修改（**设计愿景，未实现**——现行语义见上注记）：

- 校验逻辑：查询是否有业务单据引用该汇率
- 锁定后只能新增新汇率，不能修改旧汇率
- 锁定状态：`isLocked = true`

## 汇率来源

| 来源 | 说明 | 更新频率 |
|------|------|----------|
| 手工录入 | 财务员手动维护 | 随时 |
| 央行数据 | 自动采集中国外汇交易中心数据 | 每日 |
| 第三方 API | 接入汇率数据服务商 | 实时/每日 |

## 自动汇率刷新（API 客户端，D1，plan `2026-07-21-1206-3`）

> 本节落地 D1 外部 API 集成参考模式 §7.3 案例 C 的实际接入：master-data 域汇率查询 API 客户端。
> 完整参考架构（auth + rate limiting + client lifecycle + 3 案例对比）见
> [`docs/architecture/external-api-integration-pattern.md`](../../architecture/external-api-integration-pattern.md)。

### 接入入口

- **BizModel**：`ErpMdCurrencyBizModel.refreshRatesFromApi(baseCurrency, context)` —— `@BizMutation` 入口。
- **SPI**：`IErpMdExchangeRateApiClient.fetchRates(baseCurrency, targetCurrencies, asOfDate)`（dao 模块，跨工程消费者经 `erp-md-dao` 依赖）。
- **Factory**：`ErpMdExchangeRateApiClientFactory`（service 模块）—— 单 provider per 配置切换 + 内置 `IRateLimiter`（令牌桶，platform-first）+ TTL 缓存。
- **Mock 实现**：`MockExchangeRateApiClient`（默认 provider，无外部 HTTP，固定汇率表）。

### 配置项（5 项，全部 config-gated 默认关）

| 配置键 | 默认值 | 说明 |
|--------|--------|------|
| `erp-md.exchange-rate-api-enabled` | `false` | 启用开关（config-gated 默认关） |
| `erp-md.exchange-rate-api-provider` | `mock` | provider 切换（mock/exchangerate-host/...） |
| `erp-md.exchange-rate-api-key` | 空 | API Key（OAuth2 场景为 client_id） |
| `erp-md.exchange-rate-api-rate-limit-rps` | `10` | 每秒请求数限制（Nop `IRateLimiter`） |
| `erp-md.exchange-rate-api-cache-ttl-secs` | `300` | 响应缓存 TTL（秒） |

### 行为约定

- **config-gated 默认关**：未启用时调 `refreshRatesFromApi` 抛 `ERR_EXCHANGE_RATE_API_UNAVAILABLE`。
- **rate limiting**：超过 `erp-md.exchange-rate-api-rate-limit-rps` 抛 `ERR_EXCHANGE_RATE_API_RATE_LIMITED`。
- **缓存**：同 cacheKey（`baseCurrency|sorted(targetCurrencies)|asOfDate`）在 TTL 内走缓存（隐式幂等）。
- **幂等性**：写入 `ErpMdExchangeRate` 时按 `(fromCurrencyId, toCurrencyId, validFrom)` upsert（已存在则更新 rate 字段，对齐 `idempotency-pattern.md §规则 1`）。
- **区间互斥（C3）**：`ErpMdExchangeRateBizModel.defaultPrepareSave/Update` 钩子接入 `ErpDateRangeOverlapValidator`，同 `fromCurrencyId + toCurrencyId + rateType` 维度区间互斥（MUTEX 策略），重叠抛 `ERR_MD_DATE_RANGE_OVERLAP`。详见 `../date-ranged-validity-pattern.md §6`。
- **部分成功**：API 返回的 targetCurrency 不在主数据币种表中 → 跳过（不抛异常，部分成功语义）。

### 与 logistics/b2b 范式异构

本接入是 Client/Factory **两层**（单 provider per 配置切换，非并存）；logistics Carrier Gateway 是 Client/Factory/Registry **三层**（多 provider 并存 + 凭证管理）；b2b EDI Format 是 Provider/Registry **两层**（多 format 并存 + 按类型派发）。三案例范式选择矩阵见 `external-api-integration-pattern.md §7.4`。

### Deferred successor

- 真实 provider 接入（exchangerate.host 公开 API / 銀企直连）：触发条件 — 业务客户接入需求。
- OAuth2 流程实施：触发条件 — 接入 OAuth2 provider API（如銀企直连 OAuth2）。
- 完整熔断状态机：触发条件 — 生产高可用需求 + 平台熔断能力评估。

### 浏览器层验证（plan `2026-07-26-1407-3`）

`refreshRatesFromApi` `@BizMutation` 经 GraphQL `/graphql` 全栈可达性由 `tests/e2e/business-actions/md-exchange-rate-api.action.spec.ts` 覆盖（收口「JUnit 单层验证但零浏览器层 E2E」缺口）：

- **config-gate 启用**：webServer JVM args 全局启用 5 项 exchange-rate-api config（`enabled=true` + `provider=mock` + `key=test-key` + `rate-limit-rps=100` + `cache-ttl-secs=60`）；config 关闭路径守卫 `ERR_EXCHANGE_RATE_API_UNAVAILABLE` 经 JUnit `testConfigGatedDefaultDisabled` 已覆盖，浏览器层不重复（webServer 全局启用无法 per-spec toggle，对齐 simulation/intercompany config-gate 范式）。
- **双层断言**：(1) `refreshRatesFromApi(baseCurrency:"USD")` 返回 List 选择集断言 Mock 确定性 rate 值（USD→CNY 7.20 / USD→EUR 0.92，rateType=MIDDLE）；(2) `ErpMdExchangeRate__findPage` 按 fromCurrencyId 反查持久化行，关联 `ErpMdCurrency.code` 断言 fromCurrency/toCurrency code + rate 字段。
- **自包含 EUR setup**：种子 `erp_md_currency.csv` 仅含 CNY+USD，EUR 不在种子 → spec 经 `ErpMdCurrency__save` 自包含建 code="EUR" 币种（mock 按目标币种 code 匹配），使 refresh 写入 2 条汇率（USD→CNY + USD→EUR）；JPY 不在主数据 → 跳过（部分成功语义）。
- **幂等重写覆盖**：第二次 `refreshRatesFromApi` 按 `(fromCurrencyId, toCurrencyId, validFrom)` upsert 重写同区间汇率行不累积（count 稳定 2→2，对齐 JUnit cache 复用语义）。
- **MIDDLE/SPOT 隔离**：BizModel 写 `rateType="MIDDLE"`，种子 `erp_md_exchange_rate.csv` 用 `SPOT`（validFrom=2026-01-01）→ cleanup 按 `fromCurrencyId=USD AND rateType=MIDDLE` 过滤仅删本 spec 产物，不触碰种子 SPOT 行。
- **已知限制（watch-only residual）**：rate limiting `RATE_LIMITED` 错误浏览器层不复现（webServer JVM 全局单实例 + 令牌桶限流为并发场景，浏览器层单 spec 串行难以稳定复现；JUnit `testRateLimitingTriggersError` 已覆盖）。
