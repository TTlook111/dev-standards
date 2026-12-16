package com.example.warehouse.module.warehouse.entity.query;

import com.example.warehouse.common.PageQuery;

import jakarta.validation.constraints.Size;

import lombok.Getter;
import lombok.Setter;

/**
 * 编码和名称按字面包含匹配，状态精确匹配。
 */
@Getter
@Setter
public class WarehouseQuery extends PageQuery {
    /**
     * 可选查询词。
     */
    @Size(max = 60, message = "关键词最多 60 个字符")
    private String keyword;

    /**
     * 空值表示所有状态。
     */
    private Boolean enabled;
}
