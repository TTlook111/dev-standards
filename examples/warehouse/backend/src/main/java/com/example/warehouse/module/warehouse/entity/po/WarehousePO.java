package com.example.warehouse.module.warehouse.entity.po;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;

import lombok.Data;

/**
 * 仓库表映射。
 */
@Data
@TableName("warehouse")
public class WarehousePO {
    /**
     * 数据库生成的主键。
     */
    @TableId(type = IdType.AUTO)
    private Long id;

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
     * 每次修改递增的版本。
     */
    private Integer version;
}
