/**
 * 数组元素选择（Array Element）通用工具与弹窗。
 *
 * 两个方向共用同一套语义：
 * - request 方向：左侧 SOURCE VALUE 选到数组元素（路径含 `_items`）时，声明「取哪个元素」；
 * - response 方向：左侧字段行本身位于 Array 之下时，右侧 TARGET FIELD 选到 SPI 数组元素后声明口径。
 *
 * 可选枚举：custom（≥0 的具体下标）/ all（`*`，按规则决定是否提供）。
 * 方括号展示口径：`[0]`（存量 first）/ `[last]`（存量 last）/ `[n]` / `[*]`。
 */
import { useMemo, useState } from 'react';
import { InputNumber, Modal, Radio, Typography } from 'antd';

const { Text } = Typography;

/** 不含 `*` 的取元素方式（具体下标；first/last 为存量兼容值，展示为 [0]/[last]）。 */
export type FixedArrayElement = Extract<ArrayElementChoice, 'first' | 'last' | 'custom'>;

export type ArrayElementChoice = 'first' | 'last' | 'custom' | 'all';

export const ARRAY_ITEM_SEGMENT = '_items';

/** 路径（点分或级联）中是否含数组元素段。 */
export const pathUnderArray = (path?: string | string[]): boolean => {
  if (!path) return false;
  const segments = Array.isArray(path) ? path : path.split('.');
  return segments.includes(ARRAY_ITEM_SEGMENT);
};

/** 级联/Select 选中值对应的完整点分路径（级联数组取最后一段叶子上的完整路径）。 */
export const leafFieldPath = (value?: string | string[]): string | undefined =>
  Array.isArray(value) ? value[value.length - 1] : value;

/**
 * 方括号展示（用户口径）：`[first]` / `[last]` / `[No.n]`（n 从 2 起，后台下标 = n-1）/ `[*]`。
 * 存量的 custom + 0 展示为 `[first]`（等价于首个元素）。
 */
export const arrayElementDisplay = (choice?: ArrayElementChoice, index?: number): string => {
  switch (choice) {
    case 'first': return '[first]';
    case 'last': return '[last]';
    case 'custom': {
      const raw = typeof index === 'number' && index >= 0 ? index : 0;
      return raw === 0 ? '[first]' : `[No.${raw + 1}]`;
    }
    case 'all': return '[*]';
    default: return '[?]';
  }
};

/** 把路径中最深一层的 `_items` 替换为 `_items[...]`（仅用于展示）。 */
export const resolveArrayElementPath = (path: string, choice?: ArrayElementChoice, index?: number): string => {
  const segments = path.split('.');
  const lastItems = segments.lastIndexOf(ARRAY_ITEM_SEGMENT);
  if (lastItems < 0) return path;
  segments[lastItems] = `${ARRAY_ITEM_SEGMENT}${arrayElementDisplay(choice, index)}`;
  return segments.join('.');
};

const SEGMENT_REGEX = /^(.*_items)(\[[^\]]*\])(.*)$/;

/**
 * 渲染带高亮的解析路径：`_items[*]` 紫色（逐元素），`_items[0]/[last]/[n]` 橙色（提取单值）。
 */
export function ArrayPathPreview({ path, choice, index, style }: { path: string; choice?: ArrayElementChoice; index?: number; style?: React.CSSProperties }) {
  const resolved = resolveArrayElementPath(path, choice, index);
  const matched = resolved.match(SEGMENT_REGEX);
  const color = choice === 'all' ? '#722ed1' : '#d46b08';
  return (
    <span style={style}>
      {matched
        ? <>{matched[1]}<span style={{ color, fontWeight: 600 }}>{matched[2]}</span>{matched[3]}</>
        : resolved}
    </span>
  );
}

/**
 * 数组元素选择弹窗。`allowAll` 为 true 时追加 `*` 选项（另一端也在数组下）。
 * 打开时传入初始值，确认后回调；关闭不回调。
 */export function ArrayElementModal({
  open,
  path,
  allowAll,
  initialChoice,
  initialIndex,
  targetHint,
  choices,
  hint,
  numbering = 'user',
  onCancel,
  onConfirm,
}: {
  open: boolean;
  path: string;
  allowAll: boolean;
  initialChoice?: ArrayElementChoice;
  initialIndex?: number;
  /** 目标字段是否在数组下，用于决定文案。 */
  targetHint: boolean;
  /** 覆盖默认选项集（如 Array 元素实例管理只提供 `*` 与自定义下标）。 */
  choices?: ArrayElementChoice[];
  /** 覆盖底部提示文案。 */
  hint?: string;
  /**
   * 编号口径：
   * - `user`（默认）：面向使用者，选项 First / Last / No.n，n ≥ 2，后台下标 = n - 1；
   * - `index`：面向结构实例（Array 元素实例声明），输入即后台 0 基下标。
   */
  numbering?: 'user' | 'index';
  onCancel: () => void;
  onConfirm: (choice: ArrayElementChoice, index?: number) => void;
}) {
  const isUserNumbering = numbering === 'user';
  /** 后台下标 → 弹窗输入值（user 口径 1 基，0 基下标 0 对应 No.1，归入 First）。 */
  const toInputValue = (index?: number) => {
    if (!isUserNumbering) return typeof index === 'number' && index >= 0 ? index : 0;
    return typeof index === 'number' && index >= 1 ? index + 1 : 2;
  };
  const initialVisibleChoice = (): ArrayElementChoice => {
    if (!initialChoice) return allowAll ? 'all' : isUserNumbering ? 'first' : 'custom';
    // 存量 custom + 0 基下标 0 等价于首个元素，user 口径下展示为 First。
    if (isUserNumbering && initialChoice === 'custom' && (initialIndex ?? 0) === 0) return 'first';
    return initialChoice;
  };
  const [choice, setChoice] = useState<ArrayElementChoice>(initialVisibleChoice());
  const [customValue, setCustomValue] = useState<number>(toInputValue(initialIndex));
  const [signature, setSignature] = useState(`${path}|${allowAll}|${initialChoice}|${initialIndex}|${numbering}`);

  // 弹窗每次以新的 path / 初始值打开时重置内部状态（避免沿用上一次的残留选择）。
  const nextSignature = `${path}|${allowAll}|${initialChoice}|${initialIndex}|${numbering}`;
  if (open && signature !== nextSignature) {
    setSignature(nextSignature);
    setChoice(initialVisibleChoice());
    setCustomValue(toInputValue(initialIndex));
  }

  // user 口径提供 First / Last / No.n；`*` 按规则（allowAll / choices）决定是否出现。
  const options = useMemo<ArrayElementChoice[]>(() =>
    choices ?? (allowAll
      ? (isUserNumbering ? ['all', 'first', 'last', 'custom'] : ['all', 'custom'])
      : (isUserNumbering ? ['first', 'last', 'custom'] : ['custom'])),
  [choices, allowAll, isUserNumbering]);
  /** 自定义项的展示下标：user 口径输入值 - 1。 */
  const previewIndex = isUserNumbering ? Math.max(2, customValue) - 1 : Math.max(0, customValue);

  return (
    <Modal
      title="Select Array Element"
      open={open}
      okText="Confirm"
      width={520}
      onCancel={onCancel}
      onOk={() => {
        if (choice !== 'custom') return onConfirm(choice, undefined);
        const index = isUserNumbering ? Math.max(2, customValue) - 1 : Math.max(0, customValue);
        onConfirm('custom', index);
      }}
    >
      <div
        style={{
          marginBottom: 16, padding: '8px 10px', borderRadius: 6, background: '#fafafa', border: '1px solid #f0f0f0',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, wordBreak: 'break-all', color: 'rgba(0,0,0,.65)',
        }}
      >
        <ArrayPathPreview path={path} choice={choice} index={choice === 'custom' ? previewIndex : undefined} />
      </div>
      <Radio.Group value={choice} onChange={(event) => setChoice(event.target.value)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {options.includes('first') && <Radio value="first">First element</Radio>}
        {options.includes('last') && <Radio value="last">Last element</Radio>}
        {options.includes('custom') && (
          <Radio value="custom">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>No.</span>
              <InputNumber
                min={isUserNumbering ? 2 : 0}
                size="small"
                style={{ width: 76 }}
                value={customValue}
                onClick={(event) => event.stopPropagation()}
                onChange={(value) => {
                  const floor = isUserNumbering ? 2 : 0;
                  setCustomValue(typeof value === 'number' && value >= floor ? value : floor);
                  setChoice('custom');
                }}
              />
              <span>element</span>
            </span>
          </Radio>
        )}
        {options.includes('all') && <Radio value="all">All elements (*) — one-to-one index shift with the target array</Radio>}
      </Radio.Group>
      <Text type="secondary" style={{ display: 'block', marginTop: 16 }}>
        {hint ?? (targetHint
          ? 'The other side is also under an array. (*) maps elements one-to-one by index; a fixed element writes the same value into every element.'
          : 'First = the first element, Last = the final element, No.n (n ≥ 2) = the n-th element.')}
      </Text>
    </Modal>
  );
}

/**
 * 供条件赋值弹窗 / condition 组件复用的「字段 + 元素」控制器。
 * 选中位于数组下的字段时自动弹窗（不含 `*`），并把选择结果回传给调用方落库。
 */
export function useArrayElementPicker() {
  const [open, setOpen] = useState(false);
  const [path, setPath] = useState('');
  const [choice, setChoice] = useState<FixedArrayElement>('custom');
  const [index, setIndex] = useState(0);
  const [handler, setHandler] = useState<((choice: FixedArrayElement, index?: number) => void) | null>(null);

  /** 字段选中后调用：数组下字段弹窗，否则清掉旧声明（custom 下标归 0）。 */
  const pick = (fieldPath: string | undefined, current: { choice?: FixedArrayElement; index?: number }, onPick: (choice: FixedArrayElement, index?: number) => void) => {
    if (!pathUnderArray(fieldPath)) {
      onPick('custom', undefined);
      return;
    }
    setPath(fieldPath as string);
    setChoice(current.choice === 'custom' ? 'custom' : 'custom');
    setIndex(typeof current.index === 'number' && current.index >= 0 ? current.index : 0);
    setHandler(() => onPick);
    setOpen(true);
  };

  const modal = (
    <ArrayElementModal
      open={open}
      path={path}
      allowAll={false}
      targetHint={false}
      initialChoice={choice}
      initialIndex={index}
      onCancel={() => setOpen(false)}
      onConfirm={(picked, pickedIndex) => {
        handler?.(picked as FixedArrayElement, pickedIndex);
        setOpen(false);
      }}
    />
  );

  return { pick, modal };
}

/** 字段值下方的方括号预览（条件组件用，路径不含 `_items` 时返回 null）。 */
export function InlineArrayElementHint({ path, choice, index }: { path?: string; choice?: FixedArrayElement; index?: number }) {
  if (!path || !pathUnderArray(path)) return null;
  return (
    <div style={{ marginTop: 2, fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#8c8c8c', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 4 }}>
      <ArrayPathPreview path={path} choice={choice ?? 'first'} index={index} />
      <span style={{ color: '#bfbfbf' }}>· {choice ? 'change' : 'select element'}</span>
    </div>
  );
}
