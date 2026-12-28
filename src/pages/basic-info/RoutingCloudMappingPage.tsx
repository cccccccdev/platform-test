import { Breadcrumb, Button, Form, Modal, Select, Table } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { groupCloudOptions } from '../channel-integration/cloudDeployment';
import { useBasicInfoReferenceStore } from './basicInfoReferenceStore';
import { getTenantOptionsByCountry } from './partyTenantReferenceData';
import { useRoutingCloudStore, type RoutingCloudMapping } from './routingCloudStore';

const options = (values: string[]) => [...new Set(values)].map(value => ({ value, label: value }));

export default function RoutingCloudMappingPage() {
  const { mappings, save } = useRoutingCloudStore();
  const countries = useBasicInfoReferenceStore(state => state.countries);
  const [form] = Form.useForm<RoutingCloudMapping>();
  const [editing, setEditing] = useState<RoutingCloudMapping | 'new'>();
  const [open, setOpen] = useState(false);
  const country = Form.useWatch('country', form);
  const tenant = Form.useWatch('tenant', form);
  const cloud = Form.useWatch('cloud', form);
  const tenantOptions = country ? getTenantOptionsByCountry(country) : [];
  const creating = editing === 'new';
  const duplicate = creating && mappings.find(row => row.country === country && row.tenant === tenant);
  const validCloud = groupCloudOptions.some(option => option.value === cloud);
  const canSave = countries.some(item => item.code === country) &&
    tenantOptions.some(option => option.value === tenant) && validCloud && !duplicate;

  function show(record: RoutingCloudMapping | 'new') {
    form.resetFields();
    if (record !== 'new') form.setFieldsValue(record);
    setEditing(record);
    setOpen(true);
  }

  function columnFilter(field: keyof RoutingCloudMapping) {
    return {
      filters: [...new Set(mappings.map(row => row[field]))].sort().map(value => ({ text: value, value })),
      filterSearch: true,
      onFilter: (value: string | number | boolean | bigint, row: RoutingCloudMapping) => row[field] === value,
    };
  }

  return <div className="basic-country-page">
    <section className="basic-country-heading">
      <Breadcrumb items={[{ title: 'Basic Info' }, { title: 'Cloud Info' }]} />
      <h1>Cloud Info</h1>
    </section>
    <div className="basic-country-table-wrap">
      <div className="basic-country-actions">
        <Button type="primary" icon={<PlusOutlined />} onClick={() => show('new')}>Create</Button>
      </div>
      <Table<RoutingCloudMapping> className="basic-country-table" rowKey={row => `${row.country}:${row.tenant}`}
        dataSource={mappings} pagination={{ pageSize: 10, showTotal: total => `Total ${total} items` }}
        columns={[
          { title: 'Country', dataIndex: 'country', ...columnFilter('country'),
            render: value => <span className="cloud-info-key">{value}</span> },
          { title: 'Tenant', dataIndex: 'tenant', ...columnFilter('tenant'),
            render: value => <span className="cloud-info-key">{value}</span> },
          { title: 'Cloud', dataIndex: 'cloud', ...columnFilter('cloud'),
            render: value => <span className="cloud-info-target">{value}</span> },
          { title: 'Operation', width: 140, render: (_, row) => <Button type="link" onClick={() => show(row)}>Edit</Button> },
        ]}
      />
    </div>
    <Modal title={creating ? 'Create Mapping' : 'Edit Mapping'} open={open} okText="Save" width={560}
      forceRender okButtonProps={{ disabled: !canSave }} onCancel={() => setOpen(false)} onOk={() => form.submit()}>
      <Form form={form} labelCol={{ span: 7 }} wrapperCol={{ span: 15 }} onFinish={record => {
        if (!canSave) return;
        save(record);
        setOpen(false);
      }}>
        <Form.Item label="Country" name="country" rules={[{ required: true }]}>
          <Select disabled={!creating} showSearch options={options(countries.map(item => item.code))}
            onChange={() => form.setFieldValue('tenant', undefined)} />
        </Form.Item>
        <Form.Item label="Tenant" name="tenant" rules={[{ required: true }]}
          validateStatus={duplicate ? 'error' : undefined}
          help={duplicate ? `${country} + ${tenant} already maps to ${duplicate.cloud}. Edit the existing mapping instead.` : undefined}>
          <Select disabled={!creating || !country} showSearch options={tenantOptions}
            placeholder={country ? 'Select Tenant' : 'Select Country first'} notFoundContent="No tenants configured for this country" />
        </Form.Item>
        <Form.Item label="Cloud" name="cloud" rules={[{ required: true }]}
          help={cloud && !validCloud ? 'This cloud is no longer available. Select a current deployment cloud.' : undefined}>
          <Select showSearch options={groupCloudOptions} />
        </Form.Item>
      </Form>
    </Modal>
  </div>;
}
