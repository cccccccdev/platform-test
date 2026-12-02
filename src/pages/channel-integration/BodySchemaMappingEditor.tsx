import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Cascader, Input, message, Modal, Select, Space, Switch, Tag, Tooltip, Typography } from 'antd';
import {
  ArrowRightOutlined,
  CaretDownOutlined,
  CaretRightOutlined,
  DeleteOutlined,
  HolderOutlined,
  ImportOutlined,
  MinusSquareOutlined,
  PlusOutlined,
  PlusSquareOutlined,
} from '@ant-design/icons';
import TargetMappingList, { createTargetMapping, normalizeTargetMappings, TargetMappingColumnHeaders } from './TargetMappingList';
import type { TargetMapping } from './TargetMappingList';
import MappingOperationSelector, { type MappingOperationConfig, type MappingOperationOption } from './MappingOperationSelector';
import type { ConditionalAssignmentConfig, ConditionalAssignmentField } from './conditionalAssignmentModel';
import { createInitialConfig } from './conditionalAssignmentModel';
import { operationResultType } from './operationResultType';
import { ArrayElementModal, type ArrayElementChoice, pathUnderArray, resolveArrayElementPath } from './ArrayElementSelect';

const { Text } = Typography;

/** Request 方向：source 选到数组元素（路径含 _items）时，用户声明的取元素方式。 */
export type SourceArrayElement = ArrayElementChoice;

export interface BodySchemaNode {
  id: string;
  name: string;
  type: string;
  required?: boolean;
  description?: string;
  sourceId?: string | string[];
  operation?: string | string[];
  operationConfig?: MappingOperationConfig;
  /** 条件赋值操作类的配置（选中 conditional-assignment 后由弹窗保存）。 */
  conditionalConfig?: ConditionalAssignmentConfig;
  /** response 方向：该行是 conditional assignment 自动新增的目标字段行（FIELD 名置空只读置灰，右侧 target mapping 用于选 SPI 目标字段）。 */
  conditionalTargetRow?: boolean;
  /** 触发该目标行的字段行 id（同一字段行重复选条件赋值时复用，不再叠加新行）。 */
  conditionalTargetFor?: string;
  targetValue?: string;
  targetMappings?: TargetMapping[];
  generatedDataConfig?: { mode: 'default' | 'customPrefix'; prefix?: string };
  /** Request 方向：source 路径含 _items 时选定的数组元素（first/last/custom/all）。 */
  sourceArrayElement?: SourceArrayElement;
  /** sourceArrayElement === 'custom' 时的 0-based 下标。 */
  sourceArrayElementIndex?: number;
  /**
   * Request 方向：本行是 Array 下的 `_items` 元素实例时的实例声明。
   * `all` = `*`（逐元素平移，一个 Array 下最多一个）；`custom` + elementIndex = 固定下标拷贝（如 [0]/[2]）。
   * 未标记的存量 `_items` 视作 `*` 实例。
   */
  elementChoice?: Extract<ArrayElementChoice, 'all' | 'custom'>;
  /** elementChoice === 'custom' 时的实例下标。 */
  elementIndex?: number;
  children?: BodySchemaNode[];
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
  value?: BodySchemaNode[];
  onChange?: (value: BodySchemaNode[]) => void;
  sourceOptions: MappingOption[];
  dataTypeOptions: Array<{ label: string; value: string }>;
  operationOptions: MappingOperationOption[];
  direction?: 'request' | 'response';
  targetOptions?: MappingOption[];
  sourcePlaceholder?: string;
  targetPlaceholder?: string;
  schemaOnly?: boolean;
  /** 详情只读态。 */
  readOnly?: boolean;
}

type DragState = { parentPath: number[]; index: number } | null;

const createNode = (withTargetMapping = false): BodySchemaNode => ({
  id: `body_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  name: '',
  type: 'String',
  required: false,
  description: '',
  targetMappings: withTargetMapping ? [createTargetMapping()] : undefined,
});

const createArrayItem = (type = 'String', sample?: unknown, withTargetMapping = false): BodySchemaNode => ({
  ...createNode(withTargetMapping && !['Object', 'Array'].includes(type)),
  name: '_items',
  type,
  children: type === 'Object' && sample && typeof sample === 'object' && !Array.isArray(sample)
    ? jsonObjectToNodes(sample as Record<string, unknown>, withTargetMapping)
    : undefined,
});

const inferJsonType = (value: unknown): string => {
  if (Array.isArray(value)) return 'Array';
  if (value !== null && typeof value === 'object') return 'Object';
  if (typeof value === 'boolean') return 'Boolean';
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) return 'String';
    return value >= -2147483648 && value <= 2147483647 ? 'Integer' : 'Long';
  }
  return 'String';
};

const jsonObjectToNodes = (record: Record<string, unknown>, withTargetMapping = false): BodySchemaNode[] =>
  Object.entries(record).map(([name, value]) => {
    const type = inferJsonType(value);
    return {
      ...createNode(withTargetMapping && !['Object', 'Array'].includes(type)),
      name,
      type,
      children: type === 'Object'
        ? jsonObjectToNodes(value as Record<string, unknown>, withTargetMapping)
        : type === 'Array'
          ? [createArrayItem((value as unknown[]).length ? inferJsonType((value as unknown[])[0]) : 'String', (value as unknown[])[0], withTargetMapping)]
          : undefined,
    };
  });

const optionType = (options: MappingOption[], selected?: string | string[]): string => {
  const selectedValue = Array.isArray(selected) ? selected[selected.length - 1] : selected;
  for (const option of options) {
    if ('options' in option) {
      const match = option.options.find((item) => item.value === selectedValue);
      if (match) return match.type ?? 'String';
    } else if (option.value === selectedValue) return option.type ?? 'String';
  }
  return 'String';
};

const SOURCE_ARRAY_SEGMENT = '_items';

const sourceValueText = (sourceId?: string | string[]): string | undefined =>
  Array.isArray(sourceId) ? sourceId[sourceId.length - 1] : sourceId;

/** source 路径是否为数组下的元素（路径含 _items 段）。 */
const sourceUnderArray = (sourceId?: string | string[]): boolean =>
  pathUnderArray(sourceValueText(sourceId));

/** 把 source 完整路径中最深一层的 _items 替换为 _items[用户选择]（仅用于展示）。 */
const resolvedSourcePath = resolveArrayElementPath;

/** 实例是否按 `*`（逐元素）语义工作：已标记按标记；未标记的存量 `_items` 兼容旧数据——
 * 其下任一字段行的左侧来源是数组下元素 → 按 `[*]`；否则按固定 `[0]`（平台旧的静默取 0 行为）。
 */
const instanceIsStar = (instance?: BodySchemaNode): boolean => {
  if (!instance) return true;
  if (instance.elementChoice) return instance.elementChoice === 'all';
  const hasArraySource = (nodes: BodySchemaNode[]): boolean =>
    nodes.some((node) => sourceUnderArray(node.sourceId) || hasArraySource(node.children ?? []));
  return hasArraySource(instance.children ?? []);
};

/** 实例的展示下标：custom → `[n]`；未标记存量按上下文 → `[*]` 或 `[0]`。 */
const instanceBracket = (instance?: BodySchemaNode): string => {
  if (!instance) return '[*]';
  if (instance.elementChoice === 'custom') return `[${instance.elementIndex ?? 0}]`;
  return instanceIsStar(instance) ? '[*]' : '[0]';
};

/** 深拷贝节点并重新生成 id（用作 Array 下新增的固定下标元素实例）；映射配置一并清空，由用户重新配置。 */
const cloneInstance = (node: BodySchemaNode, index: number): BodySchemaNode => ({
  ...node,
  id: `${node.id}_i${index}_${Math.random().toString(36).slice(2, 7)}`,
  elementChoice: 'custom',
  elementIndex: index,
  // 新实例不继承来源/目标映射：request 清左侧 source，response 清右侧 targetMappings（子行递归同样清空）。
  sourceId: undefined,
  sourceArrayElement: undefined,
  sourceArrayElementIndex: undefined,
  targetMappings: undefined,
  targetValue: undefined,
  children: node.children?.map((child) => cloneInstance(child, index)),
});

/** 判断树路径指向的行是否为 Array 下的 `_items` 元素实例行（父节点是 Array 类型）。 */
const isArrayItemRow = (nodes: BodySchemaNode[], path: number[]): boolean => {
  if (path.length < 2) return false;
  const parentPath = path.slice(0, -1);
  const parent = getSiblings(nodes, parentPath.slice(0, -1))[parentPath[parentPath.length - 1]];
  return parent?.type === 'Array' && nodes && getSiblings(nodes, parentPath)[path[path.length - 1]]?.name === '_items';
};

/** 判断树路径指向的元素实例行是否为主实例（最上方，index 0）——只有它可编辑结构并广播变更。 */
const isPrimaryElementInstance = (nodes: BodySchemaNode[], path: number[]): boolean =>
  path[path.length - 1] === 0 && isArrayItemRow(nodes, path);

/**
 * response 方向：把「字段行在树里的位置」拼成点分路径（如 `results._items.number`），
 * 用于在弹窗里展示「从来源数组取哪个元素」。request 方向优先用 sourceId 的末段路径。
 */
const sourcePathOf = (node: { sourceId?: string | string[]; name?: string }, path: number[], nodes?: BodySchemaNode[]): string => {
  const fromSource = Array.isArray(node.sourceId) ? node.sourceId[node.sourceId.length - 1] : node.sourceId;
  if (fromSource) return fromSource;
  if (!nodes) return node.name ?? '';
  const segments: string[] = [];
  let current = nodes;
  for (const index of path) {
    const item = current[index];
    if (!item) break;
    if (item.name) segments.push(item.name);
    current = item.children ?? [];
  }
  return segments.join('.');
};

/**
 * 把 sourceOptions（分组或带 children 嵌套）拍平成条件赋值弹窗的候选字段列表。
 * 每个叶子取点分 value 的末段作为展示名，path 为完整级联路径，type 用于运算符过滤。
 */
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
      result.push({
        id: value,
        path,
        name: path[path.length - 1],
        type: item.type ?? 'String',
      });
    }
  };
  walk(options);
  return result;
};

const countNodes = (nodes: BodySchemaNode[]): number =>
  nodes.reduce((count, node) => count + 1 + countNodes(node.children ?? []), 0);

const isConditionalOperation = (operation?: string | string[]): boolean =>
  Array.isArray(operation) ? operation[0] === 'conditional-assignment' : operation === 'conditional-assignment';

/**
 * 剥离所有「非目标行」上的 conditional 痕迹（操作类 + 配置）。
 * response 方向下 conditional 只允许存在于新增的目标行（conditionalTargetRow）上，
 * 其余行哪怕残留在行级 operation、某条 target mapping 或 conditionalConfig 上，都一并清掉（幂等）。
 * 没有任何改动时返回原数组引用，便于上层用 useMemo 判断「是否已干净」。
 */
const stripConditionalOperation = (nodes: BodySchemaNode[]): BodySchemaNode[] => {
  let changed = false;
  const next = nodes.map((node) => {
    const children = node.children ? stripConditionalOperation(node.children) : node.children;
    const childrenChanged = children !== node.children;
    if (node.conditionalTargetRow) {
      if (!childrenChanged) return node;
      changed = true;
      return { ...node, children };
    }
    const mappings = normalizeTargetMappings(node);
    const mappingHasConditional = mappings.some((mapping) => isConditionalOperation(mapping.operation));
    const rowHasConditional = isConditionalOperation(node.operation);
    const hasConditionalConfig = Boolean(node.conditionalConfig);
    if (!mappingHasConditional && !rowHasConditional && !hasConditionalConfig) {
      if (!childrenChanged) return node;
      changed = true;
      return { ...node, children };
    }
    changed = true;
    return {
      ...node,
      children,
      operation: rowHasConditional ? undefined : node.operation,
      operationConfig: rowHasConditional ? undefined : node.operationConfig,
      conditionalConfig: undefined,
      targetMappings: mappingHasConditional
        ? mappings.map((mapping) => (isConditionalOperation(mapping.operation) ? { ...mapping, operation: undefined, operationConfig: undefined } : mapping))
        : node.targetMappings,
    };
  });
  return changed ? next : nodes;
};

const collectContainerIds = (nodes: BodySchemaNode[]): string[] =>
  nodes.flatMap((node) => ['Object', 'Array'].includes(node.type) ? [node.id, ...collectContainerIds(node.children ?? [])] : []);

/** response 方向：从字段树（用户录入的 FIELD 名）构建条件赋值弹窗的候选字段（体现 Object/Array 层级）。 */
const collectResponseConditionalFields = (nodes: BodySchemaNode[], parentPath: string[] = []): ConditionalAssignmentField[] =>
  nodes.flatMap((node) => {
    const path = [...parentPath, node.name];
    if (['Object', 'Array'].includes(node.type)) {
      return collectResponseConditionalFields(node.children ?? [], path);
    }
    if (!node.name) return [];
    return [{
      id: path.join('.'),
      path,
      name: node.name,
      type: node.type,
    }];
  });

const updateAtPath = (nodes: BodySchemaNode[], path: number[], updater: (node: BodySchemaNode) => BodySchemaNode): BodySchemaNode[] => {
  const [index, ...rest] = path;
  return nodes.map((node, nodeIndex) => {
    if (nodeIndex !== index) return node;
    if (rest.length === 0) return updater(node);
    return { ...node, children: updateAtPath(node.children ?? [], rest, updater) };
  });
};

const getSiblings = (nodes: BodySchemaNode[], parentPath: number[]): BodySchemaNode[] => {
  if (parentPath.length === 0) return nodes;
  const [index, ...rest] = parentPath;
  return getSiblings(nodes[index]?.children ?? [], rest);
};

const replaceSiblings = (nodes: BodySchemaNode[], parentPath: number[], siblings: BodySchemaNode[]): BodySchemaNode[] => {
  if (parentPath.length === 0) return siblings;
  const [index, ...rest] = parentPath;
  return nodes.map((node, nodeIndex) => nodeIndex === index
    ? { ...node, children: replaceSiblings(node.children ?? [], rest, siblings) }
    : node);
};

const requestColumns = 'minmax(155px, .9fr) 80px 20px 115px 64px 20px minmax(200px, 1.1fr) 90px 56px minmax(120px, .75fr) 52px';
const responseColumns = 'minmax(200px, 1.1fr) 90px 56px minmax(140px, .8fr) minmax(520px, 2.4fr)';

const collectTargetValues = (nodes: BodySchemaNode[], excludeId?: string): string[] => nodes.flatMap((node) => [
  ...(node.id === excludeId ? [] : normalizeTargetMappings(node).map((mapping) => mapping.targetValue).filter((target): target is string => Boolean(target))),
  ...collectTargetValues(node.children ?? [], excludeId),
]);

export default function BodySchemaMappingEditor({ value = [], onChange, sourceOptions, dataTypeOptions, operationOptions, direction = 'request', targetOptions = [], sourcePlaceholder = 'Credential or generated data', targetPlaceholder = 'Token or Expiry', schemaOnly = false, readOnly = false }: Props) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [rootCollapsed, setRootCollapsed] = useState(false);
  const [rootType, setRootType] = useState('Object');
  const [rootSourceId, setRootSourceId] = useState<string[]>([]);
  const [rootOperation, setRootOperation] = useState<string[]>([]);
  const [rootOperationConfig, setRootOperationConfig] = useState<MappingOperationConfig>();
  const [rootTargetMappings, setRootTargetMappings] = useState<TargetMapping[]>([]);
  const [dragState, setDragState] = useState<DragState>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [jsonDraft, setJsonDraft] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [referenceConfigPath, setReferenceConfigPath] = useState<number[] | null>(null);
  const [referenceMode, setReferenceMode] = useState<'default' | 'customPrefix'>('default');
  const [referencePrefix, setReferencePrefix] = useState('');
  /**
   * Request 方向：source 选到数组元素（路径含 _items）时的「取哪个元素」弹窗。
   * 右侧行在 `*` 实例下 → 来源锁定 [*]，不弹窗；其余场景弹窗只提供 first/last/custom（不含 *）。
   */
  const [arrayElementModal, setArrayElementModal] = useState<{ path: number[] } | null>(null);
  const [arrayElementChoice, setArrayElementChoice] = useState<SourceArrayElement>('first');
  const [arrayElementCustomIndex, setArrayElementCustomIndex] = useState(0);
  /** Request 方向：Array 元素实例管理弹窗（`*` 或固定下标，二者互斥）；类型改为 Array 时自动弹出，「+」按钮可再次打开。 */
  const [instanceModal, setInstanceModal] = useState<{ path: number[]; choice: 'all' | 'custom'; index: number } | null>(null);
  /**
   * Response 方向对称能力：左侧字段行位于 Array 之下时，右侧 TARGET FIELD 选到数组元素
   * 需要声明取哪个元素。`targetUnderArray` 决定弹窗是否提供 `*`（目标也在数组下才有）。
   */
  const [targetElementModal, setTargetElementModal] = useState<{ path: number[]; mappingId: string; targetValue: string; targetUnderArray: boolean } | null>(null);
  /**
   * response 方向的唯一可信值：先把非目标行上的 conditional 痕迹剥干净。
   * 渲染与所有写操作都基于它，因此脏数据既不会显示，也会在任一次交互后写回干净版本。
   * 已干净时返回原引用（不发散、不触发多余渲染）。
   */
  const effectiveValue = useMemo(
    () => (direction === 'response' && !schemaOnly ? stripConditionalOperation(value) : value),
    [value, direction, schemaOnly],
  );
  const total = useMemo(() => countNodes(effectiveValue), [effectiveValue]);
  const schemaColumns = 'minmax(250px, 1.4fr) 100px 56px minmax(180px, 1fr) 52px';
  const columns = schemaOnly ? schemaColumns : direction === 'request' ? requestColumns : responseColumns;
  const cascaderSourceOptions = sourceOptions.map((option) => 'options' in option
    ? { label: option.label, value: option.label, children: option.options }
    : option);
  // 条件赋值弹窗的候选字段（拍平 sourceOptions，带 type 用于运算符过滤）。
  const conditionalFields = useMemo(() => flattenConditionalFields(sourceOptions), [sourceOptions]);
  // response 方向：条件字段候选 = 用户录入的 FIELD 名（体现层级），与 request 的 SPI 候选树不同。
  const responseConditionalFields = useMemo(() => collectResponseConditionalFields(effectiveValue), [effectiveValue]);

  const emit = (next: BodySchemaNode[]) => onChange?.(next);
  const withDefaultTargetMapping = direction === 'response' && !schemaOnly;

  // 历史脏数据（非目标行上残留 conditional）在挂载后立即写回干净版本，
  // 免得用户什么都不改、保存时却被校验拦住。strip 幂等且干净时返回原引用，不会循环。
  useEffect(() => {
    if (direction === 'response' && !schemaOnly && effectiveValue !== value) onChange?.(effectiveValue);
  }, [effectiveValue, value, direction, schemaOnly, onChange]);

  /** 在主实例子树内的相对位置插入子字段（保持条件赋值目标行沉底）。 */
  const insertInNode = (node: BodySchemaNode, relative: number[], newNode: BodySchemaNode): BodySchemaNode => {
    if (relative.length === 0) {
      const children = node.children ?? [];
      const conditionalIndex = children.findIndex((item) => item.conditionalTargetRow);
      return { ...node, children: conditionalIndex >= 0 ? [...children.slice(0, conditionalIndex), newNode, ...children.slice(conditionalIndex)] : [...children, newNode] };
    }
    return { ...node, children: (node.children ?? []).map((child, childIndex) => (childIndex === relative[0] ? insertInNode(child, relative.slice(1), newNode) : child)) };
  };

  /** 从主实例子树内的相对位置移除子字段。 */
  const removeFromNode = (node: BodySchemaNode, relative: number[]): BodySchemaNode => {
    if (relative.length === 1) return { ...node, children: (node.children ?? []).filter((_, childIndex) => childIndex !== relative[0]) };
    return { ...node, children: (node.children ?? []).map((child, childIndex) => (childIndex === relative[0] ? removeFromNode(child, relative.slice(1)) : child)) };
  };

  const addAt = (parentPath: number[]) => {
    const newNode = createNode(withDefaultTargetMapping);
    // 主实例子树内加子字段 → 广播（follower 同位置 cloneInstance 加入），单次 emit。
    // relative 以主实例行自身（instancePath）为基准：parentPath===instancePath 表示插到主实例的 children。
    const instancePath = primaryInstanceAncestor([...parentPath, 0]);
    if (instancePath) {
      const rootParentPath = instancePath.slice(0, -1);
      emitPrimarySync(rootParentPath, (primary) => insertInNode(primary, parentPath.slice(instancePath.length), newNode));
    } else {
      const siblings = getSiblings(effectiveValue, parentPath);
      // 条件赋值目标行固定沉底：新增普通字段行插到它上方，不把它挤到中间。
      const conditionalIndex = siblings.findIndex((item) => item.conditionalTargetRow);
      const nextSiblings = conditionalIndex >= 0
        ? [...siblings.slice(0, conditionalIndex), newNode, ...siblings.slice(conditionalIndex)]
        : [...siblings, newNode];
      emit(replaceSiblings(effectiveValue, parentPath, nextSiblings));
    }
    if (parentPath.length > 0) {
      const parent = getSiblings(effectiveValue, parentPath.slice(0, -1))[parentPath[parentPath.length - 1]];
      if (parent) setCollapsedIds((current) => {
        const next = new Set(current);
        next.delete(parent.id);
        return next;
      });
    }
  };

  const removeAt = (path: number[]) => {
    const parentPath = path.slice(0, -1);
    const index = path[path.length - 1];
    // 主实例子孙行删除 → 广播（follower 同位置子字段一并移除），单次 emit；
    // 删除主实例行自身（instancePath === path）或树外行 → 普通删除（其余实例保留）。
    const instancePath = primaryInstanceAncestor(path);
    if (instancePath && path.length > instancePath.length) {
      const rootParentPath = instancePath.slice(0, -1);
      // relative 以主实例行自身（instancePath）为基准。
      emitPrimarySync(rootParentPath, (primary) => removeFromNode(primary, path.slice(instancePath.length)));
      return;
    }
    const siblings = getSiblings(effectiveValue, parentPath);
    emit(replaceSiblings(effectiveValue, parentPath, siblings.filter((_, siblingIndex) => siblingIndex !== index)));
  };

  const updateNode = (path: number[], updates: Partial<BodySchemaNode>) => emit(updateAtPath(effectiveValue, path, (node) => ({ ...node, ...updates })));

  /**
   * response 方向：字段行的 target mapping 选中 conditional-assignment 时触发。
   * ① 先把所有非目标行上残留的 conditional 操作类清掉（触发行因此变回普通字段行）；
   * ② 目标行**固定追加到 ROOT 的最末**（不跟随触发行所在层级——条件赋值是「决策 + 目标」，
   *    不是外部 API 报文的组成部分，放进 Object 里会被误读为报文层级）；
   * ③ **每选一次就新增一行**：同一条字段行可以配多个条件赋值（各对应一个不同的 SPI 目标字段），
   *    所以不做按行去重。
   * 一次 emit 完成，避免连续 emit 基于旧 value 互相覆盖。
   */
  const handleResponseConditionalSelected = (path: number[]) => {
    const stripped = stripConditionalOperation(value);
    // 记录来源行，便于后续（删除触发行时）联动清理。
    const triggerId = getSiblings(stripped, path.slice(0, -1))[path[path.length - 1]]?.id;
    const targetRow: BodySchemaNode = {
      ...createNode(true),
      conditionalTargetRow: true,
      conditionalTargetFor: triggerId,
      conditionalConfig: createInitialConfig(),
      targetMappings: [{ ...createTargetMapping(), operation: ['conditional-assignment', 'conditional-assignment'], conditionalTarget: true }],
    };
    emit([...stripped, targetRow]);
  };
  const selectNodeSource = (path: number[], sourceId: string[]) => {
    const node = getSiblings(effectiveValue, path.slice(0, -1))[path[path.length - 1]];
    const elementSource = sourceUnderArray(sourceId);
    // 数组元素来源要求本行目标字段（FIELD）先确定，否则拦截选择并清掉左侧已选值，
    // 避免级联残留旧值导致后续校验与落库异常。
    if (elementSource && !node?.name?.trim()) {
      message.warning('Select the target field (FIELD) on the right before choosing a source value under an array.');
      updateNode(path, { sourceId: undefined, sourceArrayElement: undefined, sourceArrayElementIndex: undefined });
      return;
    }
    // `*` 实例行不再限制来源必须为数组元素；选到数组下元素仍需声明下标（不含 *）。
    if (elementSource) {
      // 行位于 `*` 元素实例下 → 来源直接默认 [*]（逐元素一一对应），不弹窗、行内不提供 Change。
      if (nodeUnderStarInstance(path)) {
        updateNode(path, { sourceId, sourceArrayElement: 'all', sourceArrayElementIndex: undefined });
        return;
      }
      // 规则 4：左值是数组下元素 → 弹窗声明取哪个元素（不含 *）。
      updateNode(path, { sourceId });
      setArrayElementChoice('custom');
      setArrayElementCustomIndex(typeof node?.sourceArrayElementIndex === 'number' && node.sourceArrayElementIndex >= 0 ? node.sourceArrayElementIndex : 0);
      setArrayElementModal({ path });
      return;
    }
    updateNode(path, { sourceId, sourceArrayElement: undefined, sourceArrayElementIndex: undefined });
    if (sourceId[sourceId.length - 1] === 'generated.reference-number') {
      setReferenceMode(node?.generatedDataConfig?.mode ?? 'default');
      setReferencePrefix(node?.generatedDataConfig?.prefix ?? '');
      setReferenceConfigPath(path);
    }
  };

  /** 从行内预览的链接重新打开「选择数组元素」弹窗（补选或修改）。 */
  const openArrayElementModal = (path: number[]) => {
    const node = getSiblings(effectiveValue, path.slice(0, -1))[path[path.length - 1]];
    setArrayElementChoice('custom');
    setArrayElementCustomIndex(typeof node?.sourceArrayElementIndex === 'number' && node.sourceArrayElementIndex >= 0 ? node.sourceArrayElementIndex : 0);
    setArrayElementModal({ path });
  };

  /** 打开 Array 元素实例弹窗（`*` 或固定下标）；已有固定下标实例时默认选中它。request 与 response 同。 */
  const openInstanceModal = (path: number[]) => {
    if (readOnly || schemaOnly) return;
    const arrayNode = getSiblings(effectiveValue, path.slice(0, -1))[path[path.length - 1]];
    const custom = (arrayNode?.children ?? []).find((instance) => instance.elementChoice === 'custom');
    setInstanceModal({ path, choice: custom ? 'custom' : 'all', index: custom?.elementIndex ?? 0 });
  };

  /**
   * 应用元素实例选择。
   * request 方向：`*` 与固定下标互斥——选 `*` 清掉其余实例；选固定下标时单 `*` 实例原地转换。
   * response 方向：`*` 与固定下标**共存**——无 `*` 实例时选 `*` 会标记首个实例；固定下标总是复制新实例。
   */
  const applyInstanceChoice = (path: number[], choice: 'all' | 'custom', index?: number) => {
    const coexist = direction === 'response';
    const arrayNode = getSiblings(effectiveValue, path.slice(0, -1))[path[path.length - 1]];
    const instances = arrayNode?.children ?? [];
    const target = typeof index === 'number' ? index : 0;
    if (choice === 'all') {
      // response：`*` 也作为**新增**实例追加（与固定下标共存，不覆盖已有下标行）；无实例时才创建首个。
      if (coexist) {
        if (instances.some((instance) => instance.elementChoice === 'all')) return;
        const copy = instances[0]
          ? { ...cloneInstance(instances[0], -1), elementChoice: 'all' as const, elementIndex: undefined }
          : createArrayItem('String', undefined, withDefaultTargetMapping);
        updateNode(path, { children: [...instances, copy] });
        return;
      }
      const first = instances[0];
      const kept = first
        ? { ...first, elementChoice: 'all' as const, elementIndex: undefined }
        : createArrayItem('String', undefined, withDefaultTargetMapping);
      // request：`*` 独占（其余实例删除）。
      updateNode(path, { children: [kept] });
      return;
    }
    if (instances.some((instance) => instance.elementChoice === 'custom' && instance.elementIndex === target)) return;
    if (!coexist && instances.length === 1 && instances[0].elementChoice !== 'custom') {
      // request：当前只有一个 `*` 实例 → 原地转换为固定下标（映射配置同步清空，由用户重新配置）。
      updateNode(path, { children: [{ ...instances[0], elementChoice: 'custom', elementIndex: target, sourceId: undefined, sourceArrayElement: undefined, sourceArrayElementIndex: undefined, targetMappings: undefined, targetValue: undefined, children: instances[0].children?.map((child) => cloneInstance(child, target)) }] });
      return;
    }
    const template = instances[0];
    const copy = template
      ? cloneInstance(template, target)
      : { ...createArrayItem('String', undefined, withDefaultTargetMapping), elementChoice: 'custom' as const, elementIndex: target };
    updateNode(path, { children: [...instances, copy] });
  };

  /**
   * response 方向：TARGET FIELD 选定后回调（仅目标选到数组下元素时触发）。
   * `*` 实例下的行不再限制目标必须为数组元素；固定下标实例下的行（或普通字段行）选到
   * 数组元素 → 弹窗声明取哪个元素（不含 `*`），方括号挂在右侧目标字段路径的 `_items` 上。
   */
  const handleTargetSelected = (path: number[], mappingId: string, targetValue: string, targetUnderArray: boolean) => {
    if (!targetUnderArray) return;
    // 行位于 `*` 元素实例下 → 目标直接默认 [*]（逐元素一一对应），不弹窗、行内不提供 Change。
    // ★ 单次 emit 必须带上 targetValue：TargetMappingList 的 onChange 已先行写入新目标，
    // 这里的 effectiveValue 还是旧快照，漏掉会把刚选的目标覆盖回旧值。
    if (nodeUnderStarInstance(path)) {
      const staleNode = getSiblings(effectiveValue, path.slice(0, -1))[path[path.length - 1]];
      const mappings = normalizeTargetMappings(staleNode ?? {}).map((mapping) => mapping.id === mappingId
        ? { ...mapping, targetValue, targetArrayElement: 'all' as const, targetArrayElementIndex: undefined }
        : mapping);
      updateNode(path, { targetMappings: mappings });
      return;
    }
    setTargetElementModal({ path, mappingId, targetValue, targetUnderArray });
  };

  /** 读取某行某条 mapping 的当前元素声明（重新打开弹窗时作初始值）。 */
  const targetElementOf = (path: number[], mappingId: string) => {
    const node = getSiblings(effectiveValue, path.slice(0, -1))[path[path.length - 1]];
    return normalizeTargetMappings(node ?? {}).find((mapping) => mapping.id === mappingId);
  };

  /**
   * 元素实例结构同步（单次 emit）：主实例（最上方 `_items` 行）结构变更后，
   * 把新结构按**位置对齐**广播到同 Array 下的其余实例——
   * type/required/name/description 跟随主实例，同位置子字段保留各自的映射配置，
   * 多出的子字段带空映射加入（cloneInstance），消失的子字段连同映射移除。
   * 顶层（`_items` 行本身）不同步 name（name 只是下标展示），其余字段同步。
   * ★ 必须一次 emit 完成主实例更新 + 广播：若先 updateNode 再同步，第二次会基于旧
   * effectiveValue 快照重建数组，把主实例刚写入的变更覆盖回滚（表现为"自己没变、别人变了"）。
   */
  /** 清除节点及其子树的来源/目标映射与数组声明（类型变更时使用）。 */
  const clearMappingsDeep = (node: BodySchemaNode): BodySchemaNode => ({
    ...node,
    sourceId: undefined,
    sourceArrayElement: undefined,
    sourceArrayElementIndex: undefined,
    targetMappings: undefined,
    targetValue: undefined,
    children: node.children?.map(clearMappingsDeep),
  });
  /** 在实例子树内按相对位置清理映射（与主实例同步使用）。 */
  const clearAtRelative = (node: BodySchemaNode, relative: number[]): BodySchemaNode => {
    if (!relative.length) return clearMappingsDeep(node);
    return { ...node, children: node.children?.map((child, index) => index === relative[0] ? clearAtRelative(child, relative.slice(1)) : child) };
  };
  const emitPrimarySync = (instanceParentPath: number[], mutatePrimary: (primary: BodySchemaNode) => BodySchemaNode, clearRelative?: number[]) => {
    const siblings = getSiblings(effectiveValue, instanceParentPath);
    if (siblings.length <= 1) { emit(replaceSiblings(effectiveValue, instanceParentPath, [mutatePrimary(siblings[0])])); return; }
    const updatedPrimary = mutatePrimary(siblings[0]);
    const align = (primaryNode: BodySchemaNode, follower: BodySchemaNode, isRoot: boolean): BodySchemaNode => ({
      ...follower,
      ...(isRoot ? {} : { name: primaryNode.name, description: primaryNode.description }),
      type: primaryNode.type,
      required: primaryNode.required,
      children: primaryNode.children
        ? primaryNode.children.map((primaryChild, childIndex) => {
          const match = follower.children?.[childIndex];
          return match ? align(primaryChild, match, false) : cloneInstance(primaryChild, follower.elementIndex ?? 0);
        })
        : undefined,
    });
    const next = siblings.map((instance, index) => {
      if (index === 0) return updatedPrimary;
      const aligned = align(updatedPrimary, instance, true);
      return clearRelative ? clearAtRelative(aligned, clearRelative) : aligned;
    });
    emit(replaceSiblings(effectiveValue, instanceParentPath, next));
  };

  /** 找到 path 所在（或自身）的主实例根路径；不在任何主实例子树内时返回 null。 */
  const primaryInstanceAncestor = (path: number[]): number[] | null => {
    let found: number[] | null = null;
    for (let end = 2; end <= path.length; end++) {
      const candidate = path.slice(0, end);
      if (isArrayItemRow(effectiveValue, candidate) && candidate[candidate.length - 1] === 0) found = candidate;
    }
    return found;
  };

  /**
   * 行是否位于 `*` 元素实例子树内（按最近一层 `_items` 实例判断）。
   * 与实例行展示口径一致：显式 `*`，以及未标记但按旧数据推断为逐元素的实例，都视为 `*`。
   */
  const nodeUnderStarInstance = (path: number[]): boolean => {
    for (let end = path.length; end >= 2; end--) {
      const candidate = path.slice(0, end);
      if (isArrayItemRow(effectiveValue, candidate)) {
        const instance = getSiblings(effectiveValue, candidate.slice(0, -1))[candidate[candidate.length - 1]];
        return instanceIsStar(instance);
      }
    }
    return false;
  };

  /**
   * 把「未标记但按 `*` 解释」的旧实例显式标记为 `*`。
   * 旧数据没有 elementChoice 时，实例是否 `*` 由子行来源推断；一旦本行切到条件赋值会清空来源，
   * 推断结果就会翻转。这里在切换前先把推断结果固化，保证条件赋值弹窗能识别「目标在 `*` 实例下」。
   */
  const markStarInstance = (nodes: BodySchemaNode[], path: number[]): BodySchemaNode[] => {
    for (let end = path.length; end >= 2; end--) {
      const candidate = path.slice(0, end);
      if (!isArrayItemRow(nodes, candidate)) continue;
      const parentPath = candidate.slice(0, -1);
      const index = candidate[candidate.length - 1];
      const siblings = getSiblings(nodes, parentPath);
      const instance = siblings[index];
      if (!instance || instance.elementChoice) return nodes;
      if (!instanceIsStar(instance)) return nodes;
      return replaceSiblings(nodes, parentPath, siblings.map((item, itemIndex) => itemIndex === index ? { ...item, elementChoice: 'all' as const, elementIndex: undefined } : item));
    }
    return nodes;
  };

  /** 主实例子树内行的结构编辑（name/type/required/description）→ 更新自身并按位置对齐广播到其余实例；树外行走普通 updateNode。 */
  const updatePrimaryTree = (path: number[], updates: Partial<BodySchemaNode>) => {
    const instancePath = primaryInstanceAncestor(path);
    if (!instancePath) { updateNode(path, updates); return; }
    const rootParentPath = instancePath.slice(0, -1);
    // relative 以主实例行自身（instancePath）为基准、指向 primary 的 children 链；
    // updateAtPath 从 primary.children 开始走（[primary] 数组本身只承载 relative 为空的自身编辑）。
    const relative = path.slice(instancePath.length);
    emitPrimarySync(rootParentPath, (primary) => {
      if (relative.length === 0) return { ...primary, ...updates };
      return { ...primary, children: updateAtPath(primary.children ?? [], relative, (node) => ({ ...node, ...updates })) };
    });
  };

  const changeType = (path: number[], nextType: string) => {
    const parentPath = path.slice(0, -1);
    const node = getSiblings(effectiveValue, parentPath)[path[path.length - 1]];
    // 元素实例同步：非主实例行的 type 选择已禁用（renderNode），此处兜底拦截。
    if (isArrayItemRow(effectiveValue, path) && path[path.length - 1] !== 0) return;
    const isPrimary = isPrimaryElementInstance(effectiveValue, path);
    const typeChanged = Boolean(node?.type) && node?.type !== nextType;
    /** 类型变更时清除该字段（含子字段）的映射与元素声明。 */
    const cleared: Partial<BodySchemaNode> = typeChanged
      ? { sourceId: undefined, sourceArrayElement: undefined, sourceArrayElementIndex: undefined, targetMappings: undefined, targetValue: undefined }
      : {};
    /** 主实例子树内变更的相对位置（用于让跟随实例同步清理）。 */
    const instancePath = primaryInstanceAncestor(path);
    const clearRelative = typeChanged && instancePath ? path.slice(instancePath.length) : undefined;
    /** 主实例 type 变更 → 更新自身 + 按位置对齐广播到其余实例（单次 emit，避免旧快照覆盖）。 */
    const applyTypeChange = (updates: Partial<BodySchemaNode>) => {
      if (!isPrimary) { updateNode(path, { ...updates, ...cleared }); return; }
      emitPrimarySync(parentPath, (primary) => ({ ...primary, ...updates, ...cleared }), clearRelative);
    };
    if (['Object', 'Array'].includes(node?.type ?? '') && !['Object', 'Array'].includes(nextType) && (node?.children?.length ?? 0) > 0) {
      Modal.confirm({
        title: 'Change field type?',
        content: 'Changing this container to a scalar type will remove all child fields.',
        okText: 'Change Type',
        okButtonProps: { danger: true },
        onOk: () => {
          applyTypeChange({
            type: nextType,
            children: [],
            targetMappings: withDefaultTargetMapping ? [createTargetMapping()] : undefined,
          });
        },
      });
      return;
    }
    const nextChildren = nextType === 'Object'
      ? (node?.type === 'Object' ? node.children ?? [] : [])
      : nextType === 'Array'
        // request 方向：类型改为 Array 时默认按 `*` 逐元素（不弹窗），需要固定下标时用行内「+」新增。
        ? [{ ...createArrayItem('String', undefined, withDefaultTargetMapping), ...(direction === 'request' && !schemaOnly ? { elementChoice: 'all' as const, elementIndex: undefined } : {}) }]
        : undefined;
    applyTypeChange({
      type: nextType,
      targetMappings: ['Object', 'Array'].includes(nextType)
        ? undefined
        : normalizeTargetMappings(node ?? {}).length > 0
          ? normalizeTargetMappings(node ?? {})
          : withDefaultTargetMapping ? [createTargetMapping()] : undefined,
      children: nextChildren,
    });
    // response 方向仍弹窗声明元素实例（`*` 与固定下标可共存）；request 方向已默认 `*`。
    if (nextType === 'Array' && !schemaOnly && direction === 'response') openInstanceModal(path);
  };

  const changeRootType = (nextType: string) => {
    setRootType(nextType);
    // request 方向根节点改为 Array 时同样默认 `*`。
    if (nextType === 'Array') emit([{ ...createArrayItem('String', undefined, withDefaultTargetMapping), ...(direction === 'request' && !schemaOnly ? { elementChoice: 'all' as const, elementIndex: undefined } : {}) }]);
    else if (nextType !== 'Object') emit([]);
    else if (rootType !== 'Object') emit([]);
    setRootCollapsed(false);
  };

  const moveSibling = (parentPath: number[], from: number, to: number) => {
    if (from === to) return;
    const siblings = [...getSiblings(effectiveValue, parentPath)];
    const [moved] = siblings.splice(from, 1);
    siblings.splice(to, 0, moved);
    emit(replaceSiblings(effectiveValue, parentPath, siblings));
  };

  const toggleNode = (id: string) => setCollapsedIds((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const importJson = () => {
    try {
      const parsed: unknown = JSON.parse(jsonDraft);
      if (parsed === null || typeof parsed !== 'object') {
        setJsonError('The ROOT value must be a JSON object or array.');
        return;
      }
      if (Array.isArray(parsed)) {
        setRootType('Array');
        emit([createArrayItem(parsed.length ? inferJsonType(parsed[0]) : 'String', parsed[0], withDefaultTargetMapping)]);
      } else {
        setRootType('Object');
        emit(jsonObjectToNodes(parsed as Record<string, unknown>, withDefaultTargetMapping));
      }
      setCollapsedIds(new Set());
      setRootCollapsed(false);
      setImportOpen(false);
      setJsonDraft('');
      setJsonError('');
    } catch {
      setJsonError('Enter valid JSON before importing.');
    }
  };

  /** 目标字段行选中的 SPI 字段（作为条件赋值弹窗 THEN/DEFAULT 的右侧目标，逐行读取）。 */
  const targetLabelOf = (node: BodySchemaNode): string | undefined =>
    normalizeTargetMappings(node).find((mapping) => mapping.targetValue)?.targetValue;

  const renderNode = (node: BodySchemaNode, path: number[], depth: number, isArrayItem = false, underLocked = false): ReactNode => {
    const isObject = node.type === 'Object';
    const isArray = node.type === 'Array';
    const isContainer = isObject || isArray;
    const collapsed = collapsedIds.has(node.id);
    const parentPath = path.slice(0, -1);
    const siblingIndex = path[path.length - 1];
    /**
     * 元素实例同步：Array 下的多个 `_items` 实例共享同一结构，只有**最上方（首个）实例**可编辑
     * 字段名/type/required/description/子字段，其余实例整棵子树只读跟随（映射配置 source/target 仍各自独立）。
     */
    const isPrimaryInstance = isArrayItem && siblingIndex === 0;
    const schemaLocked = (isArrayItem && !isPrimaryInstance) || underLocked;
    const instanceLockHint = 'Structure follows the primary element row above. Edit it there.';

    return (
      <div key={node.id}>
        <div
          draggable={!isArrayItem}
          onDragStart={() => setDragState({ parentPath, index: siblingIndex })}
          onDragEnd={() => setDragState(null)}
          onDragOver={(event) => {
            if (dragState && JSON.stringify(dragState.parentPath) === JSON.stringify(parentPath)) event.preventDefault();
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (dragState && JSON.stringify(dragState.parentPath) === JSON.stringify(parentPath)) moveSibling(parentPath, dragState.index, siblingIndex);
            setDragState(null);
          }}
          style={{
            display: 'grid',
            gridTemplateColumns: columns,
            gap: 8,
            alignItems: 'center',
            minHeight: 43,
            padding: '5px 8px',
            borderBottom: '1px solid #f0f0f0',
            borderTop: node.conditionalTargetRow ? '1px solid #d9d9d9' : undefined,
            background: dragState?.index === siblingIndex && JSON.stringify(dragState.parentPath) === JSON.stringify(parentPath) ? '#e6f4ff' : '#fff',
          }}
        >
          {!schemaOnly && direction === 'request' && (isContainer ? <><span /><span /><span /><span /><span /><span /></> : <>
            {/* 本行赋值选中条件赋值后，左侧来源控件没有可填内容，整段让位给一行提示文字（与派生目标行同款）。 */}
            {node.operation?.[0] === 'conditional-assignment'
              ? <div style={{ gridColumn: '1 / 4', color: '#8c8c8c', fontSize: 12 }}>Please config the conditional assignment.</div>
              : <>
                <div style={{ minWidth: 0 }}>
                  <Cascader value={node.sourceId as string[] | undefined} placeholder={sourcePlaceholder} options={cascaderSourceOptions} expandTrigger="click" showSearch onChange={(sourceId) => selectNodeSource(path, sourceId as string[])} />
                  {(() => {
                    const src = sourceValueText(node.sourceId);
                    if (!src || !src.split('.').includes(SOURCE_ARRAY_SEGMENT)) return null;
                    // 行位于 `*` 元素实例下 → 来源锁定 [*]，不提供 Change 入口。
                    const starLocked = nodeUnderStarInstance(path);
                    const element = starLocked ? 'all' : (node.sourceArrayElement ?? 'first');
                    const resolved = resolvedSourcePath(src, element, node.sourceArrayElementIndex);
                    const bracket = resolved.match(/^(.*_items)(\[[^\]]*\])(.*)$/);
                    const bracketColor = element === 'all' ? '#722ed1' : '#d46b08';
                    return (
                      <div style={{ marginTop: 4, fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#8c8c8c', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {bracket
                            ? <>{bracket[1]}<span style={{ color: bracketColor, fontWeight: 600 }}>{bracket[2]}</span>{bracket[3]}</>
                            : resolved}
                        </span>
                        {!starLocked && <Button type="link" size="small" style={{ padding: 0, height: 'auto', fontSize: 11 }} onClick={() => openArrayElementModal(path)}>{node.sourceArrayElement ? 'Change' : 'Select element'}</Button>}
                      </div>
                    );
                  })()}
                </div>
                <Text style={{ fontSize: 12 }}>{optionType(sourceOptions, node.sourceId)}</Text>
                <ArrowRightOutlined style={{ color: '#8c8c8c' }} />
              </>}
            <MappingOperationSelector
              value={node.operation as string[] | undefined}
              config={node.operationConfig}
              options={operationOptions}
              fieldOptions={cascaderSourceOptions}
              readOnly={readOnly}
              conditionalConfig={node.conditionalConfig}
              conditionalFields={conditionalFields}
              conditionalTargetLabel={node.name || undefined}
              conditionalTargetType={node.type}
              // 本行（target）位于 `*` 元素实例下 → 条件赋值 THEN/DEFAULT 的 Value 选数组下字段直接 `[*]`。
              conditionalTargetUnderStar={nodeUnderStarInstance(path)}
              onConditionalConfig={(conditionalConfig) => updateNode(path, { conditionalConfig })}
              onChange={(operation, operationConfig) => {
                // 选中 conditional-assignment 时清除左侧已选字段，避免「字段+条件赋值」语义冲突；
                // 清空前先把旧实例的 `*` 推断固化，否则 targetUnderStar 会随来源清空而变成 false。
                if (operation?.[0] === 'conditional-assignment') {
                  const marked = markStarInstance(effectiveValue, path);
                  emit(updateAtPath(marked, path, (item) => ({ ...item, operation, operationConfig, sourceId: undefined })));
                  return;
                }
                updateNode(path, { operation, operationConfig, sourceId: node.sourceId });
              }}
            />
            <Text style={{ fontSize: 12 }}>{operationResultType(node.operation) ?? ''}</Text>
            <ArrowRightOutlined style={{ color: '#8c8c8c' }} />
          </>)}
          {/* 条件赋值派生的目标行：左侧字段信息无意义，整体让位给一行提示文字（配置在右侧 target mapping 里）。 */}
          {node.conditionalTargetRow
            ? <div style={{ gridColumn: '1 / 5', color: '#8c8c8c', fontSize: 12 }}>Please config the conditional assignment.</div>
            : <>
              <div style={{ display: 'flex', alignItems: 'center', minWidth: 0, paddingLeft: depth * 20 }}>
                <Tooltip title="Drag to reorder within this level">
                  <HolderOutlined style={{ color: '#bfbfbf', cursor: 'grab', marginRight: 6 }} />
                </Tooltip>
                {isContainer ? (
                  <Button type="text" size="small" icon={collapsed ? <CaretRightOutlined /> : <CaretDownOutlined />} onClick={() => toggleNode(node.id)} style={{ width: 24, padding: 0, marginRight: 2 }} />
                ) : <span style={{ width: 26 }} />}
                <Input
                  value={isArrayItem ? (!schemaOnly ? `_items.${instanceBracket(node)}` : '_items') : node.name}
                  disabled={readOnly || isArrayItem || schemaLocked}
                  placeholder="Field name"
                  status={!node.name ? 'error' : undefined}
                  onChange={(event) => updatePrimaryTree(path, { name: event.target.value })}
                  style={isArrayItem && !schemaOnly ? { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: node.elementChoice === 'custom' ? '#d46b08' : '#722ed1', fontWeight: 600 } : undefined}
                />
              </div>
              <Select value={node.type} options={isArrayItem ? dataTypeOptions.filter(option => option.value !== 'Array') : dataTypeOptions} disabled={schemaLocked} onChange={(nextType) => changeType(path, nextType)} />
              <div style={{ textAlign: 'center' }}><Switch size="small" checked={!!node.required} disabled={readOnly || schemaLocked} onChange={(required) => updatePrimaryTree(path, { required })} /></div>
              <Input value={node.description} placeholder="Optional" disabled={schemaLocked} onChange={(event) => updatePrimaryTree(path, { description: event.target.value })} />
            </>}
          {!schemaOnly && direction === 'response' && (isContainer
            ? <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
              {isObject && <Tooltip title={schemaLocked ? instanceLockHint : 'Add child field'}><Button type="text" size="small" icon={<PlusOutlined />} disabled={schemaLocked} onClick={() => addAt(path)} /></Tooltip>}
              {/* 规则 2（response）：Array 行的「+」→ 管理元素实例（* 与固定下标共存）。 */}
              {isArray && !isArrayItem && (
                <Tooltip title="Add array element (*) or fixed index"><Button type="text" size="small" icon={<PlusOutlined />} disabled={readOnly} onClick={() => openInstanceModal(path)} /></Tooltip>
              )}
              {/* 元素实例行：所在 Array 有多于一个实例时才允许删除单个实例。 */}
              {isArrayItem && getSiblings(effectiveValue, parentPath).length > 1 && (
                <Tooltip title="Delete element instance"><Button type="text" size="small" danger aria-label="Delete element instance" icon={<DeleteOutlined />} disabled={readOnly} onClick={() => removeAt(path)} /></Tooltip>
              )}
              {!isArrayItem && <Tooltip title="Delete field"><Button type="text" size="small" danger aria-label={`Delete field ${node.name || node.id}`} icon={<DeleteOutlined />} onClick={() => removeAt(path)} /></Tooltip>}
            </div>
            : <TargetMappingList
              value={normalizeTargetMappings(node)}
              targetOptions={targetOptions}
              operationOptions={operationOptions}
              targetPlaceholder={targetPlaceholder}
              reservedTargetValues={collectTargetValues(effectiveValue, node.id)}
              readOnly={readOnly}
              onConditionalSelected={node.conditionalTargetRow ? undefined : () => handleResponseConditionalSelected(path)}
              lockedConditional={node.conditionalTargetRow}
              conditionalConfig={node.conditionalConfig}
              conditionalFields={responseConditionalFields}
              conditionalTargetLabel={node.conditionalTargetRow ? targetLabelOf(node) : undefined}
              conditionalTargetType={node.conditionalTargetRow ? optionType(targetOptions, targetLabelOf(node)) : undefined}
              conditionalFieldPlaceholder="select field"
              onConditionalConfig={(config) => updateNode(path, { conditionalConfig: config })}
              onChange={(targetMappings) => updateNode(path, { targetMappings, operation: undefined, targetValue: undefined })}
              onRemoveLast={() => removeAt(path)}
              onTargetSelected={(mappingId, targetValue, targetUnderArray) => handleTargetSelected(path, mappingId, targetValue, targetUnderArray)}
            />)}
          {(schemaOnly || direction !== 'response') && <Space size={0}>
            {isObject && <Tooltip title={schemaLocked ? instanceLockHint : 'Add child field'}><Button type="text" size="small" icon={<PlusOutlined />} disabled={schemaLocked} onClick={() => addAt(path)} /></Tooltip>}
            {/* 规则 2：Array 行的「+」→ 管理元素实例（* 或固定下标，互斥）。 */}
            {direction === 'request' && !schemaOnly && isArray && !isArrayItem && (
              <Tooltip title="Add array element (*) or fixed index"><Button type="text" size="small" icon={<PlusOutlined />} disabled={readOnly} onClick={() => openInstanceModal(path)} /></Tooltip>
            )}
            {/* 元素实例行：所在 Array 有多于一个实例时才允许删除单个实例。 */}
            {direction === 'request' && !schemaOnly && isArrayItem && getSiblings(effectiveValue, parentPath).length > 1 && (
              <Tooltip title="Delete element instance"><Button type="text" size="small" danger aria-label="Delete element instance" icon={<DeleteOutlined />} disabled={readOnly} onClick={() => removeAt(path)} /></Tooltip>
            )}
            {!isArrayItem && <Tooltip title="Delete field"><Button type="text" size="small" danger aria-label={`Delete field ${node.name || node.id}`} icon={<DeleteOutlined />} onClick={() => removeAt(path)} /></Tooltip>}
          </Space>}
        </div>
        {isContainer && !collapsed && (node.children ?? []).map((child, index) => renderNode(child, [...path, index], depth + 1, isArray, underLocked || (isArrayItem && !isPrimaryInstance)))}
        {isObject && !collapsed && (node.children?.length ?? 0) === 0 && (
          <div style={{ marginLeft: 48 + depth * 20, color: '#8c8c8c', padding: '7px 0', fontSize: 12 }}>
            No child fields. <Button type="link" size="small" style={{ padding: 0 }} onClick={() => addAt(path)}>Add child</Button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ border: '1px solid #e8e8e8', borderRadius: 8, overflow: 'hidden', background: '#fff' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', background: '#fafafa', borderBottom: '1px solid #e8e8e8' }}>
        <Space size={8}>
          <Text strong>Body Schema & Mapping</Text>
          <Tag style={{ margin: 0 }}>{total} fields</Tag>
        </Space>
        <Space size={6}>
          <Tooltip title="Expand all"><Button size="small" icon={<PlusSquareOutlined />} onClick={() => { setRootCollapsed(false); setCollapsedIds(new Set()); }} /></Tooltip>
          <Tooltip title="Collapse all"><Button size="small" icon={<MinusSquareOutlined />} onClick={() => { setRootCollapsed(true); setCollapsedIds(new Set(collectContainerIds(effectiveValue))); }} /></Tooltip>
          <Button size="small" icon={<ImportOutlined />} onClick={() => setImportOpen(true)}>Import JSON</Button>
        </Space>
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
          <div style={{ display: 'grid', gridTemplateColumns: columns, gap: 8, alignItems: 'center', minHeight: 44, padding: '5px 8px', background: '#f5f7ff', borderBottom: '1px solid #e8e8e8' }}>
            {!schemaOnly && direction === 'request' && (['Object', 'Array'].includes(rootType) ? <><span /><span /><span /><span /><span /><span /></> : <>
              <Cascader value={rootSourceId} placeholder={sourcePlaceholder} options={cascaderSourceOptions} expandTrigger="click" showSearch onChange={(next) => setRootSourceId(next as string[])} />
              <Text style={{ fontSize: 12 }}>{optionType(sourceOptions, rootSourceId)}</Text>
              <ArrowRightOutlined style={{ color: '#8c8c8c' }} />
              <MappingOperationSelector value={rootOperation} config={rootOperationConfig} options={operationOptions} onChange={(operation, operationConfig) => { setRootOperation(operation ?? []); setRootOperationConfig(operationConfig); }} />
              <Text style={{ fontSize: 12 }}>{operationResultType(rootOperation) ?? ''}</Text>
              <ArrowRightOutlined style={{ color: '#8c8c8c' }} />
            </>)}
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <Button type="text" size="small" icon={rootCollapsed ? <CaretRightOutlined /> : <CaretDownOutlined />} onClick={() => setRootCollapsed(!rootCollapsed)} style={{ width: 24, padding: 0, marginRight: 8 }} />
              <Tag color="purple" style={{ margin: 0, fontWeight: 600 }}>ROOT</Tag>
            </div>
            <Select value={rootType} options={dataTypeOptions} onChange={changeRootType} />
            <Text type="secondary" style={{ textAlign: 'center' }}>—</Text><Text type="secondary">—</Text>
            {!schemaOnly && direction === 'response' && (['Object', 'Array'].includes(rootType)
              ? <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                {rootType === 'Object' && <Tooltip title="Add child field under ROOT"><Button type="text" size="small" icon={<PlusOutlined />} onClick={() => addAt([])} /></Tooltip>}
              </div>
              : <TargetMappingList
                value={rootTargetMappings}
                targetOptions={targetOptions}
                operationOptions={operationOptions}
                targetPlaceholder={targetPlaceholder}
                reservedTargetValues={collectTargetValues(effectiveValue)}
                readOnly={readOnly}
                onChange={setRootTargetMappings}
              />)}
            {(schemaOnly || direction !== 'response') && (rootType === 'Object' ? <Tooltip title="Add child field under ROOT"><Button type="text" size="small" icon={<PlusOutlined />} onClick={() => addAt([])} /></Tooltip> : <span />)}
          </div>
          {!rootCollapsed && (
            <div style={{ maxHeight: 480, overflowY: 'auto' }}>
              {effectiveValue.length > 0 ? effectiveValue.map((node, index) => renderNode(node, [index], 0, rootType === 'Array')) : rootType === 'Object' ? (
                <div style={{ color: '#8c8c8c', padding: '22px 36px' }}>
                  No child fields defined under ROOT. <Button type="link" size="small" style={{ padding: 0 }} onClick={() => addAt([])}>Add child</Button>
                </div>
              ) : (
                <div style={{ color: '#8c8c8c', padding: '22px 36px' }}>Scalar ROOT does not contain child fields.</div>
              )}
            </div>
          )}
        </div>
      </div>
      <Modal
        title="Import JSON as Body Schema"
        open={importOpen}
        okText="Import"
        onOk={importJson}
        onCancel={() => { setImportOpen(false); setJsonError(''); }}
        destroyOnHidden
      >
        <Text type="secondary">Paste a JSON object. Importing replaces the fields currently defined under ROOT.</Text>
        <Input.TextArea
          value={jsonDraft}
          onChange={(event) => { setJsonDraft(event.target.value); setJsonError(''); }}
          placeholder={'{\n  "client_id": "example",\n  "customer": {\n    "name": "Ada"\n  }\n}'}
          autoSize={{ minRows: 10, maxRows: 18 }}
          status={jsonError ? 'error' : undefined}
          style={{ marginTop: 12, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
        />
        {jsonError && <Text type="danger" style={{ display: 'block', marginTop: 6 }}>{jsonError}</Text>}
      </Modal>
      <Modal
        title="Generate Reference Number"
        open={referenceConfigPath !== null}
        okButtonProps={{ disabled: referenceMode === 'customPrefix' && !referencePrefix.trim() }}
        onCancel={() => setReferenceConfigPath(null)}
        onOk={() => {
          if (referenceConfigPath) updateNode(referenceConfigPath, { generatedDataConfig: { mode: referenceMode, prefix: referenceMode === 'customPrefix' ? referencePrefix.trim() : undefined } });
          setReferenceConfigPath(null);
        }}
      >
        <div style={{ marginBottom: 16 }}><Text strong>Generation Mode</Text></div>
        <Select style={{ width: '100%' }} value={referenceMode} onChange={setReferenceMode} options={[{ label: 'Default', value: 'default' }, { label: 'Custom Prefix', value: 'customPrefix' }]} />
        {referenceMode === 'customPrefix' && <div style={{ marginTop: 16 }}><Text strong>Prefix</Text><Input value={referencePrefix} onChange={(event) => setReferencePrefix(event.target.value)} placeholder="Enter a custom reference prefix" style={{ marginTop: 8 }} /></div>}
      </Modal>
      <ArrayElementModal
        open={arrayElementModal !== null}
        path={sourceValueText(arrayElementModal ? getSiblings(effectiveValue, arrayElementModal.path.slice(0, -1))[arrayElementModal.path[arrayElementModal.path.length - 1]]?.sourceId : undefined) ?? ''}
        allowAll={false}
        targetHint={false}
        initialChoice={arrayElementChoice}
        initialIndex={arrayElementCustomIndex}
        onCancel={() => setArrayElementModal(null)}
        onConfirm={(choice, index) => {
          if (arrayElementModal) {
            updateNode(arrayElementModal.path, {
              sourceArrayElement: choice,
              sourceArrayElementIndex: choice === 'custom' ? index : undefined,
            });
          }
          setArrayElementModal(null);
        }}
      />
      {/* Request 方向：Array 元素实例管理（`*` 或固定下标，互斥；固定下标复制 _items 实例挂到 Array 下）。 */}
      <ArrayElementModal
        open={instanceModal !== null}
        path={(() => {
          if (!instanceModal) return '';
          const arrayNode = getSiblings(effectiveValue, instanceModal.path.slice(0, -1))[instanceModal.path[instanceModal.path.length - 1]];
          return `${sourcePathOf(arrayNode ?? {}, instanceModal.path, effectiveValue) || 'array'}._items`;
        })()}
        allowAll={false}
        targetHint={false}
        choices={['all', 'custom']}
        numbering="index"
        hint={direction === 'response'
          ? '(*) maps elements one-to-one by index and can coexist with fixed index copies. A fixed index materializes a copy of the element under this array.'
          : '(*) maps elements one-to-one by index. A fixed index materializes a copy of the element under this array. (*) and fixed indices are mutually exclusive — adding (*) clears existing fixed indices.'}
        initialChoice={instanceModal?.choice ?? 'all'}
        initialIndex={instanceModal?.index}
        onCancel={() => setInstanceModal(null)}
        onConfirm={(choice, index) => {
          if (instanceModal) applyInstanceChoice(instanceModal.path, choice === 'custom' ? 'custom' : 'all', index);
          setInstanceModal(null);
        }}
      />
      <ArrayElementModal
        open={targetElementModal !== null}
        path={targetElementModal?.targetValue ?? ''}
        // 规则 4：弹窗不含 `*`（`*` 只能来自 `*` 实例的锁定，不能在弹窗里手选）。
        allowAll={false}
        targetHint={false}
        initialChoice='custom'
        initialIndex={targetElementModal ? targetElementOf(targetElementModal.path, targetElementModal.mappingId)?.targetArrayElementIndex : undefined}
        onCancel={() => setTargetElementModal(null)}
        onConfirm={(choice, index) => {
          if (targetElementModal) {
            const node = getSiblings(effectiveValue, targetElementModal.path.slice(0, -1))[targetElementModal.path[targetElementModal.path.length - 1]];
            const mappings = normalizeTargetMappings(node ?? {}).map((mapping) => mapping.id === targetElementModal.mappingId
              ? { ...mapping, targetArrayElement: choice, targetArrayElementIndex: choice === 'custom' ? index : undefined }
              : mapping);
            updateNode(targetElementModal.path, { targetMappings: mappings });
          }
          setTargetElementModal(null);
        }}
      />
    </div>
  );
}
