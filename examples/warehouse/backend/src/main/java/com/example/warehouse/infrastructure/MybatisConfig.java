package com.example.warehouse.infrastructure;

import com.baomidou.mybatisplus.annotation.DbType;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.MybatisPlusInterceptor;
import com.baomidou.mybatisplus.extension.plugins.inner.PaginationInnerInterceptor;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 各列表共用分页拦截器，删除末页最后一条后仍可浏览前一页。
 */
@Configuration
public class MybatisConfig {
    /**
     * 示例使用 H2 方言，接入其他数据库时调整。
     */
    @Bean
    MybatisPlusInterceptor pagination() {
        var interceptor = new MybatisPlusInterceptor();
        // 先取得计数，再将页码收敛到有效范围。
        interceptor.addInnerInterceptor(new PaginationInnerInterceptor(DbType.H2) {
            /**
             * 空结果使用第一页。
             */
            @Override
            protected boolean continuePage(IPage<?> page) {
                page.setCurrent(Math.min(page.getCurrent(), Math.max(1L, page.getPages())));
                return super.continuePage(page);
            }
        });
        return interceptor;
    }
}
