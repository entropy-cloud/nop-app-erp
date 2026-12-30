package app.erp.all.replay;

import io.nop.api.core.annotations.biz.BizModel;
import io.nop.api.core.annotations.biz.BizQuery;
import io.nop.api.core.annotations.core.Name;
import io.nop.api.core.context.ContextProvider;
import io.nop.dao.seq.ISequenceGenerator;
import io.nop.devtools.recorder.lineage.OrmLineageEntityMetaProvider;
import io.nop.devtools.recorder.replay.H2ReplaySequenceManager;
import io.nop.devtools.recorder.replay.PreservePkFixtureLoader;
import io.nop.devtools.recorder.replay.RecordingBundlePlayer;
import io.nop.devtools.recorder.replay.ReplayEngineAdapter;
import io.nop.devtools.recorder.replay.ReplayResult;
import io.nop.graphql.core.engine.IGraphQLEngine;
import io.nop.http.api.server.IHttpServerContext;
import io.nop.orm.IOrmSessionFactory;
import io.nop.orm.model.IColumnModel;
import io.nop.orm.model.IEntityModel;
import jakarta.inject.Inject;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * R2.3（plan 2717）宿主侧回放 driver：把 recorder 导出的 Bundle 用
 * {@link RecordingBundlePlayer} 在真实 ERP 运行时内回放（ORM 元数据 / JDBC /
 * GraphQL 引擎 / 序列生成器均取自本进程 BeanContainer）。
 *
 * <p>查询示例（GraphQL，Bearer token 经 /r/LoginApi__login 获取）：
 * <pre>
 *   query { ReplayDriver__replay(bundleDir: "/abs/path/to/bundle") { allMatched stepCount captureGaps } }
 * </pre>
 *
 * <p>仅供 devtools 诊断使用（bundleDir 必须是绝对路径；回放会写业务表）。
 */
@BizModel("ReplayDriver")
public class ReplayDriverBizModel {

    @Inject
    IOrmSessionFactory ormSessionFactory;

    @Inject
    @jakarta.inject.Named("nopDataSource")
    DataSource dataSource;

    @Inject
    IGraphQLEngine graphQLEngine;

    @Inject
    ISequenceGenerator sequenceGenerator;

    public void setOrmSessionFactory(IOrmSessionFactory ormSessionFactory) {
        this.ormSessionFactory = ormSessionFactory;
    }

    public void setDataSource(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    public void setGraphQLEngine(IGraphQLEngine graphQLEngine) {
        this.graphQLEngine = graphQLEngine;
    }

    public void setSequenceGenerator(ISequenceGenerator sequenceGenerator) {
        this.sequenceGenerator = sequenceGenerator;
    }

    @Inject
    io.nop.orm.IOrmTemplate ormTemplate;

    public void setOrmTemplate(io.nop.orm.IOrmTemplate ormTemplate) {
        this.ormTemplate = ormTemplate;
    }

    @BizQuery
    public String replay(@Name("bundleDir") String bundleDir) {
        // 捕获调用方用户态（auth filter 已在本线程解析 Bearer token）——
        // 回放引擎执行 biz 操作需要已认证用户（否则 data=null + 权限 errors）
        final io.nop.api.core.auth.IUserContext caller = ContextProvider.currentContext() instanceof io.nop.core.context.IServiceContext sc
                ? sc.getUserContext() : null;
        RecordingBundlePlayer player = new RecordingBundlePlayer(
                new PreservePkFixtureLoader(new OrmLineageEntityMetaProvider(ormSessionFactory)),
                this::jdbcInsertRow,
                new H2ReplaySequenceManager(dataSource, this::clearSequenceCache),
                this::readEntityRows,
                new ReplayEngineAdapter(graphQLEngine, null)
                        .withContextCustomizer(ctx -> {
                            if (caller != null)
                                ctx.getServiceContext().setUserContext(caller);
                        }))
                .sequenceNameResolver((entity, pkColumn) -> null);
        ReplayResult result = player.replay(new java.io.File(bundleDir));

        boolean allMatched = true;
        for (Map<String, Object> stepResult : result.stepResults())
            if (!Boolean.TRUE.equals(stepResult.get("matched")))
                allMatched = false;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("allMatched", allMatched);
        out.put("stepCount", result.stepResults().size());
        out.put("stepResults", result.stepResults());
        out.put("captureGaps", result.captureGaps());
        out.put("extractedVars", result.extractedVars());
        return io.nop.core.lang.json.JsonTool.serialize(out, true);
    }

    /**
     * R2.3（plan 2717）：fresh-but-seeded 清空——业务表行清空 + 序列游标回拨到 1
     * （仅匹配该表名的 nop_sys_sequence 行；种子行本身保留），并清序列缓存。
     */
    @BizQuery
    public String resetEntitySequence(@Name("entity") String entity, @Name("nextId") long nextId) {
        String table = ormSessionFactory.getOrmModel().getEntityModel(entity)
                .getTableName();
        StringBuilder note = new StringBuilder();
        try (Connection conn = dataSource.getConnection(); Statement st = conn.createStatement()) {
            st.execute("ALTER TABLE " + table + " ALTER COLUMN id RESTART WITH " + nextId);
            note.append("identity ").append(table).append(" -> ").append(nextId).append("; ");
            // 平台 id 走 nop_sys_sequence 号段发生器（内存号段），必须回拨游标并清缓存
            try (ResultSet rs = st.executeQuery("SELECT SEQ_NAME, NEXT_VALUE FROM nop_sys_sequence")) {
                while (rs.next()) {
                    note.append(rs.getString(1)).append('=').append(rs.getLong(2)).append(' ');
                }
            }
            // 实体 id 走实体命名序列（<entityClass>@id）与 default 号段；回拨两者并清缓存
            String seqName = "app.erp.ast.dao.entity." + entity + "@id";
            try (PreparedStatement ps = conn.prepareStatement(
                    "UPDATE nop_sys_sequence SET NEXT_VALUE = ? WHERE SEQ_NAME IN (?, 'default')")) {
                ps.setLong(1, nextId);
                ps.setString(2, seqName);
                int n = ps.executeUpdate();
                note.append("seqUpdated=").append(n).append(';');
            }
            clearSequenceCache();
            return "reset " + table + " id -> " + nextId + " [" + note + "]";
        } catch (Exception e) {
            throw new IllegalStateException("resetEntitySequence failed: " + entity, e);
        }
    }

    @BizQuery
    public String clearEntity(@Name("entity") String entity) {
        IEntityModel model = ormSessionFactory.getOrmModel().getEntityModel(entity);
        if (model == null)
            throw new IllegalStateException("unknown entity: " + entity);
        try (Connection conn = dataSource.getConnection(); Statement st = conn.createStatement()) {
            int deleted = st.executeUpdate("DELETE FROM " + model.getTableName());
            String table = model.getTableName().toLowerCase();
            int reset = st.executeUpdate("UPDATE nop_sys_sequence SET NEXT_VALUE=1 WHERE LOWER(SEQ_NAME) LIKE '%" + table + "%'");
            clearSequenceCache();
            return "deleted=" + deleted + ",seqReset=" + reset;
        } catch (SQLException e) {
            throw new IllegalStateException("clearEntity failed: " + entity, e);
        }
    }

    private void clearSequenceCache() {
        if (sequenceGenerator instanceof io.nop.sys.dao.seq.SysSequenceGenerator gen)
            gen.clearCache();
    }

    /** RowSink：JDBC preserve-pk 写入（同 PK 已存在则先删后插，幂等种子）。 */
    private int skippedPartial;

    /**
     * R4.2（plan 2725）正例：当前 IContext 的 Executor 上异步执行 ORM 写——验证录制采集
     * 随 IContext 延续到异步线程（条目归属原请求）。返回异步线程名与写入行 id。
     */
    @BizQuery
    public Map<String, Object> asyncTouchWithContext(@Name("period") String period) {
        io.nop.api.core.context.IContext ctx = io.nop.api.core.context.ContextProvider.currentContext();
        if (ctx == null)
            throw new IllegalStateException("no current context");
        java.util.concurrent.CompletableFuture<Map<String, Object>> f = new java.util.concurrent.CompletableFuture<>();
        ctx.execute(() -> {
            try {
                String threadName = Thread.currentThread().getName();
                io.nop.orm.IOrmTemplate ormTemplate = this.ormTemplate;
                app.erp.ast.dao.entity.ErpAstDepreciationSchedule row =
                        new app.erp.ast.dao.entity.ErpAstDepreciationSchedule();
                row.setAssetId("2");
                row.setPeriod(period);
                row.setStatus("PENDING");
                row.setPlannedAmount(java.math.BigDecimal.valueOf(42));
                row.setOrgId("1");
                Object savedId = ormTemplate.runInSession(session -> {
                    session.save(row);
                    session.flush();
                    return row.getId();
                });
                f.complete(Map.of("threadName", threadName, "id", String.valueOf(savedId)));
            } catch (Throwable t) {
                f.completeExceptionally(t);
            }
        });
        return f.join();
    }

    /**
     * R4.2（plan 2725）负例：裸线程 + 空 IContext 执行 ORM 写（不继承录制归属）——
     * 预期条目不进入任何录制。为使 ORM 写可执行，裸线程 attach 一个不含录制属性槽的
     * 最小 IContext。
     */
    @BizQuery
    public Map<String, Object> asyncTouchNoContext(@Name("period") String period) throws Exception {
        io.nop.api.core.context.IContext current = io.nop.api.core.context.ContextProvider.currentContext();
        java.util.concurrent.CompletableFuture<Map<String, Object>> f = new java.util.concurrent.CompletableFuture<>();
        Thread t = new Thread(() -> {
            try {
                io.nop.api.core.context.IContext minimal = io.nop.api.core.context.ContextProvider.newContext();
                minimal.setUserId(current == null ? null : current.getUserId());
                io.nop.api.core.context.ContextProvider.instance().attachContext(minimal);
                try {
                    String threadName = Thread.currentThread().getName();
                    app.erp.ast.dao.entity.ErpAstDepreciationSchedule row =
                            new app.erp.ast.dao.entity.ErpAstDepreciationSchedule();
                    row.setAssetId("2");
                    row.setPeriod(period);
                    row.setStatus("PENDING");
                    row.setPlannedAmount(java.math.BigDecimal.valueOf(43));
                    row.setOrgId("1");
                    io.nop.orm.IOrmTemplate ormTemplate = this.ormTemplate;
                    f.complete(Map.of("threadName", threadName, "id", String.valueOf(row.getId())));
                } finally {
                    io.nop.api.core.context.ContextProvider.instance().detachContext();
                }
            } catch (Throwable t2) {
                f.completeExceptionally(t2);
            }
        }, "r42-bare-thread");
        t.start();
        return f.join();
    }

    private void jdbcInsertRow(String entity, Map<String, Object> row) throws Exception {
        IEntityModel model = ormSessionFactory.getOrmModel().getEntityModel(entity);
        if (model == null)
            throw new IllegalStateException("unknown entity in fixture: " + entity);
        try (Connection conn = dataSource.getConnection()) {
            List<String> pkCols = new ArrayList<>();
            for (IColumnModel col : model.getPkColumns())
                pkCols.add(col.getName());
            // R3.3（plan 2721）：部分列快照行（列数少于表列数）+ DB 中 PK 已存在 → 跳过
            // （回放起始 DB 与录制起始同构的 fresh seed 下，已存在行即权威状态；重插部分列
            // 行会因 NOT NULL 列缺值失败）
            if (!pkCols.isEmpty() && row.size() < model.getColumns().size()) {
                boolean exists = false;
                StringBuilder chk = new StringBuilder("SELECT 1 FROM ").append(model.getTableName())
                        .append(" WHERE ");
                for (int i = 0; i < pkCols.size(); i++) {
                    if (i > 0)
                        chk.append(" AND ");
                    chk.append(pkCols.get(i)).append(" = ?");
                }
                try (PreparedStatement chkSt = conn.prepareStatement(chk.toString())) {
                    for (int i = 0; i < pkCols.size(); i++)
                        chkSt.setObject(i + 1, row.get(pkCols.get(i)));
                    try (ResultSet rs = chkSt.executeQuery()) {
                        exists = rs.next();
                    }
                }
                if (exists) {
                    skippedPartial++;
                    return;
                }
            }
            if (!pkCols.isEmpty()) {
                StringBuilder delSql = new StringBuilder("DELETE FROM ").append(model.getTableName())
                        .append(" WHERE ");
                for (int i = 0; i < pkCols.size(); i++) {
                    if (i > 0)
                        delSql.append(" AND ");
                    delSql.append(pkCols.get(i)).append(" = ?");
                }
                try (PreparedStatement del = conn.prepareStatement(delSql.toString())) {
                    for (int i = 0; i < pkCols.size(); i++)
                        del.setObject(i + 1, row.get(pkCols.get(i)));
                    del.executeUpdate();
                }
            }
            StringBuilder sql = new StringBuilder("INSERT INTO ").append(model.getTableName()).append(" (");
            StringBuilder marks = new StringBuilder();
            List<Object> values = new ArrayList<>();
            for (Map.Entry<String, Object> entry : row.entrySet()) {
                if (entry.getValue() == null)
                    continue;
                IColumnModel col = columnByName(model, entry.getKey());
                if (col == null)
                    continue;
                if (!values.isEmpty()) {
                    sql.append(", ");
                    marks.append(", ");
                }
                sql.append(col.getCode());
                marks.append('?');
                values.add(entry.getValue());
            }
            sql.append(") VALUES (").append(marks).append(')');
            try (PreparedStatement ps = conn.prepareStatement(sql.toString())) {
                for (int i = 0; i < values.size(); i++)
                    ps.setObject(i + 1, values.get(i));
                ps.executeUpdate();
            }
        }
    }

    private IColumnModel columnByName(IEntityModel model, String propName) {
        for (IColumnModel col : model.getColumns()) {
            if (col.getName().equalsIgnoreCase(propName))
                return col;
        }
        return null;
    }

    /** ExpectedTableReader：从运行库读实体行（列名统一映射回 propName）。 */
    private List<Map<String, Object>> readEntityRows(String entity) {
        IEntityModel model = ormSessionFactory.getOrmModel().getEntityModel(entity);
        if (model == null)
            throw new IllegalStateException("unknown expected entity: " + entity);
        List<Map<String, Object>> rows = new ArrayList<>();
        try (Connection conn = dataSource.getConnection();
             Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery("SELECT * FROM " + model.getTableName())) {
            ResultSetMetaData meta = rs.getMetaData();
            while (rs.next()) {
                Map<String, Object> row = new LinkedHashMap<>();
                for (int i = 1; i <= meta.getColumnCount(); i++) {
                    String code = meta.getColumnLabel(i);
                    IColumnModel col = columnByCode(model, code);
                    String key = col != null ? col.getName() : code.toLowerCase();
                    Object value = rs.getObject(i);
                    if (value instanceof java.sql.Timestamp ts)
                        value = ts.toLocalDateTime();
                    row.put(key, value);
                }
                rows.add(row);
            }
        } catch (SQLException e) {
            throw new IllegalStateException("read expected rows failed: " + entity, e);
        }
        return rows;
    }

    private IColumnModel columnByCode(IEntityModel model, String code) {
        for (IColumnModel col : model.getColumns()) {
            if (col.getCode() != null && col.getCode().equalsIgnoreCase(code))
                return col;
        }
        return columnByName(model, code);
    }
}
