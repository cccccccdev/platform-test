import { Breadcrumb, Button, Empty, Form, Input, message, Select, Space, Switch, Table, Tag } from 'antd';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useBasicInfoReferenceStore } from '../basic-info/basicInfoReferenceStore';
import { useBusinessTypeStore } from '../basic-info/businessTypeReferenceData';
import { useServiceStore } from '../basic-info/serviceStore';
import { mockChannels } from '../../mock/data';
import { assetRouteKey, defaultAssetRouteFilters, queryAssetRoutes, useServiceChannelAssetRoutes, type AssetRouteFilters, type AssetRouteScope } from './serviceChannelAssetRouteDemo';

const options = (values: string[]) => [...new Set(values)].map((value) => ({ value, label: value }));

export default function ServiceChannelAssetRoutePage() {
  const scope = useOutletContext<AssetRouteScope | undefined>();
  return <div className="operation-config-page">
    <div className="availability-monitoring-heading asset-route-heading">
      <Breadcrumb items={[{ title: 'Operation Config' }, { title: 'Service Channel AssetRoute' }]} />
      <Space align="center"><h1>AssetRoute Operation Information</h1>
        {scope ? <Tag color="green">{scope.cloud} - {scope.environment}</Tag> : <span className="asset-route-scope-warning">Please select Cloud and Env</span>}
      </Space>
    </div>
    {scope ? <AssetRouteContent key={`${scope.cloud}:${scope.environment}`} scope={scope} /> : <div className="availability-monitoring-content">
      <section className="asset-route-empty-card"><Empty description="Please specify the Cloud and the Environment first." /></section>
    </div>}
  </div>;
}

function AssetRouteContent({ scope }: { scope: AssetRouteScope }) {
  const [form] = Form.useForm<AssetRouteFilters>();
  const [query, setQuery] = useState<AssetRouteFilters>(defaultAssetRouteFilters);
  const [messageApi, messageContext] = message.useMessage();
  const records = useServiceChannelAssetRoutes((state) => state.rows);
  const updateStatus = useServiceChannelAssetRoutes((state) => state.updateStatus);
  const countries = useBasicInfoReferenceStore((state) => state.countries);
  const businessTypes = useBusinessTypeStore((state) => state.records);
  const serviceRecords = useServiceStore((state) => state.records);
  const businessType = Form.useWatch('businessType', form) ?? defaultAssetRouteFilters.businessType;
  const rows = queryAssetRoutes(records, scope, query);
  const textFields = [['sourceCurrency', 'Source Currency'], ['sourceChain', 'Source Chain'], ['targetCurrency', 'Target Currency'],
    ['targetChain', 'Target Chain'], ['institutionCode', 'Institution']] as const;

  return <div className="availability-monitoring-content">
    {messageContext}
    <Form form={form} initialValues={defaultAssetRouteFilters} onFinish={setQuery} className="availability-monitoring-filter-card">
      <div className="asset-route-filter-grid">
        <Form.Item label="Service Channel" name="serviceChannel"><Input /></Form.Item>
        <Form.Item label="Business Type" name="businessType" rules={[{ required: true }]}><Select allowClear showSearch options={options(businessTypes.map((record) => record.businessType))} onChange={() => form.setFieldValue('service', undefined)} /></Form.Item>
        <Form.Item label="Service" name="service" rules={[{ required: true }]}><Select allowClear showSearch options={options((serviceRecords[businessType] ?? []).map((record) => record.name))} /></Form.Item>
        <Form.Item label="Party" name="party" rules={[{ required: true }]}><Select allowClear showSearch options={options(mockChannels.flatMap((channel) => channel.party))} /></Form.Item>
        <Form.Item label="Country" name="country" rules={[{ required: true }]}><Select allowClear showSearch options={options([...countries.map((country) => country.code), defaultAssetRouteFilters.country])} /></Form.Item>
        <Form.Item label="Status" name="status"><Select allowClear options={options(['ON', 'OFF'])} /></Form.Item>
        {textFields.map(([key, label]) => <Form.Item key={key} label={label} name={key}><Input /></Form.Item>)}
        <Space className="route-event-filter-actions asset-route-filter-actions"><Button onClick={() => { form.resetFields(); setQuery(defaultAssetRouteFilters); }}>Reset</Button><Button type="primary" htmlType="submit">Query</Button></Space>
      </div>
    </Form>
    <section className="availability-monitoring-table-card service-channel-operation-table-card">
      <Table className="service-channel-operation-table" rowKey={assetRouteKey} dataSource={rows} scroll={{ x: 1600 }} pagination={{ showSizeChanger: true, showTotal: (total) => `Total ${total} items` }} columns={[
        { title: 'Service Channel', dataIndex: 'serviceChannel' },
        ...textFields.map(([key, title]) => ({ title, dataIndex: key })),
        { title: 'Decimal', dataIndex: 'decimal' },
        { title: 'Min Amount', dataIndex: 'minSourceAmount', width: 285 },
        { title: 'Max Amount', dataIndex: 'maxSourceAmount', width: 285 },
        { title: 'Status', render: (_, row) => <Switch checked={row.enabled} disabled={row.pendingStatus !== undefined} aria-label={`Status ${row.serviceChannel} ${row.sourceCurrency} ${row.sourceChain} ${row.targetCurrency} ${row.targetChain}`} onChange={(enabled) => {
          try { updateStatus(assetRouteKey(row), enabled); messageApi.success(scope.environment === 'PROD' ? 'Submitted for review.' : 'Saved successfully.'); }
          catch (error) { messageApi.error((error as Error).message); }
        }} /> },
        { title: 'Updatable Status', render: (_, row) => row.pendingStatus !== undefined ? 'Reviewing' : 'updateable' },
        { title: 'Operator', dataIndex: 'operator' }, { title: 'Operation Time', dataIndex: 'operationTime' },
      ]} />
    </section>
  </div>;
}
