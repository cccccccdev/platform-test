import { Breadcrumb, Button, Form, Input, InputNumber, message, Modal, Select, Space, Switch, Table } from 'antd';
import { useState } from 'react';
import { useHref, useSearchParams } from 'react-router-dom';
import { useBasicInfoReferenceStore } from '../basic-info/basicInfoReferenceStore';
import { useBusinessTypeStore } from '../basic-info/businessTypeReferenceData';
import { defaultOperationFilters, operationRowKey, queryServiceChannelOperations, useServiceChannelOperations, type OperationEnvironment, type OperationFilters, type ServiceChannelOperation } from './serviceChannelOperationDemo';

type ConfigFields = { priority: number; weight: number };
const options = (values: string[]) => values.map((value) => ({ value, label: value }));

export default function ServiceChannelOperationPage() {
  const [params] = useSearchParams();
  const detailHref = useHref('/operation-config/business-type-service-channel/details');
  const requestedEnvironment = params.get('environment');
  const environment: OperationEnvironment = requestedEnvironment === 'DAILY' || requestedEnvironment === 'PRE' ? requestedEnvironment : 'PROD';
  const records = useServiceChannelOperations((state) => state.rowsByEnvironment[environment]);
  const submit = useServiceChannelOperations((state) => state.submit);
  const countries = useBasicInfoReferenceStore((state) => state.countries);
  const businessTypes = useBusinessTypeStore((state) => state.records);
  const [filters] = Form.useForm<OperationFilters>();
  const [configForm] = Form.useForm<ConfigFields>();
  const [query, setQuery] = useState<OperationFilters>(defaultOperationFilters);
  const [config, setConfig] = useState<ServiceChannelOperation>();
  const [messageApi, messageContext] = message.useMessage();
  const rows = queryServiceChannelOperations(records, query);

  function channelDetailsUrl(row: ServiceChannelOperation, mode: 'detail' | 'modify') {
    const search = new URLSearchParams({ record: operationRowKey(row), mode, environment });
    return `${detailHref}?${search.toString()}`;
  }

  function runQuery(values: OperationFilters) {
    try {
      queryServiceChannelOperations(records, values);
      setQuery(values);
    } catch (error) {
      messageApi.error((error as Error).message);
    }
  }

  function openConfig(row: typeof records[number]) {
    if (row.pending) {
      messageApi.error('This configuration is under review.');
      return;
    }
    configForm.resetFields();
    configForm.setFieldsValue({ priority: row.priority, weight: row.weight });
    setConfig(row);
  }

  function saveConfig(values: ConfigFields) {
    if (!config) return;
    try {
      submit(environment, operationRowKey(config), { type: 'Config', ...values });
      setConfig(undefined);
      messageApi.success(environment === 'PROD' ? 'Submitted for review.' : 'Saved successfully.');
    } catch (error) {
      messageApi.error((error as Error).message);
    }
  }

  return <div className="operation-config-page">
    {messageContext}
    <div className="availability-monitoring-heading">
      <Breadcrumb items={[{ title: 'Operation Config' }, { title: 'Business Type - Service Channel' }]} />
      <h1>Service Channel Operation Information</h1>
    </div>
    <div className="availability-monitoring-content">
      <Form form={filters} initialValues={defaultOperationFilters} onFinish={runQuery} className="availability-monitoring-filter-card service-channel-operation-filters">
        <div className="service-channel-operation-filter-grid">
          <Form.Item label="Service Channel" name="serviceChannel"><Input /></Form.Item>
          <Form.Item label="Country" name="country"><Select allowClear showSearch options={options(countries.map(({ code }) => code))} /></Form.Item>
          <Form.Item label="Business Type" name="businessType"><Select allowClear showSearch options={options(businessTypes.map(({ businessType }) => businessType))} /></Form.Item>
          <Form.Item label="Service" name="service"><Input /></Form.Item>
        </div>
        <Space className="route-event-filter-actions">
          <Button onClick={() => { filters.resetFields(); setQuery(defaultOperationFilters); }}>Reset</Button>
          <Button type="primary" htmlType="submit">Query</Button>
        </Space>
      </Form>
      <section className="availability-monitoring-table-card service-channel-operation-table-card">
        <Table<typeof records[number]> className="service-channel-operation-table" rowKey={operationRowKey} dataSource={rows} scroll={{ x: 1650 }}
          columns={[
            { title: 'Service Channel', dataIndex: 'serviceChannel', width: 180 },
            { title: 'Business Type', dataIndex: 'businessType', width: 230 },
            { title: 'Service', dataIndex: 'service', width: 110 },
            { title: 'Country', dataIndex: 'country', width: 90 },
            { title: 'Party', dataIndex: 'party', width: 125 },
            { title: 'Priority', dataIndex: 'priority', width: 82 },
            { title: 'Weight', dataIndex: 'weight', width: 82 },
            { title: 'Route Status', width: 125, render: (_, row) => <Switch checked={row.routeEnabled} disabled={Boolean(row.pending)} aria-label={`Route Status ${row.serviceChannel}`} onChange={(routeEnabled) => {
              try {
                submit(environment, operationRowKey(row), { type: 'Route Status', routeEnabled });
                messageApi.success(environment === 'PROD' ? 'Submitted for review.' : 'Saved successfully.');
              } catch (error) { messageApi.error((error as Error).message); }
            }} /> },
            { title: 'Updatable Status', width: 145, render: (_, row) => row.pending ? 'Reviewing' : 'updateable' },
            { title: 'Operator', dataIndex: 'operator', width: 125 },
            { title: 'Operation Time', dataIndex: 'operationTime', width: 180 },
            { title: 'Operations', fixed: 'right', width: 260, render: (_, row) => <Space>
              <Button type="primary" href={channelDetailsUrl(row, 'detail')} target="_blank" rel="noopener noreferrer">Detail</Button>
              <Button type="primary" disabled={Boolean(row.pending)} href={row.pending ? undefined : channelDetailsUrl(row, 'modify')} target="_blank" rel="noopener noreferrer">Modify</Button>
              <Button type="primary" disabled={Boolean(row.pending)} onClick={() => openConfig(row)}>Config</Button>
            </Space> },
          ]} />
      </section>
    </div>
    <Modal forceRender title="Config" open={Boolean(config)} width={520} onCancel={() => setConfig(undefined)} onOk={() => configForm.submit()}>
      <Form form={configForm} labelCol={{ span: 7 }} wrapperCol={{ span: 17 }} onFinish={saveConfig} className="service-channel-operation-dialog">
        <Form.Item label="Service Channel"><Input disabled value={config?.serviceChannel} /></Form.Item>
        <Form.Item label="Business Type"><Select disabled value={config?.businessType} options={options(config ? [config.businessType] : [])} /></Form.Item>
        <Form.Item label="Service"><Select disabled value={config?.service} options={options(config ? [config.service] : [])} /></Form.Item>
        <Form.Item label="Country"><Select disabled value={config?.country} options={options(config ? [config.country] : [])} /></Form.Item>
        <Form.Item label="Party"><Input disabled value={config?.party} /></Form.Item>
        <Form.Item name="priority" label="Priority" rules={[{ required: true }]}><InputNumber controls={false} /></Form.Item>
        <Form.Item name="weight" label="Weight" rules={[{ required: true }]}><InputNumber controls={false} /></Form.Item>
      </Form>
    </Modal>
  </div>;
}
