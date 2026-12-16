package com.example.warehouse.common;

import java.util.List;

import lombok.Value;

/**
 * 可映射到表单的错误列表。
 */
@Value
public class ErrorVO {
    /**
     * 公开字段的错误集合。
     */
    private final List<FieldErrorVO> fieldErrors;

    /**
     * 字段路径与前端表单一致，不回显被拒绝的值。
     */
    @Value
    public static class FieldErrorVO {
        /**
         * 字段名。
         */
        private final String field;

        /**
         * 字段规则标识。
         */
        private final String code;

        /**
         * 修正提示。
         */
        private final String message;
    }
}
