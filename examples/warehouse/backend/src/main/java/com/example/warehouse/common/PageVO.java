package com.example.warehouse.common;

import com.baomidou.mybatisplus.core.metadata.IPage;

import java.util.List;
import java.util.function.Function;

import lombok.Value;

/**
 * 列表只包含公开的行视图和实际分页结果。
 */
@Value
public class PageVO<T> {
    /**
     * 当前页数据。
     */
    private final List<T> items;

    /**
     * 筛选后的总数。
     */
    private final long total;

    /**
     * 校正后的页码。
     */
    private final long pageNum;

    /**
     * 实际页大小。
     */
    private final long pageSize;

    /**
     * 在响应边界完成逐行转换。
     */
    public static <R, T> PageVO<T> from(IPage<R> page, Function<R, T> convert) {
        return new PageVO<>(
                page.getRecords().stream().map(convert).toList(), page.getTotal(), page.getCurrent(), page.getSize());
    }
}
