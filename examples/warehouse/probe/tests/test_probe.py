"""
检查异常输入与本地调用生命周期，测试期间不访问真实服务。
"""

from io import BytesIO
from unittest.mock import patch

import pytest

from src.probe import ContractError, check_page, main


@pytest.mark.parametrize(
    "result",
    [
        {"code": 409001},
        {"code": 200, "data": {}},
        {"code": 200, "data": {"pageNum": 1, "pageSize": 1, "total": 2, "items": []}},
    ],
)
def test_reject_invalid_page(result: object) -> None:
    """
    业务拒绝、页码缺失和错误计数都不能通过。
    """
    with pytest.raises(ContractError):
        check_page(result)


@pytest.mark.parametrize(("status", "expected"), [(200, 0), (503, 1)])
def test_exit_and_close(status: int, expected: int) -> None:
    """
    有效空库和服务端失败均应正常关闭连接。
    """
    with patch("src.probe.HTTPConnection") as factory:
        # 仅替换传输层，保留实际的响应解析。
        client = factory.return_value
        response = BytesIO(b'{"code":200,"data":{"pageNum":1,"pageSize":1,"total":0,"items":[]}}')
        response.status = status
        client.getresponse.return_value = response
        assert main() == expected
        client.close.assert_called_once()


def test_invalid_port(monkeypatch: pytest.MonkeyPatch) -> None:
    """
    非法端口在建连前拒绝。
    """
    monkeypatch.setenv("WAREHOUSE_PORT", "65536")
    assert main() == 1
