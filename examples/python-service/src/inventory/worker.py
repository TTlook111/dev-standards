"""
独立消费 SQLite 中已提交的库存任务。只在命令行入口启动轮询。
"""

import argparse
import logging
import sqlite3
import time
from contextlib import closing
from pathlib import Path

from pydantic import ValidationError

from .config import Settings
from .contracts import Batch
from .store import initialize

# 独立进程和测试导入使用同一个日志名称。
logger = logging.getLogger("inventory.worker")


def process_one(database: Path) -> bool:
    """
    在一个短事务内领取并完成纯计算。进程中断时回滚，下一次仍能领取。
    """
    with closing(sqlite3.connect(database)) as db, db:
        # 只适用于有界的本地加法，不能持锁等待网络或模型调用。
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            "SELECT id, payload FROM inventory_task WHERE state='QUEUED' ORDER BY rowid LIMIT 1"
        ).fetchone()
        if row is None:
            return False

        task_id, payload = row
        try:
            # 数据库里的旧输入也必须符合当前协议。
            batch = Batch.model_validate_json(payload)
            state, total = "SUCCEEDED", sum(batch.quantities)
        except ValidationError:
            # 损坏的任务单独标记失败，后续任务仍可处理。
            state, total = "FAILED", None
        db.execute("UPDATE inventory_task SET state=?, total=? WHERE id=?", (state, total, task_id))

    # 只在确认提交后记录结果，不打印原始数量列表。
    logger.info("任务完成 taskId=%s state=%s", task_id, state)
    return True


def main() -> None:
    """
    单次模式供验收和计划任务使用，常驻模式在无工作时让出资源。
    """
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true", help="最多处理一个任务后退出")
    args = parser.parse_args()
    settings = Settings()
    settings.configure_logging()
    initialize(settings.database)
    while True:
        # 常驻进程与单次命令复用同一领取逻辑。
        processed = process_one(settings.database)
        if args.once:
            return
        if not processed:
            time.sleep(0.5)


if __name__ == "__main__":
    main()
