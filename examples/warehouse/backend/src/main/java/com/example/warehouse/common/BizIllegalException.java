package com.example.warehouse.common;

/**
 * 可预期的业务拒绝，由事务边界向外传播。
 */
public class BizIllegalException extends CommonException {
    /**
     * 携带业务原因与原始异常。
     */
    public BizIllegalException(ErrorCode error, String message, Throwable cause) {
        super(error, message, cause);
    }

    /**
     * 仅在既有版本失效时提示重新读取。
     */
    public static BizIllegalException conflict() {
        return new BizIllegalException(ErrorCode.VERSION_CONFLICT, "记录已变化，请重新读取后核对", null);
    }

    /**
     * 资源读取失败时不暴露内部细节。
     */
    public static BizIllegalException missing() {
        return new BizIllegalException(ErrorCode.RESOURCE_NOT_FOUND, "记录不存在", null);
    }
}
