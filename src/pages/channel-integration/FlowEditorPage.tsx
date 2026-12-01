import React, { lazy, Suspense, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Input, Typography, Divider, Space, message, Collapse, Tag, Modal, Tabs, Select, Drawer, Radio, Switch, Tooltip } from 'antd';
import { ArrowLeftOutlined, SaveOutlined, CloudUploadOutlined, CheckCircleOutlined, DeleteOutlined, EditOutlined, CopyOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { ReactFlow, Background, Controls, MiniMap, Handle, Position, addEdge, MarkerType } from '@xyflow/react';
import type { Node, Edge, Connection } from '@xyflow/react';
import type { FlowCanvasEdge, FlowCanvasNode, InboundEndpoint } from './types';
import '@xyflow/react/dist/style.css';
import { useConfigIntegrationStore } from './configIntegrationStore';
import { useMatchCapabilityStore } from './matchCapabilityStore';
import { useChannelScopeStore } from './channelScopeStore';
import type { AuthType, AuthConfig, CredentialItem } from './channelScopeStore';
import ConditionFlowNode from './ConditionFlowNode';
import { conditionHandleId, isBranchConfigured } from './conditionFlowModel';
import CanvasContextPanel from './CanvasContextPanel';
import type { ReferenceConfigTarget } from './ReferenceGenerationDrawer';
import { componentByName, componentsForScope, componentScopeForTrigger } from './componentCatalog';
import type { ComponentDefinition } from './componentCatalog';

const CredentialDrawer = lazy(() => import('./sharedCredentialDrawer'));
const AuthenticationDrawer = lazy(() => import('./sharedAuthenticationDrawer'));
const HttpCallDrawer = lazy(() => import('./HttpCallDrawer'));
const S3UploadDrawer = lazy(() => import('./S3UploadDrawer'));
const TcpCallDrawer = lazy(() => import('./TcpCallDrawer'));
const LoadChannelMerchantInfoDrawer = lazy(() => import('./LoadChannelMerchantInfoDrawer'));
const ReferenceGenerationDrawer = lazy(() => import('./ReferenceGenerationDrawer'));
const InboundRequestDrawer = lazy(() => import('./InboundComponentDrawer').then((module) => ({ default: module.InboundRequestDrawer })));
const InboundResponseDrawer = lazy(() => import('./InboundComponentDrawer').then((module) => ({ default: module.InboundResponseDrawer })));
const ConditionConfigurationDrawer = lazy(() => import('./ConditionConfigurationDrawer'));
const ConditionNodeDrawer = lazy(() => import('./ConditionConfigurationDrawer').then((module) => ({ default: module.ConditionNodeDrawer })));
const StateMachinePreviewModal = lazy(() => import('./StateMachinePreviewModal'));
const ReturnConfiguredSpiResponseDrawer = lazy(() => import('./ReturnConfiguredSpiResponseDrawer'));

const { Text, Title } = Typography;

const EMPTY_AUTHENTICATIONS: AuthConfig[] = [];
const EMPTY_ENDPOINTS: InboundEndpoint[] = [];

const authTypeLabels: Record<AuthType, string> = {
  basic: 'Basic Auth',
  bearer: 'Bearer Token',
  custom: 'Custom Auth',
  oauth2: 'OAuth 2',
};

const authTypeColors: Record<AuthType, string> = {
  basic: 'blue',
  bearer: 'green',
  custom: 'purple',
  oauth2: 'orange',
};

// 组件面板
function ComponentLibraryPanel({
  components,
  componentCounts,
  onAddComponent,
}: {
  components: ComponentDefinition[];
  componentCounts: Record<string, number>;
  onAddComponent: (code: string) => void;
}) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [searchText, setSearchText] = useState('');

  const filteredComposites = components.filter(c =>
    c.alias.toLowerCase().includes(searchText.toLowerCase()) ||
    c.name.toLowerCase().includes(searchText.toLowerCase())
  );

  const handleDragStart = (e: React.DragEvent, name: string) => {
    e.dataTransfer.setData('application/reactflow', name);
    e.dataTransfer.effectAllowed = 'move';
  };

  if (!isExpanded) {
    return (
      <div
        onClick={() => setIsExpanded(true)}
        style={{
          width: 32,
          height: '100%',
          background: '#fafafa',
          borderRight: '1px solid #f0f0f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          writingMode: 'vertical-rl',
          textOrientation: 'mixed',
          fontSize: 12,
          fontWeight: 500,
          color: '#666',
          gap: 4,
        }}
      >
        <span>Component Library</span>
        <span style={{ fontSize: 14 }}>→</span>
      </div>
    );
  }

  return (
    <div style={{
      width: 304,
      height: '100%',
      background: '#fff',
      borderRight: '1px solid #f0f0f0',
      display: 'flex',
      flexDirection: 'column',
    }}>
      <div style={{ padding: '8px 12px', borderBottom: '1px solid #f0f0f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontWeight: 600, fontSize: 13 }}>Component Library</span>
        <Button type="text" size="small" onClick={() => setIsExpanded(false)}>← Collapse</Button>
      </div>

      <div style={{ padding: '8px 12px', borderBottom: '1px solid #f0f0f0' }}>
        <Input
          placeholder="Search components..."
          prefix={<span style={{ color: '#999', fontSize: 12 }}>🔍</span>}
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          size="small"
        />
      </div>

      <div style={{ padding: '4px 12px', background: '#e6f7ff', fontSize: 10, color: '#1890ff', textAlign: 'center' }}>
        Drag or click a component to add it
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: 8 }}>
        {filteredComposites.map(c => {
          const unavailable = c.status === 0 || (componentCounts[c.name] ?? 0) >= c.usageCount;
          return <div
                key={c.id}
                draggable={!unavailable}
                onDragStart={(e) => !unavailable && handleDragStart(e, c.name)}
                onClick={() => !unavailable && onAddComponent(c.name)}
                style={{
                  padding: '8px 12px',
                  marginBottom: 6,
                  border: '1px solid #e8e8e8',
                  borderRadius: 6,
                  cursor: unavailable ? 'not-allowed' : 'grab',
                  fontSize: 12,
                  transition: 'all 0.2s',
                  background: unavailable ? '#f6f7f9' : '#fff',
                  opacity: unavailable ? 0.58 : 1,
                }}
                onMouseEnter={(e) => {
                  if (!unavailable) { e.currentTarget.style.borderColor = '#1890ff'; e.currentTarget.style.background = '#e6f7ff'; }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = '#e8e8e8';
                  e.currentTarget.style.background = unavailable ? '#f6f7f9' : '#fff';
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 500 }}>{c.name}</div>
                    <div style={{ color: '#888', fontSize: 10 }}>{c.alias}</div>
                  </div>
                  <Tag color={c.status === 0 ? 'default' : c.usageCount === 1 ? 'default' : 'green'} style={{ fontSize: 9, margin: 0, height: 20 }}>
                    {c.status === 0 ? 'Legacy' : c.usageCount === 1 ? 'Single Use' : 'Multiple'}
                  </Tag>
                </div>
              </div>
        })}

        {filteredComposites.length === 0 && (
          <Text type="secondary" style={{ fontSize: 12 }}>No matching components</Text>
        )}
      </div>
    </div>
  );
}

// 画布中的节点组件
function FlowNodeComponent({ data }: { id: string; data: any }) {
  const isConfigured = data.isConfigured;
  const nodeName = data.name;
  const [isHovered, setIsHovered] = useState(false);
  const [showContextMenu, setShowContextMenu] = useState(false);
  const [contextMenuPos, setContextMenuPos] = useState({ x: 0, y: 0 });

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenuPos({ x: e.clientX, y: e.clientY });
    setShowContextMenu(true);
  };

  return (
    <div
      style={{
        border: `1.5px solid ${isConfigured ? '#52c41a' : '#d9d9d9'}`,
        borderRadius: 8,
        background: isConfigured ? '#fafff0' : '#fafafa',
        padding: '10px 14px',
        minWidth: 220,
        position: 'relative',
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onContextMenu={handleContextMenu}
      onClick={() => { console.log('Node clicked, code:', data.code, 'onConfig:', data.onConfig); data.onConfig?.(); }}
    >
      <Handle type="target" position={Position.Top} style={{ background: '#1890ff' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 12, color: isConfigured ? '#52c41a' : '#999' }}>{isConfigured ? '●' : '○'}</span>
        <span style={{ flex: 1, fontWeight: 600, fontSize: 12 }}>{nodeName}</span>
        {isConfigured && <CheckCircleOutlined style={{ color: '#52c41a', fontSize: 12 }} />}
        {data.isDraggable !== false && isHovered && (
          <div
            onClick={(e) => { e.stopPropagation(); data.onDelete?.(); }}
            style={{
              cursor: 'pointer',
              padding: 4,
              borderRadius: 4,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = '#fff1f0'}
            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
          >
            <DeleteOutlined style={{ color: '#ff4d4f', fontSize: 14 }} />
          </div>
        )}
      </div>
      {data.description && <div style={{ color: '#8c8c8c', fontSize: 10, margin: '3px 0 0 20px' }}>{data.description}</div>}
      {!['directResponse', 'directSpiResponse', 'returnConfiguredSpiResponse'].includes(String(data.code)) && <Handle type="source" position={Position.Bottom} style={{ background: '#1890ff' }} />}

      {showContextMenu && (
        <>
          <div
            style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 999 }}
            onClick={() => setShowContextMenu(false)}
          />
          <div
            style={{
              position: 'fixed',
              top: contextMenuPos.y,
              left: contextMenuPos.x,
              zIndex: 1000,
              background: '#fff',
              border: '1px solid #d9d9d9',
              borderRadius: 8,
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              padding: 4,
              minWidth: 160,
            }}
          >
            <div
              style={{ padding: '8px 12px', cursor: 'pointer', borderRadius: 4, display: 'flex', alignItems: 'center', gap: 8 }}
              onClick={() => { data.onConfig?.(); setShowContextMenu(false); }}
              onMouseEnter={(e) => e.currentTarget.style.background = '#f5f5f5'}
              onMouseLeave={(e) => e.currentTarget.style.background = '#fff'}
            >
              <EditOutlined /> Configure node
            </div>
            <div style={{ height: 1, background: '#f0f0f0', margin: '4px 0' }} />
            <div
              style={{ padding: '8px 12px', cursor: 'pointer', color: '#ff4d4f', borderRadius: 4, display: 'flex', alignItems: 'center', gap: 8 }}
              onClick={() => { data.onDelete?.(); setShowContextMenu(false); }}
              onMouseEnter={(e) => e.currentTarget.style.background = '#fff1f0'}
              onMouseLeave={(e) => e.currentTarget.style.background = '#fff'}
            >
              <DeleteOutlined /> Delete node
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const nodeTypes = { flowNode: FlowNodeComponent, conditionNode: ConditionFlowNode };

// Context面板组件
function ContextPanel({
  spiData,
  endpoints,
  credentials,
  globalVariables,
  orderVariables,
  generatedFields,
  authentications,
  onFieldSelect,
  isMappingActive,
  onAddGeneratedField,
  onAddGlobalVar,
  onAddOrderVar,
  onAddCredential,
  onAddAuthentication,
  onEditCredential,
  onEditAuthentication,
  onRefresh,
}: {
  spiData?: { businessType: string; ability: string; action: string };
  endpoints: any[];
  credentials: any[];
  globalVariables: any[];
  orderVariables: any[];
  generatedFields: any[];
  authentications: any[];
  onFieldSelect?: (fieldPath: string) => void;
  isMappingActive?: boolean;
  onAddGeneratedField?: () => void;
  onAddGlobalVar?: () => void;
  onAddOrderVar?: () => void;
  onAddCredential?: () => void;
  onAddAuthentication?: () => void;
  onEditCredential?: (cred: CredentialItem) => void;
  onEditAuthentication?: (auth: AuthConfig) => void;
  onRefresh?: () => void;
}) {
  const [isSampleModalOpen, setIsSampleModalOpen] = useState(false);

  const spiSampleData = spiData ? {
    title: `${spiData.businessType} × ${spiData.ability} × ${spiData.action}`,
    request: {
      fields: [
        { name: 'amount', type: 'Number', required: true, example: 10000, description: 'Transaction amount in the smallest currency unit' },
        { name: 'currency', type: 'String', required: true, example: 'NGN', description: 'ISO 4217 currency code' },
        { name: 'reference', type: 'String', required: true, example: 'TXN_20240115_ABC123', description: 'Unique merchant transaction reference' },
        { name: 'accountNumber', type: 'String', required: true, example: '1234567890', description: 'Target account number' },
        { name: 'bankCode', type: 'String', required: true, example: '044', description: 'Bank code' },
      ],
      example: { amount: 10000, currency: 'NGN', reference: 'TXN_20240115_ABC123', accountNumber: '1234567890', bankCode: '044' }
    },
    response: {
      SUCCESS: {
        fields: [
          { name: 'status', type: 'String', example: 'SUCCESS', description: 'Transaction status' },
          { name: 'reference', type: 'String', example: 'TXN_20240115_ABC123', description: 'Transaction reference' },
          { name: 'providerReference', type: 'String', example: 'PSK_987654321', description: 'Provider reference' },
        ],
        example: { status: 'SUCCESS', reference: 'TXN_20240115_ABC123', providerReference: 'PSK_987654321' }
      },
      FAIL: {
        fields: [
          { name: 'status', type: 'String', example: 'FAIL', description: 'Transaction status' },
          { name: 'errorCode', type: 'String', example: 'INSUFFICIENT_FUNDS', description: 'Error code' },
          { name: 'errorMessage', type: 'String', example: 'Account has insufficient funds', description: 'Error description' },
        ],
        example: { status: 'FAIL', errorCode: 'INSUFFICIENT_FUNDS', errorMessage: 'Account has insufficient funds' }
      },
    }
  } : null;

  const spiFields = spiData ? {
    request: {
      amount: '10000',
      currency: 'NGN',
      reference: 'TXN_20240115_ABC123',
      accountNumber: '1234567890',
      bankCode: '044',
      bank: {
        code: '{{spi.request.bankCode}}',
        account_number: '{{spi.request.accountNumber}}'
      }
    },
    response: {
      status: true,
      message: 'Charge attempted',
      data: {
        reference: 'ch_123456',
        status: 'pending',
        amount: 10000,
        currency: 'NGN'
      }
    }
  } : null;

  const renderEmptyState = (msg: string, hint: string) => (
    <div style={{ padding: '8px', background: '#fafafa', borderRadius: 6, fontSize: 11 }}>
      <div style={{ color: '#999', marginBottom: 4 }}>{msg}</div>
      <div style={{ color: '#bbb', fontSize: 10 }}>{hint}</div>
    </div>
  );

  // Helper function to render hierarchical JSON fields
  const getFieldType = (value: any): string => {
    if (value && typeof value === 'object') {
      if (Array.isArray(value)) return 'array';
      return 'object';
    }
    return typeof value;
  };

  const renderJsonFields = (obj: any, prefix: string, baseColor: string, depth: number = 0, isRequired: boolean = false): React.ReactNode[] => {
    if (!obj || typeof obj !== 'object') return [];
    const lines: React.ReactNode[] = [];
    const indent = depth * 16;

    Object.keys(obj).forEach(key => {
      const value = obj[key];
      const fieldPath = prefix ? `${prefix}.${key}` : key;
      const isObject = value && typeof value === 'object' && !Array.isArray(value);
      const isArray = Array.isArray(value);
      const fieldType = getFieldType(value);

      lines.push(
        <div
          key={fieldPath}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '3px 4px',
            paddingLeft: indent + 4,
            color: baseColor,
            cursor: isMappingActive ? 'pointer' : 'default',
            fontWeight: isMappingActive ? 500 : 400,
            background: isMappingActive ? (depth === 0 ? '#e6f7ff' : 'transparent') : 'transparent',
            borderRadius: 4,
            fontSize: 11,
          }}
          onClick={() => isMappingActive && onFieldSelect?.(`endpoint.${fieldPath}`)}
        >
          {depth > 0 && <span style={{ color: '#ddd', marginRight: 2 }}>├─</span>}
          <span style={{ fontWeight: 500, minWidth: 80 }}>{key}</span>
          <Tag style={{ fontSize: 9, margin: 0 }}>{fieldType}</Tag>
          {isRequired && <Tag color="red" style={{ fontSize: 9, margin: 0 }}>Required</Tag>}
        </div>
      );

      if (isObject) {
        lines.push(...renderJsonFields(value, fieldPath, baseColor, depth + 1, isRequired));
      } else if (isArray && value.length > 0 && typeof value[0] === 'object') {
        lines.push(...renderJsonFields(value[0], `${fieldPath}[0]`, baseColor, depth + 1, false));
      }
    });

    return lines;
  };

  // Parse JSON sample to extract fields with hierarchy
  const parseJsonToFields = (jsonStr: string): any => {
    if (!jsonStr) return null;
    try {
      return JSON.parse(jsonStr);
    } catch {
      return null;
    }
  };

  // Mapping active indicator
  const mappingActiveBanner = isMappingActive ? (
    <div style={{
      background: '#e6f7ff',
      border: '1px solid #91d5ff',
      borderRadius: 4,
      padding: '8px 12px',
      marginBottom: 12,
      fontSize: 12,
      color: '#1890ff',
      display: 'flex',
      alignItems: 'center',
      gap: 8,
    }}>
      <span>📌</span>
      <span>Mapping mode is active. Select a Context field to complete the mapping.</span>
    </div>
  ) : null;

  const collapseItems = [
    {
      key: 'spi',
      label: <Space><span>🔵</span><span>SPI</span></Space>,
      children: !spiData ? (
          <Text type="secondary" style={{ fontSize: 11 }}>No SPI fields</Text>
        ) : (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Tag color="blue">{spiData.businessType} × {spiData.ability} × {spiData.action}</Tag>
              <Space size={4}>
                <Button type="text" size="small" onClick={() => setIsSampleModalOpen(true)}>Sample</Button>
                <Button type="text" size="small" icon={<DeleteOutlined />} danger />
              </Space>
            </div>
            {spiFields && (
              <div style={{ fontSize: 10 }}>
                <div style={{ fontWeight: 500, marginBottom: 4, color: '#1890ff' }}>🔵 spi.request</div>
                {renderJsonFields(spiFields.request, 'spi.request', '#1890ff')}
                <div style={{ fontWeight: 500, margin: '8px 0 4px', color: '#722ed1' }}>🟣 spi.response</div>
                {renderJsonFields(spiFields.response, 'spi.response', '#722ed1')}
              </div>
            )}
          </div>
        ),
    },
    {
      key: 'generatedFields',
      label: (
        <Space>
          <span>🟢</span>
          <span>Generated Fields</span>
          <Button type="text" size="small" icon={<PlusOutlined />} onClick={(e) => { e.stopPropagation(); onAddGeneratedField?.(); }} style={{ padding: '0 4px', height: 20 }} />
        </Space>
      ),
      children: generatedFields.length === 0 ? (
        renderEmptyState('No Generated Fields', 'Use + to create one')
      ) : (
        <table style={{ width: '100%', fontSize: 11 }}>
          <thead>
            <tr style={{ background: '#fafafa' }}>
              <th style={{ padding: '2px 4px', textAlign: 'left' }}>Field</th>
              <th style={{ padding: '2px 4px', textAlign: 'left' }}>Generation Type</th>
            </tr>
          </thead>
          <tbody>
            {generatedFields.map((g: any, idx: number) => (
              <tr
                key={idx}
                style={{
                  cursor: isMappingActive ? 'pointer' : 'default',
                  background: isMappingActive ? '#f6ffed' : 'transparent',
                }}
                onClick={() => isMappingActive && onFieldSelect?.(`generatedFields.${g.name}`)}
              >
                <td style={{ padding: '2px 4px' }}>
                  <Tag color="green" style={{ fontSize: 10 }}>{g.name}</Tag>
                </td>
                <td style={{ padding: '2px 4px', color: '#666' }}>
                  {g.generationType || '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ),
    },
    {
      key: 'globalVar',
      label: (
        <Space>
          <span>📝</span>
          <span>Global Variable</span>
          <Button type="text" size="small" icon={<PlusOutlined />} onClick={(e) => { e.stopPropagation(); onAddGlobalVar?.(); }} style={{ padding: '0 4px', height: 20 }} />
        </Space>
      ),
      children: globalVariables.length === 0 ? (
        renderEmptyState('No Global Variable', 'Use + to create one')
      ) : (
        globalVariables.map((g: any, idx: number) => (
          <div
            key={idx}
            style={{
              padding: '2px 0',
              fontSize: 11,
              cursor: isMappingActive ? 'pointer' : 'default',
              background: isMappingActive ? '#fffbe6' : 'transparent',
              borderRadius: 4,
            }}
            onClick={() => isMappingActive && onFieldSelect?.(`globalVariables.${g.name}`)}
          >
            <Tag color="yellow">{g.name}</Tag>
            <span style={{ color: '#666' }}>= {g.value}</span>
          </div>
        ))
      ),
    },
    {
      key: 'endpoint',
      label: <Space><span>🌐</span><span>Endpoint</span></Space>,
      children: endpoints.length === 0 ? (
        renderEmptyState('No Endpoint', 'Configure one in the HTTP Call component')
      ) : (
        endpoints.map(ep => {
          const requestObj = parseJsonToFields(ep.requestSample);
          const responseObj = parseJsonToFields(ep.responseSample);
          return (
            <div key={ep.id} style={{ padding: '4px 0', fontSize: 11, marginBottom: 8 }}>
              <div style={{ fontWeight: 500, marginBottom: 2 }}>{ep.name}</div>
              <div style={{ color: '#888', marginBottom: 4 }}>{ep.method} {ep.url}</div>
              <div style={{ marginBottom: 6 }}>
                <div style={{ fontWeight: 500, marginBottom: 2, color: '#1890ff', fontSize: 10 }}>Request</div>
                {requestObj && renderJsonFields(requestObj, `endpoint.${ep.id}.request`, '#1890ff')}
              </div>
              <div>
                <div style={{ fontWeight: 500, marginBottom: 2, color: '#722ed1', fontSize: 10 }}>Response</div>
                {responseObj && renderJsonFields(responseObj, `endpoint.${ep.id}.response`, '#722ed1')}
              </div>
            </div>
          );
        })
      ),
    },
    {
      key: 'credential',
      label: <Space><span>🔐</span><span>Credential</span><Button type="text" size="small" icon={<PlusOutlined />} onClick={(event) => { event.stopPropagation(); onAddCredential?.(); }} style={{ padding: '0 4px', height: 20 }} /></Space>,
      children: credentials.length === 0 ? (
        renderEmptyState('No Credential', 'Use + to create one')
      ) : (
        credentials.map((c: CredentialItem, idx: number) => (
          <div key={idx} style={{ padding: '2px 0', fontSize: 11, cursor: 'pointer' }}
            onClick={() => onEditCredential?.(c)}>
            <Tag color="blue">{c.key}</Tag>
            <span style={{ color: '#666' }}>{c.description || ''}</span>
          </div>
        ))
      ),
    },
    {
      key: 'authentication',
      label: <Space><span>🛡️</span><span>Authentication</span><Button type="text" size="small" icon={<PlusOutlined />} onClick={(event) => { event.stopPropagation(); onAddAuthentication?.(); }} style={{ padding: '0 4px', height: 20 }} /></Space>,
      children: authentications.length === 0 ? (
        renderEmptyState('No Authentication', 'Use + to create one')
      ) : (
        authentications.map((a: AuthConfig, idx: number) => (
          <div key={idx} style={{ padding: '2px 0', fontSize: 11, cursor: 'pointer' }}
            onClick={() => onEditAuthentication?.(a)}>
            <Tag color={authTypeColors[a.type]}>{a.name}</Tag>
            <span style={{ color: '#666' }}>{authTypeLabels[a.type]} v{a.version}</span>
          </div>
        ))
      ),
    },
  ];

  const phaseThreeContextItems = [
    collapseItems.find((item) => item.key === 'spi'),
    collapseItems.find((item) => item.key === 'globalVar'),
    {
      key: 'orderVariable',
      label: <Space><span>📦</span><span>Order Variable</span><Button type="text" size="small" icon={<PlusOutlined />} onClick={(event) => { event.stopPropagation(); onAddOrderVar?.(); }} style={{ padding: '0 4px', height: 20 }} /></Space>,
      children: orderVariables.length === 0 ? renderEmptyState('No Order Variable', 'Use + to create one') : orderVariables.map((item: any) => <div key={item.name} style={{ padding: '2px 0', fontSize: 11 }}><Tag color="cyan">{item.name}</Tag><span style={{ color: '#666' }}>= {item.value}</span></div>),
    },
    collapseItems.find((item) => item.key === 'credential'),
    collapseItems.find((item) => item.key === 'authentication'),
  ].filter(Boolean) as typeof collapseItems;

  return (
    <div style={{ width: 272, borderRight: '1px solid #f0f0f0', background: '#fff', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '8px 12px', borderBottom: '1px solid #f0f0f0', fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span>Context</span>
        <Button type="text" size="small" icon={<ReloadOutlined />} aria-label="Refresh Context" onClick={onRefresh} />
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: 8 }}>
        {mappingActiveBanner}
        <Collapse defaultActiveKey={['spi', 'globalVar']} ghost items={phaseThreeContextItems} />
      </div>

      <Modal
        title={<Space><span>SPI Message Sample</span><Tag color="blue">{spiSampleData?.title}</Tag></Space>}
        open={isSampleModalOpen}
        onCancel={() => setIsSampleModalOpen(false)}
        footer={null}
        width={720}
      >
        {spiSampleData && (
          <Tabs
            defaultActiveKey="request"
            items={[
              {
                key: 'request',
                label: 'Request Sample',
                children: (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                      <Button size="small" icon={<CopyOutlined />} onClick={() => {
                        navigator.clipboard.writeText(JSON.stringify(spiSampleData.request.example, null, 2));
                      }}>Copy</Button>
                    </div>
                    <pre style={{ background: '#fafafa', padding: 16, borderRadius: 8, fontSize: 12, maxHeight: 400, overflow: 'auto' }}>
{JSON.stringify(spiSampleData.request.example, null, 2)}
                    </pre>
                    <Divider style={{ margin: '16px 0' }} />
                    <Text type="secondary" style={{ fontSize: 11 }}>Field Description:</Text>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, marginTop: 8 }}>
                      <thead>
                        <tr style={{ background: '#fafafa' }}>
                          <th style={{ padding: '4px 8px', textAlign: 'left' }}>Field</th>
                          <th style={{ padding: '4px 8px', textAlign: 'left' }}>Type</th>
                          <th style={{ padding: '4px 8px', textAlign: 'center' }}>Required</th>
                          <th style={{ padding: '4px 8px', textAlign: 'left' }}>Example</th>
                          <th style={{ padding: '4px 8px', textAlign: 'left' }}>Description</th>
                        </tr>
                      </thead>
                      <tbody>
                        {spiSampleData.request.fields.map((f, idx) => (
                          <tr key={idx}>
                            <td style={{ padding: '4px 8px' }}><Text code>{f.name}</Text></td>
                            <td style={{ padding: '4px 8px' }}>{f.type}</td>
                            <td style={{ padding: '4px 8px', textAlign: 'center' }}>{f.required ? '✓' : 'Optional'}</td>
                            <td style={{ padding: '4px 8px' }}><Text type="secondary">{f.example}</Text></td>
                            <td style={{ padding: '4px 8px' }}>{f.description}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ),
              },
              {
                key: 'response',
                label: 'Response Sample',
                children: (
                  <div>
                    <Tabs
                      defaultActiveKey="SUCCESS"
                      items={[
                        {
                          key: 'SUCCESS',
                          label: <Tag color="green">SUCCESS</Tag>,
                          children: (
                            <div>
                              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                                <Button size="small" icon={<CopyOutlined />} onClick={() => {
                                  navigator.clipboard.writeText(JSON.stringify(spiSampleData.response.SUCCESS.example, null, 2));
                                }}>Copy</Button>
                              </div>
                              <pre style={{ background: '#f6ffed', padding: 16, borderRadius: 8, fontSize: 12, maxHeight: 300, overflow: 'auto' }}>
{JSON.stringify(spiSampleData.response.SUCCESS.example, null, 2)}
                              </pre>
                            </div>
                          ),
                        },
                        {
                          key: 'FAIL',
                          label: <Tag color="red">FAIL</Tag>,
                          children: (
                            <div>
                              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                                <Button size="small" icon={<CopyOutlined />} onClick={() => {
                                  navigator.clipboard.writeText(JSON.stringify(spiSampleData.response.FAIL.example, null, 2));
                                }}>Copy</Button>
                              </div>
                              <pre style={{ background: '#fff2f0', padding: 16, borderRadius: 8, fontSize: 12, maxHeight: 300, overflow: 'auto' }}>
{JSON.stringify(spiSampleData.response.FAIL.example, null, 2)}
                              </pre>
                            </div>
                          ),
                        },
                      ]}
                    />
                  </div>
                ),
              },
            ]}
          />
        )}
      </Modal>
    </div>
  );
}

void ContextPanel;

// Network 组件配置抽屉
function NetworkConfigDrawer({
  visible,
  code,
  name,
  endpoints: _externalEndpoints,
  generatedFields,
  channelCode,
  isMappingActive,
  onMappingActiveChange,
  onMappingContextChange,
  activeMappingContext,
  selectedContextField,
  onFieldSelect,
  onClose,
  onSave,
}: {
  visible: boolean;
  code: string;
  name: string;
  endpoints: any[];
  generatedFields: any[];
  channelCode?: string;
  isMappingActive?: boolean;
  onMappingActiveChange?: (active: boolean) => void;
  onMappingContextChange?: (context: { section: string; rowIndex: number } | null) => void;
  activeMappingContext?: { section: string; rowIndex: number } | null;
  selectedContextField?: string | null;
  onFieldSelect?: (fieldPath: string) => void;
  onClose: () => void;
  onSave: (config: any) => void;
}) {
  const [activeTab, setActiveTab] = useState('endpointBasicInfo');
  const networkAuthOptions = useChannelScopeStore((s) => channelCode
    ? s.authenticationsByChannel[channelCode]
    : undefined) ?? EMPTY_AUTHENTICATIONS;
  const [localMappingContext, setLocalMappingContext] = useState<{ section: string; rowIndex: number } | null>(null);
  // Use prop if provided, otherwise use local state
  const effectiveMappingContext = activeMappingContext !== undefined ? activeMappingContext : localMappingContext;
  const setEffectiveMappingContext = activeMappingContext !== undefined ? (onMappingContextChange ?? setLocalMappingContext) : setLocalMappingContext;
  // Ref to store the pending context for field selection
  const pendingContextRef = useRef<{ section: string; rowIndex: number } | null>(null);

  // localConfig stores the endpoint configuration (single endpoint per network)
  const [localConfig, setLocalConfig] = useState<any>({
    // Endpoint basic info - path is the endpoint name
    path: '',
    method: 'POST',
    protocol: 'HTTPS',
    // Security
    authId: null as string | null,
    signature: { enabled: false, algorithm: '', fields: [], secretSource: '', writeTo: 'header', headerName: '' },
    encrypt: '',
    decrypt: '',
    verify: '',
    // Request fields with inline mapping
    requestFields: [],
    // Response fields with inline mapping
    responseFields: [],
    // Response Code
    responseCodeFields: [],
    responseMessageFields: [],
  });

  // Sync mapping active state to parent via callback
  useEffect(() => {
    if (effectiveMappingContext) {
      pendingContextRef.current = effectiveMappingContext;
      onMappingActiveChange?.(true);
    }
  }, [effectiveMappingContext, onMappingActiveChange]);

  // When isMappingActive becomes false, check if we have a pending context that needs clearing
  useEffect(() => {
    if (!isMappingActive && pendingContextRef.current) {
      pendingContextRef.current = null;
    }
  }, [isMappingActive]);

  // Watch selectedContextField prop - when parent sets this, update local config
  useEffect(() => {
    if (selectedContextField && pendingContextRef.current) {
      const context = pendingContextRef.current;
      const { section, rowIndex } = context;
      setLocalConfig((prev: any) => {
        const currentData = prev[section] || [];
        const newData = [...currentData];
        newData[rowIndex] = { ...newData[rowIndex], spiField: selectedContextField };
        return { ...prev, [section]: newData };
      });
      pendingContextRef.current = null;
      onFieldSelect?.(selectedContextField);
    }
  }, [selectedContextField, onFieldSelect]);

  const updateConfig = useCallback((updates: any) => {
    setLocalConfig((prev: any) => ({ ...prev, ...updates }));
  }, []);

  // Add request field with inline mapping
  const handleAddRequestField = () => {
    const newField = { id: Date.now(), fieldName: '', spiField: '', mappingMode: 'direct' };
    setLocalConfig((prev: any) => ({
      ...prev,
      requestFields: [...prev.requestFields, newField],
    }));
  };

  // Add response field with inline mapping
  const handleAddResponseField = () => {
    const newField = { id: Date.now(), fieldName: '', spiField: '', mappingMode: 'direct' };
    setLocalConfig((prev: any) => ({
      ...prev,
      responseFields: [...prev.responseFields, newField],
    }));
  };

  // Activate mapping mode for a specific field
  const handleActivateMapping = (section: string, rowIndex: number) => {
    const context = { section, rowIndex };
    pendingContextRef.current = context;
    setEffectiveMappingContext(context);
    onMappingActiveChange?.(true);
  };

  const handleSave = () => {
    onSave(localConfig);
    onClose();
  };

  // Endpoint Basic Info Tab - single endpoint per network, path is the name
  const renderEndpointBasicInfoTab = () => (
    <div style={{ maxHeight: 500, overflow: 'auto' }}>
      <Text strong style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>Endpoint Basic Information</Text>

      {/* Basic Info - Path is the endpoint name */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 16 }}>
        <div>
          <Text type="secondary" style={{ fontSize: 11 }}>Path (Endpoint Name)</Text>
          <Input
            size="small"
            placeholder="/v3/charge"
            value={localConfig.path}
            onChange={e => updateConfig({ path: e.target.value })}
          />
        </div>
        <div>
          <Text type="secondary" style={{ fontSize: 11 }}>Method</Text>
          <Select
            size="small"
            style={{ width: '100%' }}
            value={localConfig.method}
            onChange={(val: any) => updateConfig({ method: val })}
          >
            <Select.Option value="GET">GET</Select.Option>
            <Select.Option value="POST">POST</Select.Option>
            <Select.Option value="PUT">PUT</Select.Option>
            <Select.Option value="DELETE">DELETE</Select.Option>
          </Select>
        </div>
        <div>
          <Text type="secondary" style={{ fontSize: 11 }}>Protocol</Text>
          <Select
            size="small"
            style={{ width: '100%' }}
            value={localConfig.protocol}
            onChange={(val: any) => updateConfig({ protocol: val })}
          >
            <Select.Option value="HTTP">HTTP</Select.Option>
            <Select.Option value="HTTPS">HTTPS</Select.Option>
          </Select>
        </div>
      </div>
    </div>
  );

  // Security Tab - Auth, Signature, Encrypt, Decrypt, Verify
  const renderSecurityTab = () => (
    <div style={{ maxHeight: 500, overflow: 'auto' }}>
      <Text strong style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>Security</Text>

      <div style={{ marginBottom: 16 }}>
        <Text strong style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>Authentication</Text>
        <Select
          size="small"
          style={{ width: 300 }}
          placeholder="Select Authentication"
          value={localConfig.authId}
          onChange={(val: any) => updateConfig({ authId: val })}
          allowClear
        >
          {networkAuthOptions.length === 0 && (
            <Select.Option value="" disabled>
              No Authentication configured — add one from Context
            </Select.Option>
          )}
          {networkAuthOptions.map((a) => (
            <Select.Option key={a.id} value={a.id}>
              {a.name} ({authTypeLabels[a.type]})
            </Select.Option>
          ))}
        </Select>
        {networkAuthOptions.length === 0 && (
          <div style={{ marginTop: 4, fontSize: 10, color: '#999' }}>
            No Authentication configured. Use the + button in Context to create one.
          </div>
        )}
      </div>

      {/* Signature - 加签 */}
      <div style={{ marginBottom: 16 }}>
        <Text strong style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>Signature</Text>
        <Space>
          <Switch
            size="small"
            checked={localConfig.signature?.enabled}
            onChange={(val: any) => updateConfig({ signature: { ...localConfig.signature, enabled: val } })}
          />
          <Text type="secondary" style={{ fontSize: 11 }}>Enabled</Text>
        </Space>
        {localConfig.signature?.enabled && (
          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Select
              size="small"
              placeholder="Algorithm"
              style={{ width: 150 }}
              value={localConfig.signature?.algorithm}
              onChange={(val: any) => updateConfig({ signature: { ...localConfig.signature, algorithm: val } })}
            >
              <Select.Option value="HMAC-SHA256">HMAC-SHA256</Select.Option>
              <Select.Option value="HMAC-SHA512">HMAC-SHA512</Select.Option>
              <Select.Option value="RSA-SHA256">RSA-SHA256</Select.Option>
            </Select>
            <Input
              size="small"
              placeholder="Fields (comma separated)"
              value={localConfig.signature?.fields?.join(', ') || ''}
              onChange={(e: any) => updateConfig({ signature: { ...localConfig.signature, fields: e.target.value.split(',') } })}
            />
            <Input
              size="small"
              placeholder="Secret source"
              value={localConfig.signature?.secretSource || ''}
              onChange={(e: any) => updateConfig({ signature: { ...localConfig.signature, secretSource: e.target.value } })}
            />
          </div>
        )}
      </div>

      {/* Encrypt / Decrypt */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
        <div>
          <Text strong style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>Encryption</Text>
          <Select
            size="small"
            style={{ width: '100%' }}
            placeholder="Select"
            value={localConfig.encrypt}
            onChange={(val: any) => updateConfig({ encrypt: val })}
            allowClear
          >
            <Select.Option value="AES-256-GCM">AES-256-GCM</Select.Option>
            <Select.Option value="DES">DES</Select.Option>
          </Select>
        </div>
        <div>
          <Text strong style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>Decryption</Text>
          <Select
            size="small"
            style={{ width: '100%' }}
            placeholder="Select"
            value={localConfig.decrypt}
            onChange={(val: any) => updateConfig({ decrypt: val })}
            allowClear
          >
            <Select.Option value="AES-256-GCM">AES-256-GCM</Select.Option>
            <Select.Option value="DES">DES</Select.Option>
          </Select>
        </div>
      </div>

      {/* Verify - 验签 */}
      <div>
        <Text strong style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>Signature Verification</Text>
        <Select
          size="small"
          style={{ width: '100%' }}
          placeholder="Select"
          value={localConfig.verify}
          onChange={(val: any) => updateConfig({ verify: val })}
          allowClear
        >
          <Select.Option value="RSA-SHA256">RSA-SHA256</Select.Option>
        </Select>
      </div>
    </div>
  );

  // Request Fields Tab - with inline SPI mapping
  const renderRequestTab = () => (
    <div style={{ maxHeight: 500, overflow: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Text strong style={{ fontSize: 12 }}>Request Field Mapping</Text>
        <Button type="link" size="small" icon={<PlusOutlined />} onClick={handleAddRequestField}>Add Field</Button>
      </div>

      {localConfig.requestFields.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 16, color: '#999', background: '#fafafa', borderRadius: 4 }}>
          No Request fields configured
        </div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead>
            <tr style={{ background: '#fafafa' }}>
              <th style={{ padding: '4px 8px', textAlign: 'left', borderBottom: '1px solid #f0f0f0', width: '35%' }}>Field Name</th>
              <th style={{ padding: '4px 8px', textAlign: 'left', borderBottom: '1px solid #f0f0f0', width: '40%' }}>SPI Field</th>
              <th style={{ width: 40 }}></th>
            </tr>
          </thead>
          <tbody>
            {localConfig.requestFields.map((item: any, idx: number) => (
              <tr key={item.id || idx}>
                <td style={{ padding: '2px' }}>
                  <Input
                    size="small"
                    placeholder="Field name"
                    value={item.fieldName}
                    onChange={e => {
                      const newData = [...localConfig.requestFields];
                      newData[idx] = { ...newData[idx], fieldName: e.target.value };
                      updateConfig({ requestFields: newData });
                    }}
                  />
                </td>
                <td style={{ padding: '2px' }}>
                  <div
                    style={{
                      width: '100%',
                      padding: '4px 8px',
                      border: '1px solid #d9d9d9',
                      borderRadius: 4,
                      fontSize: 11,
                      cursor: 'pointer',
                      background: item.spiField ? '#fafafa' : '#fff',
                      color: item.spiField ? '#333' : '#bfbfbf',
                    }}
                    onClick={() => handleActivateMapping('requestFields', idx)}
                  >
                    {item.spiField || 'Select an SPI field'}
                  </div>
                </td>
                <td>
                  <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => {
                    updateConfig({ requestFields: localConfig.requestFields.filter((_: any, i: number) => i !== idx) });
                  }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );

  // Response Fields Tab - with inline SPI mapping
  const renderResponseTab = () => (
    <div style={{ maxHeight: 500, overflow: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Text strong style={{ fontSize: 12 }}>Response Field Mapping</Text>
        <Button type="link" size="small" icon={<PlusOutlined />} onClick={handleAddResponseField}>Add Field</Button>
      </div>

      {localConfig.responseFields.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 16, color: '#999', background: '#fafafa', borderRadius: 4 }}>
          No Response fields configured
        </div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead>
            <tr style={{ background: '#fafafa' }}>
              <th style={{ padding: '4px 8px', textAlign: 'left', borderBottom: '1px solid #f0f0f0', width: '35%' }}>Field Name</th>
              <th style={{ padding: '4px 8px', textAlign: 'left', borderBottom: '1px solid #f0f0f0', width: '40%' }}>SPI Field</th>
              <th style={{ width: 40 }}></th>
            </tr>
          </thead>
          <tbody>
            {localConfig.responseFields.map((item: any, idx: number) => (
              <tr key={item.id || idx}>
                <td style={{ padding: '2px' }}>
                  <Input
                    size="small"
                    placeholder="Field name"
                    value={item.fieldName}
                    onChange={e => {
                      const newData = [...localConfig.responseFields];
                      newData[idx] = { ...newData[idx], fieldName: e.target.value };
                      updateConfig({ responseFields: newData });
                    }}
                  />
                </td>
                <td style={{ padding: '2px' }}>
                  <div
                    style={{
                      width: '100%',
                      padding: '4px 8px',
                      border: '1px solid #d9d9d9',
                      borderRadius: 4,
                      fontSize: 11,
                      cursor: 'pointer',
                      background: item.spiField ? '#fafafa' : '#fff',
                      color: item.spiField ? '#333' : '#bfbfbf',
                    }}
                    onClick={() => handleActivateMapping('responseFields', idx)}
                  >
                    {item.spiField || 'Select an SPI field'}
                  </div>
                </td>
                <td>
                  <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => {
                    updateConfig({ responseFields: localConfig.responseFields.filter((_: any, i: number) => i !== idx) });
                  }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );

  // Response Code Tab
  const renderResponseCodeTab = () => (
    <div style={{ maxHeight: 500, overflow: 'auto' }}>
      <Divider style={{ marginTop: 0 }}>Response Code Composition</Divider>
      <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>
        Select Response fields and join them with # to compose the Response Code.
      </Text>

      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text strong style={{ fontSize: 12 }}>Code Fields</Text>
          <Button type="link" size="small" icon={<PlusOutlined />} onClick={() => {
            updateConfig({ responseCodeFields: [...localConfig.responseCodeFields, { field: '', alias: '' }] });
          }}>Add Field</Button>
        </div>
        {localConfig.responseCodeFields.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 16, color: '#999', background: '#fafafa', borderRadius: 4 }}>
            No Code fields configured
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
            <thead>
              <tr style={{ background: '#fafafa' }}>
                <th style={{ padding: '4px 8px', textAlign: 'left', borderBottom: '1px solid #f0f0f0' }}>Field</th>
                <th style={{ padding: '4px 8px', textAlign: 'left', borderBottom: '1px solid #f0f0f0' }}>Alias</th>
                <th style={{ width: 40 }}></th>
              </tr>
            </thead>
            <tbody>
              {localConfig.responseCodeFields.map((item: any, idx: number) => (
                <tr key={idx}>
                  <td style={{ padding: '4px' }}>
                    <Select size="small" style={{ width: '100%' }} placeholder="Select field" value={item.field} onChange={val => {
                      const newFields = [...localConfig.responseCodeFields];
                      newFields[idx] = { ...newFields[idx], field: val };
                      updateConfig({ responseCodeFields: newFields });
                    }}>
                      <Select.OptGroup label="🔵 channelResponse">
                        <Select.Option value="channelResponse.status">status</Select.Option>
                        <Select.Option value="channelResponse.code">code</Select.Option>
                        <Select.Option value="channelResponse.message">message</Select.Option>
                      </Select.OptGroup>
                      <Select.OptGroup label="🟢 generatedFields">
                        {generatedFields.map((f: any) => (
                          <Select.Option key={f.name} value={`generatedFields.${f.name}`}>{f.name}</Select.Option>
                        ))}
                      </Select.OptGroup>
                    </Select>
                  </td>
                  <td style={{ padding: '4px' }}>
                    <Input size="small" placeholder="Alias" value={item.alias} onChange={e => {
                      const newFields = [...localConfig.responseCodeFields];
                      newFields[idx] = { ...newFields[idx], alias: e.target.value };
                      updateConfig({ responseCodeFields: newFields });
                    }} />
                  </td>
                  <td>
                    <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => {
                      updateConfig({ responseCodeFields: localConfig.responseCodeFields.filter((_: any, i: number) => i !== idx) });
                    }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {localConfig.responseCodeFields.length > 0 && (
          <div style={{ marginTop: 8, padding: '8px 12px', background: '#e6f7ff', borderRadius: 4, fontFamily: 'monospace', fontSize: 11 }}>
            Preview: {localConfig.responseCodeFields.map((f: any) => f.alias || f.field).join(' # ')}
          </div>
        )}
      </div>

      <Divider>Response Message Composition</Divider>
      <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>
        Select Response fields to compose the Response Message.
      </Text>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text strong style={{ fontSize: 12 }}>Message Fields</Text>
          <Button type="link" size="small" icon={<PlusOutlined />} onClick={() => {
            updateConfig({ responseMessageFields: [...localConfig.responseMessageFields, { field: '', separator: ' ' }] });
          }}>Add Field</Button>
        </div>
        {localConfig.responseMessageFields.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 16, color: '#999', background: '#fafafa', borderRadius: 4 }}>
            No Message fields configured
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
            <thead>
              <tr style={{ background: '#fafafa' }}>
                <th style={{ padding: '4px 8px', textAlign: 'left', borderBottom: '1px solid #f0f0f0' }}>Field</th>
                <th style={{ padding: '4px 8px', textAlign: 'left', borderBottom: '1px solid #f0f0f0' }}>Separator</th>
                <th style={{ width: 40 }}></th>
              </tr>
            </thead>
            <tbody>
              {localConfig.responseMessageFields.map((item: any, idx: number) => (
                <tr key={idx}>
                  <td style={{ padding: '4px' }}>
                    <Select size="small" style={{ width: '100%' }} placeholder="Select field" value={item.field} onChange={val => {
                      const newFields = [...localConfig.responseMessageFields];
                      newFields[idx] = { ...newFields[idx], field: val };
                      updateConfig({ responseMessageFields: newFields });
                    }}>
                      <Select.OptGroup label="🔵 channelResponse">
                        <Select.Option value="channelResponse.status">status</Select.Option>
                        <Select.Option value="channelResponse.message">message</Select.Option>
                        <Select.Option value="channelResponse.description">description</Select.Option>
                      </Select.OptGroup>
                    </Select>
                  </td>
                  <td style={{ padding: '4px' }}>
                    <Input size="small" placeholder="Separator" value={item.separator} onChange={e => {
                      const newFields = [...localConfig.responseMessageFields];
                      newFields[idx] = { ...newFields[idx], separator: e.target.value };
                      updateConfig({ responseMessageFields: newFields });
                    }} style={{ width: 80 }} />
                  </td>
                  <td>
                    <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => {
                      updateConfig({ responseMessageFields: localConfig.responseMessageFields.filter((_: any, i: number) => i !== idx) });
                    }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {localConfig.responseMessageFields.length > 0 && (
          <div style={{ marginTop: 8, padding: '8px 12px', background: '#e6f7ff', borderRadius: 4, fontFamily: 'monospace', fontSize: 11 }}>
            Preview: {localConfig.responseMessageFields.map((f: any) => f.field.split('.').pop()).join(' + ')}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <Drawer
      title={<Space><span>Configure {name}</span><Tag color="blue">{code}</Tag></Space>}
      placement="right"
      width={650}
      open={visible}
      onClose={onClose}
      extra={
        <Space>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="primary" onClick={handleSave}>Save</Button>
        </Space>
      }
    >
      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          { key: 'endpointBasicInfo', label: 'Endpoint Basic Info' },
          { key: 'request', label: 'Request' },
          { key: 'response', label: 'Response' },
          { key: 'security', label: 'Security' },
          { key: 'code', label: 'Response Code' },
        ]}
      />
      <div style={{ marginTop: 16 }}>
        {activeTab === 'endpointBasicInfo' && renderEndpointBasicInfoTab()}
        {activeTab === 'request' && renderRequestTab()}
        {activeTab === 'response' && renderResponseTab()}
        {activeTab === 'security' && renderSecurityTab()}
        {activeTab === 'code' && renderResponseCodeTab()}
      </div>
    </Drawer>
  );
}

// Edge Condition Drawer - for configuring condition on edge from Condition node
function EdgeConditionDrawer({
  visible,
  edge,
  nodes,
  onClose,
  onSave,
}: {
  visible: boolean;
  edge: Edge | null;
  nodes: Node[];
  onClose: () => void;
  onSave: (edgeId: string, condition: { conditions: any[]; defaultAction: string }) => void;
}) {
  const [conditions, setConditions] = useState<any[]>([
    { id: '1', field: '', operator: '==', value: '', logic: 'AND' }
  ]);
  const [defaultAction, setDefaultAction] = useState<string>('skip');

  useEffect(() => {
    if (visible) {
      if (edge?.data?.condition) {
        const savedCondition = edge.data.condition as { conditions?: any[]; defaultAction?: string };
        setConditions(savedCondition.conditions || [{ id: '1', field: '', operator: '==', value: '', logic: 'AND' }]);
        setDefaultAction(savedCondition.defaultAction || 'skip');
      } else {
        setConditions([{ id: '1', field: '', operator: '==', value: '', logic: 'AND' }]);
        setDefaultAction('skip');
      }
    }
  }, [visible, edge]);

  const targetNode = nodes.find(n => n.id === edge?.target);

  const operatorOptions = [
    { value: '==', label: '==' },
    { value: '!=', label: '!=' },
    { value: '>', label: '>' },
    { value: '<', label: '<' },
    { value: '>=', label: '>=' },
    { value: '<=', label: '<=' },
    { value: 'contains', label: 'contains' },
    { value: 'startsWith', label: 'startsWith' },
    { value: 'isEmpty', label: 'isEmpty' },
    { value: 'isNotEmpty', label: 'isNotEmpty' },
  ];

  const fieldSourceOptions = [
    { label: 'channelResponse.status', value: 'channelResponse.status' },
    { label: 'channelResponse.message', value: 'channelResponse.message' },
    { label: 'channelResponse.code', value: 'channelResponse.code' },
    { label: 'channelResponse.data', value: 'channelResponse.data' },
    { label: 'spi.request.amount', value: 'spi.request.amount' },
    { label: 'spi.request.currency', value: 'spi.request.currency' },
    { label: 'spi.request.reference', value: 'spi.request.reference' },
  ];

  const updateCondition = (idx: number, updates: any) => {
    const newConditions = [...conditions];
    newConditions[idx] = { ...newConditions[idx], ...updates };
    setConditions(newConditions);
  };

  const addCondition = () => {
    setConditions([...conditions, { id: String(Date.now()), field: '', operator: '==', value: '', logic: 'AND' }]);
  };

  const removeCondition = (idx: number) => {
    setConditions(conditions.filter((_, i) => i !== idx));
  };

  const handleSave = () => {
    if (edge) {
      onSave(edge.id, { conditions: conditions.filter(c => c.field), defaultAction });
    }
    onClose();
  };

  return (
    <Drawer
      title={<Space>
        <span>Configure Branch Conditions</span>
        <Tag color="orange">Condition → {String(targetNode?.data?.name || 'Unknown')}</Tag>
      </Space>}
      placement="right"
      width={500}
      open={visible}
      onClose={onClose}
      extra={
        <Space>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="primary" onClick={handleSave}>Save</Button>
        </Space>
      }
    >
      <div style={{ marginBottom: 16 }}>
        <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>
          Use this branch when the following conditions are met.
        </Text>

        {conditions.map((cond, idx) => (
          <div key={cond.id} style={{ marginBottom: 12, padding: 12, background: '#fafafa', borderRadius: 6, border: '1px solid #e8e8e8' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Text strong style={{ fontSize: 11 }}>Condition {idx + 1}</Text>
              {idx > 0 && (
                <Select
                  size="small"
                  value={cond.logic}
                  onChange={(val) => updateCondition(idx, { logic: val })}
                  style={{ width: 70 }}
                >
                  <Select.Option value="AND">AND</Select.Option>
                  <Select.Option value="OR">OR</Select.Option>
                </Select>
              )}
              {conditions.length > 1 && (
                <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => removeCondition(idx)} />
              )}
            </div>
            <Space direction="horizontal" size={8}>
              <Select
                placeholder="Field"
                value={cond.field}
                onChange={(val) => updateCondition(idx, { field: val })}
                style={{ width: 160 }}
                allowClear
              >
                {fieldSourceOptions.map(opt => (
                  <Select.Option key={opt.value} value={opt.value}>{opt.label}</Select.Option>
                ))}
              </Select>
              <Select
                value={cond.operator}
                onChange={(val) => updateCondition(idx, { operator: val })}
                style={{ width: 80 }}
              >
                {operatorOptions.map(op => (
                  <Select.Option key={op.value} value={op.value}>{op.label}</Select.Option>
                ))}
              </Select>
              {!['isEmpty', 'isNotEmpty'].includes(cond.operator) && (
                <Input
                  placeholder="Value"
                  value={cond.value}
                  onChange={(e) => updateCondition(idx, { value: e.target.value })}
                  style={{ width: 100 }}
                />
              )}
            </Space>
          </div>
        ))}

        <Button type="link" size="small" icon={<PlusOutlined />} onClick={addCondition}>
          Add Condition
        </Button>
      </div>

      <Divider style={{ margin: '16px 0' }} />

      <div>
        <Text strong style={{ fontSize: 12 }}>Default Behavior</Text>
        <Radio.Group
          value={defaultAction}
          onChange={(e) => setDefaultAction(e.target.value)}
          style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}
        >
          <Radio value="skip">
            <span>Skip this branch and continue</span>
          </Radio>
          <Radio value="fallback">
            <span>Use the default branch</span>
          </Radio>
          <Radio value="abort">
            <span>Stop the Flow with an error</span>
          </Radio>
        </Radio.Group>
      </div>
    </Drawer>
  );
}

void EdgeConditionDrawer;

// Generated Field Drawer
function GeneratedFieldDrawer({
  visible,
  field,
  onClose,
  onSave,
}: {
  visible: boolean;
  field: { name: string; generationType: string; format?: string; timezone?: string } | null;
  onClose: () => void;
  onSave: (field: any) => void;
}) {
  const [fieldName, setFieldName] = useState(field?.name || '');
  const [generationType, setGenerationType] = useState(field?.generationType || 'timestamp');
  const [timezone, setTimezone] = useState(field?.timezone || 'Asia/Shanghai');
  const [format, setFormat] = useState(field?.format || 'yyyy-MM-dd HH:mm:ss');

  useEffect(() => {
    if (visible) {
      setFieldName(field?.name || '');
      setGenerationType(field?.generationType || 'timestamp');
      setTimezone(field?.timezone || 'Asia/Shanghai');
      setFormat(field?.format || 'yyyy-MM-dd HH:mm:ss');
    }
  }, [visible, field]);

  const generationTypeOptions = [
    { value: 'timestamp', label: 'Generate timestamp' },
    { value: 'currentTimeMillis', label: 'Generate current time millis' },
    { value: 'digitalRandom', label: 'Generate digital random number' },
    { value: 'characterRandom', label: 'Generate character random number' },
    { value: 'callbackUrl', label: 'Generate callback url' },
  ];

  const timeFormatOptions = [
    { value: 'yyyy-MM-dd HH:mm:ss', label: 'yyyy-MM-dd HH:mm:ss' },
    { value: "yyyy-MM-dd'T'HH:mm:ss", label: "yyyy-MM-dd'T'HH:mm:ss" },
    { value: "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", label: "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'" },
    { value: "yyyy-MM-dd'T'HH:mm:ss.SSSXXX", label: "yyyy-MM-dd'T'HH:mm:ss.SSSXXX" },
    { value: "yyyy-MM-dd'T'HH:mm:ssXXX", label: "yyyy-MM-dd'T'HH:mm:ssXXX" },
    { value: 'yyyyMMdd', label: 'yyyyMMdd' },
    { value: 'yyyyMMddHHmmss', label: 'yyyyMMddHHmmss' },
  ];

  const timezoneOptions = [
    { value: 'Asia/Shanghai', label: 'Asia/Shanghai (UTC+8)' },
    { value: 'UTC', label: 'UTC (UTC+0)' },
    { value: 'America/New_York', label: 'America/New_York (UTC-5)' },
    { value: 'Europe/London', label: 'Europe/London (UTC+0)' },
    { value: 'Asia/Tokyo', label: 'Asia/Tokyo (UTC+9)' },
  ];

  const handleSave = () => {
    onSave({
      name: fieldName,
      generationType,
      ...(generationType === 'timestamp' && { timezone, format }),
    });
    onClose();
  };

  return (
    <Drawer
      title={<Space><span>Configure Generated Field</span><Tag color="green">{fieldName || 'New Field'}</Tag></Space>}
      placement="right"
      width={450}
      open={visible}
      onClose={onClose}
      extra={
        <Space>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="primary" onClick={handleSave}>Save</Button>
        </Space>
      }
    >
      <div style={{ marginBottom: 16 }}>
        <Text strong style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>Field Name</Text>
        <Input
          placeholder="Enter field name"
          value={fieldName}
          onChange={(e) => setFieldName(e.target.value)}
        />
      </div>

      <div style={{ marginBottom: 16 }}>
        <Text strong style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>Generation Type</Text>
        <Select
          style={{ width: '100%' }}
          value={generationType}
          onChange={(val) => {
            setGenerationType(val);
            if (val !== 'timestamp') {
              setFormat('');
              setTimezone('');
            } else {
              setTimezone('Asia/Shanghai');
              setFormat('yyyy-MM-dd HH:mm:ss');
            }
          }}
        >
          {generationTypeOptions.map(opt => (
            <Select.Option key={opt.value} value={opt.value}>{opt.label}</Select.Option>
          ))}
        </Select>
      </div>

      {generationType === 'timestamp' && (
        <>
          <div style={{ marginBottom: 16 }}>
            <Text strong style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>Time Zone</Text>
            <Select
              style={{ width: '100%' }}
              value={timezone}
              onChange={setTimezone}
            >
              {timezoneOptions.map(opt => (
                <Select.Option key={opt.value} value={opt.value}>{opt.label}</Select.Option>
              ))}
            </Select>
          </div>

          <div style={{ marginBottom: 16 }}>
            <Text strong style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>Timestamp Format</Text>
            <Select
              style={{ width: '100%' }}
              value={format}
              onChange={setFormat}
            >
              {timeFormatOptions.map(opt => (
                <Select.Option key={opt.value} value={opt.value}>{opt.label}</Select.Option>
              ))}
            </Select>
          </div>
        </>
      )}
    </Drawer>
  );
}

// Global Variable Drawer
function GlobalVarDrawer({
  visible,
  variable,
  title = 'Global Variable',
  onClose,
  onSave,
}: {
  visible: boolean;
  variable: { name: string; value: string } | null;
  title?: string;
  onClose: () => void;
  onSave: (variable: any) => void;
}) {
  const [varName, setVarName] = useState(variable?.name || '');
  const [varValue, setVarValue] = useState(variable?.value || '');

  useEffect(() => {
    if (visible) {
      setVarName(variable?.name || '');
      setVarValue(variable?.value || '');
    }
  }, [visible, variable]);

  const handleSave = () => {
    onSave({ name: varName, value: varValue });
    onClose();
  };

  return (
    <Drawer
      title={<Space><span>Configure {title}</span><Tag color="gold">{varName || `New ${title}`}</Tag></Space>}
      placement="right"
      width={400}
      open={visible}
      onClose={onClose}
      extra={
        <Space>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="primary" onClick={handleSave}>Save</Button>
        </Space>
      }
    >
      <div style={{ marginBottom: 16 }}>
        <Text strong style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>Name</Text>
        <Input
          placeholder={`Enter ${title.toLowerCase()} name`}
          value={varName}
          onChange={(e) => setVarName(e.target.value)}
        />
      </div>

      <div style={{ marginBottom: 16 }}>
        <Text strong style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>Value</Text>
        <Input
          placeholder="Enter value"
          value={varValue}
          onChange={(e) => setVarValue(e.target.value)}
        />
      </div>
    </Drawer>
  );
}

// SPI选择弹窗
function SpiSelectModal({
  visible,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  onClose: () => void;
  onConfirm: (spi: { businessType: string; ability: string; action: string }) => void;
}) {
  const [businessType, setBusinessType] = useState<string | null>(null);
  const [ability, setAbility] = useState<string | null>(null);
  const [action, setAction] = useState<string | null>(null);

  const businessTypes = ['DEPOSIT', 'WITHDRAWAL', 'REFUND', 'TRANSFER', 'QUERY'];
  const abilitiesByBusinessType: Record<string, string[]> = {
    DEPOSIT: ['wallet', 'card', 'account'],
    WITHDRAWAL: ['card', 'account'],
    REFUND: ['wallet', 'card'],
    TRANSFER: ['wallet', 'card', 'account'],
    QUERY: ['wallet', 'card', 'account'],
  };
  const actionsByAbility: Record<string, string[]> = {
    wallet: ['pay', 'refund', 'transfer', 'query'],
    card: ['pay', 'withdraw', 'refund', 'query'],
    account: ['pay', 'withdraw', 'transfer', 'query'],
  };

  const handleConfirm = () => {
    if (businessType && ability && action) {
      onConfirm({ businessType, ability, action });
      setBusinessType(null);
      setAbility(null);
      setAction(null);
      onClose();
    }
  };

  const handleClose = () => {
    setBusinessType(null);
    setAbility(null);
    setAction(null);
    onClose();
  };

  return (
    <Modal
      title="Select SPI"
      open={visible}
      onCancel={handleClose}
      onOk={handleConfirm}
      okText="Confirm"
      cancelText="Cancel"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 16 }}>
        <div>
          <Text type="secondary" style={{ fontSize: 12, marginBottom: 8, display: 'block' }}>Business Type</Text>
          <Select
            placeholder="Select Business Type"
            style={{ width: '100%' }}
            value={businessType}
            onChange={(val) => { setBusinessType(val); setAbility(null); setAction(null); }}
          >
            {businessTypes.map(bt => (
              <Select.Option key={bt} value={bt}>{bt}</Select.Option>
            ))}
          </Select>
        </div>
        <div>
          <Text type="secondary" style={{ fontSize: 12, marginBottom: 8, display: 'block' }}>Ability</Text>
          <Select
            placeholder={businessType ? "Select Ability" : "Select Business Type first"}
            style={{ width: '100%' }}
            value={ability}
            onChange={(val) => { setAbility(val); setAction(null); }}
            disabled={!businessType}
          >
            {(businessType ? abilitiesByBusinessType[businessType] : []).map(ab => (
              <Select.Option key={ab} value={ab}>{ab}</Select.Option>
            ))}
          </Select>
        </div>
        <div>
          <Text type="secondary" style={{ fontSize: 12, marginBottom: 8, display: 'block' }}>Action</Text>
          <Select
            placeholder={ability ? "Select Action" : "Select Ability first"}
            style={{ width: '100%' }}
            value={action}
            onChange={setAction}
            disabled={!ability}
          >
            {(ability ? actionsByAbility[ability] : []).map(ac => (
              <Select.Option key={ac} value={ac}>{ac}</Select.Option>
            ))}
          </Select>
        </div>
      </div>
    </Modal>
  );
}

export default function FlowEditorPage() {
  const params = useParams<{
    channelCode: string;
    bt: string;
    ability: string;
    versionId: string;
    flowId: string;
  }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);

  const [, setSpiData] = useState<{ businessType: string; ability: string; action: string } | undefined>({
    businessType: 'DEPOSIT',
    ability: 'card',
    action: 'pay',
  });
  const [showSpiModal, setShowSpiModal] = useState(false);

  // Outbound request drawer state
  const [showHttpCallDrawer, setShowHttpCallDrawer] = useState(false);
  const [showS3UploadDrawer, setShowS3UploadDrawer] = useState(false);
  const [showNetworkDrawer, setShowNetworkDrawer] = useState(false);
  const [placeholderComponent, setPlaceholderComponent] = useState<string | null>(null);
  const [showTcpCallDrawer, setShowTcpCallDrawer] = useState(false);
  const [showLoadChannelMerchantInfoDrawer, setShowLoadChannelMerchantInfoDrawer] = useState(false);
  const [referenceConfigTarget, setReferenceConfigTarget] = useState<ReferenceConfigTarget | null>(null);
  const [showInboundRequestDrawer, setShowInboundRequestDrawer] = useState(false);
  const [showInboundResponseDrawer, setShowInboundResponseDrawer] = useState(false);
  const [showConfiguredSpiResponseDrawer, setShowConfiguredSpiResponseDrawer] = useState(false);
  const [showConditionNodeDrawer, setShowConditionNodeDrawer] = useState(false);
  const [selectedConfigNodeId, setSelectedConfigNodeId] = useState<string | null>(null);
  const [selectedConditionNodeId, setSelectedConditionNodeId] = useState<string | null>(null);

  // Edge condition config modal state
  const [showEdgeConditionDrawer, setShowEdgeConditionDrawer] = useState(false);
  const [selectedEdgeForCondition, setSelectedEdgeForCondition] = useState<Edge | null>(null);

  // Generated field drawer state
  const [showGeneratedFieldDrawer, setShowGeneratedFieldDrawer] = useState(false);
  const [editingGeneratedField, setEditingGeneratedField] = useState<any | null>(null);

  // Global variable drawer state
  const [showGlobalVarDrawer, setShowGlobalVarDrawer] = useState(false);
  const [editingGlobalVar, setEditingGlobalVar] = useState<any | null>(null);
  const [showOrderVarDrawer, setShowOrderVarDrawer] = useState(false);
  const [showCredentialDrawer, setShowCredentialDrawer] = useState(false);

  // Mapping active state - controls whether Context panel fields are clickable for mapping
  const [isMappingActive, setIsMappingActive] = useState(false);
  const [showStateMachinePreview, setShowStateMachinePreview] = useState(false);

  // Selected context field - passed to drawer when user selects from Context panel
  const [selectedContextField, setSelectedContextField] = useState<string | null>(null);

  // Active mapping context - which field in NetworkConfigDrawer is being mapped
  const [activeMappingContext, setActiveMappingContext] = useState<{ section: string; rowIndex: number } | null>(null);

  // Callback from NetworkConfigDrawer when user clicks SPI field
  const handleMappingContextSet = useCallback((context: { section: string; rowIndex: number } | null) => {
    setActiveMappingContext(context);
    if (context) {
      setIsMappingActive(true);
      setSelectedContextField(null); // Reset selected field
    }
  }, []);

  // Unsaved changes warning modal
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  // 退出画布时用于区分「有修改 / 无修改」的基线快照：进入画布时记录，离开时对比。
  const [flowDirty, setFlowDirty] = useState(false);
  const flowSnapshotRef = useRef('');

  // Handle field selection from Context panel when mapping is active
  const handleContextFieldSelect = useCallback((fieldPath: string) => {
    if (activeMappingContext) {
      console.log('Field selected for mapping:', fieldPath, activeMappingContext);
      // Set the selected field - drawer will pick it up via prop
      setSelectedContextField(fieldPath);
      setIsMappingActive(false);
    }
  }, [activeMappingContext]);

  // Handle connection between nodes
  const onConnect = useCallback((connection: Connection) => {
    const sourceNode = nodes.find(n => n.id === connection.source);
    const newEdge: Edge = {
      id: `edge_${Date.now()}`,
      source: connection.source || '',
      target: connection.target || '',
      type: 'smoothstep',
      markerEnd: { type: MarkerType.ArrowClosed },
      style: { stroke: '#333', strokeWidth: 2 },
      data: {},
    };

    // If connecting from condition node, open condition config drawer
    // but still add the edge first so it appears on canvas
    if (sourceNode?.data?.code === 'condition') {
      setEdges((eds) => addEdge(newEdge, eds));
      setSelectedEdgeForCondition(newEdge);
      setShowEdgeConditionDrawer(true);
    } else {
      setEdges((eds) => addEdge(newEdge, eds));
      message.success('Connection created');
    }
  }, [nodes, setEdges]);

  // Handle edge click to edit condition
  const onEdgeClick = useCallback((_event: React.MouseEvent, edge: Edge) => {
    const sourceNode = nodes.find(n => n.id === edge.source);
    if (sourceNode?.data?.code === 'condition') {
      setSelectedEdgeForCondition(edge);
      setShowEdgeConditionDrawer(true);
    }
  }, [nodes]);

  /**
   * condition 节点的分支视图由出边推导（出边顺序即分支顺序，First Matched）。
   *
   * 两个坑必须同时避开：
   * ① 不能每轮都生成全新节点对象——React Flow 会丢弃 measured 缓存反复测量，形成
   *    「渲染 → 测量 → onNodesChange → 渲染」的循环，画布直接变空白；
   * ② 不能把分支数据放到副作用里写回——手柄会比边晚一帧出现，连线时报
   *    `Couldn't create edge for source handle id: "branch-0"`，边根本建不起来。
   * 所以这里用「引用命中缓存」：只有底层节点对象或分支内容真的变了才换对象。
   */
  const conditionNodeCache = useRef(new Map<string, { source: Node; signature: string; node: Node }>());
  const renderNodes = useMemo(() => {
    if (!nodes.some((node) => node.data?.code === 'condition')) return nodes;
    return nodes.map((node) => {
      if (node.data?.code !== 'condition') return node;
      const branches = edges.filter((edge) => edge.source === node.id).map((edge, index) => {
        const condition = edge.data?.condition as any;
        const target = nodes.find((item) => item.id === edge.target);
        return {
          id: edge.id,
          name: condition?.branchName?.trim() || `Branch ${index + 1}`,
          target: String(target?.data?.code ?? ''),
          configured: isBranchConfigured(condition),
          targetConfigured: Boolean(target?.data?.isConfigured),
        };
      });
      const signature = JSON.stringify(branches);
      const cached = conditionNodeCache.current.get(node.id);
      if (cached && cached.source === node && cached.signature === signature) return cached.node;
      const next: Node = { ...node, data: { ...node.data, branches } };
      conditionNodeCache.current.set(node.id, { source: node, signature, node: next });
      return next;
    });
  }, [edges, nodes]);

  // 没有 condition 节点时原样返回，保证存量画布行为与改动前完全一致。
  const renderEdges = useMemo(() => {
    const conditionIds = new Set(nodes.filter((node) => node.data?.code === 'condition').map((node) => node.id));
    if (conditionIds.size === 0) return edges;
    return edges.map((edge) => {
      if (!conditionIds.has(edge.source)) return edge;
      const siblings = edges.filter((item) => item.source === edge.source);
      const index = siblings.findIndex((item) => item.id === edge.id);
      const condition = edge.data?.condition as any;
      return {
        ...edge,
        // 每个分支一个底部手柄，不显式绑定的话所有出边都会挤在第一个手柄上。
        sourceHandle: conditionHandleId(index),
        label: `${index + 1}  ${condition?.branchName?.trim() || `Branch ${index + 1}`}`,
        labelShowBg: true,
        labelBgPadding: [6, 3] as [number, number],
        labelBgBorderRadius: 10,
        labelBgStyle: { fill: '#fff', stroke: '#e8e8e8', strokeWidth: 1 },
        labelStyle: { fontSize: 10.5, fill: '#41506b' },
      };
    });
  }, [edges, nodes]);

  const storedAbility = useConfigIntegrationStore((state) =>
    (state.abilitiesByChannel[params.channelCode ?? ''] ?? []).find(
      (item) => item.bt === params.bt && item.ability === params.ability
    )
  );
  const storedVersion = storedAbility?.versions.find((item) => item.id === params.versionId);
  const storedFlow = storedVersion?.flows.find((item) => item.id === params.flowId);
  const globalVariables = useChannelScopeStore((state) => state.globalVariablesByChannel[params.channelCode ?? ''] ?? []);
  const inboundEndpointsByChannel = useMatchCapabilityStore((state) => state.endpointsByChannel);
  const inboundEndpoints = inboundEndpointsByChannel[params.channelCode ?? ''] ?? EMPTY_ENDPOINTS;
  const saveDraftFlow = useConfigIntegrationStore((state) => state.saveDraftFlow);
  const submitFlow = useConfigIntegrationStore((state) => state.submitFlow);
  const readOnly = searchParams.get('mode') === 'detail';
  const actionName = storedFlow?.triggerEvents?.[0] ?? storedFlow?.contextActions?.[0] ?? '—';
  const inboundUri = storedFlow?.inboundUriId
    ? inboundEndpoints.find((endpoint) => endpoint.id === storedFlow.inboundUriId)
    : undefined;
  const inboundPathVariables = [...(inboundUri?.url ?? '').matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((match) => match[1]);
  const triggerSubState = storedFlow?.stateConditions?.find((condition) => condition.field === 'subState')?.value;
  const triggerMainState = storedFlow?.stateConditions?.find((condition) => condition.field === 'mainState')?.value;
  const isInboundFlow = storedFlow?.triggerType === 'EXTERNAL_INBOUND_TRIGGERED' || storedFlow?.triggerType === 'CALLBACK_TRIGGERED';
  const availableComponents = componentsForScope(componentScopeForTrigger(storedFlow?.triggerType));
  const componentCounts = nodes.reduce<Record<string, number>>((counts, node) => {
    const code = String(node.data.code);
    counts[code] = (counts[code] ?? 0) + 1;
    return counts;
  }, {});
  const capabilityContextItems: Array<[string, string | number | undefined]> = [
    ['Channel', params.channelCode],
    ['Business Type', params.bt],
    ['Ability', params.ability],
    ['Group ID', storedVersion?.groupId],
    ['Group Version', storedVersion?.version],
  ];
  const flowContextItems: Array<[string, string | number | undefined]> = [
    ['Flow ID', params.flowId],
    ['Flow Name', storedFlow?.name],
    ['Trigger Type', storedFlow?.triggerType],
    ['Action (Triggered By)', actionName],
  ];
  const triggerConditionLabel = isInboundFlow
    ? 'Inbound URI'
    : storedFlow?.triggerType === 'REQUERY_TRIGGERED'
      ? triggerSubState ? 'Sub-state' : 'Main State'
      : null;
  const triggerConditionValue = isInboundFlow
    ? inboundUri ? `${inboundUri.method} ${inboundUri.url}` : storedFlow?.inboundUriId
    : storedFlow?.triggerType === 'REQUERY_TRIGGERED'
      ? triggerSubState ?? triggerMainState
      : 'N/A';

  const mockEndpoints = [
    {
      id: 'ep1',
      name: 'Paystack Charge',
      method: 'POST',
      protocol: 'HTTPS',
      path: '/v3/charge',
      url: 'https://api.paystack.co/v3/charge',
      security: {
        auth: {
          type: 'Bearer Token',
          config: { tokenSource: '{{credential.token}}' }
        },
        signature: {
          enabled: true,
          algorithm: 'HMAC-SHA256',
          fields: ['{{spi.request.timestamp}}', '{{spi.request.nonce}}'],
          secretSource: '{{credential.secretKey}}',
          writeTo: 'header',
          headerName: 'X-Paystack-Signature'
        },
        encrypt: 'AES-256-GCM',
        decrypt: 'AES-256-GCM',
        verify: 'RSA-SHA256'
      },
      requestSample: `{
  "reference": "{{spi.request.reference}}",
  "amount": "{{spi.request.amount}}",
  "currency": "{{spi.request.currency}}",
  "email": "{{spi.request.email}}",
  "bank": {
    "code": "{{spi.request.bankCode}}",
    "account_number": "{{spi.request.accountNumber}}"
  }
}`,
      responseSample: `{
  "status": true,
  "message": "Charge attempted",
  "data": {
    "reference": "ch_123456",
    "status": "pending",
    "amount": 10000,
    "currency": "NGN"
  }
}`,
    },
    {
      id: 'ep2',
      name: 'Paystack Verify',
      method: 'GET',
      protocol: 'HTTPS',
      path: '/v3/verify/:reference',
      url: 'https://api.paystack.co/v3/verify/:reference',
      security: {
        auth: {
          type: 'API Key',
          config: { keyName: 'X-API-Key', location: 'header', valueSource: '{{credential.apiKey}}' }
        },
        signature: {
          enabled: true,
          algorithm: 'HMAC-SHA256',
          fields: ['{{spi.request.reference}}'],
          secretSource: '{{credential.secretKey}}',
          writeTo: 'header',
          headerName: 'X-Paystack-Signature'
        },
        encrypt: 'AES-256-GCM',
        decrypt: 'AES-256-GCM',
        verify: 'RSA-SHA256'
      },
      requestSample: `{
  "reference": "{{spi.request.reference}}"
}`,
      responseSample: `{
  "status": true,
  "message": "Verification successful",
  "data": {
    "reference": "ch_123456",
    "status": "success",
    "amount": 10000,
    "currency": "NGN"
  }
}`,
    },
  ];
  void mockEndpoints;
  const [, setMockGlobalVars] = useState<any[]>([
    { name: 'channelCode', value: 'PAYSTACK' },
  ]);
  const [mockOrderVars, setMockOrderVars] = useState<any[]>([
    { name: 'requestReference', value: '{{order.requestReference}}' },
  ]);
  const [mockGeneratedFields, setMockGeneratedFields] = useState<any[]>([
    { name: 'rrn', generationType: 'sequence' },
  ]);
  void mockGeneratedFields;

  const [editingCredential, setEditingCredential] = useState<CredentialItem | null>(null);
  const [editingAuthentication, setEditingAuthentication] = useState<AuthConfig | null>(null);
  const [showAuthenticationDrawer, setShowAuthenticationDrawer] = useState(false);

  const openComponentConfig = useCallback((code: string, nodeId?: string) => {
    setSelectedConfigNodeId(nodeId ?? null);
    const definition = componentByName(code);
    if (definition?.status === 0 && definition.needConfig) {
      setPlaceholderComponent(code);
      return;
    }
    if (code === 'network') setShowNetworkDrawer(true);
    else if (code === 'http' || code === 'httpCall') setShowHttpCallDrawer(true);
    else if (code === 'uploadToS3') setShowS3UploadDrawer(true);
    if (code === 'tcpCall') setShowTcpCallDrawer(true);
    if (code === 'loadChannelMerchantInfo') setShowLoadChannelMerchantInfoDrawer(true);
    if (code === 'initOutboundOrder' || code === 'initOutboundFirstOrder') setReferenceConfigTarget({ direction: 'outbound', placement: 'init-order' });
    if (code === 'initInboundOrder') setReferenceConfigTarget({ direction: 'inbound', placement: 'init-order' });
    if (code === 'inboundRequest') setShowInboundRequestDrawer(true);
    if (code === 'inboundResponse') setShowInboundResponseDrawer(true);
    if (['directResponse', 'directSpiResponse', 'returnConfiguredSpiResponse'].includes(code)) setShowConfiguredSpiResponseDrawer(true);
    if (code === 'condition') { setSelectedConditionNodeId(nodeId ?? null); setShowConditionNodeDrawer(true); }
    const hasDedicatedConfig = ['network', 'http', 'httpCall', 'uploadToS3', 'tcpCall', 'loadChannelMerchantInfo', 'initOutboundOrder', 'initOutboundFirstOrder', 'initInboundOrder', 'inboundRequest', 'inboundResponse', 'directResponse', 'directSpiResponse', 'returnConfiguredSpiResponse', 'condition'].includes(code);
    if (!hasDedicatedConfig && definition?.needConfig) setPlaceholderComponent(code);
  }, []);
  const selectedConfigNode = nodes.find((node) => node.id === selectedConfigNodeId);
  const selectedConfig = selectedConfigNode?.data.config as Record<string, unknown> | undefined;
  const channelMerchantInfoAvailable = nodes.some((node) => node.data.code === 'loadChannelMerchantInfo');

  const toRuntimeNode = useCallback((item: FlowCanvasNode): Node => {
    const info = componentByName(item.componentCode);
    return {
      id: item.id,
      type: item.componentCode === 'condition' ? 'conditionNode' : 'flowNode',
      position: { x: item.x, y: item.y },
      data: {
        name: item.componentCode,
        description: info?.alias ?? item.componentCode,
        code: item.componentCode,
        status: item.status,
        isConfigured: item.status === 'complete' || item.status === 'readonly',
        onConfig: () => openComponentConfig(item.componentCode, item.id),
        onDelete: () => {
          setNodes((current) => current.filter((node) => node.id !== item.id));
          setEdges((current) => current.filter((edge) => edge.source !== item.id && edge.target !== item.id));
        },
        isDraggable: item.status !== 'readonly',
        config: item.config,
      },
    };
  }, [openComponentConfig]);

  const toRuntimeEdge = useCallback((item: FlowCanvasEdge): Edge => ({
    ...item,
    type: 'smoothstep',
    markerEnd: { type: MarkerType.ArrowClosed },
    style: { stroke: '#333', strokeWidth: 1.5 },
  }), []);

  const initializedFlowRef = useRef<string | null>(null);
  useEffect(() => {
    if (!storedFlow || initializedFlowRef.current === storedFlow.id) return;
    setNodes((storedFlow.canvasNodes ?? []).map(toRuntimeNode));
    setEdges((storedFlow.canvasEdges ?? []).map(toRuntimeEdge));
    initializedFlowRef.current = storedFlow.id;
    // 记录进入画布时的结构快照，供退出弹窗判断是否有修改。
    flowSnapshotRef.current = JSON.stringify({
      nodes: (storedFlow.canvasNodes ?? []).map((item) => ({ id: item.id, componentCode: item.componentCode, x: item.x, y: item.y, status: item.status ?? 'not_started', config: item.config })),
      edges: (storedFlow.canvasEdges ?? []).map((item) => ({ id: item.id, source: item.source, target: item.target, data: item.data })),
    });
    const action = storedFlow.triggerEvents?.[0] ?? storedFlow.contextActions?.[0] ?? 'TRANSACTION';
    setSpiData({ businessType: params.bt ?? '', ability: params.ability ?? '', action });
  }, [params.ability, params.bt, storedFlow, toRuntimeEdge, toRuntimeNode]);

  // 画布内容（节点位置/结构/配置、连线）与基线快照不一致即视为有修改；仅选中节点不算修改。
  useEffect(() => {
    if (!flowSnapshotRef.current) return;
    const current = JSON.stringify({
      nodes: nodes.map((node) => ({
        id: node.id,
        componentCode: String(node.data.code),
        x: node.position.x,
        y: node.position.y,
        status: (node.data.status as FlowCanvasNode['status']) ?? (node.data.isConfigured ? 'complete' : 'not_started'),
        config: node.data.config as Record<string, unknown> | undefined,
      })),
      edges: edges.map((edge) => ({ id: edge.id, source: edge.source, target: edge.target, data: edge.data as Record<string, unknown> | undefined })),
    });
    setFlowDirty(current !== flowSnapshotRef.current);
  }, [nodes, edges]);

  const handleAddComponent = useCallback((code: string) => {
    const info = componentByName(code);
    if (!info) return;

    if (info.status === 0) {
      message.warning(`${code} is a legacy component and cannot be added to a 2.0 Flow`);
      return;
    }
    if (nodes.filter((node) => node.data.code === code).length >= info.usageCount) {
      message.warning(`${code} can only be used ${info.usageCount} time(s)`);
      return;
    }

    const id = `node_${Date.now()}`;
    const canvasNode: FlowCanvasNode = {
      id,
      componentCode: code,
      x: 320,
      y: nodes.length * 110 + 50,
      status: info.needConfig ? 'not_started' : 'complete',
    };
    setNodes((current) => [...current, toRuntimeNode(canvasNode)]);
    if (info.needConfig) openComponentConfig(code, id);
  }, [nodes, openComponentConfig, toRuntimeNode]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const code = e.dataTransfer.getData('application/reactflow');
    if (code) {
      handleAddComponent(code);
    }
  }, [handleAddComponent]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const serializeNodes = (): FlowCanvasNode[] => nodes.map((node) => ({
    id: node.id,
    componentCode: String(node.data.code),
    x: node.position.x,
    y: node.position.y,
    status: (node.data.status as FlowCanvasNode['status']) ?? (node.data.isConfigured ? 'complete' : 'not_started'),
    config: node.data.config as Record<string, unknown> | undefined,
  }));
  const serializeEdges = (): FlowCanvasEdge[] => edges.map((edge) => ({ id: edge.id, source: edge.source, target: edge.target, data: edge.data as Record<string, unknown> | undefined }));

  const groupId = storedVersion?.groupId;
  const parentPath = `/channel-integration/${params.channelCode}/integration/config/flow-groups/${params.bt}/${params.ability}/versions/${params.versionId}`;

  const saveDraft = (showMessage = true) => {
    if (params.channelCode && params.bt && params.ability && groupId && params.flowId) {
      saveDraftFlow(
        params.channelCode,
        params.bt,
        params.ability,
        groupId,
        params.flowId,
        { isConfigured: false, canvasNodes: serializeNodes(), canvasEdges: serializeEdges() }
      );
    }
    if (showMessage) message.success('Flow saved as Draft');
  };

  const handleSave = () => {
    saveDraft();
    navigate(parentPath);
  };

  const handleSubmit = () => {
    if (nodes.length === 0) {
      message.error('Flow must contain at least one component');
      return;
    }
    const incompleteNodes = nodes.filter((node) => !node.data.isConfigured);
    if (incompleteNodes.length > 0) {
      message.error(`${incompleteNodes.length} component(s) still require configuration`);
      return;
    }
    if (params.channelCode && params.bt && params.ability && groupId && params.flowId) {
      const result = submitFlow(
        params.channelCode,
        params.bt,
        params.ability,
        groupId,
        params.flowId,
        { isConfigured: true, canvasNodes: serializeNodes(), canvasEdges: serializeEdges() }
      );
      if (!result.success) {
        message.error(result.error);
        return;
      }
    }
    message.success('Flow submitted');
    navigate(parentPath);
  };

  const performNavigation = () => {
    navigate(parentPath);
  };

  const closeUnsavedModal = () => {
    setShowUnsavedModal(false);
  };

  // 退出画布：无修改直接退出；有修改才弹确认，由用户决定保存草稿或直接离开。
  const handleBack = () => {
    if (!flowDirty) {
      performNavigation();
      return;
    }
    setShowUnsavedModal(true);
  };

  const leaveWithoutSaving = () => {
    setShowUnsavedModal(false);
    performNavigation();
  };

  const saveDraftAndLeave = () => {
    saveDraft();
    setShowUnsavedModal(false);
    performNavigation();
  };

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div style={{
        height: 56,
        borderBottom: '1px solid #f0f0f0',
        background: '#fff',
        display: 'flex',
        alignItems: 'center',
        padding: '0 24px',
        gap: 16,
      }}>
        {!readOnly && <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          onClick={handleBack}
        >
          Back
        </Button>}
        {!readOnly && <Divider type="vertical" style={{ height: 24 }} />}
        <Space size={8}>
          <Title level={5} style={{ margin: 0 }}>{readOnly ? 'Flow Detail' : 'Config Flow'}</Title>
          <Tag color="blue" style={{ margin: 0 }}>{storedFlow?.name ?? '—'}</Tag>
        </Space>
        <div style={{ flex: 1 }} />
        {!readOnly && (
          <Space>
            <Button icon={<SaveOutlined />} onClick={handleSave}>Save Draft</Button>
            <Button type="primary" icon={<CloudUploadOutlined />} onClick={handleSubmit}>Submit</Button>
          </Space>
        )}
      </div>

      <div className="config-flow-context-wrap">
        <section className="config-flow-context-card" aria-label="Flow context">
          <div className="config-flow-context-row config-flow-capability-row">
            <div className="config-flow-context-group">Group Info</div>
            <div className="config-flow-context-grid">
              {capabilityContextItems.map(([label, value]) => (
                <div key={label} className="config-flow-context-item">
                  <div className="config-flow-context-label">{label}</div>
                  <Tooltip title={value == null ? undefined : String(value)}>
                    <div className="config-flow-context-value">{value ?? '—'}</div>
                  </Tooltip>
                </div>
              ))}
            </div>
          </div>
          <div className="config-flow-context-row config-flow-trigger-row">
            <div className="config-flow-context-group">Flow Info</div>
            <div className="config-flow-context-grid">
              {flowContextItems.map(([label, value]) => (
                <div key={label} className="config-flow-context-item">
                  <div className="config-flow-context-label">{label}</div>
                  <Tooltip title={value == null ? undefined : String(value)}>
                    <div className="config-flow-context-value">{value ?? '—'}</div>
                  </Tooltip>
                </div>
              ))}
              <div className="config-flow-context-item config-flow-trigger-condition">
                <div className="config-flow-context-label">Trigger Condition</div>
                <div className="config-flow-context-condition-value">
                  {triggerConditionLabel && <Tag>{triggerConditionLabel}</Tag>}
                  <Tooltip title={triggerConditionValue == null ? undefined : String(triggerConditionValue)}>
                    {triggerConditionLabel === 'Sub-state' ? (
                      <Button type="link" size="small" onClick={() => setShowStateMachinePreview(true)}>
                        {triggerConditionValue ?? '—'}
                      </Button>
                    ) : (
                      <span>{triggerConditionValue ?? '—'}</span>
                    )}
                  </Tooltip>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 内容区域 */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0 }}>
        {/* Context 上下文面板 */}
        <CanvasContextPanel
          channelCode={params.channelCode ?? ''}
          mode="flow"
          action={actionName === '—' ? undefined : actionName}
          readOnly={readOnly}
          isMappingActive={isMappingActive}
          onFieldSelect={handleContextFieldSelect}
          channelMerchantInfoAvailable={channelMerchantInfoAvailable}
          resourceVersions={readOnly ? {
            globalVariables: storedVersion?.resourceVersions?.globalVariables ?? storedVersion?.version,
            credentials: storedVersion?.resourceVersions?.credentials ?? storedVersion?.version,
            orderVariables: storedVersion?.resourceVersions?.orderVariables ?? storedVersion?.version,
          } : undefined}
        />

        {/* 组件面板 */}
        {!readOnly && (
          <ComponentLibraryPanel
            components={availableComponents}
            componentCounts={componentCounts}
            onAddComponent={handleAddComponent}
          />
        )}

        {/* 画布区域 */}
        <div
          style={{ flex: 1, background: '#fafafa', minHeight: 0, display: 'flex', flexDirection: 'column' }}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
        >
          <div style={{ height: 42, padding: '0 16px', display: 'flex', alignItems: 'center', background: '#fff', borderBottom: '1px solid #f0f0f0', fontWeight: 600, fontSize: 13 }}>
            Canvas
          </div>
          <ReactFlow
            nodes={renderNodes}
            edges={renderEdges}
            onConnect={onConnect}
            onEdgeClick={onEdgeClick}
            onNodeClick={(_event, node) => { console.log('ReactFlow node clicked, node data:', node.data); (node.data as any).onConfig?.(); }}
            onNodesChange={(changes) => setNodes((nds) => {
              const updatedNodes = [...nds];
              changes.forEach(change => {
                if (change.type === 'position' && change.position) {
                  const idx = updatedNodes.findIndex(n => n.id === change.id);
                  if (idx !== -1) {
                    updatedNodes[idx] = { ...updatedNodes[idx], position: change.position };
                  }
                }
              });
              return updatedNodes;
            })}
            nodeTypes={nodeTypes}
            fitView
            minZoom={0.1}
            maxZoom={2}
            defaultEdgeOptions={{
              type: 'smoothstep',
              markerEnd: { type: MarkerType.ArrowClosed },
              style: { stroke: '#333', strokeWidth: 2 },
            }}
            style={{ flex: 1, minHeight: 0 }}
          >
            <Background color="#e8e8e8" gap={16} />
            <Controls />
            <MiniMap />
          </ReactFlow>
        </div>
      </div>

      {/* SPI 选择弹窗 */}
      <SpiSelectModal
        visible={showSpiModal}
        onClose={() => setShowSpiModal(false)}
        onConfirm={(spi) => setSpiData(spi)}
      />

      <Suspense fallback={null}>
      {showS3UploadDrawer && <S3UploadDrawer
        open
        channelCode={params.channelCode ?? ''}
        initialValues={selectedConfig}
        readOnly={readOnly}
        onClose={() => setShowS3UploadDrawer(false)}
        onSave={(config) => {
          setNodes(nds => nds.map(n => n.id === selectedConfigNodeId
            ? { ...n, data: { ...n.data, status: 'complete', isConfigured: true, config } }
            : n));
          setShowS3UploadDrawer(false);
        }}
      />}

      {showHttpCallDrawer && <HttpCallDrawer
        open
        channelCode={params.channelCode ?? ''}
        initialValues={selectedConfig}
        readOnly={readOnly}
        channelMerchantInfoAvailable={channelMerchantInfoAvailable}
        stateMachine={storedAbility?.stateMachine ?? ''}
        businessType={params.bt ?? ''}
        ability={params.ability ?? ''}
        onClose={() => setShowHttpCallDrawer(false)}
        onSave={(config) => {
          console.log('HTTP Call config saved:', config);
          setNodes(nds => nds.map(n => {
            if (n.id === selectedConfigNodeId) {
              return { ...n, data: { ...n.data, status: 'complete', isConfigured: true, config } };
            }
            return n;
          }));
          setShowHttpCallDrawer(false);
        }}
      />}

      <NetworkConfigDrawer
        visible={showNetworkDrawer}
        code="network"
        name="Network"
        endpoints={mockEndpoints}
        generatedFields={mockGeneratedFields}
        channelCode={params.channelCode ?? ''}
        isMappingActive={isMappingActive}
        onMappingActiveChange={setIsMappingActive}
        onMappingContextChange={handleMappingContextSet}
        activeMappingContext={activeMappingContext}
        selectedContextField={selectedContextField}
        onFieldSelect={setSelectedContextField}
        onClose={() => setShowNetworkDrawer(false)}
        onSave={(config) => {
          setNodes(nds => nds.map(n => n.id === selectedConfigNodeId
            ? { ...n, data: { ...n.data, status: 'complete', isConfigured: true, config } }
            : n));
          setShowNetworkDrawer(false);
        }}
      />

      {showTcpCallDrawer && <TcpCallDrawer
        open
        channelCode={params.channelCode ?? ''}
        initialValues={selectedConfig}
        readOnly={readOnly}
        onClose={() => setShowTcpCallDrawer(false)}
        onSave={(config) => {
          setNodes(nds => nds.map(n => n.id === selectedConfigNodeId
            ? { ...n, data: { ...n.data, status: 'complete', isConfigured: true, config } }
            : n));
          setShowTcpCallDrawer(false);
        }}
      />}

      {showLoadChannelMerchantInfoDrawer && <LoadChannelMerchantInfoDrawer
        open
        initialValues={selectedConfig}
        readOnly={readOnly}
        onClose={() => setShowLoadChannelMerchantInfoDrawer(false)}
        onSave={(config) => {
          setNodes((current) => current.map((node) => node.id === selectedConfigNodeId
            ? { ...node, data: { ...node.data, status: 'complete', isConfigured: true, config } }
            : node));
          setShowLoadChannelMerchantInfoDrawer(false);
          message.success('Channel Merchant Info configuration saved');
        }}
      />}

      {referenceConfigTarget !== null && <ReferenceGenerationDrawer
        open
        target={referenceConfigTarget ?? { direction: 'outbound', placement: 'init-order' }}
        initialValues={selectedConfig}
        readOnly={readOnly}
        onClose={() => setReferenceConfigTarget(null)}
        onSave={(config) => {
          setNodes((current) => current.map((node) => node.id === selectedConfigNodeId
            ? { ...node, data: { ...node.data, status: 'complete', isConfigured: true, config } }
            : node));
          setReferenceConfigTarget(null);
          message.success('Reference configuration saved');
        }}
      />}

      {showInboundRequestDrawer && <InboundRequestDrawer
        open
        initialValues={selectedConfig}
        readOnly={readOnly}
        businessType={params.bt ?? ''}
        ability={params.ability ?? ''}
        endpointPath={inboundUri?.url}
        pathVariables={inboundPathVariables}
        stateMachine={storedAbility?.stateMachine ?? ''}
        onClose={() => setShowInboundRequestDrawer(false)}
        onSave={(config) => {
          console.log('Inbound Request config saved:', config);
          setNodes((current) => current.map((node) => node.id === selectedConfigNodeId ? { ...node, data: { ...node.data, status: 'complete', isConfigured: true, config } } : node));
          setShowInboundRequestDrawer(false);
          message.success('Inbound Request configuration saved');
        }}
      />}

      {showInboundResponseDrawer && <InboundResponseDrawer
        open
        initialValues={selectedConfig}
        readOnly={readOnly}
        businessType={params.bt ?? ''}
        ability={params.ability ?? ''}
        onClose={() => setShowInboundResponseDrawer(false)}
        onSave={(config) => {
          console.log('Inbound Response config saved:', config);
          setNodes((current) => current.map((node) => node.id === selectedConfigNodeId ? { ...node, data: { ...node.data, status: 'complete', isConfigured: true, config } } : node));
          setShowInboundResponseDrawer(false);
          message.success('Inbound Response configuration saved');
        }}
      />}

      {showConfiguredSpiResponseDrawer && <ReturnConfiguredSpiResponseDrawer
        open
        globalVariables={globalVariables}
        orderVariables={mockOrderVars}
        initialValues={selectedConfig}
        readOnly={readOnly}
        onClose={() => setShowConfiguredSpiResponseDrawer(false)}
        onSave={(config) => {
          setNodes((current) => current.map((node) => node.id === selectedConfigNodeId
            ? { ...node, data: { ...node.data, status: 'complete', isConfigured: true, config } }
            : node));
          setShowConfiguredSpiResponseDrawer(false);
          message.success('Direct Response saved');
        }}
      />}

      {placeholderComponent && componentByName(placeholderComponent)?.status === 0 ? <Modal
        title={`${placeholderComponent} Configuration`}
        open
        footer={null}
        onCancel={() => setPlaceholderComponent(null)}
      >
        <Text type="secondary">This legacy component keeps its original configuration dialog for existing Flow display. Detailed fields are not reproduced in this Demo.</Text>
      </Modal> : <Drawer
        title={`${placeholderComponent ?? 'Component'} Configuration`}
        width={520}
        open={placeholderComponent !== null}
        onClose={() => setPlaceholderComponent(null)}
        extra={!readOnly && <Space><Button onClick={() => setPlaceholderComponent(null)}>Cancel</Button><Button type="primary" onClick={() => {
          setNodes((current) => current.map((node) => node.id === selectedConfigNodeId ? { ...node, data: { ...node.data, status: 'complete', isConfigured: true, config: { placeholder: true } } } : node));
          setPlaceholderComponent(null);
          message.success('Component configuration saved');
        }}>Save</Button></Space>}
      >
        <Text type="secondary">Configuration details for this component are still being designed. This placeholder keeps the component configurable in the Demo.</Text>
      </Drawer>}

      {/* Edge Condition Modal */}
      {showEdgeConditionDrawer && <ConditionConfigurationDrawer
        open
        targetComponent={String(nodes.find((node) => node.id === selectedEdgeForCondition?.target)?.data.code ?? '')}
        fieldOptions={[
          { label: '_order.route.channel', value: '_order.route.channel', type: 'String' },
          { label: '_order.route.institution', value: '_order.route.institution', type: 'String' },
          { label: 'spi.request.amount', value: 'spi.request.amount', type: 'BigDecimal' },
          { label: 'spi.request.currency', value: 'spi.request.currency', type: 'String' },
          { label: 'spi.request.reference', value: 'spi.request.reference', type: 'String' },
          // Demo 造数：SPI 侧的 Boolean 字段，用于验证「运算符固定 =、左右值操作类隐藏、右值 True/False」的退化形态。
          { label: 'spi.request.needNotify', value: 'spi.request.needNotify', type: 'Boolean' },
          // Demo 造数：数组下字段，用于验证 condition 左侧/右侧选中时弹出「选择数组元素」（无 *）。
          { label: 'spi.request.subOrderList._items.feature.featureValue', value: 'spi.request.subOrderList._items.feature.featureValue', type: 'String' },
          { label: 'spi.request.subOrderList._items.result.status', value: 'spi.request.subOrderList._items.result.status', type: 'String' },
          ...mockOrderVars.map((item: any) => ({ label: item.name, value: item.name, type: 'String' })),
        ]}
        globalVariableOptions={(globalVariables.length > 0 ? globalVariables : [{ id: 'seed_country', name: 'country', value: 'NG' }])
          .map((item) => ({ label: `_globalVariable.${item.name}`, value: `_globalVariable.${item.name}`, type: 'String' }))}
        value={selectedEdgeForCondition?.data?.condition as any}
        readOnly={readOnly}
        onClose={() => {
          setShowEdgeConditionDrawer(false);
          setSelectedEdgeForCondition(null);
        }}
        onSave={(condition) => {
          setEdges((eds) => eds.map(e => {
            if (e.id === selectedEdgeForCondition?.id) {
              return { ...e, data: { ...e.data, condition } };
            }
            return e;
          }));
          setShowEdgeConditionDrawer(false);
          setSelectedEdgeForCondition(null);
          message.success('Branch condition saved');
        }}
      />}

      {showConditionNodeDrawer && <ConditionNodeDrawer
        open
        branches={edges.filter((edge) => edge.source === selectedConditionNodeId).map((edge, index) => {
          const condition = edge.data?.condition as any;
          return {
            id: edge.id,
            name: condition?.branchName ?? `Branch ${index + 1}`,
            target: String(nodes.find((node) => node.id === edge.target)?.data.code ?? 'Unknown'),
            summary: condition?.scriptMode ? 'Groovy Script' : condition?.groups?.length ? `${condition.groups.length} condition group(s)` : '',
          };
        })}
        name={String((nodes.find((node) => node.id === selectedConditionNodeId)?.data.config as any)?.name ?? 'Condition')}
        endCurrentFlow={Boolean(nodes.find((node) => node.id === selectedConditionNodeId)?.data.config && (nodes.find((node) => node.id === selectedConditionNodeId)?.data.config as any).endCurrentFlow)}
        readOnly={readOnly}
        onClose={() => setShowConditionNodeDrawer(false)}
        onSelectBranch={(branchId) => {
          const edge = edges.find((item) => item.id === branchId);
          if (edge) {
            setSelectedEdgeForCondition(edge);
            setShowConditionNodeDrawer(false);
            setShowEdgeConditionDrawer(true);
          }
        }}
        onSave={({ name, endCurrentFlow, branchOrder }) => {
          setNodes((current) => current.map((node) => node.id === selectedConditionNodeId ? { ...node, data: { ...node.data, config: { ...(node.data.config as Record<string, unknown> | undefined), name, endCurrentFlow } } } : node));
          setEdges((current) => {
            const branchSet = new Set(branchOrder);
            const ordered = branchOrder.map((id) => current.find((edge) => edge.id === id)).filter((edge): edge is Edge => Boolean(edge));
            let branchIndex = 0;
            return current.map((edge) => branchSet.has(edge.id) ? (ordered[branchIndex++] ?? edge) : edge);
          });
          setShowConditionNodeDrawer(false);
          message.success('Condition configuration saved');
        }}
      />}

      {/* Generated Field Drawer */}
      <GeneratedFieldDrawer
        visible={showGeneratedFieldDrawer}
        field={editingGeneratedField}
        onClose={() => {
          setShowGeneratedFieldDrawer(false);
          setEditingGeneratedField(null);
        }}
        onSave={(field) => {
          if (editingGeneratedField) {
            setMockGeneratedFields(gfs => gfs.map((g: any) => g.name === editingGeneratedField.name ? field : g));
          } else {
            setMockGeneratedFields(gfs => [...gfs, field]);
          }
          setShowGeneratedFieldDrawer(false);
          setEditingGeneratedField(null);
          message.success('Field saved');
        }}
      />

      {/* Global Variable Drawer */}
      <GlobalVarDrawer
        visible={showGlobalVarDrawer}
        variable={editingGlobalVar}
        onClose={() => {
          setShowGlobalVarDrawer(false);
          setEditingGlobalVar(null);
        }}
        onSave={(variable) => {
          if (editingGlobalVar) {
            setMockGlobalVars(gvs => gvs.map((g: any) => g.name === editingGlobalVar.name ? variable : g));
          } else {
            setMockGlobalVars(gvs => [...gvs, variable]);
          }
          setShowGlobalVarDrawer(false);
          setEditingGlobalVar(null);
          message.success('Variable saved');
        }}
      />

      <GlobalVarDrawer
        visible={showOrderVarDrawer}
        variable={null}
        title="Order Variable"
        onClose={() => setShowOrderVarDrawer(false)}
        onSave={(variable) => {
          setMockOrderVars((items) => [...items, variable]);
          setShowOrderVarDrawer(false);
          message.success('Order Variable saved');
        }}
      />

      {showCredentialDrawer && <CredentialDrawer
        visible
        channelCode={params.channelCode ?? ''}
        credential={editingCredential}
        onSave={() => {}}
        onClose={() => {
          setShowCredentialDrawer(false);
          setEditingCredential(null);
        }}
      />}

      {showAuthenticationDrawer && <AuthenticationDrawer
        visible
        channelCode={params.channelCode ?? ''}
        auth={editingAuthentication}
        onSave={() => {}}
        onClose={() => {
          setShowAuthenticationDrawer(false);
          setEditingAuthentication(null);
        }}
      />}

      {showStateMachinePreview && <StateMachinePreviewModal
        open
        stateMachine={storedAbility?.stateMachine ?? ''}
        highlightedState={triggerSubState}
        onClose={() => setShowStateMachinePreview(false)}
      />}
      </Suspense>

      {/* Unsaved Changes Warning Modal：仅在有修改时出现 */}
      <Modal
        title="Unsaved Changes"
        open={showUnsavedModal}
        onCancel={closeUnsavedModal}
        footer={[
          <Button key="cancelExit" onClick={closeUnsavedModal}>
            Cancel
          </Button>,
          <Button key="saveDraftExit" onClick={saveDraftAndLeave}>Save Draft &amp; Leave</Button>,
          <Button key="leaveWithoutSaving" danger onClick={leaveWithoutSaving}>
            Leave without Saving
          </Button>,
        ]}
      >
        <p>This flow has unsaved changes. Save them as a draft, or leave without saving.</p>
      </Modal>
    </div>
  );
}
