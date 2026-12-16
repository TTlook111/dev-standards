# 自动检查配置

按技术栈选用。下面的文件用于合并到目标工程，保留已有脚本、构建参数、测试环境和更严格的规则。先核实依赖版本及实际源码目录，再按[工程规范](../docs/engineering/代码风格与项目组织规范.md)验收。不要把整个 configs 目录当成可运行的应用。

## 选择文件

| 工程 | 合并位置 | 负责的检查 |
| --- | --- | --- |
| React + TypeScript | [ESLint](frontend/eslint.config.mjs)、[Prettier](frontend/.prettierrc.json) 放前端根目录，[脚本与依赖片段](frontend/package.fragment.json) 并入 package.json 的 scripts 和 devDependencies | Hook 依赖、共享层反向导入、未使用变量、排版、Vitest 行覆盖率 |
| Java + Maven | [插件片段](java/plugins.xml) 内的 plugin 并入 pom.xml 的 build/plugins。仅在生成构造器需复制限定符时选用 [lombok.config](java/lombok.config) | Spotless 排版与导入、限定符保留、Surefire 测试、JaCoCo 行覆盖率 |
| Python | 将 [TOML 片段](python/pyproject.fragment.toml) 合并到 pyproject.toml，已有 dev 组只补缺失依赖 | Ruff 静态与格式检查、pytest 测试、coverage.py 行覆盖率 |
| 开发前与提交前 | 将 [check-project.ps1](check-project.ps1) 和 [check-coverage.ps1](check-coverage.ps1) 一起放到目标仓库 tools 目录 | 按工程清单选择检查，遇错停止，按本轮报告的整数行数核验 90% |

## 两个检查时点

从目标仓库根目录运行。每次指定一个可信工程，替换为实际目录。下面以采用本模板的 Maven 后端为例。

```powershell
pwsh -File tools/check-project.ps1 -Project backend -Phase Before
pwsh -File tools/check-project.ps1 -Project backend -Phase After
```

- **Before** 只读识别工程。前端核对并展示已有 check 命令，Java 检查资源位置及 Mapper XML 与同名接口的对应关系，Python 核对 uv.lock。根据[任务检查表](../docs/engineering/开发与交付检查.md)选定适用反例。预检不会运行测试。
- **After** 执行下文的完整检查，前端需先按锁文件安装依赖。任何原生命令失败立即停止。Java 额外核对构建类路径不含本机配置或模板。检查报告必须在本轮开始后写入。脚本不能证明被测目录完整或替代真实浏览器验收。
- **接入范围** 适用于每个目录仅有一个受支持清单、使用下列命令和默认报告路径的工程。多模块项目逐个指定生产模块。其他布局、已存在的工作流和更严格的门槛按项目实际情况接入。不要为通过检查补空文件。

Java 资源检查针对 `src/main/resources` 根目录 SQL 和 `*Mapper.xml` 文件，保留迁移工具目录。它不从 Java 方法名猜测是否应有 XML。使用专用 XML 的业务方法需要在真实框架测试中断言映射来源，示例见 [WarehouseTest](../examples/warehouse/backend/src/test/java/com/example/warehouse/WarehouseTest.java)。前端从实际页面测试列宽、长文本及焦点，示例见[仓库页面测试](../examples/warehouse/frontend/tests/warehouse.test.tsx)。

以下示例按各端位于仓库一级子目录、检查脚本位于仓库根目录下的 tools 编写。单工程按实际路径调整。每条命令失败时停止并返回失败状态，不能用下一条成功命令掩盖失败。原生门槛用于日常反馈，提交验收还应核实本轮确实生成了报告。没有 PowerShell 7 的 CI 可用现有报告检查能力执行相同的整数判定。

## 前端

保留项目原有 Vite / Vitest 插件、测试环境和初始化文件。片段中的版本来自使用 Node 24 的隔离样例。已有工程先核实兼容性，只补缺失的依赖。Vitest 与覆盖率提供方选相同版本。首次合并依赖后用 npm install 更新锁文件，后续检查使用 npm ci。

默认生产代码位于 src，使用 ts 和 tsx。混合 JS 工程要扩展覆盖率和静态检查范围。按目录调整 shared、modules 和别名限制，核对测试辅助文件确实不属于生产代码。合并脚本时保留现有类型检查和生产构建。

```powershell
npm ci
npm run check
pwsh -File ../tools/check-coverage.ps1 Vitest coverage/coverage-summary.json
```

check 依次执行 lint、format:check 和 test:coverage。只跑普通测试无法证明满足门槛。设置参考 [Vitest 覆盖率](https://vitest.dev/config/coverage) 和 [ESLint 导入限制](https://eslint.org/docs/latest/rules/no-restricted-imports)。

## Java

插件示例按 JDK 17、Maven 与已有测试依赖设计。不要在父工程和子工程重复注册同一执行项。只给含生产代码的模块启用。保留现有 JVM 参数和 JaCoCo 的延迟参数，使用分叉测试进程。已接入 Failsafe 的项目核对集成测试执行顺序与执行数据归属，保留原先的集成测试。

```powershell
./mvnw.cmd clean verify
pwsh -File ../tools/check-coverage.ps1 JaCoCo target/site/jacoco/jacoco.xml
```

有 Maven Wrapper 的 Unix 工程改用 ./mvnw，没有 Wrapper 的工程使用项目规定的 Maven。先清理历史覆盖数据。逐模块检查报告，不能把父工程构建成功或跳过插桩当作已达标。需要调整格式时单独运行 spotless:apply 并审查差异。参考 [JaCoCo 参数注入](https://www.jacoco.org/jacoco/trunk/doc/prepare-agent-mojo.html)、[覆盖率规则](https://www.jacoco.org/jacoco/trunk/doc/check-mojo.html) 和 [Surefire 测试配置](https://maven.apache.org/surefire/maven-surefire-plugin/test-mojo.html)。

## Python

示例采用 src 布局，测试位于 tests。平铺布局改为实际生产包目录，核对未导入模块也能出现在报告中。合并开发依赖后先更新并提交 uv.lock，按项目支持的 Python 版本运行。

```powershell
uv run --locked ruff check src tests
uv run --locked ruff format --check src tests
uv run --locked coverage run -m pytest
uv run --locked coverage json -o coverage.json
pwsh -File ../tools/check-coverage.ps1 Python coverage.json
```

这里采用纯行覆盖率。已统计分支的工程保留原检查，另用报告中的 covered_lines 和 num_statements 判断行覆盖率，避免把综合百分比当行覆盖率。参考 [Ruff 配置](https://docs.astral.sh/ruff/configuration/) 和 [coverage.py 配置](https://coverage.readthedocs.io/en/latest/config.html)。

## 接入后怎样核对

- 在临时工程中让 9 行可执行代码全部命中，再放入 1 行未引用的生产代码。报告应为 9/10，恰好通过。给未引用文件再加 1 行，测试仍通过，但 9/11 必须使覆盖率检查失败。
- 让共享层反向引用业务模块、Java 留下无用导入、Python 引入未使用模块。相关检查应分别失败。修正后重跑。
- 确认未发现测试、报告不存在、可执行行数为零、误指向旧报告时不能通过验收。脚本只验证报告计数，本轮产物归属及生产目录范围由构建流程核对。
- 在项目概况写明最终命令和实际报告位置。报告、执行数据和本机缓存按目标仓库约定忽略。

## 模板验证范围

隔离样例使用 Vitest 5.1.0、JaCoCo 0.8.14 和 Python 3.13 环境中的 coverage.py 7.18.0、pytest 9.0.3。三个工程分别验证了 9/10 放行和 9/11 拦截。另用 ESLint 检查共享层反向导入、Spotless 检查 Java 格式、Ruff 0.17.5 检查未使用导入和格式。样例复用了本机依赖。目标项目仍需验证自身的依赖安装、源码范围和实际构建。
