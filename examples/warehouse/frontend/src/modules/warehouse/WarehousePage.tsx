import { PlusOutlined, SearchOutlined, ShopOutlined } from '@ant-design/icons';
import { Alert, App, Button, Form, Input, Modal, Select, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { api, ApiError, type Page } from '../../shared/api';
import { showFormError, useDiscard } from '../../shared/form';
import { RecordTable, type RecordColumn } from '../../shared/RecordTable';
import { CellTooltip } from '../../shared/CellTooltip';

/**
 * 新建与编辑的字段和校验一致。
 */
interface Draft {
  /**
   * 业务编码。
   */
  code: string;
  /**
   * 仓库名称。
   */
  name: string;
  /**
   * 是否启用。
   */
  enabled: boolean;
}

/**
 * 服务器维护的标识与并发版本只读。
 */
interface Warehouse extends Draft {
  /**
   * 以字符串保存数据库主键。
   */
  id: string;
  /**
   * 打开编辑器时的版本。
   */
  version: number;
}

/**
 * 与输入草稿分开的查询条件。
 */
interface Filter {
  /**
   * 名称或编码关键词。
   */
  keyword?: string;
  /**
   * 未选择时包含全部状态。
   */
  enabled?: boolean;
}

// 接口地址和两处状态选择共用同一组定义。
const endpoint = '/api/warehouses';
const statuses = [
  { value: true, label: '启用' },
  { value: false, label: '停用' },
];

/**
 * 修改和删除必须绑定原对象及用户实际看到的版本。
 */
function resource(row: Warehouse) {
  return `${endpoint}/${row.id}?expectedVersion=${row.version}`;
}

/**
 * 每次打开重新创建表单，保留本次编辑的初始值。
 */
function Editor({
  row,
  close,
  saved,
}: {
  row: Warehouse | null;
  close: () => void;
  saved: () => void;
}) {
  const [form] = Form.useForm<Draft>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const discard = useDiscard(close);
  const initial = row ?? { code: '', name: '', enabled: true };
  /**
   * 恢复原值后无需确认，输入法编辑不改变并发基准。
   */
  function cancel() {
    if (saving) return;
    const values = form.getFieldsValue();
    void discard(
      values.code !== initial.code ||
        values.name !== initial.name ||
        values.enabled !== initial.enabled,
    );
  }
  /**
   * 仅提交已声明的可编辑字段。冲突后保留原稿。
   */
  async function submit(values: Draft) {
    if (saving) return;
    setSaving(true);
    setError(undefined);
    try {
      await api(row ? resource(row) : endpoint, {
        method: row ? 'PUT' : 'POST',
        body: JSON.stringify(values),
      });
      saved();
    } catch (reason) {
      // 仓库业务唯一键对应编码输入框。
      if (reason instanceof ApiError && reason.code === 409005) {
        form.setFields([{ name: 'code', errors: ['仓库编码已存在'] }]);
        form.scrollToField('code', { focus: true });
      } else {
        setError(showFormError(form, reason));
      }
      setSaving(false);
    }
  }
  return (
    <Modal
      open
      title={row ? '编辑仓库' : '新增仓库'}
      onCancel={cancel}
      onOk={form.submit}
      confirmLoading={saving}
      okText="保存"
      cancelText="取消"
      closable={!saving}
      cancelButtonProps={{ disabled: saving }}
    >
      {/* 只渲染可编辑字段，名称和编码各自显示错误。 */}
      <Form
        form={form}
        initialValues={initial}
        layout="vertical"
        onFinish={submit}
        disabled={saving}
      >
        <Form.Item
          name="name"
          label="仓库名称"
          rules={[{ required: true, whitespace: true, message: '请填写仓库名称' }]}
        >
          <Input maxLength={60} />
        </Form.Item>
        <Form.Item
          name="code"
          label="仓库编码"
          rules={[
            { required: true, message: '请填写仓库编码' },
            {
              pattern: /^[A-Z][A-Z0-9-]{0,19}$/,
              message: '以大写字母开头，限 20 位大写字母、数字或连字符',
            },
          ]}
        >
          <Input maxLength={20} />
        </Form.Item>
        <Form.Item name="enabled" label="状态" rules={[{ required: true }]}>
          <Select options={statuses} />
        </Form.Item>
      </Form>
      {error && <Alert type="error" title={error} />}
    </Modal>
  );
}

/**
 * 列表只展示最后一次查询的结果。
 */
export default function WarehousePage() {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<Filter>();
  const [query, setQuery] = useState<Filter & { pageNum: number; pageSize: number }>({
    pageNum: 1,
    pageSize: 10,
  });
  const [page, setPage] = useState<Page<Warehouse>>();
  const [error, setError] = useState<string>();
  const [editor, setEditor] = useState<Warehouse | null>();
  useEffect(() => {
    // 切换条件或卸载时取消旧请求，避免乱序覆盖。
    const controller = new AbortController();
    const params = new URLSearchParams({
      pageNum: String(query.pageNum),
      pageSize: String(query.pageSize),
    });
    if (query.keyword) params.set('keyword', query.keyword);
    if (query.enabled !== undefined) params.set('enabled', String(query.enabled));
    setPage(undefined);
    setError(undefined);
    api<Page<Warehouse>>(endpoint + '?' + params, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setPage(data);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason.message);
      });
    return () => controller.abort();
  }, [query]);

  /**
   * 新查询从首页开始，保留每页条数。
   */
  function search(values: Filter) {
    setQuery({ ...values, keyword: values.keyword?.trim(), pageNum: 1, pageSize: query.pageSize });
  }

  /**
   * 同时清空草稿和生效条件。
   */
  function reset() {
    form.resetFields();
    search({});
  }

  /**
   * 写入成功后重新读取，使用服务端校正过的页码。
   */
  function refresh() {
    setQuery({ ...query });
  }

  /**
   * 删除确认展示对象和不可逆后果，取消不发请求。
   */
  function remove(row: Warehouse) {
    modal.confirm({
      title: '删除仓库？',
      content: `将永久删除「${row.name}」（${row.code}），无法恢复。`,
      cancelText: '取消',
      okText: '确认删除',
      okButtonProps: { danger: true },
      focusable: { autoFocusButton: 'cancel' },
      async onOk() {
        try {
          await api(resource(row), { method: 'DELETE' });
          message.success('已删除仓库');
        } catch (reason) {
          // 冲突或回包丢失后先刷新当前范围，避免重复删除。
          message.error(reason instanceof Error ? reason.message : '删除失败');
        }
        refresh();
      },
    });
  }
  // 筛选和表头使用一致的字段顺序。
  const columns: RecordColumn<Warehouse>[] = [
    {
      title: '仓库名称',
      dataIndex: 'name',
      width: 240,
      render: (text: string) => <CellTooltip text={text} />,
    },
    {
      title: '仓库编码',
      dataIndex: 'code',
      width: 192,
      render: (text: string) => <CellTooltip text={text} />,
    },
    {
      title: '状态',
      dataIndex: 'enabled',
      width: 136,
      render: (enabled: boolean) => (
        <Tag color={enabled ? 'green' : 'default'}>{enabled ? '启用' : '停用'}</Tag>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 144,
      fixed: 'right',
      render: (_, row) => (
        <div className="actions">
          <Button type="link" onClick={() => setEditor(row)}>
            编辑
          </Button>
          <Button type="link" danger onClick={() => remove(row)}>
            删除
          </Button>
        </div>
      ),
    },
  ];
  return (
    <main>
      {/* 单模块只有一个主要操作，标题承担页面定位。 */}
      <header>
        <h1>
          <ShopOutlined />
          仓库管理
        </h1>
        <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => setEditor(null)}>
          新增仓库
        </Button>
      </header>
      {/* 输入与已应用条件分开管理，回车与查询按钮共用提交。 */}
      <Form name="search" form={form} className="filters" onFinish={search} size="large">
        <Form.Item name="keyword">
          <Input
            aria-label="仓库名称或编码"
            placeholder="仓库名称或编码"
            prefix={<SearchOutlined />}
            allowClear
            maxLength={60}
          />
        </Form.Item>
        <Form.Item name="enabled">
          <Select aria-label="仓库状态" placeholder="全部状态" allowClear options={statuses} />
        </Form.Item>
        <div className="actions">
          <Button htmlType="submit">查询</Button>
          <Button onClick={reset}>重置</Button>
        </div>
      </Form>
      <RecordTable
        page={page}
        columns={columns}
        error={error}
        retry={refresh}
        reset={reset}
        filtered={!!query.keyword || query.enabled !== undefined}
        change={(pageNum, pageSize) => setQuery({ ...query, pageNum, pageSize })}
      />
      {/* undefined 表示关闭，null 表示创建，编辑始终绑定原行快照。 */}
      {editor !== undefined && (
        <Editor
          row={editor}
          close={() => setEditor(undefined)}
          saved={() => {
            message.success('仓库已保存');
            setEditor(undefined);
            refresh();
          }}
        />
      )}
    </main>
  );
}
