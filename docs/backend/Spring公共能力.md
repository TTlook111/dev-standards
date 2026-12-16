# Spring 公共能力

面向采用 Spring MVC 的 Java 项目。先搜索下表中的类型及等价实现，跟踪一个成功请求和一个失败请求到客户端。已有相同职责时直接复用。新工程随首个真实接口建立必要能力，按[接口与事件契约](../architecture/接口与事件契约.md)统一可观察结果。

## 一个接口从哪里返回

| 位置 | 维护什么 | 使用方式 |
| --- | --- | --- |
| `common.result.Result<T>` | `int code`、`String message`、`T data` | `success(T data)` 返回 200、success 和数据。`fail(int code, String message)` 的 data 为 null |
| `common.exception.ErrorCode` | 业务码、对应 HTTP 状态 | 集中定义稳定枚举，边界使用显式映射，业务方法不散写数字 |
| `CommonException extends RuntimeException` | 业务码、HTTP 状态、可公开说明及原始 cause | 默认系统失败对应 500001 和 HTTP 500。保留内部原因，外部说明单独构造 |
| `BizIllegalException extends CommonException` | 可预期的业务拒绝 | 复用 `invalid(message)`、`denied()`、`missing()`、`conflict()`、`state(message)` 分别表达校验、拒绝、缺失、版本与状态问题 |
| `FieldValidationException extends BizIllegalException` | 需要定位的业务字段错误 | 保存字段明细的防御性副本，统一转换为 `ErrorVO.fieldErrors` |
| `GlobalExceptionHandler` | MVC 异常到 HTTP 与 JSON 的映射 | `@RestControllerAdvice` 集中处理，按异常类型区分响应 |
| `ApiErrorWriter` | 过滤链里无法进入 MVC 的认证与拒绝错误 | 设置 HTTP 状态、JSON 编码及缓存约束，复用同一错误结构和序列化配置 |
| `PageQuery / PageVO<T>` | 请求参数归一和分页视图 | 见[持久化与分页](持久化与分页.md) |

以“编辑仓库”为例，Controller 绑定路径 ID 与 `@Valid` 请求 DTO，Service 校验访问范围和业务状态，Mapper 按 ID、范围和版本条件更新。Service 返回 `WarehouseVO`，Controller 返回 `Result.success(warehouse)`。创建和异步受理再由 HTTP 层设置 201 或 202，保持正文成功码 200。

业务层遇到版本不符抛 `BizIllegalException.conflict()`。处理器将 `error.getStatus()` 交给 HTTP 响应，将 `error.getCode()` 和安全说明交给 `Result.fail`。客户端收到 HTTP 409 与 409001，重读原记录并保留编辑草稿。不要在 Service 捕获异常并返回失败对象，导致外层误判完成或事务正常提交。

### 同一条请求的两种失败

| 检查点 | 名称为空 | 读取后被其他人修改 |
| --- | --- | --- |
| 首次发现 | 请求 DTO 绑定校验 | Service 核对版本或条件更新失败后复查 |
| 转换入口 | `MethodArgumentNotValidException` | `BizIllegalException.conflict()` |
| HTTP 与业务码 | 400 / 400001 | 409 / 409001 |
| 失败载荷 | `data.fieldErrors[0].field` 为 `name` | 无明细时 `data=null` |
| 前端行为 | 名称字段就近提示并聚焦 | 提示重新读取，原输入仍供核对 |
| 事务断言 | 未进入写操作 | 未覆盖其他人的提交，没有成功审计 |

## 异常如何分流

| 触发点 | 处理与核对 |
| --- | --- |
| 缺必要请求头、缺上传部分、类型不符、JSON 无法读取 | 按输入错误返回 400，提示可修正的字段或格式。内部编程错误不能笼统归咎于用户 |
| `MethodArgumentNotValidException` 或业务字段校验未过 | 提取公开字段路径、字段错误码及安全提示，构造携带 `ErrorVO` 的 `Result<ErrorVO>`。普通 `fail` 会丢明细。禁止序列化 `rejectedValue` |
| 表单包含跨字段约束 | 能定位的错误放到对应字段，不能定位的保留表单级说明。字段不在当前页时仍给出可见反馈 |
| `CommonException` 及业务子类 | 由具体异常确定状态和业务码。仅安全的消息可以直接交付，不能把底层异常消息当成用户提示 |
| 唯一约束冲突 | 先于一般数据访问异常处理，按已知业务约束返回 409。未知约束不暴露表名、键值，保留受控诊断 |
| 存储等必要依赖不可用 | 已确认的可用性故障映射 503。区分 SQL 缺陷、数据冲突和短暂故障，保留 traceId 与安全异常类型 |
| 错误方法、缺失资源、超限上传 | 保留 405、404、413。同步核对代理、容器和应用在哪一层拒绝，避免前端把非 JSON 响应当成功 |
| 未预期异常 | 在最终边界记录一次必要上下文与受控堆栈，返回 500 和通用提示 |
| 已写出文件或流、异步连接断开 | 结束写出并释放资源。允许时上抛具体 IOException，不向同一响应补第二份 JSON。区分客户端正常离开与服务端故障 |

**捕获前先判断能做什么。** 能恢复、补偿、转换契约才捕获具体异常。资源用 try-with-resources，线程上下文用 finally 清理。保留有意义的 `throws IOException`，避免层层 `throws Exception`、原样重抛再打印、吞异常后返回空集合。未知错误只在最终兜底处统一处理。

## 公共转换能力

| 先找已有的类型 | 适用范围 | 审查时追问 |
| --- | --- | --- |
| `Ids` 或等价转换 | 外部十进制 ID、可空 ID、内部整数到外部字符串 | 必填和可选是否区分，格式合法但超过长整型范围时是否按参数错误处理 |
| `Times` 或项目时间工具 | 持久化时间到接口时刻 | 数据库值是否确实使用约定时区，业务日期是否被误当成 UTC 时刻 |
| `TextSearch` | 名称规范键、分词和字面匹配 | 写入与搜索是否使用相同规则，LIKE 的百分号、下划线与转义符是否当普通字符，查询和计数是否共用条件 |
| `JsonCodec` | 按已声明类型读写 JSON | 是否沿用统一映射器，未知字段、布尔属性、日期和嵌套集合是否按契约处理 |

这些是查找同等职责实现的线索。标准库或框架已能完整表达的转换无需再包装。不要将具体模块的名称唯一性、授权判断或状态机塞进通用工具。

## 身份、会话与过滤链

- 采用 Spring Security 时，`UserContext.current()` 从 `SecurityContextHolder` 读取并检查可信主体，`getUser()` 只返回需要的用户标识。缺失身份直接拒绝。请求体的用户编号可以是操作目标，不能充当操作者。
- 登录会话、业务会话和后台任务分开管理。采用 Spring Session Redis 时浏览器仅持有受控会话 Cookie。登录成功更新会话标识，登录、退出、修改请求按框架集成 CSRF，认证变化后更新令牌。必要身份依据不可用时停止放行。
- 接入认证入口和访问拒绝处理器。过滤链失败与 Controller 失败呈现同一契约。优先同源，跨域按实际来源、方法和请求头配置，核对预检与认证顺序。普通 MVC 扩展保留 Boot 自动配置。
- 每次请求恢复并清理身份，跨线程用框架上下文委托或显式传必要信息，执行完恢复原值。线程池不能依赖可继承 ThreadLocal。后台任务根据可信关联重新查归属和当前权限，不保存浏览器 Cookie 或完整 SecurityContext。
- 内部服务身份单独验证。采用服务 JWT 时限定签发方、接收方、算法、有效期和预置信任密钥。服务身份只允许对应内部接口，仍要核对业务归属和执行代次。凭据不放在 URL 中。

涉及权限声明、共用入口或审批时，同时检查[权限与审批](../architecture/权限与审批.md)。例如采用 `@RequirePermission` 时，固定动作声明具体权限，多个获准入口可共享的只读候选声明允许的任一权限，预览等动态动作按实际提案选择策略。区分“全部需要”和“满足其一”，用真实注册的 MVC 映射核对代理是否生效。

## 日志与审计

使用 `@Slf4j` 与 `{}` 参数化日志。需要堆栈时将异常作为最后一个参数。DEBUG 留必要分支诊断，INFO 记关键动作与结果，WARN 记需关注的重试或降级，ERROR 记未恢复故障。预期校验拒绝无需逐条告警。

同一失败只在负责处理的边界记录一次。记录操作、traceId、必要业务标识、错误类型与耗时。SQL 异常可能包含参数，先核对可披露范围。禁止打印整包 DTO、Cookie、令牌、密码或完整响应。关键审计与业务变更一致提交，记录真实操作者、变更、结果与时间。技术日志不能代替业务审计。

## 验收

从真实 HTTP 边界断言状态、响应头、业务码和正文。覆盖必填字段为空、非法 JSON、无身份、已登录但无权限、同名冲突、同版本并发、依赖不可用和未知异常。再检查敏感原值没有出现在响应和日志中，线程池复用后身份隔离，失败事务没有留下半次变更。只测 Controller 方法无法验证过滤链和序列化。

框架用法核对 [Spring MVC 异常处理](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/ann-exceptionhandler.html)、[Spring Security 认证上下文](https://docs.spring.io/spring-security/reference/servlet/authentication/architecture.html) 与 [CSRF](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html)。
