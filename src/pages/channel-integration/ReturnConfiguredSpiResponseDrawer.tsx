import { useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, Card, Cascader, Drawer, Form, Input, Select, Space, Tabs, Tag, Tooltip, Typography, message } from 'antd';
import { ArrowRightOutlined, CaretDownOutlined, CaretRightOutlined, MinusOutlined, MinusSquareOutlined, PlusOutlined, PlusSquareOutlined } from '@ant-design/icons';
import type { VariableItem } from './channelScopeStore';
import type { MappingOption } from './SecurityFieldSelector';
import OrderVariableMapping from './OrderVariableMapping';
import { ArrayElementModal, ArrayPathPreview, pathUnderArray, resolveArrayElementPath, type ArrayElementChoice } from './ArrayElementSelect';

const { Text } = Typography;
type ValueSource = 'flowContext' | 'globalVariable' | 'orderVariable' | 'fixedValue';
type MappingValue = { source: ValueSource; value: string; elementChoice?: 'first' | 'last' | 'custom' | 'all'; elementIndex?: number };
type MappingRow = { source?: string[] | string; target?: string | string[]; operation?: Array<string | number>; operationConfig?: unknown };
type ResponseField = { name: string; type: string; children?: ResponseField[] };
/** Array 响应对应的元素实例：`*`（逐元素）或固定下标，每行独立配置子字段来源。 */
type ElementInstance = { id: string; choice: 'all' | 'custom'; index?: number };

const RESPONSE_FIELDS: ResponseField[] = [
  { name: 'route', type: 'Object', children: [{ name: 'channel', type: 'String' }, { name: 'serviceChannel', type: 'String' }, { name: 'country', type: 'String' }, { name: 'tenant', type: 'String' }, { name: 'institution', type: 'String' }] },
  { name: 'capability', type: 'Object', children: [{ name: 'businessType', type: 'String' }, { name: 'service', type: 'String' }, { name: 'ability', type: 'String' }, { name: 'action', type: 'String' }] },
  { name: 'identity', type: 'Object', children: [{ name: 'routeOrderId', type: 'Long' }, { name: 'upstreamRequestId', type: 'String' }, { name: 'requestReference', type: 'String' }, { name: 'responseReference', type: 'String' }, { name: 'channelOrderId', type: 'String' }, { name: 'sessionId', type: 'String' }] },
  { name: 'result', type: 'Object', children: [{ name: 'status', type: 'Integer' }, { name: 'responseCode', type: 'String' }, { name: 'responseMsg', type: 'String' }, { name: 'channelResponseCode', type: 'String' }, { name: 'channelResponseMsg', type: 'String' }] },
  { name: 'extraResponse', type: 'Object', children: [{ name: 'feeAmount', type: 'Object', children: [{ name: 'amount', type: 'BigDecimal' }, { name: 'currency', type: 'String' }] }, { name: 'feeType', type: 'String' }, { name: 'exchangeRate', type: 'BigDecimal' }] },
  // Array 响应字段：右侧 `+` 新增元素实例行（`_items[n]` 或 `_items[*]`），实例下每个子字段独立配置来源。
  { name: 'subOrderList', type: 'Array', children: [{ name: '_items', type: 'Object', children: [
    { name: 'feature', type: 'Object', children: [{ name: 'featureField', type: 'String' }, { name: 'featureValue', type: 'String' }] },
    { name: 'identity', type: 'Object', children: [{ name: 'responseReference', type: 'String' }] },
    { name: 'result', type: 'Object', children: [{ name: 'status', type: 'String' }] },
  ] }] },
];
const FLOW_CONTEXT_OPTIONS = [
  { value: 'spi.request.sourceAmount.amount', label: 'SPI Request / sourceAmount / amount' },
  { value: 'spi.request.sourceAmount.currency', label: 'SPI Request / sourceAmount / currency' },
  { value: 'spi.request.targetAmount.currency', label: 'SPI Request / targetAmount / currency' },
  { value: 'spi.request.requestReference', label: 'SPI Request / requestReference' },
];
const GENERATED_DATA_OPTIONS = [
  { value: 'date', label: 'Date', children: [{ value: 'timestampMillis', label: 'Timestamp (Milliseconds)' }, { value: 'timestampSeconds', label: 'Timestamp (Seconds)' }, { value: 'iso8601', label: 'ISO 8601' }, { value: 'yyyyMMddHHmmss', label: 'yyyyMMddHHmmss' }] },
  { value: 'random', label: 'Random', children: [{ value: 'uuid', label: 'UUID' }, { value: 'numeric6', label: '6-digit Number' }, { value: 'numeric12', label: '12-digit Number' }, { value: 'alphanumeric16', label: '16-character Alphanumeric' }] },
  { value: 'callback', label: 'Callback', children: [{ value: 'url', label: 'Callback URL' }, { value: 'token', label: 'Callback Token' }] },
];
const RESPONSE_CODES = [
  { value: '61000001', label: '61000001 - Success', message: 'Success', mainState: 'SUCCESS' },
  { value: '61000004', label: '61000004 - Transaction in progress', message: 'Transaction in progress', mainState: 'PENDING' },
  { value: '61000002', label: '61000002 - Failure due to unknown reasons', message: 'Failure due to unknown reasons', mainState: 'FAIL' },
];
const SUB_STATES = [
  { value: 'PAYMENT_SUCCESS', mainState: 'SUCCESS' },
  { value: 'PAYMENT_PENDING_WAIT_CALLBACK', mainState: 'PENDING' },
  { value: 'PAYMENT_FAILED_BY_CHANNEL', mainState: 'FAIL' },
];
const isContainer = (field: ResponseField) => ['Object', 'Array'].includes(field.type);
/** 叶子全路径 → 级联选中值数组（逐级 option.value 链）。 */
const findCascadePath = (options: MappingOption[], leaf: string): string[] | undefined => {
  for (const option of options) {
    if (option.value === leaf) return [option.value];
    if (option.children) {
      const childPath = findCascadePath(option.children, leaf);
      if (childPath) return [option.value, ...childPath];
    }
  }
  return undefined;
};
const collectContainerPaths = (fields: ResponseField[], parent = ''): string[] => fields.flatMap((field) => { const path = parent ? `${parent}.${field.name}` : field.name; return isContainer(field) ? [path, ...collectContainerPaths(field.children ?? [], path)] : []; });
const isMappablePath = (path: string) => path.startsWith('extraResponse.');
const DEFAULT_COLLAPSED_PATHS = new Set(['route', 'capability', 'identity']);

export type ConfiguredSpiResponseConfig = {
  subState: string;
  responseCode: string;
  mainState: string;
  channelResponseCode?: string;
  channelResponseMsg?: string;
  orderWrites: MappingRow[];
  mappings: Record<string, MappingValue>;
  arrayInstances?: Record<string, ElementInstance[]>;
};

export default function ReturnConfiguredSpiResponseDrawer({ open, globalVariables, orderVariables, initialValues, readOnly, onClose, onSave }: {
  open: boolean;
  globalVariables: VariableItem[];
  orderVariables: Array<{ name: string; value?: string }>;
  initialValues?: Record<string, unknown>;
  readOnly?: boolean;
  onClose: () => void;
  onSave: (config: ConfiguredSpiResponseConfig) => void;
}) {
  const [form] = Form.useForm();
  const [subState, setSubState] = useState<string>();
  const [responseCode, setResponseCode] = useState<string>();
  const [channelResponseCode, setChannelResponseCode] = useState('');
  const [channelResponseMsg, setChannelResponseMsg] = useState('');
  const [mappings, setMappings] = useState<Record<string, MappingValue>>({});
  const [arrayInstances, setArrayInstances] = useState<Record<string, ElementInstance[]>>({});
  const [collapsedPaths, setCollapsedPaths] = useState<Set<string>>(() => new Set(DEFAULT_COLLAPSED_PATHS));
  // Array 响应的元素实例声明（`*` 或固定下标），与 http request 的 Array 实例声明同口径。
  const [instanceModal, setInstanceModal] = useState<{ path: string; choice: 'all' | 'custom'; index: number } | null>(null);
  // 标量目标行：来源选到数组下字段时声明取哪个元素（不含 `*`）。
  const [elementModal, setElementModal] = useState<{ key: string; path: string; choice: ArrayElementChoice; index: number } | null>(null);
  const mainState = SUB_STATES.find((item) => item.value === subState)?.mainState;
  const availableResponseCodes = RESPONSE_CODES.filter((item) => item.mainState === mainState);
  const containerPaths = useMemo(() => collectContainerPaths(RESPONSE_FIELDS), []);

  // Response Mapping 的左侧候选（与 http response 同构：Context Fields / Generated Data）。
  const responseSourceOptions: MappingOption[] = useMemo(() => [
    { label: '_order', value: '_order', children: [
      ...FLOW_CONTEXT_OPTIONS.map((item) => ({ label: item.label.replace('SPI Request / ', ''), value: `_order.${item.value}`, type: 'String' })),
      { label: 'subOrderList', value: '_order.subOrderList', type: 'Array', children: [
        { label: '_items', value: '_order.subOrderList._items', type: 'Object', children: [
          { label: 'featureValue', value: '_order.subOrderList._items.feature.featureValue', type: 'String' },
          { label: 'identity.responseReference', value: '_order.subOrderList._items.identity.responseReference', type: 'String' },
        ] },
      ] },
    ] },
    { label: '_globalVariable', value: '_globalVariable', children: globalVariables.map((item) => ({ label: item.name, value: `_globalVariable.${item.id}`, type: 'String' })) },
    { label: '_credential', value: '_credential', children: [{ label: 'Primary API Key', value: '_credential.primaryApiKey', type: 'String' }, { label: 'Client Secret', value: '_credential.clientSecret', type: 'String' }] },
    { label: '_orderVariable', value: '_orderVariable', children: orderVariables.map((item) => ({ label: item.name, value: `_orderVariable.${item.name}`, type: 'String' })) },
    { label: 'Generated Data', value: 'generated', children: GENERATED_DATA_OPTIONS.map((group) => ({ label: group.label, value: `generated.${group.value}`, type: 'String', children: group.children.map((item) => ({ label: item.label, value: `generated.${group.value}.${item.value}`, type: 'String' })) })) },
  ], [globalVariables, orderVariables]);
  const orderVariableTargetOptions: MappingOption[] = useMemo(() => orderVariables.map((item) => ({ label: item.name, value: item.name, type: 'String' })), [orderVariables]);

  const mappingItems = Object.values(mappings);
  const mappingStatus = mappingItems.length === 0 ? 'default' : mappingItems.every((item) => item.value.trim()) ? 'success' : 'error';

  useEffect(() => {
    if (!open) return;
    const saved = initialValues as (ConfiguredSpiResponseConfig & { assignments?: MappingRow[] }) | undefined;
    setSubState(saved?.subState);
    setResponseCode(saved?.responseCode);
    setChannelResponseCode(saved?.channelResponseCode ?? '');
    setChannelResponseMsg(saved?.channelResponseMsg ?? '');
    // 旧配置的 assignments 为扁平 { source: kind, value, target }，转换成行级 { source: 级联链, target }。
    const legacyToRow = (row: Record<string, unknown>): MappingRow => {
      const leaf = Array.isArray(row.value) ? row.value.at(-1) : row.value;
      return { target: row.target as MappingRow['target'], operation: row.operation as MappingRow['operation'], source: leaf ? findCascadePath(responseSourceOptions, String(leaf)) ?? [] : [] };
    };
    const rows = (saved?.orderWrites ?? saved?.assignments ?? []) as Array<Record<string, unknown>>;
    form.setFieldValue('orderWrites', rows.map((row) => Array.isArray(row.source) ? row : legacyToRow(row)));
    setMappings(saved?.mappings ?? {});
    setArrayInstances(saved?.arrayInstances ?? {});
    setCollapsedPaths(new Set(DEFAULT_COLLAPSED_PATHS));
  }, [initialValues, open, form, responseSourceOptions]);

  const orderWrites = Form.useWatch('orderWrites', form) as MappingRow[] | undefined;
  const orderWritesStatus = !orderWrites?.length
    ? 'default'
    : orderWrites.every((row) => row?.target && row?.source && (Array.isArray(row.source) ? row.source.length : String(row.source).trim()))
      ? 'success'
      : 'error';
  const orderResultStatus = subState && responseCode && mainState ? 'success' : 'error';

  const save = () => {
    if (!subState || !responseCode || !mainState) return void message.error('Configure Gateway Sub State and Response Code before saving.');
    // D1：映射值已引用数组下字段但未声明元素 → 阻断保存。
    const incomplete = Object.values(mappings).find((item) => item.value.includes('_items') && !item.elementChoice);
    if (incomplete) return void message.error(`Complete the array element selection for ${incomplete.value}`);
    const rows = (form.getFieldValue('orderWrites') as MappingRow[] | undefined) ?? [];
    if (rows.some((row) => !row?.target || !row?.source || (Array.isArray(row.source) ? !row.source.length : !String(row.source).trim()))) return void message.error('Complete or remove unfinished Order Variable assignments.');
    const filledMappings = Object.fromEntries(Object.entries(mappings).filter(([, item]) => item.value.trim()));
    onSave({ subState, responseCode, mainState, channelResponseCode: channelResponseCode.trim() || undefined, channelResponseMsg: channelResponseMsg.trim() || undefined, orderWrites: rows, mappings: filledMappings, arrayInstances });
  };

  const tabLabel = (label: string, status?: 'success' | 'error') => <Space size={8}><span>{label}</span>{status && <Badge status={status} />}</Space>;
  const columns = 'minmax(340px, 1fr) 42px minmax(300px, 1fr) 100px 34px';

  const kindOf = (value: string): ValueSource => value.startsWith('_globalVariable.') ? 'globalVariable' : value.startsWith('_orderVariable.') ? 'orderVariable' : 'flowContext';

  /** 来源控件：数组下来源按需声明下标；`*` 实例行内自动逐元素、不提供 Change。 */
  const renderSource = (key: string, starLocked: boolean) => {
    const mapping = mappings[key] ?? { source: 'flowContext' as ValueSource, value: '' };
    const underArray = Boolean(mapping.value) && pathUnderArray(mapping.value);
    const element = starLocked ? 'all' : (mapping.elementChoice ?? 'first');
    return <div style={{ minWidth: 0 }}>
      <Cascader
        size="small"
        disabled={readOnly}
        value={mapping.value ? findCascadePath(responseSourceOptions, mapping.value) : undefined}
        options={responseSourceOptions}
        placeholder="Select source value"
        showSearch
        expandTrigger="click"
        style={{ width: '100%' }}
        onChange={(next) => {
          const leaf = Array.isArray(next) && next.length ? String(next[next.length - 1]) : '';
          if (!leaf) {
            setMappings((current) => ({ ...current, [key]: { source: 'fixedValue', value: '' } }));
            return;
          }
          if (starLocked) {
            // 行位于 `*` 元素实例下：来源与实例逐元素对应，无需声明下标。
            setMappings((current) => ({ ...current, [key]: { source: kindOf(leaf), value: leaf, elementChoice: 'all', elementIndex: undefined } }));
            return;
          }
          if (pathUnderArray(leaf)) {
            // 目标为单值：来源在数组下必须声明取第几个元素。
            const index = typeof mappings[key]?.elementIndex === 'number' ? mappings[key]!.elementIndex! : 0;
            setMappings((current) => ({ ...current, [key]: { source: kindOf(leaf), value: leaf, elementChoice: 'custom', elementIndex: index } }));
            setElementModal({ key, path: leaf, choice: 'custom', index });
          } else {
            setMappings((current) => ({ ...current, [key]: { source: kindOf(leaf), value: leaf } }));
          }
        }}
      />
      {underArray && (
        <div style={{ marginTop: 2, fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#8c8c8c', display: 'flex', alignItems: 'center', gap: 4 }}>
          <ArrayPathPreview path={mapping.value} choice={element} index={mapping.elementIndex} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} />
          {!starLocked && (
            <Button
              type="link"
              size="small"
              disabled={readOnly}
              style={{ padding: 0, height: 'auto', fontSize: 11 }}
              onClick={() => setElementModal({ key, path: mapping.value, choice: mapping.elementChoice ?? 'custom', index: typeof mapping.elementIndex === 'number' ? mapping.elementIndex : 0 })}
            >
              {mapping.elementChoice ? 'Change' : 'Select element'}
            </Button>
          )}
        </div>
      )}
    </div>;
  };

  /** Array 响应：新增元素实例（默认下一个固定下标，也可选 `*`）。 */
  const openInstanceModal = (path: string) => {
    const list = arrayInstances[path] ?? [];
    const nextIndex = list.filter((item) => item.choice === 'custom').reduce((max, item) => Math.max(max, item.index ?? 0), -1) + 1;
    setInstanceModal({ path, choice: 'custom', index: nextIndex });
  };
  const applyInstance = (path: string, choice: 'all' | 'custom', index?: number) => {
    setArrayInstances((current) => {
      const list = [...(current[path] ?? [])];
      if (choice === 'all') {
        if (list.some((item) => item.choice === 'all')) return current;
        return { ...current, [path]: [...list, { id: `inst_all_${Date.now()}`, choice: 'all' }] };
      }
      const next = typeof index === 'number' && index >= 0 ? index : 0;
      if (list.some((item) => item.choice === 'custom' && item.index === next)) return current;
      return { ...current, [path]: [...list, { id: `inst_${next}_${Date.now()}`, choice: 'custom', index: next }] };
    });
  };
  const removeInstance = (path: string, instance: ElementInstance) => {
    const base = resolveArrayElementPath(`${path}._items`, instance.choice, instance.index);
    setArrayInstances((current) => ({ ...current, [path]: (current[path] ?? []).filter((item) => item.id !== instance.id) }));
    setMappings((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== base && !key.startsWith(`${base}.`))));
  };

  const systemValueOf = (path: string) => path === 'result.status' ? (mainState ?? 'Derived from Main State') : path === 'result.responseCode' ? (responseCode ?? 'Selected in Response Code') : path === 'result.responseMsg' ? (RESPONSE_CODES.find((item) => item.value === responseCode)?.message ?? 'Derived from Response Code') : path === 'result.channelResponseCode' ? (channelResponseCode || 'Optional, configured in Response Code') : path === 'result.channelResponseMsg' ? (channelResponseMsg || 'Optional, configured in Response Code') : '';

  /** 字段行：容器可展开；Array 显示实例行；标量叶子按需渲染来源。 */
  const renderField = (field: ResponseField, key: string, depth: number, ctx: { inInstance?: boolean; starLocked?: boolean } = {}) => {
    const container = isContainer(field);
    const isArray = field.type === 'Array';
    const mappable = !container && (isMappablePath(key) || Boolean(ctx.inInstance));
    const collapsed = collapsedPaths.has(key);
    const instances = arrayInstances[key] ?? [];
    const instanceChildren = field.children?.find((child) => child.name === '_items')?.children ?? [];
    return <div key={key}>
      <div style={{ display: 'grid', gridTemplateColumns: columns, gap: 8, alignItems: 'center', minHeight: 48, padding: '6px 12px', borderTop: '1px solid #f0f0f0', background: container ? '#fafafa' : '#fff' }}>
        {mappable
          ? <>{renderSource(key, Boolean(ctx.starLocked))}<ArrowRightOutlined style={{ color: '#8c8c8c', justifySelf: 'center' }} /></>
          : <><Text type="secondary">{systemValueOf(key)}</Text><span /></>}
        <div style={{ display: 'flex', alignItems: 'center', paddingLeft: depth * 20 }}>
          {container && !isArray
            ? <Button type="text" size="small" icon={collapsed ? <CaretRightOutlined /> : <CaretDownOutlined />} onClick={() => setCollapsedPaths((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; })} />
            : <span style={{ width: 32 }} />}
          <Text strong={container}>{field.name}</Text>
        </div>
        <Text>{field.type}</Text>
        <div>
          {/* Array 响应：加号新增元素实例行（固定下标或 `*`），每行独立配置来源。 */}
          {isArray && <Tooltip title="Add element row"><Button
            type="text"
            size="small"
            disabled={readOnly}
            aria-label="Add element row"
            icon={<PlusOutlined />}
            onClick={() => openInstanceModal(key)}
          /></Tooltip>}
        </div>
      </div>
      {container && !isArray && !collapsed && (field.children ?? []).map((child) => renderField(child, `${key}.${child.name}`, depth + 1, ctx))}
      {isArray && instances.map((instance) => {
        const instanceBase = resolveArrayElementPath(`${key}._items`, instance.choice, instance.index);
        const starInstance = instance.choice === 'all';
        return <div key={instance.id}>
          <div style={{ display: 'grid', gridTemplateColumns: columns, gap: 8, alignItems: 'center', minHeight: 44, padding: '6px 12px', borderTop: '1px dashed #f0f0f0', background: '#fcfcfc' }}>
            <span />
            <span />
            <div style={{ display: 'flex', alignItems: 'center', paddingLeft: (depth + 1) * 20 }}>
              <span style={{ width: 32 }} />
              <Text strong>{`_items${instance.choice === 'all' ? '[*]' : `[${instance.index ?? 0}]`}`}</Text>
            </div>
            <Text>Object</Text>
            <div>
              <Tooltip title="Remove element row"><Button type="text" size="small" danger disabled={readOnly} aria-label="Remove element row" icon={<MinusOutlined />} onClick={() => removeInstance(key, instance)} /></Tooltip>
            </div>
          </div>
          {instanceChildren.map((child) => renderField(child, `${instanceBase}.${child.name}`, depth + 2, { inInstance: true, starLocked: starInstance }))}
        </div>;
      })}
      {isArray && instances.length === 0 && !readOnly && <div style={{ padding: '10px 12px 10px 12px', color: '#8c8c8c', fontSize: 12, borderTop: '1px dashed #f0f0f0' }}>Click + to add an element row for this array.</div>}
    </div>;
  };

  return <Drawer title="Direct Response" width={1160} open={open} onClose={onClose} extra={!readOnly && <Space><Button onClick={onClose}>Cancel</Button><Button type="primary" onClick={save}>Save</Button></Space>}>
    <Alert type="info" showIcon message="Complete the current Flow and return an SPI response without sending an external request." style={{ marginBottom: 16 }} />
    <Form form={form} component={false} disabled={readOnly}>
      <Tabs items={[
        {
          key: 'order-variable-assignment',
          label: tabLabel('Order Variable', orderWritesStatus === 'default' ? undefined : orderWritesStatus),
          // 与 http 的 Order Variable 页同构：来源 Cascader + 操作类 + 目标字段，均支持数组元素声明。
          children: <OrderVariableMapping
            name="orderWrites"
            title="Value to Order Variable Mapping"
            sourceCascader
            sourceOptions={responseSourceOptions}
            targetOptions={orderVariableTargetOptions}
          />,
        },
        {
          key: 'order-result',
          label: tabLabel('Response Code', orderResultStatus),
          children: <Card size="small"><div style={{ maxWidth: 720 }}>
            <Form.Item label="Gateway Sub State" required><Select style={{ width: '100%' }} disabled={readOnly} value={subState} placeholder="Select Gateway Sub State" options={SUB_STATES.map((item) => ({ value: item.value }))} onChange={(value) => { setSubState(value); const nextMainState = SUB_STATES.find((item) => item.value === value)?.mainState; if (RESPONSE_CODES.find((item) => item.value === responseCode)?.mainState !== nextMainState) setResponseCode(undefined); }} /></Form.Item>
            <Form.Item label="Main State" required><Input disabled value={mainState} placeholder="Derived from Gateway Sub State" /></Form.Item>
            <Form.Item label="Response Code" required><Select style={{ width: '100%' }} disabled={readOnly || !mainState} value={responseCode} placeholder={mainState ? 'Select Response Code' : 'Select Gateway Sub State first'} options={availableResponseCodes} onChange={setResponseCode} /></Form.Item>
            <Form.Item label="Channel Response Code"><Input disabled={readOnly} value={channelResponseCode} placeholder="Optional" onChange={(event) => setChannelResponseCode(event.target.value)} /></Form.Item>
            <Form.Item label="Channel Response Message" style={{ marginBottom: 0 }}><Input disabled={readOnly} value={channelResponseMsg} placeholder="Optional" onChange={(event) => setChannelResponseMsg(event.target.value)} /></Form.Item>
          </div></Card>,
        },
        {
          key: 'spi-response-mapping',
          label: tabLabel('Response Mapping', mappingStatus === 'default' ? undefined : mappingStatus),
          children: <div style={{ border: '1px solid #e8e8e8', borderRadius: 8, overflow: 'hidden' }}><div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', background: '#fafafa' }}><Tag>{Object.values(mappings).filter((item) => item.value.trim()).length} mapped</Tag><Space><Tooltip title="Expand all"><Button size="small" icon={<PlusSquareOutlined />} onClick={() => setCollapsedPaths(new Set())} /></Tooltip><Tooltip title="Collapse all"><Button size="small" icon={<MinusSquareOutlined />} onClick={() => setCollapsedPaths(new Set(containerPaths))} /></Tooltip></Space></div><div style={{ overflowX: 'auto' }}><div style={{ minWidth: 900 }}><div style={{ display: 'grid', gridTemplateColumns: columns, gap: 8, padding: '8px 12px', background: '#fcfcfc', color: '#8c8c8c', fontSize: 11 }}><span>SOURCE VALUE</span><span /><span>SPI RESPONSE FIELD</span><span>TYPE</span><span /></div>{RESPONSE_FIELDS.map((field) => renderField(field, field.name, 0))}</div></div></div>,
        },
      ]} />
    </Form>
    {/* Array 响应的元素实例声明：`*`（逐元素）或固定下标。 */}
    <ArrayElementModal
      open={instanceModal !== null}
      path={instanceModal?.path ?? ''}
      allowAll={false}
      targetHint={false}
      choices={['all', 'custom']}
      hint="(*) maps every element one-to-one. A fixed index adds one element row that you configure separately."
      initialChoice={instanceModal?.choice}
      initialIndex={instanceModal?.index}
      onCancel={() => setInstanceModal(null)}
      onConfirm={(choice, index) => {
        if (instanceModal) applyInstance(instanceModal.path, choice === 'custom' ? 'custom' : 'all', index);
        setInstanceModal(null);
      }}
    />
    {/* 标量目标行的来源元素声明（不含 `*`）。 */}
    <ArrayElementModal
      open={elementModal !== null}
      path={elementModal?.path ?? ''}
      allowAll={false}
      targetHint={false}
      initialChoice={elementModal?.choice}
      initialIndex={elementModal?.index}
      onCancel={() => setElementModal(null)}
      onConfirm={(choice, index) => {
        if (elementModal) {
          // First / Last 直接落对应语义；No.n 落为 custom + 0 基下标。
          const normalized = choice === 'first' || choice === 'last' ? choice : 'custom';
          const customIndex = typeof index === 'number' && index >= 0 ? index : 0;
          setMappings((current) => ({
            ...current,
            [elementModal.key]: {
              ...(current[elementModal.key] ?? { source: kindOf(elementModal.path) as ValueSource, value: elementModal.path }),
              value: elementModal.path,
              elementChoice: normalized,
              elementIndex: normalized === 'custom' ? customIndex : undefined,
            },
          }));
        }
        setElementModal(null);
      }}
    />
  </Drawer>;
}
