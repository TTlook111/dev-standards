package com.example.warehouse.common;

import lombok.AllArgsConstructor;
import lombok.Getter;

/**
 * 普通 JSON 响应，业务码与 HTTP 状态分别传递。
 */
@Getter
@AllArgsConstructor
public class Result<T> {
    /**
     * 业务码，成功为 200。
     */
    private final int code;

    /**
     * 允许对外展示的提示。
     */
    private final String message;

    /**
     * 成功数据或字段错误明细。
     */
    private final T data;

    /**
     * 返回成功结果，删除时数据可为空。
     */
    public static <T> Result<T> success(T data) {
        return new Result<>(200, "success", data);
    }

    /**
     * 保留业务错误码和公开说明。
     */
    public static <T> Result<T> fail(int code, String message) {
        return new Result<>(code, message, null);
    }
}
