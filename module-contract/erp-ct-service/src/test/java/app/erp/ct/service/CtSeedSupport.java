package app.erp.ct.service;

import io.nop.api.core.beans.FilterBeans;
import io.nop.api.core.beans.query.QueryBean;
import io.nop.dao.api.IDaoProvider;
import io.nop.dao.api.IEntityDao;
import io.nop.orm.IOrmEntity;

import java.util.function.Consumer;

/**
 * WI20 桶2：md 种子幂等化助手（范式先例 assets AstTestSupport.seedSubject）。
 *
 * <p>约束执法（UK_MD_CURRENCY_CODE / UK_MD_PARTNER_CODE 等）落地后，测试 fixture 中的
 * 固定 code 直插在同测试类后续方法（或与 init-data 种子，如 "CNY"）重入时撞唯一键。
 * 统一改为「flushSession + 按 code 预查，查到即复用、查不到才插入」，不删 init-data 种子。
 */
final class CtSeedSupport {

    private CtSeedSupport() {
    }

    static <T extends IOrmEntity> String findOrCreateId(IDaoProvider daoProvider, Class<T> clazz,
                                                        String code, Consumer<T> initializer) {
        IEntityDao<T> dao = daoProvider.daoFor(clazz);
        // 会话内已排队写入先落库，避免预查漏判
        dao.flushSession();
        java.util.List<T> existing = dao.findAllByQuery(new QueryBean().addFilter(FilterBeans.eq("code", code)));
        if (!existing.isEmpty())
            return String.valueOf(existing.get(0).orm_id());
        T entity = dao.newEntity();
        initializer.accept(entity);
        dao.saveEntity(entity);
        return String.valueOf(entity.orm_id());
    }
}
