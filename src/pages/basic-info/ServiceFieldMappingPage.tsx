import { useEffect, useState } from 'react';
import { Breadcrumb, Button, Checkbox, Select, Tag, Typography, message } from 'antd';
import { ArrowRightOutlined, LeftOutlined, MinusOutlined, PlusOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { serviceApiRequestFields, serviceApiResponseFields } from './serviceApiReferenceData';
import { fieldsToTree, type SpiFieldNode } from './capability/spiSchemaModel';
import { getDefaultSpiMappingSchema } from './capability/CapabilitySpiPage';
import { canDeployField, type DeployEnvironment } from './serviceApiLimitModel';
// 数组元素实例声明复用渠道侧的通用弹窗（仅 demo 交互还原）。
import { ArrayElementModal, resolveArrayElementPath, type ArrayElementChoice } from '../channel-integration/ArrayElementSelect';
import { defaultApiMapping, deployMapping, flattenMappingFields, submitMapping, type MappingField, type SavedMapping } from './serviceFieldMappingModel';
import { getDemoReturnUrl } from './demoNavigation';
import './ServiceFieldMappingPage.css';

const { Title, Text } = Typography;
const MAPPING_STORAGE_KEY = 'basic-info-service-field-mapping-demo-v1';
const API_STORAGE_KEY = 'basic-info-service-api-demo-v1';
const SPI_STORAGE_KEY = 'basic-info-config-spi-demo-v1';
type Mode = 'view' | 'config' | 'deploy';
type Tab = 'config' | 'code';
type Direction = 'request' | 'response';
interface SavedSchema { request?: SpiFieldNode[]; response?: SpiFieldNode[]; }
/** SPI 侧 Array 字段的元素实例声明（`_items[*]` 或固定下标）。 */
type ArrayInstance = { id: string; choice: 'all' | 'custom'; index?: number };
type MappingRow = MappingField & { extension: boolean; configurable?: boolean; arrayKey?: string; instanceId?: string };
/** Array 字段默认带出一个 `[*]` 元素行（生产口径）。 */
const DEFAULT_INSTANCES: ArrayInstance[] = [{ id: 'default_all', choice: 'all' }];

function readRecord<T>(key: string): Record<string, T> {
  try { return JSON.parse(localStorage.getItem(key) || '{}') as Record<string, T>; }
  catch { return {}; }
}
function timestamp() {
  const date = new Date();
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

export default function ServiceFieldMappingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('config');
  const [mode, setMode] = useState<Mode>('view');
  const [store, setStore] = useState<Record<string, SavedMapping>>(() => readRecord<SavedMapping>(MAPPING_STORAGE_KEY));
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(new Set());
  const [environment, setEnvironment] = useState<DeployEnvironment>();
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  // SPI 侧 Array 字段的元素实例（`_items[*]` 或固定下标），与 http Body 的实例声明同口径。
  const [arrayInstances, setArrayInstances] = useState<Record<string, ArrayInstance[]>>({});
  const [instanceModal, setInstanceModal] = useState<{ key: string; choice: ArrayElementChoice; index: number } | null>(null);
  // API 侧数组元素：SPI 行是固定下标时，选到 API 数组元素需声明取第几个。
  const [apiElementModal, setApiElementModal] = useState<{ key: string; path: string; choice: ArrayElementChoice; index: number } | null>(null);
  const businessType = searchParams.get('bt') || '';
  const service = searchParams.get('service') || '';
  const ability = searchParams.get('ability') || '';
  const action = searchParams.get('action') || '';
  const abilityAction = searchParams.get('abilityAction') || action;
  const backQuery = new URLSearchParams({ bt: businessType, service });
  const demoReturnUrl = getDemoReturnUrl(searchParams, businessType);
  const backUrl = demoReturnUrl || `/basic-info/service/capability?${backQuery.toString()}`;
  const scope = JSON.stringify([businessType, service, ability, action, abilityAction, tab]);
  const saved = store[scope];
  useEffect(() => {
    setArrayInstances(deriveInstances(saved?.fields));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, saved]);
  const savedApi = readRecord<SavedSchema>(API_STORAGE_KEY)[JSON.stringify([businessType, service, action])];
  const savedSpi = readRecord<SavedSchema>(SPI_STORAGE_KEY)[JSON.stringify([businessType, ability, abilityAction, tab])];
  const defaultSpi = getDefaultSpiMappingSchema(businessType, ability, abilityAction, tab);
  const apiTrees = {
    request: Array.isArray(savedApi?.request) ? savedApi.request : fieldsToTree(serviceApiRequestFields),
    response: Array.isArray(savedApi?.response) ? savedApi.response : fieldsToTree(serviceApiResponseFields),
  };
  const spiTrees = {
    request: Array.isArray(savedSpi?.request) ? savedSpi.request : defaultSpi.request,
    response: Array.isArray(savedSpi?.response) ? savedSpi.response : defaultSpi.response,
  };
  /**
   * Demo 兜底：已保存的 API 字段配置可能来自更早的演示（例如只有 extraRequest.test.*），
   * 这里在 extraRequest / extraResponse 下补一套 Array<Object> 演示字段，保证数组验收数据始终可见。
   */
  const ensureArrayDemo = (nodes: SpiFieldNode[], rootName: 'extraRequest' | 'extraResponse'): SpiFieldNode[] => {
    const root = nodes.find((node) => node.name === rootName);
    if (!root || (root.children ?? []).some((child) => child.name === 'anArrayTest')) return nodes;
    const arrayNode: SpiFieldNode = {
      id: `${root.id}.anArrayTest`,
      name: 'anArrayTest',
      type: 'Array',
      description: '数组对象测试',
      required: false,
      extension: true,
      children: [{
        id: `${root.id}.anArrayTest._items`,
        name: '_items',
        type: 'Object',
        description: '',
        required: false,
        extension: true,
        children: [
          { id: `${root.id}.anArrayTest._items.bNo`, name: 'bNo', type: 'String', description: '数组元素编号', required: false, extension: true, children: [] },
          { id: `${root.id}.anArrayTest._items.amount`, name: 'amount', type: 'BigDecimal', description: '数组元素金额', required: false, extension: true, children: [] },
        ],
      }],
    };
    return nodes.map((node) => node === root ? { ...node, children: [...(node.children ?? []), arrayNode] } : node);
  };
  const apiTreesWithDemo = {
    request: ensureArrayDemo(apiTrees.request, 'extraRequest'),
    response: ensureArrayDemo(apiTrees.response, 'extraResponse'),
  };
  const apiFields = {
    request: flattenMappingFields(apiTreesWithDemo.request, 'request'),
    response: flattenMappingFields(apiTreesWithDemo.response, 'response'),
  };
  /** 在扁平字段基础上展开 Array 元素实例行：实例化后隐藏模板 `_items` 行，改为 `_items[*]` / `_items[n]`。 */
  const buildRows = (nodes: SpiFieldNode[], direction: Direction, parent = '', depth = 0): MappingRow[] =>
    nodes.flatMap((node) => {
      const path = parent ? `${parent}.${node.name}` : node.name;
      const key = `${direction}:${path}`;
      const extension = Boolean(node.extension) || parent.startsWith('extraRequest') || parent.startsWith('extraResponse');
      const container = node.type === 'Object' || node.type === 'Array';
      const row: MappingRow = { key, path, type: node.type, depth, extension, leaf: !container, configurable: extension && !container };
      if (node.type === 'Array') {
        const list = arrayInstances[key] ?? DEFAULT_INSTANCES;
        if (list.length === 0) return [row];
        // demo 的 Array 可能没有 `_items` 子节点：按编辑器默认口径补一个 String 元素。
        const items: SpiFieldNode = (node.children ?? []).find((child) => child.name === '_items')
          ?? { id: `${node.id}._items`, name: '_items', type: 'String', description: '', required: false, extension: true, children: [] };
        const instanceRows = list.flatMap((instance) => {
          const base = `${path}._items${instance.choice === 'all' ? '[*]' : `[${instance.index ?? 0}]`}`;
          const itemsContainer = items.type === 'Object' || items.type === 'Array';
          const instanceRow: MappingRow = { key: `${direction}:${base}`, path: base, type: items.type, depth: depth + 1, extension: true, leaf: !itemsContainer, configurable: !itemsContainer, arrayKey: key, instanceId: instance.id };
          return [instanceRow, ...(itemsContainer ? buildRows(items.children ?? [], direction, base, depth + 2) : [])];
        });
        return [row, ...instanceRows];
      }
      return [row, ...buildRows(node.children ?? [], direction, path, depth + 1)];
    });
  /**
   * 打开/刷新时按已保存映射还原固定下标行（与 PRD 4.14 一致）：
   * 从映射键 `{direction}:{arrayPath}._items[*]/[No.n].{field}` 中提取数组与元素声明。
   * Request 段保持互斥：存在固定下标时不再保留 `[*]`。
   */
  const deriveInstances = (fields?: Record<string, { apiPath?: string }>): Record<string, ArrayInstance[]> => {
    const derived: Record<string, ArrayInstance[]> = {};
    Object.keys(fields ?? {}).forEach((key) => {
      const separator = key.indexOf(':');
      if (separator < 0) return;
      const direction = key.slice(0, separator);
      const path = key.slice(separator + 1);
      const matched = path.match(/^(.*?)\._items(\[[^\]]*\])/);
      if (!matched) return;
      const arrayKey = `${direction}:${matched[1]}`;
      const suffix = matched[2];
      const list = derived[arrayKey] ?? [];
      if (suffix === '[*]') {
        if (!list.some((item) => item.choice === 'all')) list.push({ id: `${arrayKey}_all`, choice: 'all' });
      } else {
        // Field Mapping 的实例下标就是方括号里的数字（`_items[2]` → index 2）。
        const no = Number(suffix.replace(/[^0-9]/g, ''));
        const index = Number.isFinite(no) ? Math.max(0, no) : 0;
        if (!list.some((item) => item.choice === 'custom' && item.index === index)) list.push({ id: `${arrayKey}_${index}`, choice: 'custom', index });
      }
      derived[arrayKey] = list;
    });
    Object.entries(derived).forEach(([key, list]) => {
      if (key.startsWith('request:') && list.some((item) => item.choice === 'custom')) {
        derived[key] = list.filter((item) => item.choice !== 'all');
      }
    });
    return derived;
  };
  const spiRows = { request: buildRows(spiTrees.request, 'request'), response: buildRows(spiTrees.response, 'response') };
  const leafFields = [...spiRows.request, ...spiRows.response].filter((field) => field.leaf);
  const mappedPath = (field: MappingField, direction: Direction) =>
    mode === 'config' ? draft[field.key] || '' : saved?.fields[field.key]?.apiPath ?? defaultApiMapping(field, apiFields[direction]);
  const persist = (next: Record<string, SavedMapping>) => { setStore(next); localStorage.setItem(MAPPING_STORAGE_KEY, JSON.stringify(next)); };
  const beginConfig = () => {
    setDraft(Object.fromEntries((['request', 'response'] as Direction[]).flatMap((direction) =>
      spiRows[direction].filter((field) => field.leaf).map((field) => [field.key, saved?.fields[field.key]?.apiPath ?? defaultApiMapping(field, apiFields[direction])]))));
    setDirtyKeys(new Set());
    setMode('config');
  };
  const updateApiPath = (key: string, path: string) => {
    setDraft((current) => ({ ...current, [key]: path }));
    setDirtyKeys((current) => new Set(current).add(key));
  };
  /** 取路径里最深一层 `_items` 的方括号取值（`[*]` / `[No.2]` / `[0]`）。 */
  const elementSuffix = (path: string): string | undefined => {
    const index = path.lastIndexOf('._items[');
    if (index < 0) return undefined;
    const close = path.indexOf(']', index);
    return close < 0 ? undefined : path.slice(index + '._items'.length, close + 1);
  };
  /** 从已存路径里解析 No.n（1 基）→ 0 基下标。 */
  const elementNoOf = (path: string): number | undefined => {
    const matched = path.match(/\[No\.(\d+)\]/);
    return matched ? Math.max(2, Number(matched[1])) - 1 : undefined;
  };
  /**
   * 选择 API 字段：若选到 API 数组元素，
   * - SPI 行是 `[*]` → API 侧同样按 `[*]` 逐元素（不弹窗）；
   * - SPI 行是固定下标 → 弹窗声明 API 取哪个元素（与 http 组件同口径）。
   */
  const selectApiPath = (field: MappingRow, path: string | undefined) => {
    if (!path) return updateApiPath(field.key, '');
    if (!path.includes('_items')) return updateApiPath(field.key, path);
    const spiSuffix = elementSuffix(field.path);
    if (spiSuffix === '[*]') return updateApiPath(field.key, resolveArrayElementPath(path, 'all'));
    const previousNo = elementNoOf(draft[field.key] ?? saved?.fields[field.key]?.apiPath ?? '');
    setApiElementModal({ key: field.key, path, choice: previousNo ? 'custom' : 'first', index: previousNo ?? 0 });
  };
  const submitConfig = () => {
    // D1：已选到数组元素但未完成下标 → 阻断保存。
    const incomplete = leafFields.find((field) => field.configurable && (draft[field.key] ?? '').includes('_items') && !/\[[^\]]+\]/.test(draft[field.key] ?? ''));
    if (incomplete) return void message.error(`Complete the array element selection for ${incomplete.path}`);
    if (!leafFields.length || (saved?.submitted && !dirtyKeys.size)) return;
    persist({ ...store, [scope]: submitMapping(saved, draft, leafFields.map((field) => field.key), dirtyKeys, timestamp(), 'Current User') });
    setMode('view');
  };
  const submitDeploy = () => {
    if (!saved || !environment || !selectedKeys.size) return;
    persist({ ...store, [scope]: deployMapping(saved, environment, selectedKeys, timestamp(), 'Current User') });
    setSelectedKeys(new Set()); setEnvironment(undefined); setMode('view');
  };
  const cancel = () => { setMode('view'); setEnvironment(undefined); setSelectedKeys(new Set()); };
  const toggleSelected = (keys: string[], checked: boolean) => {
    setSelectedKeys((current) => {
      const next = new Set(current);
      for (const key of keys) if (checked) next.add(key); else next.delete(key);
      return next;
    });
  };
  /** Array 元素实例：新增（默认下一个固定下标，也可选 `*`）/ 删除。 */
  const openInstanceModal = (direction: Direction, field: MappingRow) => {
    const key = `${direction}:${field.path}`;
    const list = arrayInstances[key] ?? DEFAULT_INSTANCES;
    const nextIndex = list.filter((item) => item.choice === 'custom').reduce((max, item) => Math.max(max, item.index ?? 0), -1) + 1;
    setInstanceModal({ key, choice: 'custom', index: nextIndex });
  };
  /**
   * 元素实例新增：
   * - api → spi（request）：`[*]` 与 `[i]` 互斥——加 `[*]` 清掉固定下标，加固定下标清掉 `[*]`；
   * - spi → api（response）：`[*]` 与 `[i]` 可共存。
   */
  const addInstance = (key: string, choice: 'all' | 'custom', index?: number) => {
    const requestSide = key.startsWith('request:');
    setArrayInstances((current) => {
      const list = [...(current[key] ?? DEFAULT_INSTANCES)];
      if (choice === 'all') {
        if (list.some((item) => item.choice === 'all')) return current;
        const keptAll = requestSide ? [] : list;
        return { ...current, [key]: [...keptAll, { id: `all_${Date.now()}`, choice: 'all' }] };
      }
      const next = typeof index === 'number' && index >= 0 ? index : 0;
      if (list.some((item) => item.choice === 'custom' && item.index === next)) return current;
      const kept = requestSide ? list.filter((item) => item.choice !== 'all') : list;
      return { ...current, [key]: [...kept, { id: `idx_${next}_${Date.now()}`, choice: 'custom', index: next }] };
    });
  };
  const removeInstance = (direction: Direction, field: MappingRow) => {
    const key = `${direction}:${field.path}`;
    const arrayKey = field.arrayKey as string;
    setArrayInstances((current) => {
      const list = (current[arrayKey] ?? DEFAULT_INSTANCES).filter((item) => item.id !== field.instanceId);
      return { ...current, [arrayKey]: list };
    });
    // 同步清掉该实例下已填写的映射草稿。
    setDraft((current) => {
      const next = { ...current };
      Object.keys(next).forEach((draftKey) => { if (draftKey === key || draftKey.startsWith(`${key}.`)) delete next[draftKey]; });
      return next;
    });
  };

  const renderSection = (direction: Direction) => {
    const request = direction === 'request';
    const fields = spiRows[direction];
    const eligible = fields.filter((field) => field.leaf && canDeployField(saved?.fields[field.key]?.status, environment)).map((field) => field.key);
    return <section className="field-mapping-section" key={direction}>
      <Title level={5}><span className="field-mapping-marker" />{request ? 'Request (API TO SPI)' : 'Response (SPI TO API)'}</Title>
      <div className="field-mapping-scroll">
        <div className={`field-mapping-grid field-mapping-head${mode === 'config' ? ' is-config' : ''}${mode === 'deploy' ? ' is-deploy' : ''}`}>
          {mode === 'deploy' && <Checkbox aria-label={`Select eligible ${direction} mappings`} disabled={!eligible.length} checked={Boolean(eligible.length) && eligible.every((key) => selectedKeys.has(key))} indeterminate={eligible.some((key) => selectedKeys.has(key)) && !eligible.every((key) => selectedKeys.has(key))} onChange={(event) => toggleSelected(eligible, event.target.checked)} />}
          <span>{request ? 'API' : 'SPI'}</span><span>{request ? 'API Field Type' : 'SPI Field Type'}</span>
          <span aria-hidden="true" /><span>{request ? 'SPI' : 'API'}</span><span>{request ? 'SPI Field Type' : 'API Field Type'}</span>
          {mode !== 'config' && <><span>Deploy Status</span><span>Operate Time</span><span>Operator</span></>}
        </div>
        {fields.map((field) => {
          const apiPath = mappedPath(field, direction);
          const apiField = apiFields[direction].find((candidate) => candidate.path === apiPath);
          const state = saved?.fields[field.key];
          const eligibleForDeploy = field.leaf && canDeployField(state?.status, environment);
          const apiOptions = apiFields[direction].filter((candidate) => candidate.leaf && candidate.type === field.type)
            .map((candidate) => ({ value: candidate.path, label: candidate.path }));
          const canManageArray = mode === 'config' && field.type === 'Array' && field.extension && !field.instanceId;
          const spiName = <div className="field-mapping-fixed" title={field.path} style={{ paddingLeft: field.depth * 16, display: 'flex', alignItems: 'center', gap: 2 }}>
            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{field.path}</span>
            {canManageArray && <Button type="text" size="small" aria-label={`Add element row for ${field.path}`} icon={<PlusOutlined />} onClick={() => openInstanceModal(direction, field)} />}
            {field.instanceId && mode === 'config' && <Button type="text" size="small" danger aria-label={`Remove element row for ${field.path}`} icon={<MinusOutlined />} onClick={() => removeInstance(direction, field)} />}
          </div>;
          const spiType = <div className="field-mapping-fixed">{field.type}</div>;
          // 生产口径：只有 extraRequest / extraResponse 下的字段可配置，其余为只读展示。
          const apiName = field.leaf
            ? (field.configurable
                ? <Select value={apiPath || undefined} options={apiOptions} showSearch optionFilterProp="label" allowClear placeholder={mode === 'config' ? 'Select API field' : '—'} disabled={mode !== 'config'} onChange={(path: string | undefined) => selectApiPath(field, path)} aria-label={`API field for ${field.path}`} />
                : <div className="field-mapping-fixed" title={apiPath}>{apiPath || '—'}</div>)
            : <span />;
          const apiType = field.leaf ? <div className="field-mapping-fixed">{apiField?.type || '—'}</div> : <span />;
          const status = state?.status;
          return <div className={`field-mapping-grid field-mapping-row${mode === 'config' ? ' is-config' : ''}${mode === 'deploy' ? ' is-deploy' : ''}${!field.leaf ? ' object-row' : ''}`} key={field.key}>
            {mode === 'deploy' && <Checkbox disabled={!eligibleForDeploy} checked={selectedKeys.has(field.key)} onChange={(event) => toggleSelected([field.key], event.target.checked)} aria-label={`Select ${field.path} mapping`} />}
            {request ? apiName : spiName}{request ? apiType : spiType}
            {field.leaf ? <ArrowRightOutlined className="field-mapping-arrow" /> : <span />}
            {request ? spiName : apiName}{request ? spiType : apiType}
            {mode !== 'config' && <>{field.leaf ? status ? <Tag color={status === 'DRAFT' ? 'green' : 'purple'}>{status === 'DRAFT' ? 'Draft' : status}</Tag> : <Text>—</Text> : <span />}
              <Text className="field-mapping-audit">{field.leaf ? state?.operateTime || '—' : ''}</Text>
              <Text className="field-mapping-audit">{field.leaf ? state?.operator || '—' : ''}</Text></>}
          </div>;
        })}
      </div>
    </section>;
  };

  return <div className="service-field-mapping-page">
    <section className="capability-features-heading">
      <Breadcrumb items={[
        { title: 'Basic Info', href: '/basic-info/country' },
        { title: demoReturnUrl ? 'Demo' : 'Service', href: demoReturnUrl || `/basic-info/service?bt=${encodeURIComponent(businessType)}` },
        ...(!demoReturnUrl ? [{ title: 'Service Capability', href: backUrl }] : []),
        { title: 'Field Mapping' },
      ]} />
      <button className="capability-child-back" type="button" onClick={() => navigate(backUrl)}><LeftOutlined /><Title level={4}>Field Mapping</Title></button>
    </section>
    <div className="field-mapping-tabs" role="tablist" aria-label="Mapping implementation type">
      <button type="button" role="tab" aria-selected={tab === 'config'} className={tab === 'config' ? 'active' : ''} disabled={mode !== 'view'} onClick={() => setTab('config')}>Config</button>
      <button type="button" role="tab" aria-selected={tab === 'code'} className={tab === 'code' ? 'active' : ''} disabled={mode !== 'view'} onClick={() => setTab('code')}>Code</button>
    </div>
    <main className="field-mapping-panel">
      <div className="field-mapping-toolbar">
        <div className="capability-page-context">
          <Text>Business Type: <Text strong>{businessType}</Text></Text>
          <Text>Service: <Text strong>{service}</Text></Text>
          <Text>Ability: <Text strong>{ability}</Text></Text>
          <Text>Action: <Text strong>{action}</Text></Text>
        </div>
        {tab === 'config' && mode === 'view' && <div><Button type="primary" onClick={beginConfig}>Config</Button><Button type="primary" disabled={!saved?.submitted} onClick={() => { setEnvironment(undefined); setSelectedKeys(new Set()); setMode('deploy'); }}>Deploy</Button></div>}
      </div>
      {tab === 'config' ? <>
        {mode === 'deploy' && <div className="field-mapping-environment"><label htmlFor="field-mapping-environment">* Environment</label><Select id="field-mapping-environment" placeholder="Daily/Pre/Prod" value={environment} onChange={(value: DeployEnvironment) => { setEnvironment(value); setSelectedKeys(new Set()); }} options={(['DAILY', 'PRE', 'PROD'] as DeployEnvironment[]).map((value) => ({ value, label: value }))} /></div>}
        {renderSection('request')}{renderSection('response')}
      </> : <div className="field-mapping-code-placeholder"><Text strong>Code mapping</Text><Text type="secondary">Code-based field mapping is retained as a separate implementation mode. Configuration details are not included in this demo.</Text></div>}
    </main>
    {mode !== 'view' && <div className="field-mapping-footer"><Button onClick={cancel}>Cancel</Button><Button type="primary" disabled={mode === 'config' ? !leafFields.length || Boolean(saved?.submitted && !dirtyKeys.size) : !environment || !selectedKeys.size} onClick={mode === 'config' ? submitConfig : submitDeploy}>Submit</Button></div>}
    {/* SPI 行是固定下标时，API 数组元素需声明取第几个（First / Last / No.n）。 */}
    <ArrayElementModal
      open={apiElementModal !== null}
      path={apiElementModal?.path ?? ''}
      allowAll={false}
      targetHint={false}
      initialChoice={apiElementModal?.choice}
      initialIndex={apiElementModal?.index}
      onCancel={() => setApiElementModal(null)}
      onConfirm={(choice, index) => {
        if (apiElementModal) {
          const resolved = choice === 'custom'
            ? resolveArrayElementPath(apiElementModal.path, 'custom', typeof index === 'number' ? index : 0)
            : resolveArrayElementPath(apiElementModal.path, choice);
          updateApiPath(apiElementModal.key, resolved);
        }
        setApiElementModal(null);
      }}
    />
    {/* SPI Array 字段的元素实例声明（`*` / 固定下标）。 */}
    <ArrayElementModal
      open={instanceModal !== null}
      path={instanceModal ? instanceModal.key.split(':').slice(1).join(':') : ''}
      allowAll={false}
      targetHint={false}
      choices={['all', 'custom']}
      numbering="index"
      hint="(*) maps every element one-to-one. A fixed index adds one element row that you can map separately."
      initialChoice={instanceModal?.choice}
      initialIndex={instanceModal?.index}
      onCancel={() => setInstanceModal(null)}
      onConfirm={(choice, index) => {
        if (instanceModal) addInstance(instanceModal.key, choice === 'custom' ? 'custom' : 'all', index);
        setInstanceModal(null);
      }}
    />
  </div>;
}
