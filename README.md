# Dev Standards

个人开发规范与项目初始化模板。从 DataOcean 的工程实践中提炼通用约定，供新项目直接复用。业务规则、技术选型和运行环境由各项目自己维护。

需要可运行的参考实现时，从[仓库管理示例](examples/warehouse/README.md)进入。示例包含 Java 公共返回与异常、Mapper XML、React 管理列表与表单，以及可选的 Python 只读检查。仅复用规范时无需复制示例工程。

## 带到新项目

1. 把 [.gitignore](.gitignore)、[AGENTS.md](AGENTS.md)、[CLAUDE.md](CLAUDE.md) 和 [docs/](docs/README.md) 复制到项目根目录。保留目标项目的 README 和 Git 历史。遇到同名文件，先比较再合并，保留原有项目约束。
2. 先填 [项目概况](docs/项目概况.md)。项目刚创建时写清目标和已定范围即可。已有代码时补上真实路径、启动与验证方式。
3. 按下表选择要保留的专题。裁剪时同步更新文档导航、AGENTS.md、项目概况和保留文档中的引用。技术栈未定时可以保留，按任务选读。
4. 从两个入口分别走到项目概况和本次任务所需的规则。核对相对链接、工作目录和命令，确保在新仓库里能独立使用。
5. 按[自动检查配置](configs/README.md)合并各端配置，将 `configs/check-project.ps1` 和 `configs/check-coverage.ps1` 一起复制到目标仓库的 `tools/`。已有等效检查时保留现有入口。在项目概况中登记实际命令和报告路径。

使用整个仓库作为起点时，将这份 README 换成新项目介绍。后续改进通用规则时，按需合并到已有项目，保留各自的项目概况和业务文档。

## 开发和交付怎么检查

[开发与交付检查](docs/engineering/开发与交付检查.md)列出不同任务要查的实现和应复现的反例。以本仓库的前端示例为例，先预检，再在开发完成、依赖安装后执行完整检查。

```powershell
pwsh -File configs/check-project.ps1 -Project examples/warehouse/frontend -Phase Before
pwsh -File configs/check-project.ps1 -Project examples/warehouse/frontend -Phase After
```

Java 和 Python 分别将工程目录换为 `examples/warehouse/backend` 和 `examples/warehouse/probe`。每个工程独立检查行覆盖率至少 90%。接入新项目后，将脚本路径换成 `tools/check-project.ps1`。检查按命令执行，不会修改本机 Git hooks 或自动提交。

## 哪些文件随项目提交

根目录的 [.gitignore](.gitignore) 同时供模板仓库和新项目使用。按实际目录合并对应技术栈的规则。本机资料放在 `.local/`，临时检查结果放在 `output/`。保留依赖锁文件、Maven Wrapper、共享配置、脱敏示例和正式文档。需要随项目提交的环境配置按具体路径单独放行。

合并后用 `git status --short --untracked-files=all` 检查新增文件，用 `git check-ignore -v --no-index -- 文件路径` 定位具体规则。已跟踪的文件需单独核对。[Git 忽略规则](https://git-scm.com/docs/gitignore)

## 按项目选择

| 适用范围 | 先看哪里 |
| --- | --- |
| 所有项目 | [协作入口](AGENTS.md)、[项目概况](docs/项目概况.md)、[渐进式文档导航](docs/README.md)、[工程规范与最佳实践](docs/engineering/代码风格与项目组织规范.md) |
| 与其他系统交换数据 | [接口与事件契约](docs/architecture/接口与事件契约.md)，包括 Result、错误码、分页、幂等和 SSE |
| 按业务需要选用 | [权限与审批](docs/architecture/权限与审批.md)、[统计与下钻](docs/architecture/统计与下钻.md)、[文件与附件](docs/architecture/文件与附件.md) |
| 前端 | [设计与开发](docs/frontend/设计与开发.md)、[交互与验收](docs/frontend/交互与验收.md)、[桌面后台尺度](docs/frontend/界面规范.md) |
| Java | [代码与对象复用](docs/backend/Java编码规范.md)、[Spring 公共能力](docs/backend/Spring公共能力.md)、[持久化与分页](docs/backend/持久化与分页.md) |
| Python | [服务与任务](docs/backend/Python编码规范.md)、[模型适配与工作流](docs/backend/模型适配与工作流.md) |

例如纯前端项目仍应保留所消费的接口契约，可移除 Java 与 Python 专题。普通 Python 服务可单独移除模型专题及其入口。示例中的类名、控件和数值是可复用的项目约定，实际实现先查目标工程，不预建整套框架。

## 交给 Codex 或 Claude Code 初始化

复制模板后，在目标项目中发送下面这段话。

> 按 AGENTS.md 和 docs/README.md 初始化本项目的开发规范。先检查目录、依赖清单、已有文档和脚本，把能核实的项目事实填进 docs/项目概况.md。保留已有约束，合并重复内容，只移除明确不适用的模板条目和对应模板文件。未确定的选择列为待确认，不生成业务代码或空目录。如果能访问 dev-standards 的 configs，按实际技术栈合并自动检查配置，保留更严格的要求，验证每端行覆盖率至少 90%。同步修正所有保留文件里的引用，从两个入口检查能否找到适用的规则，核对可运行的验证命令，告诉我改了什么、验证了什么，还有哪些信息需要我决定。

## 规范从哪里来

当前模板参照 DataOcean 的 `e1bc7754`。以下均为参考仓库内的相对路径，便于后续对照。新项目使用模板时不依赖该仓库。

| 主题 | 参考文档 | 核对的实现或配置 |
| --- | --- | --- |
| 协作、工程与渐进式文档 | `AGENTS.md`、`CLAUDE.md`、`docs/README.md`、`docs/engineering/` | `frontend/package.json`、`backend/pom.xml`、`python-service/pyproject.toml` 与 `uv.lock` |
| 视觉、控件与交互 | `docs/frontend/` 下的 README、设计约定、界面规范、交互规则、验收 | `frontend/src/shared/` 下的 RecordTable、useAppliedFilters、api、formErrors |
| Java 公共能力与分页 | `docs/backend/编码规范.md`、数据模型设计、运行与验收 | `common/` 下的 Result、ErrorCode、异常体系、PageQuery、PageVO、TextSearch、UserContext，以及 MybatisConfig、ApiErrorWriter |
| 跨端行为 | `docs/architecture/` 下的接口与事件契约、认证与身份上下文、调用与任务协议、安全执行与审计 | AccountController、GlobalExceptionHandler 与前端 api 的请求响应路径 |
| Python 与模型 | `docs/backend/Python编码规范.md`、存储与会话状态、知识版本与索引一致性 | `python-service/src/dataocean_ai/` 下的 adapters、query/journal 与相关图入口 |
| 表单、导航和契约回归 | `docs/frontend/pages/` 下的人员、资料、知识和反馈专题 | IntegerField、optionPages、CellTooltip、workspaceParent、AccountPage.test.tsx、IdentityContractTest、ReviewBoundaryTest |
| 角色、审批和统计 | `docs/backend/` 下的 iam、access、各模块运营统计和 `docs/frontend/pages/dashboard.md` | MethodPermissionConfiguration、OverviewRefresh 和权限相关测试 |
| 附件与版本 | `docs/backend/datasource/接口.md` 的企业业务说明部分 | BusinessNoteServiceImpl、NoteAttachmentCleanup |
| 工程约束与资源复用 | `tools/acceptance/README.md`、`backend/lombok.config` 和前端 ESLint 配置 | QueryCorpus、test_query_journal.py、test_model_connection.py |

保留跨项目可复用的行为、取舍与验收方法。具体角色、业务审批条件、部署地址、凭据、固定版本和历史验收结果留在来源项目。新项目遇到类似场景，先找其自身的权威依据。

## 维护模板

通用做法写入对应规范，项目专属事实留在项目中。新增规则时写清触发条件、具体动作和验证办法。能用一条已有规则说清的内容，直接修订原文。
