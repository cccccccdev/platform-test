import { Button, Form, Space, type FormInstance } from 'antd';
import type { ReactNode } from 'react';

type QueryFormProps<T extends Record<string, string | undefined>> = {
  form: FormInstance<T>;
  children: ReactNode;
  initialValues?: T;
  onQuery: (values: T) => void;
  onReset?: () => void;
  requiredFields?: (keyof T)[];
};

function hasValue(value: string | undefined): value is string {
  return Boolean(value?.trim());
}

export default function RoutingQueryForm<T extends Record<string, string | undefined>>({
  form, children, initialValues, onQuery, onReset, requiredFields = [],
}: QueryFormProps<T>) {
  function ready(values: T) {
    return Object.values(values).some(hasValue) && requiredFields.every(key => hasValue(values[key]));
  }

  function submit(values: T) {
    if (!ready(values)) return;
    const filters = Object.fromEntries(Object.entries(values)
      .flatMap(([key, value]) => hasValue(value) ? [[key, value.trim()]] : []));
    onQuery(filters as T);
  }

  return <Form form={form} initialValues={initialValues} className="availability-monitoring-filter-card" onFinish={submit}>
    {children}
    <Form.Item noStyle shouldUpdate>
      {() => <Space className="routing-query-actions">
        <Button onClick={() => {
          form.resetFields();
          onReset?.();
        }}>Reset</Button>
        <Button type="primary" htmlType="submit" disabled={!ready(form.getFieldsValue())}>Query</Button>
      </Space>}
    </Form.Item>
  </Form>;
}
