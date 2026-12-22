import { create } from 'zustand';
export type InstitutionOperationEnvironment = 'PROD' | 'UAT' | 'DAILY';

export type InstitutionOperationFilters = { serviceChannel?: string; businessType?: string; country?: string; service?: string; institutionName?: string };
export const defaultInstitutionFilters = { businessType: 'BANK_ACCOUNT_CREDIT', country: 'NG', service: 'TRANSFER' };
export const defaultPosInstitutionFilters = { businessType: 'POS', country: 'NG', service: 'PURCHASE' };
export type InstitutionOperation = {
  id: string;
  serviceChannel: string;
  businessType: string;
  country: string;
  service: string;
  institutionCode: string;
  institutionName: string;
  routeEnabled: boolean;
  pendingStatus?: boolean;
  operator?: string;
  operationTime: string;
};

// The production interface currently receives manually imported relations. These
// are the ten relations evidenced by the screenshot; the complete import and
// physical-channel/party relationship have not been supplied yet.
const importedInstitutionRelations = [
  ['BLOOMS', '090743', 'BLOOMS', '2025-05-07 08:39:35'],
  ['FLEXIBANK', '666001', 'Flexi Bank', '2025-05-07 08:39:35'],
  ['HABARIPAY', '000014', 'Access Bank', '2026-12-15 19:06:12'],
  ['HABARIPAY', '100004', 'OPay', '2026-04-12 22:22:01'],
  ['HABARIPAY', '000023', 'Providus Bank', '2026-08-26 21:55:35'],
  ['HABARIPAY', '000013', 'GTBank', '2026-04-21 08:23:40'],
  ['HABARIPAY', '090405', 'Moniepoint', '2026-06-01 06:32:39'],
  ['HABARIPAY', '000015', 'Zenith Bank', '2026-11-10 13:18:27'],
  ['HYDROGEN', '000014', 'Access Bank', '2026-12-16 13:41:01'],
  ['HYDROGEN', '100004', 'OPay', '2026-07-18 15:45:00'],
];
const nonPosSnapshot: InstitutionOperation[] = importedInstitutionRelations.map(([serviceChannel, institutionCode, institutionName, operationTime]) => ({
  ...defaultInstitutionFilters, serviceChannel, institutionCode, institutionName, operationTime, routeEnabled: true,
  id: `${serviceChannel}:${defaultInstitutionFilters.businessType}:${defaultInstitutionFilters.country}:${defaultInstitutionFilters.service}:${institutionCode}`,
}));

// Both Operation Config pages read these same imported records. The POS view
// derives its extra columns from the two encoded identifiers.
const posInstitutions = [
  { code: '000016', name: 'First Bank Of Nigeria', schemes: ['AFRIGO', 'VERVE', 'MASTERCARD', 'VISA'] },
  { code: '000009', name: 'Citibank Nigeria', schemes: ['AFRIGO', 'VERVE', 'MASTERCARD', 'VISA'] },
  { code: '000020', name: 'HERITAGE BANK', schemes: ['AFRIGO', 'VERVE'] },
];
const posChannel = 'Nibss#STANBIC#FIDESIC#Switch_Auto';
const posSnapshot: InstitutionOperation[] = posInstitutions.flatMap(({ code, name, schemes }) => schemes.map((scheme) => ({
  ...defaultPosInstitutionFilters, serviceChannel: posChannel, institutionCode: `${code}#${scheme}`, institutionName: name, routeEnabled: true,
  operationTime: code === '000016' && scheme === 'AFRIGO' ? '2025-06-25 03:48:17' : '2025-06-17 08:51:55',
  id: `${posChannel}:POS:NG:PURCHASE:${code}#${scheme}`,
})));
const snapshot = [...nonPosSnapshot, ...posSnapshot];

export function parsePosInstitution(row: InstitutionOperation) {
  const [channelName, acquirer, ptsp, processor] = row.serviceChannel.split('#');
  const [issuerBank, cardScheme] = row.institutionCode.split('#');
  return { channelName, acquirer, ptsp, processor, issuerBank, cardScheme };
}

export type InstitutionBulkFilters = Pick<InstitutionOperationFilters, 'country' | 'service' | 'businessType' | 'institutionName'> & {
  issuerBank?: string;
  cardScheme?: string;
};

export function getInstitutionBulkTargets(rows: InstitutionOperation[], posOnly: boolean, filters: InstitutionBulkFilters) {
  const normalize = (value?: string) => value?.trim().toLowerCase() ?? '';
  const matches = (actual: string, expected?: string) => !normalize(expected) || normalize(actual) === normalize(expected);
  return rows.filter((row) => {
    if (!matches(row.country, filters.country) || !matches(row.service, filters.service)) return false;
    if (posOnly) {
      const { issuerBank, cardScheme } = parsePosInstitution(row);
      return row.businessType === 'POS' && normalize(issuerBank) === normalize(filters.issuerBank)
        && normalize(cardScheme) === normalize(filters.cardScheme);
    }
    return row.businessType !== 'POS' && matches(row.businessType, filters.businessType)
      && normalize(row.institutionName) === normalize(filters.institutionName);
  });
}

export function queryInstitutions(rows: InstitutionOperation[], filters: InstitutionOperationFilters) {
  return rows.filter((row) => (Object.entries(filters) as [keyof InstitutionOperationFilters, string][]).every(([key, value]) => {
    if (!value?.trim()) return true;
    const actual = row[key].toLowerCase();
    const expected = value.trim().toLowerCase();
    return key === 'serviceChannel' || key === 'institutionName' ? actual.includes(expected) : actual === expected;
  }));
}

export const useServiceChannelInstitutions = create<{
  rowsByEnvironment: Record<InstitutionOperationEnvironment, InstitutionOperation[]>;
  updateStatus: (environment: InstitutionOperationEnvironment, id: string, enabled: boolean) => void;
  bulkUpdateStatus: (environment: InstitutionOperationEnvironment, ids: string[], enabled: boolean) => void;
}>((set, get) => ({
  rowsByEnvironment: { PROD: snapshot, UAT: snapshot, DAILY: snapshot },
  updateStatus: (environment, id, enabled) => get().bulkUpdateStatus(environment, [id], enabled),
  bulkUpdateStatus: (environment, ids, enabled) => {
    const rows = get().rowsByEnvironment[environment];
    const selected = new Set(ids);
    const targets = rows.filter((row) => selected.has(row.id));
    if (!targets.length || targets.length !== selected.size) throw new Error('Institution relation not found.');
    if (targets.some((row) => row.pendingStatus !== undefined)) throw new Error('A selected configuration is under review.');
    const operationTime = new Date().toISOString().slice(0, 19).replace('T', ' ');
    set((state) => ({ rowsByEnvironment: { ...state.rowsByEnvironment, [environment]: rows.map((row) => {
      if (!selected.has(row.id) || row.routeEnabled === enabled) return row;
      return environment === 'PROD' ? { ...row, pendingStatus: enabled }
        : { ...row, routeEnabled: enabled, operator: 'Current User', operationTime };
    }) } }));
  },
}));
