import { ArrowRightOutlined } from '@ant-design/icons';
import { Button, Cascader, Select, Tag } from 'antd';
import type { CascaderProps } from 'antd';
import { ArrayPathPreview, pathUnderArray } from './ArrayElementSelect';
import MappingOperationSelector from './MappingOperationSelector';
import { mappingOperationOptions } from './mappingOperationOptions';
import type { CapabilityDecisionVersion, InboundRequestField, OrderMatchOperation } from './types';

export type OrderMatchFields = Pick<CapabilityDecisionVersion, 'singleNoField' | 'singleNoFieldElement' | 'singleNoFieldElementIndex' | 'referenceField' | 'orderMatchOperation'>;

const requestFieldSourceLabels: Record<InboundRequestField['source'], string> = {
  path: 'Path Variables',
  query: 'Query Parameters',
  header: 'Headers',
  body: 'Body',
};

const references = [
  { value: 'requestReference', type: 'String' },
  { value: 'responseReference', type: 'String' },
] as const;

const labelStyle = { color: '#595959', fontSize: 11, fontWeight: 500, marginBottom: 6 };
const fieldStyle = { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 };

export default function OrderMatchRuleFields({
  configuration,
  requestFields,
  onSourceChange,
  onArrayElementClick,
  onOperationChange,
  onReferenceChange,
}: {
  configuration: OrderMatchFields;
  requestFields: InboundRequestField[];
  onSourceChange?: (path: string) => void;
  onArrayElementClick?: () => void;
  onOperationChange?: (value?: OrderMatchOperation) => void;
  onReferenceChange?: (value: NonNullable<OrderMatchFields['referenceField']>) => void;
}) {
  const { singleNoField, singleNoFieldElement, singleNoFieldElementIndex, referenceField, orderMatchOperation } = configuration;
  const fields = requestFields.map((field) => {
    const path = `${field.source}.${field.name}`;
    return { id: path, name: path, type: field.type };
  });
  const sourceType = fields.find((field) => field.id === singleNoField)?.type;
  const referenceType = references.find((reference) => reference.value === referenceField)?.type;
  const requestOptions: CascaderProps['options'] = Object.entries(requestFieldSourceLabels).map(([source, label]) => ({
    label,
    value: source,
    isLeaf: false,
    children: requestFields.filter((field) => field.source === source).map((field) => ({ label: field.name, value: field.name })),
  }));

  return (
    <div style={{ overflowX: 'auto' }}>
      <div role="group" aria-label="Order reference comparison" style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 16px minmax(0, 1fr) 16px minmax(0, 1fr)',
        alignItems: 'start',
        gap: 10,
        minWidth: 638,
        padding: '12px 14px',
        border: '1px solid #f0f0f0',
        borderRadius: 6,
        background: '#fcfcfc',
      }}>
        <div style={{ minWidth: 0 }}>
          <div style={labelStyle}>External Request Field</div>
          <div style={fieldStyle}>
            <Cascader
              aria-label="External Request Field"
              disabled={!onSourceChange}
              value={singleNoField ? singleNoField.split(/\.(.+)/).filter(Boolean) : undefined}
              placeholder="Select request field"
              style={{ flex: 1, minWidth: 0 }}
              options={requestOptions}
              displayRender={(labels, selected) => selected?.length === 2 ? selected.map((option) => option.value).join('.') : labels.join(' / ')}
              allowClear={false}
              onChange={(path) => {
                if (path.length === 2) onSourceChange?.(path.join('.'));
              }}
            />
            <Tag style={{ marginInlineEnd: 0 }}>{sourceType ?? '—'}</Tag>
          </div>
          {singleNoField && pathUnderArray(singleNoField) && (
            <div style={{ ...fieldStyle, marginTop: 4, fontSize: 11, color: '#595959' }}>
              <ArrayPathPreview path={singleNoField} choice={singleNoFieldElement ?? 'first'} index={singleNoFieldElementIndex} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} />
              {onArrayElementClick && <Button type="link" size="small" style={{ padding: 0, height: 'auto', fontSize: 11 }} onClick={onArrayElementClick}>
                {singleNoFieldElement ? 'Change' : 'Select element'}
              </Button>}
            </div>
          )}
        </div>

        <ArrowRightOutlined aria-hidden="true" style={{ marginTop: 29, color: '#8c8c8c' }} />

        <div style={{ minWidth: 0 }}>
          <div style={labelStyle}>Operation</div>
          <MappingOperationSelector
            value={orderMatchOperation?.operation}
            config={orderMatchOperation?.config}
            options={mappingOperationOptions}
            fieldOptions={fields.map((field) => ({ label: field.name, value: field.id }))}
            placeholder="Optional"
            readOnly={!onOperationChange || !sourceType}
            onChange={(operation, config) => onOperationChange?.(operation?.length ? { operation, config } : undefined)}
            conditionalConfig={orderMatchOperation?.conditionalConfig}
            conditionalFields={fields}
            conditionalTargetLabel={referenceField ?? 'Order reference'}
            conditionalTargetType="String"
            conditionalFieldPlaceholder="Select from inboundPreprocess"
            onConditionalConfig={(conditionalConfig) => {
              if (orderMatchOperation) onOperationChange?.({ ...orderMatchOperation, conditionalConfig });
            }}
          />
        </div>

        <span role="img" aria-label="Equals" style={{ marginTop: 24, color: '#595959', fontWeight: 600, textAlign: 'center' }}>=</span>

        <div style={{ minWidth: 0 }}>
          <div style={labelStyle}>Gateway Order Reference</div>
          <div style={fieldStyle}>
            <Select
              aria-label="Gateway Order Reference"
              disabled={!onReferenceChange}
              value={referenceField}
              placeholder="Select reference"
              style={{ flex: 1, minWidth: 0 }}
              options={references.map(({ value }) => ({ value, label: value }))}
              onChange={onReferenceChange}
            />
            <Tag style={{ marginInlineEnd: 0 }}>{referenceType ?? '—'}</Tag>
          </div>
        </div>
      </div>
    </div>
  );
}
