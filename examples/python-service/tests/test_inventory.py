"""
使用临时数据库和合成令牌验证真实接口、任务消费及错误边界。
"""

import logging
import sqlite3
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from secrets import token_hex
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from inventory import store, worker
from inventory.api import create_app
from inventory.config import ApiSettings
from inventory.contracts import Batch


@pytest.fixture
def settings(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> ApiSettings:
    """
    让实际目录和用户环境中的凭据无法影响测试。
    """
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("INVENTORY_DATABASE", str(tmp_path / "jobs.sqlite3"))
    monkeypatch.delenv("INVENTORY_CLIENTS", raising=False)
    return ApiSettings(clients={"first": token_hex(32), "second": token_hex(32)}, pending_limit=1)


def headers(settings: ApiSettings, owner: str = "first") -> dict[str, str]:
    """
    为每次独立提交生成新的命令号。
    """
    token = settings.clients[owner].get_secret_value()
    return {"Authorization": f"Bearer {token}", "Idempotency-Key": str(uuid4())}


def test_settings(settings: ApiSettings, monkeypatch: pytest.MonkeyPatch) -> None:
    """
    真实环境缺失或重复凭据时停止启动，错误展示隐藏输入。
    """
    with pytest.raises(ValidationError):
        create_app()
    secret = token_hex(32)
    with pytest.raises(ValidationError) as error:
        ApiSettings(clients={"a": secret, "b": secret})
    assert secret not in str(error.value)
    with pytest.raises(ValidationError):
        ApiSettings(clients={"a": "short"})
    with pytest.raises(ValidationError):
        ApiSettings(clients={"a": secret}, database=":memory:")
    monkeypatch.setenv("INVENTORY_CLIENTS", '{"a":"' + secret + '"}')
    assert secret not in repr(ApiSettings())
    assert ApiSettings().database == settings.database


def test_replay_and_restart(
    settings: ApiSettings, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """
    API 重启后通过单次 Worker 完成原任务，重复请求不重复消费。
    """
    auth = headers(settings)
    payload = {"quantities": [2, 0, 5]}
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/tasks", headers=auth, json=payload)
        assert response.status_code == 202
        receipt = response.json()["data"]
        assert f"taskId={receipt['id']}" in caplog.text
        assert receipt["state"] == "QUEUED" and receipt["total"] is None
        assert client.post("/api/tasks", headers=auth, json=payload).json()["data"] == receipt

        # 同键不同内容与真实容量不足必须可以区分。
        conflict = client.post("/api/tasks", headers=auth, json={"quantities": [2]})
        assert (conflict.status_code, conflict.json()["code"]) == (409, 409003)
        full = client.post("/api/tasks", headers=headers(settings), json=payload)
        assert (full.status_code, full.json()["code"]) == (429, 429002)

    # 没有 API 客户端令牌的执行入口也能处理已登记任务。
    monkeypatch.setattr(sys, "argv", ["worker", "--once"])
    worker.main()
    assert not worker.process_one(settings.database)
    with TestClient(create_app(settings)) as restarted:
        result = restarted.get("/api/tasks/" + receipt["id"], headers=auth)
        assert result.json()["data"] == {**receipt, "state": "SUCCEEDED", "total": 7}
        assert restarted.post("/api/tasks", headers=auth, json=payload).json() == result.json()


def test_worker_process_logs_receipt(settings: ApiSettings) -> None:
    """
    用真实模块入口运行，避免导入时正常而独立启动后日志级别失效。
    """
    store.initialize(settings.database)
    task = store.submit(settings, "first", uuid4(), Batch(quantities=[15, 27]))
    result = subprocess.run(
        [sys.executable, "-m", "inventory.worker", "--once"],
        check=True,
        capture_output=True,
        timeout=60,
    )
    assert f"taskId={task.id} state=SUCCEEDED".encode() in result.stderr
    assert store.find(settings.database, "first", task.id).total == 42


def test_identity_scope(settings: ApiSettings) -> None:
    """
    同键不同身份分别创建，跨身份读取与随机不存在的编号返回相同结果。
    """
    first, second = headers(settings), headers(settings, "second")
    second["Idempotency-Key"] = first["Idempotency-Key"]
    with TestClient(create_app(settings)) as client:
        payload = {"quantities": [0]}
        denied = client.post("/api/tasks", json=payload)
        assert denied.status_code == 401 and denied.headers["www-authenticate"] == "Bearer"
        invalid = client.post("/api/tasks", headers={"Authorization": "Bearer bad"}, json=payload)
        assert invalid.status_code == 401
        a = client.post("/api/tasks", headers=first, json=payload).json()["data"]["id"]
        b = client.post("/api/tasks", headers=second, json=payload).json()["data"]["id"]
        assert a != b
        hidden = client.get("/api/tasks/" + a, headers=second)
        assert hidden.status_code == 404
        assert hidden.json() == client.get(f"/api/tasks/{uuid4()}", headers=second).json()
        worker.process_one(settings.database)
        assert client.get("/api/tasks/" + a, headers=first).json()["data"]["total"] == 0


@pytest.mark.parametrize("bad", [[], [True], ["1"], [-1], [1000001], [1] * 1001])
def test_validation(settings: ApiSettings, bad: list[object]) -> None:
    """
    数量范围、条数和类型统一返回可定位的字段错误。
    """
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/tasks", headers=headers(settings), json={"quantities": bad})
        assert response.status_code == 400
        assert response.json()["data"]["fieldErrors"][0]["field"] == "quantities"
    assert not worker.process_one(settings.database)


def test_error_and_log_privacy(settings: ApiSettings, caplog: pytest.LogCaptureFixture) -> None:
    """
    追踪号由服务端生成，未知字段和敏感值不出现在自有日志与响应中。
    """
    marker = token_hex(18)
    auth = headers(settings) | {"X-Trace-Id": marker}
    caplog.set_level(logging.INFO, logger="inventory")
    with TestClient(create_app(settings)) as client:
        assert client.get("/health").json()["data"] == "UP"
        errors = client.get("/openapi.json").json()["paths"]["/api/tasks"]["post"]["responses"]
        assert "4XX" in errors and "422" not in errors
        assert client.get("/api/tasks").status_code == 405
        assert client.get("/unknown").status_code == 404
        response = client.post("/api/tasks", headers=auth, json={"quantities": [1], marker: marker})
        assert response.status_code == 400
        assert response.headers["cache-control"] == "no-store"
        trace = response.headers["x-trace-id"]
        assert str(UUID(trace)) == trace and trace in caplog.text
        assert marker not in response.text + caplog.text
        assert settings.clients["first"].get_secret_value() not in caplog.text


@pytest.mark.parametrize(
    ("fault", "status", "code"),
    [(sqlite3.OperationalError, 503, 503001), (RuntimeError, 500, 500001)],
)
def test_faults(settings, monkeypatch, caplog, fault, status, code) -> None:
    """
    依赖与未知故障各保留一个安全诊断，不能变成空任务或泄露异常原文。
    """
    marker = token_hex(20)

    def fail(*_args):
        """
        只替换查询依赖，保留认证、中间件和真实错误响应。
        """
        raise fault(marker)

    monkeypatch.setattr(store, "find", fail)
    with TestClient(create_app(settings)) as client:
        response = client.get(f"/api/tasks/{uuid4()}", headers=headers(settings))
        assert (response.status_code, response.json()["code"]) == (status, code)
        assert marker not in response.text + caplog.text
        assert caplog.text.count(response.headers["x-trace-id"]) == 1


def test_concurrent_delivery(settings: ApiSettings) -> None:
    """
    同键并发受理只产生一条任务，两名执行者也只会成功领取一次。
    """
    store.initialize(settings.database)
    command = uuid4()
    batch = Batch(quantities=[1])
    with ThreadPoolExecutor(max_workers=2) as pool:
        replies = [pool.submit(store.submit, settings, "first", command, batch) for _ in range(2)]
        assert replies[0].result().id == replies[1].result().id
        outcomes = list(pool.map(worker.process_one, [settings.database] * 2))
        assert sorted(outcomes) == [False, True]


def test_interrupted_then_failed_task(settings: ApiSettings) -> None:
    """
    提交前中断回滚，损坏的输入进入失败终态，后续合规任务仍能完成。
    """
    store.initialize(settings.database)
    task = store.submit(settings, "first", uuid4(), Batch(quantities=[5]))
    with closing(sqlite3.connect(settings.database)) as db:
        # 用真实事务模拟执行器未能提交完成状态。
        db.execute("UPDATE inventory_task SET state='SUCCEEDED', total=5")
        db.rollback()
        assert store.find(settings.database, "first", task.id).state == "QUEUED"
        db.execute("UPDATE inventory_task SET payload='broken'")
        db.commit()
    assert worker.process_one(settings.database)
    assert store.find(settings.database, "first", task.id).state == "FAILED"
    next_task = store.submit(settings, "first", uuid4(), Batch(quantities=[6]))
    assert worker.process_one(settings.database)
    assert store.find(settings.database, "first", next_task.id).total == 6
