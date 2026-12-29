import RoutingQueryForm from './RoutingQueryForm';
import RoutingServiceFields from './RoutingServiceFields';
import { Breadcrumb, Button, Form, Input, message, Modal, Select, Switch, Table, Tag } from 'antd';
import type { TableProps } from 'antd';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { RoutingScope } from '../basic-info/routingCloudStore';
import { projectRoutingRelations, useRoutingServiceSupportStore } from '../channel-integration/routingServiceSupportStore';
import RoutingQueryContext from './RoutingQueryContext';
import { useInstitutionReferenceStore } from '../basic-info/institutionReferenceData';
import { getInstitutionBulkTargets, parsePosInstitution, queryInstitutions, type InstitutionBulkFilters, type InstitutionOperation, type InstitutionOperationFilters } from './serviceChannelInstitutionDemo';

const options = (values: string[]) => [...new Set(values.filter(Boolean))].map(value => ({ value, label: value }));
type BulkFields = InstitutionBulkFilters & { status: 'ON' | 'OFF' };
const statusOptions = options(['ON', 'OFF']);
export default function ServiceChannelInstitutionPage() {
  const scope = useOutletContext<RoutingScope | undefined>();
  if (!scope) return <div className="operation-config-placeholder">Please select Country and Tenant.</div>;
  return <InstitutionContent key={`${scope.country}:${scope.tenant}:${scope.cloud}:${scope.environment}`} scope={scope} />;
}

function InstitutionContent({ scope }: { scope: RoutingScope }) {
  const { channels, bindings, relations, updateStatus } = useRoutingServiceSupportStore();
  const records: InstitutionOperation[] = projectRoutingRelations(scope, channels, bindings, relations)
    .filter(row => row.kind === 'institution')
    .map(row => ({
      ...row, id: row.key, institutionName: row.institutionName ?? '', operationTime: row.operationTime ?? '',
    }));
  const institutions = useInstitutionReferenceStore(state => state.records);
  const [form] = Form.useForm<InstitutionOperationFilters>();
  const [bulkForm] = Form.useForm<BulkFields>();
  const [query, setQuery] = useState<InstitutionOperationFilters>();
  const [bulkOpen, setBulkOpen] = useState(false);
  const businessType = Form.useWatch('businessType', form);
  const bulkValues = Form.useWatch([], bulkForm) as Partial<BulkFields> | undefined;
  const pos = query?.businessType === 'POS';
  const rows = query ? queryInstitutions(records, query) : [];
  const institutionNames = options([
    ...records.filter(row => row.businessType === businessType).map(row => row.institutionName),
    ...institutions.filter(item => item.country === scope.country).map(item => item.name),
  ]);
  const [messageApi, messageContext] = message.useMessage();
  const statusMessage = scope.environment === 'PROD' ? 'Submitted for review.' : 'Saved successfully.';

  function changeBusinessType() {
    form.setFieldsValue({
      serviceChannel: undefined, institutionName: undefined,
    });
    setQuery(undefined);
  }

  function openBulk() {
    if (!query) return;
    bulkForm.resetFields();
    bulkForm.setFieldsValue({ businessType: query.businessType, service: query.service });
    setBulkOpen(true);
  }

  function bulkTargets(values: InstitutionBulkFilters) {
    if (!query?.businessType) return [];
    return getInstitutionBulkTargets(records, { ...values, country: scope.country }, query.businessType);
  }

  const matching = bulkTargets(bulkValues ?? {});
  const hasChanges = matching.some(row => row.routeEnabled !== (bulkValues?.status === 'ON'));
  const reviewing = matching.some(row => row.pendingStatus !== undefined);
  const bulkRecords = records.filter(row => (row.businessType === 'POS') === pos
    && (!bulkValues?.businessType || row.businessType === bulkValues.businessType));
  const bulkInstitutionNames = options(bulkRecords
    .filter(row => !bulkValues?.service || row.service === bulkValues.service)
    .map(row => row.institutionName));

  function saveBulk(values: BulkFields) {
    const targets = bulkTargets(values);
    if (!targets.length) {
      messageApi.warning('No matching institution relations.');
      return;
    }
    try {
      if (targets.some(row => row.pendingStatus !== undefined)) throw new Error('A configuration is under review.');
      updateStatus(targets.map(row => row.id), values.status === 'ON');
      messageApi.success(statusMessage);
      setBulkOpen(false);
    } catch (error) {
      messageApi.error((error as Error).message);
    }
  }

  const columns: TableProps<InstitutionOperation>['columns'] = [
    { title: 'Service Channel', dataIndex: 'serviceChannel', width: 330 },
    { title: 'Party', dataIndex: 'party', width: 135 },
    ...(pos ? [
      { title: 'Acquirer', render: (_: unknown, row: InstitutionOperation) => parsePosInstitution(row).acquirer },
      { title: 'PTSP', render: (_: unknown, row: InstitutionOperation) => parsePosInstitution(row).ptsp },
      { title: 'Processor', render: (_: unknown, row: InstitutionOperation) => parsePosInstitution(row).processor },
      { title: 'Issuer Bank', width: 220, render: (_: unknown, row: InstitutionOperation) => {
        const { issuerBank } = parsePosInstitution(row);
        return row.institutionName ? `${row.institutionName} (${issuerBank})` : issuerBank;
      } },
      { title: 'Card Scheme', render: (_: unknown, row: InstitutionOperation) => parsePosInstitution(row).cardScheme },
    ] : [
      { title: 'Institution Code', dataIndex: 'institutionCode' },
      { title: 'Institution Name', dataIndex: 'institutionName' },
    ]),
    { title: 'Updatable Status', render: (_, row) => row.pendingStatus === undefined ? 'updateable' : 'Reviewing' },
    { title: 'Route Status', render: (_, row) => <Switch checked={row.routeEnabled} disabled={row.pendingStatus !== undefined}
      aria-label={`Route Status ${row.serviceChannel} ${row.institutionCode}`} onChange={enabled => {
        try {
          updateStatus([row.id], enabled);
          messageApi.success(statusMessage);
        } catch (error) {
          messageApi.error((error as Error).message);
        }
      }} /> },
    { title: 'Operator', dataIndex: 'operator' },
    { title: 'Operation Time', dataIndex: 'operationTime', width: 175 },
  ];

  return <div className="operation-config-page">
    {messageContext}
    <div className="availability-monitoring-heading asset-route-heading">
      <Breadcrumb items={[{ title: 'Operation Config' }, { title: 'Service Channel Institution' }]} />
      <div className="routing-page-heading-row"><h1>Service Channel Institution</h1><Tag color="green">{scope.country} - {scope.tenant} - {scope.environment}</Tag></div>
    </div>
    <div className="availability-monitoring-content">
      <RoutingQueryForm form={form} onQuery={values => setQuery({ ...values, country: scope.country })} requiredFields={['businessType', 'service']} onReset={() => setQuery(undefined)}>
        <div className="asset-route-filter-grid">
          <RoutingServiceFields required onBusinessTypeChange={changeBusinessType} onServiceChange={() => setQuery(undefined)} />
          {businessType && <>
            <Form.Item label="Service Channel" name="serviceChannel" preserve={false}><Input allowClear /></Form.Item>
            {businessType !== 'POS' && <Form.Item label="Institution Name" name="institutionName" preserve={false}>
              <Select allowClear showSearch options={institutionNames} />
            </Form.Item>}
          </>}
        </div>
      </RoutingQueryForm>
      {query && <section className="availability-monitoring-table-card">
        <div className="service-channel-institution-actions">
          <Button type="primary" onClick={openBulk}>Bulk</Button>
        </div>
        <Table<InstitutionOperation> className="service-channel-operation-table" rowKey="id" dataSource={rows}
          scroll={{ x: pos ? 1680 : 1250 }} pagination={{ defaultPageSize: 10, showSizeChanger: true, showQuickJumper: true, showTotal: total => `Total ${total} items` }}
          columns={columns} />
      </section>}
    </div>
    <Modal title="Bulk Operation" open={bulkOpen} forceRender onCancel={() => setBulkOpen(false)}
      onOk={() => bulkForm.submit()} okButtonProps={{ disabled: !bulkValues?.status || !hasChanges || reviewing }} width={600}>
      <RoutingQueryContext query={{ country: scope.country, tenant: scope.tenant, environment: scope.environment }} />
      <Form form={bulkForm} labelCol={{ span: 7 }} wrapperCol={{ span: 17 }} onFinish={saveBulk} className="service-channel-operation-dialog">
        <RoutingServiceFields bulkMode={pos ? 'pos' : 'non-pos'} servicesWithoutBusinessType={bulkRecords.map(row => row.service)}
          onBusinessTypeChange={() => bulkForm.setFieldsValue({ institutionName: undefined, issuerBank: undefined, cardScheme: undefined })}
          onServiceChange={() => bulkForm.setFieldValue('institutionName', undefined)} />
        {pos ? <>
          <Form.Item label="Issuer Bank" name="issuerBank" rules={[{ required: true, whitespace: true }]} preserve={false}>
            <Input placeholder="Bank code or name" />
          </Form.Item>
          <Form.Item label="Card Scheme" name="cardScheme" rules={[{ required: true, whitespace: true }]} preserve={false}><Input /></Form.Item>
        </> : <Form.Item label="Institution Name" name="institutionName" rules={[{ required: true }]} preserve={false}>
          <Select allowClear showSearch options={bulkInstitutionNames} />
        </Form.Item>}
        <Form.Item label="Status" name="status" rules={[{ required: true }]}><Select options={statusOptions} /></Form.Item>
      </Form>
    </Modal>
  </div>;
}
