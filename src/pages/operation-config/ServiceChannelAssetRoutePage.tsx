import RoutingQueryForm from './RoutingQueryForm';
import RoutingServiceFields from './RoutingServiceFields';
import { Breadcrumb, Empty, Form, Input, message, Select, Space, Switch, Table, Tag } from 'antd';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { RoutingScope } from '../basic-info/routingCloudStore';
import { projectRoutingRelations, useRoutingServiceSupportStore } from '../channel-integration/routingServiceSupportStore';
import { defaultAssetRouteFilters, type AssetRouteFilters } from './serviceChannelAssetRouteDemo';

const options = (values: string[]) => [...new Set(values)].map((value) => ({ value, label: value }));

export default function ServiceChannelAssetRoutePage() {
  const scope = useOutletContext<RoutingScope | undefined>();
  return <div className="operation-config-page">
    <div className="availability-monitoring-heading asset-route-heading">
      <Breadcrumb items={[{ title: 'Operation Config' }, { title: 'Service Channel Asset Route' }]} />
      <Space align="center"><h1>Service Channel Asset Route</h1>
        {scope ? <Tag color="green">{scope.country} - {scope.tenant} - {scope.environment}</Tag> : <span className="asset-route-scope-warning">Please select Country and Tenant</span>}
      </Space>
    </div>
    {scope ? <AssetRouteContent key={`${scope.country}:${scope.tenant}:${scope.cloud}:${scope.environment}`} scope={scope} /> : <div className="availability-monitoring-content">
      <section className="asset-route-empty-card"><Empty description="Please specify Country and Tenant first." /></section>
    </div>}
  </div>;
}

function AssetRouteContent({ scope }: { scope: RoutingScope }) {
  const [form] = Form.useForm<AssetRouteFilters>();
  const defaults = { businessType: defaultAssetRouteFilters.businessType, service: defaultAssetRouteFilters.service, country: scope.country };
  const [query, setQuery] = useState<AssetRouteFilters>(defaults);
  const [messageApi, messageContext] = message.useMessage();
  const { channels, bindings, relations, updateStatus } = useRoutingServiceSupportStore();
  const records = projectRoutingRelations(scope,channels,bindings,relations).filter(row=>row.kind==='asset');
  const rows = query.businessType && query.service ? records.filter(row =>
    row.businessType === query.businessType && row.service === query.service &&
    Object.entries(query).every(([key,value]) => !value || ['businessType','service','country'].includes(key) ||
      (key === 'status' ? row.routeEnabled === (value === 'ON') :
        String(row[key as keyof typeof row] ?? '').toLowerCase().includes(String(value).trim().toLowerCase())))
  ) : [];
  const textFields = [['sourceCurrency', 'Source Currency'], ['sourceChain', 'Source Chain'], ['targetCurrency', 'Target Currency'],
    ['targetChain', 'Target Chain'], ['institutionCode', 'Institution']] as const;

  return <div className="availability-monitoring-content">
    {messageContext}
    <RoutingQueryForm form={form} initialValues={defaults} onQuery={values => setQuery({ ...values, country: scope.country })} requiredFields={['businessType', 'service']}>
      <div className="asset-route-filter-grid">
        <RoutingServiceFields required />
        <Form.Item label="Service Channel" name="serviceChannel"><Input /></Form.Item>
        {textFields.map(([key, label]) => <Form.Item key={key} label={label} name={key}><Input /></Form.Item>)}
        <Form.Item label="Status" name="status"><Select allowClear options={options(['ON', 'OFF'])} /></Form.Item>
      </div>
    </RoutingQueryForm>
    <section className="availability-monitoring-table-card service-channel-operation-table-card">
      <Table className="service-channel-operation-table" rowKey="key" dataSource={rows} scroll={{ x: 1600 }} pagination={{ showSizeChanger: true, showTotal: (total) => `Total ${total} items` }} columns={[
        { title: 'Service Channel', dataIndex: 'serviceChannel' }, { title: 'Party', dataIndex: 'party' },
        ...textFields.map(([key, title]) => ({ title, dataIndex: key })),
        { title: 'Decimal', dataIndex: 'decimal' },
        { title: 'Min Amount', dataIndex: 'minSourceAmount', width: 285 },
        { title: 'Max Amount', dataIndex: 'maxSourceAmount', width: 285 },
        { title: 'Status', render: (_, row) => <Switch checked={row.routeEnabled} disabled={row.pendingStatus !== undefined} aria-label={`Status ${row.serviceChannel} ${row.sourceCurrency} ${row.sourceChain} ${row.targetCurrency} ${row.targetChain}`} onChange={(enabled) => {
          try { updateStatus([row.key], enabled); messageApi.success(scope.environment === 'PROD' ? 'Submitted for review.' : 'Saved successfully.'); }
          catch (error) { messageApi.error((error as Error).message); }
        }} /> },
        { title: 'Updatable Status', render: (_, row) => row.pendingStatus !== undefined ? 'Reviewing' : 'updateable' },
        { title: 'Operator', dataIndex: 'operator' }, { title: 'Operation Time', dataIndex: 'operationTime' },
      ]} />
    </section>
  </div>;
}
