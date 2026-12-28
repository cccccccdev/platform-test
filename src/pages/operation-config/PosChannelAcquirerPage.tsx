import RoutingQueryForm from './RoutingQueryForm';
import { Breadcrumb, Button, Collapse, Form, Input, message, Result, Table, Tooltip } from 'antd';
import { useHref, useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { EditOutlined, FileTextOutlined } from '@ant-design/icons';
import { useState } from 'react';
import type { RoutingScope } from '../basic-info/routingCloudStore';
import RoutingHeading from './RoutingHeading';
import { groupPosAcquirers, type AcquirerGroup, type AcquirerQuery } from './posChannelAcquirer';
import { posOperationalSections } from './operationalSections';
import { attributesFor, operationRowKey, useServiceChannelOperations, type OperationalAttributes } from './serviceChannelOperationDemo';
import { useServiceChannelRecords } from './useServiceChannelRecords';

const base = '/operation-config/pos-channel-acquirer';
export default function PosChannelAcquirerPage() {
  const scope = useOutletContext<RoutingScope>();
  const { country, tenant, environment } = scope;
  const detailHref = useHref(base + '/details');
  const [editing, setEditing] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const query = {
    country,
    channel: params.get('channel') ?? '',
    acquirer: params.get('acquirer') ?? '',
  };
  const records = useServiceChannelRecords(environment, country, scope);
  const groups = groupPosAcquirers(records, query);
  const [filters] = Form.useForm<AcquirerQuery>();
  const [messageApi, context] = message.useMessage();
  const submit = useServiceChannelOperations(state => state.submit);

  function detailsUrl(group: AcquirerGroup) {
    const search = new URLSearchParams({ country, tenant, environment, group: group.id, channel: query.channel, acquirer: query.acquirer });
    return detailHref + '?' + search.toString();
  }

  function back() {
    const search = new URLSearchParams(params);
    search.delete('group');
    navigate({ pathname: base, search: search.toString() }, { replace: true });
  }

  if (pathname !== base) {
    const group = groups.find(item => item.id === params.get('group'));
    if (!group) return <Result status="404" title="Channel-Acquirer not found" extra={<Button onClick={back}>Back</Button>} />;
    const locked = group.members.some(row => row.pending);
    const title = 'POS Channel Acquirer - Details';
    function save(values: OperationalAttributes) {
      if (!editing || !group || locked) return;
      try {
        submit(environment, group.members.map(operationRowKey), { type: 'Modify', attributes: values });
        messageApi.success(environment === 'PROD' ? 'Submitted for review.' : 'Saved successfully.');
        setEditing(false);
      } catch (error) {
        messageApi.error((error as Error).message);
      }
    }
    return <div className="operation-config-page pos-acquirer-page">
      {context}
      <div className="availability-monitoring-heading">
        <Breadcrumb items={[{ title: 'Operation Config' }, { title: 'POS Channel Acquirer', onClick: back }, { title }]} />
        <div className="service-channel-attribute-heading">
          <RoutingHeading>{title}</RoutingHeading>
          {!editing && <Button type="primary" icon={<EditOutlined />} disabled={locked} onClick={() => setEditing(true)}>Edit</Button>}
        </div>
      </div>
      <Form key={group.id + editing} className="service-channel-attribute-form" labelAlign="left"
        initialValues={attributesFor(group.members[0])} disabled={!editing || locked} onFinish={save}>
        <Collapse items={posOperationalSections(!editing || locked)} defaultActiveKey={['settlement', 'transaction']} />
        <div className="service-channel-attribute-actions">
          <Button disabled={false} onClick={() => editing ? setEditing(false) : back()}>{editing ? 'Cancel' : 'Back'}</Button>
          {editing && <Button type="primary" htmlType="submit" disabled={locked}>Submit</Button>}
        </div>
      </Form>
    </div>;
  }

  return <div className="operation-config-page pos-acquirer-page">
    {context}
    <div className="availability-monitoring-heading">
      <Breadcrumb items={[{ title: 'Operation Config' }, { title: 'POS Channel Acquirer' }]} />
      <RoutingHeading>POS Channel-Acquirer</RoutingHeading>
    </div>
    <div className="availability-monitoring-content">
      <RoutingQueryForm form={filters} initialValues={query}
        onQuery={values => setParams({ channel: values.channel ?? '', acquirer: values.acquirer ?? '' })}
        onReset={() => {
          filters.setFieldsValue({ channel: '', acquirer: '' });
          setParams({});
        }}>
        <div className="service-channel-operation-filter-grid">
          <Form.Item name="channel" label="Channel"><Input allowClear /></Form.Item>
          <Form.Item name="acquirer" label="Acquirer"><Input allowClear /></Form.Item>
        </div>
      </RoutingQueryForm>
      <section className="availability-monitoring-table-card">
        <Table<AcquirerGroup> className="service-channel-operation-table" rowKey="id" dataSource={groups}
          scroll={{ x: 1230 }} pagination={{ defaultPageSize: 10, showSizeChanger: true, showQuickJumper: true, showTotal: count => `Total ${count} items` }}
          columns={[
            { title: 'Channel-Acquirer', dataIndex: 'channelAcquirer', width: 225 },
            { title: 'Party', dataIndex: 'party' },
            { title: 'Channel', dataIndex: 'channel' },
            { title: 'Acquirer', dataIndex: 'acquirer' },
            { title: 'Operator', dataIndex: 'operator' },
            { title: 'Operation Time', dataIndex: 'operationTime', width: 200 },
            { title: 'Operations', width: 110, render: (_, group) => (
              <Tooltip title="Details">
                <Button type="link" className="service-channel-operation-icon" aria-label="Details" icon={<FileTextOutlined />}
                  href={detailsUrl(group)} target="_blank" rel="noopener noreferrer" />
              </Tooltip>
            ) },
          ]} />
      </section>
    </div>
  </div>;
}
