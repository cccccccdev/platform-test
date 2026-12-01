import { useState } from 'react';
import { Alert, Button, Drawer, Form, Select, Space, Tag, Tooltip } from 'antd';
import { InfoCircleOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { ArrayElementModal, ArrayPathPreview, pathUnderArray, type ArrayElementChoice, type FixedArrayElement } from './ArrayElementSelect';

const spiPublicFieldOptions = [
  { label: 'merchantId', value: 'spi.request.merchantId' },
  { label: 'reference', value: 'spi.request.reference' },
  { label: 'customerId', value: 'spi.request.customerId' },
  { label: 'accountNumber', value: 'spi.request.accountNumber' },
];

const extraRequestFieldOptions = [
  { label: 'merchantId', value: 'extraRequest.merchantId' },
  { label: 'merchantName', value: 'extraRequest.merchantName' },
  { label: 'customerPhone', value: 'extraRequest.customerPhone' },
];

/** 数组下字段：选中后需声明取哪个元素（无 `*`），下方展示 `[n]` 方括号预览。 */
const arrayFieldGroups = [
  {
    label: 'SPI Request · subOrderList items',
    options: [
      { label: 'subOrderList._items.identity.requestReference', value: 'spi.request.subOrderList._items.identity.requestReference' },
      { label: 'subOrderList._items.feature.featureValue', value: 'spi.request.subOrderList._items.feature.featureValue' },
    ],
  },
  {
    label: 'Order · mobileNumberList items',
    options: [{ label: 'extraRequest.mobileNumberList._items', value: '_order.extraRequest.mobileNumberList._items' }],
  },
];

const internalMerchantIdOptions = [
  { label: 'SPI Public Fields', options: spiPublicFieldOptions },
  { label: 'extraRequest', options: extraRequestFieldOptions },
  ...arrayFieldGroups,
];

const spiRequestFieldOptions = [
  { label: 'SPI Public Fields', options: spiPublicFieldOptions },
  {
    label: 'extraRequest',
    options: [
      ...extraRequestFieldOptions,
      {
        label: 'extraRequest.extend.threeDSRequiredType',
        value: 'extraRequest.extend.threeDSRequiredType',
      },
    ],
  },
  ...arrayFieldGroups,
];

const autoMerchantIdOptions = [
  {
    label: 'Use channelMerchantId (3DS)',
    value: 'CHANNEL_MERCHANT_ID',
  },
  {
    label: 'Use non3dsChannelMerchantId (non-3DS)',
    value: 'NON3DS_CHANNEL_MERCHANT_ID',
  },
];

type ElementValue = { choice?: ArrayElementChoice; index?: number };
type FieldName = 'internalMerchantId' | 'threeDSRequiredTypeField';

type Props = {
  open: boolean;
  initialValues?: Record<string, unknown>;
  readOnly?: boolean;
  onClose: () => void;
  onSave: (config: Record<string, unknown>) => void;
};

export default function LoadChannelMerchantInfoDrawer({ open, initialValues = {}, readOnly = false, onClose, onSave }: Props) {
  const [form] = Form.useForm();
  const internalMerchantId = Form.useWatch('internalMerchantId', form);
  const threeDSRequiredTypeField = Form.useWatch('threeDSRequiredTypeField', form);
  // 数组元素声明存本地 state：不可见字段写入后 Form.useWatch 快照会滞后一拍。
  const [elements, setElements] = useState<Record<FieldName, ElementValue>>({
    internalMerchantId: {
      choice: initialValues.internalMerchantIdElementChoice as FixedArrayElement | undefined,
      index: initialValues.internalMerchantIdElementIndex as number | undefined,
    },
    threeDSRequiredTypeField: {
      choice: initialValues.threeDSRequiredTypeElementChoice as FixedArrayElement | undefined,
      index: initialValues.threeDSRequiredTypeElementIndex as number | undefined,
    },
  });
  const [arrayModal, setArrayModal] = useState<{ field: FieldName; path: string; choice: ArrayElementChoice; index: number } | null>(null);

  const setElement = (field: FieldName, element: ElementValue) => setElements((current) => ({ ...current, [field]: element }));

  /** 选中数组下字段 → 弹窗声明下标；普通字段清掉旧声明。 */
  const onFieldChange = (field: FieldName, value: string | undefined) => {
    if (field === 'threeDSRequiredTypeField' && !value) form.setFieldValue('merchantIdForAuto', undefined);
    if (value && pathUnderArray(value)) {
      const current = elements[field];
      setArrayModal({
        field,
        path: value,
        choice: current.choice ?? 'custom',
        index: typeof current.index === 'number' && current.index >= 0 ? current.index : 0,
      });
    } else {
      setElement(field, {});
    }
  };

  /** 级联/选择器下方的方括号预览 + Change 入口（仅数组下字段显示）。 */
  const elementHint = (field: FieldName, value: string | undefined) => {
    if (!value || !pathUnderArray(value)) return null;
    const element = elements[field];
    return <div style={{ marginTop: 2, fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#8c8c8c', display: 'flex', alignItems: 'center', gap: 4 }}>
      <ArrayPathPreview path={value} choice={element.choice ?? 'custom'} index={element.index} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} />
      <Button
        type="link"
        size="small"
        disabled={readOnly}
        style={{ padding: 0, height: 'auto', fontSize: 11 }}
        onClick={() => setArrayModal({ field, path: value, choice: element.choice ?? 'custom', index: typeof element.index === 'number' && element.index >= 0 ? element.index : 0 })}
      >
        {element.choice ? 'Change' : 'Select element'}
      </Button>
    </div>;
  };

  const save = async () => {
    const values = await form.validateFields();
    const config: Record<string, unknown> = { ...values };
    (Object.keys(elements) as FieldName[]).forEach((field) => {
      const element = elements[field];
      const key = field === 'internalMerchantId' ? 'internalMerchantId' : 'threeDSRequiredType';
      if (values[field] && element.choice) {
        config[`${key}ElementChoice`] = element.choice;
        config[`${key}ElementIndex`] = element.choice === 'custom' ? element.index : undefined;
      }
    });
    onSave(config);
  };

  return (
    <Drawer
      title={<Space><span>Configure Load Channel Merchant Info</span><Tag color="blue">loadChannelMerchantInfo</Tag></Space>}
      width={520}
      open={open}
      onClose={onClose}
      destroyOnClose
      extra={!readOnly && <Space><Button onClick={onClose}>Cancel</Button><Button type="primary" onClick={() => void save()}>Save</Button></Space>}
    >
      <Form form={form} layout="vertical" disabled={readOnly} initialValues={initialValues}>
        <Alert
          type="info"
          showIcon
          icon={<InfoCircleOutlined />}
          style={{ marginBottom: 16 }}
          description="Select the field that contains the internal merchant ID. For channels that use different merchant IDs for 3DS and non-3DS requests, optionally select the SPI Request field carrying the 3DS requirement. The component resolves FORCE, NONE, or AUTO internally and still exposes one final channelMerchantId to downstream mappings."
        />
        <Form.Item
          name="internalMerchantId"
          label={<Space size={4}><span>Internal Merchant ID</span><Tooltip title="Select the current SPI Request field that contains the internal merchant ID."><QuestionCircleOutlined /></Tooltip></Space>}
          rules={[{ required: true, message: 'Select the Internal Merchant ID field' }]}
        >
          <Select
            placeholder="Select a field"
            showSearch
            optionFilterProp="label"
            options={internalMerchantIdOptions}
            onChange={(value) => onFieldChange('internalMerchantId', value)}
          />
        </Form.Item>
        {elementHint('internalMerchantId', internalMerchantId)}
        <Form.Item
          name="threeDSRequiredTypeField"
          label={<Space size={4}><span>3DS Required Type Field</span><Tooltip title="Optional. Select the SPI Request field that specifies the required merchant ID type for this request. The selected field must provide FORCE, NONE, or AUTO in uppercase. Leave empty for channels that always use channelMerchantId."><QuestionCircleOutlined /></Tooltip></Space>}
        >
          <Select
            allowClear
            placeholder="Select a SPI Request field"
            showSearch
            optionFilterProp="label"
            options={spiRequestFieldOptions}
            onChange={(value) => onFieldChange('threeDSRequiredTypeField', value)}
          />
        </Form.Item>
        {elementHint('threeDSRequiredTypeField', threeDSRequiredTypeField)}
        {threeDSRequiredTypeField && <Form.Item
          name="merchantIdForAuto"
          label={<Space size={4}><span>Merchant ID for AUTO</span><Tooltip title="Select the merchant ID used when the 3DS requirement is AUTO. FORCE uses channelMerchantId; NONE uses non3dsChannelMerchantId."><QuestionCircleOutlined /></Tooltip></Space>}
          rules={[{ required: true, message: 'Select which merchant ID AUTO should use' }]}
        >
          <Select placeholder="Select the ID used for AUTO" options={autoMerchantIdOptions} />
        </Form.Item>}
      </Form>
      <ArrayElementModal
        open={arrayModal !== null}
        path={arrayModal?.path ?? ''}
        allowAll={false}
        targetHint={false}
        initialChoice={arrayModal?.choice}
        initialIndex={arrayModal?.index}
        onCancel={() => setArrayModal(null)}
        onConfirm={(choice, index) => {
          if (arrayModal) setElement(arrayModal.field, { choice, index: choice === 'custom' ? index : undefined });
          setArrayModal(null);
        }}
      />
    </Drawer>
  );
}
