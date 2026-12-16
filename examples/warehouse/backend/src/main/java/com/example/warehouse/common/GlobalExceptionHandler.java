package com.example.warehouse.common;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import lombok.extern.slf4j.Slf4j;

/**
 * 统一转换 MVC 及业务异常，不向浏览器输出内部原因。
 */
@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {
    /**
     * 主键由系统生成，业务唯一值冲突时不泄露约束名与 SQL。
     */
    @ExceptionHandler(DuplicateKeyException.class)
    ResponseEntity<Result<Void>> duplicate() {
        return ResponseEntity.status(409).body(Result.fail(ErrorCode.STATE_CONFLICT.getCode(), "唯一标识已存在，请核对后重试"));
    }

    /**
     * 维持业务拒绝的原始状态。
     */
    @ExceptionHandler
    ResponseEntity<Result<ErrorVO>> business(CommonException error) {
        ErrorCode type = error.getError();
        return ResponseEntity.status(type.getStatus()).body(Result.fail(type.getCode(), error.getMessage()));
    }

    /**
     * 只返回公开字段名与受控提示。
     */
    @ExceptionHandler
    ResponseEntity<Result<ErrorVO>> fields(MethodArgumentNotValidException error) {
        // 绑定失败时使用固定说明，防止框架消息带出输入原文。
        var fields = error.getFieldErrors().stream()
                .map(item -> new ErrorVO.FieldErrorVO(
                        item.getField(),
                        "VALIDATION_FAILED",
                        item.isBindingFailure() ? "字段格式不正确" : item.getDefaultMessage()))
                .toList();
        return ResponseEntity.badRequest()
                .body(new Result<>(ErrorCode.VALIDATION_FAILED.getCode(), "请检查填写内容", new ErrorVO(fields)));
    }

    /**
     * 区分无效请求、协议错误与未预期故障。
     */
    @ExceptionHandler
    ResponseEntity<Result<Void>> unexpected(Exception error) {
        // 缺失参数、类型转换和协议错误保留客户端可修正的状态。
        if (error instanceof ErrorResponse response && response.getStatusCode().is4xxClientError()) {
            return ResponseEntity.status(response.getStatusCode())
                    .body(Result.fail(ErrorCode.VALIDATION_FAILED.getCode(), "请求格式或操作不正确"));
        }
        if (error instanceof MethodArgumentTypeMismatchException || error instanceof HttpMessageNotReadableException) {
            // JSON 无法解析或路径参数类型不符。
            return ResponseEntity.badRequest().body(Result.fail(ErrorCode.VALIDATION_FAILED.getCode(), "请求参数不正确"));
        }
        // 只记录故障类别，避免输出请求或 SQL 原文。
        log.error("请求处理失败，异常类型={}", error.getClass().getName());
        return ResponseEntity.internalServerError()
                .body(Result.fail(ErrorCode.INTERNAL_ERROR.getCode(), "操作未完成，请稍后重试"));
    }
}
