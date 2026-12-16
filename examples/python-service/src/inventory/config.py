"""
进程启动时集中校验数据库、日志和客户端配置。
"""

import logging
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """
    API 与 Worker 共用本地存储和日志配置。
    """

    # 允许两种进程读取同一个 .env，未声明的项目参数不注入实例。
    model_config = SettingsConfigDict(
        env_prefix="INVENTORY_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
    )

    # 两个进程必须使用同一文件，不能使用连接私有的内存数据库。
    database: Path = Path(".local/tasks.sqlite3")
    # 仅调整业务日志，不改变依赖库的日志级别。
    log_level: Literal["INFO", "WARNING", "ERROR"] = "INFO"

    @field_validator("database")
    @classmethod
    def require_file(cls, path: Path) -> Path:
        """
        拒绝仅当前连接可见的内存库，确保两个进程能读取同一份队列。
        """
        if str(path) == ":memory:" or path.is_dir():
            raise ValueError("请指定可供 API 与 Worker 共用的数据库文件")
        return path

    def configure_logging(self) -> None:
        """
        沿用已有处理器，避免重复安装和输出请求正文。
        """
        logging.basicConfig(format="%(levelname)s %(name)s %(message)s")
        logging.getLogger("inventory").setLevel(self.log_level)


class ApiSettings(Settings):
    """
    仅在 HTTP 入口校验服务身份，后台执行不需要客户端令牌。
    """

    # 稳定客户端编号映射到本机随机令牌，值不参与配置展示。
    clients: dict[str, SecretStr] = Field(min_length=1)
    # 每个调用方允许的待处理任务上限。
    pending_limit: int = Field(default=100, ge=1, le=10000)

    @field_validator("clients")
    @classmethod
    def check_clients(cls, clients: dict[str, SecretStr]) -> dict[str, SecretStr]:
        """
        拒绝空身份、重复令牌和不适合放入请求头的值。
        """
        seen = set()
        for name, secret in clients.items():
            # 令牌仅在校验及认证时解包。
            value = secret.get_secret_value()
            if not name.strip() or not value.isascii() or not value.isalnum() or len(value) < 32:
                raise ValueError("请配置客户端名称和至少 32 位的随机字母数字令牌")
            if value in seen:
                raise ValueError("不同客户端不能使用同一令牌")
            seen.add(value)
        return clients
