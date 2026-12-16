"""
只读核对本机仓库服务的分页契约，不建立第二套业务接口。
"""

import json
import logging
import os
from http.client import HTTPConnection, HTTPException


class ContractError(Exception):
    """
    响应可读取但不符合列表契约。
    """


def check_page(result: object) -> int:
    """
    检查请求第一页一条记录的响应，返回实际总数。
    """
    # 同时校验业务成功与分页结构，空库也应有确定的页码。
    if not isinstance(result, dict) or result.get("code") != 200:
        raise ContractError("业务请求未成功")
    page = result.get("data")
    if not isinstance(page, dict) or page.get("pageNum") != 1 or page.get("pageSize") != 1:
        raise ContractError("分页参数不一致")
    total = page.get("total")
    items = page.get("items")
    if (
        type(total) is not int
        or total < 0
        or not isinstance(items, list)
        or len(items) != min(total, 1)
    ):
        raise ContractError("记录数与当前页不一致")
    return total


def main() -> int:
    """
    读取本机端口，按配置、调用和响应异常返回失败状态。
    """
    try:
        # 只访问本地回环地址。调用结束或异常时都归还连接。
        port = int(os.getenv("WAREHOUSE_PORT", "18191"))
        if not 1 <= port <= 65535:
            raise ValueError("端口超出范围")
        client = HTTPConnection("127.0.0.1", port, timeout=5)
        try:
            client.request("GET", "/api/warehouses?pageNum=1&pageSize=1")
            with client.getresponse() as response:
                # 拒绝重定向及错误响应，不记录原始业务数据。
                if response.status != 200:
                    raise ContractError(f"HTTP {response.status}")
                total = check_page(json.load(response))
        finally:
            client.close()
    except (OSError, HTTPException, ValueError, ContractError) as error:
        # 技术异常只保留类别，契约错误仅包含本地定义的提示。
        logging.error(
            "检查失败，%s", error if isinstance(error, ContractError) else type(error).__name__
        )
        return 1
    logging.info("仓库列表检查通过，共 %d 条", total)
    return 0


if __name__ == "__main__":
    # 命令行负责日志和退出码，作为模块导入时不发起网络请求。
    logging.basicConfig(level=logging.INFO)
    raise SystemExit(main())
