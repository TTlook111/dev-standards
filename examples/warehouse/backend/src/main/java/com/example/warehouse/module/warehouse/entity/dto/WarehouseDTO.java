package com.example.warehouse.module.warehouse.entity.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import lombok.Data;

/**
 * 新建和完整修改使用相同字段与校验，不接收系统维护的编号和版本。
 */
@Data
public class WarehouseDTO {
    /**
     * 仓库编码，首位为大写字母。
     */
    @NotNull(message = "请填写仓库编码")
    @Pattern(regexp = "[A-Z][A-Z0-9-]{0,19}", message = "请输入大写字母开头的编码，限 20 位大写字母、数字或连字符")
    private String code;

    /**
     * 仓库名称，外侧空白不入库。
     */
    @NotBlank(message = "请填写仓库名称")
    @Size(max = 60, message = "仓库名称最多 60 个字符")
    private String name;

    /**
     * 启用状态。
     */
    @NotNull(message = "请选择状态")
    private Boolean enabled;
}
