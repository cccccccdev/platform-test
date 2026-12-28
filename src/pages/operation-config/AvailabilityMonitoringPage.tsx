import RoutingQueryForm from './RoutingQueryForm';
import RoutingServiceFields from './RoutingServiceFields';
import RoutingHeading from './RoutingHeading';
import { inOperationScope, type OperationScope } from './operationScope';
import { useMemo, useState } from 'react';
import { Breadcrumb, Button, Form, Input, Popconfirm, Select, Space, Switch, Table, message } from 'antd';
import { useOutletContext, useNavigate } from 'react-router-dom';
import {
  type AvailabilityMonitoringRecord,
  type AvailabilityMonitoringStatus,
  useAvailabilityMonitoringStore,
} from './availabilityMonitoringDemo';

type AvailabilityMonitoringFilters = {
  businessType?: string;
  service?: string;
  serviceChannel?: string;
  status?: AvailabilityMonitoringStatus;
};

const normalize = (value: string) => value.trim().toLowerCase();

export default function AvailabilityMonitoringPage() {
  const navigate = useNavigate();
  const scope = useOutletContext<OperationScope>();
  const allRecords = useAvailabilityMonitoringStore((state) => state.records);
  const records = useMemo(() => allRecords.filter(row => inOperationScope(row, scope)), [allRecords, scope]);
  const deleteRecord = useAvailabilityMonitoringStore((state) => state.deleteRecord);
  const setStatus = useAvailabilityMonitoringStore((state) => state.setStatus);
  const [form] = Form.useForm<AvailabilityMonitoringFilters>();
  const [query, setQuery] = useState<AvailabilityMonitoringFilters>({});

  const filteredRecords = useMemo(() => records.filter((record) => {
    if (query.businessType && record.businessType !== query.businessType) return false;
    if (query.status && record.status !== query.status) return false;
    if (query.service && record.service !== query.service) return false;
    if (query.serviceChannel && !normalize(record.serviceChannel).includes(normalize(query.serviceChannel))) return false;
    return true;
  }), [query, records]);

  return (
    <div className="operation-config-page availability-monitoring-page">
      <div className="availability-monitoring-heading">
        <Breadcrumb items={[
          { title: 'Operation Config' },
          { title: 'Availability Monitoring' },
        ]} />
        <RoutingHeading>Availability Monitoring</RoutingHeading>
      </div>

      <div className="availability-monitoring-content">
        <RoutingQueryForm form={form} onQuery={setQuery} onReset={() => setQuery({})}>
          <div className="asset-route-filter-grid">
            <Form.Item label="Service Channel" name="serviceChannel"><Input allowClear /></Form.Item>
            <RoutingServiceFields />
            <Form.Item label="Status" name="status">
              <Select allowClear options={[{ value: 'ON' }, { value: 'OFF' }]} />
            </Form.Item>
          </div>
        </RoutingQueryForm>

        <section className="availability-monitoring-table-card">
          <Button
            type="primary"
            className="availability-monitoring-create"
            onClick={() => navigate('/operation-config/availability-monitoring/create')}
          >
            Create
          </Button>
          <Table<AvailabilityMonitoringRecord>
            className="availability-monitoring-table"
            dataSource={filteredRecords}
            rowKey="id"
            scroll={{ x: 1910 }}
            pagination={{
              pageSize: 10,
              showSizeChanger: true,
              showQuickJumper: true,
              pageSizeOptions: [10, 20, 50],
              showTotal: (total) => `Total ${total} items`,
            }}
            columns={[
              { title: 'ID', dataIndex: 'id', width: 100 },
              { title: 'Business Type', dataIndex: 'businessType', width: 180 },
              { title: 'Service', dataIndex: 'service', width: 180 },
              { title: 'Service Channel', dataIndex: 'serviceChannel', width: 360 },
              { title: 'Priority', dataIndex: 'priority', width: 100 },
              { title: 'Country', dataIndex: 'country', width: 100 },
              { title: 'Operator', dataIndex: 'operator', width: 170 },
              { title: 'Create time', dataIndex: 'createTime', width: 190 },
              { title: 'Update time', dataIndex: 'updateTime', width: 190 },
              {
                title: 'Status',
                dataIndex: 'status',
                width: 100,
                render: (status: AvailabilityMonitoringStatus, record) => (
                  <Switch
                    aria-label={`Status for availability monitoring record ${record.id}`}
                    checked={status === 'ON'}
                    onChange={(checked) => {
                      setStatus(record.id, checked ? 'ON' : 'OFF');
                      message.success(`Record ${record.id} is now ${checked ? 'ON' : 'OFF'}.`);
                    }}
                  />
                ),
              },
              {
                title: 'Operation',
                key: 'operation',
                width: 180,
                fixed: 'right',
                render: (_, record) => {
                  return (
                    <Space size="middle">
                    <Button
                      type="link"
                      onClick={() => navigate(`/operation-config/availability-monitoring/${record.id}/modify`)}
                    >
                      Modify
                    </Button>
                    <Popconfirm
                      title="Delete this availability monitoring record?"
                      description="This operation only changes the current Demo data."
                      okText="Delete"
                      cancelText="Cancel"
                      onConfirm={() => {
                        deleteRecord(record.id);
                        message.success(`Record ${record.id} deleted.`);
                      }}
                    >
                      <Button type="link" danger>Delete</Button>
                    </Popconfirm>
                  </Space>
                  );
                },
              },
            ]}
          />
        </section>
      </div>
    </div>
  );
}
