package com.example.warehouse.common;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;

import lombok.Data;

/**
 * 从第一页开始，服务端限制单页大小。
 */
@Data
public class PageQuery {
    /**
     * 请求页码。
     */
    private long pageNum = 1;

    /**
     * 每页记录数。
     */
    private long pageSize = 10;

    /**
     * 分页插件会在计算偏移前校正超出范围的页码。
     */
    public <T> Page<T> toMpPage() {
        return new Page<>(Math.max(1, pageNum), pageSize < 1 ? 10 : Math.min(100, pageSize));
    }
}
