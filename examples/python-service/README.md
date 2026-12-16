# FastAPI 库存汇总服务

一个可独立启动的 Python 工程。客户端提交一批库存数量，API 将任务和命令号写入 SQLite，Worker 在独立进程汇总，客户端按任务 ID 读取合计。无需启动仓库管理示例、Java、Redis 或外部数据库。

## 跑通一次任务

需要 uv 和 Python 3.13。两个 PowerShell 7 终端都从本目录开始。以下步骤使用本机合成数据和随机令牌，不会覆盖已有的 .env。

**终端一，安装依赖并准备请求**

```powershell
uv sync --locked
if (Test-Path -LiteralPath .env) { throw '已有 .env，请沿用其中的客户端配置。' }
$token = uv run --locked python -c "import secrets; print(secrets.token_hex(32))"
$clients = @{ demo = $token } | ConvertTo-Json -Compress
"INVENTORY_CLIENTS=$clients" | Out-File -FilePath .env -Encoding utf8NoBOM -NoClobber
```

**终端二，启动 HTTP 服务**

```powershell
uv run --locked python -m inventory.api
```

默认监听本机 18192。健康检查仅反映 API 进程存活。启动后可查看 [OpenAPI 交互文档](http://127.0.0.1:18192/docs)。

**回到终端一，提交、消费、查询**

```powershell
$api = 'http://127.0.0.1:18192/api/tasks'
$auth = @{ Authorization = "Bearer $token" }
$headers = $auth + @{ 'Idempotency-Key' = [guid]::NewGuid().ToString() }
$body = @{ quantities = @(10, 0, 32) } | ConvertTo-Json
$job = Invoke-RestMethod -Method Post -Uri $api -Headers $headers -ContentType 'application/json' -Body $body
$job.data
uv run --locked python -m inventory.worker --once
(Invoke-RestMethod -Uri "$api/$($job.data.id)" -Headers $auth).data
```

使用新库且没有其他 Worker 时，首次提交返回 HTTP 202、业务码 200 和 QUEUED。执行一次后，原任务应变为 SUCCEEDED，total 为 42。`--once` 只消费最早的一条待办。持续消费时另开终端运行 `uv run --locked python -m inventory.worker`。

在同一终端复用原 headers 和正文可取回原任务。若提交的是新业务请求，请生成新的命令号。切换终端后，沿用同一个 .env，在发请求的终端用以下命令读取本机 demo 凭据，避免直接输出令牌。

```powershell
$token = uv run --locked python -c "from inventory.config import ApiSettings; print(ApiSettings().clients['demo'].get_secret_value())"
```

## 复用位置

| 位置 | 负责的内容 |
| --- | --- |
| [config.py](src/inventory/config.py)、[.env.example](.env.example) | 从环境变量和本地文件加载配置。API 校验令牌，Worker 只需要数据库和日志配置 |
| [contracts.py](src/inventory/contracts.py) | 通用 Result、字段错误、严格输入、公开任务视图及业务异常 |
| [api.py](src/inventory/api.py) | 应用工厂、生命周期、Bearer 身份、统一异常、追踪号与受控日志 |
| [store.py](src/inventory/store.py)、[schema.sql](src/inventory/sql/schema.sql) | 同一事务完成命令去重、容量检查和任务登记。查询限定所属客户端 |
| [worker.py](src/inventory/worker.py) | 独立进程读取持久队列，处理成功或异常输入，提交结果 |
| [test_inventory.py](tests/test_inventory.py) | 隔离数据库与合成身份，验证越权拒绝、并发、重启、错误映射和日志保护 |

## 配置和边界

| 环境变量 | 约定 |
| --- | --- |
| INVENTORY_CLIENTS | API 必填，JSON 对象将稳定的客户端编号映射到互不重复的随机令牌。每个令牌至少 32 位 ASCII 字母或数字。示例文件中的空对象必须替换 |
| INVENTORY_DATABASE | 默认 `.local/tasks.sqlite3`，两个进程必须使用同一本机文件。工作目录不同时指定相同绝对路径 |
| INVENTORY_LOG_LEVEL | INFO、WARNING 或 ERROR，默认 INFO。日志用 traceId 关联请求、taskId 关联执行 |
| INVENTORY_PENDING_LIMIT | 单个客户端待处理上限，默认 100。满额时仍可查询同键已受理请求 |

输入为 1 至 1000 个整数，每项范围为 0 至 1000000。校验拒绝返回 400，身份无效返回 401，其他主体的任务与不存在的任务统一返回 404。同键异内容返回 409，超过容量返回 429。存储操作故障和未预期故障分别返回 503 与 500。

本例适用于单机短计算。写事务期间只处理有界加法，进程在提交前退出时任务仍可领取。旧输入无法校验时单独标为 FAILED。长时间运行、外部扣款或模型调用应拆分领取和执行，按业务增加租约、幂等回执及结果核实。不能把外部操作放在数据库锁内。

示例客户端映射仅供本地演示。切换凭据后重启 API，保持客户端编号稳定。真实部署需要接入项目身份与密钥管理、传输保护、数据留存和容量策略。样例库保留任务及其原始数量，不应写入真实敏感资料。

## 检查与打包

从工程目录运行。自动测试使用临时库，无需连接已启动的服务。

```powershell
uv run --locked ruff check src tests
uv run --locked ruff format --check src tests
uv run --locked coverage run -m pytest
uv run --locked coverage report
uv build --wheel
```

从规范仓库根目录也可运行 `pwsh -File configs/check-project.ps1 -Project examples/python-service -Phase After`。检查行覆盖率至少 90%。交付前单独核对 wheel 含 SQL、不含 .env 和数据库，再用真实进程走一遍上面的命令。

参考 [FastAPI 生命周期](https://fastapi.tiangolo.com/advanced/events/)、[错误处理](https://fastapi.tiangolo.com/tutorial/handling-errors/)、[Pydantic Settings](https://docs.pydantic.dev/latest/concepts/pydantic_settings/) 与 [SQLite 事务](https://docs.python.org/3.13/library/sqlite3.html)。
