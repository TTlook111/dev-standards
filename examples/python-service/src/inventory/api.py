"""
通过应用工厂装配身份、异常、追踪与库存接口。同步 SQLite 操作交给框架线程池执行。
"""

import logging
import sqlite3
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from hmac import compare_digest
from time import perf_counter
from typing import Annotated
from uuid import UUID, uuid4

import uvicorn
from fastapi import Depends, FastAPI, Header, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from starlette.exceptions import HTTPException
from starlette.middleware.base import RequestResponseEndpoint

from . import store
from .config import ApiSettings
from .contracts import Batch, BusinessError, ErrorDetail, FieldError, Result, Task

# 通过 python -m 启动时仍继承 inventory 的业务日志级别。
logger = logging.getLogger("inventory.api")


def failure(status: int, code: int, message: str, **fields: str) -> JSONResponse:
    """
    只从受控提示构造失败响应，禁止序列化校验器的原始输入。
    """
    details = [FieldError(field=key, message=prompt) for key, prompt in fields.items()]
    result = Result[ErrorDetail | None](
        code=code, message=message, data=ErrorDetail(field_errors=details) if details else None
    )
    return JSONResponse(status_code=status, content=result.model_dump(mode="json", by_alias=True))


def create_app(settings: ApiSettings | None = None) -> FastAPI:
    """
    测试可传入独立配置，正式启动缺少客户端配置时直接失败。
    """
    config = settings or ApiSettings()
    config.configure_logging()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        """
        在接收请求之前完成数据库准备。
        """
        store.initialize(config.database)
        yield

    # 公开错误模型与实际的 400 字段校验反馈保持一致。
    app = FastAPI(
        title="库存汇总",
        lifespan=lifespan,
        responses={
            "4XX": {"description": "请求或身份校验失败", "model": Result[ErrorDetail | None]},
            "5XX": {"description": "依赖故障或内部错误", "model": Result[None]},
        },
    )
    bearer = HTTPBearer(auto_error=False)

    def current_client(
        credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    ) -> str:
        """
        从受控令牌映射取得任务归属，拒绝客户端自报身份。
        """
        if credentials and credentials.credentials.isascii():
            # 不把令牌或原始认证头写入日志。
            for name, token in config.clients.items():
                if compare_digest(credentials.credentials, token.get_secret_value()):
                    return name
        raise HTTPException(401, headers={"WWW-Authenticate": "Bearer"})

    @app.middleware("http")
    async def trace(request: Request, call_next: RequestResponseEndpoint) -> Response:
        """
        成功与失败共用服务端生成的追踪号。日志只记录固定路由和必要诊断字段。
        """
        trace_id = str(uuid4())
        started = perf_counter()
        level = logging.INFO
        error_type = "-"
        try:
            response = await call_next(request)
        except sqlite3.OperationalError as error:
            # 存储依赖异常独立反馈，不回显路径和 SQL。
            level, error_type = logging.WARNING, type(error).__name__
            response = failure(503, 503001, "任务存储暂不可用")
        except Exception as error:
            # 最终异常边界只记录一次类型与追踪号。
            level, error_type = logging.ERROR, type(error).__name__
            response = failure(500, 500001, "操作未完成，请通过请求编号核查")
        response.headers["X-Trace-Id"] = trace_id
        response.headers["Cache-Control"] = "no-store"
        logger.log(
            level,
            "请求完成 traceId=%s taskId=%s route=%s status=%d elapsedMs=%.1f errorType=%s",
            trace_id,
            getattr(request.state, "task_id", "-"),
            getattr(request.scope.get("route"), "path", "-"),
            response.status_code,
            (perf_counter() - started) * 1000,
            error_type,
        )
        return response

    @app.exception_handler(BusinessError)
    async def business(_request: Request, error: BusinessError) -> JSONResponse:
        """
        保留领域拒绝原因和稳定业务码。
        """
        return failure(error.status, error.code, str(error))

    @app.exception_handler(HTTPException)
    async def protocol(_request: Request, error: HTTPException) -> JSONResponse:
        """
        保留协议状态和认证挑战，不透传内部异常说明。
        """
        codes = {
            401: (401001, "请提供有效凭据"),
            404: (404001, "接口不存在"),
            405: (400001, "当前资源不支持此操作"),
        }
        code, message = codes.get(error.status_code, (400001, "请求未完成"))
        response = failure(error.status_code, code, message)
        response.headers.update(error.headers or {})
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid(_request: Request, error: RequestValidationError) -> JSONResponse:
        """
        只返回契约字段，未知键名和输入原值均不能出现在提示中。
        """
        prompts = {
            "quantities": "请提供 1 至 1000 个整数，每项为 0 至 1000000 件",
            "Idempotency-Key": "请提供 UUID 格式的命令编号",
            "task_id": "任务编号应为 UUID",
        }
        fields = {}
        for item in error.errors():
            # 仅识别公开路径中的已知字段，列表下标归到数量字段。
            location = item["loc"]
            if len(location) > 1 and location[1] in prompts:
                key = location[1]
                fields[key] = prompts[key]
        return failure(400, 400001, "请检查请求字段和格式", **fields)

    @app.get("/health")
    async def health() -> Result[str]:
        """
        仅报告进程存活，任务交付需另行验证。
        """
        return Result(data="UP")

    @app.post("/api/tasks", status_code=202)
    def submit(
        request: Request,
        batch: Batch,
        owner: Annotated[str, Depends(current_client)],
        command: Annotated[UUID, Header(alias="Idempotency-Key")],
    ) -> Result[Task]:
        """
        持久化命令后返回快照，不在 HTTP 请求中等待计算完成。
        """
        task = store.submit(config, owner, command, batch)
        request.state.task_id = task.id
        return Result(data=task)

    @app.get("/api/tasks/{task_id}")
    def detail(
        request: Request, task_id: UUID, owner: Annotated[str, Depends(current_client)]
    ) -> Result[Task]:
        """
        读取当前客户端的任务和最终合计。
        """
        task = store.find(config.database, owner, task_id)
        request.state.task_id = task.id
        return Result(data=task)

    return app


if __name__ == "__main__":
    # 本地运行入口关闭原始访问日志，避免记录 URL 参数。
    uvicorn.run(create_app(), host="127.0.0.1", port=18192, access_log=False)
