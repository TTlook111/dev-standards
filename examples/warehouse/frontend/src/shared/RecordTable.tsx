import { Button, Empty, Pagination, Table, type TableColumnType } from 'antd';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Page } from './api';

/**
 * 信息列用保底宽度作为分配权重，固定列按实际动作留宽。
 */
export type RecordColumn<T> = TableColumnType<T> & {
  /**
   * 包含内边距的最小列宽，单位为像素。
   */
  width: number;
};

/**
 * 列表只维护结果展示。筛选、读取和业务动作由模块管理。
 */
interface Props<T> {
  /**
   * 仅用返回页码渲染分页。
   */
  page?: Page<T>;
  /**
   * 列定义和动作。
   */
  columns: RecordColumn<T>[];
  /**
   * 已使用查询条件时显示重置入口。
   */
  filtered: boolean;
  /**
   * 读取失败的可见原因。
   */
  error?: string;
  /**
   * 重试本次请求。
   */
  retry: () => void;
  /**
   * 取消所有已应用条件。
   */
  reset: () => void;
  /**
   * 使用已应用的查询条件翻页。
   */
  change: (page: number, size: number) => void;
}

/**
 * 表头、空态和页脚共用结果面板，横向滚动不带走分页。
 */
export function RecordTable<T extends { id: string }>({
  page,
  columns,
  filtered,
  error,
  retry,
  reset,
  change,
}: Props<T>) {
  const loading = !page && !error;
  const container = useRef<HTMLElement>(null);
  const [available, setAvailable] = useState(0);

  useLayoutEffect(() => {
    // 按面板内容宽度响应窗口、侧栏和缩放变化，不把边框计入表宽。
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);

  // 宽屏按各信息列的内容预算分配余量，窄屏保留每列的可读宽度。
  const minimum = columns.reduce((sum, column) => sum + column.width, 0);
  const fixed = columns.reduce((sum, column) => sum + (column.fixed ? column.width : 0), 0);
  const tableWidth = Math.max(available, minimum);
  const canPin = columns.every((column) => column.fixed || column.width + fixed <= available);
  const layout = columns.map((column) => ({
    ...column,
    width: column.fixed ? column.width : ((tableWidth - fixed) * column.width) / (minimum - fixed),
    fixed: canPin && column.fixed,
  }));
  return (
    <section className="records" ref={container}>
      {/* 失败时保留重试入口，避免把故障显示成零条记录。 */}
      <Table<T>
        rowKey="id"
        columns={layout}
        tableLayout="fixed"
        dataSource={page?.items}
        loading={loading}
        pagination={false}
        scroll={{ x: tableWidth }}
        locale={{
          emptyText: loading ? (
            ' '
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={error || (filtered ? '未找到匹配记录' : '暂无记录')}
            >
              {error ? (
                <Button onClick={retry}>重新加载</Button>
              ) : (
                filtered && <Button onClick={reset}>清空条件</Button>
              )}
            </Empty>
          ),
        }}
      />
      {/* 改变页大小时回到第一页。 */}
      {page && (
        <footer>
          <span>共 {page.total} 条</span>
          <Pagination
            current={page.pageNum}
            total={page.total}
            pageSize={page.pageSize}
            pageSizeOptions={[10, 20, 50]}
            showSizeChanger
            onChange={(num, size) => change(size === page.pageSize ? num : 1, size)}
          />
        </footer>
      )}
    </section>
  );
}
