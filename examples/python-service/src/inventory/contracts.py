"""
库存汇总请求、任务状态与通用响应。
"""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class Result[T](BaseModel):
    """
    HTTP 状态表达协议结果，业务码保留具体原因。
    """

    # 请求成功固定为 200，异步接收仍以 HTTP 202 表达。
    code: int = 200
    # 可公开说明。
    message: str = "success"
    # 类型由接口声明。
    data: T


class FieldError(BaseModel):
    """
    只暴露允许定位的字段与提示。
    """

    # 对应客户端字段或请求头。
    field: str
    # 字段校验错误与顶层业务码分别表达。
    code: str = "VALIDATION_FAILED"
    # 受控修正提示。
    message: str


class ErrorDetail(BaseModel):
    """
    与前端表单约定一致的字段错误明细。
    """

    # 使用对外约定的字段名。
    field_errors: list[FieldError] = Field(serialization_alias="fieldErrors")


class Batch(BaseModel):
    """
    一批库存数量，单位为件。拒绝未知字段和隐式类型转换。
    """

    model_config = ConfigDict(extra="forbid", strict=True)
    # 每批最多一千项，限定整数范围并排除布尔值。
    quantities: list[Annotated[int, Field(ge=0, le=1000000)]] = Field(min_length=1, max_length=1000)


class Task(BaseModel):
    """
    可公开的任务快照，不含原始输入和调用方身份。
    """

    # 持久化任务标识，与每次 HTTP 请求的追踪编号分开。
    id: UUID
    # 失败后不会原地伪装为成功。
    state: Literal["QUEUED", "SUCCEEDED", "FAILED"]
    # 只有成功才有合计，零件数为有效结果。
    total: int | None


class BusinessError(Exception):
    """
    仅携带可公开的业务错误，由接口边界完成 HTTP 转换。
    """

    def __init__(self, status: int, code: int, message: str) -> None:
        """
        保留明确状态和契约编码。
        """
        super().__init__(message)
        # HTTP 状态。
        self.status = status
        # 稳定错误码。
        self.code = code
