package com.example.warehouse.common;

import lombok.Getter;

/**
 * 只允许将安全的业务说明交给响应层。
 */
@Getter
public class CommonException extends RuntimeException {
    /**
     * 用于响应映射的错误类别。
     */
    private final ErrorCode error;

    /**
     * 保留原始异常供内部诊断。
     */
    public CommonException(ErrorCode error, String message, Throwable cause) {
        super(message, cause);
        this.error = error;
    }
}
