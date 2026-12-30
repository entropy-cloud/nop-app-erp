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
    private void jdbcInsertRow(String entity, Map<String, Object> row) throws Exception {
        IEntityModel model = ormSessionFactory.getOrmModel().getEntityModel(entity);
        if (model == null)
            throw new IllegalStateException("unknown entity in fixture: " + entity);
        try (Connection conn = dataSource.getConnection()) {
            List<String> pkCols = new ArrayList<>();
            for (IColumnModel col : model.getPkColumns())
                pkCols.add(col.getName());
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
