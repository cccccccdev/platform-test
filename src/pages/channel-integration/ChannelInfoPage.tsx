import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Breadcrumb,
  Button,
  Card,
  Descriptions,
  Drawer,
  Form,
  Input,
  InputNumber,
  Layout,
  Menu,
  Modal,
  Radio,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  Upload,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ArrowLeftOutlined, DownOutlined, EyeOutlined, LockOutlined, RightOutlined, UnlockOutlined, UploadOutlined } from '@ant-design/icons';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { capabilityActionOptions } from '../../mock/data';
import { useConfigIntegrationStore } from './configIntegrationStore';
import { useMatchCapabilityStore } from './matchCapabilityStore';
import type { CapabilityDecisionVersion, ConfigAbility, FlowGroupVersion, InboundEndpoint } from './types';
import StateMachinePreviewModal, { NO_STATE_MACHINE, isNoStateMachine } from './StateMachinePreviewModal';
import CanvasContextPanel from './CanvasContextPanel';
import InboundPreprocessDrawer from './InboundPreprocessDrawer';
import OrderMatchRuleFields, { type OrderMatchFields } from './OrderMatchRuleFields';
import { ConditionNodeDrawer } from './ConditionConfigurationDrawer';
import HttpCallDrawer from './HttpCallDrawer';
import { InboundRequestDrawer, InboundResponseDrawer } from './InboundComponentDrawer';
import { Brand, UserProfile } from '../../components/PlatformChrome';
import { AnnouncementChrome } from '../../components/AnnouncementOverlays';
import ChannelInfoChainPage from './ChannelInfoChainPage';
import ChannelInfoAssetRoutePage from './ChannelInfoAssetRoutePage';
import ChannelInfoInstitutionPage from './ChannelInfoInstitutionPage';
import ChannelInfoCapabilityPage from './ChannelInfoCapabilityPage';
import ChannelInfoServiceChannelPage from './ChannelInfoServiceChannelPage';
import ChannelInfoPartyPage from './ChannelInfoPartyPage';
import { channelInfoPartyTitle } from './channelInfoPartyRoute';
import { isSubOrderModeEnabled } from '../basic-info/capability/subOrderModeStore';

const { Content, Sider } = Layout;
const { Text } = Typography;

type MainState = 'INIT' | 'PENDING' | 'TO_BE_VERIFY' | 'SUCCESS' | 'FAIL';
type OrderRole = 'MAIN_ORDER' | 'SUB_ORDER';
type PageKey = 'capability' | 'party' | 'external-internal' | 'internal-external' | 'institution' | 'chain' | 'asset-route' | 'requery' | 'runtime-route-matching' | 'runtime-flow-groups' | 'service-channel';
type DetailView = { type: 'event'; record: ExternalRecord } | { type: 'approval'; record: ExternalRecord; approval?: ExternalApprovalRequest };
type Source = 'httpCall' | 'Route Matching';
type ResponseCodeType = 'ALL' | 'Include' | 'Exclude';

const pageKeyFromPath = (pathname: string): PageKey => {
  const normalizedPath = pathname.toLowerCase();
  if (normalizedPath.includes('/channel-info/party')) return 'party';
  if (normalizedPath.includes('/channel-info/asset-route')) return 'asset-route';
  if (normalizedPath.includes('/channel-info/chain')) return 'chain';
  if (normalizedPath.includes('/channel-info/institution')) return 'institution';
  if (normalizedPath.includes('/channel-info/service-channel')) return 'service-channel';
  if (
    normalizedPath.includes('/channel-info/runtime-control/route-matching')
    || normalizedPath.includes('/channel-info/runtime-control/route-matchina')
  ) return 'runtime-route-matching';
  if (normalizedPath.includes('/channel-info/runtime-control/flow-groups')) return 'runtime-flow-groups';
  return 'capability';
};

interface PathCapability {
  path: string;
  source: Source;
  bt: string;
  ability?: string;
  flowGroups: string[];
}

interface ExternalRecord {
  id: string;
  path: string;
  source: Source;
  bt: string;
  ability: string;
  channelResponseCode: string;
  orderRole?: OrderRole;
  channelDescription: string;
  subState: string;
  mainState: MainState;
  responseCode: string;
}

interface ExternalApprovalRequest {
  id: string;
  recordId: string;
  description: string;
  subState: string;
  mainState: MainState;
  responseCode?: string;
  reason: string;
  operator: string;
  operationTime: string;
  approvalStatus: 'Approved' | 'Rejected' | 'In Progress';
}

interface EventOperation {
  id: string;
  recordId: string;
  eventType: 'Closing Order' | 'Approval';
  pendingDuration?: number;
  approvalRecordName?: string;
  operator: string;
  operateTime: string;
  enabled: boolean;
}

interface InternalRecord {
  id: string;
  path: string;
  bt: string;
  ability: string;
  subState: string;
  mainState: MainState;
  responseCode: string;
  description: string;
  channelStatus?: string;
  channelResponseCode?: string;
  channelResponseMessage?: string;
}

interface RequeryStrategy {
  id: string;
  bt: string;
  ability: string;
  action: string;
  strategyName: string;
  orderRole?: OrderRole;
  frequency: number;
  durationMin: number;
  durationMax: number;
  subState: string;
  mainState: MainState;
  type: ResponseCodeType;
  responseCodes: string[];
  requeryFlow: string;
  triggerSubState: string;
  operator: string;
  operationTime: string;
  enabled: boolean;
}

interface RuntimeHistoryTarget {
  kind: 'Route Matching' | 'Flow Groups';
  title: string;
  targetId?: string;
  context: Array<{ label: string; value: string | number }>;
  weight: number;
  enabled: boolean;
}

type RuntimeConfigTarget = { kind: 'matching'; endpoint: InboundEndpoint } | { kind: 'group'; ability: ConfigAbility };
type RuntimeDetailView =
  | { kind: 'route-matching'; endpoint: InboundEndpoint; version: CapabilityDecisionVersion }
  | { kind: 'flow-group'; ability: ConfigAbility; group: FlowGroupVersion }
  | { kind: 'flow-canvas'; ability: ConfigAbility; group: FlowGroupVersion; flowId: string };

interface RuntimeDraftItem {
  enabled: boolean;
  weight: number;
}

interface RuntimeApproval {
  id: string;
  kind: 'matching' | 'group';
  targetId: string;
  reason: string;
  operator: string;
  operationTime: string;
  approvalStatus: 'In Progress' | 'Approved' | 'Rejected' | 'Applied';
  changeType: 'status' | 'weight';
  changes: Array<{ id: string; enabled: boolean; weight: number }>;
}

interface RuntimeComponentDetail {
  title: string;
  componentCode: string;
  source: 'route-matching' | 'flow';
  data: Record<string, unknown>;
  endpointPath?: string;
  pathVariables?: string[];
  requestFields?: CapabilityDecisionVersion['requestFields'];
  orderMatchFields?: OrderMatchFields;
  conditionBranches?: Array<{ name: string; target: string; summary: string }>;
  endCurrentFlow?: boolean;
}

type RuntimeNodeCard = Omit<RuntimeComponentDetail, 'source'> & {
  id: string;
  source: RuntimeComponentDetail['source'];
  subtitle?: string;
};

const pathCapabilities: PathCapability[] = [
  { path: '/api/msg/v2/sendMsg', source: 'httpCall', bt: 'SMS', ability: 'SINGLE_MESSAGE', flowGroups: ['EVEXIN / Group 526 / SMS_SINGLE_MESSAGE_TRANSACTION'] },
  { path: '/api/msg/v2/sendMsg', source: 'httpCall', bt: 'SMS', ability: 'BULK_MESSAGE', flowGroups: ['EVEXIN / Group 528 / SMS_BULK_MESSAGE_TRANSACTION'] },
  { path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'SINGLE_MESSAGE', flowGroups: ['EVEXIN / Route Matching / SMS Status Callback'] },
  { path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'BULK_MESSAGE', flowGroups: ['EVEXIN / Route Matching / SMS Status Callback'] },
  { path: '/test/path', source: 'httpCall', bt: 'WALLET_DEBIT', ability: 'TRANSFER', flowGroups: ['Group 1 / Flow 1', 'Group 1 / Flow 2'] },
  { path: '/test/path', source: 'httpCall', bt: 'SETTLEMENT_ACCOUNT', ability: 'BALANCE_QUERY', flowGroups: ['Group 2 / Flow 3'] },
  { path: '/callback/payment', source: 'Route Matching', bt: 'FUND_NOTIFICATION', ability: 'PAYMENT_NOTIFY', flowGroups: ['Route Matching / Payment Callback'] },
  { path: '/callback/financial-resource', source: 'Route Matching', bt: 'FUND_NOTIFICATION', ability: 'BILL_QUERY_NOTIFY', flowGroups: ['Route Matching / Resource Callback'] },
];

const subStates: Array<{ value: string; mainState: MainState }> = [
  { value: 'SUBMITTED', mainState: 'PENDING' },
  { value: 'DELIVERED', mainState: 'SUCCESS' },
  { value: 'FAILED', mainState: 'FAIL' },
  { value: 'PAYMENT_PENDING_WAIT_CALLBACK', mainState: 'PENDING' },
  { value: 'PAYMENT_PENDING_WAIT_REQUERY', mainState: 'PENDING' },
  { value: 'PAYMENT_SUCCESS', mainState: 'SUCCESS' },
  { value: 'PAYMENT_FAILED_BY_CHANNEL', mainState: 'FAIL' },
  { value: 'BALANCE_QUERY_SUCCESS', mainState: 'SUCCESS' },
  { value: 'BALANCE_QUERY_FAILED', mainState: 'FAIL' },
  { value: 'BILL_QUERY_SUCCESS', mainState: 'SUCCESS' },
  { value: 'BILL_QUERY_FAILED', mainState: 'FAIL' },
];

const responseCodesByState: Record<MainState, Array<{ label: string; value: string }>> = {
  INIT: [{ label: '61000000 - Initialized', value: '61000000' }],
  PENDING: [
    { label: '61000004 - Transaction in progress', value: '61000004' },
    { label: '61000003 - Pending', value: '61000003' },
    { label: '61000016 - Channel exception: Retrying', value: '61000016' },
    { label: '62000006 - Request timeout, re-query pending', value: '62000006' },
  ],
  TO_BE_VERIFY: [{ label: '61000004 - To be verified', value: '61000004' }],
  SUCCESS: [{ label: '61000001 - Success', value: '61000001' }],
  FAIL: [
    { label: '61000002 - Failure due to unknown reasons', value: '61000002' },
    { label: '65000003 - The requested phone number is invalid', value: '65000003' },
    { label: '62000001 - Internal processing error', value: '62000001' },
    { label: '63000036 - Bill found, no outstanding payment', value: '63000036' },
    { label: '63000009 - Bill not found', value: '63000009' },
  ],
};

const initialExternalRecords: ExternalRecord[] = [
  { id: 'evexin-bulk-main-pending', path: '/api/msg/v2/sendMsg', source: 'httpCall', bt: 'SMS', ability: 'BULK_MESSAGE', orderRole: 'MAIN_ORDER', channelResponseCode: '200#0000#PENDING', channelDescription: 'Batch accepted; update the gateway main order only', subState: '', mainState: 'PENDING', responseCode: '61000004' },
  { id: 'evexin-bulk-main-invalid-recipient', path: '/api/msg/v2/sendMsg', source: 'httpCall', bt: 'SMS', ability: 'BULK_MESSAGE', orderRole: 'MAIN_ORDER', channelResponseCode: '200#6001008#FAILED', channelDescription: 'Batch rejected because the recipient list is invalid', subState: '', mainState: 'FAIL', responseCode: '65000003' },
  { id: 'evexin-bulk-main-channel-failure', path: '/api/msg/v2/sendMsg', source: 'httpCall', bt: 'SMS', ability: 'BULK_MESSAGE', orderRole: 'MAIN_ORDER', channelResponseCode: '500#9999#FAILED', channelDescription: 'Batch request failed at the channel', subState: '', mainState: 'FAIL', responseCode: '61000002' },
  { id: 'evexin-bulk-sub-pending', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'BULK_MESSAGE', orderRole: 'SUB_ORDER', channelResponseCode: 'PENDING', channelDescription: 'Recipient message is processing; locate sub-order by body.to', subState: 'SUBMITTED', mainState: 'PENDING', responseCode: '61000004' },
  { id: 'evexin-bulk-sub-delivered', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'BULK_MESSAGE', orderRole: 'SUB_ORDER', channelResponseCode: 'DELIVERED', channelDescription: 'Recipient message delivered', subState: 'DELIVERED', mainState: 'SUCCESS', responseCode: '61000001' },
  { id: 'evexin-bulk-sub-undelivered', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'BULK_MESSAGE', orderRole: 'SUB_ORDER', channelResponseCode: 'UNDELIVERED', channelDescription: 'Recipient message could not be delivered', subState: 'FAILED', mainState: 'FAIL', responseCode: '61000002' },
  { id: 'evexin-bulk-sub-rejected', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'BULK_MESSAGE', orderRole: 'SUB_ORDER', channelResponseCode: 'REJECT', channelDescription: 'Recipient rejected the message', subState: 'FAILED', mainState: 'FAIL', responseCode: '61000002' },
  { id: 'evexin-bulk-sub-failed', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'BULK_MESSAGE', orderRole: 'SUB_ORDER', channelResponseCode: 'FAILED', channelDescription: 'Recipient message failed', subState: 'FAILED', mainState: 'FAIL', responseCode: '61000002' },
  { id: 'evexin-bulk-sub-expired', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'BULK_MESSAGE', orderRole: 'SUB_ORDER', channelResponseCode: 'EXPIRE', channelDescription: 'Recipient message expired before delivery', subState: 'FAILED', mainState: 'FAIL', responseCode: '61000002' },
  { id: 'evexin-send-pending', path: '/api/msg/v2/sendMsg', source: 'httpCall', bt: 'SMS', ability: 'SINGLE_MESSAGE', channelResponseCode: '200#0000#PENDING', channelDescription: 'success', subState: 'SUBMITTED', mainState: 'PENDING', responseCode: '61000004' },
  { id: 'evexin-send-failed-status', path: '/api/msg/v2/sendMsg', source: 'httpCall', bt: 'SMS', ability: 'SINGLE_MESSAGE', channelResponseCode: '200#0000#FAILED', channelDescription: 'success', subState: 'FAILED', mainState: 'FAIL', responseCode: '61000002' },
  { id: 'evexin-send-failed-code', path: '/api/msg/v2/sendMsg', source: 'httpCall', bt: 'SMS', ability: 'SINGLE_MESSAGE', channelResponseCode: '200#9999#', channelDescription: 'failed', subState: 'FAILED', mainState: 'FAIL', responseCode: '61000002' },
  { id: 'evexin-send-invalid-phone', path: '/api/msg/v2/sendMsg', source: 'httpCall', bt: 'SMS', ability: 'SINGLE_MESSAGE', channelResponseCode: '200#6001008#', channelDescription: 'failed', subState: 'FAILED', mainState: 'FAIL', responseCode: '65000003' },
  { id: 'evexin-callback-pending', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'SINGLE_MESSAGE', channelResponseCode: 'PENDING', channelDescription: '处理中', subState: 'SUBMITTED', mainState: 'PENDING', responseCode: '61000004' },
  { id: 'evexin-callback-delivered', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'SINGLE_MESSAGE', channelResponseCode: 'DELIVERED', channelDescription: '已送达', subState: 'DELIVERED', mainState: 'SUCCESS', responseCode: '61000001' },
  { id: 'evexin-callback-undelivered', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'SINGLE_MESSAGE', channelResponseCode: 'UNDELIVERED', channelDescription: '未送达', subState: 'FAILED', mainState: 'FAIL', responseCode: '61000002' },
  { id: 'evexin-callback-reject', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'SINGLE_MESSAGE', channelResponseCode: 'REJECT', channelDescription: '拒绝接收', subState: 'FAILED', mainState: 'FAIL', responseCode: '61000002' },
  { id: 'evexin-callback-failed', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'SINGLE_MESSAGE', channelResponseCode: 'FAILED', channelDescription: '失败', subState: 'FAILED', mainState: 'FAIL', responseCode: '61000002' },
  { id: 'evexin-callback-expire', path: '/callback/evexin/sms/status', source: 'Route Matching', bt: 'SMS', ability: 'SINGLE_MESSAGE', channelResponseCode: 'EXPIRE', channelDescription: '过期', subState: 'FAILED', mainState: 'FAIL', responseCode: '61000002' },
  { id: 'ext-1', path: '/test/path', source: 'httpCall', bt: 'SETTLEMENT_ACCOUNT', ability: 'BALANCE_QUERY', channelResponseCode: '200#', channelDescription: 'SUCCESS', subState: 'BALANCE_QUERY_SUCCESS', mainState: 'SUCCESS', responseCode: '61000001' },
  { id: 'ext-2', path: '/test/path', source: 'httpCall', bt: 'SETTLEMENT_ACCOUNT', ability: 'BALANCE_QUERY', channelResponseCode: '400#INTERNAL_PROCESSING_ERROR', channelDescription: 'INTERNAL_PROCESSING_ERROR', subState: 'BALANCE_QUERY_FAILED', mainState: 'FAIL', responseCode: '62000001' },
  { id: 'ext-3', path: '/test/path', source: 'httpCall', bt: 'WALLET_DEBIT', ability: 'TRANSFER', channelResponseCode: '202#PROCESSING', channelDescription: 'PROCESSING', subState: 'PAYMENT_PENDING_WAIT_CALLBACK', mainState: 'PENDING', responseCode: '61000003' },
  { id: 'ext-4', path: '/callback/payment', source: 'Route Matching', bt: 'FUND_NOTIFICATION', ability: 'PAYMENT_NOTIFY', channelResponseCode: 'SUCCESS', channelDescription: 'Callback success notification', subState: 'PAYMENT_SUCCESS', mainState: 'SUCCESS', responseCode: '61000001' },
];

const isEvexinCapability = (item: PathCapability) => item.path.startsWith('/api/msg/v2/') || item.path.startsWith('/callback/evexin/');
const externalRecordsForChannel = (channelCode: string) => initialExternalRecords.filter((item) => channelCode === 'EVEXIN' ? item.id.startsWith('evexin-') : !item.id.startsWith('evexin-'));

const initialInternalRecords: InternalRecord[] = [
  { id: 'int-1', path: '/callback/financial-resource', bt: 'FUND_NOTIFICATION', ability: 'BILL_QUERY_NOTIFY', subState: 'BILL_QUERY_SUCCESS', mainState: 'SUCCESS', responseCode: '61000001', description: 'Unpaid bill found', channelResponseCode: '101', channelResponseMessage: 'Unpaid bill found' },
  { id: 'int-2', path: '/callback/financial-resource', bt: 'FUND_NOTIFICATION', ability: 'BILL_QUERY_NOTIFY', subState: 'BILL_QUERY_FAILED', mainState: 'FAIL', responseCode: '63000036', description: 'Bill found, but no outstanding payment', channelResponseCode: '102', channelResponseMessage: 'Bill found, but no outstanding payment' },
  { id: 'int-3', path: '/callback/payment', bt: 'FUND_NOTIFICATION', ability: 'PAYMENT_NOTIFY', subState: 'PAYMENT_PENDING_WAIT_CALLBACK', mainState: 'PENDING', responseCode: '61000003', description: 'Pending', channelStatus: 'PENDING', channelResponseCode: 'PENDING', channelResponseMessage: 'Pending' },
];

const initialEventOperations: EventOperation[] = [
  { id: 'evt-1', recordId: 'ext-3', eventType: 'Closing Order', pendingDuration: 300, approvalRecordName: 'closing-order-approval.pdf', operator: 'admin', operateTime: '2026-07-07 15:31:22', enabled: true },
];

const initialRequeryStrategies: RequeryStrategy[] = [
  {
    id: 'rq-1',
    bt: 'WALLET_DEBIT',
    ability: 'TRANSFER',
    action: 'TRANSACTION',
    strategyName: 'REQUERY STRATEGY',
    frequency: 6,
    durationMin: 5,
    durationMax: 3600,
    subState: 'PAYMENT_PENDING_WAIT_CALLBACK',
    mainState: 'PENDING',
    type: 'ALL',
    responseCodes: [],
    requeryFlow: 'Wallet Debit Requery Flow',
    triggerSubState: 'PAYMENT_PENDING_WAIT_CALLBACK',
    operator: 'gufengrong',
    operationTime: '2026-03-19 15:05:25',
    enabled: true,
  },
  {
    id: 'rq-2',
    bt: 'WALLET_DEBIT',
    ability: 'TRANSFER',
    action: 'VERIFY',
    strategyName: 'VERIFY OTP REQUERY',
    frequency: 60,
    durationMin: 3601,
    durationMax: 14400,
    subState: 'PAYMENT_PENDING_WAIT_REQUERY',
    mainState: 'PENDING',
    type: 'Include',
    responseCodes: ['61000003', '62000006'],
    requeryFlow: 'Wallet Debit Verify Requery Flow',
    triggerSubState: 'PAYMENT_PENDING_WAIT_REQUERY',
    operator: 'gufengrong',
    operationTime: '2026-03-19 15:04:52',
    enabled: false,
  },
];

const fileRows = [
  { id: 'file-1', fileName: 'response_code_mapping_20260706.xlsx', type: 'Upload', operator: 'Amina Yusuf', operationTime: '2026-07-06 16:22:18' },
  { id: 'file-2', fileName: 'response_code_export_20260706.xlsx', type: 'Download', operator: 'admin', operationTime: '2026-07-06 16:40:02' },
];

function unique<T>(items: T[]) {
  return Array.from(new Set(items));
}

function businessTypesForEndpoint(endpoint: InboundEndpoint) {
  return unique([
    ...(endpoint.businessTypes ?? []),
    ...(endpoint.businessType ? [endpoint.businessType] : []),
    ...endpoint.rules.map((rule) => rule.bt),
    ...endpoint.versions.flatMap((version) => version.rules.map((rule) => rule.bt)),
  ].filter(Boolean));
}

function mainStateForSubState(subState?: string): MainState | undefined {
  return subStates.find((item) => item.value === subState)?.mainState;
}

function subStatesForCapability(_channelCode: string, bt?: string, ability?: string) {
  if (!bt || !ability) return [];
  if (isLegacyNoStateMachineCapability(bt, ability)) {
    return [];
  }
  if (bt === 'SETTLEMENT_ACCOUNT' && ability === 'BALANCE_QUERY') {
    return subStates.filter((item) => item.value.startsWith('BALANCE_QUERY_'));
  }
  if (bt === 'FUND_NOTIFICATION' && ability === 'BILL_QUERY_NOTIFY') {
    return subStates.filter((item) => item.value.startsWith('BILL_QUERY_'));
  }
  if (bt === 'FUND_NOTIFICATION' && ability === 'PAYMENT_NOTIFY') {
    return subStates.filter((item) => item.value.startsWith('PAYMENT_'));
  }
  if (bt === 'SMS' && ['SINGLE_MESSAGE', 'BULK_MESSAGE'].includes(ability)) {
    return subStates.filter((item) => ['SUBMITTED', 'DELIVERED', 'FAILED'].includes(item.value));
  }
  return subStates;
}

function endpointOptionsFrom(items: PathCapability[]) {
  const outbound = unique(items.filter((item) => item.source === 'httpCall').map((item) => item.path))
    .map((path) => ({ label: path, value: path }));
  const inbound = unique(items.filter((item) => item.source === 'Route Matching').map((item) => item.path))
    .map((path) => ({ label: path, value: path }));
  return [
    { label: 'Outbound Endpoints [httpCall]', options: outbound },
    { label: 'Inbound Endpoints [Route Matching]', options: inbound },
  ].filter((group) => group.options.length > 0);
}

function mainStateColor(value: MainState) {
  if (value === 'SUCCESS') return 'green';
  if (value === 'FAIL') return 'red';
  if (value === 'PENDING') return 'gold';
  if (value === 'TO_BE_VERIFY') return 'purple';
  return 'default';
}

function orderRoleTag(orderRole?: OrderRole) {
  if (!orderRole) return null;
  return <Tag color={orderRole === 'MAIN_ORDER' ? 'blue' : 'green'} style={{ marginInlineEnd: 0 }}>{orderRole}</Tag>;
}

function isLegacyNoStateMachineCapability(bt?: string, ability?: string) {
  return bt === 'SETTLEMENT_ACCOUNT' && ability === 'BALANCE_QUERY';
}

function valueOptions(values: string[]) {
  return values.map((value) => ({ label: value, value }));
}

function fallbackRequeryFlowName(bt: string, ability: string, action: string) {
  return `${bt} ${ability} ${action} Requery Flow`.replaceAll('_', ' ');
}

export default function ChannelInfoPage() {
  const { channelCode = 'MTN_UG' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [pageKey, setPageKey] = useState<PageKey>(() => pageKeyFromPath(location.pathname));
  const [channelMenuOpen, setChannelMenuOpen] = useState(true);
  const initialQuery = new URLSearchParams(location.search);
  const demoCloud = initialQuery.get('cloud') || 'ALIYUN';
  const demoEnv = initialQuery.get('env') || 'DAILY';
  const initialScope = channelCode === 'ROUTING_DEMO' && ['ALIYUN','ONELOOP_INFRA'].includes(demoCloud) && ['DAILY','PROD'].includes(demoEnv) ? { cloud:demoCloud,env:demoEnv } : null;
  const [cloud, setCloud] = useState<string | undefined>(initialScope?.cloud);
  const [env, setEnv] = useState<string | undefined>(initialScope?.env);
  const [applied, setApplied] = useState<{ cloud: string; env: string } | null>(initialScope);
  const [externalRecords, setExternalRecords] = useState<ExternalRecord[]>(() => externalRecordsForChannel(channelCode));
  const [internalRecords, setInternalRecords] = useState<InternalRecord[]>(initialInternalRecords);
  const [eventOperations, setEventOperations] = useState<EventOperation[]>(initialEventOperations);
  const [editingEvent, setEditingEvent] = useState<EventOperation | null>(null);
  const [detailView, setDetailView] = useState<DetailView | null>(null);
  const [requeryStrategies, setRequeryStrategies] = useState<RequeryStrategy[]>(initialRequeryStrategies);
  const [createOpen, setCreateOpen] = useState(false);
  const [requeryOpen, setRequeryOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [fileListOpen, setFileListOpen] = useState(false);
  const [externalHistory, setExternalHistory] = useState<ExternalRecord | null>(null);
  const [internalHistory, setInternalHistory] = useState<InternalRecord | null>(null);
  const [editingExternal, setEditingExternal] = useState<ExternalRecord | null>(null);
  const [editingInternal, setEditingInternal] = useState<InternalRecord | null>(null);
  const [editingRequery, setEditingRequery] = useState<RequeryStrategy | null>(null);
  const [subStateLocked, setSubStateLocked] = useState(false);
  const [previewStateMachine, setPreviewStateMachine] = useState<string | null>(null);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [pendingExternalValues, setPendingExternalValues] = useState<{
    description: string;
    subState: string;
    mainState: MainState;
    responseCode?: string;
  } | null>(null);
  const [approvalRequests, setApprovalRequests] = useState<ExternalApprovalRequest[]>([]);
  const [runtimeHistory, setRuntimeHistory] = useState<RuntimeHistoryTarget | null>(null);
  const [matchingWeights, setMatchingWeights] = useState<Record<string, number>>({});
  const [groupWeights, setGroupWeights] = useState<Record<string, number>>({});
  const [matchingSwitches, setMatchingSwitches] = useState<Record<string, boolean>>({});
  const [groupSwitches, setGroupSwitches] = useState<Record<string, boolean>>({});
  const [expandedRouteMatchingRows, setExpandedRouteMatchingRows] = useState<string[]>([]);
  const [expandedFlowGroupRows, setExpandedFlowGroupRows] = useState<string[]>([]);
  const [runtimeConfigTarget, setRuntimeConfigTarget] = useState<RuntimeConfigTarget | null>(null);
  const [runtimeDraft, setRuntimeDraft] = useState<Record<string, RuntimeDraftItem>>({});
  const [pendingRuntimeDraft, setPendingRuntimeDraft] = useState<{ target: RuntimeConfigTarget; draft: Record<string, RuntimeDraftItem> } | null>(null);
  const [pendingGroupToggle, setPendingGroupToggle] = useState<{ ability: ConfigAbility; group: FlowGroupVersion; enabled: boolean } | null>(null);
  const [pendingMatchingToggle, setPendingMatchingToggle] = useState<{ endpoint: InboundEndpoint; version: CapabilityDecisionVersion; enabled: boolean } | null>(null);
  const [runtimeApprovalOpen, setRuntimeApprovalOpen] = useState(false);
  const [runtimeApprovals, setRuntimeApprovals] = useState<RuntimeApproval[]>([]);
  const [runtimeDetailView, setRuntimeDetailView] = useState<RuntimeDetailView | null>(null);
  const [runtimeComponentDetail, setRuntimeComponentDetail] = useState<RuntimeComponentDetail | null>(null);
  const [serviceChannelDetailCode, setServiceChannelDetailCode] = useState<string | null>(null);
  const [selectedRequeryBt, setSelectedRequeryBt] = useState('WALLET_DEBIT');
  const [selectedRequeryAbility, setSelectedRequeryAbility] = useState('TRANSFER');
  const [selectedRequeryAction, setSelectedRequeryAction] = useState('TRANSACTION');
  const [form] = Form.useForm();
  const [searchForm] = Form.useForm();
  const [bulkForm] = Form.useForm();
  const [eventForm] = Form.useForm<{ eventType: EventOperation['eventType']; pendingDuration?: number; approvalRecords?: Array<{ name?: string }> }>();
  const [approvalForm] = Form.useForm<{ reason: string }>();
  const [requeryForm] = Form.useForm();
  const [runtimeApprovalForm] = Form.useForm<{ reason: string }>();
  const endpointsByChannel = useMatchCapabilityStore((state) => state.endpointsByChannel);
  const abilitiesByChannel = useConfigIntegrationStore((state) => state.abilitiesByChannel);
  const selectedPath = Form.useWatch('path', form);
  const selectedBt = Form.useWatch('bt', form);
  const selectedAbility = Form.useWatch('ability', form);
  const selectedOrderRole = Form.useWatch('orderRole', form) as OrderRole | undefined;
  const selectedSubState = Form.useWatch('subState', form);
  const selectedMainState = Form.useWatch('mainState', form);
  const searchEndpoint = Form.useWatch('endpoint', searchForm);
  const searchBt = Form.useWatch('bt', searchForm);
  const searchAbility = Form.useWatch('ability', searchForm);
  const searchOrderRole = Form.useWatch('orderRole', searchForm) as OrderRole | undefined;
  const bulkEndpoint = Form.useWatch('endpoint', bulkForm);
  const bulkBt = Form.useWatch('bt', bulkForm);
  const bulkAbility = Form.useWatch('ability', bulkForm);
  const selectedRequerySubState = Form.useWatch('subState', requeryForm);
  const selectedEventType = Form.useWatch('eventType', eventForm);
  const selectedRequeryMainState = Form.useWatch('mainState', requeryForm);
  const selectedRequeryType = Form.useWatch('type', requeryForm);
  const requerySubOrderMode = Boolean(selectedRequeryBt && selectedRequeryAbility
    && isSubOrderModeEnabled(selectedRequeryBt, selectedRequeryAbility));
  const selectedSubOrderMode = pageKey === 'external-internal'
    && Boolean(selectedBt && selectedAbility && isSubOrderModeEnabled(selectedBt, selectedAbility));
  const selectedMainOrderMapping = selectedSubOrderMode && selectedOrderRole === 'MAIN_ORDER';
  const selectedSubOrderMapping = selectedSubOrderMode && selectedOrderRole === 'SUB_ORDER';
  const searchSubOrderMode = pageKey === 'external-internal'
    && Boolean(searchBt && searchAbility && isSubOrderModeEnabled(searchBt, searchAbility));
  const bulkSubOrderMode = pageKey === 'external-internal'
    && Boolean(bulkBt && bulkAbility && isSubOrderModeEnabled(bulkBt, bulkAbility));
  const currentMainState: MainState | undefined = pageKey === 'internal-external'
    ? selectedMainState as MainState | undefined
    : selectedMainOrderMapping || isLegacyNoStateMachineCapability(selectedBt, selectedAbility)
      ? selectedMainState as MainState | undefined
      : mainStateForSubState(selectedSubState);
  const currentRequeryMainState: MainState | undefined = isLegacyNoStateMachineCapability(selectedRequeryBt, selectedRequeryAbility) ? selectedRequeryMainState as MainState | undefined : mainStateForSubState(selectedRequerySubState);
  const isExternal = pageKey === 'external-internal';
  const isInternal = pageKey === 'internal-external';
  const isCapability = pageKey === 'capability';
  const isParty = pageKey === 'party';
  const capabilityFeatureParams = new URLSearchParams(location.search);
  const isCapabilityFeatures = isCapability && Boolean(capabilityFeatureParams.get('featureBt') && capabilityFeatureParams.get('featureAbility'));
  const isChain = pageKey === 'chain';
  const isAssetRoute = pageKey === 'asset-route';
  const isInstitution = pageKey === 'institution';
  const isRequery = pageKey === 'requery';
  const isRuntimeRouteMatching = pageKey === 'runtime-route-matching';
  const isRuntimeFlowGroups = pageKey === 'runtime-flow-groups';
  const isServiceChannel = pageKey === 'service-channel';

  useEffect(() => {
    const nextPageKey = pageKeyFromPath(location.pathname);
    setPageKey(nextPageKey);
  }, [location.pathname]);

  useEffect(() => {
    setExternalRecords(externalRecordsForChannel(channelCode));
  }, [channelCode]);

  const channelPathCapabilities = useMemo(
    () => pathCapabilities.filter((item) => channelCode === 'EVEXIN' ? isEvexinCapability(item) : !isEvexinCapability(item)),
    [channelCode],
  );
  const channelInternalPathCapabilities = useMemo(() => channelPathCapabilities.filter((item) => item.source === 'Route Matching'), [channelPathCapabilities]);
  const externalEndpointOptions = useMemo(() => endpointOptionsFrom(channelPathCapabilities), [channelPathCapabilities]);
  const internalEndpointOptions = useMemo(() => endpointOptionsFrom(channelInternalPathCapabilities), [channelInternalPathCapabilities]);
  const routeMatchingEndpoints = useMemo(() => endpointsByChannel[channelCode] ?? [], [channelCode, endpointsByChannel]);
  const flowGroupAbilities = useMemo(() => abilitiesByChannel[channelCode] ?? [], [abilitiesByChannel, channelCode]);
  const externalBtOptions = useMemo(() => unique(channelPathCapabilities.filter((item) => item.path === selectedPath).map((item) => item.bt)).map((value) => ({ label: value, value })), [channelPathCapabilities, selectedPath]);
  const externalAbilityOptions = useMemo(() => unique(channelPathCapabilities.filter((item) => item.path === selectedPath && item.bt === selectedBt).map((item) => item.ability).filter(Boolean)).map((value) => ({ label: value, value })), [channelPathCapabilities, selectedBt, selectedPath]);
  const internalBtOptions = useMemo(() => unique(channelInternalPathCapabilities.filter((item) => item.path === selectedPath).map((item) => item.bt)).map((value) => ({ label: value, value })), [channelInternalPathCapabilities, selectedPath]);
  const internalAbilityOptions = useMemo(() => unique(channelInternalPathCapabilities.filter((item) => item.path === selectedPath && item.bt === selectedBt).map((item) => item.ability).filter(Boolean)).map((value) => ({ label: value, value })), [channelInternalPathCapabilities, selectedBt, selectedPath]);
  const searchBtOptions = useMemo(() => unique((isExternal ? channelPathCapabilities : channelInternalPathCapabilities).filter((item) => item.path === searchEndpoint).map((item) => item.bt)).map((value) => ({ label: value, value })), [channelInternalPathCapabilities, channelPathCapabilities, isExternal, searchEndpoint]);
  const searchAbilityOptions = useMemo(() => unique((isExternal ? channelPathCapabilities : channelInternalPathCapabilities).filter((item) => item.path === searchEndpoint && item.bt === searchBt).map((item) => item.ability).filter(Boolean)).map((value) => ({ label: value, value })), [channelInternalPathCapabilities, channelPathCapabilities, isExternal, searchBt, searchEndpoint]);
  const searchSubStateOptions = useMemo(() => subStatesForCapability(channelCode ?? '', searchBt, searchAbility).map((item) => ({ label: item.value, value: item.value })), [channelCode, searchAbility, searchBt]);
  const bulkBtOptions = useMemo(() => unique((isExternal ? channelPathCapabilities : channelInternalPathCapabilities).filter((item) => item.path === bulkEndpoint).map((item) => item.bt)).map((value) => ({ label: value, value })), [bulkEndpoint, channelInternalPathCapabilities, channelPathCapabilities, isExternal]);
  const bulkAbilityOptions = useMemo(() => unique((isExternal ? channelPathCapabilities : channelInternalPathCapabilities).filter((item) => item.path === bulkEndpoint && item.bt === bulkBt).map((item) => item.ability).filter(Boolean)).map((value) => ({ label: value, value })), [bulkBt, bulkEndpoint, channelInternalPathCapabilities, channelPathCapabilities, isExternal]);
  const modalSubStateOptions = useMemo(() => subStatesForCapability(channelCode ?? '', selectedBt, selectedAbility)
    .filter((item) => pageKey !== 'internal-external' || !selectedMainState || item.mainState === selectedMainState)
    .map((item) => ({ label: item.value, value: item.value })), [channelCode, pageKey, selectedAbility, selectedBt, selectedMainState]);
  const requeryBtOptions = useMemo(() => {
    const fromGroups = flowGroupAbilities.map((item) => item.bt);
    const fromStrategies = requeryStrategies.map((item) => item.bt);
    return unique([...fromGroups, ...fromStrategies]);
  }, [flowGroupAbilities, requeryStrategies]);
  const requeryAbilityOptions = useMemo(() => {
    const fromGroups = flowGroupAbilities.filter((item) => item.bt === selectedRequeryBt).map((item) => item.ability);
    const fromStrategies = requeryStrategies.filter((item) => item.bt === selectedRequeryBt).map((item) => item.ability);
    return unique([...fromGroups, ...fromStrategies]);
  }, [flowGroupAbilities, requeryStrategies, selectedRequeryBt]);
  const selectedRequeryAbilityConfig = useMemo(
    () => flowGroupAbilities.find((item) => item.bt === selectedRequeryBt && item.ability === selectedRequeryAbility),
    [flowGroupAbilities, selectedRequeryAbility, selectedRequeryBt],
  );
  const requeryActionOptions = useMemo(() => {
    const fromGroups = selectedRequeryAbilityConfig?.actions ?? [];
    const fromStrategies = requeryStrategies.filter((item) => item.bt === selectedRequeryBt && item.ability === selectedRequeryAbility).map((item) => item.action);
    return unique([...fromGroups, ...fromStrategies]);
  }, [requeryStrategies, selectedRequeryAbility, selectedRequeryAbilityConfig, selectedRequeryBt]);
  const filteredRequeryStrategies = useMemo(
    () => requeryStrategies.filter((item) => item.bt === selectedRequeryBt && item.ability === selectedRequeryAbility && item.action === selectedRequeryAction),
    [requeryStrategies, selectedRequeryAbility, selectedRequeryAction, selectedRequeryBt],
  );
  const requerySubStateOptions = useMemo(
    () => subStatesForCapability(channelCode ?? '', selectedRequeryBt, selectedRequeryAbility)
      .filter((item) => item.mainState === 'PENDING')
      .map((item) => ({ label: item.value, value: item.value })),
    [channelCode, selectedRequeryAbility, selectedRequeryBt],
  );
  const stateMachineName = useMemo(() => {
    if (isLegacyNoStateMachineCapability(selectedBt, selectedAbility)) return NO_STATE_MACHINE;
    const linked = flowGroupAbilities.find((item) => item.bt === selectedBt && item.ability === selectedAbility)?.stateMachine;
    if (linked) return linked;
    return selectedBt && selectedAbility ? 'Default_Refund_StateMachine' : '';
  }, [flowGroupAbilities, selectedAbility, selectedBt]);
  const requeryStateMachineName = useMemo(() => {
    if (isLegacyNoStateMachineCapability(selectedRequeryBt, selectedRequeryAbility)) return NO_STATE_MACHINE;
    return selectedRequeryAbilityConfig?.stateMachine ?? (selectedRequeryBt && selectedRequeryAbility ? 'Default_Refund_StateMachine' : '');
  }, [selectedRequeryAbility, selectedRequeryAbilityConfig, selectedRequeryBt]);
  const subStateChanged = Boolean(editingExternal && !selectedMainOrderMapping && selectedSubState && selectedSubState !== editingExternal.subState);

  const resetForm = () => {
    form.resetFields();
    setEditingExternal(null);
    setEditingInternal(null);
    setSubStateLocked(false);
    setPendingExternalValues(null);
    setCreateOpen(false);
  };

  const resetRequeryForm = () => {
    requeryForm.resetFields();
    setEditingRequery(null);
    setRequeryOpen(false);
  };

  const openCreate = () => {
    form.resetFields();
    setEditingExternal(null);
    setEditingInternal(null);
    setSubStateLocked(false);
    setPendingExternalValues(null);
    setCreateOpen(true);
  };

  const openExternalConfig = (record: ExternalRecord) => {
    setEditingExternal(record);
    setEditingInternal(null);
    form.setFieldsValue(record);
    setSubStateLocked(true);
    setPendingExternalValues(null);
    setCreateOpen(true);
  };

  const openInternalConfig = (record: InternalRecord) => {
    setEditingInternal(record);
    setEditingExternal(null);
    form.setFieldsValue(record);
    setSubStateLocked(false);
    setPendingExternalValues(null);
    setCreateOpen(true);
  };

  const openRequeryCreate = () => {
    requeryForm.resetFields();
    requeryForm.setFieldsValue({ type: 'ALL', orderRole: 'MAIN_ORDER' });
    setEditingRequery(null);
    setRequeryOpen(true);
  };

  const openRequeryModify = (record: RequeryStrategy) => {
    setSelectedRequeryBt(record.bt);
    setSelectedRequeryAbility(record.ability);
    setSelectedRequeryAction(record.action);
    setEditingRequery(record);
    requeryForm.setFieldsValue({ ...record, orderRole: record.orderRole });
    setRequeryOpen(true);
  };

  const findRequeryFlowName = (action: string, subState: string) => {
    const groups = selectedRequeryAbilityConfig?.versions ?? [];
    const matchedFlow = groups
      .flatMap((group) => group.flows)
      .find((flow) => flow.triggerType === 'REQUERY_TRIGGERED'
        && (flow.contextActions ?? []).includes(action)
        && (flow.stateConditions ?? []).some((condition) => condition.field === 'subState' && condition.value === subState));
    return matchedFlow?.name ?? fallbackRequeryFlowName(selectedRequeryBt, selectedRequeryAbility, action);
  };

  const saveExternal = async () => {
    const values = await form.validateFields();
    const subOrderMode = isSubOrderModeEnabled(values.bt, values.ability);
    const orderRole = subOrderMode ? values.orderRole as OrderRole : undefined;
    const mainState = orderRole === 'MAIN_ORDER' || isLegacyNoStateMachineCapability(values.bt, values.ability)
      ? values.mainState as MainState | undefined
      : mainStateForSubState(values.subState);
    if (!mainState) return;
    const subState = orderRole === 'MAIN_ORDER' ? '' : values.subState ?? '';
    const conflictingMapping = externalRecords.find((item) =>
      item.id !== editingExternal?.id
      && item.path === values.path
      && item.bt === values.bt
      && item.ability === values.ability
      && item.channelResponseCode === values.channelResponseCode
      && (subOrderMode ? item.orderRole === orderRole : !item.orderRole),
    );
    if (conflictingMapping) {
      form.setFields([{ name: subOrderMode ? 'orderRole' : 'channelResponseCode', errors: ['The same Endpoint + BT + Ability + Order Role + Channel Response Code already exists'] }]);
      return;
    }
    const source = channelPathCapabilities.find((item) => item.path === values.path && item.bt === values.bt && item.ability === values.ability)?.source ?? 'httpCall';
    if (editingExternal) {
      if (applied?.env === 'PROD' && subState !== editingExternal.subState) {
        setPendingExternalValues({
          description: values.channelDescription,
          subState,
          mainState,
          responseCode: values.responseCode,
        });
        approvalForm.resetFields();
        setApprovalOpen(true);
        return;
      }
      setExternalRecords((prev) => prev.map((item) => item.id === editingExternal.id ? { ...item, channelDescription: values.channelDescription, subState, mainState, responseCode: values.responseCode } : item));
    } else {
      setExternalRecords((prev) => [{ id: `ext-${Date.now()}`, path: values.path, source, bt: values.bt, ability: values.ability, orderRole, channelResponseCode: values.channelResponseCode, channelDescription: values.channelDescription, subState, mainState, responseCode: values.responseCode }, ...prev]);
    }
    message.success('External->Internal mapping saved');
    resetForm();
  };

  const submitExternalApproval = async () => {
    if (!editingExternal || !pendingExternalValues) return;
    const values = await approvalForm.validateFields();
    setApprovalRequests((prev) => [{
      id: `approval-${Date.now()}`,
      recordId: editingExternal.id,
      ...pendingExternalValues,
      reason: values.reason,
      operator: 'admin',
      operationTime: '2026-07-07 17:10:00',
      approvalStatus: 'In Progress',
    }, ...prev]);
    setApprovalOpen(false);
    approvalForm.resetFields();
    message.success('Modification submitted for approval');
    resetForm();
  };

  const saveInternal = async () => {
    const values = await form.validateFields();
    const mainState = values.mainState as MainState | undefined;
    if (!mainState) return;
    const targetSubState = isLegacyNoStateMachineCapability(values.bt, values.ability) ? '' : values.subState ?? '';
    const conflictingMapping = internalRecords.find((item) =>
      item.id !== editingInternal?.id
      && item.path === values.path
      && item.bt === values.bt
      && item.ability === values.ability
      && item.mainState === mainState
      && item.responseCode === values.responseCode
      && item.subState !== targetSubState,
    );
    if (conflictingMapping) {
      form.setFields([{ name: 'subState', errors: ['The same Endpoint + BT + Ability + Main State + PP Code already maps to another sub-state'] }]);
      return;
    }
    if (editingInternal) {
      setInternalRecords((prev) => prev.map((item) => item.id === editingInternal.id ? { ...item, subState: targetSubState, mainState, responseCode: values.responseCode, description: values.description, channelResponseCode: values.channelResponseCode, channelStatus: values.channelStatus, channelResponseMessage: values.channelResponseMessage } : item));
    } else {
      setInternalRecords((prev) => [{ id: `int-${Date.now()}`, path: values.path, bt: values.bt, ability: values.ability, subState: targetSubState, mainState, responseCode: values.responseCode, description: values.description, channelResponseCode: values.channelResponseCode, channelStatus: values.channelStatus, channelResponseMessage: values.channelResponseMessage }, ...prev]);
    }
    message.success('Internal->External mapping saved');
    resetForm();
  };

  const openEventConfig = (event: EventOperation) => {
    setEditingEvent(event);
    eventForm.setFieldsValue({
      eventType: event.eventType,
      pendingDuration: event.pendingDuration,
      approvalRecords: event.approvalRecordName ? [{ name: event.approvalRecordName }] : [],
    });
  };

  const saveEventConfig = async () => {
    if (!editingEvent) return;
    const values = await eventForm.validateFields();
    setEventOperations((prev) => prev.map((item) => item.id === editingEvent.id ? {
      ...item,
      eventType: values.eventType,
      pendingDuration: values.eventType === 'Closing Order' ? values.pendingDuration : undefined,
      approvalRecordName: values.approvalRecords?.[0]?.name,
      operator: 'admin',
      operateTime: '2026-08-27 18:00:00',
    } : item));
    setEditingEvent(null);
    eventForm.resetFields();
    message.success('Event operation updated');
  };

  const renderApprovalStatus = (status: ExternalApprovalRequest['approvalStatus'] | '-') => {
    if (status === '-') return '-';
    const color = status === 'Approved' ? 'green' : status === 'Rejected' ? 'red' : 'gold';
    return <Tag color={color} style={{ cursor: 'pointer' }}>{status}</Tag>;
  };

  const saveRequery = async () => {
    const values = await requeryForm.validateFields();
    const mainState = isLegacyNoStateMachineCapability(selectedRequeryBt, selectedRequeryAbility) ? values.mainState : mainStateForSubState(values.subState);
    if (!mainState) return;
    const responseCodes = values.type === 'ALL' ? [] : values.responseCodes;
    const orderRole = requerySubOrderMode ? values.orderRole as OrderRole : undefined;
    const payload: RequeryStrategy = {
      id: editingRequery?.id ?? `rq-${Date.now()}`,
      bt: selectedRequeryBt,
      ability: selectedRequeryAbility,
      action: selectedRequeryAction,
      strategyName: values.strategyName,
      orderRole,
      frequency: values.frequency,
      durationMin: values.durationMin,
      durationMax: values.durationMax,
      subState: values.subState ?? '',
      mainState,
      type: values.type,
      responseCodes,
      requeryFlow: findRequeryFlowName(selectedRequeryAction, values.subState ?? ''),
      triggerSubState: values.subState ?? '',
      operator: editingRequery?.operator ?? 'admin',
      operationTime: '2026-07-07 10:42:00',
      enabled: editingRequery?.enabled ?? false,
    };
    setRequeryStrategies((prev) => editingRequery ? prev.map((item) => item.id === editingRequery.id ? payload : item) : [payload, ...prev]);
    message.success('Requery strategy saved');
    resetRequeryForm();
  };

  const validateRequeryDurationRules = () => {
    const { durationMin, durationMax } = requeryForm.getFieldsValue(['durationMin', 'durationMax']);
    if (durationMin == null || durationMax == null) return Promise.resolve();
    if (durationMin > durationMax) {
      return Promise.reject(new Error('Min duration must be less than or equal to max duration'));
    }
    const orderRole = requeryForm.getFieldValue('orderRole') as OrderRole | undefined;
    // Overlap uses half-open intervals [min, max): touching ranges like 0-1 and 1-2 do NOT overlap.
    const conflicting = requeryStrategies.find((item) =>
      item.id !== editingRequery?.id
      && item.bt === selectedRequeryBt
      && item.ability === selectedRequeryAbility
      && item.orderRole === orderRole
      && durationMin < item.durationMax
      && item.durationMin < durationMax);
    if (conflicting) {
      const roleSuffix = conflicting.orderRole ? ` (${conflicting.orderRole})` : '';
      return Promise.reject(new Error(`Duration overlaps with strategy "${conflicting.strategyName}"${roleSuffix} (${conflicting.durationMin}-${conflicting.durationMax}s) under the same BT + Ability and order role`));
    }
    return Promise.resolve();
  };

  const validateRequeryDurationMin = (_: unknown, value: number | undefined) => {
    if (value === undefined || value === null) return Promise.resolve();
    if (value < 2) {
      return Promise.reject(new Error('Min duration must be at least 2s'));
    }
    return validateRequeryDurationRules();
  };

  const validateRequeryDurationMax = (_: unknown, value: number | undefined) => {
    if (value === undefined || value === null) return Promise.resolve();
    return validateRequeryDurationRules();
  };

  const selectRequeryBt = (bt: string) => {
    const nextAbility = unique([
      ...flowGroupAbilities.filter((item) => item.bt === bt).map((item) => item.ability),
      ...requeryStrategies.filter((item) => item.bt === bt).map((item) => item.ability),
    ])[0];
    const nextAction = unique([
      ...(flowGroupAbilities.find((item) => item.bt === bt && item.ability === nextAbility)?.actions ?? []),
      ...requeryStrategies.filter((item) => item.bt === bt && item.ability === nextAbility).map((item) => item.action),
    ])[0];
    setSelectedRequeryBt(bt);
    setSelectedRequeryAbility(nextAbility ?? '');
    setSelectedRequeryAction(nextAction ?? '');
  };

  const selectRequeryAbility = (ability: string) => {
    const nextAction = unique([
      ...(flowGroupAbilities.find((item) => item.bt === selectedRequeryBt && item.ability === ability)?.actions ?? []),
      ...requeryStrategies.filter((item) => item.bt === selectedRequeryBt && item.ability === ability).map((item) => item.action),
    ])[0];
    setSelectedRequeryAbility(ability);
    setSelectedRequeryAction(nextAction ?? '');
  };

  const renderRequeryTabs = (items: string[], selected: string, onSelect: (value: string) => void) => (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 42, minHeight: 48, borderBottom: '1px solid #edf0f2' }}>
      {items.map((item) => {
        const active = item === selected;
        return (
          <button
            key={item}
            type="button"
            onClick={() => onSelect(item)}
            style={{
              appearance: 'none',
              background: 'transparent',
              border: 0,
              borderBottom: active ? '3px solid #722ed1' : '3px solid transparent',
              color: active ? '#722ed1' : '#2f3136',
              cursor: 'pointer',
              font: 'inherit',
              fontSize: 18,
              lineHeight: '46px',
              padding: '0 0 2px',
            }}
          >
            {item}
          </button>
        );
      })}
    </div>
  );

  const runtimeTargetRows = (target: RuntimeConfigTarget) => (
    target.kind === 'matching'
      ? target.endpoint.versions.map((version) => ({ id: version.id, label: version.id, version: version.version }))
      : target.ability.versions.map((group) => ({ id: String(group.groupId), label: `Group ${group.groupId}`, version: group.version }))
  );

  const runtimeTargetId = (target: RuntimeConfigTarget) => target.kind === 'matching' ? target.endpoint.id : `${target.ability.bt}-${target.ability.ability}`;

  const isMatchingEnabled = (version: CapabilityDecisionVersion) => matchingSwitches[version.id] ?? false;
  const isGroupEnabled = (group: FlowGroupVersion) => groupSwitches[String(group.groupId)] ?? false;

  const openMatchingRows = (endpoint: InboundEndpoint) => endpoint.versions
    .filter(isMatchingEnabled)
    .map((version) => ({ id: version.id, label: version.id, version: version.version }));

  const openGroupRows = (ability: ConfigAbility) => ability.versions
    .filter(isGroupEnabled)
    .map((group) => ({ id: String(group.groupId), label: `Group ${group.groupId}`, version: group.version }));

  const openRuntimeConfig = (target: RuntimeConfigTarget) => {
    const rows = target.kind === 'group' ? openGroupRows(target.ability) : openMatchingRows(target.endpoint);
    const draft = Object.fromEntries(rows.map((row) => {
      const enabled = true;
      const weight = target.kind === 'matching' ? matchingWeights[row.id] ?? 0 : groupWeights[row.id] ?? 0;
      return [row.id, { enabled, weight }];
    }));
    setRuntimeConfigTarget(target);
    setRuntimeDraft(draft);
  };

  const validateRuntimeDraft = (target: RuntimeConfigTarget, draft: Record<string, RuntimeDraftItem>) => {
    const rows = target.kind === 'group' ? openGroupRows(target.ability) : openMatchingRows(target.endpoint);
    const objectName = target.kind === 'group' ? 'Group' : 'Matching';
    const total = rows.reduce((sum, row) => sum + Number(draft[row.id]?.weight ?? 0), 0);
    if (rows.length === 0) return `No enabled ${objectName} is available for weight configuration.`;
    if (total !== 100) return `The weight sum of enabled ${objectName} records must be 100%.`;
    return null;
  };

  const applyRuntimeDraft = (target: RuntimeConfigTarget, draft: Record<string, RuntimeDraftItem>) => {
    const rows = runtimeTargetRows(target);
    if (target.kind === 'matching') {
      setMatchingWeights((prev) => ({ ...prev, ...Object.fromEntries(rows.map((row) => [row.id, draft[row.id]?.weight ?? 0])) }));
    } else {
      setGroupWeights((prev) => ({ ...prev, ...Object.fromEntries(rows.map((row) => [row.id, draft[row.id]?.weight ?? 0])) }));
    }
  };

  const recordRuntimeStatusChange = (kind: 'matching' | 'group', targetId: string, enabled: boolean, weight: number) => {
    setRuntimeApprovals((prev) => [{
      id: `runtime-change-${Date.now()}`,
      kind,
      targetId,
      reason: '-',
      operator: 'admin',
      operationTime: '2026-07-07 18:24:00',
      approvalStatus: 'Applied',
      changeType: 'status',
      changes: [{ id: targetId, enabled, weight }],
    }, ...prev]);
  };

  const applyMatchingToggle = (endpoint: InboundEndpoint, version: CapabilityDecisionVersion, enabled: boolean) => {
    const enabledVersions = endpoint.versions.filter(isMatchingEnabled);
    if (enabled) {
      const weight = enabledVersions.length === 0 ? 100 : 0;
      setMatchingSwitches((prev) => ({ ...prev, [version.id]: true }));
      setMatchingWeights((prev) => ({ ...prev, [version.id]: weight }));
      recordRuntimeStatusChange('matching', version.id, true, weight);
      return;
    }
    const remainingVersion = enabledVersions.find((item) => item.id !== version.id);
    setMatchingSwitches((prev) => ({ ...prev, [version.id]: false }));
    setMatchingWeights((prev) => ({ ...prev, [version.id]: 0, ...(remainingVersion ? { [remainingVersion.id]: 100 } : {}) }));
    recordRuntimeStatusChange('matching', version.id, false, 0);
  };

  const handleMatchingRuntimeStatusChange = (endpoint: InboundEndpoint, version: CapabilityDecisionVersion, enabled: boolean) => {
    const enabledVersions = endpoint.versions.filter(isMatchingEnabled);
    if (enabled && enabledVersions.length >= 2) {
      message.error('At most two Matching records can be enabled for one Path.');
      return;
    }
    if (!enabled && enabledVersions.length <= 1) {
      message.error('At least one Matching record must remain enabled.');
      return;
    }
    if (applied?.env === 'PROD') {
      setPendingMatchingToggle({ endpoint, version, enabled });
      runtimeApprovalForm.resetFields();
      setRuntimeApprovalOpen(true);
      return;
    }
    applyMatchingToggle(endpoint, version, enabled);
    message.success(`Matching ${version.id} runtime status updated`);
  };

  const applyGroupToggle = (ability: ConfigAbility, group: FlowGroupVersion, enabled: boolean) => {
    const groupId = String(group.groupId);
    const enabledGroups = ability.versions.filter(isGroupEnabled);
    if (enabled) {
      setGroupSwitches((prev) => ({ ...prev, [groupId]: true }));
      setGroupWeights((prev) => ({ ...prev, [groupId]: enabledGroups.length === 0 ? 100 : 0 }));
      recordRuntimeStatusChange('group', groupId, true, enabledGroups.length === 0 ? 100 : 0);
      return;
    }
    const remainingGroup = enabledGroups.find((item) => String(item.groupId) !== groupId);
    setGroupSwitches((prev) => ({ ...prev, [groupId]: false }));
    setGroupWeights((prev) => ({
      ...prev,
      [groupId]: 0,
      ...(remainingGroup ? { [String(remainingGroup.groupId)]: 100 } : {}),
    }));
    recordRuntimeStatusChange('group', groupId, false, 0);
  };

  const handleGroupRuntimeStatusChange = (ability: ConfigAbility, group: FlowGroupVersion, enabled: boolean) => {
    const enabledGroups = ability.versions.filter(isGroupEnabled);
    if (enabled && enabledGroups.length >= 2) {
      message.error('At most two Groups can be enabled for one Business Type and Ability.');
      return;
    }
    if (!enabled && enabledGroups.length <= 1) {
      message.error('At least one Group must remain enabled.');
      return;
    }
    if (applied?.env === 'PROD') {
      setPendingGroupToggle({ ability, group, enabled });
      runtimeApprovalForm.resetFields();
      setRuntimeApprovalOpen(true);
      return;
    }
    applyGroupToggle(ability, group, enabled);
    message.success(`Group ${group.groupId} runtime status updated`);
  };

  const saveRuntimeConfig = () => {
    if (!runtimeConfigTarget) return;
    const error = validateRuntimeDraft(runtimeConfigTarget, runtimeDraft);
    if (error) return void message.error(error);
    if (applied?.env === 'PROD') {
      setPendingRuntimeDraft({ target: runtimeConfigTarget, draft: runtimeDraft });
      runtimeApprovalForm.resetFields();
      setRuntimeApprovalOpen(true);
      return;
    }
    applyRuntimeDraft(runtimeConfigTarget, runtimeDraft);
    setRuntimeConfigTarget(null);
    setRuntimeDraft({});
    message.success('Runtime config saved');
  };

  const submitRuntimeApproval = async () => {
    const values = await runtimeApprovalForm.validateFields();
    if (pendingGroupToggle) {
      const { group, enabled } = pendingGroupToggle;
      setRuntimeApprovals((prev) => [{
        id: `runtime-approval-${Date.now()}`,
        kind: 'group',
        targetId: String(group.groupId),
        reason: values.reason,
        operator: 'admin',
        operationTime: '2026-07-07 18:24:00',
        approvalStatus: 'In Progress',
        changeType: 'status',
        changes: [{ id: String(group.groupId), enabled, weight: enabled ? groupWeights[String(group.groupId)] ?? 0 : 0 }],
      }, ...prev]);
      setRuntimeApprovalOpen(false);
      setPendingGroupToggle(null);
      runtimeApprovalForm.resetFields();
      message.success('Runtime status change submitted for approval');
      return;
    }
    if (pendingMatchingToggle) {
      const { version, enabled } = pendingMatchingToggle;
      setRuntimeApprovals((prev) => [{
        id: `runtime-approval-${Date.now()}`,
        kind: 'matching',
        targetId: version.id,
        reason: values.reason,
        operator: 'admin',
        operationTime: '2026-07-07 18:24:00',
        approvalStatus: 'In Progress',
        changeType: 'status',
        changes: [{ id: version.id, enabled, weight: enabled ? matchingWeights[version.id] ?? 0 : 0 }],
      }, ...prev]);
      setRuntimeApprovalOpen(false);
      setPendingMatchingToggle(null);
      runtimeApprovalForm.resetFields();
      message.success('Runtime status change submitted for approval');
      return;
    }
    if (!pendingRuntimeDraft) return;
    const rows = pendingRuntimeDraft.target.kind === 'group'
      ? openGroupRows(pendingRuntimeDraft.target.ability)
      : runtimeTargetRows(pendingRuntimeDraft.target);
    setRuntimeApprovals((prev) => [{
      id: `runtime-approval-${Date.now()}`,
      kind: pendingRuntimeDraft.target.kind,
      targetId: runtimeTargetId(pendingRuntimeDraft.target),
      reason: values.reason,
      operator: 'admin',
      operationTime: '2026-07-07 18:24:00',
      approvalStatus: 'In Progress',
      changeType: 'weight',
      changes: rows.map((row) => ({ id: row.id, enabled: pendingRuntimeDraft.draft[row.id]?.enabled ?? false, weight: pendingRuntimeDraft.draft[row.id]?.weight ?? 0 })),
    }, ...prev]);
    setRuntimeApprovalOpen(false);
    setRuntimeConfigTarget(null);
    setPendingRuntimeDraft(null);
    setRuntimeDraft({});
    runtimeApprovalForm.resetFields();
    message.success('Runtime config submitted for approval');
  };

  const openFlowGroupDetail = (ability: ConfigAbility, group: FlowGroupVersion) => {
    setRuntimeDetailView({ kind: 'flow-group', ability, group });
  };

  const openRouteMatchingDetail = (endpoint: InboundEndpoint, version: CapabilityDecisionVersion) => {
    const publishedVersion = version.draftBaseline
      ? JSON.parse(version.draftBaseline) as CapabilityDecisionVersion
      : version;
    setRuntimeDetailView({ kind: 'route-matching', endpoint, version: publishedVersion });
  };

  const externalColumns: ColumnsType<ExternalRecord> = [
    {
      title: 'Endpoint',
      dataIndex: 'path',
      width: 250,
      render: (value, record) => (
        <Space size={8}>
          <Tag color={record.source === 'httpCall' ? 'blue' : 'green'} style={{ marginInlineEnd: 0 }}>
            {record.source === 'httpCall' ? 'Outbound' : 'Inbound'}
          </Tag>
          <span>{value}</span>
        </Space>
      ),
    },
    { title: 'Business Type', dataIndex: 'bt', width: 180 },
    { title: 'Ability', dataIndex: 'ability', width: 170 },
    {
      title: 'Channel Response Code',
      dataIndex: 'channelResponseCode',
      width: 260,
      render: (value, record) => (
        <Space size={6} wrap>
          {orderRoleTag(record.orderRole)}
          <span>{value}</span>
        </Space>
      ),
    },
    { title: 'Description', dataIndex: 'channelDescription', width: 220 },
    { title: 'Gateway Sub State', dataIndex: 'subState', width: 240, render: (value, record) => record.orderRole === 'MAIN_ORDER' ? '-' : value || '-' },
    { title: 'Main State', dataIndex: 'mainState', width: 120, render: (value) => <Tag color={mainStateColor(value)}>{value}</Tag> },
    { title: 'Response Code', dataIndex: 'responseCode', width: 150 },
    { title: 'Operation', key: 'operation', fixed: 'right', width: 230, render: (_, record) => <Space size="small"><Button type="link" size="small" onClick={() => openExternalConfig(record)}>Config</Button><Button type="link" size="small" onClick={() => setDetailView({ type: 'event', record })}>Event</Button><Button type="link" size="small" onClick={() => setExternalHistory(record)}>Change History</Button></Space> },
  ];

  const internalColumns: ColumnsType<InternalRecord> = [
    { title: 'Endpoint', dataIndex: 'path', width: 260 },
    { title: 'Business Type', dataIndex: 'bt', width: 180 },
    { title: 'Ability', dataIndex: 'ability', width: 170 },
    { title: 'Main State', dataIndex: 'mainState', width: 120, render: (value) => <Tag color={mainStateColor(value)}>{value}</Tag> },
    { title: 'Response Code', dataIndex: 'responseCode', width: 150 },
    { title: 'Gateway Sub State', dataIndex: 'subState', width: 240 },
    { title: 'Description', dataIndex: 'description', width: 220 },
    { title: 'Channel Status', dataIndex: 'channelStatus', width: 180, render: (value) => value || '-' },
    { title: 'Channel Response Code', dataIndex: 'channelResponseCode', width: 210, render: (value) => value || '-' },
    { title: 'Channel Response Message', dataIndex: 'channelResponseMessage', width: 240, render: (value) => value || '-' },
    { title: 'Operation', key: 'operation', fixed: 'right', width: 170, render: (_, record) => <Space size="small"><Button type="link" size="small" onClick={() => openInternalConfig(record)}>Config</Button><Button type="link" size="small" onClick={() => setInternalHistory(record)}>Change History</Button></Space> },
  ];

  const requeryColumns: ColumnsType<RequeryStrategy> = [
    {
      title: 'Strategy Name',
      dataIndex: 'strategyName',
      width: 190,
      render: (value, record) => (
        <Space size={6} wrap>
          <span>{value}</span>
          {orderRoleTag(record.orderRole)}
        </Space>
      ),
    },
    { title: 'Frequency', dataIndex: 'frequency', width: 110, render: (value) => `${value}s` },
    { title: 'Duration', key: 'duration', width: 130, render: (_, record) => `${record.durationMin}-${record.durationMax}s` },
    { title: 'Gateway Sub State', dataIndex: 'subState', width: 240 },
    { title: 'Main State', dataIndex: 'mainState', width: 120, render: (value) => <Tag color={mainStateColor(value)}>{value}</Tag> },
    { title: 'Type', dataIndex: 'type', width: 100 },
    { title: 'Response Code', dataIndex: 'responseCodes', width: 220, render: (value: string[], record) => record.type === 'ALL' ? 'All' : value.join(', ') },
    { title: 'Action', dataIndex: 'action', width: 130 },
    { title: 'REQUERY_TRIGGERED Flow', dataIndex: 'requeryFlow', width: 240 },
    { title: 'Trigger Sub-State', dataIndex: 'triggerSubState', width: 240 },
    { title: 'Operator', dataIndex: 'operator', width: 140 },
    { title: 'Operation Time', dataIndex: 'operationTime', width: 190 },
    { title: 'Strategy Switch', dataIndex: 'enabled', width: 130, fixed: 'right', render: (value, record) => <Switch checked={value} onChange={(checked) => setRequeryStrategies((prev) => prev.map((item) => item.id === record.id ? { ...item, enabled: checked } : item))} /> },
    { title: 'Operation', key: 'operation', width: 120, fixed: 'right', render: (_, record) => <Button type="link" size="small" disabled={record.enabled} onClick={() => openRequeryModify(record)}>Modify</Button> },
  ];

  const routeMatchingVersionColumns = (endpoint: InboundEndpoint): ColumnsType<CapabilityDecisionVersion> => [
    { title: 'Matching ID', dataIndex: 'id', width: 150 },
    { title: 'Version', dataIndex: 'version', width: 150 },
    { title: 'Name', dataIndex: 'name', width: 230 },
    { title: 'Weight', width: 100, render: (_, version) => `${matchingWeights[version.id] ?? 0}%` },
    { title: 'Runtime Status', width: 130, render: (_, version) => <Switch checked={isMatchingEnabled(version)} onChange={(enabled) => handleMatchingRuntimeStatusChange(endpoint, version, enabled)} /> },
    {
      title: 'Operation',
      width: 180,
      render: (_, version) => {
        return <Space size="small">
          <Button type="link" size="small" onClick={() => openRouteMatchingDetail(endpoint, version)}>Detail</Button>
          <Button type="link" size="small" onClick={() => setRuntimeHistory({ kind: 'Route Matching', title: `Matching ${version.id}`, targetId: version.id, context: [{ label: 'Path', value: endpoint.url }, { label: 'Method', value: endpoint.method }, { label: 'Version', value: version.version }], weight: 0, enabled: isMatchingEnabled(version) })}>Change History</Button>
        </Space>;
      },
    },
  ];

  const routeMatchingColumns: ColumnsType<InboundEndpoint> = [
    {
      title: '',
      width: 50,
      render: (_, endpoint) => (
        <Button
          type="text"
          icon={expandedRouteMatchingRows.includes(endpoint.id) ? <DownOutlined /> : <RightOutlined />}
          onClick={() => setExpandedRouteMatchingRows((rows) => rows.includes(endpoint.id) ? rows.filter((id) => id !== endpoint.id) : [...rows, endpoint.id])}
        />
      ),
    },
    { title: 'Path', dataIndex: 'url', width: 360 },
    { title: 'Method', dataIndex: 'method', width: 120, render: (value) => <Tag color="blue">{value}</Tag> },
    { title: 'Business Type', render: (_, endpoint) => <Space wrap>{businessTypesForEndpoint(endpoint).map((value) => <Tag key={value}>{value}</Tag>)}</Space> },
    {
      title: 'Operation',
      width: 280,
      render: (_, endpoint) => (
        <Space size="small">
          <Button type="link" size="small" onClick={() => openRuntimeConfig({ kind: 'matching', endpoint })}>Weight Config</Button>
        </Space>
      ),
    },
  ];

  const flowGroupVersionColumns = (ability: ConfigAbility): ColumnsType<FlowGroupVersion> => [
    { title: 'Group ID', dataIndex: 'groupId', width: 120 },
    { title: 'Version', dataIndex: 'version', width: 150 },
    { title: 'Weight', width: 100, render: (_, group) => `${groupWeights[String(group.groupId)] ?? 0}%` },
    {
      title: 'Runtime Status',
      width: 130,
      render: (_, group) => (
        <Switch
          checked={isGroupEnabled(group)}
          onChange={(enabled) => handleGroupRuntimeStatusChange(ability, group, enabled)}
        />
      ),
    },
    {
      title: 'Operation',
      width: 250,
      render: (_, group) => {
        return <Space size="small" wrap>
          <Button type="link" size="small" onClick={() => openFlowGroupDetail(ability, group)}>Detail</Button>
          <Button type="link" size="small" onClick={() => setRuntimeHistory({ kind: 'Flow Groups', title: `Group ${group.groupId}`, targetId: String(group.groupId), context: [{ label: 'Business Type', value: ability.bt }, { label: 'Ability', value: ability.ability }, { label: 'Version', value: group.version }], weight: 0, enabled: isGroupEnabled(group) })}>Change History</Button>
        </Space>;
      },
    },
  ];

  const flowGroupColumns: ColumnsType<ConfigAbility> = [
    {
      title: '',
      width: 50,
      render: (_, ability) => {
        const rowKey = `${ability.bt}-${ability.ability}`;
        return (
          <Button
            type="text"
            icon={expandedFlowGroupRows.includes(rowKey) ? <DownOutlined /> : <RightOutlined />}
            onClick={() => setExpandedFlowGroupRows((rows) => rows.includes(rowKey) ? rows.filter((key) => key !== rowKey) : [...rows, rowKey])}
          />
        );
      },
    },
    { title: 'Business Type', dataIndex: 'bt', width: 180 },
    { title: 'Ability', dataIndex: 'ability', width: 180 },
    {
      title: 'State Machine',
      dataIndex: 'stateMachine',
      width: 260,
      render: (stateMachine: string) => isNoStateMachine(stateMachine)
        ? <Tag color="default">No State Machine</Tag>
        : stateMachine,
    },
    { title: 'Actions', dataIndex: 'actions', render: (values: string[]) => <Space wrap>{values.map((value) => <Tag key={value}>{value}</Tag>)}</Space> },
    {
      title: 'Operation',
      width: 280,
      render: (_, ability) => (
        <Space size="small">
          <Button type="link" size="small" onClick={() => openRuntimeConfig({ kind: 'group', ability })}>Weight Config</Button>
        </Space>
      ),
    },
  ];

  const renderSearchCard = () => (
    <Card size="small">
      <Form form={searchForm} layout="vertical">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
          <Form.Item name="endpoint" label="Endpoint">
            <Select
              allowClear
              options={isExternal ? externalEndpointOptions : internalEndpointOptions}
              placeholder="Select Endpoint"
              onChange={() => searchForm.setFieldsValue({ bt: undefined, ability: undefined, orderRole: undefined, subState: undefined, mainState: undefined })}
            />
          </Form.Item>
          <Form.Item name="bt" label="Business Type">
            <Select
              allowClear
              disabled={!searchEndpoint}
              options={searchBtOptions}
              placeholder="Select Business Type"
              onChange={() => searchForm.setFieldsValue({ ability: undefined, orderRole: undefined, subState: undefined, mainState: undefined })}
            />
          </Form.Item>
          <Form.Item name="ability" label="Ability">
            <Select
              allowClear
              disabled={!searchBt}
              options={searchAbilityOptions}
              placeholder="Select Ability"
              onChange={() => searchForm.setFieldsValue({ orderRole: undefined, subState: undefined, mainState: undefined })}
            />
          </Form.Item>
          {searchSubOrderMode && <Form.Item name="orderRole" label="Order Role">
            <Select
              allowClear
              options={valueOptions(['MAIN_ORDER', 'SUB_ORDER'])}
              placeholder="Select Order Role"
              onChange={() => searchForm.setFieldsValue({ subState: undefined, mainState: undefined })}
            />
          </Form.Item>}
          {!isLegacyNoStateMachineCapability(searchBt, searchAbility) && (!searchSubOrderMode || searchOrderRole === 'SUB_ORDER') && <Form.Item name="subState" label="Gateway Sub State">
            <Select
              allowClear
              disabled={!searchAbility}
              options={searchSubStateOptions}
              placeholder="Loaded by Channel + BT + Ability"
              onChange={(value) => searchForm.setFieldValue('mainState', mainStateForSubState(value))}
            />
          </Form.Item>}
          <Form.Item name="mainState" label="Main State">
            <Select
              allowClear
              options={valueOptions(['INIT', 'PENDING', 'TO_BE_VERIFY', 'SUCCESS', 'FAIL'])}
              placeholder="Select Main State"
            />
          </Form.Item>
          <Form.Item label="Response Code"><Input placeholder="Response Code" /></Form.Item>
          {isExternal ? <Form.Item label="Channel Response Code"><Input placeholder="Channel Response Code" /></Form.Item> : <Form.Item label="Channel Status"><Input placeholder="Channel Status" /></Form.Item>}
        </div>
        <div style={{ textAlign: 'right' }}><Space><Button onClick={() => searchForm.resetFields()}>Reset</Button><Button type="primary">Query</Button></Space></div>
      </Form>
    </Card>
  );

  const renderRequeryPage = () => (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card style={{ paddingTop: 34 }}>
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          {renderRequeryTabs(requeryBtOptions, selectedRequeryBt, selectRequeryBt)}
          {renderRequeryTabs(requeryAbilityOptions, selectedRequeryAbility, selectRequeryAbility)}
          {renderRequeryTabs(requeryActionOptions, selectedRequeryAction, setSelectedRequeryAction)}
        </Space>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 28, marginBottom: 16 }}>
          <Button
            type="primary"
            disabled={!selectedRequeryAction}
            onClick={openRequeryCreate}
            style={selectedRequeryAction ? { background: '#722ed1', borderColor: '#722ed1' } : undefined}
          >
            Create Strategy For Action
          </Button>
        </div>
        <Table<RequeryStrategy> rowKey="id" columns={requeryColumns} dataSource={filteredRequeryStrategies} pagination={false} scroll={{ x: 2410 }} />
      </Card>
    </Space>
  );

  const renderRuntimeRouteMatchingPage = () => (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Alert type="info" showIcon message="Runtime Control manages deployed Route Matching records by Path. Each Matching ID can be switched on/off and weighted for traffic control." />
      <Card>
        <Table<InboundEndpoint>
          rowKey="id"
          columns={routeMatchingColumns}
          dataSource={routeMatchingEndpoints}
          pagination={false}
          expandable={{
            expandedRowRender: (endpoint) => <Table<CapabilityDecisionVersion> rowKey="id" columns={routeMatchingVersionColumns(endpoint)} dataSource={endpoint.versions} pagination={false} size="small" />,
            expandedRowKeys: expandedRouteMatchingRows,
            showExpandColumn: false,
          }}
          locale={{ emptyText: 'No Route Matching deployment found for this environment.' }}
        />
      </Card>
    </Space>
  );

  const renderRuntimeFlowGroupsPage = () => (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Alert type="info" showIcon message="Runtime Control manages deployed Flow Groups by Business Type + Ability. Open Group Detail to inspect its Flows and components." />
      <Card>
        <Table<ConfigAbility>
          rowKey={(ability) => `${ability.bt}-${ability.ability}`}
          columns={flowGroupColumns}
          dataSource={flowGroupAbilities}
          pagination={false}
          expandable={{
            expandedRowRender: (ability) => <Table<FlowGroupVersion> rowKey="id" columns={flowGroupVersionColumns(ability)} dataSource={ability.versions} pagination={false} size="small" />,
            expandedRowKeys: expandedFlowGroupRows,
            showExpandColumn: false,
          }}
          locale={{ emptyText: 'No Flow Group deployment found for this environment.' }}
        />
      </Card>
    </Space>
  );

  const renderRuntimeNodeCard = (node: RuntimeNodeCard, index: number, total: number) => (
    <div key={node.id}>
      <button
        type="button"
        onClick={() => setRuntimeComponentDetail({
          title: node.title,
          componentCode: node.componentCode,
          source: node.source,
          data: node.data,
          endpointPath: node.endpointPath,
          pathVariables: node.pathVariables,
          requestFields: node.requestFields,
          orderMatchFields: node.orderMatchFields,
          conditionBranches: node.conditionBranches,
          endCurrentFlow: node.endCurrentFlow,
        })}
        style={{ display: 'block', width: 360, margin: '0 auto', padding: 14, textAlign: 'left', border: '1px solid #9254de', borderRadius: 8, background: '#f9f0ff', cursor: 'pointer' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <strong>{node.title}</strong>
          <Tag color="green">Configured</Tag>
        </div>
        {node.subtitle && <div style={{ color: '#595959', fontSize: 11, marginTop: 5 }}>{node.subtitle}</div>}
      </button>
      {index < total - 1 && <div style={{ textAlign: 'center', fontSize: 24, lineHeight: '42px' }}>↓</div>}
    </div>
  );

  const renderRuntimeRouteMatchingDetail = (detail: Extract<RuntimeDetailView, { kind: 'route-matching' }>) => {
    const { endpoint, version } = detail;
    const pathVariables = [...endpoint.url.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((match) => match[1]);
    const nodes = version.sourceType === 'legacy'
      ? (version.legacyComponents ?? []).map((component) => ({
        id: component.id,
        title: component.code,
        componentCode: component.code,
        source: 'route-matching' as const,
        subtitle: component.name,
        endpointPath: endpoint.url,
        pathVariables,
        data: { Component: component.code, Name: component.name, ...component.config },
      }))
      : version.matchType === 'order_no'
        ? [
          { id: 'preprocess', title: 'inboundPreprocess', componentCode: 'inboundPreprocess', source: 'route-matching' as const, subtitle: `Prepare matching fields · ${version.requestMessageFormat ?? 'JSON'}`, endpointPath: endpoint.url, pathVariables, data: { ...version, rules: undefined } },
          { id: 'order', title: 'matchCapabilityByOrder', componentCode: 'matchCapabilityByOrder', source: 'route-matching' as const, subtitle: version.referenceField ? `Compare with ${version.referenceField}` : 'Order reference matching', endpointPath: endpoint.url, pathVariables, requestFields: version.requestFields, orderMatchFields: version, data: {} },
        ]
        : [
          { id: 'preprocess', title: 'inboundPreprocess', componentCode: 'inboundPreprocess', source: 'route-matching' as const, subtitle: `Prepare matching fields · ${version.requestMessageFormat ?? 'JSON'}`, endpointPath: endpoint.url, pathVariables, data: { ...version, rules: undefined } },
          ...(version.matchType === 'type_field' ? [{ id: 'condition', title: 'condition', componentCode: 'condition', source: 'route-matching' as const, subtitle: 'Branch by field rules', conditionBranches: version.rules.map((rule) => ({ name: `${rule.bt} / ${rule.ability}`, target: 'specifyCapability', summary: `${rule.action}` })), data: { matchFields: version.matchFields, matchType: version.matchType } }] : []),
          ...version.rules.map((rule) => ({ id: rule.id, title: 'specifyCapability', componentCode: 'specifyCapability', source: 'route-matching' as const, subtitle: `${rule.bt} / ${rule.ability} / ${rule.action}`, requestFields: version.requestFields, data: rule as unknown as Record<string, unknown> })),
        ];
    return (
      <div style={{ display: 'flex', minHeight: 620, background: '#fff', border: '1px solid #e8e8e8', borderRadius: 8, overflow: 'hidden' }}>
        <CanvasContextPanel
          channelCode={channelCode}
          mode="matching"
          readOnly
          resourceVersions={{
            globalVariables: version.resourceVersions?.globalVariables ?? version.version,
            credentials: version.resourceVersions?.credentials ?? version.version,
          }}
        />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: 42, padding: '0 16px', display: 'flex', alignItems: 'center', borderBottom: '1px solid #f0f0f0', fontWeight: 600, fontSize: 13 }}>Canvas</div>
          <div style={{ flex: 1, overflow: 'auto', padding: 36, backgroundImage: 'radial-gradient(#d9d9d9 1px, transparent 1px)', backgroundSize: '16px 16px' }}>
            {nodes.map((node, index) => renderRuntimeNodeCard(node, index, nodes.length))}
          </div>
        </div>
      </div>
    );
  };

  const renderRuntimeFlowGroupDetail = (detail: Extract<RuntimeDetailView, { kind: 'flow-group' }>) => (
    <Card>
      <div className="flow-configuration-toolbar">
        <Space wrap className="flow-configuration-context">
          <Text>Channel: <Text strong>{channelCode}</Text></Text>
          <Text>Business Type: <Text strong>{detail.ability.bt}</Text></Text>
          <Text>Ability: <Text strong>{detail.ability.ability}</Text></Text>
          <Text>Group ID: <Text strong>{detail.group.groupId}</Text></Text>
          <Text>Group Version: <Text strong>{detail.group.version}</Text></Text>
          {detail.group.remark && <Text>Description: <Text strong>{detail.group.remark}</Text></Text>}
          <Text>Status: <Tag color={detail.group.status === 'PROD' ? 'green' : 'default'}>{detail.group.status}</Tag></Text>
        </Space>
      </div>
      <Table
        rowKey="id"
        pagination={false}
        dataSource={detail.group.flows}
        scroll={{ x: 1280 }}
        columns={[
          { title: 'Flow ID', dataIndex: 'id', width: 220 },
          { title: 'Flow Name', dataIndex: 'name' },
          { title: 'Trigger Type', dataIndex: 'triggerType', width: 190, render: (value) => value ? <Tag>{value}</Tag> : '-' },
          {
            title: 'Triggered By',
            width: 170,
            render: (_, flow) => flow.triggerEvents?.[0] ?? flow.contextActions?.[0] ?? '-',
          },
          {
            title: 'Trigger State',
            width: 240,
            render: (_, flow) => {
              const triggerState = flow.stateConditions?.find((condition) => condition.field === 'subState' || condition.field === 'mainState')?.value;
              return flow.triggerType === 'REQUERY_TRIGGERED' && triggerState ? <Tag color="gold">{triggerState}</Tag> : <span style={{ color: '#999' }}>N/A</span>;
            },
          },
          { title: 'Operation', width: 150, fixed: 'right', render: (_, flow) => <Button type="link" size="small" onClick={() => setRuntimeDetailView({ kind: 'flow-canvas', ability: detail.ability, group: detail.group, flowId: flow.id })}>View Components</Button> },
        ]}
      />
    </Card>
  );

  const renderRuntimeFlowCanvasDetail = (detail: Extract<RuntimeDetailView, { kind: 'flow-canvas' }>) => {
    const flow = detail.group.flows.find((item) => item.id === detail.flowId);
    if (!flow) return <Card>Flow not found.</Card>;
    const inboundEndpoint = flow.inboundUriId
      ? routeMatchingEndpoints.find((endpoint) => endpoint.id === flow.inboundUriId)
      : undefined;
    const inboundPathVariables = [...(inboundEndpoint?.url ?? '').matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((match) => match[1]);
    const nodes = flow.canvasNodes?.length
      ? flow.canvasNodes.map((node) => ({
        id: node.id,
        title: node.componentCode,
        componentCode: node.componentCode,
        source: 'flow' as const,
        subtitle: node.status,
        endpointPath: inboundEndpoint?.url,
        pathVariables: inboundPathVariables,
        data: { Component: node.componentCode, Status: node.status, ...(node.config ?? {}) },
      }))
      : [{ id: flow.id, title: flow.name, componentCode: 'flow', source: 'flow' as const, subtitle: flow.triggerType ?? 'Flow', data: flow as unknown as Record<string, unknown> }];
    return (
      <div style={{ display: 'flex', minHeight: 620, background: '#fff', border: '1px solid #e8e8e8', borderRadius: 8, overflow: 'hidden' }}>
        <CanvasContextPanel
          channelCode={channelCode}
          mode="flow"
          action={flow.triggerEvents?.[0] ?? flow.contextActions?.[0]}
          readOnly
          resourceVersions={{
            globalVariables: detail.group.resourceVersions?.globalVariables ?? detail.group.version,
            credentials: detail.group.resourceVersions?.credentials ?? detail.group.version,
            orderVariables: detail.group.resourceVersions?.orderVariables ?? detail.group.version,
          }}
        />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: 42, padding: '0 16px', display: 'flex', alignItems: 'center', borderBottom: '1px solid #f0f0f0', fontWeight: 600, fontSize: 13 }}>Canvas</div>
          <div style={{ flex: 1, overflow: 'auto', padding: 36, backgroundImage: 'radial-gradient(#d9d9d9 1px, transparent 1px)', backgroundSize: '16px 16px' }}>
            {nodes.map((node, index) => renderRuntimeNodeCard(node, index, nodes.length))}
          </div>
        </div>
      </div>
    );
  };

  const renderEventPage = (record: ExternalRecord) => {
    const rows = eventOperations.filter((item) => item.recordId === record.id);
    return (
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Button type="link" style={{ paddingLeft: 0 }} onClick={() => setDetailView(null)}>Back to External-&gt;Internal</Button>
        <Card>
          <Space size={24} wrap>
            <Text strong>Channel Response Code: <Space size={6}>{orderRoleTag(record.orderRole)}<Text>{record.channelResponseCode}</Text></Space></Text>
            <Text strong>Response Code: <Text>{record.responseCode}</Text></Text>
            {record.orderRole !== 'MAIN_ORDER' && <Text strong>Gateway Sub State: <Text>{record.subState}</Text></Text>}
            <Text strong>Main State: <Tag color={mainStateColor(record.mainState)}>{record.mainState}</Tag></Text>
          </Space>
          <Table<EventOperation>
            rowKey="id"
            pagination={false}
            dataSource={rows}
            columns={[
              { title: 'Event Type', dataIndex: 'eventType' },
              { title: 'Pending Duration', dataIndex: 'pendingDuration', width: 170, render: (value) => value ? `${value}s` : '-' },
              { title: 'Operator', dataIndex: 'operator', width: 180 },
              { title: 'Operate Time', dataIndex: 'operateTime', width: 220 },
              { title: 'Operation', width: 220, render: (_, row) => <Space size="small"><Button type="link" size="small" onClick={() => openEventConfig(row)}>Config</Button><Button type="link" size="small">Change History</Button></Space> },
              { title: 'Switch', dataIndex: 'enabled', width: 120, render: (enabled, row) => <Switch checked={enabled} onChange={(checked) => setEventOperations((prev) => prev.map((item) => item.id === row.id ? { ...item, enabled: checked } : item))} /> },
            ]}
            locale={{ emptyText: 'No Data' }}
          />
        </Card>
      </Space>
    );
  };

  const renderApprovalDetailPage = (record: ExternalRecord, approval?: ExternalApprovalRequest) => {
    const finalStatus = approval?.approvalStatus ?? 'Approved';
    return (
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Button type="link" style={{ paddingLeft: 0 }} onClick={() => setDetailView(null)}>Back to External-&gt;Internal</Button>
        <Card>
          <Typography.Title level={4} style={{ textAlign: 'center', marginTop: 0 }}>Basic Information</Typography.Title>
          <Descriptions column={1} size="small" style={{ maxWidth: 720, margin: '0 auto 28px' }} items={[
            { key: 'channel', label: 'Channel', children: channelCode },
            { key: 'endpoint', label: 'Endpoint', children: record.path },
            { key: 'bt', label: 'Business Type', children: record.bt },
            { key: 'ability', label: 'Ability', children: record.ability },
            { key: 'role', label: 'Order Role', children: record.orderRole ? orderRoleTag(record.orderRole) : '-' },
            { key: 'crc', label: 'Channel Response Code', children: record.channelResponseCode },
            { key: 'result', label: 'Final Result', children: renderApprovalStatus(finalStatus) },
          ]} />
          <Typography.Title level={4} style={{ textAlign: 'center' }}>Change Details</Typography.Title>
          <div style={{ maxWidth: 960, margin: '0 auto' }}>
            <Card size="small" title="Previous Config" style={{ marginBottom: 18 }}>
              <Descriptions column={1} size="small" items={[
                ...(record.orderRole === 'MAIN_ORDER' ? [] : [{ key: 'subState', label: 'Gateway Sub State', children: record.subState }]),
                { key: 'mainState', label: 'Main State', children: record.mainState },
                { key: 'responseCode', label: 'Response Code', children: record.responseCode },
                { key: 'description', label: 'Description', children: record.channelDescription },
              ]} />
            </Card>
            <Card size="small" title="Updated Config">
              <Descriptions column={1} size="small" items={[
                ...(record.orderRole === 'MAIN_ORDER' ? [] : [{ key: 'subState', label: 'Gateway Sub State', children: approval?.subState ?? record.subState }]),
                { key: 'mainState', label: 'Main State', children: approval?.mainState ?? record.mainState },
                { key: 'responseCode', label: 'Response Code', children: approval?.responseCode ?? record.responseCode },
                { key: 'description', label: 'Description', children: approval?.description ?? record.channelDescription },
              ]} />
            </Card>
          </div>
          <Typography.Title level={4} style={{ textAlign: 'center', marginTop: 32 }}>Approval Flow</Typography.Title>
          <Table
            rowKey="node"
            pagination={false}
            dataSource={[
              { node: 'START_PROCESS_INSTANCE', operator: approval?.operator ?? 'admin', operationTime: approval?.operationTime ?? '2026-07-07 17:58:00', result: 'Submitted' },
              { node: finalStatus === 'In Progress' ? 'WAIT_APPROVAL' : 'AGREE', operator: finalStatus === 'In Progress' ? '-' : 'Approver', operationTime: finalStatus === 'In Progress' ? '-' : '2026-07-07 18:08:00', result: finalStatus },
            ]}
            columns={[
              { title: 'Node', dataIndex: 'node' },
              { title: 'Operator', dataIndex: 'operator', width: 180 },
              { title: 'Operation Time', dataIndex: 'operationTime', width: 220 },
              { title: 'Result', dataIndex: 'result', width: 160 },
            ]}
          />
        </Card>
      </Space>
    );
  };

  const closeRuntimeComponentDetail = () => setRuntimeComponentDetail(null);

  const renderRuntimeComponentDetailDrawer = () => {
    const detail = runtimeComponentDetail;
    const code = detail?.componentCode;
    const data = detail?.data ?? {};
    const requestFields = detail?.requestFields ?? [];
    const bt = String(data.bt ?? '');
    const ability = String(data.ability ?? '');
    const action = String(data.action ?? '');

    return (
      <>
        <InboundPreprocessDrawer
          open={code === 'inboundPreprocess'}
          readOnly
          initialValues={data}
          pathVariables={detail?.pathVariables ?? []}
          endpointPath={detail?.endpointPath}
          onClose={closeRuntimeComponentDetail}
          onSave={() => undefined}
        />

        <HttpCallDrawer
          open={code === 'httpCall'}
          channelCode={channelCode}
          initialValues={data}
          readOnly
          onClose={closeRuntimeComponentDetail}
          onSave={() => undefined}
        />

        <InboundRequestDrawer
          open={code === 'inboundRequest'}
          initialValues={data}
          readOnly
          businessType={bt}
          ability={ability}
          endpointPath={detail?.endpointPath}
          pathVariables={detail?.pathVariables ?? []}
          onClose={closeRuntimeComponentDetail}
          onSave={() => undefined}
        />

        <InboundResponseDrawer
          open={code === 'inboundResponse'}
          initialValues={data}
          readOnly
          businessType={bt}
          ability={ability}
          onClose={closeRuntimeComponentDetail}
          onSave={() => undefined}
        />

        <ConditionNodeDrawer
          open={code === 'condition'}
          branches={(detail?.conditionBranches ?? []).map((branch, index) => ({ ...branch, id: `runtime_branch_${index}` }))}
          endCurrentFlow={Boolean(detail?.endCurrentFlow)}
          readOnly
          onClose={closeRuntimeComponentDetail}
          onSave={() => undefined}
        />

        <Drawer
          title="specifyCapability Configuration"
          width={620}
          open={code === 'specifyCapability'}
          onClose={closeRuntimeComponentDetail}
        >
          <Alert type="info" showIcon message="This component terminates one matching path and declares its unique Capability Result." style={{ marginBottom: 18 }} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <Select disabled placeholder="Business Type" value={bt || undefined} options={flowGroupAbilities.map((item) => ({ value: item.bt })).filter((item, index, array) => array.findIndex((target) => target.value === item.value) === index)} />
            <Select disabled placeholder="Ability" value={ability || undefined} options={flowGroupAbilities.filter((item) => item.bt === bt).map((item) => ({ value: item.ability }))} />
            <Select disabled placeholder="Action" value={action || undefined} options={(capabilityActionOptions[`${bt}:${ability}`] ?? [action].filter(Boolean)).map((value) => ({ value }))} />
          </div>
        </Drawer>

        <Drawer
          title="matchCapabilityByOrder Configuration"
          width="min(900px, 100vw)"
          open={code === 'matchCapabilityByOrder'}
          onClose={closeRuntimeComponentDetail}
        >
          <Alert type="info" showIcon message="This component must be connected immediately after inboundPreprocess. Capability is read automatically from the matched gateway order." style={{ marginBottom: 18 }} />
          {detail?.orderMatchFields && (
            <OrderMatchRuleFields configuration={detail.orderMatchFields} requestFields={requestFields} />
          )}
        </Drawer>

        <Drawer
          title={detail ? `${detail.title} Configuration` : 'Component Configuration'}
          width={560}
          open={Boolean(detail) && !['inboundPreprocess', 'httpCall', 'inboundRequest', 'inboundResponse', 'condition', 'specifyCapability', 'matchCapabilityByOrder'].includes(code ?? '')}
          onClose={closeRuntimeComponentDetail}
        >
          <Alert type="info" showIcon message="Component configuration is shown in the same read-only form style used by Detail mode." style={{ marginBottom: 18 }} />
          <Form disabled layout="vertical">
            {Object.entries(data).map(([key, value]) => (
              <Form.Item key={key} label={key}>
                {typeof value === 'boolean'
                  ? <Switch checked={value} />
                  : <Input.TextArea autoSize={{ minRows: typeof value === 'object' && value !== null ? 4 : 1, maxRows: 10 }} value={typeof value === 'object' && value !== null ? JSON.stringify(value, null, 2) : String(value ?? '-')} />}
              </Form.Item>
            ))}
          </Form>
        </Drawer>
      </>
    );
  };

  const renderActivePage = () => {
    if (runtimeDetailView?.kind === 'route-matching') return renderRuntimeRouteMatchingDetail(runtimeDetailView);
    if (runtimeDetailView?.kind === 'flow-group') return renderRuntimeFlowGroupDetail(runtimeDetailView);
    if (runtimeDetailView?.kind === 'flow-canvas') return renderRuntimeFlowCanvasDetail(runtimeDetailView);
    if (detailView?.type === 'event') return renderEventPage(detailView.record);
    if (detailView?.type === 'approval') return renderApprovalDetailPage(detailView.record, detailView.approval);
    if (isParty && applied) return <ChannelInfoPartyPage channelCode={channelCode} cloud={applied.cloud} env={applied.env} routeMatchingEndpoints={routeMatchingEndpoints} />;
    if (isCapability && applied) return <ChannelInfoCapabilityPage channelCode={channelCode} cloud={applied.cloud} env={applied.env} configuredAbilities={flowGroupAbilities} />;
    if (isChain && applied) return <ChannelInfoChainPage channelCode={channelCode} cloud={applied.cloud} env={applied.env} />;
    if (isAssetRoute && applied) return <ChannelInfoAssetRoutePage channelCode={channelCode} cloud={applied.cloud} env={applied.env} configuredAbilities={flowGroupAbilities} />;
    if (isInstitution && applied) return <ChannelInfoInstitutionPage channelCode={channelCode} cloud={applied.cloud} env={applied.env} configuredAbilities={flowGroupAbilities} />;
    if (isServiceChannel && applied) return <ChannelInfoServiceChannelPage channelCode={channelCode} cloud={applied.cloud} env={applied.env} configuredAbilities={flowGroupAbilities} selectedCode={serviceChannelDetailCode} onSelect={setServiceChannelDetailCode} />;
    if (isRequery) return renderRequeryPage();
    if (isRuntimeRouteMatching) return renderRuntimeRouteMatchingPage();
    if (isRuntimeFlowGroups) return renderRuntimeFlowGroupsPage();
    return (
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        {!isExternal && <Alert
          type="info"
          showIcon
          message="Endpoint options are values from Route Matching. Select Endpoint, BT and Ability, then choose Main State, PP Code and the matching Gateway Sub State."
        />}
        {renderSearchCard()}
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
            <span />
            <Space>
              <Button type="primary" onClick={openCreate}>Create</Button>
              <Button type="primary" onClick={() => setBulkOpen(true)}>Bulk Upload</Button>
              <Button onClick={() => setFileListOpen(true)}>File List</Button>
              <Button onClick={() => message.success(`Downloading current ${title} mappings${isExternal ? ' with Order Role as a separate column' : ''}`)}>Download</Button>
            </Space>
          </div>
          {isExternal ? (
            <Table<ExternalRecord> rowKey="id" columns={externalColumns} dataSource={externalRecords} pagination={{ pageSize: 10 }} scroll={{ x: 1720 }} />
          ) : (
            <Table<InternalRecord> rowKey="id" columns={internalColumns} dataSource={internalRecords} pagination={{ pageSize: 10 }} scroll={{ x: 1930 }} />
          )}
        </Card>
      </Space>
    );
  };

  const title = runtimeDetailView?.kind === 'route-matching'
    ? 'Route Matching Detail'
    : runtimeDetailView?.kind === 'flow-group'
      ? 'Flow Group Detail'
      : runtimeDetailView?.kind === 'flow-canvas'
        ? 'Flow Detail'
        : detailView?.type === 'event'
    ? 'Event'
    : detailView?.type === 'approval'
      ? 'Approval Detail'
    : isCapabilityFeatures ? 'Features' : isCapability ? 'Capability' : isParty ? channelInfoPartyTitle(location.pathname) : isExternal ? 'External->Internal' : isInternal ? 'Internal->External' : isInstitution ? 'Institution' : isChain ? 'Chain' : isAssetRoute ? 'Asset Route' : isRequery ? 'Requery Strategy' : isRuntimeRouteMatching ? 'Route Matching' : isServiceChannel && serviceChannelDetailCode ? 'Service Channel Details' : isServiceChannel ? 'Service Channel' : 'Flow Groups';

  const handleRuntimeBack = () => {
    if (runtimeDetailView?.kind === 'flow-canvas') {
      setRuntimeDetailView({ kind: 'flow-group', ability: runtimeDetailView.ability, group: runtimeDetailView.group });
      return;
    }
    if (runtimeDetailView?.kind === 'route-matching') setPageKey('runtime-route-matching');
    if (runtimeDetailView?.kind === 'flow-group') setPageKey('runtime-flow-groups');
    setRuntimeDetailView(null);
  };

  return (
    <Layout className="integration-shell">
      <Sider width={200} theme="dark" className="integration-sidebar channel-info-sidebar">
        <div className="integration-brand" onClick={() => navigate('/home')}>
          <Brand />
        </div>
        {runtimeDetailView ? (
          <button type="button" className="sidebar-back" onClick={handleRuntimeBack}>
            <span className="sidebar-back-icon"><ArrowLeftOutlined /></span>
            <span>Back</span>
          </button>
        ) : <>
          <button type="button" className="sidebar-back" onClick={() => navigate('/channel-integration')}>
            <span className="sidebar-back-icon"><ArrowLeftOutlined /></span>
            <span>Channel List</span>
          </button>
          <button
            type="button"
            className="channel-info-sidebar-context"
            aria-expanded={channelMenuOpen}
            onClick={() => setChannelMenuOpen((open) => !open)}
          >
            <span>{channelCode}</span>
            {channelMenuOpen ? <DownOutlined /> : <RightOutlined />}
          </button>
          {channelMenuOpen && (
          <Menu
            className="integration-menu channel-info-menu"
            theme="dark"
            mode="inline"
            selectedKeys={[pageKey]}
            defaultOpenKeys={['response-code', 'runtime-control']}
            onClick={(item) => {
              if (item.key === 'capability' || item.key === 'party' || item.key === 'external-internal' || item.key === 'internal-external' || item.key === 'institution' || item.key === 'chain' || item.key === 'asset-route' || item.key === 'requery' || item.key === 'runtime-route-matching' || item.key === 'runtime-flow-groups' || item.key === 'service-channel') {
                setPageKey(item.key);
                setServiceChannelDetailCode(null);
                resetForm();
                resetRequeryForm();
                if (item.key === 'runtime-route-matching') navigate(`/channel-integration/${channelCode}/channel-info/runtime-control/route-matching`);
                if (item.key === 'runtime-flow-groups') navigate(`/channel-integration/${channelCode}/channel-info/runtime-control/flow-groups`);
                if (item.key === 'chain') navigate(`/channel-integration/${channelCode}/channel-info/chain`);
                if (item.key === 'asset-route') navigate(`/channel-integration/${channelCode}/channel-info/asset-route`);
                if (item.key === 'institution') navigate(`/channel-integration/${channelCode}/channel-info/institution`);
                if (item.key === 'service-channel') navigate(`/channel-integration/${channelCode}/channel-info/service-channel`);
                if (item.key === 'party') navigate(`/channel-integration/${channelCode}/channel-info/party`);
                if (item.key === 'capability') navigate(`/channel-integration/${channelCode}/channel-info`);
                if (item.key !== 'party' && item.key !== 'institution' && item.key !== 'chain' && item.key !== 'asset-route' && item.key !== 'runtime-route-matching' && item.key !== 'runtime-flow-groups' && item.key !== 'service-channel') navigate(`/channel-integration/${channelCode}/channel-info`);
              }
            }}
            items={[
              { key: 'capability', label: 'Capability' },
              { key: 'application', label: 'Application' },
              { key: 'party', label: 'Party' },
              { key: 'response-code', label: 'Response Code', children: [{ key: 'external-internal', label: 'External->Internal' }, { key: 'internal-external', label: 'Internal->External' }] },
              { key: 'institution', label: 'Institution' },
              { key: 'chain', label: 'Chain' },
              { key: 'asset-route', label: 'Asset Route' },
              { key: 'requery', label: 'Requery Strategy' },
              { key: 'runtime-control', label: 'Runtime Control', children: [{ key: 'runtime-route-matching', label: 'Route Matching' }, { key: 'runtime-flow-groups', label: 'Flow Groups' }] },
              { key: 'service-channel', label: 'Service Channel' },
            ]}
          />
          )}
        </>}
      </Sider>
      <Layout className="integration-main">
        <header className="channel-info-announcement-bar announcement-header"><AnnouncementChrome /></header>
        <div className="channel-info-topbar">
          <Space size={18} align="center" wrap>
            <Text strong><span style={{ color: '#ff4d4f' }}>*</span> Cloud:</Text>
            <Select style={{ width: 220 }} placeholder="Select Cloud" value={cloud} onChange={(value) => { setCloud(value); setEnv(undefined); }} options={[{ value: 'ALIYUN' }, { value: 'BD' }, { value: 'MFB' }, { value: 'ONELOOP_INFRA' }]} />
            <Text strong><span style={{ color: '#ff4d4f' }}>*</span> Env:</Text>
            <Select style={{ width: 220 }} placeholder="Select Env" value={env} disabled={!cloud} onChange={setEnv} options={[{ value: 'DAILY' }, { value: 'PRE' }, { value: 'PROD' }]} />
            <Button type="primary" onClick={() => {
              if (!cloud || !env) { message.warning('Please select Cloud and Env first'); return; }
              setServiceChannelDetailCode(null);
              setApplied({ cloud, env });
            }}>Apply</Button>
          </Space>
          <UserProfile />
        </div>
        <Content style={{ padding: 24 }}>
          <Breadcrumb items={[{ title: channelCode }, ...(runtimeDetailView ? [{ title: 'Runtime Control' }, { title: runtimeDetailView.kind === 'route-matching' ? 'Route Matching' : 'Flow Groups' }, { title }] : isCapabilityFeatures ? [{ title: 'Capability' }, { title: 'Features' }] : isCapability ? [{ title: 'Capability' }] : isParty ? [{ title: 'Party' }, ...(title !== 'Party' ? [{ title }] : [])] : isInstitution ? [{ title: 'Institution' }] : isChain ? [{ title: 'Chain' }] : isAssetRoute ? [{ title: 'Asset Route' }] : isRequery ? [{ title: 'Requery Strategy' }] : isServiceChannel ? [{ title: serviceChannelDetailCode ? <Button type="link" className="channel-info-breadcrumb-link" onClick={() => setServiceChannelDetailCode(null)}>Service Channel</Button> : 'Service Channel' }, ...(serviceChannelDetailCode ? [{title: 'Details'}] : [])] : isRuntimeRouteMatching || isRuntimeFlowGroups ? [{ title: 'Runtime Control' }, { title }] : [{ title: 'Response Code' }, { title: detailView ? 'External->Internal' : title }, ...(detailView ? [{ title }] : [])])]} style={{ marginBottom: 12 }} />
          <Space align="center" style={{ marginBottom: 18 }}>
            {isServiceChannel && serviceChannelDetailCode && <Button type="text" icon={<ArrowLeftOutlined />} aria-label="Back to Service Channel list" className="channel-info-detail-back" onClick={() => setServiceChannelDetailCode(null)} />}
            <Typography.Title level={3} style={{ margin: 0 }}>{title}</Typography.Title>
            {applied && <Tag color="green" style={{ fontSize: 14, padding: '4px 10px' }}>{applied.cloud} - {applied.env}</Tag>}
          </Space>

          {!applied ? (
            <Card style={{ height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ textAlign: 'center', color: '#6b7280' }}>
                <Typography.Title level={4} style={{ color: '#ff4d4f' }}>Please select Cloud and Env</Typography.Title>
                <div>Please specify the Cloud and the Environment first.</div>
              </div>
            </Card>
          ) : renderActivePage()}
        </Content>
      </Layout>

      <Modal title={editingExternal || editingInternal ? 'Config Response Code' : 'Create Response Code'} open={createOpen} width={isExternal ? 760 : 820} onCancel={resetForm} onOk={isExternal ? saveExternal : saveInternal} okText="Save">
        <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
          {isExternal ? (
            <>
              <Form.Item name="path" label="Endpoint" rules={[{ required: true }]}><Select disabled={!!editingExternal} options={externalEndpointOptions} onChange={() => form.setFieldsValue({ bt: undefined, ability: undefined, orderRole: undefined, subState: undefined, mainState: undefined, responseCode: undefined })} /></Form.Item>
              <Form.Item name="bt" label="Business Type" rules={[{ required: true }]}><Select disabled={!!editingExternal || !selectedPath} options={externalBtOptions} onChange={() => form.setFieldsValue({ ability: undefined, orderRole: undefined, subState: undefined, mainState: undefined, responseCode: undefined })} /></Form.Item>
              <Form.Item name="ability" label="Ability" rules={[{ required: true }]}><Select disabled={!!editingExternal || !selectedBt} options={externalAbilityOptions} onChange={() => form.setFieldsValue({ orderRole: undefined, subState: undefined, mainState: undefined, responseCode: undefined })} /></Form.Item>
              <Form.Item label="Channel Response Code" required>
                <Space.Compact style={{ width: '100%' }}>
                  {selectedSubOrderMode && (
                    editingExternal ? <>
                      <Form.Item name="orderRole" hidden><Input /></Form.Item>
                      <div style={{ width: 165, display: 'flex', alignItems: 'center', paddingInline: 11, border: '1px solid #d9d9d9', background: '#fafafa' }}>
                        {orderRoleTag(selectedOrderRole)}
                      </div>
                    </> :
                      <Form.Item name="orderRole" noStyle rules={[{ required: true, message: 'Select Order Role' }]}>
                        <Select
                          options={valueOptions(['MAIN_ORDER', 'SUB_ORDER'])}
                          placeholder="Order Role"
                          style={{ width: 165 }}
                          onChange={() => form.setFieldsValue({ subState: undefined, mainState: undefined, responseCode: undefined })}
                        />
                      </Form.Item>
                  )}
                  <Form.Item name="channelResponseCode" noStyle rules={[{ required: true, message: 'Enter Channel Response Code' }]}>
                    <Input disabled={!!editingExternal} placeholder="Raw channel response code" />
                  </Form.Item>
                </Space.Compact>
                {selectedSubOrderMode && <Text type="secondary">Order Role is displayed as a semantic prefix; the raw channel response code remains unchanged.</Text>}
              </Form.Item>
              <Form.Item name="channelDescription" label="Description" rules={[{ required: true }]}><Input /></Form.Item>
            </>
          ) : (
            <>
              <Form.Item name="path" label="Endpoint" rules={[{ required: true }]}><Select disabled={!!editingInternal} options={internalEndpointOptions} onChange={() => form.setFieldsValue({ bt: undefined, ability: undefined, subState: undefined, mainState: undefined, responseCode: undefined })} /></Form.Item>
              <Form.Item name="bt" label="Business Type" rules={[{ required: true }]}><Select disabled={!!editingInternal || !selectedPath} options={internalBtOptions} onChange={() => form.setFieldsValue({ ability: undefined, subState: undefined, mainState: undefined, responseCode: undefined })} /></Form.Item>
              <Form.Item name="ability" label="Ability" rules={[{ required: true }]}><Select disabled={!!editingInternal || !selectedBt} options={internalAbilityOptions} onChange={() => form.setFieldsValue({ subState: undefined, mainState: undefined, responseCode: undefined })} /></Form.Item>
            </>
          )}
          {((isExternal && (!selectedSubOrderMode || selectedSubOrderMapping)) || (isInternal && selectedBt && selectedAbility)) && (
            <div style={{ marginBottom: 8 }}>
              <Button
                type="link"
                size="small"
                icon={<EyeOutlined />}
                disabled={!stateMachineName}
                onClick={() => setPreviewStateMachine(stateMachineName)}
                style={{ paddingLeft: 0 }}
              >
                {isNoStateMachine(stateMachineName)
                  ? 'State Machine: Not Applicable'
                  : `Preview State Machine${stateMachineName ? `: ${stateMachineName}` : ''}`}
              </Button>
              {isNoStateMachine(stateMachineName) && (
                <Text type="secondary">Legacy BT + Ability uses fixed legacy statuses.</Text>
              )}
            </div>
          )}
          {isExternal && selectedSubOrderMode && !selectedOrderRole && (
            <Alert type="info" showIcon message="Select MAIN_ORDER or SUB_ORDER to continue configuring the mapping result." style={{ marginBottom: 16 }} />
          )}
          {isInternal ? (
            <>
              <Form.Item name="mainState" label="Main State" rules={[{ required: true }]}>
                <Select
                  options={(['INIT', 'PENDING', 'TO_BE_VERIFY', 'SUCCESS', 'FAIL'] as MainState[]).map((value) => ({ label: value, value }))}
                  placeholder="Select Main State"
                  onChange={() => form.setFieldsValue({ responseCode: undefined, subState: undefined })}
                />
              </Form.Item>
              <Form.Item name="responseCode" label="Response Code" rules={[{ required: true }]}>
                <Select
                  disabled={!selectedMainState}
                  options={selectedMainState ? responseCodesByState[selectedMainState as MainState] : []}
                  placeholder={selectedMainState ? 'Select PP Code' : 'Select Main State first'}
                />
              </Form.Item>
              {!isNoStateMachine(stateMachineName) && (
                <Form.Item name="subState" label="Gateway Sub State" rules={[{ required: true, message: 'Select Gateway Sub State' }]}>
                  <Select
                    disabled={!selectedMainState}
                    options={modalSubStateOptions}
                    placeholder={selectedMainState ? `Select a sub-state mapped to ${selectedMainState}` : 'Select Main State first'}
                  />
                </Form.Item>
              )}
            </>
          ) : (
            <>
              {(!selectedSubOrderMode || selectedOrderRole) && <>
              {!selectedMainOrderMapping && !isNoStateMachine(stateMachineName) && <><Form.Item label="Gateway Sub State" required>
                <Space.Compact style={{ width: '100%' }}>
                  <Form.Item name="subState" noStyle rules={[{ required: true, message: 'Select Gateway Sub State' }]}>
                    <Select
                      disabled={!!editingExternal && subStateLocked}
                      options={modalSubStateOptions}
                      onChange={(value) => {
                        const nextMainState = mainStateForSubState(value);
                        if (!editingExternal || nextMainState !== editingExternal.mainState) form.setFieldsValue({ responseCode: undefined });
                      }}
                      placeholder="Loaded by Channel + BT + Ability"
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                  {editingExternal && <Button icon={subStateLocked ? <LockOutlined /> : <UnlockOutlined />} disabled={!subStateLocked && subStateChanged} onClick={() => setSubStateLocked((locked) => !locked)} style={{ width: 42 }} />}
                </Space.Compact>
              </Form.Item>
              {editingExternal && subStateChanged && <Alert type="warning" showIcon message="Approval required for Gateway Sub State change" description="The selected Gateway Sub State has changed. In PROD, this change must be submitted for approval. The field cannot be locked again until the change is saved or discarded." style={{ marginBottom: 16 }} />}</>}
              {selectedMainOrderMapping || isNoStateMachine(stateMachineName)
                ? <Form.Item name="mainState" label="Main State" rules={[{ required: true }]}><Select options={(['INIT', 'PENDING', 'TO_BE_VERIFY', 'SUCCESS', 'FAIL'] as MainState[]).map((value) => ({ label: value, value }))} placeholder="Select main state" /></Form.Item>
                : <Form.Item label="Main State"><Input value={currentMainState ?? ''} disabled placeholder="Auto-filled from selected Gateway Sub State" /></Form.Item>}
              <Form.Item name="responseCode" label="Response Code" rules={[{ required: true }]}><Select disabled={!currentMainState} options={currentMainState ? responseCodesByState[currentMainState] : []} /></Form.Item>
              </>}
            </>
          )}
          {!isExternal && (
            <>
              <Form.Item name="description" label="Description" rules={[{ required: true }]}><Input /></Form.Item>
              <Form.Item name="channelResponseCode" label="Channel Response Code"><Input maxLength={20} showCount placeholder="Sent to external channels" /></Form.Item>
              <Form.Item name="channelStatus" label="Channel Status"><Input maxLength={40} showCount placeholder="Sent to external channels" /></Form.Item>
              <Form.Item name="channelResponseMessage" label="Channel Response Message"><Input maxLength={60} showCount placeholder="Optional message sent to external channels" /></Form.Item>
              <Alert type="info" showIcon message="Channel Status, Channel Response Code and Channel Response Message are optional. Leave them empty to return the internal status, code and message directly." />
            </>
          )}
        </Form>
      </Modal>

      <Modal
        title="Submit Modification Reason"
        open={approvalOpen}
        okText="Submit for Approval"
        onOk={() => void submitExternalApproval()}
        onCancel={() => {
          setApprovalOpen(false);
          approvalForm.resetFields();
        }}
      >
        <Alert
          type="warning"
          showIcon
          message="Production changes require approval."
          description="Enter the reason for this Response Code mapping change. The submitted record can be reviewed in Change History."
          style={{ marginBottom: 16 }}
        />
        <Form form={approvalForm} layout="vertical">
          <Form.Item name="reason" label="Modification Reason" rules={[{ required: true, whitespace: true, message: 'Please enter a modification reason' }]}>
            <Input.TextArea rows={4} maxLength={200} showCount placeholder="Explain why this production mapping needs to change" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal title={editingRequery ? 'Modify Strategy' : 'Create Strategy'} open={requeryOpen} width={980} onCancel={resetRequeryForm} onOk={saveRequery} okText="Save">
        <Form form={requeryForm} labelCol={{ span: 7 }} wrapperCol={{ span: 17 }} style={{ marginTop: 12 }} initialValues={{ type: 'ALL' }}>
          <Form.Item label="Business Type">
            <Input value={selectedRequeryBt} disabled />
          </Form.Item>
          <Form.Item label="Ability">
            <Input value={selectedRequeryAbility} disabled />
          </Form.Item>
          <Form.Item label="Action">
            <Input value={selectedRequeryAction} disabled />
          </Form.Item>
          <Form.Item label="State Machine">
            <Space>
              <Input
                value={isNoStateMachine(requeryStateMachineName) ? 'No State Machine' : requeryStateMachineName}
                disabled
                style={{ width: 360 }}
              />
              <Button
                disabled={!requeryStateMachineName || isNoStateMachine(requeryStateMachineName)}
                onClick={() => setPreviewStateMachine(requeryStateMachineName)}
              >
                Preview
              </Button>
            </Space>
          </Form.Item>
          {requerySubOrderMode && (
            <Form.Item name="orderRole" label="Order Role" rules={[{ required: true, message: 'Select order role' }]}>
              <Radio.Group
                optionType="button"
                buttonStyle="solid"
                options={[
                  { label: 'MAIN_ORDER', value: 'MAIN_ORDER' },
                  { label: 'SUB_ORDER', value: 'SUB_ORDER' },
                ]}
              />
            </Form.Item>
          )}
          <Form.Item name="strategyName" label="Strategy Name" rules={[{ required: true }]}>
            <Input placeholder="Please enter strategy name" />
          </Form.Item>
          <Form.Item name="frequency" label="ReQuery Frequency" rules={[{ required: true }]}>
            <InputNumber min={1} style={{ width: '100%' }} addonAfter="s" placeholder="Enter frequency" />
          </Form.Item>
          <Form.Item label="Duration" required>
            <Space.Compact style={{ width: '100%' }}>
              <Form.Item name="durationMin" noStyle dependencies={['durationMax', 'orderRole']} rules={[{ required: true, message: 'Enter min duration' }, { validator: validateRequeryDurationMin }]}>
                <InputNumber style={{ width: '45%' }} placeholder="Min" />
              </Form.Item>
              <Input style={{ width: '10%', pointerEvents: 'none', textAlign: 'center' }} value="~" disabled />
              <Form.Item name="durationMax" noStyle dependencies={['durationMin', 'orderRole']} rules={[{ required: true, message: 'Enter max duration' }, { validator: validateRequeryDurationMax }]}>
                <InputNumber min={1} style={{ width: '45%' }} addonAfter="s" placeholder="Max" />
              </Form.Item>
            </Space.Compact>
          </Form.Item>
          {isNoStateMachine(requeryStateMachineName)
            ? <Form.Item name="mainState" label="Main State" rules={[{ required: true }]}><Select options={[{ label: 'PENDING', value: 'PENDING' }]} placeholder="Select main state" onChange={() => requeryForm.setFieldsValue({ responseCodes: undefined })} /></Form.Item>
            : <><Form.Item name="subState" label="Gateway Sub State" rules={[{ required: true }]}>
              <Select options={requerySubStateOptions} placeholder="Select sub state" onChange={() => requeryForm.setFieldsValue({ responseCodes: undefined })} />
            </Form.Item>
            <Form.Item label="Main State">
              <Input value={currentRequeryMainState ?? ''} disabled placeholder="Auto-filled from selected Gateway Sub State" />
            </Form.Item></>}
          <Form.Item name="type" label="type" rules={[{ required: true }]}>
            <Select
              placeholder="Select a response code"
              options={valueOptions(['ALL', 'Include', 'Exclude'])}
              onChange={(value) => {
                if (value === 'ALL') requeryForm.setFieldsValue({ responseCodes: [] });
              }}
            />
          </Form.Item>
          <Form.Item
            name="responseCodes"
            label="Response Code"
            rules={[{
              validator: (_, value) => selectedRequeryType === 'ALL' || (value && value.length > 0) ? Promise.resolve() : Promise.reject(new Error('Please select response codes')),
            }]}
          >
            <Select
              mode="multiple"
              disabled={selectedRequeryType === 'ALL'}
              placeholder={selectedRequeryType === 'ALL' ? 'All response codes' : 'Select response codes'}
              options={(currentRequeryMainState ? responseCodesByState[currentRequeryMainState] : responseCodesByState.PENDING).map((item) => ({ label: item.label, value: item.value }))}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Weight Config"
        open={!!runtimeConfigTarget}
        width={760}
        okText="Submit"
        okButtonProps={{ disabled: runtimeConfigTarget ? (runtimeConfigTarget.kind === 'group' ? openGroupRows(runtimeConfigTarget.ability).length === 0 : openMatchingRows(runtimeConfigTarget.endpoint).length === 0) : false }}
        onCancel={() => { setRuntimeConfigTarget(null); setRuntimeDraft({}); }}
        onOk={saveRuntimeConfig}
      >
        {runtimeConfigTarget && (
          <>
            <div className="flow-group-deploy-status-context">
              {runtimeConfigTarget.kind === 'group' ? (
                <Space size={28} wrap className="flow-group-deploy-status-line">
                  <span><strong>Business Type:</strong> {runtimeConfigTarget.ability.bt}</span>
                  <span><strong>Ability:</strong> {runtimeConfigTarget.ability.ability}</span>
                </Space>
              ) : (
                <Space size={28} wrap className="flow-group-deploy-status-line">
                  <span><strong>Path:</strong> {runtimeConfigTarget.endpoint.url}</span>
                </Space>
              )}
            </div>
            <Alert
              type="info"
              showIcon
              message={(runtimeConfigTarget.kind === 'group' ? openGroupRows(runtimeConfigTarget.ability) : openMatchingRows(runtimeConfigTarget.endpoint)).length
                ? `Only enabled ${runtimeConfigTarget.kind === 'group' ? 'Groups' : 'Matching records'} are shown. The total weight must equal 100%.`
                : `No ${runtimeConfigTarget.kind === 'group' ? 'Group' : 'Matching record'} is enabled. Enable one from the Runtime Status column before configuring weight.`}
              style={{ marginBottom: 16 }}
            />
            <Table
              rowKey="id"
              pagination={false}
              locale={{ emptyText: runtimeConfigTarget.kind === 'group' ? 'No enabled Group' : 'No enabled Matching record' }}
              dataSource={runtimeConfigTarget.kind === 'group' ? openGroupRows(runtimeConfigTarget.ability) : openMatchingRows(runtimeConfigTarget.endpoint)}
              columns={[
                { title: runtimeConfigTarget.kind === 'matching' ? 'Matching ID' : 'Group ID', dataIndex: 'label' },
                { title: 'Version', dataIndex: 'version', width: 180 },
                {
                  title: 'Weight',
                  width: 180,
                  render: (_: unknown, row: { id: string }) => (
                    <InputNumber
                      min={0}
                      max={100}
                      addonAfter="%"
                      value={runtimeDraft[row.id]?.weight}
                      onChange={(weight) => setRuntimeDraft((draft) => ({ ...draft, [row.id]: { ...(draft[row.id] ?? { enabled: true }), weight: Number(weight ?? 0) } }))}
                    />
                  ),
                },
              ]}
            />
          </>
        )}
      </Modal>

      <Modal
        title="Submit Runtime Change Reason"
        open={runtimeApprovalOpen}
        okText="Submit for Approval"
        onOk={() => void submitRuntimeApproval()}
        onCancel={() => {
          setRuntimeApprovalOpen(false);
          setPendingRuntimeDraft(null);
          setPendingGroupToggle(null);
          setPendingMatchingToggle(null);
          runtimeApprovalForm.resetFields();
        }}
      >
        <Alert type="warning" showIcon message="Production runtime changes require approval." style={{ marginBottom: 16 }} />
        <Form form={runtimeApprovalForm} layout="vertical">
          <Form.Item name="reason" label="Modification Reason" rules={[{ required: true, whitespace: true, message: 'Please enter a modification reason' }]}>
            <Input.TextArea rows={4} maxLength={200} showCount placeholder="Explain why this runtime config needs to change" />
          </Form.Item>
        </Form>
      </Modal>

      {renderRuntimeComponentDetailDrawer()}

      <Modal title="Change History" open={!!runtimeHistory} onCancel={() => setRuntimeHistory(null)} footer={<Button onClick={() => setRuntimeHistory(null)}>Close</Button>} width={980}>
        {runtimeHistory && (
          <>
            <Descriptions column={2} size="small" style={{ marginBottom: 16 }} items={[
              { key: 'kind', label: 'Runtime Type', children: runtimeHistory.kind },
              { key: 'title', label: 'Object', children: runtimeHistory.title },
              ...runtimeHistory.context.map((item) => ({ key: item.label, label: item.label, children: item.value })),
            ]} />
            <Table
              rowKey="version"
              pagination={false}
              dataSource={[
                ...runtimeApprovals
                  .filter((item) => item.changeType === 'status' && item.kind === (runtimeHistory.kind === 'Route Matching' ? 'matching' : 'group') && (!runtimeHistory.targetId || item.targetId === runtimeHistory.targetId))
                  .map((item) => ({
                    version: item.id,
                    runtimeStatus: `${item.changes[0]?.enabled ? 'On' : 'Off'}${item.approvalStatus === 'In Progress' ? ' (Pending Approval)' : ''}`,
                    operator: item.operator,
                    operationTime: item.operationTime,
                    approvalStatus: item.approvalStatus,
                    reason: item.reason,
                  })),
                { version: '20260707142000', runtimeStatus: runtimeHistory.enabled ? 'On' : 'Off', operator: 'admin', operationTime: '2026-07-07 14:20:00', approvalStatus: 'Approved', reason: '-' },
              ]}
              columns={[
                { title: 'Version', dataIndex: 'version', width: 170 },
                { title: 'Runtime Status', dataIndex: 'runtimeStatus', width: 150 },
                { title: 'Reason', dataIndex: 'reason', width: 220 },
                { title: 'Operator', dataIndex: 'operator', width: 150 },
                { title: 'Operation Time', dataIndex: 'operationTime', width: 190 },
                { title: 'Approval Status', dataIndex: 'approvalStatus', width: 150 },
              ]}
            />
          </>
        )}
      </Modal>

      <Modal
        className="event-operation-modal"
        title="Config Event Operation"
        open={!!editingEvent}
        onCancel={() => { setEditingEvent(null); eventForm.resetFields(); }}
        onOk={() => void saveEventConfig()}
        okText="Save"
        width={760}
      >
        <Form className="event-operation-form" form={eventForm} layout="horizontal" labelAlign="right" labelCol={{ span: 9 }} wrapperCol={{ span: 14 }}>
          {detailView?.type === 'event' && <>
            <Form.Item label="Channel Response Code">
              <Space size={6}>{orderRoleTag(detailView.record.orderRole)}<Text>{detailView.record.channelResponseCode}</Text></Space>
            </Form.Item>
            <Form.Item label="Response Code">
              <Text>{detailView.record.responseCode}</Text>
            </Form.Item>
            {detailView.record.orderRole !== 'MAIN_ORDER' && detailView.record.subState && <Form.Item label="Gateway Sub State">
              <Text>{detailView.record.subState}</Text>
            </Form.Item>}
            <Form.Item label="Main State">
              <Text>{detailView.record.mainState}</Text>
            </Form.Item>
          </>}
          <Form.Item name="eventType" label="Event Type" rules={[{ required: true, message: 'Select Event Type' }]}>
            <Select options={[
              {
                value: 'Closing Order',
                disabled: detailView?.type === 'event'
                  && editingEvent?.eventType !== 'Closing Order'
                  && !['TO_BE_VERIFY', 'PENDING'].includes(detailView.record.mainState),
                label: detailView?.type === 'event'
                  && editingEvent?.eventType !== 'Closing Order'
                  && !['TO_BE_VERIFY', 'PENDING'].includes(detailView.record.mainState)
                  ? 'Closing Order (only available for TO_BE_VERIFY or PENDING)'
                  : 'Closing Order',
              },
              { value: 'Approval' },
            ]} />
          </Form.Item>
          {selectedEventType === 'Closing Order' && <>
            <Form.Item name="pendingDuration" label="Pending Duration" rules={[{ required: true, message: 'Enter Pending Duration' }]}>
              <InputNumber min={1} precision={0} addonAfter="s" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="approvalRecords"
              label="Approval Records"
              valuePropName="fileList"
              getValueFromEvent={(event) => event?.fileList}
              rules={[{ required: true, message: 'Upload Approval Records' }]}
              extra="Only support upload file type: .jpg, .jpeg, .png, .pdf, .doc, .docx"
            >
              <Upload beforeUpload={() => false} maxCount={1} accept=".jpg,.jpeg,.png,.pdf,.doc,.docx">
                <Button icon={<UploadOutlined />}>Upload</Button>
              </Upload>
            </Form.Item>
          </>}
        </Form>
      </Modal>

      <Modal title="Bulk Operation" open={bulkOpen} onCancel={() => { setBulkOpen(false); bulkForm.resetFields(); }} onOk={() => { void bulkForm.validateFields().then(() => { setBulkOpen(false); bulkForm.resetFields(); message.success('Upload submitted'); }).catch(() => undefined); }} okText="OK" width={680}>
        <Form form={bulkForm} layout="vertical">
          <Form.Item name="endpoint" label="Endpoint" rules={[{ required: true }]}><Select options={isExternal ? externalEndpointOptions : internalEndpointOptions} onChange={() => bulkForm.setFieldsValue({ bt: undefined, ability: undefined })} /></Form.Item>
          <Form.Item name="bt" label="Business Type" rules={[{ required: true }]}><Select disabled={!bulkEndpoint} options={bulkBtOptions} onChange={() => bulkForm.setFieldsValue({ ability: undefined })} /></Form.Item>
          <Form.Item name="ability" label="Ability" rules={[{ required: true }]}><Select disabled={!bulkBt} options={bulkAbilityOptions} /></Form.Item>
          {isExternal && bulkSubOrderMode && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="Sub-order template column order"
              description={<>Order Role, Channel Response Code, Description, Gateway Sub State, Main State, Response Code. <b>Order Role</b> is required and accepts MAIN_ORDER or SUB_ORDER. MAIN_ORDER rows leave Gateway Sub State empty; SUB_ORDER rows use the linked state machine.</>}
            />
          )}
          {isExternal && bulkAbility && !bulkSubOrderMode && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="External → Internal template column order"
              description="Channel Response Code, Description, Gateway Sub State, Main State, Response Code. Order Role remains empty for non-sub-order capabilities."
            />
          )}
          {isInternal && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="Internal → External template column order"
              description="Main State, Response Code, Gateway Sub State, Description, Channel Status, Channel Response Code, Channel Response Message"
            />
          )}
          <Space><Button type="primary">Upload</Button><Button type="link">Download Template</Button></Space>
        </Form>
      </Modal>

      <Modal title="File List" open={fileListOpen} onCancel={() => setFileListOpen(false)} footer={<Button onClick={() => setFileListOpen(false)}>Close</Button>} width={760}>
        <Table rowKey="id" pagination={false} dataSource={fileRows} columns={[{ title: 'File Name', dataIndex: 'fileName' }, { title: 'Type', dataIndex: 'type', width: 120 }, { title: 'Operator', dataIndex: 'operator', width: 150 }, { title: 'Operation Time', dataIndex: 'operationTime', width: 190 }, { title: 'Operation', width: 120, render: (_, row) => <Button type="link" size="small" onClick={() => message.success(`Downloading ${row.fileName}`)}>Download</Button> }]} />
      </Modal>

      <Modal title="Change History" open={!!externalHistory || !!internalHistory} onCancel={() => { setExternalHistory(null); setInternalHistory(null); }} footer={<Button onClick={() => { setExternalHistory(null); setInternalHistory(null); }}>Close</Button>} width={1000}>
        {externalHistory && (
          <>
            <Descriptions column={2} size="small" style={{ marginBottom: 16 }} items={[{ key: 'path', label: 'Endpoint', children: externalHistory.path }, { key: 'bt', label: 'Business Type', children: externalHistory.bt }, { key: 'ability', label: 'Ability', children: externalHistory.ability }, { key: 'role', label: 'Order Role', children: externalHistory.orderRole ? orderRoleTag(externalHistory.orderRole) : '-' }, { key: 'crc', label: 'Channel Response Code', children: externalHistory.channelResponseCode }]} />
            <Table
              rowKey="version"
              pagination={false}
              dataSource={[
                ...approvalRequests.filter((item) => item.recordId === externalHistory.id).map((item) => ({
                  version: item.id,
                  description: item.description,
                  subState: item.subState,
                  mainState: item.mainState,
                  responseCode: item.responseCode ?? '-',
                  reason: item.reason,
                  operator: item.operator,
                  operationTime: item.operationTime,
                  approvalStatus: item.approvalStatus,
                })),
                { version: 1, description: externalHistory.channelDescription, subState: externalHistory.subState, mainState: externalHistory.mainState, responseCode: externalHistory.responseCode, reason: '-', operator: 'admin', operationTime: '2026-07-06 20:51:41', approvalStatus: '-' },
              ]}
              columns={[
                { title: 'Version', dataIndex: 'version', width: 160 },
                { title: 'Description', dataIndex: 'description' },
                { title: 'Gateway Sub State', dataIndex: 'subState', render: (value) => externalHistory.orderRole === 'MAIN_ORDER' ? '-' : value || '-' },
                { title: 'Main State', dataIndex: 'mainState', width: 130 },
                { title: 'Response Code', dataIndex: 'responseCode', width: 150 },
                { title: 'Reason', dataIndex: 'reason', width: 220 },
                { title: 'Operator', dataIndex: 'operator', width: 140 },
                { title: 'Operation Time', dataIndex: 'operationTime', width: 190 },
                {
                  title: 'Approval Status',
                  dataIndex: 'approvalStatus',
                  width: 160,
                  render: (status, row) => {
                    if (status === '-') return '-';
                    const approval = approvalRequests.find((item) => item.id === row.version);
                    return (
                      <Button
                        type="link"
                        size="small"
                        style={{ padding: 0 }}
                        onClick={() => {
                          setExternalHistory(null);
                          setDetailView({ type: 'approval', record: externalHistory, approval });
                        }}
                      >
                        {renderApprovalStatus(status)}
                      </Button>
                    );
                  },
                },
              ]}
            />
          </>
        )}
        {internalHistory && (
          <>
            <Descriptions column={2} size="small" style={{ marginBottom: 16 }} items={[{ key: 'path', label: 'Endpoint', children: internalHistory.path }, { key: 'bt', label: 'Business Type', children: internalHistory.bt }, { key: 'ability', label: 'Ability', children: internalHistory.ability }, { key: 'responseCode', label: 'Response Code', children: internalHistory.responseCode }, { key: 'state', label: 'Main State', children: internalHistory.mainState }]} />
            <Table rowKey="version" pagination={false} dataSource={[{ version: '20260528215545', description: internalHistory.description, channelStatus: internalHistory.channelStatus || '-', channelResponseCode: internalHistory.channelResponseCode || '-', operator: 'Abayomi Mustapha', operationTime: '2026-05-28 23:54:38', approvalStatus: 'Approved' }, { version: '1', description: internalHistory.description, channelStatus: internalHistory.channelStatus || '-', channelResponseCode: internalHistory.channelResponseCode || '-', operator: 'Abayomi Mustapha', operationTime: '2026-05-26 15:28:38', approvalStatus: '-' }]} columns={[{ title: 'Version', dataIndex: 'version', width: 160 }, { title: 'Description', dataIndex: 'description' }, { title: 'Channel Status', dataIndex: 'channelStatus', width: 170 }, { title: 'Channel Response Code', dataIndex: 'channelResponseCode', width: 210 }, { title: 'Operator', dataIndex: 'operator', width: 180 }, { title: 'Operation Time', dataIndex: 'operationTime', width: 190 }, { title: 'Approval Status', dataIndex: 'approvalStatus', width: 150 }]} />
          </>
        )}
      </Modal>

      <StateMachinePreviewModal
        open={Boolean(previewStateMachine)}
        stateMachine={previewStateMachine ?? ''}
        highlightedState={selectedSubState}
        onClose={() => setPreviewStateMachine(null)}
      />
    </Layout>
  );
}
