/**
 * Security 段共用的「位置下拉 + 字段级联 + 数组元素弹窗」选择器。
 *
 * 原实现位于 HttpCallDrawer；inbound request/response 等组件的 Security 目标字段
 * （Encrypted Field / Signature Field / Destination Field）与其口径一致，抽到这里共享。
 * 选中位于 Array 之下（路径含 `_items`）的字段时弹窗声明取哪个元素，
 * 并在级联下方以方括号展示（`[0]` / `[last]` / `[n]` 橙色，`[*]` 紫色）。
 */
import { useState } from 'react';
import { Button, Cascader, Form, Select, Space } from 'antd';
import type { BodySchemaNode } from './BodySchemaMappingEditor';
import { ArrayElementModal, ArrayPathPreview, pathUnderArray, type ArrayElementChoice } from './ArrayElementSelect';

export type MappingOption = { label: string; value: string; type?: string; children?: MappingOption[] };

/** body schema → 级联字段树（Object/Array 递归；Array 的 `_items` 实例行在 children 里天然出现）。 */
export const bodyNodesToCascader = (nodes: BodySchemaNode[] | undefined): MappingOption[] =>
  (nodes ?? []).flatMap((node) => {
    if (!node.name) return [];
    if (['Object', 'Array'].includes(node.type)) {
      const children = bodyNodesToCascader(node.children);
      return children.length ? [{ label: node.name, value: node.name, children }] : [];
    }
    return [{ label: node.name, value: node.name }];
  });

/** 行式字段（Headers / Query Params）→ 级联叶子。 */
export const rowsToCascader = (rows: Array<{ name?: string }> | undefined): MappingOption[] =>
  (rows ?? []).filter((row) => row?.name?.trim()).map((row) => ({ label: row.name as string, value: row.name as string }));

export function SecurityFieldSelector({
  fieldName,
  label,
  locationName,
  locationLabel,
  locations,
  locationValue,
  fieldValue,
  elementChoice,
  elementIndex,
  options,
  readOnly,
  onChangeField,
  onChangeElement,
}: {
  fieldName: string;
  label: string;
  locationName: string;
  locationLabel: string;
  locations: Array<{ label: string; value: string }>;
  locationValue?: string;
  /** 级联选中的路径（数组形式，最后一段为字段名）。 */
  fieldValue?: string[];
  elementChoice?: ArrayElementChoice;
  elementIndex?: number;
  options: MappingOption[];
  readOnly?: boolean;
  onChangeField: (path?: string[]) => void;
  onChangeElement: (choice: ArrayElementChoice, index?: number) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [modalChoice, setModalChoice] = useState<ArrayElementChoice>('custom');
  const [modalIndex, setModalIndex] = useState(0);
  // 元素声明用本地 state 即时驱动渲染：未注册字段的 setFieldsValue 在父级 Form.useWatch 快照里
  // 可能滞后一拍（会把 getFieldsValue 的新值盖回旧值），因此不依赖父级重渲染。
  const [element, setElement] = useState<{ choice?: ArrayElementChoice; index?: number }>({ choice: elementChoice, index: elementIndex });

  const path = (fieldValue ?? []).join('.');
  const inArray = pathUnderArray(path);
  const form = Form.useFormInstance();

  const applyElement = (choice: ArrayElementChoice, index?: number) => {
    setElement({ choice, index });
    onChangeElement(choice, index);
  };

  const openModal = (choice: ArrayElementChoice, index?: number) => {
    setModalChoice(choice === 'custom' || choice === 'all' ? choice : 'custom');
    setModalIndex(typeof index === 'number' && index >= 0 ? index : 0);
    setModalOpen(true);
  };

  return (
    <Space align="start" size={16} wrap>
      <Form.Item name={locationName} label={locationLabel} rules={[{ required: true }]}>
        <Select
          style={{ width: 260 }}
          allowClear
          placeholder="Please select"
          disabled={readOnly}
          options={locations}
          onChange={() => {
            // 换位置后原来的字段路径不再适用，一并清掉元素声明。
            onChangeField(undefined);
            applyElement('first', undefined);
            form.setFieldValue(fieldName, undefined);
          }}
        />
      </Form.Item>
      <div style={{ minWidth: 300 }}>
        <Form.Item name={fieldName} label={label} rules={[{ required: true }]} style={{ marginBottom: 0 }}>
          <Cascader
            style={{ width: 300 }}
            allowClear
            placeholder="Please select"
            disabled={readOnly || !locationValue}
            options={options}
            expandTrigger="click"
            changeOnSelect={false}
            onChange={(value) => {
              const next = value as string[] | undefined;
              onChangeField(next);
              const nextPath = (next ?? []).join('.');
              // 选中数组下元素 → 立即弹窗声明取哪个元素；非数组字段则清掉元素声明。
              if (pathUnderArray(nextPath)) openModal(element.choice ?? 'first', element.index);
              else applyElement('first', undefined);
            }}
          />
        </Form.Item>
        {locationValue && inArray && (
          <div style={{ marginTop: 2, fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#8c8c8c', display: 'flex', alignItems: 'center', gap: 4 }}>
            {/* Security 目标恒为单一位置，只有 first/last/custom，不提供 `*`。 */}
            <ArrayPathPreview path={path} choice={element.choice ?? 'first'} index={element.index} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} />
            <Button type="link" size="small" style={{ padding: 0, height: 'auto', fontSize: 11 }} disabled={readOnly} onClick={() => openModal(element.choice ?? 'first', element.index)}>
              {element.choice ? 'Change' : 'Select element'}
            </Button>
          </div>
        )}
      </div>
      <ArrayElementModal
        open={modalOpen}
        path={path.length ? `${locationValue}.${path}` : path}
        allowAll={false}
        targetHint={false}
        initialChoice={modalChoice}
        initialIndex={modalIndex}
        onCancel={() => setModalOpen(false)}
        onConfirm={(choice, index) => {
          applyElement(choice, index);
          setModalOpen(false);
        }}
      />
    </Space>
  );
}
