/**
 * Value → Order Variable / SPI 值 的双向映射表（http 组件 origin，Direct Response 复用）。
 *
 * - 左侧 source / 右侧 target 均为候选树；选到数组下字段（路径含 `_items`）立即弹窗声明取哪个元素（不含 `*`）。
 * - 右侧 target 在 response 方向传入 `responseConditional`：操作类选 conditional-assignment 时新增一个只读目标行。
 */
import { useMemo, useState } from 'react';
import { Button, Cascader, Form, Select, Space, Tag, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import MappingOperationSelector, { type MappingOperationConfig } from './MappingOperationSelector';
import { mappingOperationOptions } from './mappingOperationOptions';
import type { OperationFieldOption } from './OperationConfigModal';
import { createInitialConfig, type ConditionalAssignmentConfig, type ConditionalAssignmentField } from './conditionalAssignmentModel';
import { operationResultType } from './operationResultType';
import { ArrayElementModal, ArrayPathPreview, leafFieldPath, pathUnderArray, type ArrayElementChoice } from './ArrayElementSelect';
import type { MappingOption } from './SecurityFieldSelector';

const { Text } = Typography;

const emptyStyle = { padding: '18px 12px', color: '#8c8c8c', fontSize: 12, textAlign: 'center' as const };

const findMappingOption = (options: MappingOption[], value?: string | string[]): MappingOption | undefined => {
  const leafValue = Array.isArray(value) ? value[value.length - 1] : value;
  for (const option of options) {
    if (option.value === leafValue) return option;
    const child = findMappingOption(option.children ?? [], leafValue);
    if (child) return child;
  }
};

/** 把 MappingOption 树拍平成条件赋值弹窗的候选字段列表（叶子 value 为完整点分路径）。 */
const flattenConditionalFields = (options: MappingOption[]): ConditionalAssignmentField[] => {
  const result: ConditionalAssignmentField[] = [];
  const walk = (items: MappingOption[]) => {
    for (const item of items) {
      if (item.children && item.children.length) {
        walk(item.children);
      } else {
        const path = item.value.split('.');
        result.push({ id: item.value, path, name: path[path.length - 1], type: item.type ?? 'String' });
      }
    }
  };
  walk(options);
  return result;
};

/** 把 MappingOption 树转成 MappingOperationSelector 的 fieldOptions（OperationFieldOption）。 */
const toFieldOptions = (options: MappingOption[]): OperationFieldOption[] =>
  options.map((item) => ({
    label: item.label,
    value: item.value,
    children: item.children ? toFieldOptions(item.children) : undefined,
  }));

export default function OrderVariableMapping({ sourceOptions, targetOptions, sourceCascader = false, targetCascader = false, name = 'orderWrites', title = 'Value to Order Variable Mapping', sourceLabel = 'SOURCE VALUE', targetLabel = 'ORDER VARIABLE', responseConditional = false }: {
  sourceOptions: MappingOption[];
  targetOptions: MappingOption[];
  sourceCascader?: boolean;
  targetCascader?: boolean;
  name?: string;
  title?: string;
  sourceLabel?: string;
  targetLabel?: string;
  /** response 方向：支持条件赋值（选 conditional 后新增一个左侧只读的目标行）。 */
  responseConditional?: boolean;
}) {
  const form = Form.useFormInstance();
  const sourceType = (value?: string | string[]) => findMappingOption(sourceOptions, value)?.type ?? 'String';
  const targetType = (value?: string | string[]) => findMappingOption(targetOptions, value)?.type ?? 'String';
  const conditionalFields = useMemo(() => flattenConditionalFields(sourceOptions), [sourceOptions]);
  const fieldOptions = useMemo(() => toFieldOptions(sourceOptions), [sourceOptions]);
  const mappingColumns = 'minmax(180px,1fr) 85px 24px 150px 64px 24px minmax(180px,1fr) 85px 36px';
  // source 选到数组下元素时的取元素声明弹窗（不含 `*`），选择结果落在行级表单字段上。
  const [sourceArrayModal, setSourceArrayModal] = useState<{ listName: string; rowIndex: number; path: string; choice: ArrayElementChoice; index: number } | null>(null);
  // target 选到数组下元素时的取元素声明弹窗（response Global/Order Variable 页，不含 `*`）。
  const [targetArrayModal, setTargetArrayModal] = useState<{ listName: string; rowIndex: number; path: string; choice: ArrayElementChoice; index: number } | null>(null);
  /** 新增普通行：响应方向下插到条件赋值目标行上方，保证条件行恒在最下方。 */
  const addRow = (add: (defaultValue?: Record<string, unknown>, insertIndex?: number) => void) => {
    if (!responseConditional) {
      add();
      return;
    }
    const rows = (form.getFieldValue(name) as Array<Record<string, unknown>> | undefined) ?? [];
    const index = rows.findIndex((row) => Boolean(row && typeof row === 'object' && row.conditionalTargetRow));
    if (index >= 0) add({}, index);
    else add();
  };
  return <><Form.List name={name}>{(fields, { add, remove }) => <div style={{ border: '1px solid #e8e8e8', borderRadius: 8, overflow: 'hidden' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: '#fafafa', borderBottom: '1px solid #e8e8e8' }}><Space size={8}><Text strong>{title}</Text><Tag style={{ margin: 0 }}>{fields.length} fields</Tag></Space><Button size="small" type="primary" ghost icon={<PlusOutlined />} onClick={() => addRow(add)}>Add Mapping</Button></div>
    <div style={{ display: 'grid', gridTemplateColumns: mappingColumns, gap: 8, padding: '7px 8px', color: '#8c8c8c', fontSize: 11, borderBottom: '1px solid #f0f0f0' }}><span>{sourceLabel}</span><span>SOURCE TYPE</span><span /><span>OPERATION</span><span>TYPE</span><span /><span>{targetLabel}</span><span>TARGET TYPE</span><span /></div>
    {fields.map((field) => <Form.Item key={field.key} noStyle shouldUpdate>{({ getFieldValue, setFieldValue }) => {
      const source = getFieldValue([name, field.name, 'source']);
      const target = getFieldValue([name, field.name, 'target']);
      const operation = getFieldValue([name, field.name, 'operation']) as string[] | undefined;
      const operationConfig = getFieldValue([name, field.name, 'operationConfig']) as MappingOperationConfig | undefined;
      const conditionalConfig = getFieldValue([name, field.name, 'conditionalConfig']) as ConditionalAssignmentConfig | undefined;
      const conditionalTargetRow = Boolean(getFieldValue([name, field.name, 'conditionalTargetRow']));
      const isConditional = operation?.[0] === 'conditional-assignment';
      const sourceLeaf = leafFieldPath(source);
      const sourceElementChoice = getFieldValue([name, field.name, 'sourceArrayElement']) as ArrayElementChoice | undefined;
      const sourceElementIndex = getFieldValue([name, field.name, 'sourceArrayElementIndex']) as number | undefined;
      const targetLeaf = leafFieldPath(target);
      const targetElementChoice = getFieldValue([name, field.name, 'targetArrayElement']) as ArrayElementChoice | undefined;
      const targetElementIndex = getFieldValue([name, field.name, 'targetArrayElementIndex']) as number | undefined;
      return <div style={{ display: 'grid', gridTemplateColumns: mappingColumns, gap: 8, alignItems: 'center', padding: '6px 8px', borderBottom: '1px solid #f5f5f5' }}>
        {isConditional
          ? <div style={{ gridColumn: '1 / 4', color: '#8c8c8c', fontSize: 12 }}>Please config the conditional assignment.</div>
          : <><div style={{ minWidth: 0 }}><Form.Item name={[field.name, 'source']} rules={[{ validator: (_, valueSource: string[] | string | undefined) => {
            return valueSource && (Array.isArray(valueSource) ? valueSource.length : valueSource) ? Promise.resolve() : Promise.reject(new Error('Select source value'));
          } }]} style={{ margin: 0 }}>{sourceCascader
            ? <Cascader placeholder={sourceLabel} options={sourceOptions} onChange={(next) => {
              // 选到数组下元素 → 立即弹窗声明取哪个元素（不含 `*`）；非数组来源清掉旧声明。
              const leaf = leafFieldPath(next as string[]) ?? '';
              if (pathUnderArray(leaf)) {
                const previousIndex = getFieldValue([name, field.name, 'sourceArrayElementIndex']);
                setSourceArrayModal({ listName: name, rowIndex: field.name, path: leaf, choice: 'custom', index: typeof previousIndex === 'number' && previousIndex >= 0 ? previousIndex : 0 });
              } else {
                setFieldValue([name, field.name, 'sourceArrayElement'], undefined);
                setFieldValue([name, field.name, 'sourceArrayElementIndex'], undefined);
              }
            }} />
            : <Select placeholder={sourceLabel} options={sourceOptions} />}</Form.Item>
            {sourceLeaf && pathUnderArray(sourceLeaf) && (
              <div style={{ marginTop: 2, fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#8c8c8c', display: 'flex', alignItems: 'center', gap: 4 }}>
                <ArrayPathPreview path={sourceLeaf} choice={sourceElementChoice ?? 'first'} index={sourceElementIndex} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} />
                <Button type="link" size="small" style={{ padding: 0, height: 'auto', fontSize: 11 }} onClick={() => setSourceArrayModal({ listName: name, rowIndex: field.name, path: sourceLeaf, choice: 'custom', index: typeof sourceElementIndex === 'number' && sourceElementIndex >= 0 ? sourceElementIndex : 0 })}>
                  {sourceElementChoice ? 'Change' : 'Select element'}
                </Button>
              </div>
            )}
          </div><Text>{sourceType(source)}</Text><span>→</span></>}<Form.Item name={[field.name, 'operation']} style={{ margin: 0 }}><MappingOperationSelector value={operation} config={operationConfig} placeholder="Optional" options={mappingOperationOptions} fieldOptions={fieldOptions} conditionalConfig={conditionalConfig} conditionalFields={conditionalFields} conditionalTargetLabel={Array.isArray(target) ? (target[target.length - 1] as string | undefined) : (typeof target === 'string' && target ? target : undefined)} conditionalTargetType={targetType(target)} conditionalFieldPlaceholder="select field" lockedConditional={conditionalTargetRow} onConditionalConfig={(nextConfig) => setFieldValue([name, field.name, 'conditionalConfig'], nextConfig)} onChange={(nextOperation, nextConfig) => {
        // response 方向：选中条件赋值 → 本行操作类清空，并在列表末尾新增一个条件目标行。
        if (responseConditional && nextOperation?.[0] === 'conditional-assignment' && !conditionalTargetRow) {
          setFieldValue([name, field.name, 'operation'], undefined);
          setFieldValue([name, field.name, 'operationConfig'], undefined);
          setFieldValue([name, field.name, 'conditionalConfig'], undefined);
          add({ conditionalTargetRow: true, operation: ['conditional-assignment', 'conditional-assignment'], conditionalConfig: createInitialConfig() });
          return;
        }
        setFieldValue([name, field.name, 'operation'], nextOperation);
        setFieldValue([name, field.name, 'operationConfig'], nextConfig);
      }} /></Form.Item><Text style={{ fontSize: 12 }}>{operationResultType(operation) ?? ''}</Text><span>→</span><div style={{ minWidth: 0 }}><Form.Item name={[field.name, 'target']} rules={[{ required: true }]} style={{ margin: 0 }}>{targetCascader ? <Cascader placeholder={targetLabel} options={targetOptions} onChange={(next) => {
        // target 选到数组下元素 → 立即弹窗声明取哪个元素（不含 `*`）；非数组目标清掉旧声明。
        const leaf = leafFieldPath(next as string[]) ?? '';
        if (pathUnderArray(leaf)) {
          const previousIndex = getFieldValue([name, field.name, 'targetArrayElementIndex']);
          setTargetArrayModal({ listName: name, rowIndex: field.name, path: leaf, choice: 'custom', index: typeof previousIndex === 'number' && previousIndex >= 0 ? previousIndex : 0 });
        } else {
          setFieldValue([name, field.name, 'targetArrayElement'], undefined);
          setFieldValue([name, field.name, 'targetArrayElementIndex'], undefined);
        }
      }} /> : <Select placeholder={targetLabel} options={targetOptions} />}</Form.Item>
      {targetLeaf && pathUnderArray(targetLeaf) && (
        <div style={{ marginTop: 2, fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#8c8c8c', display: 'flex', alignItems: 'center', gap: 4 }}>
          <ArrayPathPreview path={targetLeaf} choice={targetElementChoice ?? 'first'} index={targetElementIndex} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} />
          <Button type="link" size="small" style={{ padding: 0, height: 'auto', fontSize: 11 }} onClick={() => setTargetArrayModal({ listName: name, rowIndex: field.name, path: targetLeaf, choice: 'custom', index: typeof targetElementIndex === 'number' && targetElementIndex >= 0 ? targetElementIndex : 0 })}>
            {targetElementChoice ? 'Change' : 'Select element'}
          </Button>
        </div>
      )}
      </div><Text>{targetType(target)}</Text><Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
      </div>;
    }}</Form.Item>)}
    {fields.length === 0 && <div style={emptyStyle}>No mappings configured.</div>}
  </div>}</Form.List>
  <ArrayElementModal
    open={sourceArrayModal !== null}
    path={sourceArrayModal?.path ?? ''}
    allowAll={false}
    targetHint={false}
    initialChoice={sourceArrayModal?.choice}
    initialIndex={sourceArrayModal?.index}
    onCancel={() => setSourceArrayModal(null)}
    onConfirm={(choice, index) => {
      if (sourceArrayModal) {
        form.setFieldValue([sourceArrayModal.listName, sourceArrayModal.rowIndex, 'sourceArrayElement'], choice);
        form.setFieldValue([sourceArrayModal.listName, sourceArrayModal.rowIndex, 'sourceArrayElementIndex'], choice === 'custom' ? index : undefined);
      }
      setSourceArrayModal(null);
    }}
  />
  <ArrayElementModal
    open={targetArrayModal !== null}
    path={targetArrayModal?.path ?? ''}
    allowAll={false}
    targetHint={false}
    initialChoice={targetArrayModal?.choice}
    initialIndex={targetArrayModal?.index}
    onCancel={() => setTargetArrayModal(null)}
    onConfirm={(choice, index) => {
      if (targetArrayModal) {
        form.setFieldValue([targetArrayModal.listName, targetArrayModal.rowIndex, 'targetArrayElement'], choice);
        form.setFieldValue([targetArrayModal.listName, targetArrayModal.rowIndex, 'targetArrayElementIndex'], choice === 'custom' ? index : undefined);
      }
      setTargetArrayModal(null);
    }}
  />
  </>;
}
