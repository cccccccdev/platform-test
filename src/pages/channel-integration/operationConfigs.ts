/**
 * Operation 配置模型。
 *
 * `DecimalScaleConfig` 仍定义在 MappingOperationSelector 中（存量逻辑未动），
 * 这里只补充生产上会弹出 Operation Config 的另外五类 operation。
 */

export type OperationKind =
  | 'typeConvert'
  | 'customScript'
  | 'phoneNumberOperate'
  | 'fieldConcat'
  | 'stringToDate'
  | 'dateToString';

export interface TypeConvertRow {
  id: string;
  inner: string;
  outer: string;
}

export interface TypeConvertConfig {
  kind: 'typeConvert';
  rows: TypeConvertRow[];
}

export interface CustomScriptConfig {
  kind: 'customScript';
  script: string;
}

export interface PhoneNumberOperateConfig {
  kind: 'phoneNumberOperate';
  removeCountryCodeZero: boolean;
  removePhoneNumberZero: boolean;
}

export interface FieldConcatConfig {
  kind: 'fieldConcat';
  field?: string[];
  rule?: string;
}

export interface StringToDateConfig {
  kind: 'stringToDate';
  customFormat: boolean;
  stringFieldType?: string;
  customFormatValue?: string;
}

/**
 * Date To String：输入是日期/时间类型，按选中的格式与时区输出 String。
 *
 * 与 String to date 刻意**不共用**格式枚举 —— 本操作类只开放 6 种常用格式（见
 * `dateToStringFormatOptions`），且不提供 Custom Format：输出格式一旦开放自由 pattern，
 * 平台就要承担 pattern 校验责任（非法字符、重复冲突字段、与字段长度联动），收益不抵成本。
 * 时区必须显式选择（`timeZone`），否则不带时区的格式（如 `yyyy-MM-dd HH:mm:ss`）在跨时区
 * 环境下结果不可控。
 */
export interface DateToStringConfig {
  kind: 'dateToString';
  /** 输出格式，取自 `dateToStringFormatOptions`，必填。 */
  stringFieldType?: string;
  /** IANA 时区，必填，取值见 `dateToStringTimeZoneOptions`。 */
  timeZone?: string;
}

export type OperationConfig =
  | TypeConvertConfig
  | CustomScriptConfig
  | PhoneNumberOperateConfig
  | FieldConcatConfig
  | StringToDateConfig
  | DateToStringConfig;

/** operation 的二级值 → 弹窗类型。未列出的 operation 选中后不弹窗。 */
const OPERATION_KINDS: Record<string, OperationKind> = {
  'verify-type-convert': 'typeConvert',
  custom: 'customScript',
  'phone-number-operate': 'phoneNumberOperate',
  'field-concat': 'fieldConcat',
  'string-to-date': 'stringToDate',
  'date-to-string': 'dateToString',
};

export const operationKindOf = (operation?: string[]): OperationKind | undefined =>
  operation?.[1] ? OPERATION_KINDS[operation[1]] : undefined;

export const customScriptTemplate = 'let execute = (param) => {\n    return null;\n}\n\nexecute(param);';

/**
 * String to date 的日期格式枚举（仅供 `stringToDate` 使用，Date To String 不共用）。
 * 1～7 项为既有基准（勿改动顺序，存量配置按 value 落库）；
 * 其余为生产已有但 Demo 曾缺失的项。
 */
export const stringFieldTypeOptions = [
  { label: 'yyyy-MM-dd', value: 'yyyy-MM-dd' },
  { label: 'HH:mm:ss', value: 'HH:mm:ss' },
  { label: "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", value: "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'" },
  { label: "yyyy-MM-dd'T'HH:mm:ss.SSSXXX", value: "yyyy-MM-dd'T'HH:mm:ss.SSSXXX" },
  { label: "yyyy-MM-dd'T'HH:mm:ssX", value: "yyyy-MM-dd'T'HH:mm:ssX" },
  { label: 'yyyyMMdd', value: 'yyyyMMdd' },
  { label: 'yyyyMMddHHmmss', value: 'yyyyMMddHHmmss' },
  { label: "yyyy-MM-dd'T'HH:mm:ss", value: "yyyy-MM-dd'T'HH:mm:ss" },
  { label: 'yyyy-MM-dd HH:mm:ss', value: 'yyyy-MM-dd HH:mm:ss' },
  { label: 'yyyy/MM/dd', value: 'yyyy/MM/dd' },
  { label: 'yyyy/MM/dd HH:mm:ss', value: 'yyyy/MM/dd HH:mm:ss' },
];

/**
 * Date To String 的输出格式枚举。只这 8 种，顺序即下拉展示顺序。
 * 与 `stringFieldTypeOptions` 分开维护：本操作类只面向渠道对外报文，不做入站解析，
 * 因此不需要带 `T` / `Z` 的 ISO 变体。
 * 后两项为纯时间格式，配合 `LocalTime` 输入使用（无纯时间格式时 LocalTime 只能输出日期部分）。
 */
export const dateToStringFormatOptions = [
  { label: 'yyyyMMdd', value: 'yyyyMMdd' },
  { label: 'yyyyMMddHHmmss', value: 'yyyyMMddHHmmss' },
  { label: 'yyyy-MM-dd', value: 'yyyy-MM-dd' },
  { label: 'yyyy-MM-dd HH:mm:ss', value: 'yyyy-MM-dd HH:mm:ss' },
  { label: 'yyyy/MM/dd', value: 'yyyy/MM/dd' },
  { label: 'yyyy/MM/dd HH:mm:ss', value: 'yyyy/MM/dd HH:mm:ss' },
  { label: 'HH:mm:ss', value: 'HH:mm:ss' },
  { label: 'HHmmss', value: 'HHmmss' },
];

/**
 * Date To String 的时区候选。
 *
 * 覆盖 UTC+12 ～ UTC-12 全偏移（含 UTC±00:00），**每个偏移只给一个代表时区**，按偏移从东到西排列。
 * 选型原则：**只收录不实行夏令时的时区**，保证「标签上的偏移」与「全年实际偏移」始终一致。
 * 因此 Europe/London（夏令时 +01:00）、Europe/Berlin（+02:00）、America/New_York（-04:00）、
 * America/Los_Angeles（-07:00）这类会漂移的时区一律不收，改用同偏移的固定时区代替
 * （如 -05:00 用 America/Bogota / America/Lima，而不是 America/New_York）。
 *
 * `value` 落 IANA 名（不是裸偏移），因为运行时格式化需要时区规则而不只是偏移量。
 * 若后续要支持裸偏移（如 `+08:00`），需另行约定落库形态。
 */
export const dateToStringTimeZoneOptions = [
  { label: 'Pacific/Fiji (UTC+12:00)', value: 'Pacific/Fiji' },
  { label: 'Pacific/Guadalcanal (UTC+11:00)', value: 'Pacific/Guadalcanal' },
  { label: 'Pacific/Bougainville (UTC+11:00)', value: 'Pacific/Bougainville' },
  { label: 'Pacific/Port_Moresby (UTC+10:00)', value: 'Pacific/Port_Moresby' },
  { label: 'Australia/Brisbane (UTC+10:00)', value: 'Australia/Brisbane' },
  { label: 'Australia/Darwin (UTC+09:30)', value: 'Australia/Darwin' },
  { label: 'Asia/Tokyo (UTC+09:00)', value: 'Asia/Tokyo' },
  { label: 'Asia/Seoul (UTC+09:00)', value: 'Asia/Seoul' },
  { label: 'Asia/Shanghai (UTC+08:00)', value: 'Asia/Shanghai' },
  { label: 'Asia/Singapore (UTC+08:00)', value: 'Asia/Singapore' },
  { label: 'Asia/Jakarta (UTC+07:00)', value: 'Asia/Jakarta' },
  { label: 'Asia/Bangkok (UTC+07:00)', value: 'Asia/Bangkok' },
  { label: 'Asia/Yangon (UTC+06:30)', value: 'Asia/Yangon' },
  { label: 'Asia/Dhaka (UTC+06:00)', value: 'Asia/Dhaka' },
  { label: 'Asia/Kathmandu (UTC+05:45)', value: 'Asia/Kathmandu' },
  { label: 'Asia/Karachi (UTC+05:00)', value: 'Asia/Karachi' },
  { label: 'Asia/Kabul (UTC+04:30)', value: 'Asia/Kabul' },
  { label: 'Asia/Dubai (UTC+04:00)', value: 'Asia/Dubai' },
  { label: 'Asia/Tehran (UTC+03:30)', value: 'Asia/Tehran' },
  { label: 'Europe/Moscow (UTC+03:00)', value: 'Europe/Moscow' },
  { label: 'Africa/Nairobi (UTC+03:00)', value: 'Africa/Nairobi' },
  { label: 'Africa/Johannesburg (UTC+02:00)', value: 'Africa/Johannesburg' },
  { label: 'Africa/Maputo (UTC+02:00)', value: 'Africa/Maputo' },
  { label: 'Africa/Lagos (UTC+01:00)', value: 'Africa/Lagos' },
  { label: 'Africa/Algiers (UTC+01:00)', value: 'Africa/Algiers' },
  { label: 'UTC (UTC+00:00)', value: 'UTC' },
  { label: 'Atlantic/Reykjavik (UTC+00:00)', value: 'Atlantic/Reykjavik' },
  { label: 'Africa/Accra (UTC+00:00)', value: 'Africa/Accra' },
  { label: 'Atlantic/Cape_Verde (UTC-01:00)', value: 'Atlantic/Cape_Verde' },
  { label: 'America/Noronha (UTC-02:00)', value: 'America/Noronha' },
  { label: 'America/Argentina/Buenos_Aires (UTC-03:00)', value: 'America/Argentina/Buenos_Aires' },
  { label: 'America/Sao_Paulo (UTC-03:00)', value: 'America/Sao_Paulo' },
  { label: 'America/Caracas (UTC-04:00)', value: 'America/Caracas' },
  { label: 'America/La_Paz (UTC-04:00)', value: 'America/La_Paz' },
  { label: 'America/Bogota (UTC-05:00)', value: 'America/Bogota' },
  { label: 'America/Lima (UTC-05:00)', value: 'America/Lima' },
  { label: 'America/Mexico_City (UTC-06:00)', value: 'America/Mexico_City' },
  { label: 'America/Guatemala (UTC-06:00)', value: 'America/Guatemala' },
  { label: 'America/Phoenix (UTC-07:00)', value: 'America/Phoenix' },
  { label: 'America/Hermosillo (UTC-07:00)', value: 'America/Hermosillo' },
  { label: 'Pacific/Pitcairn (UTC-08:00)', value: 'Pacific/Pitcairn' },
  { label: 'Pacific/Gambier (UTC-09:00)', value: 'Pacific/Gambier' },
  { label: 'Pacific/Tahiti (UTC-10:00)', value: 'Pacific/Tahiti' },
  { label: 'Pacific/Honolulu (UTC-10:00)', value: 'Pacific/Honolulu' },
  { label: 'Pacific/Niue (UTC-11:00)', value: 'Pacific/Niue' },
  { label: 'Pacific/Pago_Pago (UTC-11:00)', value: 'Pacific/Pago_Pago' },
  { label: 'Etc/GMT+12 (UTC-12:00)', value: 'Etc/GMT+12' },
];

export const concatRuleOptions = [
  { label: '/', value: '/' },
  { label: ',', value: ',' },
  { label: 'Space', value: ' ' },
  { label: '.', value: '.' },
  { label: ':', value: ':' },
];

export const createTypeConvertRow = (): TypeConvertRow => ({
  id: `tc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  inner: '',
  outer: '',
});

export const defaultOperationConfig = (kind: OperationKind): OperationConfig => {
  switch (kind) {
    case 'typeConvert':
      return { kind, rows: [createTypeConvertRow()] };
    case 'customScript':
      return { kind, script: customScriptTemplate };
    case 'phoneNumberOperate':
      return { kind, removeCountryCodeZero: false, removePhoneNumberZero: false };
    case 'fieldConcat':
      return { kind };
    case 'stringToDate':
      return { kind, customFormat: false };
    case 'dateToString':
      return { kind, timeZone: 'UTC' };
  }
};

/** 选中值下方那一行摘要，空字符串表示不展示。 */
export const operationConfigSummary = (kind: OperationKind, config?: OperationConfig): string => {  if (!config || config.kind !== kind) return '';
  switch (config.kind) {
    case 'typeConvert':
      return config.rows.length ? `${config.rows.length} type mapping${config.rows.length > 1 ? 's' : ''}` : '';
    case 'customScript':
      return config.script ? 'Script configured' : '';
    case 'phoneNumberOperate': {
      const parts = [
        config.removeCountryCodeZero ? 'country code' : '',
        config.removePhoneNumberZero ? 'phone number' : '',
      ].filter(Boolean);
      return parts.length ? `Remove leading zero: ${parts.join(' + ')}` : '';
    }
    case 'fieldConcat': {
      const field = config.field?.[config.field.length - 1] ?? '';
      const rule = config.rule === ' ' ? 'space' : config.rule ?? '';
      return field && rule ? `${field} · "${rule}"` : '';
    }
    case 'stringToDate':
      return config.customFormat ? config.customFormatValue || 'Custom format' : config.stringFieldType ?? '';
    case 'dateToString': {
      const zone = dateToStringTimeZoneOptions.find((option) => option.value === config.timeZone)?.label ?? config.timeZone;
      return [config.stringFieldType, zone].filter(Boolean).join(' · ');
    }
  }
};

const DECIMAL_SCALE_OPERATIONS = new Set(['enforce-exact-decimal-scale', 'ensure-minimum-decimal-scale']);

/** 选中后必须配完才能保存的 operation（含小数位换算与条件赋值）。 */
export const operationNeedsConfig = (operation?: string | string[]): boolean => {
  if (!Array.isArray(operation) || !operation.length) return false;
  if (operation[0] === 'money' && DECIMAL_SCALE_OPERATIONS.has(operation[1])) return true;
  if (operation[0] === 'conditional-assignment') return true;
  return Boolean(operationKindOf(operation));
};

const visitRecords = (
  value: unknown,
  visit: (record: Record<string, unknown>) => void,
  seen: WeakSet<object>,
): void => {
  if (Array.isArray(value)) {
    value.forEach((item) => visitRecords(item, visit, seen));
    return;
  }
  if (!value || typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);
  const record = value as Record<string, unknown>;
  visit(record);
  Object.values(record).forEach((child) => visitRecords(child, visit, seen));
};

/**
 * 保存前校验：选了需要配置的 operation 但没配过，则返回一句可展示的错误。
 * 覆盖 Body 树、扁平表、Path 变量映射、Target Mapping 等所有挂载点。
 */
export const validateOperationConfigs = (sources: unknown[]): string | undefined => {
  const seen = new WeakSet<object>();
  let message: string | undefined;
  for (const source of sources) {
    if (message) break;
    visitRecords(source, (record) => {
      if (message) return;
      // response 条件目标行：conditional 配置挂在字段行（conditionalConfig）上，缺配置直接拦。
      if (record.conditionalTargetRow) {
        if (!record.conditionalConfig) message = 'Configure the conditional assignment before saving.';
        return;
      }
      if (!operationNeedsConfig(record.operation as string[] | string | undefined)) return;
      // 条件赋值：配置存在独立字段 conditionalConfig；其余存在 operationConfig。
      const isConditional = Array.isArray(record.operation) && record.operation[0] === 'conditional-assignment';
      // 条件目标行上的 target mapping 本身不挂配置（配置在所属字段行上），不重复拦截。
      if (isConditional ? record.conditionalConfig || record.conditionalTarget : record.operationConfig) return;
      const label = typeof record.name === 'string' && record.name.trim()
        ? record.name.trim()
        : typeof record.targetValue === 'string' && record.targetValue
          ? record.targetValue
          : '';
      message = label
        ? `Configure the operation selected for ${label} before saving.`
        : 'Configure every selected operation before saving.';
    }, seen);
  }
  return message;
};
