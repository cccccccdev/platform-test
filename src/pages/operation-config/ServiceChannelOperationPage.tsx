import FileListModal from '../../components/FileListModal';
import { downloadServiceChannels, queueServiceChannelExport, readServiceChannelFiles } from './serviceChannelExport';
import RoutingQueryForm from './RoutingQueryForm';
import RoutingServiceFields from './RoutingServiceFields';
import { Breadcrumb, Button, Form, Input, InputNumber, message, Modal, Select, Space, Switch, Table, Tag, Tooltip } from 'antd';
import { DownloadOutlined, ControlOutlined, FileTextOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { useHref, useOutletContext } from 'react-router-dom';
import type { RoutingScope } from '../basic-info/routingCloudStore';
import { useServiceChannelRecords } from './useServiceChannelRecords';
import { defaultOperationFilters, operationRowKey, queryServiceChannelOperations, useServiceChannelOperations, type OperationEnvironment, type OperationFilters, type ServiceChannelOperation } from './serviceChannelOperationDemo';

type ConfigFields = { priority: number; weight: number };
const options = (values: string[]) => values.map((value) => ({ value, label: value }));

export default function ServiceChannelOperationPage() {
  const scope=useOutletContext<RoutingScope|undefined>();
  if(!scope)return <div className="operation-config-placeholder">Please select Country and Tenant.</div>;
  return <ServiceChannelContent key={`${scope.country}:${scope.tenant}:${scope.cloud}:${scope.environment}`} scope={scope}/>;
}
function ServiceChannelContent({scope}:{scope:RoutingScope}) {
  const detailHref=useHref('/operation-config/business-type-service-channel/details');
  const environment:OperationEnvironment=scope.environment;
  const records = useServiceChannelRecords(environment, scope.country, scope);
  const submit = useServiceChannelOperations(state => state.submit);
  const [filters] = Form.useForm<OperationFilters>();
  const [configForm] = Form.useForm<ConfigFields>();
  const defaults=scope.country==='GSA'?{country:scope.country,businessType:'STABLECOIN',service:'PAY_OUT'}:{...defaultOperationFilters,country:scope.country};
  const [exportOpen, setExportOpen] = useState(false);
  const [files, setFiles] = useState<ReturnType<typeof readServiceChannelFiles>>();
  const [query, setQuery] = useState<OperationFilters>(defaults);
  const [config, setConfig] = useState<ServiceChannelOperation>();
  const [messageApi, messageContext] = message.useMessage();
  const rows = queryServiceChannelOperations(records, query);

  function openFileList() {
    try {
      setFiles(readServiceChannelFiles(scope));
    } catch {
      messageApi.error('Unable to load File List. Please try again.');
    }
  }

  function channelDetailsUrl(row: ServiceChannelOperation, mode: 'detail' | 'modify') {
    const search = new URLSearchParams({ record: operationRowKey(row), mode, environment, country: scope.country, tenant: scope.tenant });
    return `${detailHref}?${search.toString()}`;
  }

  function runQuery(values: OperationFilters) {
    try {
      const next = { ...values, country: scope.country };
      queryServiceChannelOperations(records, next);
      setQuery(next);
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
    <div className="availability-monitoring-heading asset-route-heading">
      <Breadcrumb items={[{ title: 'Operation Config' }, { title: 'Service Channel' }]} />
      <div className="routing-page-heading-row">
        <h1>Service Channel Information</h1>
        <Tag color="green">{scope.country} - {scope.tenant} - {scope.environment}</Tag>
        <Space style={{ marginLeft: 'auto' }}>
          <Button onClick={openFileList}>File List</Button>
          <Button icon={<DownloadOutlined />} disabled={!records.length} onClick={() => setExportOpen(true)}>Export</Button>
        </Space>
      </div>
    </div>
    <div className="availability-monitoring-content">
      <RoutingQueryForm form={filters} initialValues={defaults} onQuery={runQuery} requiredFields={['businessType', 'service']}>
        <div className="service-channel-operation-filter-grid">
          <RoutingServiceFields required />
          <Form.Item label="Service Channel" name="serviceChannel"><Input /></Form.Item>
        </div>
      </RoutingQueryForm>
      <section className="availability-monitoring-table-card service-channel-operation-table-card">
        <Table<typeof records[number]> className="service-channel-operation-table" rowKey={operationRowKey} dataSource={rows} scroll={{ x: 1450 }}
          columns={[
            { title: 'Service Channel', dataIndex: 'serviceChannel', width: 340 },
            { title: 'Ability', dataIndex: 'ability', width: 180 },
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
            { title: 'Operations', fixed: 'right', width: 108, render: (_, row) => <Space size={4}>
              <Tooltip title="Details"><Button type="link" className="service-channel-operation-icon" aria-label="Details" icon={<FileTextOutlined />} href={channelDetailsUrl(row, 'detail')} target="_blank" rel="noopener noreferrer" /></Tooltip>
              <Tooltip title="Priority & Weight"><span><Button type="link" className="service-channel-operation-icon" aria-label="Priority & Weight" icon={<ControlOutlined />} disabled={Boolean(row.pending)} onClick={() => openConfig(row)} /></span></Tooltip>
            </Space> },
          ]} />
      </section>
    </div>
    <FileListModal open={Boolean(files)} files={files ?? []} onClose={() => setFiles(undefined)} onDownload={downloadServiceChannels} />
    <Modal title="Export Service Channels" open={exportOpen} okText="Export"
      onCancel={() => setExportOpen(false)}
      onOk={() => {
        try {
          queueServiceChannelExport(scope, records);
          setExportOpen(false);
          messageApi.success('Export task added. Download the file from File List when ready.');
        } catch {
          messageApi.error('Export failed. Please try again.');
        }
      }}>
      <p>All Service Channel information for Country <strong>{scope.country}</strong>, Tenant <strong>{scope.tenant}</strong> and Env <strong>{environment}</strong> will be exported. Download the file from File List when ready.</p>
    </Modal>
    <Modal forceRender title="Priority & Weight" open={Boolean(config)} width={520} onCancel={() => setConfig(undefined)} onOk={() => configForm.submit()}>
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
