import { Breadcrumb, Button, Form, Input, message, Modal, Select, Space, Switch, Table } from 'antd';
import type { TableProps } from 'antd';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useBasicInfoReferenceStore } from '../basic-info/basicInfoReferenceStore';
import { useBusinessTypeStore } from '../basic-info/businessTypeReferenceData';
import { useInstitutionReferenceStore } from '../basic-info/institutionReferenceData';
import { defaultInstitutionFilters, defaultPosInstitutionFilters, getInstitutionBulkTargets, parsePosInstitution, queryInstitutions, useServiceChannelInstitutions, type InstitutionBulkFilters, type InstitutionOperation, type InstitutionOperationFilters, type InstitutionOperationEnvironment } from './serviceChannelInstitutionDemo';

const options = (values: string[]) => [...new Set(values)].map((value) => ({ value, label: value }));
type BulkFields = InstitutionBulkFilters & { status: 'ON' | 'OFF' };

export default function ServiceChannelInstitutionPage({ posOnly = false }: { posOnly?: boolean }) {
  const title = posOnly ? 'POS Service Channel Institution' : 'Service Channel Institution';
  const defaults = posOnly ? defaultPosInstitutionFilters : defaultInstitutionFilters;
  const [params] = useSearchParams();
  const env = params.get('environment');
  const environment: InstitutionOperationEnvironment = env === 'DAILY' || env === 'UAT' ? env : 'PROD';
  const records = useServiceChannelInstitutions((state) => state.rowsByEnvironment[environment]);
  const updateStatus = useServiceChannelInstitutions((state) => state.updateStatus);
  const bulkUpdateStatus = useServiceChannelInstitutions((state) => state.bulkUpdateStatus);
  const businessTypes = useBusinessTypeStore((state) => state.records);
  const countries = useBasicInfoReferenceStore((state) => state.countries);
  const institutions = useInstitutionReferenceStore((state) => state.records);
  const [form] = Form.useForm<InstitutionOperationFilters>();
  const [bulkForm] = Form.useForm<BulkFields>();
  const [bulkOpen, setBulkOpen] = useState(false);
  const country = Form.useWatch('country', form) ?? defaults.country;
  const [query, setQuery] = useState<InstitutionOperationFilters>(defaults);
  const [messageApi, messageContext] = message.useMessage();
  const rows = queryInstitutions(records, posOnly ? { ...query, businessType: 'POS' } : query);
  const institutionNames = [...records.filter((row) => row.country === country).map((row) => row.institutionName), ...institutions.filter((item) => item.country === country).map((item) => item.name)];
  const countryOptions = options(countries.map((item) => item.code));
  const businessTypeOptions = options(businessTypes.map((item) => item.businessType));
  const statusMessage = environment === 'PROD' ? 'Submitted for review.' : 'Saved successfully.';

  function saveBulk(values: BulkFields) {
    const { status, ...filters } = values;
    const targets = getInstitutionBulkTargets(records, posOnly, filters);
    if (!targets.length) { messageApi.warning('No matching institution relations.'); return; }
    try {
      bulkUpdateStatus(environment, targets.map((row) => row.id), status === 'ON');
      messageApi.success(statusMessage);
      setBulkOpen(false);
    } catch (error) { messageApi.error((error as Error).message); }
  }

  const commonColumns: TableProps<InstitutionOperation>['columns'] = [
    { title: 'Updatable Status', render: (_, row) => row.pendingStatus === undefined ? 'updateable' : 'Reviewing' },
    { title: 'Route Status', render: (_, row) => <Switch checked={row.routeEnabled} disabled={row.pendingStatus !== undefined} aria-label={`Route Status ${row.serviceChannel} ${row.institutionCode}`} onChange={(enabled) => {
      try { updateStatus(environment, row.id, enabled); messageApi.success(statusMessage); }
      catch (error) { messageApi.error((error as Error).message); }
    }} /> },
  ];
  const columns: TableProps<InstitutionOperation>['columns'] = posOnly ? [
    { title: 'Service Channel', dataIndex: 'serviceChannel', width: 280 }, { title: 'Country', dataIndex: 'country' },
    { title: 'Acquirer', render: (_, row) => parsePosInstitution(row).acquirer },
    { title: 'PTSP', render: (_, row) => parsePosInstitution(row).ptsp },
    { title: 'Processor', render: (_, row) => parsePosInstitution(row).processor },
    { title: 'Issuer Bank', render: (_, row) => parsePosInstitution(row).issuerBank },
    { title: 'Card Scheme', render: (_, row) => parsePosInstitution(row).cardScheme },
    ...commonColumns,
  ] : [
    { title: 'Service Channel', dataIndex: 'serviceChannel', width: 260 }, { title: 'Business Type', dataIndex: 'businessType' }, { title: 'Country', dataIndex: 'country' },
    { title: 'Institution Code', dataIndex: 'institutionCode' }, { title: 'Institution Name', dataIndex: 'institutionName' },
    ...commonColumns, { title: 'Operator', dataIndex: 'operator' }, { title: 'Operation Time', dataIndex: 'operationTime' },
  ];
  const serviceFilter = <Form.Item label="Service" name="service"><Input allowClear /></Form.Item>;
  const countryFilter = <Form.Item label="Country" name="country"><Select allowClear showSearch options={countryOptions} onChange={() => form.setFieldValue('institutionName', undefined)} /></Form.Item>;

  return <div className="operation-config-page">
    {messageContext}
    <div className="availability-monitoring-heading asset-route-heading">
      <Breadcrumb items={[{ title: 'Operation Config' }, { title }]} />
      <h1>{title}</h1>
    </div>
    <div className="availability-monitoring-content">
      <Form form={form} initialValues={defaults} onFinish={setQuery} className="availability-monitoring-filter-card">
        <div className={posOnly ? 'service-channel-operation-filter-grid' : 'asset-route-filter-grid'}>
          <Form.Item label="Service Channel" name="serviceChannel"><Input /></Form.Item>
          {posOnly ? <>{serviceFilter}{countryFilter}</> : <>
            <Form.Item label="Business Type" name="businessType"><Select allowClear showSearch options={businessTypeOptions} /></Form.Item>
            {countryFilter}{serviceFilter}
            <Form.Item label="Institution Name" name="institutionName"><Select allowClear showSearch options={options(institutionNames)} /></Form.Item>
          </>}
          <Space className="route-event-filter-actions asset-route-filter-actions"><Button onClick={() => { form.resetFields(); setQuery(defaults); }}>Reset</Button><Button type="primary" htmlType="submit">Query</Button></Space>
        </div>
      </Form>
      <section className="availability-monitoring-table-card">
        <div className="service-channel-institution-actions"><Button type="primary" onClick={() => { bulkForm.resetFields(); setBulkOpen(true); }}>Bulk</Button></div>
        <Table<InstitutionOperation> className="service-channel-operation-table" rowKey="id" dataSource={rows} scroll={{ x: 1250 }} pagination={{ defaultPageSize: 10, showSizeChanger: true, showQuickJumper: true, showTotal: (total) => `Total ${total} items` }} columns={columns} />
      </section>
    </div>
    <Modal title="Bulk Operation" open={bulkOpen} forceRender onCancel={() => setBulkOpen(false)} onOk={() => bulkForm.submit()} width={520}>
      <Form form={bulkForm} labelCol={{ span: 6 }} wrapperCol={{ span: 18 }} onFinish={saveBulk} className="service-channel-operation-dialog">
        {posOnly ? <>
          <Form.Item label="Issuer Bank" name="issuerBank" rules={[{ required: true, whitespace: true }]}><Input /></Form.Item>
          <Form.Item label="Card Scheme" name="cardScheme" rules={[{ required: true, whitespace: true }]}><Input /></Form.Item>
        </> : <Form.Item label="Institution Name" name="institutionName" rules={[{ required: true }]}>
          <Select allowClear showSearch options={options(records.filter((row) => row.businessType !== 'POS').map((row) => row.institutionName))} />
        </Form.Item>}
        <Form.Item label="Country" name="country"><Select allowClear showSearch options={countryOptions} /></Form.Item>
        {!posOnly && <Form.Item label="Business Type" name="businessType"><Select allowClear showSearch options={businessTypeOptions.filter((option) => option.value !== 'POS')} /></Form.Item>}
        <Form.Item label="Service" name="service"><Input /></Form.Item>
        <Form.Item label="Status" name="status" rules={[{ required: true }]}><Select options={options(['ON', 'OFF'])} /></Form.Item>
      </Form>
    </Modal>
  </div>;
}
