import { Form, Select } from 'antd';
import { useBusinessTypeStore } from '../basic-info/businessTypeReferenceData';
import { useServiceStore } from '../basic-info/serviceStore';

type Props = {
  required?: boolean;
  bulkMode?: 'pos' | 'non-pos';
  servicesWithoutBusinessType?: string[];
  onBusinessTypeChange?: () => void;
  onServiceChange?: () => void;
};

export default function RoutingServiceFields({
  required = false, bulkMode, servicesWithoutBusinessType, onBusinessTypeChange, onServiceChange,
}: Props) {
  const form = Form.useFormInstance();
  const businessType = Form.useWatch('businessType', form);
  const businessTypes = useBusinessTypeStore(state => state.records);
  const services = useServiceStore(state => state.records);
  const businessTypeOptions = businessTypes
    .filter(row => bulkMode !== 'non-pos' || row.businessType !== 'POS')
    .map(row => ({ value: row.businessType }));
  const names = new Set(businessType
    ? (services[businessType] ?? []).map(item => item.name)
    : servicesWithoutBusinessType);

  return <>
    <Form.Item label="Business Type" name="businessType" rules={[{ required }]}>
      <Select disabled={bulkMode === 'pos'} allowClear={bulkMode !== 'pos'} showSearch options={businessTypeOptions}
        onChange={() => {
          form.setFieldValue('service', undefined);
          onBusinessTypeChange?.();
        }} />
    </Form.Item>
    <Form.Item label="Service" name="service" rules={[{ required }]}>
      <Select allowClear showSearch disabled={!businessType && !servicesWithoutBusinessType?.length} onChange={onServiceChange}
        options={Array.from(names, value => ({ value }))} />
    </Form.Item>
  </>;
}
