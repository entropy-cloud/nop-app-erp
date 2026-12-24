# 实施需求 → 配置映射速查（recipes）

> 归属：[erp-impl-guide/README.md](README.md)。逐面细节见各配置面文件；"配置做不到"的判定与转移见文末。

## 速查表

| 客户需求 | 配置做法 | 详情 |
|---|---|---|
| 允许/禁止负库存、收紧效期管控 | `erp-inv.*` 开关 | `feature-flags.md` |
| 信用超额只提醒不拦截（或反向收紧） | `erp-sal.credit-check-level` + 挂接点开关 | `feature-flags.md` |
| 换成本核算方法 | `erp-inv.default-cost-method` + 物料/账套级覆盖（三级解析：物料→账套→全局） | `feature-flags.md` + `master-data-config.md` |
| 行业科目表 / 凭证口径调整 | 凭证模板数据（借贷必须配平；按账套差异化用模板头 `acctSchemaId`，空=全部账套） | `voucher-templates.md`（acctSchemaId 同源：`module-finance/model/app-erp-finance.orm.xml:594`） |
| 给单据状态加一个自定义选项 | 字典加选项值 | `dictionaries.md` |
| 单据编号规则调整 | 编码规则配置 | `master-data-config.md` |
| 按岗位收窄审批/过账/查询权限 | 角色与授权数据 | `permissions-config.md` |
| VMI / 代管业务启用 | `erp-inv.ownership-tracking-enabled` + `vmi-auto-generate-ap` | `feature-flags.md` |
| 账龄/核销口径按客户制度 | `erp-fin.*` 开关 | `feature-flags.md` |
| 裁剪/引入业务域（贸易版不要制造） | 模块化组装——**超出配置范围** | 转 `../erp-dev-guide/module-assembly.md` |

## 通用验证口径

1. 每类配置改动后用一条真实业务单据端到端走查。
2. 优先复用现成集成测试的场景做手工复现（信用拦截、负库存、过账守卫均有测试参照，见 `feature-flags.md` 各表"验证"列）。
3. 配置记录进客户交付档案（参数名、设值、决策理由、验证证据）。

## 边界：配置做不到时

出现以下任一情况，转 `../erp-dev-guide/README.md`，不要用配置硬凑：

- 新增/修改**字段或实体**（持久化结构）；
- 改**页面布局、按钮、列**；
- 改**业务逻辑、审批流结构、状态迁移矩阵**；
- 新**业务表或跨域行为**；
- **模块裁剪/组装**。
