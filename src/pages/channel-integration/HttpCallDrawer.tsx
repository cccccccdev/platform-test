import { useMemo, useState } from 'react';
import { Alert, Button, Card, Checkbox, ConfigProvider, Drawer, Form, Input, message, Radio, Select, Space, Switch, Tabs, Tag, Tooltip, Typography } from 'antd';
import { QuestionCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import { useChannelScopeStore } from './channelScopeStore';
import BodySchemaMappingEditor, { type BodySchemaNode } from './BodySchemaMappingEditor';
import FlatFieldMappingEditor from './FlatFieldMappingEditor';
import { mappingOperationOptions } from './mappingOperationOptions';
import { validateOperationConfigs } from './operationConfigs';
import GroovyScriptEditor from './GroovyScriptEditor';
import PathVariableMappingEditor from './PathVariableMappingEditor';
import type { PathSourceOption } from './PathVariableMappingEditor';
import { collectFieldTargetMappings, normalizeTargetMappings, validateTargetMappings } from './TargetMappingList';
import { fallbackStateOptionsFor } from './stateMachineStateOptions';
import { isSubOrderModeEnabled } from '../basic-info/capability/subOrderModeStore';
import ResponseCodeAssemblyEditor, { type AssemblyElementSpec } from './ResponseCodeAssemblyEditor';
import { generatedSourceOptions } from './contextSourceOptions';
import { ArrayElementModal, ArrayPathPreview, pathUnderArray, type ArrayElementChoice } from './ArrayElementSelect';
import { bodyNodesToCascader, rowsToCascader, SecurityFieldSelector, type MappingOption } from './SecurityFieldSelector';
import OrderVariableMapping from './OrderVariableMapping';

const { Text, Title } = Typography;
const types = ['String', 'Integer', 'Long', 'BigDecimal', 'Boolean', 'Object', 'Array'].map((value) => ({ label: value, value }));
const flatTypes = types.filter((option) => !['Object', 'Array'].includes(option.value));
const formats = ['Custom', 'FORM_DATA', 'JSON', 'X_WWW_FORM_URLENCODED', 'XML'].map((value) => ({ label: value, value }));
const unknownResponseHandlingOptions = ['PENDING', 'FAIL'].map((value) => ({ label: value, value }));
const signing = ['Custom', 'HMAC (SHA256)', 'HMAC (SHA512)', 'MD5', 'RSA (SHA1)', 'RSA (SHA256)', 'RSA (SHA512)', 'SHA1', 'SHA256', 'SHA512'].map((value) => ({ label: value, value }));
const encryption = ['AES (CBC)', 'AES (ECB)', 'Custom', 'RSA'].map((value) => ({ label: value, value }));
const requestScriptHelp = `/**
* @param
* param._credential (JSONObject)
* param._globalVariable (JSONObject)
* param._order (JSONObject)
* @return JSONObject containing pathVariables, queryParameters, requestHeaders and requestBody
*/`;
const responseScriptHelp = `/**
* @param param
* param._globalVariable (JSONObject)
* param._order (JSONObject)
* param._responseHeader (JSONObject)
* param._responseBody (JSONObject)
* @return Order
*/`;
const requestMessageScriptHelp = `/**
*
* @param
*
* The data included in param is as follows:
*
* "param" is the field selected to participate in the assembly message
*
* @return Return a request message of string type
*/`;
const responseMessageScriptHelp = `/**
*
* @param param
*
* The data included in param is as follows:
*
* param is the message of the external channel response, of string type
*
* @return Return a object of JSONObject type
*
*/`;
const collectBodyOptions = (nodes: BodySchemaNode[], parent = ''): Array<{ label: string; value: string }> => nodes.flatMap((node) => {
  const path = parent ? `${parent}.${node.name}` : node.name;
  return ['Object', 'Array'].includes(node.type) ? collectBodyOptions(node.children ?? [], path) : [{ label: path, value: path }];
});

type ScopedBodyField = { label: string; value: string; scope: string };
const collectArrayItemFields = (nodes: BodySchemaNode[], parent = '', insideArray = false): ScopedBodyField[] => nodes.flatMap((node) => {
  const rawPath = parent ? `${parent}.${node.name}` : node.name;
  const displayPath = rawPath.replace(/\._items(?=\.|$)/g, '[*]');
  const nextInsideArray = insideArray || node.type === 'Array';
  if (['Object', 'Array'].includes(node.type)) return collectArrayItemFields(node.children ?? [], rawPath, nextInsideArray);
  return insideArray ? [{ label: displayPath, value: rawPath, scope: parent }] : [];
});

const Dot = ({ color }: { color: string }) => <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 7, background: color }} />;
const tabLabel = (label: string, state: 'empty' | 'ok' | 'error') => <Space size={6}><span>{label}</span>{state !== 'empty' && <Dot color={state === 'ok' ? '#52c41a' : '#ff4d4f'} />}</Space>;
const emptyStyle = { padding: 14, color: '#8c8c8c', background: '#fafafa', borderRadius: 6 } as const;
const hasValue = (value: unknown) => Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== '';
const hasRows = (value: unknown): value is Array<Record<string, unknown>> => Array.isArray(value) && value.length > 0;
const hasCascaderValue = (value: unknown) => Array.isArray(value) && value.length > 0;
type TabState = 'empty' | 'ok' | 'error';

const flatFieldState = (fields: unknown, direction: 'request' | 'response' = 'request'): TabState => {
  if (!hasRows(fields)) return 'empty';
  return fields.every((field) => {
    const hasMapping = direction === 'request' ? hasCascaderValue(field.sourceValue) : true;
    const targetsComplete = direction === 'response' ? normalizeTargetMappings(field).every((mapping) => hasValue(mapping.targetValue)) : true;
    // 条件赋值的目标行没有 FIELD 名（取值由条件决定），只校验右侧目标字段。
    const nameComplete = hasValue(field.name) || Boolean(field.conditionalTargetRow);
    return nameComplete && hasValue(field.type) && hasMapping && targetsComplete;
  }) ? 'ok' : 'error';
};

const bodyNodeComplete = (node: BodySchemaNode, direction: 'request' | 'response'): boolean => {
  // response 条件赋值的目标行没有 FIELD 名（取值由条件决定），只校验右侧目标字段。
  if (!node.conditionalTargetRow && !hasValue(node.name)) return false;
  if (!hasValue(node.type)) return false;
  if (['Object', 'Array'].includes(node.type)) return (node.children ?? []).every((child) => bodyNodeComplete(child, direction));
  return direction === 'request'
    ? hasCascaderValue(node.sourceId)
    : normalizeTargetMappings(node).every((mapping) => hasValue(mapping.targetValue));
};

const bodySchemaState = (nodes: unknown, direction: 'request' | 'response' = 'request'): TabState => {
  if (!Array.isArray(nodes) || nodes.length === 0) return 'empty';
  return nodes.every((node) => bodyNodeComplete(node as BodySchemaNode, direction)) ? 'ok' : 'error';
};

const mappingState = (rows: unknown): TabState => {
  if (!hasRows(rows)) return 'empty';
  // 条件赋值的目标行左侧来源为空是预期的，只要求右侧选好目标字段。
  return rows.every((row) => row != null && typeof row === 'object' && hasValue(row.target) && (row.conditionalTargetRow || hasValue(row.source))) ? 'ok' : 'error';
};

const mergeTabStates = (states: TabState[]): TabState => {
  if (states.includes('error')) return 'error';
  if (states.includes('ok')) return 'ok';
  return 'empty';
};
type Props = {
  open: boolean;
  channelCode: string;
  initialValues?: Record<string, unknown>;
  readOnly?: boolean;
  channelMerchantInfoAvailable?: boolean;
  stateMachine?: string;
  businessType?: string;
  ability?: string;
  onClose: () => void;
  onSave: (config: Record<string, unknown>) => void;
};

/**
 * 单值字段下拉 + 数组元素声明（Response Code 页用，不含 `*`）。
 * 选到数组下元素（路径含 `_items`）→ 立即弹窗声明取哪个元素，下拉下方展示方括号预览。
 */
function ElementAwareSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  elementChoice,
  elementIndex,
  onElementChange,
}: {
  value?: string;
  onChange?: (value?: string) => void;
  options: Array<{ label: string; value: string }>;
  placeholder?: string;
  disabled?: boolean;
  elementChoice?: ArrayElementChoice;
  elementIndex?: number;
  onElementChange?: (choice?: ArrayElementChoice, index?: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [modalChoice, setModalChoice] = useState<ArrayElementChoice>('custom');
  const [modalIndex, setModalIndex] = useState(0);
  const path = typeof value === 'string' ? value : '';
  const openModal = () => {
    setModalChoice('custom');
    setModalIndex(typeof elementIndex === 'number' && elementIndex >= 0 ? elementIndex : 0);
    setOpen(true);
  };
  return (
    <div style={{ minWidth: 0, width: '100%' }}>
      <Select
        showSearch
        optionFilterProp="label"
        allowClear
        disabled={disabled}
        value={value || undefined}
        options={options}
        placeholder={placeholder}
        style={{ width: '100%' }}
        onChange={(next) => {
          onChange?.(next);
          if (next && pathUnderArray(next)) {
            // 换了路径，旧的下标声明不再适用，先清空再弹窗。
            onElementChange?.(undefined, undefined);
            openModal();
          } else if (next) {
            onElementChange?.(undefined, undefined);
          }
        }}
      />
      {path && pathUnderArray(path) && (
        <div style={{ marginTop: 2, fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#8c8c8c', display: 'flex', alignItems: 'center', gap: 4 }}>
          <ArrayPathPreview path={path} choice={elementChoice ?? 'first'} index={elementIndex} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} />
          <Button type="link" size="small" style={{ padding: 0, height: 'auto', fontSize: 11 }} disabled={disabled} onClick={openModal}>
            {elementChoice ? 'Change' : 'Select element'}
          </Button>
        </div>
      )}
      <ArrayElementModal
        open={open}
        path={path}
        allowAll={false}
        targetHint={false}
        initialChoice={modalChoice}
        initialIndex={modalIndex}
        onCancel={() => setOpen(false)}
        onConfirm={(choice, index) => {
          onElementChange?.(choice, choice === 'custom' ? index : undefined);
          setOpen(false);
        }}
      />
    </div>
  );
}

export default function HttpCallDrawer({ open, channelCode, initialValues = {}, readOnly = false, channelMerchantInfoAvailable = false, stateMachine = '', businessType = '', ability = '', onClose, onSave }: Props) {
  const [form] = Form.useForm();
  const [activeTab, setActiveTab] = useState('request');
  const [, force] = useState(0);
  const store = useChannelScopeStore();
  const credentials = store.credentialsByChannel[channelCode] ?? [];
  const globals = store.globalVariablesByChannel[channelCode] ?? [];
  const orders = store.orderVariablesByChannel[channelCode] ?? [];
  const auth = store.authenticationsByChannel[channelCode] ?? [];
  const endpoints = store.outboundEndpointsByChannel[channelCode] ?? [];
  const subOrderModeEnabled = Boolean(businessType && ability && isSubOrderModeEnabled(businessType, ability));
  const spiRequest = channelCode === 'EVEXIN'
    ? ['content', 'mobileNumber', 'requestReference', 'responseReference', 'needNotify']
    : ['amount', 'currency', 'reference', 'customerId', 'accountNumber', 'bankCode', 'timestamp', 'needNotify'];
  const spiResponse = channelCode === 'EVEXIN'
    ? ['channelResponseCode', 'responseMessage', 'responseReference', 'status']
    : ['responseCode', 'responseMessage', 'status', 'channelReference', 'amount', 'currency', 'customerId'];
  const requestTypes: Record<string, string> = { amount: 'BigDecimal', timestamp: 'Long', needNotify: 'Boolean' };
  const responseTypes: Record<string, string> = { amount: 'BigDecimal' };
  const subOrderResponseFields = [
    { path: 'feature.featureField', type: 'String' },
    { path: 'feature.featureValue', type: 'String' },
    { path: 'identity.responseReference', type: 'String' },
    { path: 'extraResponse.sendTime', type: 'String' },
    { path: 'extraResponse.sender', type: 'String' },
    { path: 'extraResponse.deliveryTime', type: 'String' },
    { path: 'result.status', type: 'String' },
    { path: 'result.responseCode', type: 'String' },
    { path: 'result.responseMsg', type: 'String' },
    { path: 'result.channelResponseCode', type: 'String' },
    { path: 'result.channelResponseMsg', type: 'String' },
  ];
  const subOrderListOption: MappingOption = {
    label: 'subOrderList',
    value: '_order.subOrderList',
    type: 'Array',
    children: [{
      label: '_items',
      value: '_order.subOrderList._items',
      type: 'Object',
      children: [
        { label: 'feature', value: '_order.subOrderList._items.feature', type: 'Object', children: [
          { label: 'featureField', value: '_order.subOrderList._items.feature.featureField', type: 'String' },
          { label: 'featureValue', value: '_order.subOrderList._items.feature.featureValue', type: 'String' },
        ] },
        { label: 'identity', value: '_order.subOrderList._items.identity', type: 'Object', children: [
          { label: 'requestReference', value: '_order.subOrderList._items.identity.requestReference', type: 'String' },
          { label: 'responseReference', value: '_order.subOrderList._items.identity.responseReference', type: 'String' },
        ] },
        { label: 'extraRequest', value: '_order.subOrderList._items.extraRequest', type: 'Object', children: [
          { label: 'content', value: '_order.subOrderList._items.extraRequest.content', type: 'String' },
        ] },
        { label: 'result', value: '_order.subOrderList._items.result', type: 'Object', children: [
          { label: 'status', value: '_order.subOrderList._items.result.status', type: 'String' },
          { label: 'responseCode', value: '_order.subOrderList._items.result.responseCode', type: 'String' },
          { label: 'responseMsg', value: '_order.subOrderList._items.result.responseMsg', type: 'String' },
          { label: 'channelResponseCode', value: '_order.subOrderList._items.result.channelResponseCode', type: 'String' },
          { label: 'channelResponseMsg', value: '_order.subOrderList._items.result.channelResponseMsg', type: 'String' },
        ] },
        { label: 'extraResponse', value: '_order.subOrderList._items.extraResponse', type: 'Object', children: [
          { label: 'sendTime', value: '_order.subOrderList._items.extraResponse.sendTime', type: 'String' },
          { label: 'sender', value: '_order.subOrderList._items.extraResponse.sender', type: 'String' },
          { label: 'deliveryTime', value: '_order.subOrderList._items.extraResponse.deliveryTime', type: 'String' },
        ] },
      ],
    }],
  };
  const orderContextOption: MappingOption = {
    label: '_order',
    value: '_order',
    type: 'Object',
    children: [
      { label: 'route', value: '_order.route', type: 'Object', children: ['channel', 'serviceChannel', 'country', 'tenant', 'party', 'institution'].map((name) => ({ label: name, value: `_order.route.${name}`, type: 'String' })) },
      { label: 'capability', value: '_order.capability', type: 'Object', children: ['businessType', 'action', 'ability', 'service'].map((name) => ({ label: name, value: `_order.capability.${name}`, type: 'String' })) },
      { label: 'identity', value: '_order.identity', type: 'Object', children: ['routeOrderId', 'origRouteOrderId', 'requestReference', 'responseReference', 'channelOrderId', 'sessionId'].map((name) => ({ label: name, value: `_order.identity.${name}`, type: name.toLowerCase().includes('orderid') ? 'Long' : 'String' })) },
      { label: 'extraRequest', value: '_order.extraRequest', type: 'Object', children: [
        { label: 'mobileNumberList', value: '_order.extraRequest.mobileNumberList', type: 'Array', children: [
          { label: '_items', value: '_order.extraRequest.mobileNumberList._items', type: 'String' },
        ] },
        { label: 'content', value: '_order.extraRequest.content', type: 'String' },
        { label: 'sender', value: '_order.extraRequest.sender', type: 'String' },
      ] },
      ...(subOrderModeEnabled ? [subOrderListOption] : []),
      { label: 'result', value: '_order.result', type: 'Object', children: ['status', 'responseCode', 'responseMsg', 'channelResponseCode', 'channelResponseMsg'].map((name) => ({ label: name, value: `_order.result.${name}`, type: 'String' })) },
      { label: 'extraResponse', value: '_order.extraResponse', type: 'Object', children: ['sendTime', 'sender', 'deliveryTime'].map((name) => ({ label: name, value: `_order.extraResponse.${name}`, type: 'String' })) },
    ],
  };
  const requestContextOptions = [
    { label: 'SPI Request', options: spiRequest.map(v => ({ label: v, value: `spi.request.${v}`, type: requestTypes[v] ?? 'String' })) },
    { label: 'Global Variables', options: globals.map(v => ({ label: v.name, value: `global.${v.name}`, type: 'String' })) },
    { label: 'Order Variables', options: orders.map(v => ({ label: v.name, value: `order.${v.name}`, type: 'String' })) },
    { label: 'Credentials', options: credentials.map(v => ({ label: v.key, value: `credential.${v.key}`, type: 'String' })) },
    ...(channelMerchantInfoAvailable ? [{ label: 'Channel Merchant Info', options: [{ label: 'channelMerchantId', value: 'channelMerchantInfo.channelMerchantId', type: 'String' }] }] : []),
  ];
  const requestValueOptions = [
    { label: 'Context Fields', options: [orderContextOption] },
    ...requestContextOptions,
    { label: 'Generated Data', options: generatedSourceOptions },
  ];
  const responseContextOptions = [
    { label: 'SPI Response', options: spiResponse.map(v => ({ label: v, value: `spi.response.${v}`, type: responseTypes[v] ?? 'String' })) },
    // Demo 造数：SPI 侧的 Array 字段（deliveryReport[*]），用于在非子单场景验证「目标位于数组下」的元素选择交互。
    {
      label: 'SPI Response · deliveryReport[*]',
      options: [
        { path: 'status', type: 'String' },
        { path: 'responseCode', type: 'String' },
        { path: 'responseMessage', type: 'String' },
        { path: 'reference', type: 'String' },
        { path: 'extra.deliveredAt', type: 'String' },
      ].map(({ path, type }) => ({
        label: `deliveryReport[*].${path}`,
        value: `spi.response.deliveryReport._items.${path}`,
        type,
      })),
    },
    ...(subOrderModeEnabled ? [{
      label: 'SPI Response · subOrderList[*]',
      options: subOrderResponseFields.map(({ path, type }) => ({
        label: path,
        value: `spi.response.subOrderList._items.${path}`,
        type,
      })),
    }] : []),
    { label: 'Global Variables', options: globals.map(v => ({ label: v.name, value: `global.${v.name}`, type: 'String' })) },
    { label: 'Order Variables', options: orders.map(v => ({ label: v.name, value: `order.${v.name}`, type: 'String' })) },
  ];
  const pathOrderContextOption = orderContextOption as NonNullable<PathSourceOption['children']>[number];
  const pathSourceOptions: PathSourceOption[] = [
    { label: 'Context Fields', value: 'contextFields', children: [pathOrderContextOption] },
    ...requestContextOptions.map((group) => ({ label: group.label, value: group.label, children: group.options.map(({ label, value, type }) => ({ label, value, type })) })),
    { label: 'Generated Data', value: 'generated', children: generatedSourceOptions },
  ];
  const requestOrderSourceOptions: MappingOption[] = [
    { label: 'Context Fields', value: 'contextFields', children: [
      orderContextOption,
      { label: '_globalVariable', value: '_globalVariable', children: globals.map(v => ({ label: v.name, value: `_globalVariable.${v.name}`, type: 'String' })) },
      { label: '_credential', value: '_credential', children: credentials.map(v => ({ label: v.key, value: `_credential.${v.key}`, type: 'String' })) },
    ] },
    { label: 'Generated Data', value: 'generatedData', children: generatedSourceOptions },
  ];
  const spiResponseTargetOptions: MappingOption[] = [
    { label: '_order', value: '_order', children: [
      ...spiResponse.map(v => ({ label: v, value: `_order.${v}`, type: responseTypes[v] ?? 'String' })),
      ...(subOrderModeEnabled ? [subOrderListOption] : []),
    ] },
  ];
  const globalOptions = globals.map(v => ({ label: `${v.name} · ${v.value}`, value: v.name, type: 'String' }));
  const orderOptions = orders.map(v => ({ label: v.name, value: v.name, type: 'String' }));
  const requestMappingMode = Form.useWatch('requestMappingMode', form) ?? 'configuration';
  const responseMappingMode = Form.useWatch('responseMappingMode', form) ?? 'configuration';
  const requestFormat = Form.useWatch('requestFormat', form) ?? 'JSON';
  const responseFormat = Form.useWatch('responseFormat', form) ?? 'JSON';
  const watchedValues = Form.useWatch([], form) ?? {};
  const initialEndpoint = endpoints.find((endpoint) => endpoint.id === initialValues.endpointId) ?? endpoints.find((endpoint) => endpoint.path === initialValues.path);
  const initialFormValues = {
    protocol: initialEndpoint?.protocol ?? 'HTTP', method: initialEndpoint?.method, path: initialEndpoint?.path, endpointId: initialEndpoint?.id, endpointVersion: initialEndpoint?.version, requestMappingMode: 'configuration', responseMappingMode: 'configuration', requestFormat: 'JSON', responseFormat: 'JSON', authDestination: 'default', responseFallback: 'FAIL', responseCodeMode: 'default', bodyFieldMode: 'all', subOrderMappingEnabled: false, ...initialValues,
    // Auth 目标字段与 Security 同口径（级联路径数组）；旧配置的自由文本按 `.` 拆段兼容。
    authDestinationField: Array.isArray(initialValues.authDestinationField)
      ? initialValues.authDestinationField
      : typeof initialValues.authDestinationField === 'string' && initialValues.authDestinationField
        ? initialValues.authDestinationField.split('.')
        : undefined,
  };
  const allValues = { ...initialFormValues, ...form.getFieldsValue(true), ...watchedValues } as Record<string, any>;
  const selectedEndpoint = endpoints.find((endpoint) => endpoint.id === allValues.endpointId);
  const requestBody = allValues.requestBody as BodySchemaNode[] | undefined;
  const requestBodyOptions = collectBodyOptions(requestBody ?? []);
  const responseBody = allValues.responseBody as BodySchemaNode[] | undefined;
  const responseBodyOptions = collectBodyOptions(responseBody ?? []);
  const authEnabled = Form.useWatch('authEnabled', form);
  const authDestination = Form.useWatch('authDestination', form) ?? 'default';
  // Auth 目标字段：位置决定字段树；数组下元素另需声明下标。
  const authDestinationLocation = Form.useWatch('authDestinationLocation', form);
  const authDestinationFieldValue = Form.useWatch('authDestinationField', form) as string[] | undefined;
  const authDestinationFieldElement = Form.useWatch('authDestinationFieldElement', form) as ArrayElementChoice | undefined;
  const authDestinationFieldElementIndex = Form.useWatch('authDestinationFieldElementIndex', form) as number | undefined;
  const signingEnabled = Form.useWatch('signingEnabled', form);
  const encryptionEnabled = Form.useWatch('encryptionEnabled', form);
  const verificationEnabled = Form.useWatch('verificationEnabled', form);
  const decryptionEnabled = Form.useWatch('decryptionEnabled', form);
  // Security 目标位置（决定字段树级联的候选）。
  const signingDestinationLocation = Form.useWatch('signingDestinationLocation', form);
  const encryptionDestinationLocation = Form.useWatch('encryptionDestinationLocation', form);
  const signatureFieldLocation = Form.useWatch('signatureFieldLocation', form);
  const decryptionDestinationLocation = Form.useWatch('decryptionDestinationLocation', form);
  // Security 目标字段路径与数组元素声明（字段位于数组下时才有意义）。
  const signingDestinationPath = Form.useWatch('signingDestination', form) as string[] | undefined;
  const encryptionDestinationPath = Form.useWatch('encryptionDestination', form) as string[] | undefined;
  const signatureFieldPath = Form.useWatch('signatureField', form) as string[] | undefined;
  const encryptedFieldPath = Form.useWatch('encryptedField', form) as string[] | undefined;
  const signingDestinationElement = Form.useWatch('signingDestinationElement', form) as ArrayElementChoice | undefined;
  const encryptionDestinationElement = Form.useWatch('encryptionDestinationElement', form) as ArrayElementChoice | undefined;
  const signatureFieldElement = Form.useWatch('signatureFieldElement', form) as ArrayElementChoice | undefined;
  const encryptedFieldElement = Form.useWatch('encryptedFieldElement', form) as ArrayElementChoice | undefined;
  const signingDestinationElementIndex = Form.useWatch('signingDestinationElementIndex', form) as number | undefined;
  const encryptionDestinationElementIndex = Form.useWatch('encryptionDestinationElementIndex', form) as number | undefined;
  const signatureFieldElementIndex = Form.useWatch('signatureFieldElementIndex', form) as number | undefined;
  const encryptedFieldElementIndex = Form.useWatch('encryptedFieldElementIndex', form) as number | undefined;
  // Response Code 页的数组元素声明（并行/行级表单字段）。
  const responseCodeAssemblyElements = Form.useWatch('responseCodeAssemblyElements', form) as AssemblyElementSpec[] | undefined;
  const subOrderAssemblyElements = Form.useWatch('subOrderResponseCodeAssemblyElements', form) as AssemblyElementSpec[] | undefined;
  const responseMessageFieldElement = Form.useWatch('responseMessageFieldElement', form) as ArrayElementChoice | undefined;
  const responseMessageFieldIndex = Form.useWatch('responseMessageFieldIndex', form) as number | undefined;
  const subOrderFeatureValueElement = Form.useWatch('subOrderFeatureValueElement', form) as ArrayElementChoice | undefined;
  const subOrderFeatureValueIndex = Form.useWatch('subOrderFeatureValueIndex', form) as number | undefined;
  const subOrderMessageElement = Form.useWatch('subOrderResponseMessageElement', form) as ArrayElementChoice | undefined;
  const subOrderMessageIndex = Form.useWatch('subOrderResponseMessageIndex', form) as number | undefined;
  const responseCodeMode = Form.useWatch('responseCodeMode', form) ?? 'default';
  const responseFallback = Form.useWatch('responseFallback', form);
  const subOrderMappingEnabled = Boolean(Form.useWatch('subOrderMappingEnabled', form));
  const subOrderComponentInstance = Form.useWatch('subOrderComponentInstance', form);
  const subOrderFeatureValueField = Form.useWatch('subOrderFeatureValueField', form);
  const arrayItemFields = collectArrayItemFields(responseBody ?? []);
  const featureValueOptions = arrayItemFields.map(({ label, value }) => ({ label, value }));
  const selectedFeatureScope = arrayItemFields.find((field) => field.value === subOrderFeatureValueField)?.scope;
  const sameLevelResponseFields = arrayItemFields
    .filter((field) => field.scope === selectedFeatureScope)
    .map(({ label, value }) => ({ label, value }));
  const subOrderAssemblyOptions = [
    { label: 'HTTP Status Code', value: 'httpStatus' },
    ...sameLevelResponseFields,
  ];
  const fallbackSubStates = useMemo(() => fallbackStateOptionsFor(stateMachine), [stateMachine]);
  const matchingFallbackSubStates = fallbackSubStates.filter((item) => item.mainState === responseFallback);
  const matchingSubOrderSubStates = fallbackSubStates.filter((item) => item.mainState === subOrderComponentInstance);
  const defaultSubOrderStateOptions = fallbackSubStates.filter((item) => item.mainState === 'PENDING' && item.initiallyReachable);
  const path = allValues.path ?? '';
  const pathVariables = useMemo(() => {
    const found: string[] = [];
    const pattern = /\{([^}]+)\}/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(String(path))) !== null) if (!found.includes(match[1])) found.push(match[1]);
    return found;
  }, [path]);
  const state = (key: string): TabState => {
    if (key === 'path') return pathVariables.length ? 'ok' : 'empty';
    if (key === 'params') return flatFieldState(allValues.queryParams);
    if (key === 'requestHeaders') return flatFieldState(allValues.requestHeaders);
    if (key === 'requestBody') return bodySchemaState(allValues.requestBody);
    if (key === 'orderWrites') return mappingState(allValues.orderWrites);
    if (key === 'requestFields') return requestMappingMode === 'script'
      ? (hasValue(allValues.requestMappingScript) ? 'ok' : 'error')
      : mergeTabStates([state('path'), state('params'), state('requestHeaders'), state('requestBody'), state('orderWrites')]);
    if (key === 'authorization') {
      if (!authEnabled) return 'empty';
      if (!hasValue(allValues.authId)) return 'error';
      if (authDestination === 'custom' && (!hasValue(allValues.authDestinationLocation) || !hasValue(allValues.authDestinationField))) return 'error';
      return 'ok';
    }
    if (key === 'requestSecurity') {
      const signingState: TabState = signingEnabled ? (hasValue(allValues.signingAlgorithm) && hasValue(allValues.signingScript) && hasValue(allValues.signingDestinationLocation) && hasCascaderValue(allValues.signingDestination) ? 'ok' : 'error') : 'empty';
      const encryptionState: TabState = encryptionEnabled ? (hasValue(allValues.encryptionAlgorithm) && hasValue(allValues.encryptionDestinationLocation) && hasCascaderValue(allValues.encryptionDestination) ? 'ok' : 'error') : 'empty';
      return mergeTabStates([signingState, encryptionState]);
    }
    if (key === 'requestFormat') {
      if (!hasValue(allValues.requestFormat)) return 'error';
      if (allValues.bodyFieldMode === 'choose' && !hasRows(allValues.selectedRequestBodyFields)) return 'error';
      if (allValues.requestFormat === 'Custom' && (!hasValue(allValues.customRequestContentType) || !hasValue(allValues.requestMessageScript))) return 'error';
      return 'ok';
    }
    if (key === 'responseHeaders') return flatFieldState(allValues.responseHeaders, 'response');
    if (key === 'responseBody') return bodySchemaState(allValues.responseBody, 'response');
    if (key === 'responseGlobalMappings') return mappingState(allValues.responseGlobalMappings);
    if (key === 'responseOrderMappings') return mappingState(allValues.responseOrderMappings);
    if (key === 'responseFields') return responseMappingMode === 'script'
      ? (hasValue(allValues.responseMappingScript) ? 'ok' : 'error')
      : mergeTabStates([state('responseHeaders'), state('responseBody'), state('responseGlobalMappings'), state('responseOrderMappings')]);
    if (key === 'responseSecurity') {
      const verificationState: TabState = verificationEnabled ? (hasValue(allValues.verificationAlgorithm) && hasValue(allValues.signatureFieldLocation) && hasCascaderValue(allValues.signatureField) ? 'ok' : 'error') : 'empty';
      const decryptionState: TabState = decryptionEnabled ? (hasValue(allValues.decryptionAlgorithm) && hasValue(allValues.decryptionDestinationLocation) && hasCascaderValue(allValues.encryptedField) ? 'ok' : 'error') : 'empty';
      return mergeTabStates([verificationState, decryptionState]);
    }
    if (key === 'responseFormat') {
      if (!hasValue(allValues.responseFormat)) return 'error';
      if (allValues.responseFormat === 'Custom' && !hasValue(allValues.responseMessageScript)) return 'error';
      return 'ok';
    }
    if (key === 'responseCode') {
      const parentComplete = hasValue(allValues.responseFallback)
        && (subOrderModeEnabled || hasValue(allValues.responseFallbackSubState))
        && (responseCodeMode === 'custom' ? hasValue(allValues.responseCodeScript) : hasRows(allValues.responseCodeAssembly));
      const subOrderComplete = !subOrderModeEnabled || !subOrderMappingEnabled || (
        hasValue(allValues.subOrderComponentInstance)
        && matchingSubOrderSubStates.some((item) => item.value === allValues.subOrderComponentSubState)
        && hasValue(allValues.subOrderFeatureValueField)
        && hasRows(allValues.subOrderResponseCodeAssembly)
      );
      const defaultSubOrderComplete = !subOrderModeEnabled || defaultSubOrderStateOptions.some((item) => item.value === allValues.defaultSubOrderSubState);
      return parentComplete && subOrderComplete && defaultSubOrderComplete ? 'ok' : 'error';
    }
    if (key === 'request') return mergeTabStates([state('requestFields'), state('authorization'), state('requestSecurity'), state('requestFormat')]);
    if (key === 'response') return mergeTabStates([state('responseFormat'), state('responseFields'), state('responseSecurity'), state('responseCode')]);
    return 'empty';
  };

  // ── Security：目标字段选择（生产口径：位置下拉 + 该位置下的字段树级联） ──
  /** 目标区域枚举，名称与生产一致。 */
  const destinationLocations = [
    { label: 'pathVariables', value: 'pathVariables' },
    { label: 'queryParameters', value: 'queryParameters' },
    { label: 'requestHeaders', value: 'requestHeaders' },
    { label: 'requestBody', value: 'requestBody' },
  ];
  const responseLocations = [
    { label: 'responseHeaders', value: 'responseHeaders' },
    { label: 'responseBody', value: 'responseBody' },
  ];
  /** 凭据清单作为 Secret Key 候选。 */
  const credentialOptions = credentials.map((item) => ({ label: item.key, value: item.key }));
  /**
   * 按目标位置返回可选字段树：
   * - request/response Body → 当前录入的 schema（与 Body 页一致）；
   * - Header / Query Param / Path Variable → 该区域已配置的行；
   * - 未选择位置时返回空（先选位置再选字段）。
   */
  const destinationFieldOptions = (location?: string): MappingOption[] => {
    if (!location) return [];
    switch (location) {
      case 'requestBody':
        return [{ label: 'ROOT', value: 'ROOT', children: bodyNodesToCascader(requestBody) }];
      case 'responseBody':
        return [{ label: 'ROOT', value: 'ROOT', children: bodyNodesToCascader(responseBody) }];
      case 'requestHeaders':
        return rowsToCascader(allValues.requestHeaders as Array<{ name?: string }> | undefined);
      case 'responseHeaders':
        return rowsToCascader(allValues.responseHeaders as Array<{ name?: string }> | undefined);
      case 'queryParameters':
        return rowsToCascader(allValues.queryParams as Array<{ name?: string }> | undefined);
      case 'pathVariables':
        return pathVariables.map((name) => ({ label: name, value: name }));
      default:
        return [];
    }
  };

  /** Auth 目标字段候选：按 Target Area（Path Vars / Query / Headers / Body）返回字段树。 */
  const authFieldOptions = (location?: string): MappingOption[] => {
    switch (location) {
      case 'Request Body':
        return [{ label: 'ROOT', value: 'ROOT', children: bodyNodesToCascader(requestBody) }];
      case 'Request Headers':
        return rowsToCascader(allValues.requestHeaders as Array<{ name?: string }> | undefined);
      case 'Query Parameters':
        return rowsToCascader(allValues.queryParams as Array<{ name?: string }> | undefined);
      case 'Path Variables':
        return pathVariables.map((name) => ({ label: name, value: name }));
      default:
        return [];
    }
  };

  const securityItems = (mode: 'request' | 'response') => mode === 'request' ? [
    { key: 'signing', label: <Space><Form.Item name="signingEnabled" valuePropName="checked" noStyle><Switch size="small" /></Form.Item>Signing</Space>, children: signingEnabled ? <>
      <Form.Item name="signingAlgorithm" label="Signing Algorithm" rules={[{ required: true }]}><Select options={signing} /></Form.Item>
      <Form.Item name="signingSources" label="Signing Source Fields"><Checkbox.Group options={['Path Variables', 'Query Parameters', 'Request Headers', 'Request Body']} /></Form.Item>
      <GroovyScriptEditor name="signingScript" helpText="Use the selected request fields as param input and return the signing result." />
      {/* 生产口径：目标字段 = 「位置」下拉 + 该位置下的字段树级联；数组下元素另需声明下标。 */}
      <SecurityFieldSelector
        fieldName="signingDestination"
        label="Signing Destination Field"
        locationName="signingDestinationLocation"
        locationLabel="Signing Destination Field Location"
        locations={destinationLocations}
        locationValue={signingDestinationLocation}
        fieldValue={signingDestinationPath}
        elementChoice={signingDestinationElement}
        elementIndex={signingDestinationElementIndex}
        options={destinationFieldOptions(signingDestinationLocation)}
        readOnly={readOnly}
        onChangeField={(path) => form.setFieldValue('signingDestination', path)}
        onChangeElement={(choice, index) => form.setFieldsValue({ signingDestinationElement: choice, signingDestinationElementIndex: index })}
      />
    </> : <Text type="secondary">Enable request signing.</Text> },
    { key: 'encryption', label: <Space><Form.Item name="encryptionEnabled" valuePropName="checked" noStyle><Switch size="small" /></Form.Item>Encryption</Space>, children: encryptionEnabled ? <>
      <Form.Item name="encryptionAlgorithm" label="Encryption Algorithm" rules={[{ required: true }]}><Select options={encryption} /></Form.Item>
      <Form.Item name="encryptionSecretKey" label="Secret Key"><Select allowClear placeholder="Please select" options={credentialOptions} /></Form.Item>
      <Form.Item name="encryptionBase64" valuePropName="checked"><Checkbox>Base64</Checkbox></Form.Item>
      <Form.Item name="encryptionSources" label="Encryption Source Fields"><Radio.Group options={['Path Variables', 'Query Params', 'Request Header', 'Request Body']} /></Form.Item>
      <SecurityFieldSelector
        fieldName="encryptionDestination"
        label="Encrypted Destination Field"
        locationName="encryptionDestinationLocation"
        locationLabel="Encrypted Destination Field Location"
        locations={destinationLocations}
        locationValue={encryptionDestinationLocation}
        fieldValue={encryptionDestinationPath}
        elementChoice={encryptionDestinationElement}
        elementIndex={encryptionDestinationElementIndex}
        options={destinationFieldOptions(encryptionDestinationLocation)}
        readOnly={readOnly}
        onChangeField={(path) => form.setFieldValue('encryptionDestination', path)}
        onChangeElement={(choice, index) => form.setFieldsValue({ encryptionDestinationElement: choice, encryptionDestinationElementIndex: index })}
      />
    </> : <Text type="secondary">Enable request encryption.</Text> },
  ] : [
    { key: 'verification', label: <Space><Form.Item name="verificationEnabled" valuePropName="checked" noStyle><Switch size="small" /></Form.Item>Signature Verification</Space>, children: verificationEnabled ? <>
      <Form.Item name="verificationAlgorithm" label="Algorithm" rules={[{ required: true }]}><Select options={signing} /></Form.Item>
      <SecurityFieldSelector
        fieldName="signatureField"
        label="Response Signature Field"
        locationName="signatureFieldLocation"
        locationLabel="Signature Field Location"
        locations={responseLocations}
        locationValue={signatureFieldLocation}
        fieldValue={signatureFieldPath}
        elementChoice={signatureFieldElement}
        elementIndex={signatureFieldElementIndex}
        options={destinationFieldOptions(signatureFieldLocation)}
        readOnly={readOnly}
        onChangeField={(path) => form.setFieldValue('signatureField', path)}
        onChangeElement={(choice, index) => form.setFieldsValue({ signatureFieldElement: choice, signatureFieldElementIndex: index })}
      />
      <Form.Item name="verificationSources" label="Verification Source Fields"><Radio.Group options={['Response Header', 'Response Body']} /></Form.Item>
    </> : <Text type="secondary">Enable response signature verification.</Text> },
    { key: 'decryption', label: <Space><Form.Item name="decryptionEnabled" valuePropName="checked" noStyle><Switch size="small" /></Form.Item>Decryption</Space>, children: decryptionEnabled ? <>
      <Form.Item name="decryptionAlgorithm" label="Algorithm" rules={[{ required: true }]}><Select options={encryption} /></Form.Item>
      <Form.Item name="decryptionSecretKey" label="Secret Key"><Select allowClear placeholder="Please select" options={credentialOptions} /></Form.Item>
      <Form.Item name="decryptionBase64" valuePropName="checked"><Checkbox>Base64</Checkbox></Form.Item>
      <Form.Item name="decryptionSources" label="Decryption Source Fields"><Radio.Group options={['Response Header', 'Response Body']} /></Form.Item>
      <SecurityFieldSelector
        fieldName="encryptedField"
        label="Response Encrypted Field"
        locationName="decryptionDestinationLocation"
        locationLabel="Decrypted Destination Field Location"
        locations={responseLocations}
        locationValue={decryptionDestinationLocation}
        fieldValue={encryptedFieldPath}
        elementChoice={encryptedFieldElement}
        elementIndex={encryptedFieldElementIndex}
        options={destinationFieldOptions(decryptionDestinationLocation)}
        readOnly={readOnly}
        onChangeField={(path) => form.setFieldValue('encryptedField', path)}
        onChangeElement={(choice, index) => form.setFieldsValue({ encryptedFieldElement: choice, encryptedFieldElementIndex: index })}
      />
    </> : <Text type="secondary">Enable response decryption.</Text> },
  ];

  const handleSave = async () => {
    const values = await form.validateFields();
    const mappingError = validateTargetMappings([
      ...collectFieldTargetMappings(values.responseHeaders),
      ...collectFieldTargetMappings(values.responseBody),
    ]);
    if (mappingError) return void message.error(mappingError);
    const operationError = validateOperationConfigs([
      values.pathMappings,
      values.queryParams,
      values.requestHeaders,
      values.requestBody,
      values.responseHeaders,
      values.responseBody,
      values.orderWrites,
      values.responseGlobalMappings,
      values.responseOrderMappings,
    ]);
    if (operationError) return void message.error(operationError);
    const endpoint = endpoints.find((item) => item.id === values.endpointId);
    onSave({ ...values, method: endpoint?.method, protocol: endpoint?.protocol, path: endpoint?.path, endpointVersion: endpoint?.version });
  };

  return <Drawer title={<Space><span>Config Http</span></Space>} width="min(1180px, 92vw)" open={open} onClose={onClose} destroyOnClose extra={!readOnly && <Space><Button onClick={onClose}>Cancel</Button><Button type="primary" onClick={() => void handleSave()}>Save</Button></Space>}>
    <ConfigProvider componentSize="middle" theme={{ token: { fontSize: 14, controlHeight: 32, borderRadius: 5, paddingSM: 10, marginSM: 10, marginXS: 6 }, components: { Form: { itemMarginBottom: 10 }, Card: { bodyPadding: 12, headerHeight: 36 }, Tabs: { horizontalMargin: '0 0 10px 0' } } }}>
    <div style={{ fontSize: 14 }}><Form form={form} disabled={readOnly} layout="vertical" initialValues={initialFormValues} onValuesChange={() => force(v => v + 1)}>
      <Card size="small" style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}><Space><Text strong>http</Text><Tag color="blue">HTTP Call</Tag></Space><Space><Text type="secondary" style={{ fontSize: 12 }}>Endpoint Version</Text><Tag>{selectedEndpoint?.version ?? (allValues.endpointId ? allValues.endpointVersion : undefined) ?? '—'}</Tag></Space></div>
        <div style={{ display: 'grid', gridTemplateColumns: '90px 90px minmax(420px, 1fr) auto', gap: 8, alignItems: 'start' }}>
          <Form.Item name="method"><Input disabled value={selectedEndpoint?.method ?? allValues.method ?? ''} /></Form.Item>
          <Form.Item name="protocol"><Input disabled value={selectedEndpoint?.protocol ?? allValues.protocol ?? ''} /></Form.Item>
          <Form.Item name="endpointId" rules={[{ required: true, message: 'Select an Endpoint' }]}><Select showSearch optionFilterProp="label" placeholder="Select Endpoint" options={endpoints.map((endpoint) => ({ value: endpoint.id, label: endpoint.path }))} onChange={(endpointId) => { const endpoint = endpoints.find((item) => item.id === endpointId); form.setFieldsValue({ method: endpoint?.method, protocol: endpoint?.protocol, path: endpoint?.path, endpointVersion: endpoint?.version }); force((value) => value + 1); }} /></Form.Item>
          <Button icon={<ReloadOutlined />} onClick={() => message.success('Endpoint list refreshed')}>Refresh</Button>
        </div>
        <Text type="secondary" style={{ fontSize: 11 }}>Fields &amp; Mapping uses the selected endpoint version.</Text>
      </Card>
      <Tabs activeKey={activeTab} onChange={setActiveTab} items={[
        { key: 'request', label: tabLabel('Request', state('request')), children: <Tabs size="small" tabBarGutter={16} items={[
          { key: 'request-fields', label: tabLabel('Fields & Mapping', state('requestFields')), children: <>
            <Form.Item name="requestMappingMode"><Radio.Group optionType="button" buttonStyle="solid" options={[{ label: 'Configuration Mode', value: 'configuration' }, { label: 'Script Mode', value: 'script' }]} /></Form.Item>
            <Tabs size="small" type="card" items={[
              { key: 'path', label: tabLabel('Path Vars', state('path')), children: requestMappingMode === 'configuration' ? <PathVariableMappingEditor variables={pathVariables} mappingName="pathMappings" sourceOptions={pathSourceOptions} operationOptions={mappingOperationOptions} readOnly={readOnly} emptyText="Path variables appear automatically when Path contains {field}." /> : <div style={emptyStyle}>{pathVariables.length ? `Defined Path Variables: ${pathVariables.map(v => `{${v}}`).join(', ')}` : 'Path variables appear automatically when Path contains {field}.'}</div> },
              { key: 'params', label: tabLabel('Params', state('params')), children: <Form.Item name="queryParams" initialValue={[]}><FlatFieldMappingEditor schemaOnly={requestMappingMode === 'script'} title="Query Parameter Fields" addLabel="Add Parameter" fieldPlaceholder="Query parameter name" sourcePlaceholder="Select source value" sourceCascader sourceOptions={requestValueOptions} dataTypeOptions={flatTypes} fixedFieldType="String" operationOptions={mappingOperationOptions} readOnly={readOnly} /></Form.Item> },
              { key: 'headers', label: tabLabel('Headers', state('requestHeaders')), children: <Form.Item name="requestHeaders" initialValue={[]}><FlatFieldMappingEditor schemaOnly={requestMappingMode === 'script'} title="Request Header Fields" addLabel="Add Header" fieldPlaceholder="Request header name" sourcePlaceholder="Select source value" sourceCascader sourceOptions={requestValueOptions} dataTypeOptions={flatTypes} fixedFieldType="String" operationOptions={mappingOperationOptions} readOnly={readOnly} /></Form.Item> },
              { key: 'body', label: tabLabel('Body', state('requestBody')), children: <Form.Item name="requestBody" initialValue={[]}><BodySchemaMappingEditor schemaOnly={requestMappingMode === 'script'} sourcePlaceholder="Select source value" sourceOptions={requestValueOptions} dataTypeOptions={types} operationOptions={mappingOperationOptions} readOnly={readOnly} /></Form.Item> },
              { key: 'order', label: tabLabel('Order Variable', state('orderWrites')), children: <OrderVariableMapping sourceCascader sourceOptions={requestOrderSourceOptions} targetOptions={orderOptions} /> },
            ]} />
            {requestMappingMode === 'script' && <Card size="small" title="Mapping Script" style={{ marginTop: 12 }}><GroovyScriptEditor name="requestMappingScript" helpText={requestScriptHelp} /></Card>}
          </> },
          { key: 'request-auth', label: tabLabel('Authentication', state('authorization')), children: <Card size="small" title={<Space><Form.Item name="authEnabled" valuePropName="checked" noStyle><Switch size="small" /></Form.Item>Authentication Scheme</Space>}>{authEnabled ? <><Form.Item name="authId" label="Authentication Scheme" rules={[{ required: true }]}><Select placeholder="Select scheme" options={auth.map(a => ({ label: `${a.name} · ${a.type}`, value: a.id }))} /></Form.Item><Form.Item name="authDestination" label="Auth Destination"><Radio.Group options={[{ label: 'Default', value: 'default' }, { label: 'Custom', value: 'custom' }]} /></Form.Item>{authDestination === 'custom' && <>
            {/* 与 Security 同口径：位置下拉 + 该位置下字段级联；数组下元素声明下标。 */}
            <SecurityFieldSelector
              fieldName="authDestinationField"
              label="Target Field"
              locationName="authDestinationLocation"
              locationLabel="Target Area"
              locations={[{ label: 'Path Variables', value: 'Path Variables' }, { label: 'Query Parameters', value: 'Query Parameters' }, { label: 'Request Headers', value: 'Request Headers' }, { label: 'Request Body', value: 'Request Body' }]}
              locationValue={authDestinationLocation}
              fieldValue={Array.isArray(authDestinationFieldValue) ? authDestinationFieldValue : undefined}
              elementChoice={authDestinationFieldElement}
              elementIndex={authDestinationFieldElementIndex}
              options={authFieldOptions(authDestinationLocation)}
              readOnly={readOnly}
              onChangeField={(path) => form.setFieldValue('authDestinationField', path)}
              onChangeElement={(choice, index) => form.setFieldsValue({ authDestinationFieldElement: choice, authDestinationFieldElementIndex: index })}
            />
            <Form.Item name="authDestinationFieldElement" hidden><Input /></Form.Item>
            <Form.Item name="authDestinationFieldElementIndex" hidden><Input /></Form.Item>
          </>}</> : <Text type="secondary">Enable to apply a Channel Authentication Scheme.</Text>}</Card> },
          { key: 'request-security', label: tabLabel('Security', state('requestSecurity')), children: <Card size="small"><div style={{ border: '1px solid #f0f0f0', borderRadius: 6, overflow: 'hidden' }}>{securityItems('request').map((item, index) => <div key={item.key} style={{ padding: '12px 14px', borderBottom: index === securityItems('request').length - 1 ? 0 : '1px solid #f0f0f0' }}><div style={{ marginBottom: 8 }}>{item.label}</div><div style={{ paddingLeft: 4 }}>{item.children}</div></div>)}</div></Card> },
          { key: 'request-format', label: tabLabel('Message Format', state('requestFormat')), children: <Card size="small"><Form.Item label="Request Message Format" name="requestFormat"><Radio.Group options={formats} /></Form.Item><Form.Item label="Request Body Fields Included" name="bodyFieldMode"><Radio.Group options={[{ label: 'All Fields', value: 'all' }, { label: 'Choose Fields', value: 'choose' }]} /></Form.Item>{allValues.bodyFieldMode === 'choose' && <Form.Item name="selectedRequestBodyFields" rules={[{ required: true }]}><Select mode="multiple" placeholder="Select Request Body fields" options={requestBodyOptions} /></Form.Item>}{requestFormat === 'Custom' && <><Form.Item label="Content Type" name="customRequestContentType" rules={[{ required: true }]}><Select placeholder="Select Content Type" options={['application/json', 'application/xml', 'text/plain', 'application/x-www-form-urlencoded'].map(value => ({ label: value, value }))} /></Form.Item><GroovyScriptEditor name="requestMessageScript" helpText={requestMessageScriptHelp} /></>}</Card> },
        ]} /> },
        { key: 'response', label: tabLabel('Response', state('response')), children: <Tabs size="small" tabBarGutter={16} items={[
          { key: 'response-format', label: tabLabel('Message Format', state('responseFormat')), children: <Card size="small"><Form.Item label="Response Message Format" name="responseFormat"><Radio.Group options={formats} /></Form.Item>{responseFormat === 'Custom' && <GroovyScriptEditor name="responseMessageScript" helpText={responseMessageScriptHelp} />}</Card> },
          { key: 'response-fields', label: tabLabel('Fields & Mapping', state('responseFields')), children: <><Form.Item name="responseMappingMode"><Radio.Group optionType="button" buttonStyle="solid" options={[{ label: 'Configuration Mode', value: 'configuration' }, { label: 'Script Mode', value: 'script' }]} /></Form.Item><Tabs type="card" size="small" items={[
            { key: 'headers', label: tabLabel('Headers', state('responseHeaders')), children: <Form.Item name="responseHeaders" initialValue={[]}><FlatFieldMappingEditor schemaOnly={responseMappingMode === 'script'} direction="response" title="Response Header Fields" addLabel="Add Header" fieldPlaceholder="Response header name" targetPlaceholder="Context field" sourceOptions={[]} targetOptions={responseContextOptions} dataTypeOptions={flatTypes} operationOptions={mappingOperationOptions} readOnly={readOnly} /></Form.Item> },
            { key: 'body', label: tabLabel('Body', state('responseBody')), children: <Form.Item name="responseBody" initialValue={[]}><BodySchemaMappingEditor schemaOnly={responseMappingMode === 'script'} direction="response" targetPlaceholder="Context field" sourceOptions={[]} targetOptions={responseContextOptions} dataTypeOptions={types} operationOptions={mappingOperationOptions} readOnly={readOnly} /></Form.Item> },
            { key: 'global-variable', label: tabLabel('Global Variable', state('responseGlobalMappings')), children: <OrderVariableMapping targetCascader responseConditional name="responseGlobalMappings" title="Global Variable to SPI Mapping" sourceLabel="GLOBAL VARIABLE" targetLabel="SPI VALUE" sourceOptions={globalOptions} targetOptions={spiResponseTargetOptions} /> },
            { key: 'order-variable', label: tabLabel('Order Variable', state('responseOrderMappings')), children: <OrderVariableMapping targetCascader responseConditional name="responseOrderMappings" title="Order Variable to SPI Mapping" sourceLabel="ORDER VARIABLE" targetLabel="SPI VALUE" sourceOptions={orderOptions} targetOptions={spiResponseTargetOptions} /> },
          ]} />{responseMappingMode === 'script' && <Card size="small" title="Mapping Script" style={{ marginTop: 12 }}><GroovyScriptEditor name="responseMappingScript" helpText={responseScriptHelp} /></Card>}</> },
          { key: 'response-security', label: tabLabel('Security', state('responseSecurity')), children: <Card size="small"><div style={{ border: '1px solid #f0f0f0', borderRadius: 6, overflow: 'hidden' }}>{securityItems('response').map((item, index) => <div key={item.key} style={{ padding: '12px 14px', borderBottom: index === securityItems('response').length - 1 ? 0 : '1px solid #f0f0f0' }}><div style={{ marginBottom: 8 }}>{item.label}</div><div style={{ paddingLeft: 4 }}>{item.children}</div></div>)}</div></Card> },
          { key: 'response-code', label: tabLabel('Response Code', state('responseCode')), children: <Card size="small">
            <Alert
              type={subOrderModeEnabled ? 'success' : 'info'}
              showIcon
              message={<Space size={8}><Text strong>SubOrderMode</Text><Tag color={subOrderModeEnabled ? 'green' : 'default'}>{subOrderModeEnabled ? 'Enabled' : 'Disabled'}</Tag></Space>}
              description={subOrderModeEnabled ? `${businessType} + ${ability} is configured for main and sub orders.` : 'This BT + Ability uses the standard single-order response mapping.'}
              style={{ marginBottom: 16 }}
            />
            <div className="http-response-code-order-group">
              <Title level={5}>{subOrderModeEnabled ? 'Main Order' : 'Order'}</Title>
              <div className="http-response-code-subsection">
                <Text strong>Response Code Assembly</Text>
                <Form.Item name="responseCodeMode" label="Assembly Mode"><Radio.Group optionType="button" options={[{ label: 'Default', value: 'default' }, { label: 'Custom', value: 'custom' }]} /></Form.Item>
                {responseCodeMode === 'custom'
                  ? <GroovyScriptEditor name="responseCodeScript" helpText="Return the assembled response code from the available HTTP response data." />
                  : <Form.Item name="responseCodeAssembly" label="Response Code Assembly" rules={[{ required: true }]}>
                    <ResponseCodeAssemblyEditor
                      prefix={subOrderModeEnabled ? 'MAIN_ORDER' : undefined}
                      options={[{ label: 'HTTP Status Code', value: 'httpStatus' }, { label: 'Response Header Field', value: 'responseHeader' }, ...responseBodyOptions.map((option) => ({ label: `Response Body / ${option.label}`, value: `responseBody.${option.value}` }))]}
                      placeholder="Select response field"
                      elements={responseCodeAssemblyElements}
                      onElementsChange={(elements) => form.setFieldValue('responseCodeAssemblyElements', elements)}
                    />
                  </Form.Item>}
                <Form.Item name="responseMessageField" label="Response Message Field">
                  {/* 由自由文本升级为字段下拉（含 Array 下元素子节点），选到数组下元素时弹窗声明下标。 */}
                  <ElementAwareSelect
                    options={responseBodyOptions}
                    placeholder="Optional response field"
                    elementChoice={responseMessageFieldElement}
                    elementIndex={responseMessageFieldIndex}
                    onElementChange={(choice, index) => form.setFieldsValue({ responseMessageFieldElement: choice, responseMessageFieldIndex: index })}
                  />
                </Form.Item>
              </div>
              <div className="http-response-code-subsection">
                <div className="http-response-code-subsection-title">
                  <Text strong>Unknown Response Code Handling</Text>
                  <Tooltip title="Used only when the assembled Channel Response Code does not match any configured mapping. Matched response codes continue to follow their normal Channel Info mappings."><QuestionCircleOutlined style={{ color: '#8c8c8c', cursor: 'help' }} /></Tooltip>
                </div>
                <Form.Item name="responseFallback" label="Main State" rules={[{ required: true }]}>
                  <Select placeholder="Select Main State" options={unknownResponseHandlingOptions} onChange={() => form.setFieldValue('responseFallbackSubState', undefined)} />
                </Form.Item>
                {!subOrderModeEnabled && <Form.Item name="responseFallbackSubState" label="Gateway Sub State" rules={[{ required: true }]}><Select disabled={!responseFallback} placeholder={responseFallback ? `Select a ${responseFallback} sub-state` : 'Select Main State first'} options={matchingFallbackSubStates.map((item) => ({ label: item.value, value: item.value }))} /></Form.Item>}
              </div>
            </div>
            {subOrderModeEnabled && <div className="http-response-code-order-group">
              <div className="http-response-code-order-header">
                <Title level={5}>Sub Order</Title>
                <Space size={6}><Text type="secondary">Enable Response Mapping</Text><Form.Item name="subOrderMappingEnabled" valuePropName="checked" noStyle><Switch size="small" /></Form.Item></Space>
              </div>
              {subOrderMappingEnabled && <>
                <div className="http-response-code-subsection">
                  <Text strong>Sub Order Matching &amp; Code Assembly</Text>
                  <Form.Item name="subOrderFeatureValueField" label="Feature Value Field" rules={[{ required: true }]}>
                    <ElementAwareSelect
                      options={featureValueOptions}
                      placeholder="Select Feature Value Field"
                      disabled={false}
                      elementChoice={subOrderFeatureValueElement}
                      elementIndex={subOrderFeatureValueIndex}
                      onElementChange={(choice, index) => form.setFieldsValue({ subOrderFeatureValueElement: choice, subOrderFeatureValueIndex: index })}
                      onChange={(next) => form.setFieldsValue({ subOrderFeatureValueField: next, subOrderResponseCodeAssembly: undefined, subOrderResponseCodeAssemblyElements: undefined, subOrderResponseMessageField: undefined, subOrderFeatureValueElement: undefined, subOrderFeatureValueIndex: undefined, subOrderResponseMessageElement: undefined, subOrderResponseMessageIndex: undefined })}
                    />
                  </Form.Item>
                  <Form.Item name="subOrderResponseCodeAssembly" label="Response Code Assembly" rules={[{ required: true }]}>
                    <ResponseCodeAssemblyEditor prefix="SUB_ORDER" options={subOrderFeatureValueField ? subOrderAssemblyOptions : []} placeholder={subOrderFeatureValueField ? 'Select same-level field' : 'Select Feature Value Field first'} elements={subOrderAssemblyElements} onElementsChange={(elements) => form.setFieldValue('subOrderResponseCodeAssemblyElements', elements)} />
                  </Form.Item>
                  <Form.Item name="subOrderResponseMessageField" label="Response Message Field">
                    <ElementAwareSelect
                      options={sameLevelResponseFields}
                      disabled={!subOrderFeatureValueField}
                      placeholder={subOrderFeatureValueField ? 'Select a same-level response message field' : 'Select Feature Value Field first'}
                      elementChoice={subOrderMessageElement}
                      elementIndex={subOrderMessageIndex}
                      onElementChange={(choice, index) => form.setFieldsValue({ subOrderResponseMessageElement: choice, subOrderResponseMessageIndex: index })}
                    />
                  </Form.Item>
                </div>
                <div className="http-response-code-subsection">
                  <div className="http-response-code-subsection-title">
                    <Text strong>Unknown Response Code Handling</Text>
                    <Tooltip title="Used after Feature Value Field has located a sub-order, when its assembled SUB_ORDER Channel Response Code does not match any configured mapping."><QuestionCircleOutlined style={{ color: '#8c8c8c', cursor: 'help' }} /></Tooltip>
                  </div>
                  <Form.Item name="subOrderComponentInstance" label="Main State" rules={[{ required: true }]}>
                    <Select placeholder="Select Main State" options={unknownResponseHandlingOptions} onChange={() => form.setFieldValue('subOrderComponentSubState', undefined)} />
                  </Form.Item>
                  <Form.Item
                    name="subOrderComponentSubState"
                    label="Gateway Sub State"
                    rules={[
                      { required: true, message: 'Select a Gateway Sub State' },
                      {
                        validator: (_, value) => !value || matchingSubOrderSubStates.some((item) => item.value === value)
                          ? Promise.resolve()
                          : Promise.reject(new Error('Select a Gateway Sub State mapped to the current Main State')),
                      },
                    ]}
                  >
                    <Select
                      disabled={!subOrderComponentInstance || matchingSubOrderSubStates.length === 0}
                      placeholder={subOrderComponentInstance ? `Select a ${subOrderComponentInstance} sub-state` : 'Select Main State first'}
                      options={matchingSubOrderSubStates.map((item) => ({ label: item.value, value: item.value }))}
                    />
                  </Form.Item>
                </div>
              </>}
              <div className="http-response-code-subsection http-default-sub-order-state">
                <div className="http-response-code-subsection-title">
                  <Text strong>Default State for Unmatched Sub Orders</Text>
                  <Tooltip title="Used when no response item can be matched to a sub-order. After response processing, every remaining sub-order is moved to this state."><QuestionCircleOutlined aria-label="Default state for unmatched sub-orders help" style={{ color: '#8c8c8c', cursor: 'help' }} /></Tooltip>
                </div>
                <div className="http-default-sub-order-state-fields">
                  <Form.Item label="Main State" required>
                    <Input disabled value="PENDING" />
                  </Form.Item>
                  <Form.Item
                    name="defaultSubOrderSubState"
                    label="Gateway Sub State"
                    rules={[
                      { required: true, message: 'Select a default Gateway Sub State' },
                      {
                        validator: (_, value) => !value || defaultSubOrderStateOptions.some((item) => item.value === value)
                          ? Promise.resolve()
                          : Promise.reject(new Error('Select a PENDING Gateway Sub State from the current State Machine')),
                      },
                    ]}
                  >
                    <Select
                      disabled={!stateMachine || defaultSubOrderStateOptions.length === 0}
                      placeholder={defaultSubOrderStateOptions.length > 0 ? 'Select default Gateway Sub State' : 'No PENDING Gateway Sub State available'}
                      options={defaultSubOrderStateOptions.map((item) => ({ label: item.value, value: item.value }))}
                    />
                  </Form.Item>
                </div>
                {stateMachine && defaultSubOrderStateOptions.length === 0 && <Alert type="error" showIcon message="The current State Machine has no eligible PENDING Gateway Sub State." description="Update or replace the linked State Machine before saving this component." />}
              </div>
            </div>}
          </Card> },
        ]} /> },
      ]} />
    </Form></div>
    </ConfigProvider>
  </Drawer>;
}
