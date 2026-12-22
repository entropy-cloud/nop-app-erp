# 手段 F：EAV 扩展字段 / nop-dyn 动态实体（dynamic-models）

> 归属：[[erp-dev-guide/README.md](README.md)](README.md)。能力权威：`customization-capabilities.md` §能力二/§能力三；平台说明：`../nop-entropy/docs-for-ai/03-modules/nop-sys.md`（NopSysExtField）、`../nop-entropy/docs-for-ai/03-modules/nop-dyn.md`。

## EAV 扩展字段（NopSysExtField）

**机制**：基于 nop-sys 的 `nop_sys_ext_field` 表，实体-属性-值存储；实体声明后在 ORM/页面上经 `extFields.fldX.string` 属性路径访问。运行时加字段，不改表、不重新生成。

**适用**：**个别客户、字段不固定**的场景——服装的颜色/尺码、食品的保质期配料、凭证分录的行业辅助核算维度。

**与 Delta ORM 加列的取舍**：

| | Delta 加列 | EAV |
|---|---|---|
| 存储 | 物理列 | 独立表 |
| 查询性能 | 好 | 略低 |
| 字段 | 固定（需 codegen/迁移） | 运行时增减 |
| 类型安全 | 强 | 弱 |

**实证状态**：⚠️ 平台能力未启用（本项目客户化字段经 codegen ORM 物理加列承载；19 个 ORM 零 `extField` 声明）。首客户启用时按 successor 约定补 ORM/xmeta/view 集成与持久化实证。

## nop-dyn 动态实体

**机制**：`NopDynEntityMeta/PropMeta/Page/Sql` 运行时定义实体、页面、SQL，无需 codegen、无需重启；存储分 `VIRTUAL`（不建表）/`REAL`（建表）；页面支持 AMIS/OpenTiny/Formily schema；支持模块组装（`NopDynApp/Module`）。

**适用**：需求频繁变化、字段不固定、需低代码建表且不愿 codegen 的领域独有业务表（零售促销、临时采集表、自定义审批单）。

**与 Delta/EAV 的分工**：Delta 覆盖已有基线实体；EAV 给已有实体加字段；nop-dyn 新建完整动态实体（最灵活，类型安全与性能最弱）。

**实证状态**：⚠️ 未启用（本项目领域独有表全部 codegen ORM 新建，类型安全/性能优先）。首客户启用时按 successor 约定补动态实体建模与页面生成实证。

## 升级影响

两者都独立于基线表结构与代码升级（EAV 数据在独立表；nop-dyn 配置在数据库）——这正是"基线升级不触碰客户化"的机制保证。
