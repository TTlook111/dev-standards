package com.example.warehouse.module.warehouse.entity.vo;

import lombok.Value;

/**
 * 只对外返回展示信息与后续写入所需的版本。
 */
@Value
public class WarehouseVO {
    /**
     * 十进制主键。
     */
    private String id;

    /**
     * 仓库业务编码。
     */
    private String code;

    /**
     * 仓库名称。
     */
    private String name;

    /**
     * 是否启用。
     */
    private Boolean enabled;

    /**
     * 本次读取时的版本。
     */
    private Integer version;
}
