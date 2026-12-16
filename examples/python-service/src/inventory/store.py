"""
通过短事务完成任务受理、防重和按主体查询。每次操作独立持有 SQLite 连接。
"""

import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import UUID, uuid4

from .config import ApiSettings
from .contracts import Batch, BusinessError, Task


def initialize(database: Path) -> None:
    """
    API 和 Worker 可以按任意顺序启动，共用同一份初始化脚本。
    """
    database.parent.mkdir(parents=True, exist_ok=True)
    schema = Path(__file__).with_name("sql") / "schema.sql"
    with closing(sqlite3.connect(database)) as db:
        db.executescript(schema.read_text(encoding="utf-8"))


def submit(settings: ApiSettings, owner: str, command: UUID, batch: Batch) -> Task:
    """
    写锁覆盖防重、容量检查和入队，事务成功后才能返回受理结果。
    """
    payload = batch.model_dump_json()
    with closing(sqlite3.connect(settings.database)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        prior = db.execute(
            "SELECT id, state, total, payload FROM inventory_task WHERE owner=? AND command_id=?",
            (owner, str(command)),
        ).fetchone()
        if prior:
            # 已受理命令即使队列已满也允许查询原回执。
            if prior[3] != payload:
                raise BusinessError(409, 409003, "同一命令已提交其他内容")
            return Task(id=prior[0], state=prior[1], total=prior[2])

        pending = db.execute(
            "SELECT COUNT(*) FROM inventory_task WHERE owner=? AND state='QUEUED'", (owner,)
        ).fetchone()[0]
        if pending >= settings.pending_limit:
            raise BusinessError(429, 429002, "待处理任务已达上限")

        # 新任务与命令回执同一行提交，避免重复入队。
        task = Task(id=uuid4(), state="QUEUED", total=None)
        db.execute(
            "INSERT INTO inventory_task (id, owner, command_id, payload, state) VALUES (?,?,?,?,?)",
            (str(task.id), owner, str(command), payload, task.state),
        )
        return task


def find(database: Path, owner: str, task_id: UUID) -> Task:
    """
    在查询条件中限定所属客户端，不向其他主体披露任务是否存在。
    """
    with closing(sqlite3.connect(database)) as db:
        row = db.execute(
            "SELECT state, total FROM inventory_task WHERE id=? AND owner=?", (str(task_id), owner)
        ).fetchone()
    if row is None:
        raise BusinessError(404, 404001, "任务不存在或不可访问")
    return Task(id=task_id, state=row[0], total=row[1])
