import { Breadcrumb, Button, Collapse, Form, Input, message, Result, Select, Space, Table } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { operationRowKey, useServiceChannelOperations, type OperationalAttributes, type OperationEnvironment, type ServiceChannelOperation } from './serviceChannelOperationDemo';

const base = '/operation-config/business-type-service-channel';
const required = [{ required: true }];
const options = (values: string[]) => values.map((value) => ({ value, label: value }));
const feeColumns = ['TarrifType', 'Institution', 'Acquirer', 'CardType', 'ptsp', 'Processor', 'Range', 'Rate', 'Flat', 'MinimumFrom', 'CappedAt'];

export default function ServiceChannelOperationDetailPage() {
  const [params] = useSearchParams();
  const env = params.get('environment');
  const environment: OperationEnvironment = env === 'PRE' || env === 'DAILY' ? env : 'PROD';
  const recordKey = params.get('record');
  const row = useServiceChannelOperations((state) => state.rowsByEnvironment[environment].find((item) => operationRowKey(item) === recordKey));
  const modifying = params.get('mode') === 'modify';
  if (!row) return <Result status="404" title="Service Channel not found" />;
  return <ChannelDetails key={`${environment}-${recordKey}-${modifying}`} row={row} environment={environment} modifying={modifying} locked={Boolean(row.pending)} />;
}

function ChannelDetails({ row, environment, modifying, locked }: { row: ServiceChannelOperation; environment: OperationEnvironment; modifying: boolean; locked: boolean }) {
  const [form] = Form.useForm<OperationalAttributes>();
  const [messageApi, messageContext] = message.useMessage();
  const submit = useServiceChannelOperations((state) => state.submit);
  const disabled = !modifying || locked;
  const mode = modifying ? 'Modify' : 'Detail';

  function field(name: keyof OperationalAttributes, label: string, isRequired = false, unit?: string) {
    return <Form.Item name={name} label={label} rules={isRequired ? required : undefined}><Input addonAfter={unit} /></Form.Item>;
  }

  function range(min: keyof OperationalAttributes, max: keyof OperationalAttributes, label: string, isRequired = false) {
    return <Form.Item label={label} required={isRequired}>
      <Space.Compact block className="service-channel-attribute-range">
        <Form.Item name={min} noStyle rules={isRequired ? required : undefined}><Input aria-label={`${label} minimum`} /></Form.Item>
        <span>~</span>
        <Form.Item name={max} noStyle rules={isRequired ? required : undefined}><Input aria-label={`${label} maximum`} /></Form.Item>
      </Space.Compact>
    </Form.Item>;
  }

  function select(name: keyof OperationalAttributes, label: string, values: string[]) {
    return <Form.Item name={name} label={label} rules={required}><Select options={options(values)} /></Form.Item>;
  }

  function save(attributes: OperationalAttributes) {
    try {
      submit(environment, operationRowKey(row), { type: 'Modify', attributes });
      messageApi.success(environment === 'PROD' ? 'Submitted for review.' : 'Saved successfully.');
    } catch (error) {
      messageApi.error((error as Error).message);
    }
  }

  const sections = [
    { key: 'basic', label: 'Basic Info', children: <div className="service-channel-attribute-grid">
      <Form.Item label="ServiceChannel"><Input disabled value={row.serviceChannel} /></Form.Item>
      <Form.Item label="BusinessType"><Input disabled value={row.businessType} /></Form.Item>
      <Form.Item label="Service"><Input disabled value={row.service} /></Form.Item>
    </div> },
    { key: 'transaction', label: 'Transaction Limit', children: <div className="service-channel-attribute-grid">
      {range('transactionAmountMin', 'transactionAmountMax', 'Transaction Amount Limit', true)}
      {field('currency', 'Currency', true)}
      {field('dailyAmountLimit', 'Daily Transaction Amount Limit')}
      {range('dailyCountMin', 'dailyCountMax', 'Daily Transaction Count Limit')}
      {field('monthlyAmountLimit', 'Monthly Transaction Amount Limit')}
      {range('monthlyCountMin', 'monthlyCountMax', 'Monthly Transaction Count Limit')}
      {field('tpx', 'TPX')}
      <Form.Item label="Available Period"><Button type="primary" disabled>Add</Button></Form.Item>
    </div> },
    { key: 'threshold', label: 'Threshold for Indicators', children: <div className="service-channel-attribute-grid service-channel-threshold-grid">
      {field('successRate', 'Success Rate', true, '%')}
      {field('businessSuccessRate', 'Business Success Rate', false, '%')}
      {field('cumulativePendingVolume', 'Cumulative Pending Volume', true)}
      {field('incrementalPendingVolume', 'Incremental Pending Volume', true)}
      {field('requestDuration', 'Request Duration', true, 'ms')}
      {field('pendingRate', 'Pending Rate', true, '%')}
    </div> },
    { key: 'settlement', label: 'Settlement & Reconciliation', children: <div className="service-channel-attribute-grid">
      {select('settlementCycle', 'Settlement Cycle', ['T+0', 'T+1', 'T+2'])}
      {select('reconciliationCycle', 'Reconciliation Cycle', ['D0', 'D1', 'D2'])}
      {field('reconciliationFrequency', 'Reconciliation Frequency', true)}
      {select('reconciliationMethod', 'Reconciliation Method', ['Automated Reconciliation', 'Manual Reconciliation'])}
      {field('maximumBalance', 'Maximum Balance')}
      {field('minimumBalance', 'Minimum Balance')}
    </div> },
  ];
  const fees = row.costs ?? [];

  return <div className="operation-config-page service-channel-attribute-page">
    {messageContext}
    <div className="availability-monitoring-heading">
      <Breadcrumb items={[{ title: 'Operation Config' }, { title: 'Business Type - Service Channel' }, { title: `Business Type - Service Channel ${mode}` }]} />
      <h1>Channel Details</h1>
    </div>
    <Form form={form} initialValues={row.attributes} disabled={disabled} onFinish={save} labelAlign="left" className="service-channel-attribute-form">
      <Collapse items={sections} defaultActiveKey={sections.map(({ key }) => key)} />
      <section className="service-channel-cost-card">
        <h2>Cost &amp; Commission</h2>
        <Table rowKey="id" scroll={{ x: 1050 }} dataSource={fees} columns={feeColumns.map((label) => ({ title: label, dataIndex: label }))} pagination={{ pageSize: 10, hideOnSinglePage: false }} />
      </section>
      <div className="service-channel-attribute-actions">
        <Button disabled={false} onClick={() => { window.close(); if (!window.closed) window.location.hash = base; }}>{modifying ? 'Cancel' : 'Close'}</Button>
        {modifying && <Button type="primary" htmlType="submit" disabled={locked}>Submit</Button>}
      </div>
    </Form>
  </div>;
}
