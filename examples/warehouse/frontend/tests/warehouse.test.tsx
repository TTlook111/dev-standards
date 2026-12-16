import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import { afterEach, expect, it, vi } from 'vitest';
import WarehousePage from '../src/modules/warehouse/WarehousePage';
import { api, ApiError } from '../src/shared/api';
import { showFormError } from '../src/shared/form';
import { CellTooltip } from '../src/shared/CellTooltip';
import type { FormInstance } from 'antd';

// 固定一个有版本的仓库，验证读写路径使用原编号。
const row = { id: '8', name: '东区仓', code: 'EAST', enabled: true, version: 3 };
const page = { items: [row], pageNum: 1, pageSize: 10, total: 11 };
const request = vi.fn();

/**
 * 使用公共响应契约，接口失败时保留业务码。
 */
function reply(data: unknown, code = 200) {
  return new Response(
    JSON.stringify({ code, message: code === 200 ? 'success' : '请重新核对', data }),
    { status: code === 200 ? 200 : 409 },
  );
}

/**
 * 在组件附近接入真实表单和弹窗提供者。
 */
function openPage() {
  vi.stubGlobal('fetch', request);
  render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <WarehousePage />
      </App>
    </ConfigProvider>,
  );
}

/**
 * 清除跨场景请求与未消费的模拟结果。
 */
afterEach(() => {
  request.mockReset();
  vi.unstubAllGlobals();
});

/**
 * 模拟查询、清空和分页，断言只使用当前已应用条件。
 */
it('失败后重试，再查空结果和清空', async () => {
  request.mockRejectedValueOnce(new Error()).mockImplementation(() => reply(page));
  openPage();
  fireEvent.click(await screen.findByText('重新加载'));
  await screen.findByText('东区仓');
  fireEvent.change(screen.getByLabelText('仓库名称或编码'), { target: { value: '不匹配' } });
  request.mockResolvedValueOnce(reply({ ...page, items: [], total: 0 }));
  fireEvent.click(screen.getByText(/查\s*询/));
  fireEvent.click(await screen.findByText('清空条件'));
  await screen.findByText('东区仓');
  expect(request.mock.calls[2][0]).toContain('keyword=');
  expect(request.mock.calls[3][0]).not.toContain('keyword=');
  fireEvent.click(screen.getByText('2'));
  await waitFor(() => expect(request.mock.calls.at(-1)?.[0]).toContain('pageNum=2'));
}, 15000);

/**
 * 新增先触发唯一约束，修正后再提交。
 */
it('新建时保留错误输入并允许修正', async () => {
  request.mockImplementation(() => reply(page));
  openPage();
  await screen.findByText('东区仓');
  fireEvent.click(screen.getByText('新增仓库'));
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.change(dialog.getByLabelText('仓库名称'), { target: { value: '新仓库' } });
  const code = dialog.getByLabelText('仓库编码');
  fireEvent.change(code, { target: { value: 'EAST' } });
  request.mockResolvedValueOnce(reply(null, 409005));
  fireEvent.click(dialog.getByText(/保\s*存/));
  await dialog.findByText('仓库编码已存在');
  fireEvent.change(code, { target: { value: 'NORTH' } });
  fireEvent.click(dialog.getByText(/保\s*存/));
  await screen.findByText('仓库已保存');
  expect(request.mock.calls[2][1].method).toBe('POST');
  expect(JSON.parse(request.mock.calls[2][1].body)).toEqual({
    name: '新仓库',
    code: 'NORTH',
    enabled: true,
  });
}, 15000);

/**
 * 修改冲突后原稿仍在，放弃后才可以删除原记录。
 */
it('编辑冲突、离开保护和版本化删除', async () => {
  request.mockImplementation(() => reply(page));
  openPage();
  fireEvent.click(await screen.findByText(/编\s*辑/));
  const dialog = within(await screen.findByRole('dialog'));
  const field = dialog.getByLabelText('仓库名称') as HTMLInputElement;
  fireEvent.change(field, { target: { value: '我的草稿' } });
  request.mockResolvedValueOnce(reply(null, 409001));
  fireEvent.click(dialog.getByText(/保\s*存/));
  await dialog.findByText('请重新核对');
  expect(field.value).toBe('我的草稿');
  expect(request.mock.calls[1][0]).toBe('/api/warehouses/8?expectedVersion=3');
  fireEvent.click(dialog.getByText(/取\s*消/));
  fireEvent.click(await screen.findByText('继续编辑'));
  // 等待上一轮确认关闭，再发起新的退出动作。
  await waitFor(() => expect(screen.queryByText('继续编辑')).toBeNull());
  fireEvent.click(dialog.getByText(/取\s*消/));
  fireEvent.click(await screen.findByText('放弃修改'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByText(/删\s*除/));
  fireEvent.click(await screen.findByText('确认删除'));
  await screen.findByText('已删除仓库');
  expect(request.mock.calls[2][1].method).toBe('DELETE');
}, 15000);

/**
 * 传输异常不能被识别为提交成功，错误字段只匹配当前表单。
 */
it('区分提交结果未知和可定位的字段错误', async () => {
  vi.stubGlobal('fetch', request.mockRejectedValueOnce(new Error()));
  await expect(api('/api/warehouses', { method: 'POST' })).rejects.toThrow('提交结果未知');
  const form = {
    getFieldsValue: () => ({ code: '' }),
    setFields: vi.fn(),
    scrollToField: vi.fn(),
  } as unknown as FormInstance;
  showFormError(form, new ApiError(400001, '错误', [{ field: 'code', message: '编码无效' }]));
  expect(form.setFields).toHaveBeenCalledWith([{ name: 'code', errors: ['编码无效'] }]);
  expect(form.scrollToField).toHaveBeenCalledWith('code', { focus: true });
});

/**
 * 同一内容从完整到截断再恢复，验证焦点、全文和旧浮层清理。
 */
it('只允许真实溢出的文本显示全文', async () => {
  const callbacks: ResizeObserverCallback[] = [];
  // 只控制当前测试的观察通知，真实文字尺寸由浏览器复验。
  vi.stubGlobal(
    'ResizeObserver',
    class extends ResizeObserver {
      /**
       * 收集组件注册的尺寸监听。
       */
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        callbacks.push(callback);
      }
    },
  );
  const text = '跨境电商进口商品备货与大件退换货周转中心';
  render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <CellTooltip text={text} />
    </ConfigProvider>,
  );
  const cell = screen.getByText(text);
  expect(cell.tabIndex).toBe(-1);
  Object.defineProperty(cell, 'scrollWidth', { value: 280 });
  Object.defineProperty(cell, 'clientWidth', { value: 160, configurable: true });
  act(() => callbacks[0]([], {} as ResizeObserver));
  expect(cell.tabIndex).toBe(0);
  fireEvent.focus(cell);
  await waitFor(() => expect(screen.getAllByText(text)).toHaveLength(2));
  Object.defineProperty(cell, 'clientWidth', { value: 320 });
  act(() => callbacks[0]([], {} as ResizeObserver));
  expect(cell.tabIndex).toBe(-1);
  await waitFor(() => expect(screen.getAllByText(text)).toHaveLength(1));
});

/**
 * 不依赖浏览器的字体测量，核对宽屏余量不会全部落到名称列。
 */
it('三列按预算伸缩，操作列保持实际宽度', async () => {
  let resize: ResizeObserverCallback;
  vi.stubGlobal(
    'ResizeObserver',
    class extends ResizeObserver {
      /**
       * 保存当前观察器的回调，仅对结果面板派发模拟宽度。
       */
      constructor(private readonly notify: ResizeObserverCallback) {
        super(notify);
      }
      /**
       * 只替换表格外框的观测，不干扰工具提示。
       */
      observe(element: Element) {
        if (element.classList.contains('records')) resize = this.notify;
      }
    },
  );
  request.mockImplementation(() => reply(page));
  openPage();
  await screen.findByText('东区仓');
  /**
   * 同时检查宽屏与横向滚动时表头和表体使用的实际列定义。
   */
  function widths(width: number) {
    act(() => resize([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver));
    return Array.from(
      document.querySelectorAll<HTMLTableColElement>('table col'),
      (col) => col.style.width,
    );
  }
  expect(widths(1280)).toEqual(['480px', '384px', '272px', '144px']);
  expect(widths(640)).toEqual(['240px', '192px', '136px', '144px']);
}, 15000);
