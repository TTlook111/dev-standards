import { App, type FormInstance } from 'antd';
import { useRef } from 'react';
import { ApiError } from './api';

/**
 * 将公开字段错误回填至当前表单，未知字段保留为整页提示。
 */
export function showFormError(form: FormInstance, error: unknown) {
  // 只处理当前表单真实存在的字段。
  if (error instanceof ApiError) {
    const values = form.getFieldsValue();
    const fields = error.fields
      .filter((item) => Object.hasOwn(values, item.field))
      .map((item) => ({ name: item.field, errors: [item.message] }));
    if (fields.length) {
      form.setFields(fields);
      form.scrollToField(fields[0].name, { focus: true });
      return;
    }
  }
  return error instanceof Error ? error.message : '保存失败';
}

/**
 * 取消、遮罩和 Esc 共用放弃确认，默认继续编辑。
 */
export function useDiscard(close: () => void) {
  const { modal } = App.useApp();
  const pending = useRef(false);
  /**
   * 仅对实际存在的改动确认一次。
   */
  return async (dirty: boolean) => {
    if (pending.current) return;
    if (dirty) {
      // 二次关闭不能绕过已打开的确认框。
      pending.current = true;
      const discard = await modal.confirm({
        title: '放弃未保存的修改？',
        okText: '放弃修改',
        cancelText: '继续编辑',
        focusable: { autoFocusButton: 'cancel' },
        okButtonProps: { danger: true },
      });
      pending.current = false;
      if (!discard) return;
    }
    close();
  };
}
