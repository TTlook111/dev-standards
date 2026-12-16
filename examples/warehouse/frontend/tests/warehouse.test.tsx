import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import { afterEach, expect, it, vi } from 'vitest';
import WarehousePage from '../src/modules/warehouse/WarehousePage';
import { api, ApiError } from '../src/shared/api';
import { showFormError } from '../src/shared/form';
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
 * 宽度通知按实际观察节点派发，避免依赖组件挂载顺序。
 */
function observeLayout() {
  const observers = new Map<Element, Set<ResizeObserverCallback>>();
  vi.stubGlobal(
    'ResizeObserver',
    class extends ResizeObserver {
      /**
       * 保存当前观察器的尺寸回调。
       */
      constructor(private readonly notify: ResizeObserverCallback) {
        super(notify);
      }
      /**
       * 关联表格外框或单元格本身。
       */
      observe(element: Element) {
        // 提示框定位与文本测量可以同时观察同一个节点。
        const callbacks = observers.get(element) ?? new Set<ResizeObserverCallback>();
        callbacks.add(this.notify);
        observers.set(element, callbacks);
      }
      /**
       * 关闭浮层后解除其观察，不影响同一单元格的其他监听。
       */
      disconnect() {
        observers.forEach((callbacks) => callbacks.delete(this.notify));
      }
    },
  );
  /**
   * 组件未接入时直接报告具体列，不能让独立组件测试掩盖页面遗漏。
   */
  return (element: Element, width: number) => {
    const callbacks = observers.get(element);
    if (!callbacks?.size) throw new Error(`未监听实际展示节点的宽度：${element.textContent}`);
    Object.defineProperty(element, 'clientWidth', { value: width, configurable: true });
    const entry = { target: element, contentRect: { width } } as ResizeObserverEntry;
    act(() => callbacks.forEach((notify) => notify([entry], {} as ResizeObserver)));
  };
}

/**
 * 从完整页面验证两列，覆盖短文本、鼠标悬停、键盘聚焦与宽度恢复。
 */
it('只允许真实溢出的名称和编码显示全文', async () => {
  const resize = observeLayout();
  request.mockImplementation(() => reply(page));
  openPage();
  await screen.findByText(row.name);

  for (const text of [row.name, row.code]) {
    // 先让文本完整显示，再模拟窗口缩窄。
    const cell = screen.getByText(text);
    Object.defineProperty(cell, 'scrollWidth', { value: 180 });
    resize(cell, 240);
    expect(cell.tabIndex).toBe(-1);
    resize(cell, 120);
    expect(cell.tabIndex).toBe(0);
    fireEvent.mouseOver(cell);
    expect((await screen.findByRole('tooltip')).textContent).toBe(text);
    fireEvent.mouseLeave(cell);
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());

    // 键盘可独立触发。宽度恢复时旧浮层与多余停靠点一起移除。
    fireEvent.focus(cell);
    expect((await screen.findByRole('tooltip')).textContent).toBe(text);
    resize(cell, 240);
    expect(cell.tabIndex).toBe(-1);
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  }
}, 15000);

/**
 * 不依赖浏览器的字体测量，核对宽屏余量不会全部落到名称列。
 */
it('三列按预算伸缩，操作列保持实际宽度', async () => {
  const resize = observeLayout();
  request.mockImplementation(() => reply(page));
  openPage();
  await screen.findByText('东区仓');
  /**
   * 同时检查宽屏与横向滚动时表头和表体使用的实际列定义。
   */
  function widths(width: number) {
    resize(document.querySelector('.records')!, width);
    return Array.from(
      document.querySelectorAll<HTMLTableColElement>('table col'),
      (col) => col.style.width,
    );
  }
  expect(widths(1280)).toEqual(['480px', '384px', '272px', '144px']);
  expect(widths(640)).toEqual(['240px', '192px', '136px', '144px']);
}, 15000);
