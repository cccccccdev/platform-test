import { useState, type ReactNode } from 'react';
import { Button, Input, Modal, Popconfirm, Popover, Select, Tag, Tooltip, Typography, message } from 'antd';
import { CaretDownOutlined, CaretRightOutlined, DeleteOutlined, ExclamationCircleFilled, HolderOutlined, ImportOutlined, MinusSquareOutlined, PlusOutlined, PlusSquareOutlined } from '@ant-design/icons';
import { appendBusinessNode, appendTemplatePlaceholder, findNode, importJsonToSpiTree, insertCatalogNode, moveBusinessSibling, requiredTemplateRootFields, updateNodeTree, withoutBusinessFields, type SpiFieldNode } from './spiSchemaModel';
import { useFieldLibraryStore, type FieldLibraryRecord, type FieldLibrarySubField } from '../fieldLibraryStore';

// Convert a Field Library record into a SpiFieldNode subtree. The name is locked
// (libraryLocked) so it can be picked but never custom-typed; nested children are
// reproduced recursively, and an Array record yields the auto _items element.
let libraryNodeSeq = 0;
const libraryNodeId = (name: string) => `lib_${Date.now().toString(36)}_${(libraryNodeSeq++).toString(36)}_${name}`;
const librarySubToNode = (sub: FieldLibrarySubField): SpiFieldNode => sub.isArrayItem
  ? { id: libraryNodeId('_items'), name: '_items', type: sub.type, description: sub.description, required: false, extension: true, libraryLocked: true, children: sub.subFields.filter((child) => !child.isArrayItem).map(librarySubToNode) }
  : { id: libraryNodeId(sub.name), name: sub.name, type: sub.type, description: sub.description, required: false, extension: true, libraryLocked: true, children: sub.subFields.filter((child) => !child.isArrayItem).map(librarySubToNode) };

/**
 * The sub fields a library record exposes for selective carry-over:
 * - Object record  -> its own sub fields;
 * - Array record whose _items element is Object -> that element's sub fields;
 * - anything else  -> [] (nothing to select, carry the record as-is).
 * Keys are relative paths ("payerAccount.bankCode") so nested Object children are selectable.
 */
function selectableSubFields(record: FieldLibraryRecord): FieldLibrarySubField[] {
  if (record.type === 'Object') return record.subFields.filter((sub) => !sub.isArrayItem);
  if (record.type === 'Array') {
    const item = record.subFields.find((sub) => sub.isArrayItem);
    if (item?.type === 'Object') return item.subFields.filter((sub) => !sub.isArrayItem);
  }
  return [];
}

/** Rebuild a library sub field keeping only the branches that lead to a selected leaf. */
function pruneSubField(sub: FieldLibrarySubField, prefix: string, selected: Set<string>): FieldLibrarySubField | null {
  const path = prefix ? `${prefix}.${sub.name}` : sub.name;
  // Only leaves are selectable, so a selected path always means "take this field as a whole".
  if (selected.has(path)) return sub;
  const kept = sub.subFields
    .filter((child) => !child.isArrayItem)
    .map((child) => pruneSubField(child, path, selected))
    .filter((child): child is FieldLibrarySubField => child !== null);
  return kept.length ? { ...sub, subFields: kept } : null;
}

function libraryRecordToNode(record: FieldLibraryRecord, selected?: Set<string>): SpiFieldNode {
  // Array of Object: the auto _items element carries the selected sub fields.
  const item = record.subFields.find((sub) => sub.isArrayItem);
  if (record.type === 'Array' && item) {
    const itemSubFields = selected
      ? item.subFields
        .filter((sub) => !sub.isArrayItem)
        .map((sub) => pruneSubField(sub, record.name, selected))
        .filter((sub): sub is FieldLibrarySubField => sub !== null)
      : item.subFields.filter((sub) => !sub.isArrayItem);
    return {
      id: libraryNodeId(record.name),
      name: record.name,
      type: record.type,
      description: record.description,
      required: false,
      extension: true,
      libraryLocked: true,
      children: [{ id: libraryNodeId('_items'), name: '_items', type: item.type, description: item.description, required: false, extension: true, libraryLocked: true, children: itemSubFields.map(librarySubToNode) }],
    };
  }
  // Selected paths are rooted at the record name ("payer.payerId"), so prune from there.
  const children = record.subFields
    .filter((sub) => !sub.isArrayItem)
    .map((sub) => (selected ? pruneSubField(sub, record.name, selected) : sub))
    .filter((sub): sub is FieldLibrarySubField => sub !== null)
    .map(librarySubToNode);
  return {
    id: libraryNodeId(record.name),
    name: record.name,
    type: record.type,
    description: record.description,
    required: false,
    extension: true,
    libraryLocked: true,
    children,
  };
}

const FIELD_TYPES = ['String', 'Integer', 'Long', 'BigDecimal', 'Boolean', 'Object', 'Array'].map((type) => ({ label: type, value: type }));
type DragState = { parentId: string | null; nodeId: string } | null;
const countTemplateChildren = (node: SpiFieldNode): number => node.children.reduce(
  (count, child) => count + (child.extension ? 0 : 1 + countTemplateChildren(child)), 0,
);

/**
 * Resolve the children of a container by walking its dotted path.
 * The first segment names the record itself (its root field), later segments walk
 * down through Object children; an Array hops through its _items element.
 */
function resolveSubFields(record: FieldLibraryRecord, path: string): FieldLibrarySubField[] {
  const childrenOf = (field: FieldLibrarySubField): FieldLibrarySubField[] => {
    // An Array's children live under its auto _items element.
    const item = field.type === 'Array' ? field.subFields.find((sub) => sub.isArrayItem) : undefined;
    return (item || field).subFields.filter((sub) => !sub.isArrayItem);
  };
  // The record itself plays the role of the root field, so start from its own shape.
  const rootField: FieldLibrarySubField = { name: record.name, type: record.type, description: record.description, subFields: record.subFields };
  let resolved: FieldLibrarySubField | undefined = rootField;
  for (const segment of path.split('.')) {
    if (!resolved) return [];
    if (segment !== resolved.name) {
      const next: FieldLibrarySubField | undefined = childrenOf(resolved).find((sub) => sub.name === segment);
      if (!next) return [];
      resolved = next;
    }
  }
  return resolved ? childrenOf(resolved) : [];
}

/**
 * Merge incoming library children into the ones a field already has.
 * Fields that already exist (same name + type) keep their node but absorb any
 * missing grandchildren, so re-picking the same Object adds only the new sub fields.
 */
function mergeChildren(existing: SpiFieldNode[], incoming: SpiFieldNode[]): SpiFieldNode[] {
  const merged = [...existing];
  for (const candidate of incoming) {
    const index = merged.findIndex((node) => node.name === candidate.name && node.type === candidate.type);
    if (index < 0) {
      // Preserve the library's field order by appending at the end.
      merged.push(candidate);
      continue;
    }
    const target = merged[index];
    merged[index] = { ...target, children: mergeChildren(target.children, candidate.children) };
  }
  return merged;
}

/**
 * Children of a library field, hopping through an Array's _items element so callers
 * see a uniform "container -> children" view.
 */
function libraryChildrenOf(field: FieldLibrarySubField): FieldLibrarySubField[] {
  const item = field.type === 'Array' ? field.subFields.find((sub) => sub.isArrayItem) : undefined;
  return (item || field).subFields.filter((sub) => !sub.isArrayItem);
}

/**
 * Drop sub fields that are already present under the target Object.
 * A container survives while it still has a missing descendant, and only the missing
 * branches are offered — so a partly-filled Object can be completed without the
 * picker re-listing what the user already carried out.
 */
function filterExistingSubFields(subFields: FieldLibrarySubField[], prefix: string, existing: Set<string>): FieldLibrarySubField[] {
  const kept: FieldLibrarySubField[] = [];
  for (const sub of subFields) {
    if (sub.isArrayItem) continue;
    const path = prefix ? `${prefix}.${sub.name}` : sub.name;
    const children = libraryChildrenOf(sub);
    if (children.length === 0) {
      if (!existing.has(path)) kept.push(sub);
      continue;
    }
    const remaining = filterExistingSubFields(children, path, existing);
    if (remaining.length > 0) kept.push({ ...sub, subFields: remaining });
  }
  return kept;
}

/** All available leaf paths under a library field tree, record-rooted and skipping existing ones. */
function collectLeafPaths(subFields: FieldLibrarySubField[], prefix: string, existing: Set<string>): string[] {
  const paths: string[] = [];
  for (const sub of subFields) {
    if (sub.isArrayItem) continue;
    const path = prefix ? `${prefix}.${sub.name}` : sub.name;
    const children = libraryChildrenOf(sub);
    if (children.length === 0) {
      if (!existing.has(path)) paths.push(path);
    } else {
      paths.push(...collectLeafPaths(children, path, existing));
    }
  }
  return paths;
}

/** Collect the dotted paths already present in a field tree, skipping Array _items segments. */
function collectExistingPaths(nodes: SpiFieldNode[], prefix: string, excludeId: string, into: Set<string>): void {
  for (const child of nodes) {
    if (child.id === excludeId) continue;
    if (child.name === '_items') {
      collectExistingPaths(child.children, prefix, excludeId, into);
      continue;
    }
    const path = prefix ? `${prefix}.${child.name}` : child.name;
    into.add(path);
    collectExistingPaths(child.children, path, excludeId, into);
  }
}

interface CascadingLibraryPickerProps {
  /** Root scope: the full Field Library. */
  records?: FieldLibraryRecord[];
  /** Sub scope: only the sub fields of one Object record (when adding under that Object). */
  record?: FieldLibraryRecord;
  scope: 'root' | 'sub';
  /** Record-rooted paths already present under the target, filtered out of the options. */
  existingPaths?: Set<string>;
  placeholder?: string;
  onConfirm: (record: FieldLibraryRecord, paths?: Set<string>) => void;
}

/** Maximum Object nesting depth. Level 1 is the library record itself; Array does not consume a level. */
const MAX_OBJECT_LEVEL = 7;

interface PanelRow {
  /** Stable identity for the row, including its column path. */
  key: string;
  /** Path relative to the record that opened the column ("" for the root column). */
  parentPath: string;
  label: string;
  type: string;
  record: FieldLibraryRecord;
  /** True for Object / Array of Object rows: hovering opens the next column. */
  expandable: boolean;
  /**
   * Column depth: 0 = root column (pick on click, no checkbox), >= 1 = inside an
   * Object, where leaf rows carry a checkbox so several sub fields can be ticked.
   */
  depth: number;
  /** Object nesting level of this row (record itself = 1). */
  level: number;
  disabled: boolean;
}

/**
 * Inline cascading selector modelled after the flow field picker.
 *
 * Each column shows one level of fields. Container rows (Object, Array of Object)
 * open the next column to the right on hover; only leaf rows carry a checkbox, and
 * ticking happens right in front of the leaf's own name. Selecting a leaf in the
 * first column carries that field out as-is.
 */
function CascadingLibraryPicker({ records, record, scope, existingPaths, placeholder, onConfirm }: CascadingLibraryPickerProps) {
  const [open, setOpen] = useState(false);
  const [columns, setColumns] = useState<PanelRow[][]>([]);
  const [activeKeys, setActiveKeys] = useState<string[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [targetRecord, setTargetRecord] = useState<FieldLibraryRecord | undefined>(undefined);
  const [query, setQuery] = useState('');

  const selectedName = activeKeys.length ? activeKeys[activeKeys.length - 1].split('>').slice(-1)[0] : '';

  const toRows = (subFields: FieldLibrarySubField[], parentPath: string, ownerKey: string, ownerRecord: FieldLibraryRecord, depth: number, level: number): PanelRow[] =>
    subFields.filter((sub) => !sub.isArrayItem).map((sub) => {
      const hasChildren = (sub.type === 'Object' || sub.type === 'Array') && sub.subFields.some((child) => !child.isArrayItem);
      // A container on the last allowed level cannot expand, and must not be picked as a
      // whole either — that would write its children one level past the limit.
      const overLevel = hasChildren && level >= MAX_OBJECT_LEVEL;
      return {
        key: `${ownerKey}>${sub.name}`,
        parentPath,
        label: sub.name,
        type: sub.type,
        record: ownerRecord,
        expandable: hasChildren && !overLevel,
        depth,
        level,
        disabled: overLevel,
      };
    });

  const buildRootColumn = (keyword: string): PanelRow[] => (records || [])
    .filter((item) => !keyword || item.name.toLowerCase().includes(keyword.toLowerCase()))
    .map((item) => {
      const selectable = selectableSubFields(item);
      return {
        key: item.key,
        parentPath: '',
        label: item.name,
        type: item.type,
        record: item,
        expandable: selectable.length > 0 && 1 < MAX_OBJECT_LEVEL,
        depth: 0,
        level: 1,
        disabled: false,
      };
    });

  const resetAll = () => {
    setColumns([]);
    setActiveKeys([]);
    setChecked(new Set());
    setTargetRecord(undefined);
    setQuery('');
  };

  const openPicker = () => {
    setOpen(true);
    resetAll();
    if (scope === 'sub' && record) {
      // Root the paths at the record name so the same key space is used everywhere
      // (pruneSubField, checked keys and pick-order all agree on "payer.payerAccount.bankCode").
      // Fields already carried out are not offered again.
      const available = filterExistingSubFields(selectableSubFields(record), record.name, existingPaths || new Set<string>());
      // Sub scope starts at level 2: the parent Object is level 1.
      setColumns([toRows(available, record.name, record.key, record, 1, 2)]);
      setTargetRecord(record);
    } else {
      setColumns([buildRootColumn('')]);
    }
  };

  const close = () => {
    setOpen(false);
    resetAll();
  };

  /** Hovering a container row opens its column; hovering a leaf only highlights it. */
  const activate = (row: PanelRow, columnIndex: number) => {
    if (row.disabled) return;
    setActiveKeys([...activeKeys.slice(0, columnIndex), row.key]);
    if (!row.expandable) {
      setColumns(columns.slice(0, columnIndex + 1));
      return;
    }
    // Walk the row's path inside its owning record to get that container's children.
    const containerPath = row.parentPath ? `${row.parentPath}.${row.label}` : row.label;
    // Same filter as the first column: only offer what is not already under this Object.
    const columnSubFields = scope === 'sub'
      ? filterExistingSubFields(resolveSubFields(row.record, containerPath), containerPath, existingPaths || new Set<string>())
      : resolveSubFields(row.record, containerPath);
    const nextColumns = columns.slice(0, columnIndex + 1);
    if (columnSubFields.length === 0) {
      nextColumns[columnIndex + 1] = [];
      setColumns(nextColumns);
      return;
    }
    setTargetRecord(row.record);
    nextColumns[columnIndex + 1] = toRows(columnSubFields, containerPath, row.key, row.record, columnIndex + 1, row.level + 1);
    setColumns(nextColumns);
  };

  const toggle = (path: string) => setChecked((current) => {
    const next = new Set(current);
    if (next.has(path)) next.delete(path); else next.add(path);
    return next;
  });

  const confirmChecked = () => {
    if (!targetRecord) return;
    const picked = new Set(checked);
    if (picked.size === 0) {
      message.warning('Select at least one sub field to bring out.');
      return;
    }
    onConfirm(targetRecord, picked);
    close();
  };

  // Leaves that Select all may tick: everything still available under the target
  // record, minus the sub fields already carried out.
  const selectableLeafPaths = targetRecord
    ? collectLeafPaths(selectableSubFields(targetRecord), targetRecord.name, existingPaths || new Set<string>())
    : [];
  const allSelected = selectableLeafPaths.length > 0 && selectableLeafPaths.every((path) => checked.has(path));

  const pickLeaf = (row: PanelRow) => {
    if (row.disabled) return;
    onConfirm(row.record, new Set([row.parentPath ? `${row.parentPath}.${row.label}` : row.label]));
    close();
  };

  const body = <div className="capability-spi-cascade" onMouseDown={(event) => event.stopPropagation()}>
    <div className="capability-spi-cascade-columns">
      {columns.map((rows, columnIndex) => rows.length > 0 && <div key={columnIndex} className="capability-spi-cascade-column">
        {columnIndex === 0 && <div className="capability-spi-cascade-search">
          <input value={query} onChange={(event) => { setQuery(event.target.value); setColumns([buildRootColumn(event.target.value)]); setActiveKeys([]); }} placeholder="Search" aria-label="Search field library" />
        </div>}
        <div className="capability-spi-cascade-list">
          {rows.map((row) => {
            const active = activeKeys[columnIndex] === row.key;
            const rowPath = row.parentPath ? `${row.parentPath}.${row.label}` : row.label;
            // Root-column fields are picked on click; inside an Object, leaf rows
            // carry a checkbox so several sub fields can be ticked before confirming.
            // A row greyed out by the depth limit shows no checkbox at all.
            const tickable = !row.expandable && row.depth >= 1 && !row.disabled;
            return <div
              key={row.key}
              className={`capability-spi-cascade-row ${active ? 'active' : ''} ${row.disabled ? 'disabled' : ''}`}
              onMouseEnter={() => activate(row, columnIndex)}
              onClick={() => { if (!row.expandable) pickLeaf(row); }}
            >
              {tickable ? <input
                type="checkbox"
                className="capability-spi-cascade-check"
                checked={checked.has(rowPath)}
                disabled={row.disabled}
                aria-label={`${row.label} selected`}
                onClick={(event) => event.stopPropagation()}
                onChange={() => toggle(rowPath)}
              /> : <span className="capability-spi-cascade-check-spacer" aria-hidden />}
              <span className="capability-spi-cascade-name">{row.label}</span>
              {row.expandable
                ? <span className="capability-spi-cascade-arrow" aria-hidden>›</span>
                : <span className="capability-spi-cascade-type">{row.type}</span>}
            </div>;
          })}
          {rows.length === 0 && <div className="capability-spi-cascade-empty">{scope === 'sub' ? 'All sub fields already added' : 'No field'}</div>}
        </div>
      </div>)}
    </div>
    {targetRecord && <div className="capability-spi-cascade-actions">
      <span className="capability-spi-cascade-count">{checked.size} selected</span>
      <div className="capability-spi-cascade-action-buttons">
        <Button
          size="small"
          type="link"
          disabled={selectableLeafPaths.length === 0 || allSelected}
          onClick={() => setChecked(new Set(selectableLeafPaths))}
        >Select all</Button>
        <Button size="small" type="primary" onClick={confirmChecked}>Confirm</Button>
      </div>
    </div>}
  </div>;

  return <Popover
    trigger="click"
    placement="bottomLeft"
    arrow={false}
    open={open}
    onOpenChange={(next) => (next ? openPicker() : close())}
    content={body}
    classNames={{ root: 'capability-spi-cascade-popup' }}
  >
    <button type="button" className="capability-spi-cascade-trigger" aria-label={placeholder}>
      <span className={selectedName ? '' : 'capability-spi-cascade-placeholder'}>{selectedName || placeholder || 'Select field'}</span>
      <CaretRightOutlined rotate={90} />
    </button>
  </Popover>;
}

interface Props {
  title: string;
  fields: SpiFieldNode[];
  catalog: SpiFieldNode[];
  customRoot?: boolean;
  effectTagOptions?: readonly string[];
  effectTagHeader?: ReactNode;
  editing: boolean;
  onChange: (fields: SpiFieldNode[]) => void;
}

export default function SpiSchemaTree({ title, fields, catalog, customRoot = false, effectTagOptions, effectTagHeader, editing, onChange }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [newFieldId, setNewFieldId] = useState<string>();
  const [dragState, setDragState] = useState<DragState>(null);
  const [rootCollapsed, setRootCollapsed] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [jsonDraft, setJsonDraft] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [rootPickerOpen, setRootPickerOpen] = useState(false);
  const libraryRecords = useFieldLibraryStore((state) => state.records);
  // Any user/business field (extension: true) may be deleted at any level, including
  // sub fields nested under an Object. Standard template fields (route, capability,
  // extraRequest, …) stay protected and cannot be deleted.
  const availableRootFields = catalog.filter((node) => !fields.some((field) => field.id === node.id));
  const requiredRootFields = requiredTemplateRootFields(catalog, customRoot);
  const importPlaceholder = requiredRootFields.length
    ? JSON.stringify(Object.fromEntries(requiredRootFields.map((name) => [name, {}])), null, 2)
    : '{\n  "fieldName": "example"\n}';

  const importJson = () => {
    try {
      const imported = importJsonToSpiTree(JSON.parse(jsonDraft) as unknown, catalog, fields, customRoot);
      onChange(imported);
      setCollapsed(new Set());
      setRootCollapsed(false);
      setImportOpen(false);
      setJsonDraft('');
      setJsonError('');
    } catch (error) {
      setJsonError(error instanceof SyntaxError ? 'Enter valid JSON before importing.' : error instanceof Error ? error.message : 'Could not import JSON.');
    }
  };

  const addField = (parentId: string | null) => {
    const parent = parentId ? findNode(fields, parentId) : undefined;
    const isUserField = customRoot || Boolean(parent && (parent.extension || parent.name === 'extraRequest' || parent.name === 'extraResponse'));
    const next = isUserField ? appendBusinessNode(fields, parentId, '', 'String', true) : appendTemplatePlaceholder(fields, parentId);
    const siblings = parentId ? findNode(next, parentId)?.children : next;
    setNewFieldId(siblings?.at(-1)?.id);
    onChange(next);
    setRootCollapsed(false);
    if (parentId) setCollapsed((current) => { const next = new Set(current); next.delete(parentId); return next; });
  };
  const restoreRootField = (candidate: SpiFieldNode) => {
    onChange(insertCatalogNode(fields, null, candidate, catalog));
    setRootPickerOpen(false);
    setRootCollapsed(false);
    setCollapsed((current) => {
      const next = new Set(current);
      const expand = (node: SpiFieldNode) => { next.delete(node.id); node.children.forEach(expand); };
      expand(candidate);
      return next;
    });
  };
  const toggle = (id: string) => setCollapsed((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const changeType = (node: SpiFieldNode, type: string) => {
    const update = () => onChange(updateNodeTree(fields, node.id, (current) => ({
      ...current, type, effectTag: type === 'Object' || type === 'Array' ? undefined : current.effectTag,
      children: type === 'Array' ? [{ id: `${current.id}_items`, name: '_items', type: 'String', description: '', required: false, extension: true, children: [] }]
        : type === 'Object' ? (current.type === 'Object' ? current.children : []) : [],
    })));
    if (node.children.length && type !== node.type) Modal.confirm({ title: 'Change field type?', content: `Changing ${node.name} to ${type} will remove its child fields.`, okText: 'Change type', onOk: update });
    else update();
  };
  const render = (node: SpiFieldNode, depth: number, parentId: string | null) => {
    const isContainer = node.type === 'Object' || node.type === 'Array';
    const isCollapsed = collapsed.has(node.id);
    const candidates = (findNode(catalog, node.id)?.children || []).filter((candidate) => !candidate.extension);
    const isBusinessParent = customRoot || node.extension || node.name === 'extraRequest' || node.name === 'extraResponse';
    const canAddChild = node.type === 'Object' && (isBusinessParent || candidates.some((candidate) => !node.children.some((child) => child.id === candidate.id)));
    const templateSiblings = (parentId === null ? catalog : findNode(catalog, parentId)?.children || []).filter((candidate) => !candidate.extension);
    const existingSiblings = parentId === null ? fields : findNode(fields, parentId)?.children || [];
    const availableTemplates = templateSiblings.filter((candidate) => !existingSiblings.some((sibling) => sibling.id === candidate.id));
    const isArrayItem = node.name === '_items';
    // When a library field is being picked under an Object, scope the options to the
    // sub fields of the matching Object record in the Field Library (the "对应 Object").
    const parentNode = parentId ? findNode(fields, parentId) : undefined;
    const parentLibraryObject = parentNode?.type === 'Object'
      ? libraryRecords.find((record) => record.name === parentNode.name && record.type === 'Object')
      : undefined;
    // Record-rooted paths already carried out under this Object, so the picker hides them.
    // The placeholder row itself is excluded — it is the empty row being filled in.
    const existingPaths = new Set<string>();
    if (parentLibraryObject && parentNode) {
      collectExistingPaths(parentNode.children, parentLibraryObject.name, node.id, existingPaths);
    }
    /**
     * `mode` decides what the picked sub fields become:
     * - 'record'   → a complete field built from the library record (root-level pick);
     * - 'children' → only the ticked sub fields, appended to the Object this row sits
     *                under. Picking inside an existing Object must not wrap the result
     *                in a second copy of that Object.
     */
    const pickSubFields = (record: FieldLibraryRecord, selectedPaths: Set<string>, mode: 'record' | 'children') => {
      if (mode === 'children') {
        const incoming = record.subFields
          .filter((sub) => !sub.isArrayItem)
          .map((sub) => pruneSubField(sub, record.name, selectedPaths))
          .filter((sub): sub is FieldLibrarySubField => sub !== null)
          .map(librarySubToNode);
        if (incoming.length === 0) {
          message.warning('No sub field was carried out. Pick at least one.');
          return;
        }
        const withoutPlaceholder = updateNodeTree(fields, node.id, () => null);
        if (parentId) {
          onChange(updateNodeTree(withoutPlaceholder, parentId, (parent) => ({
            ...parent,
            children: mergeChildren(parent.children, incoming),
          })));
        } else {
          onChange([...withoutPlaceholder, ...incoming]);
        }
        setNewFieldId(undefined);
        return;
      }
      const picked = libraryRecordToNode(record, selectedPaths);
      // If this sibling already exists (same name + type), merge the newly ticked sub
      // fields into it instead of creating a second, half-empty copy of the same field.
      const siblings = parentId ? findNode(fields, parentId)?.children || [] : fields;
      const existing = siblings.find((sibling) => sibling.id !== node.id && sibling.name === picked.name && sibling.type === picked.type);
      if (!existing) {
        onChange(updateNodeTree(fields, node.id, () => picked));
        setNewFieldId(undefined);
        return;
      }
      // Drop the placeholder row and append the not-yet-present children to the existing field.
      const merged = mergeChildren(existing.children, picked.children);
      const withoutPlaceholder = updateNodeTree(fields, node.id, () => null);
      onChange(updateNodeTree(withoutPlaceholder, existing.id, (target) => ({ ...target, children: merged })));
      setNewFieldId(undefined);
    };
    return <div key={node.id}>
      <div className={`capability-spi-tree-row ${isContainer ? 'container' : ''} ${dragState?.nodeId === node.id ? 'dragging' : ''}`} role="row"
        onDragOver={(event) => { if (dragState && parentId === dragState.parentId && node.extension && !isArrayItem) event.preventDefault(); }}
        onDrop={(event) => { event.preventDefault(); if (dragState && parentId === dragState.parentId && node.extension) onChange(moveBusinessSibling(fields, parentId, dragState.nodeId, node.id)); setDragState(null); }}>
        <div className="capability-spi-tree-name" role="cell" style={{ paddingLeft: 10 + depth * 20 }}>
          {editing && node.extension && (parentId !== null || customRoot) && !isArrayItem ? <Tooltip title="Drag to reorder at this level"><span className="capability-spi-drag-handle" draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; setDragState({ parentId, nodeId: node.id }); }} onDragEnd={() => setDragState(null)}><HolderOutlined /></span></Tooltip> : <span className="capability-spi-drag-spacer" />}
          {isContainer ? <button type="button" className="capability-spi-tree-toggle" aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${node.name}`} aria-expanded={!isCollapsed} onClick={() => toggle(node.id)}>{isCollapsed ? <CaretRightOutlined /> : <CaretDownOutlined />}</button> : <span className="capability-spi-tree-toggle-spacer" />}
          {editing && node.templatePlaceholder ? <Select autoFocus={node.id === newFieldId} placeholder="Select template field" aria-label="Select template field" options={availableTemplates.map((candidate) => ({ label: `${candidate.name} · ${candidate.type}`, value: candidate.id }))} onChange={(id) => { const candidate = availableTemplates.find((item) => item.id === id); if (candidate) onChange(updateNodeTree(fields, node.id, () => withoutBusinessFields([candidate])[0])); setNewFieldId(undefined); }} />
            : editing && node.libraryPick && !isArrayItem ? (parentLibraryObject
              ? <CascadingLibraryPicker
                record={parentLibraryObject}
                scope="sub"
                existingPaths={existingPaths}
                placeholder={`Select sub field of ${parentLibraryObject.name}`}
                onConfirm={(_, paths) => pickSubFields(parentLibraryObject, paths || new Set<string>(parentLibraryObject.subFields.filter((sub) => !sub.isArrayItem).map((sub) => `${parentLibraryObject.name}.${sub.name}`)), 'children')}
              />
              : <CascadingLibraryPicker
                records={libraryRecords}
                scope="root"
                placeholder="Select from Field Library"
                onConfirm={(record, paths) => (paths ? pickSubFields(record, paths, 'record') : onChange(updateNodeTree(fields, node.id, () => libraryRecordToNode(record))))}
              />)
            : editing && node.extension && !node.libraryLocked && !isArrayItem ? <Input autoFocus={node.id === newFieldId} value={node.name} placeholder="Field name" aria-label={`${node.name || 'New'} field name`} onChange={(event) => onChange(updateNodeTree(fields, node.id, (current) => ({ ...current, name: event.target.value })))} /> : <span className="capability-spi-fixed-name" title={node.name}>{node.name}</span>}
        </div>
        {/* Fields sourced from the Field Library lock both name and type: the structure
            is defined by the library record, so changing the type here would silently
            wipe the sub fields that were just carried out. */}
        <div role="cell">{editing && node.extension && !node.libraryLocked ? <Select value={node.type} options={isArrayItem ? FIELD_TYPES.filter((item) => item.value !== 'Array') : FIELD_TYPES} aria-label={`${node.name} field type`} onChange={(type) => changeType(node, type)} /> : node.type || '—'}</div>
        {effectTagOptions && <div role="cell">{editing && !isContainer ? <Select value={node.effectTag || undefined} placeholder="Select Effect Tag" options={effectTagOptions.map((tag) => ({ label: tag, value: tag }))} aria-label={`${node.name || 'New'} Effect Tag`} onChange={(effectTag) => onChange(updateNodeTree(fields, node.id, (current) => ({ ...current, effectTag })))} /> : <span className="capability-spi-description">{isContainer ? '—' : node.effectTag || '—'}</span>}</div>}
        <div role="cell">{editing ? <Input value={node.description} placeholder="Optional" aria-label={`${node.name} description`} onChange={(event) => onChange(updateNodeTree(fields, node.id, (current) => ({ ...current, description: event.target.value })))} /> : <span className="capability-spi-description">{node.description || '—'}</span>}</div>
        {editing && <div className="capability-spi-tree-actions" role="cell">
          {editing && canAddChild && <Tooltip title={`Add ${isBusinessParent ? 'business ' : ''}field under ${node.name}`}><Button type="text" size="small" icon={<PlusOutlined />} aria-label={`Add field under ${node.name}`} onClick={() => addField(node.id)} /></Tooltip>}
          {editing && !isArrayItem && <Popconfirm
            title="Delete Field?"
            description={node.children.length ? 'Child fields will also be deleted.' : undefined}
            icon={<ExclamationCircleFilled style={{ color: '#faad14' }} />}
            placement="topRight"
            okText="Delete"
            cancelText="Cancel"
            okButtonProps={{ className: 'capability-spi-delete-confirm-button' }}
            onConfirm={() => {
              if (!node.extension) {
                message.error('Standard template fields cannot be deleted.');
                return;
              }
              onChange(updateNodeTree(fields, node.id, () => null));
            }}
          ><Button type="text" size="small" icon={<DeleteOutlined />} aria-label={`Delete ${node.name || 'field'}`} /></Popconfirm>}
        </div>}
      </div>
      {isContainer && !isCollapsed && node.children.length > 0 && node.children.map((child) => render(child, depth + 1, node.id))}
    </div>;
  };

  return <section className="capability-spi-section">
    <div className="capability-spi-schema-frame"><div className="capability-spi-section-head"><h2>{title}</h2><div className="capability-spi-section-tools">
      <Tooltip title="展开全部"><Button className="capability-spi-tool-square" aria-label={`展开全部 ${title}`} icon={<PlusSquareOutlined />} onClick={() => { setCollapsed(new Set()); setRootCollapsed(false); }} /></Tooltip>
      <Tooltip title="收起全部"><Button className="capability-spi-tool-square" aria-label={`收起全部 ${title}`} icon={<MinusSquareOutlined />} onClick={() => {
        const ids: string[] = [];
        const collect = (items: SpiFieldNode[]) => items.forEach((item) => { if (item.type === 'Object' || item.type === 'Array') ids.push(item.id); collect(item.children); });
        collect(fields); setCollapsed(new Set(ids)); setRootCollapsed(true);
      }} /></Tooltip>
      {editing && <Button className="capability-spi-tool-import" icon={<ImportOutlined />} onClick={() => setImportOpen(true)}>Import JSON</Button>}
    </div></div>
    <div className="capability-spi-tree-scroll"><div className={`capability-spi-field-table ${editing ? 'editing' : ''} ${effectTagOptions ? 'with-effect-tag' : ''}`} role="table">
      <div className="capability-spi-tree-header" role="row"><span role="columnheader">FIELD</span><span role="columnheader">TYPE</span>{effectTagOptions && <span role="columnheader">{effectTagHeader || 'EFFECT TAG'}</span>}<span role="columnheader">DESCRIPTION</span>{editing && <span role="columnheader">OPERATIONS</span>}</div>
      <div className="capability-spi-tree-root" role="row">
        <div role="cell"><Button type="text" size="small" icon={rootCollapsed ? <CaretRightOutlined /> : <CaretDownOutlined />} aria-label={`${rootCollapsed ? 'Expand' : 'Collapse'} ${title} _order`} onClick={() => setRootCollapsed(!rootCollapsed)} /><Tag color="purple">_order</Tag></div>
        <div role="cell">Object</div>
        {effectTagOptions && <div role="cell">—</div>}
        <div role="cell">—</div>
        {editing && <div role="cell">
          {customRoot ? <Tooltip title="Add field under _order"><Button className="capability-spi-root-add" size="small" icon={<PlusOutlined />} aria-label={`Add field under _order in ${title}`} onClick={() => addField(null)} /></Tooltip>
            : availableRootFields.length > 0 && <Popover trigger="click" placement="bottomRight" arrow={false} open={rootPickerOpen} onOpenChange={setRootPickerOpen} content={
              <div className="capability-spi-root-picker">
                <div className="capability-spi-root-picker-title">Add top-level field</div>
                <div className="capability-spi-root-picker-hint">Restore a template field and its children.</div>
                <div className="capability-spi-root-picker-options">
                  {availableRootFields.map((node) => <button type="button" key={node.id} className="capability-spi-root-picker-option" onClick={() => restoreRootField(node)}>
                    <span className="capability-spi-root-picker-name">{node.name}</span>
                    <span className="capability-spi-root-picker-count">{countTemplateChildren(node)} fields</span>
                  </button>)}
                </div>
              </div>
            }>
              <Button className="capability-spi-root-add" size="small" icon={<PlusOutlined />} aria-label={`Add top-level field under _order in ${title}`} aria-expanded={rootPickerOpen} />
            </Popover>}
        </div>}
      </div>
      {!rootCollapsed && (fields.length ? fields.map((node) => render(node, 0, null)) : <div className="capability-spi-empty">No fields selected.</div>)}
    </div></div></div>
    <Modal title={`Import JSON as ${title}`} open={importOpen} okText="Import" onOk={importJson} onCancel={() => { setImportOpen(false); setJsonError(''); }} destroyOnHidden>
      <Typography.Text type="secondary">Paste a JSON object for the fields under _order. Importing replaces the current fields.{requiredRootFields.length > 0 && ` Required top-level fields: ${requiredRootFields.join(', ')}. Public fields must be a subset of the template; add custom fields under extraRequest or extraResponse.`}</Typography.Text>
      <Input.TextArea value={jsonDraft} onChange={(event) => { setJsonDraft(event.target.value); setJsonError(''); }} placeholder={importPlaceholder} autoSize={{ minRows: 10, maxRows: 18 }} status={jsonError ? 'error' : undefined} className="capability-spi-import-json-input" />
      {jsonError && <Typography.Text type="danger" className="capability-spi-import-error">{jsonError}</Typography.Text>}
    </Modal>
  </section>;
}
