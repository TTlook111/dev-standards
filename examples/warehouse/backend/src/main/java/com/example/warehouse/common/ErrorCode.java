package com.example.warehouse.common;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

/**
 * 通用错误目录，资源特有的校验说明由业务层提供。
 */
@Getter
@RequiredArgsConstructor
public enum ErrorCode {
    VALIDATION_FAILED(400001, 400),
    RESOURCE_NOT_FOUND(404001, 404),
    VERSION_CONFLICT(409001, 409),
    STATE_CONFLICT(409005, 409),
    INTERNAL_ERROR(500001, 500);

    /**
     * 稳定业务码。
     */
    private final int code;

    /**
     * 对应 HTTP 状态。
     */
    private final int status;
}
