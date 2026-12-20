# Bug：nop-ib check 链被 app-erp-common-service 既有测试失败卡红（IContext.setTraceId API 漂移，未修复）

**日期**：2026-12-20
**状态**：✅ 已修复（2026-12-21，双轨）——(a) erp 测试侧：TestMaskAuditRecorder 改用 `TraceFacadeProvider.instance().attachTraceId()` 局部作用域（生产同形：WI3 后 traceId 为门面只读视图），14/14 绿；(b) 上游侧（nop-entropy 保护区域，双独立子 agent 批准，commit 681773a20c）：NopWfDefinition.xbiz 两条 transition 补显式 id（xdef b0e332a278 收紧为必填的漏网模型），nop-wf-service install 后 nop-ib 全链 exit=0（run=360 failed=0 errors=0）。WI-F2 reopening 触发器已闭合。
**发现于**：WI-F2 xbiz 标注的 codegen 无损证明（nop-ib `ib-run check` 委托 surefire）

## 现象

`~/nop-ib/bin/ib-run check --paths <erp 变更文件> --json` 的编译/codegen 委托段绿（delegated exit=0），但 surefire 段被 `module-common-service` `TestMaskAuditRecorder` 5 errors 卡红：

```
NoSuchMethodError: IContext.setTraceId
TestMaskAuditRecorder.java:82  ctx.setTraceId(traceId)
```

`ib-run model refresh`（155 modules）后复跑同因。

## 根因

nop-entropy 上游 API 漂移：`IContext`（nop-core）已无 `setTraceId` 方法；grep nop-entropy 主干零命中。测试代码调用了已移除的 API。与 ERP 交付面无关（该模块零改动）。

## 影响

- nop-ib 全链 check 在该测试修复前无法出 exit=0 → 需要 degraded 口径：`mvnw -pl :app-erp-<domain>-service -am install -DskipTests` + 生成层零漂移证明（git porcelain pre/post 对比 + `_Xxx.xbiz` 逐字节 cmp）。
- WI-F2 计划 verify 键据此裁定 `nop-ib-check` → `codegen-lossless`（reviewer CONCUR 在案），fail 行如实留档。

## 复现

```
curl -s http://127.0.0.1:8188/v1/health
~/nop-ib/bin/ib-run check --paths module-sales/erp-sale-service/src/main/resources/_vfs/erp/sale/model/ErpSalOrder/ErpSalOrder.xbiz --json
# delegated compile green; surefire red on module-common-service TestMaskAuditRecorder
```

## 修复建议（待办）

二选一：删除/改写 TestMaskAuditRecorder 对 `setTraceId` 的调用（对齐现 API，如 trace 上下文新入口）；或若该能力已迁移，更新断言目标。修复后重跑 WI-F2 计划记录的 reopening 触发器（`node tools/check-feat-annotations.mjs` + nop-ib 全链绿）。
