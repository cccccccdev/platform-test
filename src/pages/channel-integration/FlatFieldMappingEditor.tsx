import { useMemo, useState } from 'react';
import { ArrowRightOutlined, DeleteOutlined, HolderOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Cascader, Form, Input, Modal, Select, Space, Switch, Tag, Tooltip, Typography } from 'antd';
import TargetMappingList, { createTargetMapping, normalizeTargetMappings, TargetMappingColumnHeaders } from './TargetMappingList';
import type { TargetMapping } from './TargetMappingList';
import MappingOperationSelector, { type MappingOperationConfig, type MappingOperationOption } from './MappingOperationSelector';
import type { ConditionalAssignmentConfig, ConditionalAssignmentField } from './conditionalAssignmentModel';
import { createInitialConfig } from './conditionalAssignmentModel';
import { operationResultType } from './operationResultType';
import { ArrayElementModal, ArrayPathPreview, leafFieldPath, pathUnderArray, type ArrayElementChoice } from './ArrayElementSelect';

const { Text } = Typography;

export interface FlatMappingField {
  id?: string;
  sourceValue?: string | string[];
  operation?: string | string[];
  operationConfig?: MappingOperationConfig;
  /** 条件赋值操作类的配置（选中 conditional-assignment 后由弹窗保存）。 */
  conditionalConfig?: ConditionalAssignmentConfig;
  /** response 方向：conditional assignment 自动新增的目标行（左侧字段与操作类只读，右侧 target mapping 选 SPI 目标字段）。 */
  conditionalTargetRow?: boolean;
  /** 触发该目标行的字段行 id（仅作来源记录）。 */
  conditionalTargetFor?: string;
  name?: string;
  type?: string;
  required?: boolean;
  description?: string;
  targetValue?: string;
  targetMappings?: TargetMapping[];
  generatedDataConfig?: { mode: 'default' | 'customPrefix'; prefix?: string };
  /** source 选到数组下元素（路径含 `_items`）时声明的取元素方式（request 方向，不含 `*`）。 */
  sourceArrayElement?: ArrayElementChoice;
  sourceArrayElementIndex?: number;
}

interface ValueOption {
  label: string;
  value: string;
  type?: string;
  children?: ValueOption[];
}

interface OptionGroup {
  label: string;
  options: ValueOption[];
}

type MappingOption = ValueOption | OptionGroup;

interface Props {
  value?: FlatMappingField[];
  onChange?: (value: FlatMappingField[]) => void;
  title: string;
  addLabel: string;
  fieldPlaceholder: string;
  sourceOptions: MappingOption[];
  dataTypeOptions: Array<{ label: string; value: string }>;
  operationOptions: MappingOperationOption[];
  direction?: 'request' | 'response';
  targetOptions?: MappingOption[];
  sourcePlaceholder?: string;
  targetPlaceholder?: string;
  sourceCascader?: boolean;
  fixedFieldType?: string;
  schemaOnly?: boolean;
  /** 详情只读态。 */
  readOnly?: boolean;
}

const requestColumns = 'minmax(155px, .9fr) 80px 20px 115px 64px 20px minmax(200px, 1.1fr) 90px 56px minmax(120px, .75fr) 36px';
const responseColumns = 'minmax(200px, 1.1fr) 90px 56px minmax(140px, .8fr) minmax(520px, 2.4fr)';

const createField = (withTargetMapping = false): FlatMappingField => ({
  id: `mapping_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  type: 'String',
  required: false,
  description: '',
  targetMappings: withTargetMapping ? [createTargetMapping()] : undefined,
});

const optionType = (options: MappingOption[], selected?: string | string[]): string => {
  const selectedValue = Array.isArray(selected) ? selected[selected.length - 1] : selected;
  const findType = (items: ValueOption[]): string | undefined => {
    for (const item of items) {
      if (item.value === selectedValue) return item.type ?? 'String';
      const nested = item.children ? findType(item.children) : undefined;
      if (nested) return nested;
    }
    return undefined;
  };
  for (const option of options) {
    if ('options' in option) {
      const type = findType(option.options);
      if (type) return type;
    } else if (option.value === selectedValue) return option.type ?? 'String';
  }
  return 'String';
};

/** 把 sourceOptions 拍平成条件赋值弹窗的候选字段列表（叶子带 path 与 type）。 */
const flattenConditionalFields = (options: MappingOption[]): ConditionalAssignmentField[] => {
  const result: ConditionalAssignmentField[] = [];
  const walk = (items: MappingOption[]) => {
    for (const item of items) {
      if ('options' in item) {
        walk(item.options);
        continue;
      }
      const { children } = item;
      if (children && children.length) {
        walk(children);
        continue;
      }
      const value = item.value;
      if (!value) continue;
      const path = value.split('.');
      result.push({ id: value, path, name: path[path.length - 1], type: item.type ?? 'String' });
    }
  };
  walk(options);
  return result;
};

const isConditionalOperation = (operation?: string | string[]): boolean =>
  Array.isArray(operation) ? operation[0] === 'conditional-assignment' : operation === 'conditional-assignment';

/**
 * 剥离所有「非目标行」上的 conditional 痕迹（response 扁平表，幂等）。
 * 没有任何改动时返回原数组引用，便于上层用 useMemo 判断是否已干净。
 */
const stripConditionalOperation = (items: FlatMappingField[]): FlatMappingField[] => {
  let changed = false;
  const next = items.map((item) => {
    if (item.conditionalTargetRow) return item;
    const mappings = normalizeTargetMappings(item);
    const mappingHasConditional = mappings.some((mapping) => isConditionalOperation(mapping.operation));
    const rowHasConditional = isConditionalOperation(item.operation);
    if (!mappingHasConditional && !rowHasConditional && !item.conditionalConfig) return item;
    changed = true;
    return {
      ...item,
      operation: rowHasConditional ? undefined : item.operation,
      operationConfig: rowHasConditional ? undefined : item.operationConfig,
      conditionalConfig: undefined,
      targetMappings: mappingHasConditional
        ? mappings.map((mapping) => (isConditionalOperation(mapping.operation) ? { ...mapping, operation: undefined, operationConfig: undefined } : mapping))
        : item.targetMappings,
    };
  });
  return changed ? next : items;
};

export default function FlatFieldMappingEditor({
  value = [],
  onChange,
  title,
  addLabel,
  fieldPlaceholder,
  sourceOptions,
  dataTypeOptions,
  operationOptions,
  direction = 'request',
  targetOptions = [],
  sourcePlaceholder = 'Credential or generated data',
  targetPlaceholder = 'Token or Expiry',
  sourceCascader = false,
  fixedFieldType,
  schemaOnly = false,
  readOnly = false,
}: Props) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [referenceConfigIndex, setReferenceConfigIndex] = useState<number | null>(null);
  const [referenceForm] = Form.useForm<{ mode: 'default' | 'customPrefix'; prefix?: string }>();
  // source 选到数组下元素时的取元素声明弹窗（request 方向，不含 `*`）。
  const [arrayModal, setArrayModal] = useState<{ index: number; path: string } | null>(null);
  const [modalChoice, setModalChoice] = useState<ArrayElementChoice>('first');
  const [modalIndex, setModalIndex] = useState(0);
  /**
   * response 方向的唯一可信值：先把非目标行上的 conditional 痕迹剥干净。
   * 渲染与写操作都基于它，脏数据既不会显示也会在交互后写回。干净时返回原引用。
   */
  const effectiveValue = useMemo(
    () => (direction === 'response' && !schemaOnly ? stripConditionalOperation(value) : value),
    [value, direction, schemaOnly],
  );
  const emit = (next: FlatMappingField[]) => onChange?.(next);
  const update = (index: number, updates: Partial<FlatMappingField>) =>
    emit(effectiveValue.map((item, itemIndex) => itemIndex === index ? { ...item, ...updates } : item));
  const remove = (index: number) => emit(effectiveValue.filter((_, itemIndex) => itemIndex !== index));
  const move = (from: number, to: number) => {
    if (from === to) return;
    const next = [...effectiveValue];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    emit(next);
  };
  const schemaColumns = 'minmax(240px, 1.4fr) 90px 56px minmax(180px, 1fr) 36px';
  const columns = schemaOnly ? schemaColumns : direction === 'request' ? requestColumns : responseColumns;
  const cascaderSourceOptions = sourceOptions.map((option) => 'options' in option
    ? { label: option.label, value: option.label, children: option.options }
    : option);
  // 条件赋值弹窗的候选字段（拍平 sourceOptions，带 type 用于运算符过滤）。
  const conditionalFields = useMemo(() => flattenConditionalFields(sourceOptions), [sourceOptions]);
  // response 方向：条件字段候选 = 用户录入的 header 名（扁平，path 单段）。
  const responseConditionalFields = useMemo(() => effectiveValue
    .filter((item) => !item.conditionalTargetRow && item.name?.trim())
    .map((item) => ({ id: item.name as string, path: [item.name as string], name: item.name, type: item.type })), [effectiveValue]);

  /** 新增普通字段行：插到条件赋值目标行上方，保证条件行恒在最下方。 */
  const addField = () => {
    const created = createField(direction === 'response' && !schemaOnly);
    const conditionalIndex = effectiveValue.findIndex((item) => item.conditionalTargetRow);
    const next = conditionalIndex >= 0
      ? [...effectiveValue.slice(0, conditionalIndex), created, ...effectiveValue.slice(conditionalIndex)]
      : [...effectiveValue, created];
    emit(next);
  };

  /** response：选中条件赋值 → 清空该行操作类，并在列表最下方追加一个条件目标行。 */
  const handleConditionalSelected = (index: number) => {
    const base = stripConditionalOperation(value);
    const trigger = base[index];
    const targetRow: FlatMappingField = {
      ...createField(true),
      conditionalTargetRow: true,
      conditionalTargetFor: trigger?.id,
      conditionalConfig: createInitialConfig(),
      targetMappings: [{ ...createTargetMapping(), operation: ['conditional-assignment', 'conditional-assignment'], conditionalTarget: true }],
    };
    emit([...base, targetRow]);
  };
  const openArrayModal = (index: number, path: string) => {
    if (readOnly) return;
    const item = effectiveValue[index];
    setModalChoice(item?.sourceArrayElement ?? 'custom');
    setModalIndex(typeof item?.sourceArrayElementIndex === 'number' && item.sourceArrayElementIndex >= 0 ? item.sourceArrayElementIndex : 0);
    setArrayModal({ index, path });
  };
  const selectSource = (index: number, sourceValue: string | string[]) => {
    const leaf = leafFieldPath(sourceValue) ?? '';
    if (leaf === 'generated.reference-number') {
      update(index, { sourceValue });
      referenceForm.setFieldsValue(effectiveValue[index].generatedDataConfig ?? { mode: 'default', prefix: '' });
      setReferenceConfigIndex(index);
      return;
    }
    // ★ 单次 emit 同时写入 sourceValue 并清掉旧的数组元素声明。
    // 不能拆成两次 update：update 基于渲染时的 effectiveValue 快照，第二次会把第一次刚写入的 sourceValue 覆盖丢失，
    // 表现就是「级联显示着字段、下方却没有预览和 Change 入口」。
    update(index, { sourceValue, sourceArrayElement: undefined, sourceArrayElementIndex: undefined });
    // 选到数组下元素 → 立即弹窗声明取哪个元素（不含 `*`）。
    if (pathUnderArray(leaf)) openArrayModal(index, leaf);
  };

  return (
    <div style={{ border: '1px solid #e8e8e8', borderRadius: 8, overflow: 'hidden', background: '#fff' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: '#fafafa', borderBottom: '1px solid #e8e8e8' }}>
        <Space size={8}><Text strong>{title}</Text><Tag style={{ margin: 0 }}>{effectiveValue.length} fields</Tag></Space>
        <Button size="small" type="primary" ghost icon={<PlusOutlined />} onClick={addField}>{addLabel}</Button>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: 1060 }}>
          <div style={{ display: 'grid', gridTemplateColumns: columns, gap: 8, padding: '7px 8px', color: '#8c8c8c', fontSize: 11, background: '#fcfcfc', borderBottom: '1px solid #f0f0f0' }}>
            {schemaOnly ? <>
              <span>FIELD</span><span>TYPE</span><span style={{ textAlign: 'center' }}>REQUIRED</span><span>DESCRIPTION</span><span />
            </> : direction === 'request' ? <>
              <span>SOURCE VALUE</span><span>SOURCE TYPE</span><span /><span>OPERATION</span><span>TYPE</span><span /><span>FIELD</span><span>TYPE</span><span style={{ textAlign: 'center' }}>REQUIRED</span><span>DESCRIPTION</span><span />
            </> : <>
              <span>FIELD</span><span>TYPE</span><span style={{ textAlign: 'center' }}>REQUIRED</span><span>DESCRIPTION</span><TargetMappingColumnHeaders />
            </>}
          </div>
          <div style={{ maxHeight: 480, overflowY: 'auto' }}>
            {effectiveValue.map((item, index) => (
              <div
                key={item.id ?? index}
                draggable
                onDragStart={() => setDragIndex(index)}
                onDragEnd={() => setDragIndex(null)}
                onDragOver={(event) => { if (dragIndex !== null) event.preventDefault(); }}
                onDrop={(event) => { event.preventDefault(); if (dragIndex !== null) move(dragIndex, index); setDragIndex(null); }}
                style={{ display: 'grid', gridTemplateColumns: columns, gap: 8, alignItems: 'center', minHeight: 43, padding: '5px 8px', borderBottom: '1px solid #f0f0f0', borderTop: item.conditionalTargetRow ? '1px solid #d9d9d9' : undefined, background: dragIndex === index ? '#e6f4ff' : '#fff' }}
              >
                {!schemaOnly && direction === 'request' ? <>
                  {/* 本行赋值选中条件赋值后，左侧来源控件没有可填内容，整段让位给一行提示文字（与派生目标行同款）。 */}
                  {item.operation?.[0] === 'conditional-assignment'
                    ? <div style={{ gridColumn: '1 / 4', color: '#8c8c8c', fontSize: 12 }}>Please config the conditional assignment.</div>
                    : <>
                      {sourceCascader
                        ? <div style={{ minWidth: 0 }}>
                          <Cascader value={item.sourceValue as string[] | undefined} placeholder={sourcePlaceholder} options={cascaderSourceOptions} expandTrigger="click" showSearch onChange={(sourceValue) => selectSource(index, sourceValue as string[])} />
                          {(() => {
                            const leaf = leafFieldPath(item.sourceValue);
                            if (!leaf || !pathUnderArray(leaf)) return null;
                            return (
                              <div style={{ marginTop: 2, fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#8c8c8c', display: 'flex', alignItems: 'center', gap: 4 }}>
                                <ArrayPathPreview path={leaf} choice={item.sourceArrayElement ?? 'first'} index={item.sourceArrayElementIndex} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} />
                                <Button type="link" size="small" style={{ padding: 0, height: 'auto', fontSize: 11 }} disabled={readOnly} onClick={() => openArrayModal(index, leaf)}>
                                  {item.sourceArrayElement ? 'Change' : 'Select element'}
                                </Button>
                              </div>
                            );
                          })()}
                        </div>
                        : <Select value={item.sourceValue as string | undefined} placeholder={sourcePlaceholder} options={sourceOptions} onChange={(sourceValue) => selectSource(index, sourceValue)} />}
                      <Text style={{ fontSize: 12 }}>{optionType(sourceOptions, item.sourceValue)}</Text>
                      <ArrowRightOutlined style={{ color: '#8c8c8c' }} />
                    </>}
                  <MappingOperationSelector
                    value={item.operation as string[] | undefined}
                    config={item.operationConfig}
                    options={operationOptions}
                    fieldOptions={cascaderSourceOptions}
                    readOnly={readOnly}
                    conditionalConfig={item.conditionalConfig}
                    conditionalFields={conditionalFields}
                    conditionalTargetLabel={item.name || undefined}
                    conditionalTargetType={fixedFieldType ?? item.type}
                    onConditionalConfig={(conditionalConfig) => update(index, { conditionalConfig })}
                    onChange={(operation, operationConfig) => update(index, { operation, operationConfig })}
                  />
                  <Text style={{ fontSize: 12 }}>{operationResultType(item.operation) ?? ''}</Text>
                  <ArrowRightOutlined style={{ color: '#8c8c8c' }} />
                </> : null}
                {/* 条件赋值派生的目标行：左侧字段信息无意义，整体让位给一行提示文字（配置在右侧 target mapping 里）。 */}
                {item.conditionalTargetRow ? <div style={{ gridColumn: '1 / 5', color: '#8c8c8c', fontSize: 12 }}>Please config the conditional assignment.</div> : <>
                  <div style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
                    <Tooltip title="Drag to reorder"><HolderOutlined style={{ color: '#bfbfbf', cursor: 'grab', marginRight: 6 }} /></Tooltip>
                    <Input value={item.name} disabled={readOnly} placeholder={fieldPlaceholder} status={!item.name ? 'error' : undefined} onChange={(event) => update(index, { name: event.target.value })} />
                  </div>
                  {fixedFieldType ? <Text>{fixedFieldType}</Text> : <Select value={item.type} placeholder="Type" options={dataTypeOptions} onChange={(type) => update(index, { type })} />}
                  <div style={{ textAlign: 'center' }}><Switch size="small" checked={!!item.required} onChange={(required) => update(index, { required })} /></div>
                  <Input value={item.description} placeholder="Optional" onChange={(event) => update(index, { description: event.target.value })} />
                </>}
                {!schemaOnly && direction === 'response' ? <>
                  <TargetMappingList
                    value={normalizeTargetMappings(item)}
                    targetOptions={targetOptions}
                    operationOptions={operationOptions}
                    readOnly={readOnly}
                    targetPlaceholder={targetPlaceholder}
                    reservedTargetValues={value.flatMap((other, otherIndex) => otherIndex === index ? [] : normalizeTargetMappings(other).map((mapping) => mapping.targetValue).filter((target): target is string => Boolean(target)))}
                    onConditionalSelected={item.conditionalTargetRow ? undefined : () => handleConditionalSelected(index)}
                    lockedConditional={item.conditionalTargetRow}
                    conditionalConfig={item.conditionalConfig}
                    conditionalFields={direction === 'response' ? responseConditionalFields : conditionalFields}
                    conditionalTargetLabel={item.conditionalTargetRow ? normalizeTargetMappings(item).find((mapping) => mapping.targetValue)?.targetValue : undefined}
                    conditionalTargetType={item.conditionalTargetRow ? optionType(targetOptions, normalizeTargetMappings(item).find((mapping) => mapping.targetValue)?.targetValue) : undefined}
                    conditionalFieldPlaceholder="select field"
                    onConditionalConfig={(conditionalConfig) => update(index, { conditionalConfig })}
                    onChange={(targetMappings) => update(index, { targetMappings, operation: undefined, targetValue: undefined })}
                    onRemoveLast={() => remove(index)}
                  />
                </> : null}
                {(schemaOnly || direction !== 'response') && <Tooltip title="Delete field"><Button type="text" size="small" danger aria-label={`Delete field ${item.name || index + 1}`} icon={<DeleteOutlined />} onClick={() => remove(index)} /></Tooltip>}
              </div>
            ))}
            {effectiveValue.length === 0 && <div style={{ color: '#8c8c8c', padding: '22px 36px' }}>No fields defined. <Button type="link" size="small" onClick={addField}>{addLabel}</Button></div>}
          </div>
        </div>
      </div>
      <ArrayElementModal
        open={arrayModal !== null}
        path={arrayModal?.path ?? ''}
        allowAll={false}
        targetHint={false}
        initialChoice={modalChoice}
        initialIndex={modalIndex}
        onCancel={() => setArrayModal(null)}
        onConfirm={(choice, index) => {
          if (arrayModal) update(arrayModal.index, { sourceArrayElement: choice, sourceArrayElementIndex: choice === 'custom' ? index : undefined });
          setArrayModal(null);
        }}
      />
      <Modal
        title="Generate Reference Number"
        open={referenceConfigIndex !== null}
        onCancel={() => setReferenceConfigIndex(null)}
        onOk={() => referenceForm.validateFields().then((config) => {
          if (referenceConfigIndex !== null) update(referenceConfigIndex, { generatedDataConfig: config });
          setReferenceConfigIndex(null);
        })}
      >
        <Form form={referenceForm} layout="vertical" initialValues={{ mode: 'default' }}>
          <Form.Item name="mode" label="Generation Mode" rules={[{ required: true }]}>
            <Select options={[{ label: 'Default', value: 'default' }, { label: 'Custom Prefix', value: 'customPrefix' }]} />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(previous, current) => previous.mode !== current.mode}>
            {({ getFieldValue }) => getFieldValue('mode') === 'customPrefix' && (
              <Form.Item name="prefix" label="Prefix" rules={[{ required: true, whitespace: true, message: 'Enter a prefix' }]}>
                <Input placeholder="Enter a custom reference prefix" />
              </Form.Item>
            )}
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
