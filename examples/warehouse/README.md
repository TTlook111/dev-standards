# 仓库管理示例

以一张仓库档案表演示创建、分页查询、修改和删除。前端通过同源代理访问 Java，Python 命令只做可选的只读检查。三者没有对其他项目的路径依赖。

## 本地启动

需要 JDK 17、Maven 3.9 和兼容 Vite 的 Node.js，示例在 Node 24 上验证。以下命令从本目录开始，使用两个终端。

**后端**

```sh
cd backend
mvn clean verify
java -jar target/warehouse-1.0.0.jar
```

**前端**

```sh
cd frontend
npm ci
npm run check
npm run dev
```

打开 [仓库管理](http://127.0.0.1:15191/)。后端默认监听本机 18191。示例只绑定回环地址，未提供登录、权限或生产环境迁移。H2 内存库随进程销毁，重启恢复 12 条合成记录。不要直接用于公网部署。

**可选联调检查**

安装 uv 和 Python 3.13 后，在后端运行期间执行。应用代码只使用标准库。端口不同时设置 WAREHOUSE_PORT。

```sh
cd probe
uv run --locked ruff check src tests
uv run --locked ruff format --check src tests
uv run --locked coverage run -m pytest
uv run --locked coverage report
uv run --locked python src/probe.py
```

## 代码从哪里看

| 任务 | 实际入口 | 复用边界 |
| --- | --- | --- |
| 返回与异常 | [Result](backend/src/main/java/com/example/warehouse/common/Result.java)、[GlobalExceptionHandler](backend/src/main/java/com/example/warehouse/common/GlobalExceptionHandler.java) | common 包集中维护响应、字段错误和异常。接入已有项目时先比对错误码和调用方 |
| 分页 | [PageQuery](backend/src/main/java/com/example/warehouse/common/PageQuery.java)、[PageVO](backend/src/main/java/com/example/warehouse/common/PageVO.java)、[MybatisConfig](backend/src/main/java/com/example/warehouse/infrastructure/MybatisConfig.java) | 示例的分页插件指定 H2，使用其他数据库时核对方言与分页行为 |
| 业务写入 | [Controller](backend/src/main/java/com/example/warehouse/module/warehouse/controller/WarehouseController.java)、[ServiceImpl](backend/src/main/java/com/example/warehouse/module/warehouse/service/impl/WarehouseServiceImpl.java) | 业务编码唯一。完整更新与删除都带 expectedVersion，冲突返回 HTTP 409 且不自动覆盖 |
| 列表查询 | [Mapper 接口](backend/src/main/java/com/example/warehouse/module/warehouse/mapper/WarehouseMapper.java)、[Mapper XML](backend/src/main/resources/mapper/warehouse/WarehouseMapper.xml) | XML 维护跨字段字面匹配和稳定排序。普通读写复用 BaseMapper |
| 初始化 | [建表](backend/src/main/resources/sql/schema.sql)、[样例记录](backend/src/main/resources/sql/data.sql) | 初始化只在开发环境对内嵌数据库生效。正式迁移使用目标项目的既有工具 |
| 请求和表单 | [api.ts](frontend/src/shared/api.ts)、[form.ts](frontend/src/shared/form.ts) | 普通 JSON、字段映射与离开确认。接入目标工程时保留其认证和提交核实机制 |
| 自适应列表 | [RecordTable](frontend/src/shared/RecordTable.tsx)、[CellTooltip](frontend/src/shared/CellTooltip.tsx)、[样式](frontend/src/styles.css) | 操作列按动作留宽，数据列按保底宽度分配余量。实际溢出才提供悬停与聚焦全文 |
| 页面与联调 | [仓库页面](frontend/src/modules/warehouse/WarehousePage.tsx)、[只读检查](probe/src/probe.py) | 页面管理业务字段和当前查询。检查命令区分配置、传输与响应错误，不打印业务正文 |

## 环境配置

[application.yml](backend/src/main/resources/application.yml) 放通用设置，默认启用 [dev](backend/src/main/resources/application-dev.yml)。直接运行无需私有配置。需要覆盖时将[本机配置示例](backend/src/main/resources/application-local.example.yml)复制到 `backend/application-local.yml`，从 backend 目录运行下面的命令。

```sh
java -jar target/warehouse-1.0.0.jar --spring.profiles.active=dev,local
```

本机配置不能提交，样例文件不随 JAR 打包。若调整服务端口，同步修改 [Vite 代理](frontend/vite.config.ts)。当前示例使用单构造器注入，没有依赖额外的 lombok.config。

## 验收路径

1. 搜索 `wh-11` 并选择停用，应只剩 WH-111。重置后恢复完整列表。缩窄窗口，确认长名称省略、悬停和聚焦显示全文，短名称不弹提示。
2. 新增编码已存在的仓库，应在编码框提示。换成新编码提交，编辑名称，取消时确认继续编辑或放弃。
3. 在两个标签页打开同一行编辑。先在一个标签页保存，再从另一个提交旧版本，应保留原输入并提示核对。重新打开看到最新数据。
4. 删除需确认。末页记录消失时返回最后有效页。刷新页面验证结果，重启后端恢复样例数据。

回归用例见 [Java HTTP 测试](backend/src/test/java/com/example/warehouse/WarehouseTest.java)、[前端交互测试](frontend/tests/warehouse.test.tsx)和 [Python 检查测试](probe/tests/test_probe.py)。三端分别要求行覆盖率至少 90%。
