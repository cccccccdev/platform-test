import { useState } from 'react';
import { MinusCircleOutlined, PlusCircleOutlined } from '@ant-design/icons';
import { Button, Select, Tag, Typography } from 'antd';
import { ArrayElementModal, ArrayPathPreview, pathUnderArray, type ArrayElementChoice } from './ArrayElementSelect';

const { Text } = Typography;

type AssemblyOption = { label: string; value: string };
type OrderRolePrefix = 'MAIN_ORDER' | 'SUB_ORDER';

/** 与 fields 对齐的并行数组元素声明；仅路径含 `_items` 的段有意义。 */
export type AssemblyElementSpec = { choice?: ArrayElementChoice; index?: number } | undefined;

interface Props {
  value?: string[];
  onChange?: (value: string[]) => void;
  options: AssemblyOption[];
  prefix?: OrderRolePrefix;
  placeholder?: string;
  /** 与 fields 对齐的数组元素声明（并行数组）。 */
  elements?: AssemblyElementSpec[];
  onElementsChange?: (elements: AssemblyElementSpec[]) => void;
}

export default function ResponseCodeAssemblyEditor({ value = [], onChange, options, prefix, placeholder = 'Select response field', elements, onElementsChange }: Props) {
  const fields = value.length > 0 ? value : [''];
  const unavailable = options.length === 0;
  // 选到数组下元素（路径含 `_items`）→ 立即弹窗声明取哪个元素（不含 `*`）。
  const [arrayModal, setArrayModal] = useState<{ index: number; path: string } | null>(null);
  const [modalChoice, setModalChoice] = useState<ArrayElementChoice>('first');
  const [modalIndex, setModalIndex] = useState(0);

  const openArrayModal = (index: number, path: string) => {
    const existing = elements?.[index];
    setModalChoice('custom');
    setModalIndex(typeof existing?.index === 'number' && existing.index >= 0 ? existing.index : 0);
    setArrayModal({ index, path });
  };

  const setElement = (index: number, spec: AssemblyElementSpec) => {
    const next = [...(elements ?? [])];
    while (next.length < fields.length) next.push(undefined);
    next[index] = spec;
    onElementsChange?.(next);
  };

  const updateField = (index: number, nextValue?: string) => {
    const nextFields = [...fields];
    nextFields[index] = nextValue ?? '';
    onChange?.(nextFields);
    if (nextValue && pathUnderArray(nextValue)) {
      // 换了路径，旧的下标声明不再适用，先清空再弹窗。
      setElement(index, undefined);
      openArrayModal(index, nextValue);
    } else if (nextValue) {
      setElement(index, undefined);
    }
  };

  const addField = () => onChange?.([...fields, '']);
  const removeField = () => {
    onChange?.(fields.slice(0, -1));
    onElementsChange?.((elements ?? []).slice(0, -1));
  };

  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, width: '100%' }}>
      {prefix && (
        <>
          <Tag color={prefix === 'MAIN_ORDER' ? 'blue' : 'green'} style={{ marginInlineEnd: 0, padding: '5px 9px', lineHeight: '20px', marginTop: 4 }}>{prefix}</Tag>
          <Text strong style={{ marginTop: 6 }}>#</Text>
        </>
      )}
      {fields.map((field, index) => (
        <div key={`${index}-${fields.length}`} style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 250 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Select
              showSearch
              optionFilterProp="label"
              allowClear
              disabled={unavailable}
              value={field || undefined}
              options={options}
              placeholder={placeholder}
              onChange={(nextValue) => updateField(index, nextValue)}
              style={{ width: 250 }}
            />
            {index < fields.length - 1 && <Text strong>#</Text>}
          </div>
          {field && pathUnderArray(field) && (
            <div style={{ fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#8c8c8c', display: 'flex', alignItems: 'center', gap: 4 }}>
              <ArrayPathPreview path={field} choice={elements?.[index]?.choice ?? 'first'} index={elements?.[index]?.index} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} />
              <Button type="link" size="small" style={{ padding: 0, height: 'auto', fontSize: 11 }} onClick={() => openArrayModal(index, field)}>
                {elements?.[index]?.choice ? 'Change' : 'Select element'}
              </Button>
            </div>
          )}
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginTop: 4 }}>
        <Button type="text" shape="circle" icon={<PlusCircleOutlined />} aria-label="Add response code field" disabled={unavailable} onClick={addField} />
        <Button type="text" shape="circle" icon={<MinusCircleOutlined />} aria-label="Remove last response code field" disabled={unavailable || fields.length <= 1} onClick={removeField} />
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
          if (arrayModal) setElement(arrayModal.index, { choice, index: choice === 'custom' ? index : undefined });
          setArrayModal(null);
        }}
      />
    </div>
  );
}
