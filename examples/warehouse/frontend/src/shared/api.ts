/**
 * 服务端返回的实际页，页码可能因删除而被校正。
 */
export interface Page<T> {
  /**
   * 已过滤的当前页记录。
   */
  items: T[];
  /**
   * 同条件总数。
   */
  total: number;
  /**
   * 实际页码，从一开始。
   */
  pageNum: number;
  /**
   * 实际页大小。
   */
  pageSize: number;
}

/**
 * 仅展示服务端允许披露的字段和提示。
 */
interface FieldError {
  /**
   * 对应表单字段。
   */
  field: string;
  /**
   * 可修正的原因。
   */
  message: string;
}

/**
 * 将业务拒绝与无法确认的网络结果分开。
 */
export class ApiError extends Error {
  /**
   * 保留业务码供调用方决定如何恢复。
   */
  constructor(
    readonly code: number,
    message: string,
    readonly fields: FieldError[] = [],
  ) {
    super(message);
  }
}

/**
 * 普通 JSON 入口。写入响应丢失时交给用户核实，不自动重发。
 */
export async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  try {
    // 调用方可以取消过时查询，每次请求仍有独立超时。
    const timeout = AbortSignal.timeout(15000);
    const response = await fetch(url, {
      ...options,
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });
    const result = await response.json();
    // 协议错误或业务失败都不能进入成功分支。
    if (!response.ok || result.code !== 200) {
      throw new ApiError(result.code, result.message || '请求未完成', result.data?.fieldErrors);
    }
    return result.data;
  } catch (error) {
    // 业务错误保留字段提示，传输错误不展示内部细节。
    if (error instanceof ApiError) throw error;
    throw new Error(options.method ? '提交结果未知，请刷新列表核实' : '读取失败，请检查连接后重试');
  }
}
