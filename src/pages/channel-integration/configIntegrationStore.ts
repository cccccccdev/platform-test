import { CLOUD_DEPLOY_SEQUENCES } from './cloudDeployment';
import { create } from 'zustand';
import type { CloudType, ConfigAbility, EnvType, FlowConfig, FlowGroupVersion, GroupStatus, DeployRecord, SubmittedFlowContent } from './types';
import { capabilityActionOptions } from '../../mock/data';
import { buildTemplateCanvas } from './flowTemplates';

const now = () => {
  const date = new Date();
  const parts = [
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
  ].map((part, index) => index === 0 ? String(part) : String(part).padStart(2, '0'));
  return `${parts[0]}-${parts[1]}-${parts[2]} ${parts[3]}:${parts[4]}:${parts[5]}`;
};
const timestampVersion = () => {
  const date = new Date();
  return [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((part, index) => index === 0 ? String(part) : String(part).padStart(2, '0')).join('');
};

const npsb0100Mandatory = new Set([2, 3, 4, 5, 7, 11, 12, 13, 18, 22, 32, 37, 47, 49, 50, 103, 112, 128]);
const npsb0110Mandatory = new Set([2, 3, 4, 5, 7, 11, 32, 37, 39, 49, 50, 103, 112, 128]);
const npsb0100Fields = [2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 18, 19, 22, 25, 32, 37, 41, 42, 43, 47, 48, 49, 50, 51, 103, 112, 128].map((de) => ({
  de,
  source: de === 2 ? ['SPI Request', 'spi.request.accountNumber']
    : de === 4 ? ['SPI Request', 'spi.request.amount']
      : de === 3 ? ['Fixed Values', 'fixed.280000']
        : [7, 12, 13].includes(de) ? ['Generated Data', 'generated.current-timestamp']
          : [11, 37].includes(de) ? ['Generated Data', 'generated.uuid']
            : ['Generated Data', 'generated.script'],
  operation: undefined,
  mandatory: npsb0100Mandatory.has(de),
}));
const npsb0110Fields = [2, 3, 4, 5, 6, 7, 10, 11, 19, 25, 32, 37, 38, 39, 41, 42, 48, 49, 50, 51, 103, 112, 128].map((de) => ({
  de,
  operation: undefined,
  target: de === 39 ? 'SPI · response.channelResponseCode'
    : de === 37 ? 'SPI · response.responseReference'
      : de === 2 ? 'SPI · response.accountNumber'
        : de === 11 ? 'Order Variable · trace'
          : 'SPI · response.counterpartAccount',
  mandatory: npsb0110Mandatory.has(de),
}));

const nextGroupId = (abilitiesByChannel: Record<string, ConfigAbility[]>) =>
  Object.values(abilitiesByChannel).reduce(
    (maxGroupId, abilities) => abilities.reduce(
      (channelMax, ability) => ability.versions.reduce(
        (abilityMax, version) => Math.max(abilityMax, version.groupId),
        channelMax
      ),
      maxGroupId
    ),
    122
  ) + 1;

const commonCanvasNodes = [
  { id: 'out_1', componentCode: 'initOutboundFirstOrder', x: 320, y: 40, status: 'complete' as const },
  { id: 'out_2', componentCode: 'http', x: 320, y: 160, status: 'complete' as const },
  { id: 'out_3', componentCode: 'updateOutboundOrder', x: 320, y: 280, status: 'complete' as const },
];

const commonCanvasEdges = [
  { id: 'out_e1', source: 'out_1', target: 'out_2' },
  { id: 'out_e2', source: 'out_2', target: 'out_3' },
];

const callbackCanvasNodes = [
  { id: 'in_1', componentCode: 'inboundRequest', x: 320, y: 80, status: 'complete' as const },
  { id: 'in_2', componentCode: 'updateOutboundOrderCallback', x: 320, y: 200, status: 'complete' as const },
  { id: 'in_3', componentCode: 'inboundResponse', x: 320, y: 320, status: 'complete' as const },
];

const callbackCanvasEdges = [
  { id: 'in_e1', source: 'in_1', target: 'in_2' },
  { id: 'in_e2', source: 'in_2', target: 'in_3' },
];

const evexinSendHttpCallConfig = {
  method: 'POST',
  protocol: 'HTTP',
  path: '/api/msg/v2/sendMsg',
  endpointId: 'endpoint_evexin_send_sms',
  endpointVersion: '20260820122454',
  requestMappingMode: 'configuration',
  responseMappingMode: 'configuration',
  requestFormat: 'JSON',
  responseFormat: 'JSON',
  bodyFieldMode: 'all',
  responseFallback: 'PENDING',
  responseCodeMode: 'default',
  responseCodeAssembly: ['httpStatus', 'responseBody.code', 'responseBody.data.status'],
  responseMessageField: 'msg',
  timeout: 5000,
  requestHeaders: [
    { id: 'evexin_header_app_key', sourceValue: ['Credentials', 'credential.appKey'], name: 'appKey', type: 'String', required: true, description: '' },
    { id: 'evexin_header_app_secret', sourceValue: ['Credentials', 'credential.appSecret'], name: 'appSecret', type: 'String', required: true, description: '' },
  ],
  requestBody: [
    { id: 'evexin_body_content', name: 'content', type: 'String', required: true, sourceId: ['SPI Request', 'spi.request.content'], description: 'SMS content' },
    { id: 'evexin_body_to', name: 'to', type: 'String', required: true, sourceId: ['SPI Request', 'spi.request.mobileNumber'], operation: ['phone-number', 'remove-front-zero'], description: 'Recipient mobile number' },
    {
      id: 'evexin_body_recipients',
      name: 'recipients',
      type: 'Array',
      required: true,
      description: 'Recipient list from the SPI array field',
      children: [{
        id: 'evexin_body_recipients_item',
        name: '_items',
        type: 'Object',
        required: true,
        children: [
          // 目标在数组下：source 也是数组元素 → 逐元素平移（默认 [*]）。
          { id: 'evexin_body_recipients_number', name: 'number', type: 'String', required: true, sourceId: ['Context Fields', '_order', '_order.extraRequest', '_order.extraRequest.mobileNumberList', '_order.extraRequest.mobileNumberList._items'], sourceArrayElement: 'all', description: 'Recipient mobile number (element shift)' },
          { id: 'evexin_body_recipients_tag', name: 'tag', type: 'String', required: false, sourceId: ['Generated Data', 'generated.uuid'], description: 'Per-recipient tag' },
        ],
      }],
    },
    // 目标是单值：source 取数组元素 → 弹窗选 First/Last/Custom，这里显式选了第一个元素。
    { id: 'evexin_body_primary_recipient', name: 'primaryRecipient', type: 'String', required: false, sourceId: ['Context Fields', '_order', '_order.extraRequest', '_order.extraRequest.mobileNumberList', '_order.extraRequest.mobileNumberList._items'], sourceArrayElement: 'first', description: 'First recipient of the list' },
    { id: 'evexin_body_sender_code', name: 'senderCode', type: 'String', required: true, sourceId: ['Credentials', 'credential.senderCode'], description: 'Sender code' },
    { id: 'evexin_body_short_link', name: 'shortLinkReplaceFlag', type: 'String', required: true, sourceId: ['Credentials', 'credential.shortLinkReplaceFlag'], description: 'Short-link replacement flag' },
  ],
  responseBody: [
    { id: 'evexin_res_code', name: 'code', type: 'String', required: true, targetValue: 'spi.response.channelResponseCode', description: 'Channel response code' },
    { id: 'evexin_res_msg', name: 'msg', type: 'String', required: true, targetValue: 'spi.response.responseMessage', description: 'Channel response message' },
    {
      id: 'evexin_res_data',
      name: 'data',
      type: 'Object',
      required: true,
      children: [
        { id: 'evexin_res_data_msg_id', name: 'msgId', type: 'String', required: true, targetValue: 'spi.response.responseReference', description: 'Message id for callback matching' },
        { id: 'evexin_res_data_to', name: 'to', type: 'String', required: true, description: 'Recipient mobile number' },
        { id: 'evexin_res_data_status', name: 'status', type: 'String', required: true, description: 'PENDING or FAILED' },
        {
          id: 'evexin_res_data_results',
          name: 'results',
          type: 'Array',
          required: false,
          description: 'Per-recipient delivery result list',
          children: [{
            id: 'evexin_res_data_results_item',
            name: '_items',
            type: 'Object',
            required: true,
            children: [
              // 左侧字段在数组下，右侧 TARGET FIELD 选到 SPI 数组元素（_items）→ 弹窗追加 `*`。
              { id: 'evexin_res_data_results_ref', name: 'responseReference', type: 'String', required: false, targetValue: 'spi.response.subOrderList._items.identity.responseReference', targetArrayElement: 'all' as const, description: 'Element response reference (index shift to SPI subOrderList)' },
              // 左侧字段在数组下，右侧选到普通单值字段 → 弹窗只有 first/last/custom。
              { id: 'evexin_res_data_results_status', name: 'channelResponseCode', type: 'String', required: false, targetValue: 'spi.response.channelResponseCode', targetArrayElement: 'first' as const, description: 'First element response code becomes the order response code' },
              { id: 'evexin_res_data_results_raw', name: 'rawStatus', type: 'String', required: false, description: 'Channel raw status per element' },
            ],
          }],
        },
      ],
    },
  ],
};

const evexinQueryHttpCallConfig = {
  method: 'POST',
  protocol: 'HTTP',
  path: '/api/msg/v2/queryStatus',
  endpointId: 'endpoint_evexin_query_status',
  endpointVersion: '20260820115713',
  requestMappingMode: 'configuration',
  responseMappingMode: 'configuration',
  requestFormat: 'JSON',
  responseFormat: 'JSON',
  bodyFieldMode: 'all',
  responseFallback: 'FAIL',
  responseCodeMode: 'default',
  responseCodeAssembly: ['httpStatus', 'responseBody.code'],
  responseMessageField: 'msg',
  timeout: 5000,
  requestHeaders: [
    { id: 'evexin_query_header_app_key', sourceValue: ['Credentials', 'credential.appKey'], name: 'appKey', type: 'String', required: true, description: '' },
    { id: 'evexin_query_header_app_secret', sourceValue: ['Credentials', 'credential.appSecret'], name: 'appSecret', type: 'String', required: true, description: '' },
  ],
  requestBody: [
    { id: 'evexin_query_msg_id', name: 'msgId', type: 'String', required: true, sourceId: ['SPI Request', 'spi.request.responseReference'], description: 'Message id returned by Send SMS' },
  ],
  responseBody: [
    { id: 'evexin_query_res_code', name: 'code', type: 'String', required: true, targetValue: 'spi.response.channelResponseCode', description: 'Channel response code' },
    { id: 'evexin_query_res_msg', name: 'msg', type: 'String', required: true, targetValue: 'spi.response.responseMessage', description: 'Channel response message' },
    { id: 'evexin_query_res_status', name: 'status', type: 'String', required: true, description: 'Current message delivery status' },
  ],
};

const evexinQueryCanvasNodes = [
  { id: 'evexin_query_1', componentCode: 'initOutboundRequeryOrder', x: 320, y: 40, status: 'complete' as const },
  { id: 'evexin_query_2', componentCode: 'http', x: 320, y: 160, status: 'complete' as const, config: evexinQueryHttpCallConfig },
  { id: 'evexin_query_3', componentCode: 'updateOutboundOrder', x: 320, y: 280, status: 'complete' as const, config: { targetSubState: 'DELIVERED', failureSubState: 'FAILED' } },
];

const evexinQueryCanvasEdges = [
  { id: 'evexin_query_e1', source: 'evexin_query_1', target: 'evexin_query_2' },
  { id: 'evexin_query_e2', source: 'evexin_query_2', target: 'evexin_query_3' },
];

const evexinSendCanvasNodes = [
  { id: 'evexin_out_1', componentCode: 'initOutboundFirstOrder', x: 320, y: 40, status: 'complete' as const },
  // condition 节点：演示分支条件配置（点击 condition 出边打开 Configure Branch Conditions）。
  { id: 'evexin_out_2', componentCode: 'condition', x: 320, y: 150, status: 'complete' as const },
  { id: 'evexin_out_3', componentCode: 'http', x: 320, y: 270, status: 'complete' as const, config: evexinSendHttpCallConfig },
  { id: 'evexin_out_4', componentCode: 'updateOutboundOrder', x: 320, y: 390, status: 'complete' as const, config: { targetSubState: 'SUBMITTED', failureSubState: 'FAILED' } },
];

const evexinSendCanvasEdges = [
  { id: 'evexin_out_e1', source: 'evexin_out_1', target: 'evexin_out_2' },
  {
    id: 'evexin_out_e2',
    source: 'evexin_out_2',
    target: 'evexin_out_3',
    data: {
      condition: {
        branchName: 'Currency matched',
        scriptMode: false,
        groups: [{
          id: 'evexin_cond_group_1',
          relation: 'AND',
          conditions: [{
            id: 'evexin_cond_row_1',
            relation: 'AND',
            leftSource: 'spi',
            leftValue: 'spi.request.currency',
            leftType: 'String',
            operator: '=',
            rightSource: 'spi',
            rightValue: 'spi.request.currency',
          }],
        }],
      },
    },
  },
  { id: 'evexin_out_e3', source: 'evexin_out_3', target: 'evexin_out_4' },
];

const evexinCallbackCanvasNodes = [
  {
    id: 'evexin_in_1',
    componentCode: 'inboundRequest',
    x: 320,
    y: 80,
    status: 'complete' as const,
    config: {
      requestMappingMode: 'configuration',
      codeMappingEnabled: true,
      componentInstance: 'PENDING',
      codeMappingMode: 'default',
      responseCodeAssembly: ['Request Body'],
      responseMessageField: '',
      requestBody: [
        { id: 'evexin_cb_msg_id', name: 'msgId', type: 'String', required: true, targetValue: 'spi.request.responseReference', description: 'Callback message id' },
        { id: 'evexin_cb_status', name: 'status', type: 'String', required: true, description: 'Callback delivery status' },
        { id: 'evexin_cb_to', name: 'to', type: 'String', required: true, description: 'Recipient mobile number' },
      ],
    },
  },
  { id: 'evexin_in_2', componentCode: 'updateOutboundOrderCallback', x: 320, y: 200, status: 'complete' as const, config: { targetSubStates: ['SUBMITTED', 'DELIVERED', 'FAILED'] } },
  { id: 'evexin_in_3', componentCode: 'inboundResponse', x: 320, y: 320, status: 'complete' as const, config: { responseMappingMode: 'configuration', responseFormat: 'JSON', responseHeaders: [], responseBody: [] } },
];

const evexinCallbackCanvasEdges = [
  { id: 'evexin_in_e1', source: 'evexin_in_1', target: 'evexin_in_2' },
  { id: 'evexin_in_e2', source: 'evexin_in_2', target: 'evexin_in_3' },
];

const evexinBulkSendHttpConfig = {
  method: 'POST',
  protocol: 'HTTP',
  path: '/api/msg/v2/sendMsg',
  endpointId: 'endpoint_evexin_send_sms',
  endpointVersion: '20260820122454',
  requestMappingMode: 'configuration',
  responseMappingMode: 'configuration',
  requestFormat: 'JSON',
  responseFormat: 'JSON',
  bodyFieldMode: 'all',
  responseFallback: 'PENDING',
  responseFallbackSubState: 'SUBMITTED',
  responseCodeMode: 'default',
  responseCodeAssembly: ['httpStatus', 'responseBody.code', 'responseBody.status'],
  responseMessageField: 'msg',
  subOrderMappingEnabled: false,
  defaultSubOrderSubState: 'SUBMITTED',
  timeout: 5000,
  requestHeaders: [
    { id: 'evexin_bulk_header_app_key', sourceValue: ['Credentials', 'credential.appKey'], name: 'appKey', type: 'String', required: true, description: '' },
    { id: 'evexin_bulk_header_app_secret', sourceValue: ['Credentials', 'credential.appSecret'], name: 'appSecret', type: 'String', required: true, description: '' },
  ],
  requestBody: [
    {
      id: 'evexin_bulk_messages',
      name: 'messages',
      type: 'Array',
      required: true,
      sourceId: ['Context Fields', '_order', '_order.subOrderList'],
      description: 'One item per SMS sub-order',
      children: [{
        id: 'evexin_bulk_messages_item',
        name: '_items',
        type: 'Object',
        required: true,
        children: [
          { id: 'evexin_bulk_to', name: 'to', type: 'String', required: true, sourceId: ['Context Fields', '_order', '_order.subOrderList', '_order.subOrderList._items', '_order.subOrderList._items.feature', '_order.subOrderList._items.feature.featureValue'], operation: ['phone-number', 'remove-front-zero'], description: 'Sub-order feature value: recipient mobile number' },
          { id: 'evexin_bulk_content', name: 'content', type: 'String', required: true, sourceId: ['Context Fields', '_order', '_order.subOrderList', '_order.subOrderList._items', '_order.subOrderList._items.extraRequest', '_order.subOrderList._items.extraRequest.content'], description: 'SMS content for this sub-order' },
        ],
      }],
    },
    { id: 'evexin_bulk_sender_code', name: 'senderCode', type: 'String', required: true, sourceId: ['Credentials', 'credential.senderCode'], description: 'Sender code' },
    { id: 'evexin_bulk_short_link', name: 'shortLinkReplaceFlag', type: 'String', required: true, sourceId: ['Credentials', 'credential.shortLinkReplaceFlag'], description: 'Short-link replacement flag' },
  ],
  responseBody: [
    { id: 'evexin_bulk_res_code', name: 'code', type: 'String', required: true, targetValue: 'spi.response.channelResponseCode', description: 'Batch request response code' },
    { id: 'evexin_bulk_res_msg', name: 'msg', type: 'String', required: true, targetValue: 'spi.response.responseMessage', description: 'Batch request response message' },
    { id: 'evexin_bulk_res_batch_id', name: 'batchId', type: 'String', required: true, targetValue: 'spi.response.responseReference', description: 'Batch request reference' },
    { id: 'evexin_bulk_res_status', name: 'status', type: 'String', required: true, description: 'Overall batch acceptance status' },
  ],
};

const evexinBulkSendCanvasNodes = [
  { id: 'evexin_bulk_out_1', componentCode: 'initOutboundFirstOrder', x: 320, y: 40, status: 'complete' as const },
  { id: 'evexin_bulk_out_2', componentCode: 'http', x: 320, y: 160, status: 'complete' as const, config: evexinBulkSendHttpConfig },
  { id: 'evexin_bulk_out_3', componentCode: 'updateOutboundOrder', x: 320, y: 280, status: 'complete' as const, config: { targetSubState: 'SUBMITTED', failureSubState: 'FAILED' } },
];

const evexinBulkSendCanvasEdges = [
  { id: 'evexin_bulk_out_e1', source: 'evexin_bulk_out_1', target: 'evexin_bulk_out_2' },
  { id: 'evexin_bulk_out_e2', source: 'evexin_bulk_out_2', target: 'evexin_bulk_out_3' },
];

const evexinBulkCallbackCanvasNodes = [
  {
    id: 'evexin_bulk_in_1',
    componentCode: 'inboundRequest',
    x: 320,
    y: 80,
    status: 'complete' as const,
    config: {
      requestMappingMode: 'configuration',
      codeMappingEnabled: false,
      codeMappingMode: 'default',
      subOrderComponentInstance: 'PENDING',
      subOrderComponentSubState: 'SUBMITTED',
      subOrderFeatureValueField: 'body.to',
      subOrderResponseCodeAssembly: ['body.status'],
      subOrderResponseMessageField: 'body.message',
      requestBody: [
        { id: 'evexin_bulk_cb_msg_id', name: 'msgId', type: 'String', required: true, targetValue: 'spi.request.subOrderList._items.identity.responseReference', description: 'Single SMS message id' },
        { id: 'evexin_bulk_cb_to', name: 'to', type: 'String', required: true, targetValue: 'spi.request.subOrderList._items.feature.featureValue', description: 'Sub-order feature value: recipient mobile number' },
        { id: 'evexin_bulk_cb_status', name: 'status', type: 'String', required: true, description: 'Single SMS delivery status' },
        {
          id: 'evexin_bulk_cb_reports',
          name: 'reports',
          type: 'Array',
          required: false,
          description: 'Per-message delivery report list',
          children: [{
            id: 'evexin_bulk_cb_reports_item',
            name: '_items',
            type: 'Object',
            required: true,
            children: [
              { id: 'evexin_bulk_cb_reports_url', name: 'reportUrl', type: 'String', required: false, description: 'Delivery report url' },
              { id: 'evexin_bulk_cb_reports_time', name: 'reportTime', type: 'String', required: false, description: 'Delivery report time' },
            ],
          }],
        },
        { id: 'evexin_bulk_cb_message', name: 'message', type: 'String', required: false, description: 'Single SMS delivery result message' },
      ],
    },
  },
  { id: 'evexin_bulk_in_2', componentCode: 'updateOutboundOrderCallback', x: 320, y: 200, status: 'complete' as const, config: { targetSubStates: ['SUBMITTED', 'DELIVERED', 'FAILED'] } },
  {
    id: 'evexin_bulk_in_3',
    componentCode: 'inboundResponse',
    x: 320,
    y: 320,
    status: 'complete' as const,
    config: {
      responseMappingMode: 'configuration',
      responseFormat: 'JSON',
      responseHeaders: [],
      responseBody: [
        { id: 'evexin_bulk_cb_ack_code', name: 'code', type: 'String', required: true, sourceId: ['SPI Response', 'spi.response.responseCode'], description: 'Callback acknowledgement code' },
        { id: 'evexin_bulk_cb_ack_message', name: 'message', type: 'String', required: false, sourceId: ['SPI Response', 'spi.response.responseMessage'], description: 'Callback acknowledgement message' },
      ],
    },
  },
];

const evexinBulkCallbackCanvasEdges = [
  { id: 'evexin_bulk_in_e1', source: 'evexin_bulk_in_1', target: 'evexin_bulk_in_2' },
  { id: 'evexin_bulk_in_e2', source: 'evexin_bulk_in_2', target: 'evexin_bulk_in_3' },
];

const seedDeployRecords: DeployRecord[] = [
  { cloud: 'BD', app: 'omnicore', env: 'DAILY', version: '20260601103000', operator: 'Amina Yusuf', operationTime: '2026-06-01 11:00:00' },
  { cloud: 'BD', app: 'omnicore', env: 'PRE', version: '20260601103000', operator: 'Daniel Chen', operationTime: '2026-06-02 09:00:00' },
  { cloud: 'BD', app: 'omnicore', env: 'PROD', version: '20260601103000', operator: 'admin', operationTime: '2026-06-03 14:00:00' },
  { cloud: 'ALIYUN', app: 'omnicore', env: 'DAILY', version: '20260601103000', operator: 'Amina Yusuf', operationTime: '2026-06-01 11:30:00' },
  { cloud: 'ALIYUN', app: 'omnicore', env: 'PRE', version: '20260601103000', operator: 'Daniel Chen', operationTime: '2026-06-02 10:00:00' },
  { cloud: 'ALIYUN', app: 'omnicore', env: 'PROD', version: '20260601103000', operator: 'admin', operationTime: '2026-06-03 15:00:00' },
];

const coboDeploymentBadges = [
  { cloud: 'ALIYUN' as const, env: 'DAILY' as const },
  { cloud: 'ALIYUN' as const, env: 'PRE' as const },
];

const createCoboStablecoinGroup = (ability: 'ON_RAMP' | 'OFF_RAMP' | 'PAY_OUT', groupId: number): FlowGroupVersion => {
  const version = '20260904100000';
  const flowName = `STABLECOIN_${ability}_TRANSACTION`;
  const deploymentBadges = ability === 'PAY_OUT' ? [...coboDeploymentBadges, { cloud: 'ONELOOP_INFRA' as const, env: 'DAILY' as const }] : coboDeploymentBadges;
  return {
    id: `cobo_stablecoin_${ability.toLowerCase()}`,
    groupId,
    version,
    status: 'PRE',
    badges: deploymentBadges,
    remark: `COBO stablecoin ${ability.toLowerCase().replace('_', '-')} transaction flow`,
    operator: 'Abe',
    operationTime: '2026-09-04 10:00:00',
    deployRecords: deploymentBadges.map(({ cloud, env }) => ({
      cloud,
      app: 'omnicore',
      env,
      version,
      operator: 'Abe',
      operationTime: env === 'DAILY' ? '2026-09-04 10:10:00' : '2026-09-04 10:20:00',
    })),
    flows: [{
      id: `cobo_${ability.toLowerCase()}_transaction`,
      name: flowName,
      executionType: 'single',
      flowType: 'outbound',
      endType: 'wait_external',
      triggerType: 'UPSTREAM_TRIGGERED',
      template: 'UPSTREAM_TRIGGERED_TRANSACTION',
      triggerEvents: ['TRANSACTION'],
      contextActions: [],
      isConfigured: true,
      status: 'SUBMITTED',
      ...buildTemplateCanvas('UPSTREAM_TRIGGERED_TRANSACTION'),
    }],
  };
};

function routingDemoAbility(bt: string, ability: string, groupId:number, cloud: CloudType, envs: EnvType[], action: 'TRANSACTION' | 'QUERY' = 'TRANSACTION'): ConfigAbility {
  const base = createCoboStablecoinGroup('PAY_OUT', groupId);
  const badges = envs.map(env=>({cloud,env}));
  const template = action === 'QUERY' ? 'UPSTREAM_TRIGGERED_QUERY' : 'UPSTREAM_TRIGGERED_TRANSACTION';
  return { bt, ability, integrationRecordId:'IR-000906',actions:[action],stateMachine:'NO_STATE_MACHINE', versions:[{
    ...base, id:`routing_demo_${groupId}`, remark:'Routing demo published capability',status:envs.includes('PROD')?'PROD':'DAILY',badges,
    deployRecords: badges.map(badge=>({...badge,app:'omnicore',version:base.version,operator:'Demo',operationTime:'2026-12-23 10:00:00'})),
    flows:[{...base.flows[0],id:`routing_demo_flow_${groupId}`,name:`${bt}_${ability}_${action}`,template,triggerEvents:[action],...buildTemplateCanvas(template)}],
  }] };
}

const seedAbilities: Record<string, ConfigAbility[]> = {
  ROUTING_DEMO: [
    routingDemoAbility('BANK_ACCOUNT_CREDIT','TRANSFER_INTER',906,'ALIYUN',['DAILY','PROD']),
    routingDemoAbility('BANK_ACCOUNT_CREDIT','TRANSFER_INTRA',909,'ALIYUN',['DAILY','PROD']),
    routingDemoAbility('BANK_ACCOUNT_CREDIT','CUSTOMER_VALIDATION_INTER',910,'ALIYUN',['DAILY','PROD'],'QUERY'),
    routingDemoAbility('BANK_ACCOUNT_CREDIT','CUSTOMER_VALIDATION_INTRA',911,'ALIYUN',['DAILY','PROD'],'QUERY'),
    routingDemoAbility('POS','PURCHASE',907,'ALIYUN',['DAILY','PROD']),
    routingDemoAbility('STABLECOIN','PAY_OUT',908,'ONELOOP_INFRA',['DAILY','PROD']),
  ],
  COBO: [
    {
      bt: 'STABLECOIN',
      ability: 'ON_RAMP',
      integrationRecordId: 'IR-000901',
      actions: ['TRANSACTION'],
      stateMachine: 'NO_STATE_MACHINE',
      versions: [createCoboStablecoinGroup('ON_RAMP', 901)],
    },
    {
      bt: 'STABLECOIN',
      ability: 'OFF_RAMP',
      integrationRecordId: 'IR-000901',
      actions: ['TRANSACTION'],
      stateMachine: 'NO_STATE_MACHINE',
      versions: [createCoboStablecoinGroup('OFF_RAMP', 902)],
    },
    {
      bt: 'STABLECOIN',
      ability: 'PAY_OUT',
      integrationRecordId: 'IR-000901',
      actions: ['TRANSACTION'],
      stateMachine: 'NO_STATE_MACHINE',
      versions: [createCoboStablecoinGroup('PAY_OUT', 903)],
    },
  ],
  EVEXIN: [
    {
      bt: 'SMS',
      ability: 'SINGLE_MESSAGE',
      actions: ['TRANSACTION'],
      stateMachine: 'SMS_Single_Message_StateMachine',
      versions: [
        {
          id: 'evexin_sms_single_message_daily',
          groupId: 526,
          version: '20260629115053',
          status: 'DAILY',
          badges: [{ cloud: 'ALIYUN', env: 'DAILY' }],
          remark: 'EVEXIN single SMS daily configuration',
          operator: 'Bailly',
          operationTime: '2026-06-29 11:50:53',
          resourceVersions: {
            globalVariables: '20260628110000',
            credentials: '20260628111000',
            orderVariables: '20260628110500',
            endpoints: {
              endpoint_evexin_send_sms: '20260820122454',
              endpoint_evexin_query_status: '20260820115713',
            },
          },
          deployRecords: [
            { cloud: 'ALIYUN', app: 'omnicore', env: 'DAILY', version: '20260629115053', operator: 'Bailly', operationTime: '2026-06-29 12:00:00' },
            { cloud: 'ALIYUN', app: 'omnicore', env: 'DAILY', version: '20260620103000', operator: 'Amina Yusuf', operationTime: '2026-06-20 10:45:00' },
            { cloud: 'ALIYUN', app: 'omnicore', env: 'PRE', version: '20260620103000', operator: 'Daniel Chen', operationTime: '2026-06-21 09:30:00' },
            { cloud: 'PK', app: 'omnicore', env: 'DAILY', version: '20260620103000', operator: 'Sana Khan', operationTime: '2026-06-20 14:15:00' },
          ],
          flows: [
            {
              id: '25',
              name: 'SMS_SINGLE_MESSAGE_TRANSACTION',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              template: 'UPSTREAM_TRIGGERED_TRANSACTION',
              triggerEvents: ['TRANSACTION'],
              contextActions: [],
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: evexinSendCanvasNodes,
              canvasEdges: evexinSendCanvasEdges,
            },
            {
              id: '26',
              name: 'SMS_SINGLE_MESSAGE_CALLBACK',
              executionType: 'single',
              flowType: 'inbound',
              endType: 'wait_external',
              triggerType: 'CALLBACK_TRIGGERED',
              template: 'CALLBACK_TRIGGERED_OUTBOUND_ORDER',
              triggerEvents: ['TRANSACTION'],
              contextActions: ['TRANSACTION'],
              inboundUriId: 'evexin_sms_status_callback',
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: evexinCallbackCanvasNodes,
              canvasEdges: evexinCallbackCanvasEdges,
            },
            {
              id: '29',
              name: 'SMS_SINGLE_MESSAGE_QUERY_STATUS',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'event',
              triggerType: 'REQUERY_TRIGGERED',
              template: 'REQUERY_TRIGGERED_OUTBOUND_ORDER',
              triggerEvents: ['TRANSACTION'],
              contextActions: ['TRANSACTION'],
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: evexinQueryCanvasNodes,
              canvasEdges: evexinQueryCanvasEdges,
            },
          ],
        },
        {
          id: 'evexin_sms_single_message_undeployed',
          groupId: 527,
          version: '20260703095237',
          status: 'UNDEPLOYED',
          badges: [],
          remark: 'EVEXIN single SMS callback configuration draft',
          operator: 'Bailly',
          operationTime: '2026-07-03 09:52:37',
          deployRecords: [],
          flows: [
            {
              id: '25',
              name: 'SMS_SINGLE_MESSAGE_TRANSACTION_DRAFT',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              template: 'UPSTREAM_TRIGGERED_TRANSACTION',
              triggerEvents: ['TRANSACTION'],
              contextActions: [],
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: evexinSendCanvasNodes,
              canvasEdges: evexinSendCanvasEdges,
            },
            {
              id: '26',
              name: 'SMS_SINGLE_MESSAGE_CALLBACK_DRAFT',
              executionType: 'single',
              flowType: 'inbound',
              endType: 'wait_external',
              triggerType: 'CALLBACK_TRIGGERED',
              template: 'CALLBACK_TRIGGERED_OUTBOUND_ORDER',
              triggerEvents: ['TRANSACTION'],
              contextActions: ['TRANSACTION'],
              inboundUriId: 'evexin_sms_status_callback',
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: evexinCallbackCanvasNodes,
              canvasEdges: evexinCallbackCanvasEdges,
            },
          ],
        },
      ],
    },
    {
      bt: 'SMS',
      ability: 'BULK_MESSAGE',
      actions: ['TRANSACTION'],
      stateMachine: 'SMS_Single_Message_StateMachine',
      versions: [
        {
          id: 'evexin_sms_bulk_message_daily',
          groupId: 528,
          version: '20260909103000',
          status: 'DAILY',
          badges: [{ cloud: 'ALIYUN', env: 'DAILY' }],
          remark: 'EVEXIN bulk SMS sub-order mode demo',
          operator: 'Bailly',
          operationTime: '2026-09-09 10:30:00',
          resourceVersions: {
            globalVariables: '20260628110000',
            credentials: '20260628111000',
            orderVariables: '20260628110500',
            endpoints: { endpoint_evexin_send_sms: '20260820122454' },
          },
          deployRecords: [
            { cloud: 'ALIYUN', app: 'omnicore', env: 'DAILY', version: '20260909103000', operator: 'Bailly', operationTime: '2026-09-09 10:40:00' },
          ],
          flows: [
            {
              id: '27',
              name: 'SMS_BULK_MESSAGE_TRANSACTION',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              template: 'UPSTREAM_TRIGGERED_TRANSACTION',
              triggerEvents: ['TRANSACTION'],
              contextActions: [],
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: evexinBulkSendCanvasNodes,
              canvasEdges: evexinBulkSendCanvasEdges,
            },
            {
              id: '28',
              name: 'SMS_BULK_MESSAGE_CALLBACK',
              executionType: 'single',
              flowType: 'inbound',
              endType: 'wait_external',
              triggerType: 'CALLBACK_TRIGGERED',
              template: 'CALLBACK_TRIGGERED_OUTBOUND_ORDER',
              triggerEvents: ['TRANSACTION'],
              contextActions: ['TRANSACTION'],
              inboundUriId: 'evexin_sms_status_callback',
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: evexinBulkCallbackCanvasNodes,
              canvasEdges: evexinBulkCallbackCanvasEdges,
            },
          ],
        },
      ],
    },
  ],
  MTN_UG: [
    {
      bt: 'WALLET_DEBIT',
      ability: 'TRANSFER',
      actions: ['TRANSACTION', 'VERIFY', 'QUERY'],
      stateMachine: 'Wallet_Debit_StateMachine',
      versions: [
        {
          id: 'mtn_wallet_debit_transfer_prod',
          groupId: 532,
          version: '20260706170000',
          status: 'PROD',
          badges: [{ cloud: 'ALIYUN', env: 'PROD' }],
          remark: 'MTN Uganda wallet debit production group',
          operator: 'admin',
          operationTime: '2026-07-06 17:00:00',
          deployRecords: [
            { cloud: 'ALIYUN', app: 'omnicore', env: 'PROD', version: '20260706170000', operator: 'admin', operationTime: '2026-07-06 17:05:00' },
          ],
          flows: [
            {
              id: 'mtn_flow_wallet_transaction',
              name: 'WALLET_DEBIT_TRANSACTION',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              template: 'UPSTREAM_TRIGGERED_TRANSACTION',
              triggerEvents: ['TRANSACTION'],
              contextActions: [],
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: commonCanvasNodes,
              canvasEdges: commonCanvasEdges,
            },
            {
              id: 'mtn_flow_wallet_verify',
              name: 'WALLET_DEBIT_VERIFY',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              template: 'UPSTREAM_TRIGGERED_VERIFY',
              triggerEvents: ['VERIFY'],
              contextActions: [],
              isConfigured: true,
              status: 'SUBMITTED',
              ...buildTemplateCanvas('UPSTREAM_TRIGGERED_VERIFY'),
            },
            {
              id: 'mtn_flow_wallet_requery',
              name: 'WALLET_DEBIT_REQUERY',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'REQUERY_TRIGGERED',
              template: 'REQUERY_TRIGGERED_OUTBOUND_ORDER',
              triggerEvents: [],
              contextActions: ['TRANSACTION'],
              stateConditions: [{ id: 'mtn-requery-wait-callback', field: 'subState', operator: '==', value: 'PAYMENT_PENDING_WAIT_CALLBACK' }],
              isConfigured: true,
              status: 'SUBMITTED',
              ...buildTemplateCanvas('REQUERY_TRIGGERED_OUTBOUND_ORDER'),
            },
          ],
        },
      ],
    },
    {
      bt: 'FUND_NOTIFICATION',
      ability: 'PAYMENT_NOTIFY',
      actions: ['TRANSACTION', 'QUERY'],
      stateMachine: 'Fund_Notification_StateMachine',
      versions: [
        {
          id: 'mtn_fund_notification_payment_prod',
          groupId: 575,
          version: '20260706172000',
          status: 'PROD',
          badges: [{ cloud: 'ALIYUN', env: 'PROD' }],
          remark: 'MTN Uganda inbound notification group',
          operator: 'admin',
          operationTime: '2026-07-06 17:20:00',
          deployRecords: [
            { cloud: 'ALIYUN', app: 'omnicore', env: 'PROD', version: '20260706172000', operator: 'admin', operationTime: '2026-07-06 17:25:00' },
          ],
          flows: [
            {
              id: 'mtn_flow_payment_callback',
              name: 'PAYMENT_CALLBACK',
              executionType: 'single',
              flowType: 'inbound',
              endType: 'wait_external',
              triggerType: 'CALLBACK_TRIGGERED',
              template: 'CALLBACK_TRIGGERED_OUTBOUND_ORDER',
              triggerEvents: ['TRANSACTION'],
              contextActions: [],
              inboundUriId: 'mtn_ug_payment_callback',
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: callbackCanvasNodes,
              canvasEdges: callbackCanvasEdges,
            },
          ],
        },
      ],
    },
  ],
  GTB_NG: [
    {
      bt: 'COLLECTION',
      ability: 'CARD_PAY',
      actions: capabilityActionOptions['COLLECTION:CARD_PAY'] ?? [],
      stateMachine: 'Default_Refund_StateMachine',
      versions: [
        // PROD group - fully deployed
        {
          id: 'gtb_card_prod_group',
          groupId: 123,
          version: '20260601103000',
          status: 'PROD',
          badges: [
            { cloud: 'BD', env: 'DAILY' },
            { cloud: 'BD', env: 'PRE' },
            { cloud: 'BD', env: 'PROD' },
            { cloud: 'ALIYUN', env: 'DAILY' },
            { cloud: 'ALIYUN', env: 'PRE' },
            { cloud: 'ALIYUN', env: 'PROD' },
          ],
          remark: 'Production version for card payment collection',
          operator: 'admin',
          operationTime: '2026-06-03 15:00:00',
          deployRecords: seedDeployRecords,
          flows: [
            {
              id: 'flow_card_transaction',
              name: 'CARD_TRANSACTION',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              triggerEvents: ['TRANSACTION'],
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: commonCanvasNodes,
              canvasEdges: commonCanvasEdges,
            },
            {
              id: 'flow_card_callback',
              name: 'CARD_CALLBACK',
              executionType: 'single',
              flowType: 'inbound',
              endType: 'wait_external',
              triggerType: 'CALLBACK_TRIGGERED',
              triggerEvents: ['TRANSACTION'],
              inboundUriId: 'gtb_notify_endpoint',
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: callbackCanvasNodes,
              canvasEdges: callbackCanvasEdges,
            },
          ],
        },
        // DAILY group - deployed to DAILY, with a SUBMITTED flow that has unsubmitted draft
        {
          id: 'gtb_card_daily_group',
          groupId: 124,
          version: '20260605142000',
          status: 'DAILY',
          badges: [{ cloud: 'BD', env: 'DAILY' }],
          remark: 'Daily testing for timeout handling',
          operator: 'admin',
          operationTime: '2026-06-06 09:00:00',
          deployRecords: [
            { cloud: 'BD', app: 'omnicore', env: 'DAILY', version: '20260605142000', operator: 'admin', operationTime: '2026-06-06 09:30:00' },
            // PRE and PROD still run the older version from group 123
          ],
          flows: [
            {
              id: 'flow_timeout_tx',
              name: 'TIMEOUT_TRANSACTION',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              triggerEvents: ['QUERY'],
              isConfigured: true,
              status: 'SUBMITTED',
              // This flow has unsubmitted draft content
              submittedContent: {
                name: 'TIMEOUT_TRANSACTION',
                triggerType: 'UPSTREAM_TRIGGERED',
                triggerEvents: ['QUERY'],
              },
              canvasNodes: commonCanvasNodes,
              canvasEdges: commonCanvasEdges,
            },
            {
              id: 'flow_verify_draft',
              name: 'VERIFY_CHANGE',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              triggerEvents: ['VERIFY'],
              isConfigured: false,
              status: 'DRAFT',
              canvasNodes: [],
              canvasEdges: [],
            },
          ],
        },
        // UNDEPLOYED group - no deploy records yet, one SUBMITTED flow, one DRAFT flow
        {
          id: 'gtb_card_draft_group',
          groupId: 127,
          version: '20260608120000',
          status: 'UNDEPLOYED',
          badges: [],
          remark: 'New feature exploration',
          operator: 'admin',
          operationTime: '2026-06-08 12:00:00',
          deployRecords: [],
          flows: [
            {
              id: 'flow_new_feature',
              name: 'NEW_FEATURE',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              triggerEvents: ['TRANSACTION'],
              isConfigured: true,
              status: 'SUBMITTED',
              canvasNodes: commonCanvasNodes,
              canvasEdges: commonCanvasEdges,
            },
            {
              id: 'flow_incomplete',
              name: 'INCOMPLETE_FEATURE',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              triggerEvents: ['VERIFY'],
              isConfigured: false,
              status: 'DRAFT',
              canvasNodes: [],
              canvasEdges: [],
            },
          ],
        },
      ],
    },
    {
      bt: 'COLLECTION',
      ability: 'USSD_PAY',
      actions: capabilityActionOptions['COLLECTION:USSD_PAY'] ?? [],
      stateMachine: 'BankCard_Debit_StateMachine',
      versions: [
        {
          id: 'gtb_ussd_draft',
          groupId: 125,
          version: '20260606090000',
          status: 'UNDEPLOYED',
          badges: [],
          remark: '',
          operator: 'admin',
          operationTime: '2026-06-06 09:00:00',
          deployRecords: [],
          flows: [],
        },
      ],
    },
    {
      bt: 'DISBURSEMENT',
      ability: 'BANK_TRF',
      actions: capabilityActionOptions['DISBURSEMENT:BANK_TRF'] ?? [],
      stateMachine: 'Default_Refund_StateMachine',
      versions: [
        {
          id: 'gtb_bank_prod',
          groupId: 126,
          version: '20260528164500',
          status: 'PROD',
          badges: [{ cloud: 'ONELOOP', env: 'PROD' }],
          remark: 'Bank transfer disbursement - production',
          operator: 'admin',
          operationTime: '2026-05-28 16:45:00',
          deployRecords: [
            { cloud: 'ONELOOP', app: 'omnicore', env: 'DAILY', version: '20260528164500', operator: 'admin', operationTime: '2026-05-28 17:00:00' },
            { cloud: 'ONELOOP', app: 'omnicore', env: 'PROD', version: '20260528164500', operator: 'admin', operationTime: '2026-05-30 10:00:00' },
          ],
          flows: [],
        },
      ],
    },
    {
      bt: 'BANK_CARD_DEBIT',
      ability: 'INFO_PAYMENT',
      actions: capabilityActionOptions['BANK_CARD_DEBIT:INFO_PAYMENT'] ?? [],
      stateMachine: 'BankCard_Debit_StateMachine',
      versions: [
        {
          id: 'gtb_bank_card_debit_info_payment_draft',
          groupId: 129,
          version: '20260703114910',
          status: 'UNDEPLOYED',
          badges: [],
          remark: 'Bank card debit payment and OTP verification demo',
          operator: 'admin',
          operationTime: '2026-07-03 11:49:10',
          deployRecords: [],
          flows: [
            {
              id: 'flow_1783050559924',
              name: 'place_order',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              template: 'UPSTREAM_TRIGGERED_TRANSACTION',
              triggerEvents: ['TRANSACTION'],
              contextActions: [],
              isConfigured: false,
              status: 'DRAFT',
              ...buildTemplateCanvas('UPSTREAM_TRIGGERED_TRANSACTION'),
            },
            {
              id: 'flow_1783050572774',
              name: 'verify_otp',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'UPSTREAM_TRIGGERED',
              template: 'UPSTREAM_TRIGGERED_VERIFY',
              triggerEvents: ['VERIFY'],
              contextActions: [],
              isConfigured: false,
              status: 'DRAFT',
              ...buildTemplateCanvas('UPSTREAM_TRIGGERED_VERIFY'),
            },
            {
              id: 'flow_1783050610609',
              name: 'place_order_callback',
              executionType: 'single',
              flowType: 'inbound',
              endType: 'wait_external',
              triggerType: 'CALLBACK_TRIGGERED',
              template: 'CALLBACK_TRIGGERED_OUTBOUND_ORDER',
              triggerEvents: ['TRANSACTION'],
              contextActions: [],
              inboundUriId: 'gtb_callback_endpoint',
              isConfigured: false,
              status: 'DRAFT',
              ...buildTemplateCanvas('CALLBACK_TRIGGERED_OUTBOUND_ORDER'),
            },
            {
              id: 'flow_1783050634527',
              name: 'verify_otp_callback',
              executionType: 'single',
              flowType: 'inbound',
              endType: 'wait_external',
              triggerType: 'CALLBACK_TRIGGERED',
              template: 'CALLBACK_TRIGGERED_OUTBOUND_ORDER',
              triggerEvents: ['VERIFY'],
              contextActions: [],
              inboundUriId: 'gtb_callback_endpoint',
              isConfigured: false,
              status: 'DRAFT',
              ...buildTemplateCanvas('CALLBACK_TRIGGERED_OUTBOUND_ORDER'),
            },
            {
              id: 'flow_1783050858525',
              name: 'result_requery',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'REQUERY_TRIGGERED',
              template: 'REQUERY_TRIGGERED_OUTBOUND_ORDER',
              triggerEvents: [],
              contextActions: ['VERIFY'],
              stateConditions: [{ id: 'requery-progressing', field: 'subState', operator: '==', value: 'PROGRESSING' }],
              isConfigured: false,
              status: 'DRAFT',
              ...buildTemplateCanvas('REQUERY_TRIGGERED_OUTBOUND_ORDER'),
            },
            {
              id: 'flow_1783050899045',
              name: 'verify_otp_requery',
              executionType: 'single',
              flowType: 'outbound',
              endType: 'wait_external',
              triggerType: 'REQUERY_TRIGGERED',
              template: 'REQUERY_TRIGGERED_OUTBOUND_ORDER',
              triggerEvents: [],
              contextActions: ['VERIFY'],
              stateConditions: [{ id: 'requery-verifying-otp', field: 'subState', operator: '==', value: 'VERIFYING_OTP' }],
              isConfigured: false,
              status: 'DRAFT',
              ...buildTemplateCanvas('REQUERY_TRIGGERED_OUTBOUND_ORDER'),
            },
          ],
        },
      ],
    },
  ],
  NPSB_BD: [
    {
      bt: 'WALLET_PAYOUT',
      ability: 'TRANSACTION',
      actions: ['TRANSACTION'],
      stateMachine: 'NPSB_Wallet_Payout_StateMachine',
      versions: [
        {
          id: 'npsb_wallet_payout_daily',
          groupId: 801,
          version: '20260715103000',
          status: 'DAILY',
          badges: [{ cloud: 'BD', env: 'DAILY' }],
          remark: 'NPSB TCP + ISO 8583 wallet payout sample',
          operator: 'admin',
          operationTime: '2026-07-15 10:30:00',
          deployRecords: [{ cloud: 'BD', app: 'omnicore', env: 'DAILY', version: '20260715103000', operator: 'admin', operationTime: '2026-07-15 10:30:00' }],
          flows: [{
            id: 'npsb_wallet_payout_flow',
            name: 'WALLET_PAYOUT',
            executionType: 'single',
            flowType: 'outbound',
            endType: 'wait_external',
            triggerType: 'UPSTREAM_TRIGGERED',
            template: 'STANDARD',
            triggerEvents: ['TRANSACTION'],
            contextActions: [],
            isConfigured: true,
            status: 'SUBMITTED',
            canvasNodes: [
              { id: 'npsb_out_1', componentCode: 'initOutboundOrder', x: 320, y: 40, status: 'complete' as const },
              { id: 'npsb_out_2', componentCode: 'tcpCall', x: 320, y: 170, status: 'complete' as const, config: { requestName: 'wallet_payout_request', requestMTI: '0100', responseMTI: '0110', profileId: 'tcp_npsb_default', requestFields: npsb0100Fields, responseFields: npsb0110Fields, responseCodeMapping: 'WALLET_PAYOUT' } },
              { id: 'npsb_out_3', componentCode: 'updateOutboundOrder', x: 320, y: 300, status: 'complete' as const },
              { id: 'npsb_out_4', componentCode: 'sendCompleteMQ', x: 320, y: 430, status: 'complete' as const },
            ],
            canvasEdges: [
              { id: 'npsb_out_e1', source: 'npsb_out_1', target: 'npsb_out_2' },
              { id: 'npsb_out_e2', source: 'npsb_out_2', target: 'npsb_out_3' },
              { id: 'npsb_out_e3', source: 'npsb_out_3', target: 'npsb_out_4' },
            ],
          }],
        },
      ],
    },
  ],
  ZENITH_NG: [
    {
      bt: 'COLLECTION',
      ability: 'CARD_PAY',
      actions: capabilityActionOptions['COLLECTION:CARD_PAY'] ?? [],
      stateMachine: 'Default_Refund_StateMachine',
      versions: [],
    },
  ],
  NIBSS: [{ bt:'POS', ability:'PURCHASE', integrationRecordId:'IR-000905', actions:['TRANSACTION'], stateMachine:'NO_STATE_MACHINE', versions:[{...createCoboStablecoinGroup('PAY_OUT',905), id:'nibss_pos_demo',remark:'Demo POS purchase publication',status:'PROD',badges:[{cloud:'ALIYUN',env:'DAILY'},{cloud:'ALIYUN',env:'PROD'}],deployRecords:[{cloud:'ALIYUN',app:'omnicore',env:'DAILY',version:'20260904100000',operator:'Demo',operationTime:'2026-12-22 10:00:00'},{cloud:'ALIYUN',app:'omnicore',env:'PROD',version:'20260904100000',operator:'Demo',operationTime:'2026-12-22 10:00:00'}],flows:[{...createCoboStablecoinGroup('PAY_OUT',905).flows[0],id:'nibss_pos_flow',name:'POS_PURCHASE_TRANSACTION'}]}] }],
  PAYSTACK_NG: [{ bt:'BANK_ACCOUNT_CREDIT', ability:'TRANSFER_INTER', integrationRecordId:'IR-000904', actions:['TRANSACTION'], stateMachine:'NO_STATE_MACHINE', versions:[{...createCoboStablecoinGroup('PAY_OUT', 904), id:'paystack_bank_transfer_demo', remark:'Demo bank transfer publication',status:'PROD',badges:[{cloud:'ALIYUN',env:'DAILY'},{cloud:'ALIYUN',env:'PROD'}],deployRecords:[{cloud:'ALIYUN',app:'omnicore',env:'DAILY',version:'20260904100000',operator:'Demo',operationTime:'2026-12-22 10:00:00'},{cloud:'ALIYUN',app:'omnicore',env:'PROD',version:'20260904100000',operator:'Demo',operationTime:'2026-12-22 10:00:00'}],flows:[{...createCoboStablecoinGroup('PAY_OUT',904).flows[0],id:'paystack_bank_transfer_flow',name:'BANK_ACCOUNT_CREDIT_TRANSFER_INTER_TRANSACTION'}]}] }],
};

const seedResourceVersions: Record<string, { globalVariables: string; credentials: string; orderVariables: string }> = {
  COBO: { globalVariables: '20260902100000', credentials: '20260902100000', orderVariables: '20260902100000' },
  EVEXIN: { globalVariables: '20260628110000', credentials: '20260628111000', orderVariables: '20260628110500' },
  GTB_NG: { globalVariables: '20260628110000', credentials: '20260628111000', orderVariables: '20260628110500' },
  ZENITH_NG: { globalVariables: '20260628110000', credentials: '20260628111000', orderVariables: '20260628110500' },
  PAYSTACK_NG: { globalVariables: '20260628110000', credentials: '20260628111000', orderVariables: '20260628110500' },
  NPSB_BD: { globalVariables: '20260715100000', credentials: '20260715100000', orderVariables: '20260715100000' },
};

const cloneSeed = () => Object.fromEntries(
  Object.entries(structuredClone(seedAbilities)).map(([channelCode, abilities]) => [
    channelCode,
    abilities.map((ability) => ({
      ...ability,
      versions: ability.versions.map((version) => ({
        ...version,
        resourceVersions: version.resourceVersions ?? seedResourceVersions[channelCode],
      })),
    })),
  ]),
);

// Helper to create a submitted snapshot from a flow
function snapshotFlow(flow: FlowConfig): SubmittedFlowContent {
  return {
    name: flow.name,
    triggerType: flow.triggerType,
    triggerEvents: flow.triggerEvents,
    contextActions: flow.contextActions,
    inboundUriId: flow.inboundUriId,
    flowType: flow.flowType,
    endType: flow.endType,
    executionType: flow.executionType,
    outputEvents: flow.outputEvents,
    events: flow.events,
    stateConditions: flow.stateConditions,
    canvasNodes: flow.canvasNodes,
    canvasEdges: flow.canvasEdges,
  };
}

export interface DeployPreview {
  currentStatus: 'UNDEPLOYED' | EnvType;
  targetEnv: EnvType | null;
  isComplete: boolean;
}

function getDeployPreviewForGroup(group: FlowGroupVersion, cloud: CloudType): DeployPreview {
  const sequence = CLOUD_DEPLOY_SEQUENCES[cloud];
  const currentVersionEnvs = new Set(
    group.deployRecords
      .filter((record) => record.cloud === cloud && record.version === group.version)
      .map((record) => record.env)
  );
  let currentStatus: 'UNDEPLOYED' | EnvType = 'UNDEPLOYED';
  for (const env of sequence) {
    if (!currentVersionEnvs.has(env)) {
      return { currentStatus, targetEnv: env, isComplete: false };
    }
    currentStatus = env;
  }
  return { currentStatus, targetEnv: null, isComplete: true };
}

function nextEditableVersion(group: FlowGroupVersion) {
  return {
    version: timestampVersion(),
    status: 'UNDEPLOYED' as const,
    badges: group.deployRecords.map((record) => ({ cloud: record.cloud, env: record.env })),
  };
}

// Compute group status from deploy records
function computeGroupStatus(deployRecords: DeployRecord[], currentVersion: string): GroupStatus {
  const currentRecords = deployRecords.filter((record) => record.version === currentVersion);
  if (currentRecords.some((r) => r.env === 'PROD')) return 'PROD';
  if (currentRecords.some((r) => r.env === 'PRE')) return 'PRE';
  if (currentRecords.some((r) => r.env === 'DAILY')) return 'DAILY';
  return 'UNDEPLOYED';
}

interface ConfigIntegrationStore {
  abilitiesByChannel: Record<string, ConfigAbility[]>;
  addAbility: (channelCode: string, ability: ConfigAbility) => void;
  createFlowGroup: (channelCode: string, bt: string, ability: string, description: string) => FlowGroupVersion | null;
  updateGroup: (
    channelCode: string,
    bt: string,
    ability: string,
    groupId: number,
    updates: Partial<FlowGroupVersion>
  ) => void;
  deleteGroup: (channelCode: string, bt: string, ability: string, groupId: number) => void;
  cloneGroup: (channelCode: string, bt: string, ability: string, groupId: number, description: string) => FlowGroupVersion | null;
  getDeployPreview: (
    channelCode: string,
    bt: string,
    ability: string,
    groupId: number,
    cloud: CloudType
  ) => DeployPreview | null;
  deployGroup: (
    channelCode: string,
    bt: string,
    ability: string,
    groupId: number,
    cloud: CloudType,
    allowUnsubmittedDrafts?: boolean
  ) => {
    success: boolean;
    step?: number;
    error?: string;
    draftFlows?: string[];
    targetEnv?: EnvType;
  };
  addFlow: (channelCode: string, bt: string, ability: string, groupId: number, flow: FlowConfig) => void;
  deleteFlow: (channelCode: string, bt: string, ability: string, groupId: number, flowId: string) => void;
  updateFlow: (
    channelCode: string,
    bt: string,
    ability: string,
    groupId: number,
    flowId: string,
    updates: Partial<FlowConfig>
  ) => void;
  saveDraftFlow: (
    channelCode: string,
    bt: string,
    ability: string,
    groupId: number,
    flowId: string,
    updates: Partial<FlowConfig>
  ) => void;
  submitFlow: (
    channelCode: string,
    bt: string,
    ability: string,
    groupId: number,
    flowId: string,
    updates: Partial<FlowConfig>
  ) => { success: boolean; error?: string };
  updateAbilityConfig: (
    channelCode: string,
    bt: string,
    ability: string,
    nextActions: string[],
    nextStateMachine: string
  ) => { success: boolean; errors?: string[] };
}

function findGroup(abilitiesByChannel: Record<string, ConfigAbility[]>, channelCode: string, bt: string, abilityCode: string, groupId: number) {
  const ability = (abilitiesByChannel[channelCode] ?? []).find(
    (item) => item.bt === bt && item.ability === abilityCode
  );
  const group = ability?.versions.find((item) => item.groupId === groupId);
  return { ability, group };
}

export const useConfigIntegrationStore = create<ConfigIntegrationStore>((set, get) => ({
  abilitiesByChannel: cloneSeed(),

  addAbility: (channelCode, ability) => set((state) => ({
    abilitiesByChannel: {
      ...state.abilitiesByChannel,
      [channelCode]: [ability, ...(state.abilitiesByChannel[channelCode] ?? [])],
    },
  })),

  createFlowGroup: (channelCode, bt, abilityCode, description) => {
    const ability = (get().abilitiesByChannel[channelCode] ?? []).find(
      (item) => item.bt === bt && item.ability === abilityCode
    );
    if (!ability) return null;
    if (ability.versions.some((v) => v.status !== 'PROD')) return null;
    const group: FlowGroupVersion = {
      id: `flow_group_${Date.now()}`,
      groupId: nextGroupId(get().abilitiesByChannel),
      version: timestampVersion(),
      status: 'UNDEPLOYED',
      badges: [],
      remark: description,
      operator: 'admin',
      operationTime: now(),
      flows: [],
      deployRecords: [],
    };
    set((state) => ({
      abilitiesByChannel: {
        ...state.abilitiesByChannel,
        [channelCode]: (state.abilitiesByChannel[channelCode] ?? []).map((item) =>
          item.bt === bt && item.ability === abilityCode
            ? { ...item, versions: [group, ...item.versions] }
            : item
        ),
      },
    }));
    return group;
  },

  updateGroup: (channelCode, bt, abilityCode, groupId, updates) => set((state) => ({
    abilitiesByChannel: {
      ...state.abilitiesByChannel,
      [channelCode]: (state.abilitiesByChannel[channelCode] ?? []).map((item) =>
        item.bt === bt && item.ability === abilityCode
          ? {
              ...item,
              versions: item.versions.map((group) =>
                group.groupId === groupId
                  ? { ...group, ...updates, operationTime: now() }
                  : group
              ),
            }
          : item
      ),
    },
  })),

  deleteGroup: (channelCode, bt, abilityCode, groupId) => set((state) => ({
    abilitiesByChannel: {
      ...state.abilitiesByChannel,
      [channelCode]: (state.abilitiesByChannel[channelCode] ?? []).map((item) =>
        item.bt === bt && item.ability === abilityCode
          ? { ...item, versions: item.versions.filter((g) => g.groupId !== groupId || g.status === 'PROD') }
          : item
      ),
    },
  })),

  cloneGroup: (channelCode, bt, abilityCode, groupId, description) => {
    const state = get();
    const { ability, group } = findGroup(state.abilitiesByChannel, channelCode, bt, abilityCode, groupId);
    if (!ability || !group || group.status !== 'PROD') return null;
    if (ability.versions.some((v) => v.status !== 'PROD')) return null;

    const clone: FlowGroupVersion = {
      ...structuredClone(group),
      id: `flow_group_${Date.now()}`,
      groupId: nextGroupId(state.abilitiesByChannel),
      version: timestampVersion(),
      status: 'UNDEPLOYED',
      badges: [],
      deployRecords: [],
      remark: description,
      operator: 'admin',
      operationTime: now(),
    };
    set((st) => ({
      abilitiesByChannel: {
        ...st.abilitiesByChannel,
        [channelCode]: (st.abilitiesByChannel[channelCode] ?? []).map((item) =>
          item.bt === bt && item.ability === abilityCode
            ? { ...item, versions: [clone, ...item.versions] }
            : item
        ),
      },
    }));
    return clone;
  },

  getDeployPreview: (channelCode, bt, abilityCode, groupId, cloud) => {
    const { group } = findGroup(get().abilitiesByChannel, channelCode, bt, abilityCode, groupId);
    return group ? getDeployPreviewForGroup(group, cloud) : null;
  },

  deployGroup: (channelCode, bt, abilityCode, groupId, cloud, allowUnsubmittedDrafts = false) => {
    const state = get();
    const { ability, group } = findGroup(state.abilitiesByChannel, channelCode, bt, abilityCode, groupId);
    if (!ability || !group) return { success: false, error: 'Group not found' };

    // Step 1: Check all flows are SUBMITTED
    if (group.flows.length === 0) {
      return { success: false, step: 1, error: 'Group has no Flows. Create and submit at least one Flow first.' };
    }
    const draftFlows = group.flows.filter((f) => f.status === 'DRAFT');
    if (draftFlows.length > 0) {
      return {
        success: false,
        step: 1,
        error: `The following Flow(s) are still DRAFT: ${draftFlows.map((f) => f.name).join(', ')}.`,
        draftFlows: draftFlows.map((f) => f.name),
      };
    }

    // Step 2: Check for unsubmitted drafts
    const flowsWithDrafts = group.flows.filter(
      (f) => f.status === 'SUBMITTED' && f.submittedContent != null
    );
    if (flowsWithDrafts.length > 0 && !allowUnsubmittedDrafts) {
      return {
        success: false,
        step: 2,
        error: `${flowsWithDrafts.length} Flow(s) have unsubmitted drafts: ${flowsWithDrafts.map((f) => f.name).join(', ')}. Drafts will not be included in this deployment.`,
        draftFlows: flowsWithDrafts.map((f) => f.name),
      };
    }

    // Proceed with deploy
    const preview = getDeployPreviewForGroup(group, cloud);
    if (!preview.targetEnv) {
      return { success: false, error: `${cloud} is already at PROD for Version ${group.version}.` };
    }
    const targetEnv = preview.targetEnv;
    const newRecord: DeployRecord = {
      cloud,
      app: 'omnicore',
      env: targetEnv,
      version: group.version,
      operator: 'admin',
      operationTime: now(),
    };
    const updatedRecords = [
      ...group.deployRecords.filter((r) => !(r.cloud === cloud && r.app === 'omnicore' && r.env === targetEnv)),
      newRecord,
    ];
    const newStatus = computeGroupStatus(updatedRecords, group.version);

    get().updateGroup(channelCode, bt, abilityCode, groupId, {
      status: newStatus,
      badges: updatedRecords.map((r) => ({ cloud: r.cloud, env: r.env })),
      deployRecords: updatedRecords,
    });
    return { success: true, targetEnv };
  },

  addFlow: (channelCode, bt, abilityCode, groupId, flow) => {
    const state = get();
    const { ability, group } = findGroup(state.abilitiesByChannel, channelCode, bt, abilityCode, groupId);
    if (!ability || !group) return;
    const newFlow: FlowConfig = { ...flow, status: 'DRAFT' };
    get().updateGroup(channelCode, bt, abilityCode, groupId, {
      flows: [...group.flows, newFlow],
    });
  },

  deleteFlow: (channelCode, bt, abilityCode, groupId, flowId) => {
    const state = get();
    const { ability, group } = findGroup(state.abilitiesByChannel, channelCode, bt, abilityCode, groupId);
    if (!ability || !group) return;
    const target = group.flows.find((flow) => flow.id === flowId);
    if (!target || group.status === 'PROD') return;
    get().updateGroup(channelCode, bt, abilityCode, groupId, {
      ...nextEditableVersion(group),
      flows: group.flows.filter((flow) => flow.id !== flowId),
    });
  },

  updateFlow: (channelCode, bt, abilityCode, groupId, flowId, updates) => {
    const state = get();
    const { ability, group } = findGroup(state.abilitiesByChannel, channelCode, bt, abilityCode, groupId);
    if (!ability || !group) return;
    get().updateGroup(channelCode, bt, abilityCode, groupId, {
      flows: group.flows.map((flow) =>
        flow.id === flowId ? { ...flow, ...updates } : flow
      ),
    });
  },

  saveDraftFlow: (channelCode, bt, abilityCode, groupId, flowId, updates) => {
    const state = get();
    const { ability, group } = findGroup(state.abilitiesByChannel, channelCode, bt, abilityCode, groupId);
    if (!ability || !group) return;

    get().updateGroup(channelCode, bt, abilityCode, groupId, {
      flows: group.flows.map((flow) => {
        if (flow.id !== flowId) return flow;
        // If flow is SUBMITTED and being edited, save snapshot as submittedContent
        if (flow.status === 'SUBMITTED' && !flow.submittedContent) {
          return { ...flow, ...updates, submittedContent: snapshotFlow(flow) };
        }
        return { ...flow, ...updates };
      }),
    });
  },

  submitFlow: (channelCode, bt, abilityCode, groupId, flowId, updates) => {
    const state = get();
    const { ability, group } = findGroup(state.abilitiesByChannel, channelCode, bt, abilityCode, groupId);
    if (!ability || !group) return { success: false, error: 'Group not found' };

    const flow = group.flows.find((f) => f.id === flowId);
    if (!flow) return { success: false, error: 'Flow not found' };

    // Generate one new Version at the start of a post-release editing round.
    // Subsequent Flow submits keep using that UNDEPLOYED Version until it is deployed.
    const currentVersionHasPublishedRecords = group.deployRecords.some(
      (record) => record.version === group.version
    );
    const newVersion = currentVersionHasPublishedRecords ? timestampVersion() : group.version;

    const updatedFlows = group.flows.map((f) => {
      if (f.id !== flowId) return f;
      return {
        ...f,
        ...updates,
        status: 'SUBMITTED' as const,
        submittedContent: undefined,
        isConfigured: true,
      };
    });

    if (currentVersionHasPublishedRecords) {
      // Generate new version for the group
      get().updateGroup(channelCode, bt, abilityCode, groupId, {
        version: newVersion,
        status: 'UNDEPLOYED',
        flows: updatedFlows,
      });
    } else {
      get().updateGroup(channelCode, bt, abilityCode, groupId, {
        flows: updatedFlows,
      });
    }
    return { success: true };
  },

  updateAbilityConfig: (channelCode, bt, abilityCode, nextActions, nextStateMachine) => {
    const abilities = get().abilitiesByChannel[channelCode] ?? [];
    const abilityRecord = abilities.find(
      (item) => item.bt === bt && item.ability === abilityCode
    );
    if (!abilityRecord) return { success: false, errors: ['Ability not found'] };

    if (!nextStateMachine) {
      return { success: false, errors: ['State Machine is required.'] };
    }
    if (nextStateMachine !== abilityRecord.stateMachine && abilityRecord.versions.length > 0) {
      return {
        success: false,
        errors: ['State Machine cannot be changed because this Ability already contains a Flow Group.'],
      };
    }

    const currentActions = abilityRecord.actions;
    const removedActions = currentActions.filter((a) => !nextActions.includes(a));
    const allowedOptions = capabilityActionOptions[`${bt}:${abilityCode}`] ?? [];

    const errors: string[] = [];
    for (const removedAction of removedActions) {
      for (const group of abilityRecord.versions) {
        for (const flow of group.flows) {
          const refs = [
            ...(flow.triggerEvents || []),
            ...(flow.contextActions || []),
          ];
          if (refs.includes(removedAction)) {
            errors.push(
              `Action ${removedAction} cannot be removed because it is referenced by Flow ${flow.name} in Version ${group.version}.`
            );
          }
        }
      }
    }

    if (errors.length > 0) return { success: false, errors };

    const addedActions = nextActions.filter((a) => !currentActions.includes(a));
    for (const addedAction of addedActions) {
      if (!allowedOptions.includes(addedAction)) {
        return {
          success: false,
          errors: [`Action ${addedAction} is not available for ${bt}:${abilityCode}.`],
        };
      }
    }

    set((state) => ({
      abilitiesByChannel: {
        ...state.abilitiesByChannel,
        [channelCode]: (state.abilitiesByChannel[channelCode] ?? []).map((item) =>
          item.bt === bt && item.ability === abilityCode
            ? { ...item, actions: nextActions, stateMachine: nextStateMachine }
            : item
        ),
      },
    }));
    return { success: true };
  },
}));
