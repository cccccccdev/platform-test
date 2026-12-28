import { Breadcrumb, Button, Collapse, Form, Input, message, Result, Space, Table, Tag } from 'antd';
import { ArrowLeftOutlined, EditOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import '../channel-integration/routingServiceSupportStore';
import { tenantForParty, type RoutingScope } from '../basic-info/routingCloudStore';
import { attributeField, settlementSection, transactionSection } from './operationalSections';
import AvailablePeriods from './AvailablePeriods';
import { attributesFor, operationRowKey, useServiceChannelOperations, type OperationalAttributes, type OperationEnvironment, type ServiceChannelOperation } from './serviceChannelOperationDemo';

const base = '/operation-config/business-type-service-channel';
const feeColumns = ['TarrifType', 'Institution', 'Acquirer', 'CardType', 'ptsp', 'Processor', 'Range', 'Rate', 'Flat', 'MinimumFrom', 'CappedAt'];

export default function ServiceChannelOperationDetailPage() {
  const [params] = useSearchParams();
  const scope = useOutletContext<RoutingScope | undefined>();
  const env = params.get('environment');
  const environment = scope?.environment ?? 'PROD';
  const recordKey = params.get('record');
  const row = useServiceChannelOperations((state) => (state.rowsByEnvironment[environment]??[]).find((item) => operationRowKey(item) === recordKey));
  const modifying = params.get('mode') === 'modify';
  if (!row || !scope || (env && env !== environment) || row.country !== scope.country || row.cloud !== scope.cloud || tenantForParty(row.party) !== scope.tenant) return <Result status="404" title="Service Channel not found" />;
  return <ChannelDetails key={`${environment}-${recordKey}-${modifying}`} row={row} scope={scope} environment={environment} modifying={modifying} locked={Boolean(row.pending)} />;
}

function ChannelDetails({ row, scope, environment, modifying, locked }: { row: ServiceChannelOperation; scope: RoutingScope; environment: OperationEnvironment; modifying: boolean; locked: boolean }) {
  const [form] = Form.useForm<OperationalAttributes>();
  const [messageApi, messageContext] = message.useMessage();
  const submit = useServiceChannelOperations((state) => state.submit);
  const [editing,setEditing]=useState(modifying);
  const disabled = !editing || locked;
  const mode = 'Operational Attributes';

  function save(attributes: OperationalAttributes) {
    try {
      submit(environment, operationRowKey(row), { type: 'Modify', attributes });
      setEditing(false);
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
    transactionSection(row.businessType === 'POS' ? <AvailablePeriods readOnly={disabled} /> : undefined),
    { key: 'threshold', label: 'Threshold for Indicators', children: <div className="service-channel-attribute-grid service-channel-threshold-grid">
      {attributeField('successRate', 'Success Rate', true, '%')}
      {attributeField('businessSuccessRate', 'Business Success Rate', false, '%')}
      {attributeField('cumulativePendingVolume', 'Cumulative Pending Volume', true)}
      {attributeField('incrementalPendingVolume', 'Incremental Pending Volume', true)}
      {attributeField('requestDuration', 'Request Duration', true, 'ms')}
      {attributeField('pendingRate', 'Pending Rate', true, '%')}
    </div> },
    settlementSection(),
  ];
  const fees = row.costs ?? [];

  return <div className="operation-config-page service-channel-attribute-page">
    {messageContext}
    <div className="availability-monitoring-heading">
      <Breadcrumb items={[{ title: 'Operation Config' }, { title: 'Service Channel' }, { title: `Service Channel ${mode}` }]} />
      <div className="service-channel-attribute-heading"><Space><Button type="text" icon={<ArrowLeftOutlined />} aria-label="Back to Service Channel" onClick={()=>{window.close();if(!window.closed)window.location.hash=base;}}/><h1>Attributes</h1><Tag color="green">{scope.country} - {scope.tenant} - {scope.environment}</Tag></Space>{!editing && <Button type="primary" icon={<EditOutlined />} disabled={locked} onClick={()=>setEditing(true)}>Edit</Button>}</div>
    </div>
    <Form form={form} initialValues={attributesFor(row)} disabled={disabled} onFinish={save} labelAlign="left" className="service-channel-attribute-form">
      <Collapse items={sections} defaultActiveKey={sections.map(({ key }) => key)} />
      <section className="service-channel-cost-card">
        <h2>Cost &amp; Commission</h2>
        <Table rowKey="id" scroll={{ x: 1050 }} dataSource={fees} columns={feeColumns.map((label) => ({ title: label, dataIndex: label }))} pagination={{ pageSize: 10, hideOnSinglePage: false }} />
      </section>
      <div className="service-channel-attribute-actions">
        <Button disabled={false} onClick={() => { window.close(); if (!window.closed) window.location.hash = base; }}>{editing ? 'Cancel' : 'Close'}</Button>
        {editing && <Button type="primary" htmlType="submit" disabled={locked}>Submit</Button>}
      </div>
    </Form>
  </div>;
}
